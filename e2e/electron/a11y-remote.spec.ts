/**
 * BPM - Escrime - Audit axe (WCAG 2.1 A/AA) des pages distantes dans un navigateur réel (#2638)
 * Les pages des tablettes, des écrans et du public (src/remote) sont servies par l'application
 * réelle (épreuve en poules, saisie distante démarrée) et ouvertes dans Chromium : styles
 * calculés, donc contrastes compris — ce que le contrôle statique jsdom
 * (src/remote/a11yPages.test.ts) ne voit pas.
 * Cliquet : pour chaque page et chaque règle, le nombre de nœuds en violation ne peut que baisser
 * (référence e2e/a11y-remote-baseline.json). Un gain se verrouille en relançant avec
 * A11Y_BASELINE_UPDATE=1 :
 *   A11Y_BASELINE_UPDATE=1 xvfb-run -a npx playwright test --project=electron a11y-remote
 * A11Y_DEBUG=1 liste les nœuds en violation.
 */
import * as path from 'path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { test, expect, createCompetition } from './app';
import { audit, compare, relayA11yDebug, type Counts } from '../support/axeRatchet';

const BASELINE = path.join(__dirname, '..', 'a11y-remote-baseline.json');
const TITLE = 'E2E Accessibilité distante';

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

/**
 * Pages auditées : clé de la référence → chemin. Une page par fichier de src/remote servi par la
 * saisie distante d'une épreuve individuelle ; les pages d'équipe et d'entraînement s'ouvrent
 * dans leur état d'attente (pas de rencontre, pas de séance).
 */
function remotePages(competitionId: string, fencerId: string): Array<[string, string]> {
  return [
    ['lobby', '/lobby'],
    ['connexion', '/login?arena=arena1&return=%2Farene1%2Farbitre'],
    // Tablette d'arbitre d'abord : elle lance le match que les écrans suivants affichent
    ['arbitre', '/arene1/arbitre'],
    ['arene', '/arene1'],
    ['poule', '/arene1/poule'],
    ['public', '/arene1/public'],
    ['matchs', '/arene1/matchs'],
    ['journal', '/arene1/journal'],
    ['overlay', '/arene1/overlay'],
    ['overlay-config', '/overlay-config'],
    ['kiosk', '/kiosk'],
    ['journee', '/journee'],
    ['tireur', `/tireur/${fencerId}`],
    ['resultats', `/competition/${competitionId}/results`],
    ['pointage-autonome', `/competition/${competitionId}/checkin`],
    ['appel', '/appel'],
    ['inscription', '/register'],
    ['poule-ocr', '/poule-ocr'],
    ['formateur', '/formateur'],
    ['demo', '/demo'],
    ['entrainement-lobby', '/entrainement-lobby'],
    ['equipe', '/equipe1'],
    ['equipe-arbitre', '/equipe1/arbitre'],
  ];
}

/** Page ouverte, données reçues (Socket.IO en WebSocket : hors du décompte « networkidle ») */
async function open(browser: Browser, origin: string, key: string, route: string): Promise<Page> {
  // Tablette en paysage : la taille des pages d'arbitrage
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  relayA11yDebug(page, key);
  const res = await page.goto(origin + route);
  expect(res?.status(), `${key} : ${route}`).toBe(200);
  // Une redirection vers la connexion ferait auditer la mauvaise page sous cette clé
  expect(new URL(page.url()).pathname, `${key} : page servie`).toBe(route.split('?')[0]);
  await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => undefined);
  return page;
}

test('axe sur les pages distantes : aucune hausse des violations (#2638)', async ({
  win,
}, testInfo) => {
  test.setTimeout(300_000);
  // Port propre au processus de test (le serveur de dev occupe 8066)
  const remotePort = 18000 + (testInfo.workerIndex % 50) * 20 + 11;
  const origin = `http://127.0.0.1:${remotePort}`;

  await createCompetition(win, TITLE);
  const comps = await api<Array<{ id: string; title: string }>>(win, 'listCompetitions', {});
  const id = comps.find(c => c.title === TITLE)!.id;
  await api(win, 'registerFencers', {
    competitionId: id,
    fencers: Array.from({ length: 10 }, (_, i) => ({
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
  await expect(win.getByLabel(/contre .*, saisir le score/)).toHaveCount(40); // 2 poules de 5

  const { state } = await api<{
    state: { pools: Array<{ fencers: Array<{ id: string }> }> };
  }>(win, 'getCompetitionState', { competitionId: id });
  const fencerId = state.pools[0].fencers[0].id;

  await win.evaluate(
    ({ cid, port }) => localStorage.setItem(`bellepoule-remote-port-${cid}`, String(port)),
    { cid: id, port: remotePort }
  );
  await win
    .getByRole('button', { name: /saisie distante/i })
    .first()
    .click();
  await win.getByLabel(/activer https/i).uncheck();
  await win.getByRole('button', { name: /d[eé]marrer la saisie distante/i }).click();
  await expect(win.getByRole('button', { name: /arr[eê]ter la saisie distante/i })).toBeVisible();

  const counts: Counts = {};
  const browser = await chromium.launch();
  try {
    for (const [key, route] of remotePages(id, fencerId)) {
      const page = await open(browser, origin, key, route);
      counts[key] = await audit(page);
      if (key === 'arbitre') {
        // Match en cours : chrono, scores, cartons, barre d'actions
        await page
          .getByText(/TIREUR\d+ vs TIREUR\d+/)
          .first()
          .click();
        await page.locator('#btn-start').click();
        await page.locator('#score-a').click();
        counts['arbitre-match'] = await audit(page);
        // Fin de match : fenêtre de validation
        await page.locator('#btn-finish').click();
        await expect(page.locator('#finish-modal .modal-btn-confirm')).toBeVisible();
        counts['arbitre-fin'] = await audit(page);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }

  expect(compare(counts, BASELINE)).toEqual([]);
});
