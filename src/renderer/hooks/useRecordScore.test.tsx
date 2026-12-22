// @vitest-environment jsdom
/**
 * Saisie d'un score à l'écran par recordScore (#1980, ADR-0005) : écrit, repli local, refus.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useRecordScore } from './useRecordScore';
import { BpmClientProvider } from '../api/BpmClientContext';
import { ApiError, type BpmClient } from '../../shared/api/client';

const showToast = vi.fn();
vi.mock('../components/Toast', () => ({ useToast: () => ({ showToast }) }));
vi.mock('./useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

let call: ReturnType<typeof vi.fn>;

const setup = (competitionId: string | undefined = 'c1') => {
  const client = { call } as unknown as BpmClient;
  return renderHook(() => useRecordScore(competitionId), {
    wrapper: ({ children }) => <BpmClientProvider client={client}>{children}</BpmClientProvider>,
  }).result;
};

beforeEach(() => {
  call = vi.fn(async () => ({ dryRun: false, kind: 'pool', revision: 1 }));
  showToast.mockClear();
});

describe('useRecordScore', () => {
  it('écrit par la commande', async () => {
    const r = setup();
    const input = { matchId: 'm1', scoreA: 5, scoreB: 3 };
    expect(await r.current(input)).toBe('recorded');
    expect(call).toHaveBeenCalledWith('recordScore', { competitionId: 'c1', ...input });
  });

  it('carton noir : giveMatchCard avec le score, au perdant (ADR-0104)', async () => {
    const input = { matchId: 'm1', scoreA: 2, scoreB: 3, winner: 'A' as const };
    await setup().current({ ...input, specialStatus: 'exclusion', blackCard: true });
    expect(call).toHaveBeenCalledWith('giveMatchCard', {
      competitionId: 'c1',
      matchId: 'm1',
      side: 'B',
      type: 'black',
      score: { scoreA: 2, scoreB: 3 },
    });
  });

  it('épreuve par équipes (unsupported_format) : refus affiché, plus de saisie locale', async () => {
    call.mockRejectedValueOnce(new ApiError('unsupported_format', 'équipes'));
    expect(await setup().current({ matchId: 'm1', scoreA: 5, scoreB: 3 })).toBe('refused');
    expect(showToast).toHaveBeenCalledWith('scoreAudit.record_failed', 'error');
  });

  it('score refusé : message, rien d’appliqué', async () => {
    call.mockRejectedValueOnce(new ApiError('score_above_max', 'Score refusé'));
    expect(await setup().current({ matchId: 'm1', scoreA: 9, scoreB: 3 })).toBe('refused');
    expect(showToast).toHaveBeenCalledWith('scoreAudit.record_failed', 'error');
  });

  it('hors Electron ou sans épreuve : saisie locale', async () => {
    call.mockRejectedValueOnce(new ApiError('unavailable', 'API indisponible'));
    expect(await setup().current({ matchId: 'm1', scoreA: 5, scoreB: 3 })).toBe('local');
    expect(showToast).not.toHaveBeenCalled();
    call.mockClear();
    expect(await setup('').current({ matchId: 'm1', scoreA: 5, scoreB: 3 })).toBe('local');
    expect(call).not.toHaveBeenCalled();
  });
});
