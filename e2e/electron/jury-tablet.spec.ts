/**
 * BPM - Escrime - E2E de la feuille du juge sur tablette (#3081, docs/adr/0127 § 10) : à 768 × 1024,
 * la feuille d'une phrase ou d'une cellule tient sans défilement, cibles d'au moins 44 × 44 px ; le
 * juge y signale un carton et le retire (lot C6), et y donne sa voix aux votes ouverts (lot C9).
 * Application réelle (épreuve, jury, saisie distante) ; la vraie page /jury/ ouverte dans Chromium,
 * le juge y entre par son code. Aucune mesure n'est possible sous jsdom (aucune mise en page).
 */
import { chromium, type Locator, type Page } from '@playwright/test';
import { test, expect } from './app';

const VIEWPORT = { width: 768, height: 1024 };
/** Arrondi de mise en page : 44 px peut se mesurer à 43,99 */
const TARGET = 43.5;

type Envelope = { ok: boolean; data?: unknown; error?: { message: string } };

async function api<T = Record<string, unknown>>(
  win: Page,
  name: string,
  input: Record<string, unknown>
): Promise<T> {
  const env = (await win.evaluate(([n, i]) => window.electronAPI.api.invoke(n, i), [
    name,
    input,
  ] as const)) as Envelope;
  if (!env.ok) throw new Error(`${name} : ${env.error?.message}`);
  return env.data as T;
}

/** Ni défilement, ni cible trop petite dans la feuille */
async function expectFits(page: Page, label: string): Promise<void> {
  const measured = await page.evaluate(min => {
    const sheet = document.querySelector('.artistic-sheet')!;
    return {
      height: document.documentElement.scrollHeight,
      width: document.documentElement.scrollWidth,
      small: [...sheet.querySelectorAll<HTMLElement>('button, input, select')]
        .filter(e => e.offsetParent !== null)
        .filter(e => {
          const r = e.getBoundingClientRect();
          return r.width < min || r.height < min;
        })
        .map(e => e.textContent ?? e.tagName),
    };
  }, TARGET);
  expect(measured.height, `${label} : hauteur`).toBeLessThanOrEqual(VIEWPORT.height);
  expect(measured.width, `${label} : largeur`).toBeLessThanOrEqual(VIEWPORT.width);
  expect(measured.small, `${label} : cibles`).toEqual([]);
}

/** Boîte ouverte : entière à l'écran, sans défilement, cibles au doigt */
async function expectDialogFits(page: Page, dialog: Locator, label: string): Promise<void> {
  // Fin de l'animation d'ouverture : elle réduit la boîte de 6 %
  await dialog.evaluate(e => Promise.all(e.getAnimations().map(a => a.finished)));
  await expectFits(page, label);
  const box = await dialog.evaluate(e => {
    const r = e.getBoundingClientRect();
    const inner = [e, ...e.querySelectorAll('*')];
    return {
      top: r.top,
      bottom: r.bottom,
      scrolls: inner.some(
        x =>
          x.scrollHeight > x.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(x).overflowY)
      ),
    };
  });
  expect(box.top, `${label} : haut`).toBeGreaterThanOrEqual(0);
  expect(box.bottom, `${label} : bas`).toBeLessThanOrEqual(VIEWPORT.height);
  expect(box.scrolls, `${label} : défilement`).toBe(false);
}

/**
 * Carton signalé depuis la feuille, puis retiré : la boîte tient entière à l'écran, la feuille tient
 * toujours avec son compteur. Cinq signalements du même juge sont déjà là (écrits par le poste).
 */
async function reportAndWithdraw(page: Page, label: string): Promise<void> {
  const sheet = page.locator('.artistic-sheet');
  await sheet.getByRole('button', { name: 'Signaler un carton (5)' }).click();
  const dialog = page.getByRole('dialog', { name: 'Signaler un carton' });
  // Motifs du barème : le dernier est toujours « Autre motif »
  await dialog.getByLabel('Motif').selectOption('other');
  const fits = () => expectDialogFits(page, dialog, `${label}, carton`);
  await fits();
  await dialog.getByRole('button', { name: 'Envoyer le signalement' }).click();
  await expect(dialog).toBeHidden();
  const six = sheet.getByRole('button', { name: 'Signaler un carton (6)' });
  await expect(six).toBeVisible();
  await expectFits(page, `${label}, carton signalé`);
  await six.click();
  await fits();
  await dialog.getByRole('button', { name: 'Retirer' }).last().click();
  await expect(dialog.getByRole('button', { name: 'Retirer' })).toHaveCount(5);
  await dialog.getByRole('button', { name: 'Fermer' }).click();
}

/**
 * Votes ouverts par le poste (ADR-0127 § 11) : annoncés sur la feuille, qui tient toujours ; la boîte
 * tient entière, le juge y voit sa voix et la change.
 */
async function vote(page: Page, label: string, count: number): Promise<void> {
  const button = page.locator('.artistic-sheet').getByRole('button', { name: `Vote (${count})` });
  await expect(button).toBeVisible();
  await expectFits(page, `${label}, vote annoncé`);
  await button.click();
  const dialog = page.getByRole('dialog', { name: 'Vote' });
  const choices = dialog.getByRole('group').first().getByRole('button');
  await expect(choices).toHaveText(['Pour', 'Contre', 'Abstention']);
  for (const i of [0, 1]) {
    await choices.nth(i).click();
    await expect(choices.nth(i)).toHaveAttribute('aria-pressed', 'true');
    await expect(choices.nth(1 - i)).toHaveAttribute('aria-pressed', 'false');
  }
  await expect(dialog.getByText('L’abstention compte contre l’adoption.')).toBeVisible();
  await expectDialogFits(page, dialog, `${label}, vote`);
  for (const box of await dialog
    .getByRole('button')
    .evaluateAll(all => all.map(b => b.getBoundingClientRect().toJSON()))) {
    expect(Math.min(box.width, box.height), `${label}, vote : cibles`).toBeGreaterThanOrEqual(
      TARGET
    );
  }
  await dialog.getByRole('button', { name: 'Fermer' }).click();
}

interface Case {
  profileId: string;
  title: string;
  elements?: boolean;
  /** Prestation importée d'un .chore de Kata : connexions déclarées, une rangée de plus */
  connections?: boolean;
  /** Programmes à mesurer après le premier */
  programs?: string[];
  /** Conduite par passage (ADR-0127 § 6) : la tablette change seule de programme */
  passages?: boolean;
}

/** Six cellules de forme F1 à F6, chacune des cinq premières suivie d'une connexion */
function kataWithConnections(): string {
  const types = [1, 2, 3, 4, 5, 6].flatMap(f => [
    `<BpmType>cell</BpmType><BpmForme>F${f}</BpmForme>`,
    ...(f < 6 ? ['<BpmType>connection</BpmType>'] : []),
  ]);
  return Buffer.from(
    '<ProjetChoregraphique><Titre>Dulon</Titre><BpmDiscipline>laserTechnical</BpmDiscipline>' +
      '<ChoregraphieSections>' +
      types.map((t, i) => `<PhraseDArmes><Numero>${i + 1}</Numero>${t}</PhraseDArmes>`).join('') +
      '</ChoregraphieSections></ProjetChoregraphique>'
  ).toString('base64');
}

const CASES: Case[] = [
  { profileId: 'laser-asl-ffe-2026-2027', title: 'Phrase notée de 0 à 10' },
  { profileId: 'choreo-laser-2026-2027-r2', title: 'Phrase à grille' },
  { profileId: 'kata-laser-2026-2027-r2', title: 'Cellule de Kata', programs: ['run2'] },
  {
    profileId: 'kata-laser-2026-2027-r2',
    title: 'Cellule de Kata avec connexion',
    connections: true,
    programs: ['run2'],
  },
  {
    profileId: 'classical-ffe-v4.1-r2',
    title: 'Classique',
    programs: ['free'],
    passages: true,
  },
  { profileId: 'laser-art-proposal-2026', title: 'Élément /20', elements: true },
];

for (const c of CASES) {
  test(`tablette du juge : ${c.title} sans défilement`, async ({ win }) => {
    const { competitionId } = await api<{ competitionId: string }>(win, 'createCompetition', {
      title: c.title,
      date: '2026-12-18',
      weapon: 'L',
      gender: 'X',
      category: 'SEN',
    });
    await api(win, 'setArtisticProfile', { competitionId, profileId: c.profileId });
    await api(win, 'composeArtisticJury', {
      competitionId,
      judgeIds: ['j1', 'j2'],
      presidentId: 'j1',
    });
    const { performanceId } = await api<{ performanceId: string }>(
      win,
      c.connections ? 'importArtisticChoreography' : 'registerArtisticPerformance',
      c.connections
        ? { competitionId, content: kataWithConnections() }
        : { competitionId, title: 'Les Lames du Nord', fencerIds: [] }
    );
    if (c.elements) {
      await api(win, 'declareArtisticElements', {
        competitionId,
        performanceId,
        elements: Array.from({ length: 8 }, (_, i) => ({
          type: 'full_cell',
          cells: [(i % 6) + 1],
          baseValue: 2,
        })),
      });
    }
    const passage = async (program: string, ...statuses: string[]) => {
      for (const status of statuses) {
        await api(win, 'changeArtisticPassageStatus', {
          competitionId,
          performanceId,
          program,
          status,
        });
        // Au rythme d'une personne : chaque étape fait relire la tablette, et le serveur coupe une
        // connexion au-delà de 40 messages en rafale
        await win.waitForTimeout(600);
      }
    };
    if (c.passages) await passage('technique', 'called');
    else
      await api(win, 'changeArtisticPerformanceStatus', {
        competitionId,
        performanceId,
        status: 'called',
      });
    const port = 20000 + Math.floor(Math.random() * 20000);
    const server = await api<{ url: string }>(win, 'startRemoteServer', {
      competitionId,
      port,
      useHttps: false,
    });
    // Les codes ne valent que pour l'épreuve de la session servie
    await api(win, 'startRemoteSession', { competitionId, strips: 1 });
    const { codes } = await api<{ codes: { judgeId: string; code: string }[] }>(
      win,
      'configureArtisticJuryAccess',
      { competitionId, enabled: true }
    );

    const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
    try {
      const context = await browser.newContext({ viewport: VIEWPORT, locale: 'fr-FR' });
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${new URL(server.url).port}/jury/`);
      await page.getByLabel('Code du juge').fill(codes.find(x => x.judgeId === 'j2')!.code);
      await page.locator('button[type=submit]').click();
      const sheet = page.locator('.artistic-sheet');
      const views = sheet.getByRole('group', { name: 'Parties de la feuille' });
      // La feuille, ses boutons de notes chargés
      await expect(sheet.getByRole('button', { name: /bulletin/i })).toBeVisible();
      await expectFits(page, c.title);
      const profiles = await api<{ id: string; programs: string[] }[]>(
        win,
        'listArtisticProfiles',
        {}
      );
      const [program] = profiles.find(p => p.id === c.profileId)!.programs;
      for (let i = 0; i < 5; i++) {
        await api(win, 'reportArtisticPenalty', {
          competitionId,
          performanceId,
          program,
          color: 'yellow',
          reason: 'other',
          authorId: 'j2',
        });
      }
      await reportAndWithdraw(page, c.title);
      // Les votes restent ouverts : la feuille se mesure ensuite avec ses deux boutons
      for (const phraseId of ['p1', 'p2', 'p3']) {
        await api(win, 'openArtisticVote', {
          competitionId,
          performanceId,
          program,
          phraseId,
          reason: 'other',
        });
      }
      await vote(page, c.title, 3);

      // Vue des critères, quand la feuille en a une
      const criteria = views.getByRole('button', { name: /critères/i });
      if (await criteria.count()) {
        await criteria.click();
        await expectFits(page, `${c.title}, critères`);
      }
      for (const program of c.programs ?? []) {
        if (c.passages) {
          await passage('technique', 'running', 'finished');
          await passage(program, 'called', 'running', 'interrupted', 'running');
          await expect(page.getByLabel('Programme')).toHaveValue(program);
        } else await page.getByLabel('Programme').selectOption(program);
        await expect(sheet.getByRole('button', { name: /bulletin/i })).toBeVisible();
        // La rangée de connexion est bien à l'écran : sans elle, la mesure ne prouverait rien
        if (c.connections)
          await expect(sheet.getByRole('group', { name: /^Connexion/ })).toBeVisible();
        await expectFits(page, `${c.title}, ${program}`);
      }
    } finally {
      await browser.close();
    }
  });
}

// Poste (#3081) : onglets en barre sur une ligne au-dessus du contenu, case à côté de son libellé
test('poste : onglets artistiques en barre, case du président à côté du libellé', async ({
  win,
}) => {
  await win
    .getByRole('button', { name: /nouvelle comp[eé]tition/i })
    .first()
    .click();
  await win.getByLabel('Titre').fill('Poste artistique');
  await win.locator('#new-competition-artistic').selectOption('laser-asl-ffe-2026-2027');
  const checkbox = win.getByRole('checkbox', { name: 'Le président note aussi' });
  const expectBeside = async () => {
    const box = (await checkbox.boundingBox())!;
    const label = (await win.getByText('Le président note aussi', { exact: true }).boundingBox())!;
    expect(box.width).toBeLessThan(24);
    expect(box.x + box.width).toBeLessThanOrEqual(label.x);
    expect(Math.abs(box.y + box.height / 2 - (label.y + label.height / 2))).toBeLessThan(4);
  };
  await expectBeside();
  await win.getByRole('button', { name: /cr[eé]er la comp[eé]tition/i }).click();
  const nav = win.getByRole('navigation', { name: 'Poste artistique' });
  await expect(nav.getByRole('button').first()).toBeVisible();
  const tops = await nav
    .getByRole('button')
    .evaluateAll(tabs => tabs.map(tab => Math.round(tab.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  const bar = (await nav.boundingBox())!;
  const content = (await win.locator('.artistic-view').boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(content.y);
  await nav.getByRole('button', { name: /appairage/i }).click();
  await expectBeside();
});

/** Tables artistiques sans défilement horizontal, boutons entiers à l'écran */
async function expectNoSideScroll(page: Page, label: string): Promise<void> {
  const measured = await page.evaluate(() => {
    const wraps = [...document.querySelectorAll<HTMLElement>('.artistic-table-wrap')].filter(
      e => e.offsetParent !== null
    );
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      wraps: wraps.map(e => e.scrollWidth - e.clientWidth),
      cut: wraps
        .flatMap(e => [...e.querySelectorAll('button')])
        .filter(b => b.getBoundingClientRect().right > document.documentElement.clientWidth)
        .map(b => b.textContent),
    };
  });
  expect(measured.wraps.length, `${label} : tables`).toBeGreaterThan(0);
  expect(Math.max(measured.page, ...measured.wraps), `${label} : débordement`).toBeLessThanOrEqual(
    0
  );
  expect(measured.cut, `${label} : boutons coupés`).toEqual([]);
}

test('tablette du président : incidents sans défilement horizontal', async ({ win }) => {
  const { competitionId } = await api<{ competitionId: string }>(win, 'createCompetition', {
    title: 'Président',
    date: '2026-12-18',
    weapon: 'L',
    gender: 'X',
    category: 'SEN',
  });
  await api(win, 'setArtisticProfile', {
    competitionId,
    profileId: 'laser-asl-ffe-2026-2027',
  });
  await api(win, 'composeArtisticJury', {
    competitionId,
    judgeIds: ['j1', 'j2'],
    presidentId: 'j1',
  });
  const { performanceId } = await api<{ performanceId: string }>(
    win,
    'registerArtisticPerformance',
    { competitionId, title: 'Les Lames du Nord', fencerIds: [] }
  );
  await api(win, 'changeArtisticPerformanceStatus', {
    competitionId,
    performanceId,
    status: 'called',
  });
  const incident = { competitionId, performanceId, program: 'single', reason: 'other' };
  await api(win, 'reportArtisticPenalty', {
    ...incident,
    phraseId: 'p1',
    color: 'yellow',
    authorId: 'j2',
  });
  await api(win, 'openArtisticVote', { ...incident, phraseId: 'p2' });
  const port = 20000 + Math.floor(Math.random() * 20000);
  const server = await api<{ url: string }>(win, 'startRemoteServer', {
    competitionId,
    port,
    useHttps: false,
  });
  await api(win, 'startRemoteSession', { competitionId, strips: 1 });
  const { codes } = await api<{ codes: { judgeId: string; code: string }[] }>(
    win,
    'configureArtisticJuryAccess',
    { competitionId, enabled: true }
  );
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
  try {
    const context = await browser.newContext({ viewport: VIEWPORT, locale: 'fr-FR' });
    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${new URL(server.url).port}/jury/`);
    await page.getByLabel('Code du juge').fill(codes.find(x => x.judgeId === 'j1')!.code);
    await page.locator('button[type=submit]').click();
    await expect(page.getByRole('button', { name: 'Rejeter' })).toHaveCount(2);
    await expectNoSideScroll(page, 'président');
  } finally {
    await browser.close();
  }
});

/** Poste à 1280 px sur une épreuve artistique créée à l'écran */
async function stationCompetition(win: Page, profileId: string): Promise<string> {
  await win.setViewportSize({ width: 1280, height: 800 });
  await win
    .getByRole('button', { name: /nouvelle comp[eé]tition/i })
    .first()
    .click();
  await win.getByLabel('Titre').fill('Poste 1280');
  await win.locator('#new-competition-artistic').selectOption(profileId);
  await win.getByRole('button', { name: /cr[eé]er la comp[eé]tition/i }).click();
  await expect(win.getByRole('navigation', { name: 'Poste 1280' })).toBeVisible();
  const list = await api<{ id: string; title: string }[]>(win, 'listCompetitions', {});
  return list.find(c => c.title === 'Poste 1280')!.id;
}

const tabOf = (win: Page, name: RegExp) =>
  win.getByRole('navigation', { name: 'Poste 1280' }).getByRole('button', { name });

test('poste 1280 : participants sans défilement horizontal', async ({ win }) => {
  const competitionId = await stationCompetition(win, 'choreo-laser-2026-2027-r2');
  // Duel sans tireur : badge d'effectif sous le minimum, et les cinq boutons de la ligne
  await api(win, 'registerArtisticPerformance', {
    competitionId,
    title: 'Les Lames du Nord et du Levant',
    category: 'duel',
    fencerIds: [],
  });
  await tabOf(win, /participants/i).click();
  await expect(win.getByText('Effectif sous le minimum de la catégorie')).toBeVisible();
  await expectNoSideScroll(win, 'participants');
});

test('poste 1280 : conduite à deux programmes sans défilement horizontal', async ({ win }) => {
  const competitionId = await stationCompetition(win, 'kata-laser-2026-2027-r2');
  const { performanceId } = await api<{ performanceId: string }>(
    win,
    'registerArtisticPerformance',
    { competitionId, title: 'Les Lames du Nord et du Levant', fencerIds: [] }
  );
  const passage = (program: string, status: string) =>
    api(win, 'changeArtisticPassageStatus', { competitionId, performanceId, program, status });
  await passage('run1', 'called');
  await passage('run1', 'running');
  await passage('run1', 'finished');
  await passage('run2', 'called');
  await passage('run2', 'running');
  await tabOf(win, /conduite/i).click();
  await expect(win.getByRole('button', { name: /Interrompre/ })).toBeVisible();
  await expectNoSideScroll(win, 'conduite');
});
