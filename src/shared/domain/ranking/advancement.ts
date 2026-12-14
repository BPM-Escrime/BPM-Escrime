/**
 * BPM - Escrime - Nombre de qualifiés d'une règle de qualification (percentage, fixed_count,
 * fixed_bracket) : tour suivant, tableau, scission (docs/adr/0036, 0039). Coupe à la barre et
 * ex aequo (docs/adr/0040). Domaine pur.
 * Licensed under GPL-3.0
 */
import type { AdvancementRule, TiesAtBar } from '../../types';
import { entryRankValue } from '../fencers/entryRank';

const positive = (n: unknown): number | undefined =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : undefined;

/**
 * Nombre de qualifiés selon la règle (undefined = tous).
 * `pool_winner` est géré à part (vainqueurs de poule) : undefined ici. `pool_heads` : `count`.
 */
export function getAdvancementCount(
  activeCount: number,
  rule: AdvancementRule | undefined
): number | undefined {
  if (!rule) return undefined;
  switch (rule.mode) {
    case 'percentage': {
      const pct = rule.percentage ?? 100;
      if (pct >= 100) return undefined;
      return Math.max(1, Math.round((activeCount * pct) / 100));
    }
    case 'fixed_count':
    case 'pool_heads':
      // Têtes de poule : `count` qualifiés, choisis rang de poule par rang (poolHeads.ts)
      return positive(rule.count);
    case 'fixed_bracket': {
      const target = positive(rule.count);
      if (!target) return undefined;
      return [2, 4, 8, 16, 32, 64, 128, 256].filter(s => s <= target).pop() ?? 2;
    }
    default:
      return undefined;
  }
}

/** Ex aequo à la barre quand ils dépassent le quota (docs/adr/0040) */
export interface TiedAtBar {
  /** Rang partagé à la barre */
  rank: number;
  /** Ex aequo à ce rang, dans l'ordre du classement */
  fencerIds: string[];
  /** Places restantes pour eux sous le quota */
  places: number;
}

/** Ligne de classement coupée : rang, rang d'entrée (`fencer.ranking`) et nom du tireur */
interface CutRow {
  rank: number;
  fencer: { id: string; ranking?: number; lastName?: string; firstName?: string };
}

/** Rang d'entrée du tour par défaut : `fencer.ranking` (classement initial, puis place au tour) */
const fencerEntryRank = (r: CutRow): number | undefined => r.fencer.ranking;
const nameOf = (r: CutRow) => `${r.fencer.lastName ?? ''} ${r.fencer.firstName ?? ''}`.trim();

/**
 * Coupe à la barre, une seule pour le tour suivant, le tableau et la scission par rang
 * (docs/adr/0040). `sorted` : classement trié par rang, tireurs à couper seulement.
 * `count` absent ou ≥ effectif : tout le monde passe. Ex aequo à la barre au-delà du quota :
 * 'all' les garde tous ; 'initial_ranking' les départage par le rang d'entrée du tour
 * (`entryRank`, par défaut `fencer.ranking`) ; rang d'entrée égal ou absent : ordre du
 * classement (rang), puis nom ; le quota est tenu. 'draw' les tire au sort avec le hasard
 * injecté `random` (quota tenu) ; sans `random` (affichage avant la coupe), ils restent tous.
 * 'barrage' (docs/adr/0049) : ordre du barrage clos `barrageOrder` (quota tenu) ; sans barrage
 * clos, ils restent tous (la commande refuse alors `barrage_pending`).
 */
export function cutAtBar<T extends CutRow>(
  sorted: readonly T[],
  count: number | undefined,
  ties: TiesAtBar | undefined = 'all',
  entryRank: (row: T) => number | undefined = fencerEntryRank,
  random?: () => number,
  /** Ordre du barrage clos (identifiants des ex aequo, ADR-0049) */
  barrageOrder?: readonly string[]
): { qualified: T[]; eliminated: T[]; tiedAtBar: TiedAtBar | null } {
  if (count === undefined || count >= sorted.length) {
    return { qualified: [...sorted], eliminated: [], tiedAtBar: null };
  }
  if (count <= 0) return { qualified: [], eliminated: [...sorted], tiedAtBar: null };
  const barRank = sorted[count - 1].rank;
  let start = count - 1;
  while (start > 0 && sorted[start - 1].rank === barRank) start--;
  let end = count;
  while (end < sorted.length && sorted[end].rank === barRank) end++;
  if (end === count) {
    return { qualified: sorted.slice(0, count), eliminated: sorted.slice(count), tiedAtBar: null };
  }
  const tied = sorted.slice(start, end);
  const places = count - start;
  const tiedAtBar = { rank: barRank, fencerIds: tied.map(r => r.fencer.id), places };
  if (ties === 'draw' && random) {
    // Tirage au sort (par analogie avec FIE o.73.2.f, départage de rang ; la règle FIE de la barre
    // est o.73.3, tous qualifiés) : mélange de Fisher-Yates des ex aequo, hasard injecté
    const drawn = [...tied];
    for (let i = drawn.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [drawn[i], drawn[j]] = [drawn[j], drawn[i]];
    }
    return {
      qualified: [...sorted.slice(0, start), ...drawn.slice(0, places)],
      eliminated: [...drawn.slice(places), ...sorted.slice(end)],
      tiedAtBar,
    };
  }
  if (ties === 'barrage' && barrageOrder && tied.every(r => barrageOrder.includes(r.fencer.id))) {
    const at = (r: T) => barrageOrder.indexOf(r.fencer.id);
    const ordered = [...tied].sort((a, b) => at(a) - at(b));
    return {
      qualified: [...sorted.slice(0, start), ...ordered.slice(0, places)],
      eliminated: [...ordered.slice(places), ...sorted.slice(end)],
      tiedAtBar,
    };
  }
  if (ties !== 'initial_ranking') {
    return { qualified: sorted.slice(0, end), eliminated: sorted.slice(end), tiedAtBar };
  }
  // Rang d'entrée absent, 0 ou négatif : non classé, après les classés (#2673)
  const entry = (r: T) => entryRankValue(entryRank(r)) ?? Number.POSITIVE_INFINITY;
  const byEntry = tied
    .map((r, i) => ({ r, i }))
    .sort(
      (a, b) =>
        entry(a.r) - entry(b.r) ||
        a.r.rank - b.r.rank ||
        nameOf(a.r).localeCompare(nameOf(b.r), 'fr') ||
        a.i - b.i
    )
    .map(x => x.r);
  // Départagés : dans l'ordre du rang d'entrée, de part et d'autre de la barre
  return {
    qualified: [...sorted.slice(0, start), ...byEntry.slice(0, places)],
    eliminated: [...byEntry.slice(places), ...sorted.slice(end)],
    tiedAtBar,
  };
}

/** Réglage des ex aequo à la barre (ADR-0040, ADR-0049) : 'all', 'initial_ranking', 'draw', 'barrage' */
export function tiesIssue(ties: unknown): string | null {
  if (
    ties === undefined ||
    ties === 'all' ||
    ties === 'initial_ranking' ||
    ties === 'draw' ||
    ties === 'barrage'
  )
    return null;
  return 'ex aequo à la barre : all, initial_ranking, draw ou barrage attendu';
}

/** Qualifiés d'un tour de poules, par poule et au classement général (indice) */
export interface PoolQualifierSplit {
  /** Qualifiés pris dans chaque poule (rangs de poule pris en entier) */
  perPool: number;
  /** Qualifiés pris au classement général du tour, ex aequo à la barre compris */
  byIndex: number;
}

/**
 * Partage des qualifiés réels d'un tour de poules (`NbQualifiesParPoule`, `NbQualifiesParIndice`
 * du XML FIE, docs/adr/0076) : `pool_winner`, 1 par poule et 0 à l'indice ; `pool_heads`, les rangs
 * de poule pris en entier (`count` / nombre de poules, arrondi en dessous) par poule, le reste des
 * qualifiés réels (ex aequo à la barre compris, docs/adr/0040) à l'indice ; autres règles, aucun
 * par poule, tous à l'indice. Exemptés du tour non comptés : `qualified` ne les contient pas.
 * Formule sans suite (pas de règle, aucun qualifié) : 0 et 0. Tableau pas encore tiré (aucun
 * qualifié réel) : la part par poule suit quand même la règle.
 */
export function poolQualifierSplit(
  rule: AdvancementRule | undefined,
  poolCount: number,
  qualified: number
): PoolQualifierSplit {
  const pools = Math.max(0, Math.floor(poolCount));
  if (pools === 0) return { perPool: 0, byIndex: Math.max(0, qualified) };
  if (rule?.mode === 'pool_winner') return { perPool: 1, byIndex: 0 };
  const perPool = rule?.mode === 'pool_heads' ? Math.floor((positive(rule.count) ?? 0) / pools) : 0;
  return { perPool, byIndex: Math.max(0, qualified - perPool * pools) };
}
