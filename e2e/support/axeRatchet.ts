/**
 * BPM - Escrime - Audit axe (WCAG 2.1 A/AA) en cliquet, commun à l'application et aux pages
 * distantes (#2471, #2638).
 * Pour chaque écran et chaque règle, le nombre de nœuds en violation ne peut que baisser par
 * rapport à une référence JSON. Un gain se verrouille avec A11Y_BASELINE_UPDATE=1 ; la mise à
 * jour refuse toute hausse : elle n'enregistre que des baisses (et les écrans nouveaux).
 * A11Y_DEBUG=1 : chaque nœud en violation est écrit dans la console de la page (« [a11y] … »).
 */
import axe from 'axe-core';
import * as fs from 'fs';
import type { Page } from '@playwright/test';
import { settleAnimations } from './settle';

/** Écran → règle → nombre de nœuds en violation */
export type Counts = Record<string, Record<string, number>>;

const UPDATE = process.env.A11Y_BASELINE_UPDATE === '1';
const DEBUG = !!process.env.A11Y_DEBUG;

/** Relaie à la sortie du test les lignes « [a11y] » de la page (A11Y_DEBUG=1) */
export function relayA11yDebug(page: Page, screen = ''): void {
  if (!DEBUG) return;
  page.on('console', m => {
    if (m.text().startsWith('[a11y]')) console.log(screen ? `${screen} ${m.text()}` : m.text());
  });
}

/** Violations WCAG 2.1 A/AA de la page : nombre de nœuds par règle */
export async function audit(page: Page): Promise<Record<string, number>> {
  // Animations et transitions finies : un fondu mêle la couleur au fond (#2045)
  await page.waitForTimeout(400);
  await settleAnimations(page);
  // AxeBuilder ouvre une page annexe, refusée par Electron : axe injecté par evaluate (hors CSP)
  await page.evaluate(axe.source);
  const violations = await page.evaluate(async debug => {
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
    if (debug)
      for (const v of res.violations)
        for (const n of v.nodes as { target: string[]; failureSummary?: string }[])
          console.log(
            `[a11y] ${v.id} ${n.target.join(' ')} :: ${(n.failureSummary ?? '').replace(/\s+/g, ' ').slice(0, 220)}`
          );
    return res.violations.map(v => [v.id, v.nodes.length] as [string, number]);
  }, DEBUG);
  return Object.fromEntries(violations.sort());
}

/** Règle maison du cliquet : bouton désactivé qui ne dit pas pourquoi (#2638) */
export const DISABLED_REASON_RULE = 'bpm-disabled-reason';

/**
 * Boutons désactivés visibles dont la raison n'est pas lisible au clavier et par un lecteur
 * d'écran : attribut `disabled` (hors tabulation, donc raison inatteignable) ou `aria-disabled`
 * sans description (`aria-describedby` vers un texte). Une action en cours (`aria-busy`) n'a pas
 * de raison à donner. Résultat au format d'`audit` : { règle: nombre de nœuds }, vide si aucun.
 */
export async function auditDisabledReasons(page: Page): Promise<Record<string, number>> {
  const count = await page.evaluate(debug => {
    const shown = (el: Element) =>
      el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const described = (el: Element) =>
      (el.getAttribute('aria-describedby') ?? '')
        .split(/\s+/)
        .some(id => !!id && !!document.getElementById(id)?.textContent?.trim());
    const nodes = [...document.querySelectorAll('button, [role="button"]')].filter(el => {
      if (!shown(el) || el.getAttribute('aria-busy') === 'true') return false;
      if (el.matches(':disabled')) return true;
      return el.getAttribute('aria-disabled') === 'true' && !described(el);
    });
    if (debug)
      for (const el of nodes)
        console.log(
          `[a11y] bpm-disabled-reason ${el.tagName.toLowerCase()}.${String(el.className).replace(/\s+/g, '.')} :: « ${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 80)} »`
        );
    return nodes.length;
  }, DEBUG);
  return count > 0 ? { [DISABLED_REASON_RULE]: count } : {};
}

/** Référence lue sans test d'existence préalable (CodeQL js/file-system-race) ; absente → {} */
function readBaseline(file: string): Counts {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw e;
  }
}

/**
 * Hausses par rapport à la référence. A11Y_BASELINE_UPDATE=1 : écran absent → relevé brut,
 * sinon baisses verrouillées (jamais de hausse) ; seuls les écrans audités ici sont réécrits.
 */
export function compare(counts: Counts, baselineFile: string): string[] {
  const baseline = readBaseline(baselineFile);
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
    fs.writeFileSync(baselineFile, JSON.stringify(next, null, 2) + '\n');
  }
  return rises;
}
