/**
 * BPM - Escrime - Ce qui reste en place pendant la scène (docs/adr/0123) : figurants placés et
 * décor. Fixes, hors avertissements et hors catégorie.
 * Licensed under GPL-3.0
 */
import type { Choreography, ChoreographyDecor, ChoreographyPosition } from '../choreography.types';

export interface StageExtra {
  name: string;
  at: ChoreographyPosition;
}

export interface StageSetting {
  extras: StageExtra[];
  decor: readonly ChoreographyDecor[];
}

export function stageSetting(doc: Choreography): StageSetting {
  return {
    extras: doc.assistants.flatMap(a =>
      a.position
        ? [{ name: [a.firstName, a.lastName].filter(Boolean).join(' ') || a.role, at: a.position }]
        : []
    ),
    decor: doc.decor ?? [],
  };
}
