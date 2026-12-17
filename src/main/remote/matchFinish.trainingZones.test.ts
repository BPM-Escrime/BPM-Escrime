/**
 * BPM - Escrime - Zones de la tablette copiées vers l'historique d'entraînement (Mode Club, #2530).
 * Le Mode Club lit `record.touches` (clubPort.ts) : les zones doivent y être, pas à plat.
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';
import { trainingCards, trainingZones } from './matchFinish';

describe('trainingZones', () => {
  it('range les zones du corps sous touches', () => {
    expect(trainingZones({ touchesA: [], touchesB: [], corpsA: ['B', 'T'], corpsB: [] })).toEqual({
      touches: { touchesA: [], touchesB: [], corpsA: ['B', 'T'], corpsB: [] },
    });
  });

  it('range les zones de touche sous touches', () => {
    expect(trainingZones({ touchesA: ['A'], touchesB: ['C'] })).toEqual({
      touches: { touchesA: ['A'], touchesB: ['C'] },
    });
  });

  it('rien sans zones', () => {
    expect(trainingZones({ touchesA: [], touchesB: [] })).toEqual({});
    expect(trainingZones(undefined)).toEqual({});
  });
});

describe('trainingCards (docs/adr/0094)', () => {
  it('absents sans carton, copiés sinon', () => {
    expect(trainingCards(undefined)).toEqual({});
    expect(trainingCards({ cardsA: [], cardsB: [] })).toEqual({});
    const held = { cardsA: ['yellow'], cardsB: ['red', 'p-black'] };
    const out = trainingCards(held);
    expect(out).toEqual({ cards: { cardsA: ['yellow'], cardsB: ['red', 'p-black'] } });
    expect(out.cards!.cardsA).not.toBe(held.cardsA);
  });
});
