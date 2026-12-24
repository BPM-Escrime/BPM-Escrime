// @vitest-environment jsdom
/** Affectation commune des arbitres (#2427, docs/adr/0114) : aperçu puis écriture */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EventDayRefereeAssign } from './EventDayRefereeAssign';

vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
const assignReferees = vi.fn();
vi.mock('../api/stationApi', () => ({ useStationApi: () => ({ eventDay: { assignReferees } }) }));

beforeEach(() => {
  assignReferees.mockReset().mockResolvedValue({
    dryRun: true,
    competitions: [
      {
        competitionId: 'c1',
        title: 'Fleuret',
        assignments: [{ poolNumber: 1, referee: 'Ana X', refereeId: 'r', role: 'P', strip: 0 }],
        unassigned: [],
        warnings: ['Poule 2 : aucun arbitre disponible'],
      },
    ],
    skipped: [{ competitionId: 'c2', reason: 'Aucun arbitre pointé' }],
  });
});

describe('EventDayRefereeAssign', () => {
  it('épreuves cochées, aperçu, puis affectation', async () => {
    const onAssigned = vi.fn();
    render(
      <EventDayRefereeAssign
        dayId="d1"
        competitions={[
          { id: 'c1', title: 'Fleuret' },
          { id: 'c2', title: 'Épée' },
        ]}
        onAssigned={onAssigned}
      />
    );
    const apply = screen.getByText('Affecter');
    expect(apply).toBeDisabled();
    fireEvent.click(screen.getByText('Aperçu'));
    expect(await screen.findByText('Poule 1 (P) : Ana X')).toBeInTheDocument();
    expect(screen.getByText('Poule 2 : aucun arbitre disponible')).toBeInTheDocument();
    expect(screen.getByText('Épée : Aucun arbitre pointé')).toBeInTheDocument();
    expect(assignReferees).toHaveBeenLastCalledWith('d1', ['c1', 'c2'], {
      replace: false,
      dryRun: true,
    });
    fireEvent.click(apply);
    await waitFor(() => expect(onAssigned).toHaveBeenCalled());
    expect(assignReferees).toHaveBeenLastCalledWith('d1', ['c1', 'c2'], {
      replace: false,
      dryRun: false,
    });
  });
});
