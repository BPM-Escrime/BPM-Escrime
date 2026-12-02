/**
 * BPM - Escrime - Tirage du tableau individuel par le moteur (docs/adr/0045)
 * Mode de la formule, tableau au rang d'entrée (sans poule), graine tirée par crypto.randomInt
 * sauf si la commande en reçoit une ; refus de la composition de l'écran quand le moteur doit
 * tirer. Le tirage lui-même est une fonction du domaine (shared/domain/tableau/tableauDraw).
 * Tirage manuel saisi par le DT (`manualOrder`, exclusif de `seed`, amendée le 2026-11-29) :
 * contrôlé par le domaine (`checkManualDraw`), refus en `invalid_draw`.
 * Licensed under GPL-3.0
 */
import { randomInt } from 'crypto';
import type { Competition } from '../../../shared/types';
import { tableauDrawBoundsOf, tableauDrawOf } from '../../../shared/domain/formula/formulaV2';
import { tableauEmplacements } from '../../../shared/domain/tableau/tableauCalculations';
import {
  engineDrawRequired,
  type TableauDrawBounds,
  type TableauDrawMode,
} from '../../../shared/domain/tableau/tableauDraw';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { ManualDrawError } from '../../../shared/domain/tableau/tableauManualDraw';
import { CommandError } from './context';
import { closedStagesOf } from './directEntries';

/**
 * Réglages du tirage : mode de la formule (strict sans formule), bornes des paires, tableau au rang d'entrée
 * (`skipPools`), graine (0 à 2³² − 1). Le moteur tire, l'écran ne place plus : une composition
 * est refusée pour un mode autre que strict ou un tableau au rang d'entrée (invalid_composition).
 */
export function tableauDrawSetup(
  comp: Competition,
  session: Record<string, unknown>,
  options: { composition?: unknown; seed?: number; manualOrder?: string[] }
): TableauDrawSetup {
  // Tableau qui suit un tableau arrêté : son propre mode (ADR-0048)
  const stages = closedStagesOf(session);
  const mode = tableauDrawOf(comp.settings, stages);
  const byEntryRank = session.skipPoolPhase === true;
  assertManualOrder(options);
  if (options.manualOrder && options.composition) {
    throw new CommandError(
      'invalid_draw',
      'Tirage manuel : placement par le moteur, sans « composition »'
    );
  }
  if (options.composition && engineDrawRequired(mode, byEntryRank)) {
    throw new CommandError(
      'invalid_composition',
      mode !== 'strict'
        ? `Tableau tiré au sort (mode ${mode}) : placement par le moteur, sans « composition »`
        : 'Tableau au rang d’entrée : ex aequo et non classés tirés par le moteur, sans « composition »'
    );
  }
  // Paires bornées par drawHeads et drawUpTo (docs/adr/0045, amendée le 2026-11-28)
  const bounds = tableauDrawBoundsOf(comp.settings, stages);
  return {
    mode,
    bounds,
    byEntryRank,
    seed: options.seed ?? randomInt(0, 2 ** 32),
    ...(options.manualOrder ? { manualOrder: options.manualOrder } : {}),
  };
}

export interface TableauDrawSetup {
  mode: TableauDrawMode;
  bounds: TableauDrawBounds;
  byEntryRank: boolean;
  /** Graine (ignorée par un tirage manuel) */
  seed: number;
  /** Tirage manuel saisi par le DT : qualifiés par emplacement */
  manualOrder?: string[];
}

/** `manualOrder` exclut `seed` (ADR-0045 amendée le 2026-11-29) */
export function assertManualOrder(options: { seed?: number; manualOrder?: string[] }): void {
  if (options.manualOrder && options.seed !== undefined) {
    throw new CommandError('invalid_draw', 'Tirage manuel : « manualOrder » exclut « seed »');
  }
}

/** Tirage rendu et enregistré : graine, ou tirage manuel sans graine */
export const drawKind = (setup: {
  seed: number;
  manualOrder?: string[];
}): { seed: number } | { manual: true } =>
  setup.manualOrder ? { manual: true } : { seed: setup.seed };

/** Saisie manuelle refusée par le domaine → `invalid_draw` */
export function withManualDraw<T>(run: () => T): T {
  try {
    return run();
  } catch (e) {
    if (e instanceof ManualDrawError) {
      throw new CommandError('invalid_draw', `Tirage manuel refusé : ${e.message}`);
    }
    throw e;
  }
}

/** Rang d'entrée d'un tireur (classement saisi) ; absent ou ≤ 0 : non classé */
export const validEntryRank = (n: number | null | undefined): number | null =>
  typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;

/**
 * Ordre d'entrée d'un placement de l'écran (strict après des poules) : tireurs du premier tour
 * et des barrages, par rang d'entrée (`seedA`, `seedB`), puis par emplacement
 */
export function entryOrderOfComposition(matches: TableauMatch[], size: number): string[] {
  const seen = new Map<string, number>();
  for (const m of matches.filter(x => x.round === size || x.round === size * 2)) {
    if (m.fencerA && !seen.has(m.fencerA.id)) seen.set(m.fencerA.id, m.seedA ?? Infinity);
    if (m.fencerB && !seen.has(m.fencerB.id)) seen.set(m.fencerB.id, m.seedB ?? Infinity);
  }
  const at = tableauEmplacements(matches);
  return [...seen.entries()]
    .sort((a, b) => a[1] - b[1] || (at[a[0]] ?? 0) - (at[b[0]] ?? 0))
    .map(([id]) => id);
}
