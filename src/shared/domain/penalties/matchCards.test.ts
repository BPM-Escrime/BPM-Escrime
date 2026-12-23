import { describe, expect, it } from 'vitest';
import { CardReason, Weapon } from '../../types';
import { matchCardFor, type MatchCardInput } from './matchCards';

const input = (over: Partial<MatchCardInput>): MatchCardInput => ({
  id: 'c1',
  at: new Date('2026-12-22T10:00:00Z'),
  matchId: 'm1',
  fencerId: 'a',
  given: { reason: CardReason.FIE_BODY_CONTACT },
  matchCards: [],
  weapon: Weapon.EPEE,
  poolMatch: true,
  ...over,
});

const card = (over: Partial<MatchCardInput>) => {
  const r = matchCardFor(input(over));
  if (!r.ok) throw new Error(r.code);
  return r.card;
};

describe('matchCardFor (ADR-0104)', () => {
  it('motif : type, groupe et points calculés', () => {
    expect(card({})).toMatchObject({ type: 'yellow', group: 1, pointsAwarded: 0 });
  });

  it('escalade sur les cartons du tireur dans le match seulement', () => {
    const prior = [{ fencerId: 'a', type: 'yellow', group: 1 }];
    expect(card({ matchCards: prior }).type).toBe('red');
    expect(card({ matchCards: prior, fencerId: 'b' }).type).toBe('yellow');
  });

  it('type de l’appareil : sans motif ni groupe', () => {
    expect(card({ given: { type: 'red' } })).toMatchObject({
      type: 'red',
      reason: null,
      group: null,
      pointsAwarded: 1,
    });
    expect(card({ given: { type: 'black' } }).excludes).toBe(true);
  });

  it('carton P : élimination directe en escrime olympique seulement', () => {
    expect(card({ given: { type: 'p-red' }, poolMatch: false }).type).toBe('p-red');
    for (const over of [{ poolMatch: true }, { weapon: Weapon.LASER, poolMatch: false }]) {
      expect(matchCardFor(input({ given: { type: 'p-red' }, ...over }))).toEqual({
        ok: false,
        code: 'unsupported_format',
      });
    }
  });

  it('refus : motif d’un autre règlement, blanc en escrime olympique', () => {
    for (const given of [{ reason: CardReason.ESTOC }, { type: 'white' as const }]) {
      expect(matchCardFor(input({ given }))).toEqual({ ok: false, code: 'invalid_input' });
    }
  });
});
