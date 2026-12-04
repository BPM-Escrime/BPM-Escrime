import type { Page } from '@playwright/test';
import { chromium } from '@playwright/test';
import { test, expect } from './app';

/**
 * Épreuve par équipes à l'écran par le moteur (docs/adr/0024, lot E3) : équipes composées par
 * le contrat, poule tirée et relais saisis à l'écran (touches comptées par l'écran, fin du
 * relais envoyée au moteur), tableau tiré par le bouton (rien à l'ouverture), finale jouée,
 * rechargement : tout est retrouvé, le journal rejoué ne diverge pas des tables. Lot E4 : la
 * tablette `/equipe1/arbitre` (Chromium) joue les relais par recordRelayScore ; une égalité au
 * dernier relais du tableau demande la priorité (t.41.5, #2191), choisie par l'arbitre sur la
 * tablette : la rencontre est décidée pour l'équipe prioritaire.
 * Lot C2 de l'ADR-0028 : carton donné à l'écran par giveRelayCard, retrouvé au rechargement.
 */
const TITLE = 'E2E Équipes';

type Envelope = { ok: boolean; data?: unknown; error?: { message: string } };
type TeamMatch = {
  status: string;
  scoreBoutsA: number;
  scoreBoutsB: number;
  teamBId?: string;
  winnerId?: string | null;
  bouts?: Array<{ cards: Array<{ type: string; reason: string | null }> }>;
};
type TeamsRead = { state: { teams: { poolMatches: TeamMatch[]; tableauMatches: TeamMatch[] } } };

/** Appel du contrat depuis la fenêtre ; refus → message */
async function api<T = Record<string, unknown>>(
  win: Page,
  name: string,
  input: Record<string, unknown>
): Promise<T> {
  return win.evaluate(
    async ([n, i]) => {
      const env = (await window.electronAPI.api.invoke(n, i)) as Envelope;
      if (!env.ok) throw new Error(`${n} : ${env.error?.message}`);
      return env.data;
    },
    [name, input] as const
  ) as Promise<T>;
}

async function competitionId(win: Page): Promise<string> {
  return win.evaluate(async title => {
    const listed = await window.electronAPI.api.invoke('listCompetitions', {});
    const comps = (listed.ok ? listed.data : []) as Array<{ id: string; title: string }>;
    return comps.find(c => c.title === title)!.id;
  }, TITLE);
}

/** Deux équipes de trois titulaires, composées par le contrat ; identifiant d'Alpha */
async function teamsComposed(win: Page, id: string): Promise<string> {
  await api(win, 'registerFencers', {
    competitionId: id,
    fencers: ['ALPHA', 'BRAVO'].flatMap(team =>
      [1, 2, 3].map(k => ({
        lastName: `${team}${k}`,
        firstName: 'P',
        gender: 'M',
        club: team,
        status: 'P',
      }))
    ),
  });
  const fencers = await api<Array<{ id: string; lastName: string }>>(win, 'listFencers', {
    competitionId: id,
  });
  const ids: Record<string, string> = {};
  for (const name of ['Alpha', 'Bravo']) {
    const { team } = await api<{ team: { id: string } }>(win, 'registerTeam', {
      competitionId: id,
      name,
    });
    ids[name] = team.id;
    const own = fencers
      .filter(f => f.lastName.startsWith(name.toUpperCase()))
      .sort((a, b) => a.lastName.localeCompare(b.lastName));
    for (const [k, f] of own.entries()) {
      await api(win, 'assignTeamFencer', {
        competitionId: id,
        teamId: team.id,
        fencerId: f.id,
        teamOrder: k + 1,
      });
    }
  }
  return ids.Alpha;
}

/**
 * Côté d'Alpha dans la rencontre (0 : A, à gauche ; 1 : B) : positions dans la poule tirées au
 * sort (FIE §3), tableau tiré au sort. Le test ne suppose jamais Alpha à gauche.
 */
const sideOf = (m: TeamMatch, alphaId: string): 0 | 1 => (m.teamBId === alphaId ? 1 : 0);
/** Score de la rencontre vu du côté A, Alpha à `side` */
const scoreFor = (side: 0 | 1, alpha: number, other: number) =>
  side === 0
    ? { scoreBoutsA: alpha, scoreBoutsB: other }
    : { scoreBoutsA: other, scoreBoutsB: alpha };

/**
 * Relais de la rencontre affichée : premier au palier (Alpha), les suivants terminés à la main.
 * `side` : côté d'Alpha (0 : gauche, 1 : droite), bouton « Ajouter » du relais en cours.
 */
async function playMatch(
  win: Page,
  side: 0 | 1,
  lastTouchAlpha = false,
  /** Saisie déjà ouverte (carte de l'arbre du tableau, #2381) */
  opened = false
): Promise<void> {
  if (!opened) await win.getByRole('button', { name: 'Scorer' }).first().click();
  const end = win.getByRole('button', { name: /Terminer le relais/ });
  // Relais en cours : seuls ses deux boutons « Ajouter » sont actifs (gauche, droite)
  const touchAlpha = () =>
    win
      .getByRole('button', { name: 'Ajouter', exact: true })
      .and(win.locator(':enabled'))
      .nth(side)
      .click();
  for (let relay = 1; relay <= 9; relay++) {
    await expect(win.getByText(new RegExp(`· A${relay}$`))).toBeVisible();
    const row = win.getByText(new RegExp(`· A${relay}$`)).locator('..');
    await expect(row.getByRole('button', { name: /Terminer le relais/ })).toBeVisible();
    if (relay === 1 && !lastTouchAlpha) {
      // Palier atteint : fin envoyée d'elle-même
      for (let k = 0; k < 5; k++) await touchAlpha();
    } else {
      if (relay === 9 && lastTouchAlpha) await touchAlpha();
      await end.click();
    }
  }
}

test('équipes : poule et tableau joués à l’écran par le moteur, retrouvés au rechargement', async ({
  win,
}) => {
  await win
    .getByRole('button', { name: /nouvelle comp[eé]tition/i })
    .first()
    .click();
  await win.getByLabel('Titre').fill(TITLE);
  await win.getByText('Compétition par équipes').click();
  await win.getByRole('button', { name: /cr[eé]er la comp[eé]tition/i }).click();
  await expect(win.getByRole('heading', { name: 'Appel' })).toBeVisible();
  const id = await competitionId(win);
  const alphaId = await teamsComposed(win, id);
  const read = () => api<TeamsRead>(win, 'getCompetitionState', { competitionId: id });

  await win.getByRole('button', { name: /Composer les équipes/ }).click();
  await expect(win.getByText('Alpha', { exact: true }).first()).toBeVisible();
  await expect(win.getByText('Bravo', { exact: true }).first()).toBeVisible();
  await win.getByRole('button', { name: 'Générer la poule' }).click();
  await expect(win.getByRole('button', { name: 'Scorer' }).first()).toBeVisible();
  const poolSide = sideOf((await read()).state.teams.poolMatches[0], alphaId);

  // Poule : Alpha gagne 5-0
  await playMatch(win, poolSide);
  await expect(win.getByText('Alpha gagne')).toBeVisible();
  await expect(win.getByText(poolSide === 0 ? '5 – 0' : '0 – 5')).toBeVisible();

  // Carton au dernier relais terminé (rencontre suivante pas commencée), par giveRelayCard
  // (docs/adr/0028, lot C2) : affiché après la réponse du moteur
  await win.getByRole('button', { name: 'Ajouter un carton' }).nth(16).click();
  const reason = win.getByRole('combobox', { name: '-- motif --' });
  await reason.selectOption('fie_body_contact');
  await reason.locator('..').getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(win.getByText('Carton enregistré')).toBeVisible();
  await expect(
    win.getByRole('img', { name: 'Corps à corps pour éviter une touche' })
  ).toBeVisible();

  // Tableau : rien à l'ouverture, tiré par le bouton, finale gagnée par Alpha 1-0
  await win.locator('.phase-step', { hasText: 'Tableau équipes' }).click();
  const draw = win.getByRole('button', { name: 'Générer le tableau (2 équipes)' });
  await expect(draw).toBeVisible();
  expect((await read()).state.teams.tableauMatches).toEqual([]);
  await draw.click();
  // Arbre du tableau (#2381) : clic sur la carte de la finale, saisie des relais en modale
  const card = win.locator('.team-tree-card .match-card-hit').first();
  await expect(card).toBeVisible();
  const tableauSide = sideOf((await read()).state.teams.tableauMatches[0], alphaId);
  await card.click();
  await expect(win.getByRole('dialog')).toBeVisible();
  await playMatch(win, tableauSide, true, true);
  await expect(win.getByRole('dialog').getByText('Alpha gagne')).toBeVisible();
  await win.getByRole('dialog').getByRole('button', { name: 'Fermer' }).first().click();
  const won = win.locator('.team-tree-card .match-fencer-winner', { hasText: 'Alpha' });
  await expect(won).toBeVisible();

  // Rechargement : rencontres et scores retrouvés ; journal rejoué sans écart
  await win.reload();
  await win.waitForLoadState('domcontentloaded');
  if (!(await won.isVisible({ timeout: 5000 }).catch(() => false))) {
    await win.locator('.competition-card', { hasText: TITLE }).click();
    await win.locator('.phase-step', { hasText: 'Tableau équipes' }).click();
  }
  await expect(won).toBeVisible();
  const after = await read();
  expect(after.state.teams.poolMatches[0]).toMatchObject(scoreFor(poolSide, 5, 0));
  expect(after.state.teams.poolMatches[0].bouts?.[8].cards).toMatchObject([
    { type: 'YELLOW', reason: 'fie_body_contact' },
  ]);
  expect(after.state.teams.tableauMatches[0]).toMatchObject({
    status: 'finished',
    ...scoreFor(tableauSide, 1, 0),
    winnerId: alphaId,
  });
  const rebuild = await api<{ complete: boolean; divergences: unknown[] }>(
    win,
    'rebuildCompetitionState',
    { competitionId: id, dryRun: true }
  );
  expect(rebuild.complete).toBe(true);
  expect(rebuild.divergences).toEqual([]);
});

/** Relais terminés au journal, par source */
async function relaysRecorded(win: Page, id: string, source = 'tablet'): Promise<number> {
  return win.evaluate(
    async ([cid, src]) => {
      const env = await window.electronAPI.api.invoke('getCompetitionEvents', {
        competitionId: cid,
        since: 0,
      });
      const events = (env as { data: { events: Array<{ type: string; source: string }> } }).data
        .events;
      return events.filter(e => e.type === 'RelayScoreRecorded' && e.source === src).length;
    },
    [id, source] as const
  );
}

test('équipes : relais FIE joués sur la tablette /equipe1/arbitre par le moteur (lot E4)', async ({
  win,
}, testInfo) => {
  test.setTimeout(180_000);
  const port = 18000 + (testInfo.workerIndex % 50) * 20 + 7;
  await win
    .getByRole('button', { name: /nouvelle comp[eé]tition/i })
    .first()
    .click();
  await win.getByLabel('Titre').fill(TITLE);
  await win.getByText('Compétition par équipes').click();
  await win.getByRole('button', { name: /cr[eé]er la comp[eé]tition/i }).click();
  await expect(win.getByRole('heading', { name: 'Appel' })).toBeVisible();
  const id = await competitionId(win);
  await teamsComposed(win, id);
  await win.getByRole('button', { name: /Composer les équipes/ }).click();
  await expect(win.getByText('Bravo', { exact: true }).first()).toBeVisible();
  await win.getByRole('button', { name: 'Générer la poule' }).click();
  await expect(win.getByRole('button', { name: 'Scorer' }).first()).toBeVisible();
  const read = () => api<TeamsRead>(win, 'getCompetitionState', { competitionId: id });
  type WithId = TeamMatch & { id: string };
  const pool = (await read()).state.teams.poolMatches[0] as WithId;
  await api(win, 'startRemoteServer', { competitionId: id, port, useHttps: false });
  const info = await api<{ port: number }>(win, 'getRemoteServerInfo', { competitionId: id });
  const arena = (matchId: string) =>
    api(win, 'setTeamArenaMatch', {
      competitionId: id,
      arenaId: '1',
      matchId,
      isLaserPoints: false,
    });
  await arena(pool.id);

  const browser = await chromium.launch();
  try {
    const tablet = await browser.newPage();
    await tablet.goto(`http://127.0.0.1:${info.port}/equipe1/arbitre`);
    const touch = (side: 'a' | 'b') => tablet.locator(`#zones-${side} .touch-btn`).click();
    /** Score cumulé de la rencontre affichée par la tablette */
    const cumul = { a: 0, b: 0 };
    /** Relais joué à la tablette : touches puis « Relais suivant » */
    const relay = async (a: number, b: number) => {
      await expect(tablet.locator('#zones-a .touch-btn')).toBeEnabled();
      for (let k = 0; k < a; k++) await touch('a');
      for (let k = 0; k < b; k++) await touch('b');
      cumul.a += a;
      cumul.b += b;
      await expect(tablet.locator('#score-a')).toHaveText(String(cumul.a));
      await expect(tablet.locator('#score-b')).toHaveText(String(cumul.b));
      await tablet.locator('#advance-bout').click();
    };

    // Poule : 9 relais à 1-0, enregistrés par recordRelayScore (source tablet)
    for (let n = 1; n <= 9; n++) {
      await relay(1, 0);
      await expect.poll(() => relaysRecorded(win, id)).toBe(n);
    }
    await expect(tablet.locator('#match-complete')).toBeVisible();
    expect((await read()).state.teams.poolMatches[0]).toMatchObject({
      status: 'finished',
      scoreBoutsA: 9,
      scoreBoutsB: 0,
    });

    // Finale : égalité au dernier relais → priorité demandée sur la tablette (t.41.5)
    const { matchIds } = await api<{ matchIds: string[] }>(win, 'generateTeamTableau', {
      competitionId: id,
    });
    await arena(matchIds[0]);
    Object.assign(cumul, { a: 0, b: 0 });
    for (let n = 1; n <= 8; n++) {
      await relay(1, 1);
      await expect.poll(() => relaysRecorded(win, id)).toBe(9 + n);
    }
    await relay(1, 1);
    await expect(tablet.locator('#team-toast')).toContainText(/Égalité/);
    await expect(tablet.locator('#tie-priority')).toBeVisible();
    expect(await relaysRecorded(win, id)).toBe(17);
    expect((await read()).state.teams.tableauMatches[0]).toMatchObject({
      status: 'in_progress',
      scoreBoutsA: 8,
      scoreBoutsB: 8,
    });
    // Priorité à l'équipe B, puis fin du relais : rencontre décidée pour B
    await tablet.locator('#prio-b').click();
    await expect(tablet.locator('#prio-b')).toHaveClass(/chosen/);
    await tablet.locator('#advance-bout').click();
    await expect.poll(() => relaysRecorded(win, id)).toBe(18);
    await expect(tablet.locator('#match-complete')).toBeVisible();
    const final = (await read()).state.teams.tableauMatches[0];
    expect(final).toMatchObject({ status: 'finished', scoreBoutsA: 9, scoreBoutsB: 9 });
    expect(final.winnerId).toBe(final.teamBId);

    // Journal rejoué sans écart
    const rebuild = await api<{ divergences: unknown[] }>(win, 'rebuildCompetitionState', {
      competitionId: id,
      dryRun: true,
    });
    expect(rebuild.divergences).toEqual([]);
  } finally {
    await browser.close();
  }
});

test('équipes : carton donné à l’écran, vu sur la tablette sans renvoi de la rencontre (#2267)', async ({
  win,
}, testInfo) => {
  test.setTimeout(120_000);
  const port = 18000 + (testInfo.workerIndex % 50) * 20 + 9;
  await win
    .getByRole('button', { name: /nouvelle comp[eé]tition/i })
    .first()
    .click();
  await win.getByLabel('Titre').fill(TITLE);
  await win.getByText('Compétition par équipes').click();
  await win.getByRole('button', { name: /cr[eé]er la comp[eé]tition/i }).click();
  await expect(win.getByRole('heading', { name: 'Appel' })).toBeVisible();
  const id = await competitionId(win);
  await teamsComposed(win, id);
  await win.getByRole('button', { name: /Composer les équipes/ }).click();
  await expect(win.getByText('Bravo', { exact: true }).first()).toBeVisible();
  await win.getByRole('button', { name: 'Générer la poule' }).click();
  await expect(win.getByRole('button', { name: 'Scorer' }).first()).toBeVisible();
  const read = await api<TeamsRead>(win, 'getCompetitionState', { competitionId: id });
  const matchId = (read.state.teams.poolMatches[0] as TeamMatch & { id: string }).id;
  await api(win, 'startRemoteServer', { competitionId: id, port, useHttps: false });
  const info = await api<{ port: number }>(win, 'getRemoteServerInfo', { competitionId: id });
  await api(win, 'setTeamArenaMatch', {
    competitionId: id,
    arenaId: '1',
    matchId,
    isLaserPoints: false,
  });

  const browser = await chromium.launch();
  try {
    const tablet = await browser.newPage();
    await tablet.goto(`http://127.0.0.1:${info.port}/equipe1/arbitre`);
    await expect(tablet.locator('#zones-a .touch-btn')).toBeEnabled();
    await expect(tablet.locator('#cards-log-a svg')).toHaveCount(0);

    // Carton du tireur A au relais 1, donné à l'écran (giveRelayCard, source screen)
    await win.getByRole('button', { name: 'Scorer' }).first().click();
    await win.getByRole('button', { name: 'Ajouter un carton' }).first().click();
    const reason = win.getByRole('combobox', { name: '-- motif --' });
    await reason.selectOption('fie_body_contact');
    await reason.locator('..').getByRole('button', { name: 'Ajouter', exact: true }).click();
    await expect(win.getByText('Carton enregistré')).toBeVisible();
    // Tablette rafraîchie par le journal, sans renvoi de la rencontre à l'arène
    await expect(tablet.locator('#cards-log-a svg')).toHaveCount(1);

    // Carton P par le contrat (écran, MCP) : affiché aussi
    await api(win, 'givePassivityCard', { competitionId: id, matchId });
    await expect(tablet.locator('#passivity-log .p-card')).toHaveCount(1);
  } finally {
    await browser.close();
  }
});
