// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { localToday } from '../../shared/utils/birthDate';
import { useRelinkDayReferees } from './useRelinkDayReferees';

const eventDay = vi.hoisted(() => ({ list: vi.fn(), syncReferees: vi.fn() }));
vi.mock('../api/stationApi', () => {
  const api = { eventDay };
  return { useStationApi: () => api };
});

describe('relance des arbitres à l’ouverture d’une journée (ADR-0119 §5)', () => {
  it('journée suivante le jour venu : synchronise ; sinon rien', async () => {
    eventDay.list.mockResolvedValue([
      { id: 'd2', date: localToday(), continuedIds: ['c1'] },
      { id: 'd3', date: '2000-01-01', continuedIds: ['c1'] },
      { id: 'd1', date: localToday() },
    ]);
    for (const id of ['d1', 'd3', 'd2']) renderHook(() => useRelinkDayReferees(id));
    await waitFor(() => expect(eventDay.syncReferees).toHaveBeenCalledWith('d2'));
    expect(eventDay.syncReferees).toHaveBeenCalledTimes(1);
  });
});
