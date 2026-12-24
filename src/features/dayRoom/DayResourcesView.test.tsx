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
  useTranslation: () => ({
    t: (k: string, p?: { list?: string }) => (p?.list ? `${k} ${p.list}` : k),
  }),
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

  it('match : assignReferee vise matchId ; avertissement confirmé : affecté', async () => {
    call.mockResolvedValue({ warnings: ['non neutre'] });
    confirm.mockResolvedValue(true);
    const match = structuredClone(timeline);
    match.resources.strips[0].target = {
      competitionId: 'c1',
      matchId: '2-0',
      candidates: [{ refereeId: 'r1', name: 'T. Roux' }],
    };
    render(<DayResourcesView timeline={match} onChanged={vi.fn().mockResolvedValue(undefined)} />);
    choose();
    await waitFor(() => expect(call).toHaveBeenCalledTimes(2));
    expect(call.mock.calls[1]).toEqual([
      'assignReferee',
      { competitionId: 'c1', matchId: '2-0', refereeId: 'r1' },
    ]);
  });

  it('salle : colonne appareil ; refus : colonne absente', async () => {
    const venue = structuredClone(timeline);
    venue.day.venueId = 'v1';
    devices.control.list.mockResolvedValue({
      strips: [{ strip: 1, protocol: 'cyrano', link: 'online' }],
    });
    const view = render(<DayResourcesView timeline={venue} onChanged={vi.fn()} />);
    await screen.findByText('stripControl.link_online');
    view.unmount();
    devices.control.list.mockRejectedValue(new Error('refus'));
    render(<DayResourcesView timeline={venue} onChanged={vi.fn()} />);
    await waitFor(() => expect(devices.control.list).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('dayRoom.res_col_device')).toBeNull();
  });

  it('poule dédoublée : la piste est passée à assignReferee ; sans salle : pas de colonne', async () => {
    call.mockResolvedValue({ warnings: [] });
    const split = structuredClone(timeline);
    split.resources.strips[0].target!.splitStrip = 1;
    render(<DayResourcesView timeline={split} onChanged={vi.fn().mockResolvedValue(undefined)} />);
    expect(screen.queryByText('dayRoom.res_col_device')).toBeNull();
    choose();
    await waitFor(() => expect(call).toHaveBeenCalledTimes(2));
    expect(call.mock.calls[1][1]).toMatchObject({ poolNumber: 2, strip: 1 });
  });

  it('tableau des arbitres : nom, club, état, occupation, matchs et dernier passage', () => {
    const data = structuredClone(timeline);
    data.resources.referees = [
      {
        id: 'd-r1',
        name: 'T. Roux',
        club: 'CEP',
        weapons: [],
        state: 'busy',
        assignments: [
          { competitionId: 'c1', competitionTitle: 'Fleuret', kind: 'pool', number: 2, strip: 1 },
        ],
        matchesRefereed: 7,
        lastMatchEnd: '2026-12-12T09:40:00.000Z',
      },
    ];
    render(<DayResourcesView timeline={data} onChanged={vi.fn()} />);
    const row = screen.getByText('CEP').closest('tr')!;
    expect(row.textContent).toContain('T. Roux');
    expect(row.textContent).toContain('dayRoom.res_state_busy');
    expect(row.textContent).toContain('Fleuret · dayRoom.plan_pool · dayRoom.plan_strip');
    expect(row.textContent).toContain('7');
    expect(row.textContent).toMatch(/\d{2}\D?40/);
  });

  it('avertissement refusé : rien n’est écrit', async () => {
    call.mockResolvedValue({ warnings: ['non neutre'] });
    confirm.mockResolvedValue(false);
    render(<DayResourcesView timeline={timeline} onChanged={vi.fn()} />);
    choose();
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    // Le conflit est montré dans la demande de confirmation
    expect(confirm).toHaveBeenCalledWith('dayRoom.res_confirm non neutre');
    expect(call).toHaveBeenCalledTimes(1);
  });
});
