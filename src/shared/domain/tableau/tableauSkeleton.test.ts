/**
 * Squelette du tableau préparé pendant les poules (#1966, lot 1) : estimation, squelette,
 * contrôle d'effectif réel et remplissage.
 */
import { describe, expect, it } from 'vitest';
import type { PoolRanking } from '../../types';
import { buildTableauMatches } from './tableauCalculations';
import {
  buildTableauSkeleton,
  checkTableauSkeleton,
  estimateQualified,
  fillTableauSkeleton,
} from './tableauSkeleton';

const ranked = (n: number): PoolRanking[] =>
  Array.from({ length: n }, (_, i) => ({
    rank: i + 1,
    fencer: { id: `f${i + 1}`, ranking: i + 1 },
  })) as unknown as PoolRanking[];

describe('estimateQualified', () => {
  it('34 pointés, 80 % qualifiés : 27 attendus, fourchette avec abandons et ex aequo', () => {
    expect(
      estimateQualified({
        checkedIn: 34,
        advancement: { mode: 'percentage', percentage: 80 },
        absenceMargin: 1,
        tieMargin: 2,
      })
    ).toEqual({ expected: 27, min: 26, max: 29 });
  });

  it('sans règle : tous les pointés passent, les forfaits sont retirés', () => {
    expect(estimateQualified({ checkedIn: 20, withdrawn: 3 })).toEqual({
      expected: 17,
      min: 17,
      max: 17,
    });
  });

  it('effectif réel connu : fourchette réduite à un point', () => {
    expect(
      estimateQualified({
        checkedIn: 34,
        advancement: { mode: 'percentage', percentage: 80 },
        absenceMargin: 1,
        tieMargin: 2,
        realCount: 28,
      })
    ).toEqual({ expected: 28, min: 28, max: 28 });
  });

  it('bornes tenues : jamais négatives, jamais au-delà des pointés', () => {
    expect(estimateQualified({ checkedIn: 2, absenceMargin: 5, tieMargin: 5 })).toEqual({
      expected: 2,
      min: 0,
      max: 2,
    });
  });
});

describe('buildTableauSkeleton', () => {
  const skeleton = buildTableauSkeleton({ expected: 27, min: 26, max: 29 });

  it('taille sûre 32 pour 26 à 29 qualifiés, 16 slots sans noms', () => {
    expect(skeleton.size).toBe(32);
    expect(skeleton.sizeIsCertain).toBe(true);
    expect(skeleton.slots).toHaveLength(16);
    expect(skeleton.slots[0].matchId).toBe('32-0');
  });

  it('27 qualifiés : 5 exempts, 11 matchs réels, aucun exempt possible hors fourchette', () => {
    const check = checkTableauSkeleton(skeleton, 27);
    expect(check.sizeChanged).toBe(false);
    expect(check.byes).toBe(5);
    expect(check.realBouts).toBe(11);
    expect(check.flippedMatchIds).toEqual([]);
    // Exempt possible : seuil dans ]26 ; 29], soit 27, 28 et 29
    const possible = skeleton.slots.filter(s => s.byePossible).map(s => s.byeIfQualifiedBelow);
    expect(possible.sort((a, b) => a - b)).toEqual([27, 28, 29]);
  });

  it('26 qualifiés : le match rang 11 contre rang 27 devient exempt, signalé', () => {
    const check = checkTableauSkeleton(skeleton, 26);
    expect(check.byes).toBe(6);
    expect(check.flippedMatchIds).toEqual(['32-11']);
  });

  it('33 qualifiés : taille 64 détectée, rien reconstruit', () => {
    const check = checkTableauSkeleton(skeleton, 33);
    expect(check.sizeChanged).toBe(true);
    expect(check.size).toBe(64);
  });

  it('31 à 34 attendus : taille incertaine, on prépare 32', () => {
    const uncertain = buildTableauSkeleton({ expected: 32, min: 31, max: 34 });
    expect(uncertain.size).toBe(32);
    expect(uncertain.sizeIsCertain).toBe(false);
  });
});

describe('fillTableauSkeleton', () => {
  const skeleton = buildTableauSkeleton({ expected: 27, min: 26, max: 29 });

  it('remplit avec les mêmes matchs que buildTableauMatches, identifiants du squelette', () => {
    const result = fillTableauSkeleton(skeleton, ranked(27));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.matches).toEqual(buildTableauMatches(ranked(27), 32, false, false));
    const firstRound = result.matches.filter(m => m.round === 32);
    expect(firstRound.map(m => m.id)).toEqual(skeleton.slots.map(s => s.matchId));
    expect(firstRound.filter(m => m.isBye)).toHaveLength(5);
  });

  it('refuse un effectif qui change la taille, sans rien construire', () => {
    expect(fillTableauSkeleton(skeleton, ranked(33))).toEqual({
      ok: false,
      reason: 'size_changed',
      size: 64,
    });
  });
});
