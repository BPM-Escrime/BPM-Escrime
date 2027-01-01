/**
 * BPM - Escrime - E2E de la feuille du juge sur tablette (#3081, docs/adr/0127 § 10) : à 768 × 1024,
 * la feuille d'une phrase ou d'une cellule tient sans défilement, cibles d'au moins 44 × 44 px ; le
 * juge y signale un carton et le retire (lot C6).
 * Application réelle (épreuve, jury, saisie distante) ; la vraie page /jury/ ouverte dans Chromium,
 * le juge y entre par son code. Aucune mesure n'est possible sous jsdom (aucune mise en page).
 */
import { chromium, type Page } from '@playwright/test';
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
  const fits = async () => {
    // Fin de l'animation d'ouverture : elle réduit la boîte de 6 %
    await dialog.evaluate(e => Promise.all(e.getAnimations().map(a => a.finished)));
    await expectFits(page, `${label}, carton`);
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
    expect(box.top, `${label}, carton : haut`).toBeGreaterThanOrEqual(0);
    expect(box.bottom, `${label}, carton : bas`).toBeLessThanOrEqual(VIEWPORT.height);
    expect(box.scrolls, `${label}, carton : défilement`).toBe(false);
  };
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

interface Case {
  profileId: string;
  title: string;
  elements?: boolean;
  /** Prestation importée d'un .chore de Kata : connexions déclarées, une rangée de plus */
  connections?: boolean;
  /** Programmes à mesurer après le premier */
  programs?: string[];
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
  { profileId: 'classical-ffe-v4.1-r2', title: 'Classique', programs: ['free'] },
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

      // Vue des critères, quand la feuille en a une
      const criteria = views.getByRole('button', { name: /critères/i });
      if (await criteria.count()) {
        await criteria.click();
        await expectFits(page, `${c.title}, critères`);
      }
      for (const program of c.programs ?? []) {
        await page.getByLabel('Programme').selectOption(program);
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
