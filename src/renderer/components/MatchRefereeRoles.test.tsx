// @vitest-environment jsdom
/**
 * Tests de composant - MatchRefereeRoles (onglet Arbitres, docs/adr/0084 §9) : un rôle par
 * arbitre, V au tableau seulement, refus du moteur traduit.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
import MatchRefereeRoles from './MatchRefereeRoles';
import { ToastProvider } from './Toast';
import { BpmClientProvider } from '../api/BpmClientContext';
import type { BpmClient } from '../../shared/api/client';
import type { Match, Referee } from '../../shared/types';

const ref = (id: string): Referee =>
  ({ id, firstName: 'Prenom', lastName: id, status: 'available' }) as unknown as Referee;
const entry = (id: string, role: 'P' | 'A' | 'V') => ({
  referee: { id, firstName: 'Prenom', lastName: id },
  role,
  strip: 0,
});

const setup = (match: Partial<Match>, call = vi.fn().mockResolvedValue({})) => {
  render(
    <ToastProvider>
      <BpmClientProvider client={{ call, query: vi.fn() } as unknown as BpmClient}>
        <MatchRefereeRoles
          competitionId="c1"
          match={{ id: 'm1', ...match } as Match}
          referees={['Ra', 'Rb', 'Rc'].map(ref)}
        />
      </BpmClientProvider>
    </ToastProvider>
  );
  return call;
};

describe('MatchRefereeRoles', () => {
  it('ajoute un arbitre dans le rôle choisi par assignReferee (match de tableau : V proposé)', async () => {
    const call = setup({
      referee: ref('Ra'),
      refereeRoles: [entry('Ra', 'P')],
    });
    fireEvent.change(screen.getByLabelText('Ajouter un arbitre'), { target: { value: 'Rb' } });
    fireEvent.change(screen.getByLabelText('Rôle du nouvel arbitre'), { target: { value: 'V' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('assignReferee', {
        competitionId: 'c1',
        matchId: 'm1',
        refereeId: 'Rb',
        role: 'V',
      })
    );
  });

  it('match de poule : pas de vidéo ; changement de rôle d’un assistant et retrait', async () => {
    const call = setup({
      poolId: 'p1',
      referee: ref('Ra'),
      refereeRoles: [entry('Ra', 'P'), entry('Rb', 'A')],
    });
    const options = Array.from(
      screen.getByLabelText('Rôle du nouvel arbitre').querySelectorAll('option')
    ).map(o => o.value);
    expect(options).toEqual(['P', 'A']);
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Rb Prenom' }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('assignReferee', {
        competitionId: 'c1',
        matchId: 'm1',
        refereeId: null,
        role: 'A',
      })
    );
  });

  it('referee_already_assigned : refus affiché traduit', async () => {
    const call = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('brut'), { code: 'referee_already_assigned' }));
    setup({ referee: ref('Ra'), refereeRoles: [entry('Ra', 'P')] }, call);
    fireEvent.change(screen.getByLabelText('Ajouter un arbitre'), { target: { value: 'Rb' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(await screen.findByText(/Arbitre déjà posé sur cette rencontre/)).toBeInTheDocument();
    expect(screen.queryByText('brut')).toBeNull();
  });

  it('arbitre non neutre et avertissements du moteur : avis traduits, jamais ignorés', async () => {
    const call = vi.fn().mockResolvedValue({
      conflicts: ['club', 'region'],
      warnings: ['Arbitre déjà sur un match simultané'],
    });
    setup({ referee: ref('Ra'), refereeRoles: [entry('Ra', 'P')] }, call);
    fireEvent.change(screen.getByLabelText('Ajouter un arbitre'), { target: { value: 'Rb' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    expect(await screen.findByText(/Arbitre non neutre : /)).toBeInTheDocument();
    expect(screen.getByText(/Arbitre non neutre : club, ligue/)).toBeInTheDocument();
    expect(screen.getByText(/Attention : Arbitre déjà sur un match simultané/)).toBeInTheDocument();
  });

  it('sans conflit ni avertissement : aucun avis', async () => {
    const call = vi.fn().mockResolvedValue({ conflicts: [], warnings: [] });
    setup({ referee: ref('Ra'), refereeRoles: [entry('Ra', 'P')] }, call);
    fireEvent.change(screen.getByLabelText('Ajouter un arbitre'), { target: { value: 'Rb' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(call).toHaveBeenCalled());
    expect(screen.queryByText(/Arbitre non neutre/)).toBeNull();
    expect(screen.queryByText(/Attention :/)).toBeNull();
  });
});
