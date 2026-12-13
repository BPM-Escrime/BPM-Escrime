// @vitest-environment jsdom
/**
 * Onglet « Poules (N/M) » : un tour suivant non tiré (appel du tour 2, SM11 de la journée CD44
 * n°2) ne se présente pas comme joué ; l'onglet compte le dernier tour tiré.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { Pool } from '../../shared/types';

vi.mock('./useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) =>
      k === 'phases.pools_round' && o ? `Poules (${o.current}/${o.total})` : k,
  }),
}));

import { useCompetitionPhases } from './useCompetitionPhases';

const round1 = [{ id: 'p1', fencers: [], matches: [] }] as unknown as Pool[];

const poolsLabel = (s: { pools: Pool[]; poolsLaunched: boolean; currentPoolRound: number }) => {
  const { result } = renderHook(() =>
    useCompetitionPhases({
      isTeamEvent: false,
      currentPhase: 'checkin',
      setCurrentPhase: () => undefined,
      setRankingValidated: () => undefined,
      rankingValidated: false,
      skipPoolPhase: false,
      poolHistory: s.currentPoolRound > 1 ? [round1] : [],
      areAllPoolsComplete: () => false,
      isWaves: false,
      wavesEnded: false,
      poolRounds: 2,
      hasDirectElimination: false,
      finalResults: [],
      tableauMatches: [],
      questEnabled: false,
      questNoPool: false,
      questConfig: undefined,
      auditLogEnabled: false,
      refereeFeatureEnabled: false,
      ...s,
    })
  );
  return result.current.phases.find(p => p.id === 'pools')?.label;
};

describe('onglet Poules d’une formule à deux tours', () => {
  it('SM11 : tour 2 non tiré → « Poules (1/2) », pas « Poules (2/2) »', () => {
    expect(poolsLabel({ pools: [], poolsLaunched: false, currentPoolRound: 2 })).toBe(
      'Poules (1/2)'
    );
  });

  it('tour 2 tiré → « Poules (2/2) »', () => {
    expect(poolsLabel({ pools: round1, poolsLaunched: true, currentPoolRound: 2 })).toBe(
      'Poules (2/2)'
    );
  });

  it('tour 1 → « Poules (1/2) »', () => {
    expect(poolsLabel({ pools: [], poolsLaunched: false, currentPoolRound: 1 })).toBe(
      'Poules (1/2)'
    );
  });
});
