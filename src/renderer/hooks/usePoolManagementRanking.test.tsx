// @vitest-environment jsdom
/**
 * usePoolManagement : classements de l'écran par les fonctions du domaine, formule comprise
 * (#2735, ADR-0036 : une seule fonction pour l'écran et le moteur)
 * BPM - Escrime
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { Pool, PoolRanking } from '../../shared/types';
import type { FormulaV2 } from '../../shared/domain/formula/formulaV2';

const overallPoolRanking = vi.fn((_input: unknown): PoolRanking[] => []);
const closingRanking = vi.fn((_input: unknown): PoolRanking[] => []);
vi.mock('../../shared/domain/pools/roundSeeding', () => ({
  overallPoolRanking: (input: unknown) => overallPoolRanking(input),
  closingRanking: (input: unknown) => closingRanking(input),
}));
vi.mock('./useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

import { usePoolManagement } from './usePoolManagement';

describe('usePoolManagement – classement de clôture par cumul (#2735)', () => {
  const formula = { version: 2, phases: [], general: {} } as unknown as FormulaV2;
  const r1 = [{ id: 'r1' } as Pool];
  const r2 = [{ id: 'r2' } as Pool];
  const r3 = [{ id: 'r3' } as Pool];

  it('classement général et classement d’un tour consulté : formule et tours d’avant transmis', () => {
    const { result } = renderHook(() =>
      usePoolManagement({
        isLaserSabre: false,
        poolMaxScoreFor: () => 5,
        showToast: vi.fn() as never,
        formula,
      })
    );
    act(() => result.current.setPoolHistory([r1, r2]));
    result.current.computeOverallRankingAllRounds(r3);
    expect(overallPoolRanking).toHaveBeenLastCalledWith({
      formula,
      current: r3,
      history: [r1, r2],
      isLaserSabre: false,
    });
    result.current.computeRoundRanking(2, r2);
    expect(closingRanking).toHaveBeenLastCalledWith({
      formula,
      round: 1,
      pools: r2,
      before: [r1],
      isLaserSabre: false,
    });
  });
});
