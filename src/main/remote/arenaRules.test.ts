/**
 * Règles du match d'arène envoyées à la tablette (#2214) : score limite (pas de carton P à
 * 14:14) et rangs du tableau en cours pour le noir P à égalité (FFE dès M15).
 */
import { describe, expect, it } from 'vitest';
import type { ArenaMatch } from '../../shared/types/remote';
import { arenaMatchRules, type ArenaRulesContext } from './arenaRules';
import type { SessionMatch } from './types';

const fencer = (id: string) => ({ id }) as ArenaMatch['fencerA'];
const arenaMatch = (id: string, a: string, b: string, isTableau = true): ArenaMatch =>
  ({
    id,
    fencerA: fencer(a),
    fencerB: fencer(b),
    scoreA: 0,
    scoreB: 0,
    status: 'in_progress',
    startTime: null,
    endTime: null,
    ...(isTableau ? { isTableau: true } : { poolId: 'p1' }),
  }) as ArenaMatch;

// Tableau de 4 : 1er tour (rangs du tirage), demi-finale formée sans rang
const sessionMatches: SessionMatch[] = [
  {
    id: 't1',
    status: 'finished',
    isTableau: true,
    tableId: 'main',
    fencerA: fencer('a'),
    fencerB: fencer('d'),
    seedA: 1,
    seedB: 4,
  },
  {
    id: 't2',
    status: 'finished',
    isTableau: true,
    tableId: 'main',
    fencerA: fencer('b'),
    fencerB: fencer('c'),
    seedA: 2,
    seedB: 3,
  },
  {
    id: 'f',
    status: 'not_started',
    isTableau: true,
    tableId: 'main',
    fencerA: fencer('a'),
    fencerB: fencer('c'),
  },
] as SessionMatch[];

const ctx = (over: Partial<ArenaRulesContext> = {}): ArenaRulesContext => ({
  sessionMatches,
  sessionWeapon: 'E',
  sessionPoolMaxScore: 5,
  sessionTableMaxScore: 15,
  sessionCategory: 'SEN',
  ...over,
});

describe('arenaMatchRules', () => {
  it('sans match : rien', () => {
    expect(arenaMatchRules(ctx(), null)).toEqual({});
  });

  it('score limite : tableau 15, poule 5, sans limite = 0 (JSON)', () => {
    expect(arenaMatchRules(ctx(), arenaMatch('f', 'a', 'c')).scoreLimit).toBe(15);
    expect(arenaMatchRules(ctx(), arenaMatch('x', 'a', 'c', false)).scoreLimit).toBe(5);
    expect(
      arenaMatchRules(ctx({ sessionTableMaxScore: 0 }), arenaMatch('f', 'a', 'c')).scoreLimit
    ).toBe(0);
  });

  it('barrage des ex aequo (docs/adr/0049) : 5 touches du match, même si les poules sont en 4', () => {
    const barrage = [
      { id: 'b1', status: 'not_started', poolId: 'bar', barrageId: 'bar', maxScore: 5 },
    ] as SessionMatch[];
    const m = { ...arenaMatch('b1', 'a', 'c', false), poolId: 'bar' };
    expect(
      arenaMatchRules(ctx({ sessionMatches: barrage, sessionPoolMaxScore: 4 }), m).scoreLimit
    ).toBe(5);
  });

  it('barrage : durée du tour de poules coupé portée par le match (timerDuration)', () => {
    const barrage = [
      {
        id: 'b1',
        status: 'not_started',
        poolId: 'bar',
        barrageId: 'bar',
        maxScore: 5,
        timerSeconds: 240,
      },
    ] as SessionMatch[];
    const m = { ...arenaMatch('b1', 'a', 'c', false), poolId: 'bar' };
    expect(arenaMatchRules(ctx({ sessionMatches: barrage }), m).timerDuration).toBe(240);
    // Match ordinaire : durée de la séance, rien ici
    expect(arenaMatchRules(ctx(), arenaMatch('x', 'a', 'c', false)).timerDuration).toBeUndefined();
  });

  it('noir P : rangs du tirage du tableau en cours dès M15, au tableau seulement', () => {
    expect(arenaMatchRules(ctx(), arenaMatch('f', 'a', 'c')).passivityRanks).toEqual({
      A: 1,
      B: 3,
    });
    expect(
      arenaMatchRules(ctx({ sessionCategory: 'U13' }), arenaMatch('f', 'a', 'c')).passivityRanks
    ).toBeNull();
    expect(arenaMatchRules(ctx(), arenaMatch('x', 'a', 'c', false)).passivityRanks).toBeNull();
    // Tableau tiré sans rangs enregistrés : classement initial (null)
    const noSeeds = sessionMatches.map(m => ({ ...m, seedA: null, seedB: null }));
    expect(
      arenaMatchRules(ctx({ sessionMatches: noSeeds }), arenaMatch('f', 'a', 'c')).passivityRanks
    ).toBeNull();
  });
});

describe('code court du match de tableau (#2476)', () => {
  const codeOf = (id: string) => ({ f: 'F', t1: 'D1' })[id];

  it('match de tableau : code lu sur l’épreuve', () => {
    expect(arenaMatchRules(ctx({ matchCodeOf: codeOf }), arenaMatch('f', 'a', 'c')).matchCode).toBe(
      'F'
    );
  });

  it('poule, barrage des ex aequo ou code inconnu : aucun', () => {
    const c = ctx({ matchCodeOf: codeOf });
    const pool = ctx({ matchCodeOf: () => 'Q1', sessionMatches: [] });
    expect(arenaMatchRules(pool, arenaMatch('p', 'a', 'c', false))).not.toHaveProperty('matchCode');
    const barrage = [{ id: 'f', status: 'not_started', barrageId: 'bar' }] as SessionMatch[];
    expect(
      arenaMatchRules(
        ctx({ matchCodeOf: codeOf, sessionMatches: barrage }),
        arenaMatch('f', 'a', 'c')
      )
    ).not.toHaveProperty('matchCode');
    expect(arenaMatchRules(c, arenaMatch('zz', 'a', 'c'))).not.toHaveProperty('matchCode');
    expect(arenaMatchRules(ctx(), arenaMatch('f', 'a', 'c'))).not.toHaveProperty('matchCode');
  });
});
