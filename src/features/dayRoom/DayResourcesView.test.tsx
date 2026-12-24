// @vitest-environment jsdom
/**
 * Onglet Salle, vue « Ressources » (#2474, docs/adr/0111) : choisir un arbitre libre passe par
 * assignReferee, essai (dryRun) puis affectation ; un avertissement demande confirmation.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import type { DayTimeline } from '../../shared/types/eventDay';
import { DayResourcesView } from './components/DayResourcesView';

const call = vi.fn();
const confirm = vi.fn();
vi.mock('../../renderer/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('../../renderer/api/BpmClientContext', () => ({ useBpmClient: () => ({ call }) }));
const devices = { control: { list: vi.fn() } };
vi.mock('../../renderer/api/devicesApi', () => ({ useDevicesApi: () => devices }));
vi.mock('../../renderer/components/ConfirmDialog', () => ({
  useConfirm: () => ({ confirm }),
}));
vi.mock('../../renderer/components/Toast', () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

const timeline = {
  day: { id: 'd1', name: 'Samedi', date: '2026-12-12' },
  now: '2026-12-12T10:00:00.000Z',
  resources: {
    referees: [],
    strips: [
      {
        strip: 1,
        state: 'busy',
        competitionId: 'c1',
        competitionTitle: 'Épée',
        kind: 'pool',
        number: 2,
        target: {
          competitionId: 'c1',
          poolNumber: 2,
          candidates: [{ refereeId: 'r1', name: 'T. Roux' }],
        },
      },
    ],
  },
} as unknown as DayTimeline;

const choose = () => fireEvent.change(screen.getByRole('combobox'), { target: { value: 'r1' } });

describe('DayResourcesView', () => {
  beforeEach(() => {
    call.mockReset();
    confirm.mockReset();
  });

  it('affecte par assignReferee après un essai', async () => {
    call.mockResolvedValue({ warnings: [] });
    const changed = vi.fn().mockResolvedValue(undefined);
    render(<DayResourcesView timeline={timeline} onChanged={changed} />);
    choose();
    await waitFor(() => expect(changed).toHaveBeenCalled());
    const input = { competitionId: 'c1', poolNumber: 2, refereeId: 'r1' };
    expect(call.mock.calls).toEqual([
      ['assignReferee', { ...input, dryRun: true }],
      ['assignReferee', input],
    ]);
  });

  it('avertissement refusé : rien n’est écrit', async () => {
    call.mockResolvedValue({ warnings: ['non neutre'] });
    confirm.mockResolvedValue(false);
    render(<DayResourcesView timeline={timeline} onChanged={vi.fn()} />);
    choose();
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    expect(call).toHaveBeenCalledTimes(1);
  });
});
