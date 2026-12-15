/**
 * BPM - Escrime - Consolante (docs/adr/0078) : tableau à part pour les éliminés du tour de poules
 * qui précède le tableau, les perdants du premier tour joué du tableau, ou les deux. Réglage
 * `plate` de la phase tableau. Dérivée des faits (ADR-0017) : construite par le moteur seul dès
 * que ses entrants sont connus, relue par l'écran. Elle a son propre classement ; le classement
 * officiel ne change pas (FIE o.82). Domaine pur.
 * Licensed under GPL-3.0
 */

import type { Fencer, PoolRanking } from '../../types';
import {
  deriveFirstRound,
  isBracketComplete,
  type FinalResult,
  type TableauMatch,
} from './tableauTypes';
import { calculateFinalResults, generateBracketMatches } from './tableauCalculations';
import { takesFirstRoundLosers, takesPoolEliminated, type PlateSettings } from './plateSettings';

export {
  PLATE_ENTRANTS,
  isPlateSettings,
  takesFirstRoundLosers,
  takesPoolEliminated,
  type PlateEntrants,
  type PlateSettings,
} from './plateSettings';

/** Consolante construite, rangée dans l'état de session à côté des tableaux de classement */
export interface PlateTableau {
  /** `plate`, préfixé par le groupe d'un tableau séparé (docs/adr/0024) */
  id: string;
  size: number;
  matches: TableauMatch[];
  isComplete: boolean;
  /** Entrants dans l'ordre de placement (identifiants), figés au premier match joué */
  entrants: string[];
}

/** Préfixe des matchs de la consolante : `plate-<tour>-<position>` */
export const PLATE_ID = 'plate';

/** Consolante lue dans l'état de session (forme vérifiée) ; null : absente ou illisible */
export function plateStateOf(v: unknown): PlateTableau | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const p = v as Partial<PlateTableau>;
  if (typeof p.id !== 'string' || typeof p.size !== 'number' || !Array.isArray(p.matches))
    return null;
  return {
    id: p.id,
    size: p.size,
    matches: p.matches,
    isComplete: !!p.isComplete,
    entrants: Array.isArray(p.entrants) ? p.entrants : [],
  };
}

/** Match de la consolante (identifiant `plate-…`, préfixé ou non par un groupe) */
export const isPlateMatchId = (id: string): boolean => /(^|:)plate-\d+-\d+$/.test(id);

/**
 * Perdants du premier tour joué du tableau principal (exempts écartés), dans l'ordre d'entrée
 * au tableau (`seedA` / `seedB` du match, puis position) ; null tant que ce tour n'est pas fini.
 */
export function firstRoundLosers(main: TableauMatch[]): Fencer[] | null {
  const size = deriveFirstRound(main);
  if (size === 0) return null;
  const played = main.filter(m => m.round === size && !m.isBye && m.fencerA && m.fencerB);
  if (played.some(m => !m.winner)) return null;
  const losers = played.map((m, i) => {
    const aWon = m.winner!.id === m.fencerA!.id;
    return {
      fencer: (aWon ? m.fencerB : m.fencerA)!,
      seed: (aWon ? m.seedB : m.seedA) ?? Number.MAX_SAFE_INTEGER,
      order: i,
    };
  });
  losers.sort((a, b) => a.seed - b.seed || a.order - b.order);
  return losers.map(l => l.fencer);
}

/**
 * Éliminés du tour de poules qui précède le tableau : tireurs du dernier tour de poules absents
 * du tableau, dans l'ordre du classement général des poules ; retirés (abandon, forfait,
 * exclusion) écartés.
 */
export function poolEliminated(
  overall: PoolRanking[],
  lastRoundFencerIds: ReadonlySet<string>,
  main: TableauMatch[],
  isWithdrawnId: (id: string) => boolean
): Fencer[] {
  const placed = new Set<string>();
  for (const m of main) {
    if (m.fencerA) placed.add(m.fencerA.id);
    if (m.fencerB) placed.add(m.fencerB.id);
  }
  return [...overall]
    .sort((a, b) => a.rank - b.rank)
    .filter(
      r =>
        lastRoundFencerIds.has(r.fencer.id) &&
        !placed.has(r.fencer.id) &&
        !isWithdrawnId(r.fencer.id)
    )
    .map(r => r.fencer);
}

/**
 * Entrants de la consolante dans l'ordre du classement officiel : perdants du premier tour (rang
 * d'entrée au tableau), puis éliminés des poules (rang de poules). null : entrants pas encore
 * connus (premier tour en cours).
 */
export function plateEntrants(
  settings: PlateSettings,
  main: TableauMatch[],
  eliminated: Fencer[]
): Fencer[] | null {
  const losers = takesFirstRoundLosers(settings) ? firstRoundLosers(main) : [];
  if (losers === null) return null;
  return [...losers, ...(takesPoolEliminated(settings) ? eliminated : [])];
}

/** Puissance de 2 supérieure ou égale (2 au moins) */
const plateSize = (n: number): number => {
  let size = 2;
  while (size < n) size *= 2;
  return size;
};

/** Classement des entrants (rang = ordre d'entrée) : grille et départage du classement */
const entrantRanking = (fencers: Fencer[]): PoolRanking[] =>
  fencers.map((fencer, i) => ({
    fencer,
    rank: i + 1,
    victories: 0,
    defeats: 0,
    matchesPlayed: 0,
    touchesScored: 0,
    touchesReceived: 0,
    index: 0,
    ratio: 0,
  }));

/**
 * Consolante des entrants : placement strict sur la grille FIE (`generateSeedingChart`), exempts
 * aux premiers rangs, petite finale selon le réglage ; pas de tirage (docs/adr/0045). null :
 * moins de 2 entrants. `group` : tableau séparé, identifiants préfixés (docs/adr/0024).
 */
export function buildPlate(
  entrants: Fencer[],
  thirdPlace: boolean,
  group: string | null = null
): PlateTableau | null {
  if (entrants.length < 2) return null;
  const size = plateSize(entrants.length);
  const prefix = (id: string) => (group ? `${group}:${id}` : id);
  const matches = generateBracketMatches(entrantRanking(entrants), size, thirdPlace, PLATE_ID).map(
    m => ({ ...m, id: prefix(m.id) })
  );
  return {
    id: prefix(PLATE_ID),
    size,
    matches,
    isComplete: isBracketComplete(matches),
    entrants: entrants.map(f => f.id),
  };
}

/** Match joué (score ou vainqueur hors exemption) */
const playedMatch = (m: TableauMatch): boolean =>
  (m.scoreA !== null && m.scoreB !== null) || (!!m.winner && !m.isBye);

/**
 * Consolante commencée : un de ses matchs est joué (score, forfait, abandon). Ses entrants sont
 * alors figés (docs/adr/0078)
 */
export function plateStarted(plate: PlateTableau | null | undefined): boolean {
  return !!plate && plate.matches.some(playedMatch);
}

/**
 * Consolante à jour après une décision : créée dès que ses entrants sont connus (au tirage pour
 * `pool`, à la fin du premier tour pour `firstRound` et `both`), puis marquée terminée. Tant
 * qu'aucun de ses matchs n'est joué, elle suit ses entrants : reconstruite s'ils changent, retirée
 * s'ils ne sont plus connus. Commencée, elle ne change plus d'entrants. Sans réglage : aucune.
 */
export function syncPlate(
  current: PlateTableau | null,
  settings: PlateSettings | undefined,
  main: TableauMatch[],
  eliminated: Fencer[],
  group: string | null = null
): PlateTableau | null {
  if (!settings) return null;
  if (current && plateStarted(current)) {
    const isComplete = isBracketComplete(current.matches);
    return isComplete === current.isComplete ? current : { ...current, isComplete };
  }
  const entrants = plateEntrants(settings, main, eliminated);
  if (
    current &&
    entrants &&
    entrants.length === current.entrants.length &&
    entrants.every((f, i) => f.id === current.entrants[i])
  )
    return current;
  return entrants ? buildPlate(entrants, settings.thirdPlace, group) : null;
}

/**
 * Consolante relue dans l'état terminée, ou absente (docs/adr/0078) : l'écran attend sa fin
 * avant le classement final, comme le moteur (plateDone)
 */
export function plateSettled(plate: PlateTableau | null | undefined): boolean {
  return !plate || isBracketComplete(plate.matches);
}

/**
 * Consolante terminée, ou sans objet : la phase tableau l'attend (docs/adr/0078). Sans réglage,
 * ou avec moins de 2 entrants une fois le premier tour fini : rien à attendre.
 */
export function plateDone(
  plate: PlateTableau | null | undefined,
  settings: PlateSettings | undefined,
  main: TableauMatch[],
  eliminated: Fencer[]
): boolean {
  if (!settings) return true;
  if (plate) return plateSettled(plate);
  const entrants = plateEntrants(settings, main, eliminated);
  return entrants !== null && entrants.length < 2;
}

/**
 * Classement de la consolante, à part du classement officiel : vainqueur, finaliste, 3e (ex aequo
 * sans petite finale), puis par tour, au rang d'entrée. Vide tant que la finale n'est pas jouée.
 */
export function plateRanking(plate: PlateTableau | null | undefined): FinalResult[] {
  if (!plate) return [];
  const byId = new Map<string, Fencer>();
  for (const m of plate.matches) {
    if (m.fencerA) byId.set(m.fencerA.id, m.fencerA);
    if (m.fencerB) byId.set(m.fencerB.id, m.fencerB);
  }
  const fencers = plate.entrants.map(id => byId.get(id)).filter((f): f is Fencer => !!f);
  return calculateFinalResults(plate.matches, entrantRanking(fencers), plate.size);
}
