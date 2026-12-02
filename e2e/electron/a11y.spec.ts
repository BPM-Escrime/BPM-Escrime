/**
 * BPM - Escrime - Audit axe (WCAG 2.1 A/AA) écran par écran sur l'application réelle (#2471, point 11)
 * Cliquet : pour chaque écran et chaque règle, le nombre de nœuds en violation ne peut que baisser
 * (référence e2e/a11y-baseline.json). Un gain se verrouille en relançant avec A11Y_BASELINE_UPDATE=1 :
 *   A11Y_BASELINE_UPDATE=1 xvfb-run -a npx playwright test --project=electron a11y
 * La mise à jour refuse toute hausse : elle n'enregistre que des baisses.
 */
import axe from 'axe-core';
import * as fs from 'fs';
import * as path from 'path';
import type { Page } from '@playwright/test';
import { test, expect, createCompetition, addFencers } from './app';
import { settleAnimations } from '../support/settle';

type Counts = Record<string, Record<string, number>>;
const BASELINE = path.join(__dirname, '..', 'a11y-baseline.json');
const UPDATE = process.env.A11Y_BASELINE_UPDATE === '1';

/** Violations WCAG 2.1 A/AA de la page : nombre de nœuds par règle */
async function audit(win: Page): Promise<Record<string, number>> {
  // Animations et transitions finies : un fondu mêle la couleur au fond (#2045)
  await win.waitForTimeout(400);
  await settleAnimations(win);
  if (process.env.A11Y_DEBUG)
    await win.evaluate(() => ((window as unknown as { __a11yDebug: boolean }).__a11yDebug = true));
  // AxeBuilder ouvre une page annexe, refusée par Electron : axe injecté par evaluate (hors CSP)
  await win.evaluate(axe.source);
  const violations = await win.evaluate(async () => {
    const w = window as unknown as {
      axe: {
        run: (
          ctx: Document,
          opts: unknown
        ) => Promise<{ violations: { id: string; nodes: unknown[] }[] }>;
      };
    };
    const res = await w.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    });
    if ((window as unknown as { __a11yDebug?: boolean }).__a11yDebug)
      for (const v of res.violations)
        for (const n of v.nodes as { target: string[]; failureSummary?: string }[])
          console.log(
            `[a11y] ${v.id} ${n.target.join(' ')} :: ${(n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 220)}`
          );
    return res.violations.map(v => [v.id, v.nodes.length] as [string, number]);
  });
  return Object.fromEntries(violations.sort());
}

/** Référence lue sans test d'existence préalable (CodeQL js/file-system-race) ; absente → {} */
function readBaseline(): Counts {
  try {
    return JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw e;
  }
}

/**
 * Hausses par rapport à la référence. A11Y_BASELINE_UPDATE=1 : écran absent → relevé brut,
 * sinon baisses verrouillées (jamais de hausse) ; seuls les écrans audités ici sont réécrits.
 */
function compare(counts: Counts): string[] {
  const baseline = readBaseline();
  const rises: string[] = [];
  const next: Counts = { ...baseline };
  for (const [screen, rules] of Object.entries(counts)) {
    if (!(screen in baseline) && UPDATE) {
      next[screen] = rules;
      continue;
    }
    const ref = baseline[screen] ?? {};
    next[screen] = {};
    for (const [rule, n] of Object.entries(rules)) {
      const max = ref[rule] ?? 0;
      if (n > max) rises.push(`${screen} › ${rule} : ${n} (référence ${max})`);
      next[screen][rule] = Math.min(n, max);
    }
  }
  if (UPDATE && rises.length === 0) {
    fs.writeFileSync(BASELINE, JSON.stringify(next, null, 2) + '\n');
  }
  return rises;
}

type Envelope = { ok: boolean; data?: unknown; error?: { message: string } };

/** Appel du contrat depuis la fenêtre ; erreur levée avec le message du moteur */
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

type Match = {
  id: string;
  isBye?: boolean;
  status?: string;
  fencerA?: { id: string } | null;
  fencerB?: { id: string } | null;
  winner?: { id: string } | null;
};

/** Matchs jouables (deux tireurs, non joués) de l'état de l'épreuve */
async function playable(win: Page, id: string, key: 'pools' | 'tableau'): Promise<Match[]> {
  const { state } = await api<{
    state: { pools: Array<{ matches: Match[] }>; tableauMatches: Match[] };
  }>(win, 'getCompetitionState', { competitionId: id });
  const all = key === 'pools' ? state.pools.flatMap(p => p.matches) : state.tableauMatches;
  // Poule : statut du match ; tableau : vainqueur désigné
  const done = (m: Match) => (key === 'pools' ? m.status === 'finished' : !!m.winner);
  return all.filter(m => !m.isBye && m.fencerA && m.fencerB && !done(m));
}

test('axe écran par écran : aucune hausse des violations (#2471)', async ({ win }) => {
  if (process.env.A11Y_DEBUG)
    win.on('console', m => m.text().startsWith('[a11y]') && console.log(m.text()));
  test.setTimeout(180_000);
  const counts: Counts = {};

  counts.accueil = await audit(win);

  await win
    .getByRole('button', { name: /nouvelle comp[eé]tition/i })
    .first()
    .click();
  await expect(win.getByLabel('Titre')).toBeVisible();
  counts['nouvelle-competition'] = await audit(win);
  // Fermée par la croix seulement (pas d'Échap ni de clic extérieur)
  await win
    .getByRole('dialog')
    .getByRole('button', { name: /fermer/i })
    .first()
    .click();
  await expect(win.getByLabel('Titre')).toBeHidden();

  await createCompetition(win, 'E2E Accessibilité');
  await addFencers(win, 6);
  counts.appel = await audit(win);

  await win.getByRole('button', { name: /tout pointer/i }).click();
  await win.getByRole('button', { name: /pr[eé]parer les poules/i }).click();
  await expect(win.getByRole('button', { name: /lancer les poules/i })).toBeVisible();
  counts.preparation = await audit(win);

  await win.getByRole('button', { name: /lancer les poules/i }).click();
  await expect(win.getByLabel(/contre .*, saisir le score/)).toHaveCount(30);
  counts.poules = await audit(win);

  expect(compare(counts)).toEqual([]);
});

test('axe : classement, tableau, résultats, Paramètres (#2471)', async ({ win }) => {
  if (process.env.A11Y_DEBUG)
    win.on('console', m => m.text().startsWith('[a11y]') && console.log(m.text()));
  test.setTimeout(240_000);
  const counts: Counts = {};
  const TITLE = 'E2E Accessibilité tableau';

  await win.getByRole('button', { name: 'Paramètres' }).first().click();
  await expect(win.getByRole('dialog')).toBeVisible();
  counts.parametres = await audit(win);
  await win.keyboard.press('Escape');
  await expect(win.getByRole('dialog')).toBeHidden();

  await createCompetition(win, TITLE);
  const comps = await api<Array<{ id: string; title: string }>>(win, 'listCompetitions', {});
  const id = comps.find(c => c.title === TITLE)!.id;
  await api(win, 'registerFencers', {
    competitionId: id,
    fencers: Array.from({ length: 8 }, (_, i) => ({
      lastName: `TIREUR${i + 1}`,
      firstName: `P${i + 1}`,
      club: `CLUB ${'ABCD'[i % 4]}`,
      ranking: i + 1,
      status: 'P',
    })),
  });
  await win.getByRole('button', { name: /revenir à la liste des comp/i }).click();
  await win.locator('.competition-card', { hasText: TITLE }).click();
  await win.getByRole('button', { name: /pr[eé]parer les poules/i }).click();
  await win.getByRole('button', { name: /lancer les poules/i }).click();
  await expect(win.getByLabel(/contre .*, saisir le score/).first()).toBeVisible();
  for (const m of await playable(win, id, 'pools')) {
    await api(win, 'recordScore', { competitionId: id, matchId: m.id, scoreA: 5, scoreB: 2 });
  }
  await win
    .getByRole('button', { name: /^classement/i })
    .first()
    .click();
  await expect(win.getByRole('button', { name: /passer au tableau/i }).first()).toBeVisible();
  counts.classement = await audit(win);

  await win
    .getByRole('button', { name: /passer au tableau/i })
    .first()
    .click();
  await expect(win.locator('.match-card').first()).toBeVisible();
  counts.tableau = await audit(win);

  // Tableau joué tour par tour : le premier nommé gagne 15-7
  for (let round = 0; round < 6; round++) {
    const left = await playable(win, id, 'tableau');
    if (left.length === 0) break;
    for (const m of left) {
      await api(win, 'recordScore', { competitionId: id, matchId: m.id, scoreA: 15, scoreB: 7 });
    }
  }
  // Finale jouée : résultats finaux générés, étape « Résultats » du bandeau
  await win.locator('.phase-step', { hasText: 'Résultats' }).click();
  await expect(win.locator('table tbody tr').first()).toBeVisible();
  counts.resultats = await audit(win);

  // Mode Club (écrans 22-24 de la revue) : bouton d'en-tête, libellé masqué en fenêtre étroite
  await win
    .getByRole('button', { name: /espace club|^club$/i })
    .first()
    .click();
  await expect(win.locator('.club-view, .club-picker, [class*="club-"]').first()).toBeVisible();
  counts.club = await audit(win);

  expect(compare(counts)).toEqual([]);
});
