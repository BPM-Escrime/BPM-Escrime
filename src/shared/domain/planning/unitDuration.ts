/**
 * BPM - Escrime - Durée unitaire d'un bloc du planning : un match plus le changement de piste
 * (durées de référence ajustées, #1965 ; recalage en direct, docs/adr/0067). Module à part : le
 * créneau d'arbitrage (docs/adr/0068) s'en sert sans tirer le planificateur dans l'écran.
 * Licensed under GPL-3.0
 */
import type { BlockKind, PlannerEvent } from './dayPlanner';
import {
  adjustedDuration,
  referenceDuration,
  weaponCode,
  type DurationPhase,
  type DurationSources,
} from '../durations/matchDurations';

/** Durée d'un match plus le changement de piste (ms) ; recalage en direct (docs/adr/0067). */
export function unitMs(e: PlannerEvent, kind: BlockKind, sources?: DurationSources): number {
  const phase: DurationPhase = kind === 'pool' ? 'pool' : 'tableau';
  const ref = referenceDuration(
    {
      weapon: weaponCode(e.weapon),
      gender: e.gender,
      category: e.category,
      phase,
      maxScore:
        (kind === 'pool' ? e.poolMaxScore : e.tableauMaxScore) ?? (kind === 'pool' ? 5 : 15),
    },
    sources
  );
  const est = adjustedDuration(ref, e.measuredMs?.[kind] ?? []);
  return est.medianMs + est.changeoverMs;
}
