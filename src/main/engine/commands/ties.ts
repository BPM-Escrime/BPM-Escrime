/**
 * BPM - Escrime - Ex aequo à la barre choisis pour une coupe (#2013 étape F1, docs/adr/0040)
 * Champ « ties » des commandes de coupe (closePoolRound, generateTableau, splitCompetition) :
 * prime sur la formule. « barrage » : poule de barrage avant la coupe (docs/adr/0049, refus
 * barrage_pending tant qu'elle n'est pas jouée, voir barrage.ts).
 * Licensed under GPL-3.0
 */
import type { TiesAtBar } from '../../../shared/types';

export function assertTies(ties: TiesAtBar | undefined): TiesAtBar | undefined {
  return ties;
}
