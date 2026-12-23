/**
 * BPM - Escrime - Interruption d'un combat, matériel ou autre (docs/adr/0105) : état tenu en
 * mémoire sur l'arène par le serveur distant. Elle vaut pour un seul combat, non terminé.
 * Licensed under GPL-3.0
 */

/** Motifs qui interrompent le combat ; le motif médical relève de l'ADR-0063 */
export type InterruptionMotive = 'material' | 'other';

export interface ArenaInterruption {
  motive: InterruptionMotive;
}

export const isInterruptionMotive = (value: unknown): value is InterruptionMotive =>
  value === 'material' || value === 'other';

/** Interruption encore valable : null si le combat a changé ou s'est terminé */
export function liveInterruption(arena: {
  interruption?: ArenaInterruption | null;
  /** Combat pour lequel elle a été posée */
  interruptionMatchId?: string;
  currentMatch: { id: string } | null;
  status: string;
}): ArenaInterruption | null {
  const held = arena.interruption;
  if (!held || arena.status === 'finished' || arena.interruptionMatchId !== arena.currentMatch?.id)
    return null;
  return held;
}
