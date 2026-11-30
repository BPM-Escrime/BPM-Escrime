// @vitest-environment jsdom
/**
 * Volet « Postes clients » de la saisie distante (docs/adr/0029, lot 3) : comptes lus par
 * listStationAccounts, créés et supprimés par le contrat, refus du moteur affiché.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StationAccountsPanel } from './StationAccountsPanel';
import { fakeApiBridge } from '../../testUtils/apiBridge';
import { ApiError } from '../../../shared/api/client';
import type { StationAccountView } from '../../../shared/domain/stations/accounts';

vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
const showToast = vi.fn();
vi.mock('../Toast', () => ({ useToast: () => ({ showToast }) }));

let accounts: StationAccountView[];
let create: Mock<(input: any) => Promise<unknown>>;
let remove: Mock<(input: any) => Promise<unknown>>;
let update: Mock<(input: any) => Promise<unknown>>;

beforeEach(() => {
  showToast.mockReset();
  accounts = [];
  create = vi.fn(async (input: any) => {
    if (input.password.length < 8) {
      throw new ApiError('weak_password', 'Mot de passe trop court');
    }
    const account = {
      id: `a${accounts.length + 1}`,
      login: input.login,
      role: 'assistant' as const,
      competitionIds: input.competitionIds,
      createdAt: '',
      updatedAt: '',
    };
    accounts.push(account);
    return account;
  });
  remove = vi.fn(async ({ accountId }: { accountId: string }) => {
    accounts = accounts.filter(a => a.id !== accountId);
    return { deleted: true };
  });
  update = vi.fn(async (input: any) => ({ ...accounts[0], ...input }));
  (window as any).electronAPI = {
    api: fakeApiBridge({
      getRemoteCertFingerprint: async () => 'AB:CD:EF',
      updateStationAccount: update,
      listStationAccounts: async () => ({ accounts: [...accounts] }),
      createStationAccount: create,
      deleteStationAccount: remove,
    }),
  };
});

afterEach(() => {
  delete (window as any).electronAPI;
});

const renderPanel = () =>
  render(<StationAccountsPanel competitionId="c1" serverUrl="https://192.168.1.10:8066" />);

const fill = (login: string, password: string) => {
  fireEvent.change(screen.getByLabelText('Identifiant'), { target: { value: login } });
  fireEvent.change(screen.getByLabelText('Mot de passe · 8 car. min.'), {
    target: { value: password },
  });
};

describe('StationAccountsPanel (docs/adr/0029)', () => {
  it('sans compte : poste seul ; création limitée à cette épreuve par défaut', async () => {
    renderPanel();
    await screen.findByText('Aucun compte : poste seul');
    expect(screen.getByLabelText('Créer le compte')).toBeDisabled();
    fill('assistant-1', 'mot-de-passe-1');
    fireEvent.click(screen.getByLabelText('Créer le compte'));
    await screen.findByText('assistant-1');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        login: 'assistant-1',
        role: 'assistant',
        competitionIds: ['c1'],
      })
    );
    expect(screen.getByText('Cette épreuve')).toBeInTheDocument();
  });

  it('toutes les épreuves si décoché ; suppression', async () => {
    renderPanel();
    await screen.findByText('Aucun compte : poste seul');
    fireEvent.click(screen.getByRole('checkbox'));
    fill('porte', 'mot-de-passe-2');
    fireEvent.click(screen.getByLabelText('Créer le compte'));
    await screen.findByText('Toutes les épreuves');
    fireEvent.click(screen.getByLabelText('Supprimer le compte'));
    await screen.findByText('Aucun compte : poste seul');
    expect(remove).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'a1' }));
  });

  it('refus du moteur traduit (ADR-0009), saisie gardée', async () => {
    renderPanel();
    await screen.findByText('Aucun compte : poste seul');
    fill('assistant-1', 'court');
    fireEvent.click(screen.getByLabelText('Créer le compte'));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.stringContaining('8 caractères minimum'),
        'error'
      )
    );
    expect(screen.getByLabelText('Identifiant')).toHaveValue('assistant-1');
  });

  it('empreinte du poste affichée ; mot de passe changé par updateStationAccount', async () => {
    renderPanel();
    await screen.findByText('AB:CD:EF');
    await screen.findByText('Aucun compte : poste seul');
    fill('assistant-1', 'mot-de-passe-1');
    fireEvent.click(screen.getByLabelText('Créer le compte'));
    await screen.findByText('assistant-1');
    fireEvent.click(screen.getByLabelText('Changer le mot de passe'));
    fireEvent.change(screen.getByLabelText('Nouveau mot de passe · 8 car. min.'), {
      target: { value: 'nouveau-mot-de-passe' },
    });
    fireEvent.click(screen.getByLabelText('Définir le mot de passe'));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: 'a1', password: 'nouveau-mot-de-passe' })
      )
    );
    expect(showToast).toHaveBeenCalledWith(
      'Mot de passe changé : sessions du compte fermées',
      'success'
    );
  });
});
