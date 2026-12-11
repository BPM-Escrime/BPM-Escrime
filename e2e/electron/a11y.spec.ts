/**
 * BPM - Escrime - Audit axe (WCAG 2.1 A/AA) écran par écran sur l'application réelle (#2471, point 11)
 * Cliquet : pour chaque écran et chaque règle, le nombre de nœuds en violation ne peut que baisser
 * (référence e2e/a11y-baseline.json). Un gain se verrouille en relançant avec A11Y_BASELINE_UPDATE=1 :
 *   A11Y_BASELINE_UPDATE=1 xvfb-run -a npx playwright test --project=electron a11y
 * La mise à jour refuse toute hausse : elle n'enregistre que des baisses.
 */
import * as path from 'path';
import type { Page } from '@playwright/test';
import { test, expect, createCompetition, addFencers } from './app';
import {
  audit as auditAxe,
  auditDisabledReasons,
  compare,
  relayA11yDebug,
  type Counts,
} from '../support/axeRatchet';

const BASELINE = path.join(__dirname, '..', 'a11y-baseline.json');

/** Violations axe de l'écran, plus les boutons désactivés qui ne disent pas pourquoi (#2638) */
async function audit(win: Page): Promise<Record<string, number>> {
  return { ...(await auditAxe(win)), ...(await auditDisabledReasons(win)) };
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
  relayA11yDebug(win);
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

  expect(compare(counts, BASELINE)).toEqual([]);
});

test('axe : classement, tableau, résultats, Paramètres (#2471)', async ({ win }) => {
  relayA11yDebug(win);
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

  expect(compare(counts, BASELINE)).toEqual([]);
});
