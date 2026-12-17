/**
 * BPM - Escrime - Endpoint JSON structuré de l'overlay (`GET /api/arenas/:arenaId/obs-json`)
 * Une seule construction pour le port de saisie et le port d'affichage HTTP (ADR-0065, #2847).
 * Licensed under GPL-3.0
 */
import type { Arena } from '../../shared/types/remote';
import { displayFencer } from './publicDisplay';

type Loose = Record<string, unknown>;

export interface ObsJsonInput {
  arenaId: string;
  arena: Arena;
  weapon: string | null | undefined;
  touches: { touchesA: string[]; touchesB: string[] } | undefined;
  cards: { cardsA: string[]; cardsB: string[] } | undefined;
  suddenDeath: boolean | undefined;
  waitingOvertime: boolean | undefined;
}

const countZones = (zones: string[]) => ({
  A: zones.filter(z => z === 'A').length,
  B: zones.filter(z => z === 'B').length,
  C: zones.filter(z => z === 'C').length,
});

export function buildObsJson(input: ObsJsonInput, now: Date = new Date()): Loose {
  const { arenaId, arena } = input;
  const touches = input.touches ?? { touchesA: [], touchesB: [] };
  const cards = input.cards ?? { cardsA: [], cardsB: [] };
  const match = arena.currentMatch;
  return {
    arenaId,
    status: arena.status,
    weapon: input.weapon ?? null,
    match: match
      ? {
          id: match.id,
          fencerA: match.fencerA,
          fencerB: match.fencerB,
          scoreA: match.scoreA,
          scoreB: match.scoreB,
          referee: match.referee,
        }
      : null,
    cards: { A: cards.cardsA, B: cards.cardsB },
    touches: {
      A: { raw: touches.touchesA, zones: countZones(touches.touchesA) },
      B: { raw: touches.touchesB, zones: countZones(touches.touchesB) },
    },
    suddenDeath: input.suddenDeath ?? false,
    waitingOvertime: input.waitingOvertime ?? false,
    swapped: arena.swapped ?? false,
    timestamp: now.toISOString(),
  };
}

/** Vue du port d'affichage : tireurs réduits aux champs d'affichage, sans arbitre (ADR-0065) */
export function displayObsJson(full: Loose): Loose {
  const match = full.match as Loose | null;
  if (!match) return full;
  const { referee: _referee, ...rest } = match;
  return {
    ...full,
    match: {
      ...rest,
      fencerA: displayFencer(match.fencerA),
      fencerB: displayFencer(match.fencerB),
    },
  };
}
