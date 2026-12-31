// @vitest-environment jsdom
/** Refus de répartition traduits à l'écran (ADR-0009) */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '../../shared/api/client';
import { EventDaySplitsPanel } from './EventDaySplitsPanel';

const setDaySplits = vi.fn();
const api = { getDaySplits: vi.fn(async () => []), setDaySplits };
vi.mock('../api/stationApi', () => ({ useStationApi: () => ({ eventDay: api }) }));
vi.mock('../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const day = (id: string, date: string) => ({ id, name: id, date, competitionIds: ['c'] });

afterEach(cleanup);

describe('EventDaySplitsPanel', () => {
  it.each(['day_split_round_started', 'day_split_round_unknown', 'invalid_date'] as const)(
    'traduit le refus %s',
    async code => {
      setDaySplits.mockRejectedValueOnce(new ApiError(code, 'brut'));
      const onError = vi.fn();
      render(
        <EventDaySplitsPanel
          {...({
            day: day('d1', '2027-01-02'),
            days: [day('d1', '2027-01-02'), day('d2', '2027-01-03')],
            competitions: [{ id: 'c', title: 'Épée' }],
            onChanged: vi.fn(),
            onError,
          } as unknown as React.ComponentProps<typeof EventDaySplitsPanel>)}
        />
      );
      fireEvent.change(screen.getByTestId('event-day-split-c-d2'), { target: { value: 'T16' } });
      await waitFor(() => expect(onError).toHaveBeenCalledWith(`apiError.${code}`));
    }
  );
});
