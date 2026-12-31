/**
 * BPM - Escrime - Squelette du tableau préparé pendant les poules (#1966, lot 1)
 * Fonctions pures : estimation de l'effectif qualifié, squelette sans noms (rangs de
 * qualification, exempts possibles), contrôle d'un effectif réel contre le squelette et
 * remplissage par `buildTableauMatches` (mêmes identifiants de match). Ni heure, ni hasard,
 * ni état : la commande et l'affichage viennent dans les lots suivants.
 * Licensed under GPL-3.0
 */
import type { AdvancementRule, PoolRanking } from '../../types';
import { getAdvancementCount } from '../ranking/advancement';
import { buildTableauMatches, generateFIESeeding } from './tableauCalculations';
import type { TableauMatch } from './tableauTypes';
import { calculateTableSize } from './tableSeeding';

/** Fourchette d'effectif qualifié : valeur attendue et bornes */
export interface QualifiedEstimate {
  expected: number;
  min: number;
  max: number;
}

export interface QualifiedEstimateInput {
  /** Tireurs pointés */
  checkedIn: number;
  /** Forfaits et abandons connus */
  withdrawn?: number;
  /** Règle de qualification de la formule (absente : tous passent) */
  advancement?: AdvancementRule;
  /** Abandons encore possibles d'ici la fin des poules (retirés de la borne basse) */
  absenceMargin?: number;
  /** Ex aequo à la barre possibles en plus du quota (ajoutés à la borne haute) */
  tieMargin?: number;
  /** Effectif réel, quand toutes les poules sont closes : fourchette réduite à ce nombre */
  realCount?: number;
}

/** Estimation de l'effectif qualifié avant la fin des poules (bornes au pointage) */
export function estimateQualified(input: QualifiedEstimateInput): QualifiedEstimate {
  if (input.realCount !== undefined) {
    const n = Math.max(0, input.realCount);
    return { expected: n, min: n, max: n };
  }
  const active = Math.max(0, input.checkedIn - (input.withdrawn ?? 0));
  const quota = getAdvancementCount(active, input.advancement) ?? active;
  const expected = Math.min(quota, active);
  const min = Math.max(0, expected - Math.max(0, input.absenceMargin ?? 0));
  const max = Math.min(active, expected + Math.max(0, input.tieMargin ?? 0));
  return { expected, min, max };
}

/** Case du premier tour : une paire de têtes de série, identifiée comme `buildTableauMatches` */
export interface SkeletonSlot {
  /** `${size}-${position}`, identique au match réel */
  matchId: string;
  position: number;
  seedA: number;
  seedB: number;
  /** Exempt quand il y a moins de qualifiés que ce rang (plus grande tête de la paire) */
  byeIfQualifiedBelow: number;
  /** Exempt possible dans la fourchette : pas d'arbitre posé d'avance */
  byePossible: boolean;
}

export interface TableauSkeleton {
  size: number;
  estimate: QualifiedEstimate;
  /** Vrai quand toute la fourchette tient dans la même taille de tableau */
  sizeIsCertain: boolean;
  slots: SkeletonSlot[];
}

/** Squelette du tableau : taille (depuis la valeur attendue) et premier tour sans noms */
export function buildTableauSkeleton(
  estimate: QualifiedEstimate,
  /** Taille figée à la création (docs/adr/0126) ; absente : celle de l'estimation */
  size: number = calculateTableSize(Math.max(estimate.expected, 2))
): TableauSkeleton {
  const sizeIsCertain =
    calculateTableSize(Math.max(estimate.min, 2)) === calculateTableSize(Math.max(estimate.max, 2));
  const seeding = generateFIESeeding(size);
  const slots: SkeletonSlot[] = [];
  for (let i = 0; i < size / 2; i++) {
    const seedA = seeding[i * 2];
    const seedB = seeding[i * 2 + 1];
    const threshold = Math.max(seedA, seedB);
    slots.push({
      matchId: `${size}-${i}`,
      position: i,
      seedA,
      seedB,
      byeIfQualifiedBelow: threshold,
      byePossible: threshold > estimate.min && threshold <= estimate.max,
    });
  }
  return { size, estimate, sizeIsCertain, slots };
}

/** Exempt du squelette pour un effectif donné */
const isBye = (slot: SkeletonSlot, qualified: number): boolean =>
  qualified < slot.byeIfQualifiedBelow;

/** Contrôle d'un effectif réel contre le squelette */
export interface SkeletonCheck {
  /** Taille de tableau que donne l'effectif réel */
  size: number;
  /** Vrai : l'effectif change la taille, rien ne doit être reconstruit sans le DT */
  sizeChanged: boolean;
  /** Exempts et matchs réels, sur le squelette (ignorés si la taille change) */
  byes: number;
  realBouts: number;
  /** Matchs dont l'exempt change entre la valeur attendue et l'effectif réel */
  flippedMatchIds: string[];
}

export function checkTableauSkeleton(
  skeleton: TableauSkeleton,
  qualifiedCount: number
): SkeletonCheck {
  const size = calculateTableSize(Math.max(qualifiedCount, 2));
  const sizeChanged = size !== skeleton.size;
  const byes = skeleton.slots.filter(s => isBye(s, qualifiedCount)).length;
  const expected = skeleton.estimate.expected;
  const flippedMatchIds = skeleton.slots
    .filter(s => isBye(s, expected) !== isBye(s, qualifiedCount))
    .map(s => s.matchId);
  return {
    size,
    sizeChanged,
    byes,
    realBouts: skeleton.size / 2 - byes,
    flippedMatchIds,
  };
}

export type SkeletonFillResult =
  { ok: true; matches: TableauMatch[] } | { ok: false; reason: 'size_changed'; size: number };

/**
 * Remplit le squelette avec les qualifiés réels (rang k → tireur classé k). Refusé si la taille
 * change : le tableau n'est jamais reconstruit en silence.
 */
export function fillTableauSkeleton(
  skeleton: TableauSkeleton,
  qualified: PoolRanking[],
  options: { playAllPositions?: boolean; thirdPlaceMatch?: boolean } = {}
): SkeletonFillResult {
  const size = calculateTableSize(Math.max(qualified.length, 2));
  if (size !== skeleton.size) return { ok: false, reason: 'size_changed', size };
  const matches = buildTableauMatches(
    qualified,
    skeleton.size,
    options.playAllPositions ?? false,
    options.thirdPlaceMatch ?? false
  );
  return { ok: true, matches };
}

/** Squelette tel que le moteur le sert (docs/adr/0126) : taille figée, estimation courante */
export interface TableauSkeletonView extends TableauSkeleton {
  /** Taille que donne l'estimation courante : différente de `size`, le DT est alerté */
  expectedSize: number;
}

export interface FormulaEstimateInput {
  /** Tireurs pointés, forfaits, abandons et exclus compris */
  checkedIn: number;
  withdrawn: number;
  /** Règle de chaque tour de poules, dans l'ordre (absente : tous passent) */
  rules: ReadonlyArray<AdvancementRule | undefined>;
  /** Effectif réel, quand le dernier tour de poules est clos */
  realCount?: number;
}

/** Estimation à travers les tours de poules (docs/adr/0126 §2) : marge basse 1, haute 2 */
export function estimateFromRounds(input: FormulaEstimateInput): QualifiedEstimate {
  let active = Math.max(0, input.checkedIn - input.withdrawn);
  for (const rule of input.rules.slice(0, -1)) {
    active = Math.min(active, getAdvancementCount(active, rule) ?? active);
  }
  const last = input.rules[input.rules.length - 1];
  return estimateQualified({
    checkedIn: active,
    advancement: last,
    absenceMargin: 1,
    // Ex aequo à la barre : en plus du quota seulement quand ils sont tous retenus (ADR-0040)
    tieMargin: (last?.ties ?? 'all') === 'all' ? 2 : 0,
    realCount: input.realCount,
  });
}

export function skeletonView(estimate: QualifiedEstimate, size: number): TableauSkeletonView {
  return {
    ...buildTableauSkeleton(estimate, size),
    expectedSize: calculateTableSize(Math.max(estimate.expected, 2)),
  };
}
