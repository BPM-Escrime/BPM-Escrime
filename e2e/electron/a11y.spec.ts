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

type Counts = Record<string, Record<string, number>>;
const BASELINE = path.join(__dirname, '..', 'a11y-baseline.json');
const UPDATE = process.env.A11Y_BASELINE_UPDATE === '1';

/** Violations WCAG 2.1 A/AA de la page : nombre de nœuds par règle */
async function audit(win: Page): Promise<Record<string, number>> {
  // Animations finies : contraste mesuré sur l'état stable
  await win.waitForTimeout(400);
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

  // Première référence : relevé brut (A11Y_BASELINE_UPDATE=1 sans fichier)
  if (UPDATE && !fs.existsSync(BASELINE)) {
    fs.writeFileSync(BASELINE, JSON.stringify(counts, null, 2) + '\n');
  }
  const baseline: Counts = fs.existsSync(BASELINE)
    ? JSON.parse(fs.readFileSync(BASELINE, 'utf8'))
    : {};
  const rises: string[] = [];
  const next: Counts = {};
  for (const [screen, rules] of Object.entries(counts)) {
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
  expect(rises).toEqual([]);
});
