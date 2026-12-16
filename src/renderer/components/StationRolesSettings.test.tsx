// @vitest-environment jsdom
/**
 * Paramètres → rôles personnalisés et journal de sécurité (docs/adr/0054, lot 5) : l'écran
 * affiche les cases accordables et appelle le contrat ; le refus vient du moteur.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  StationAuditSettings,
  StationRolesMatrix,
  StationRolesSettings,
} from './StationRolesSettings';
import { StationAccountsSettings } from './ClientServerSettingsSection';
import { fakeApiBridge } from '../testUtils/apiBridge';
import { ApiError } from '../../shared/api/client';

vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
const showToast = vi.fn();
vi.mock('./Toast', () => ({ useToast: () => ({ showToast }) }));

let roles: any[];
let createRole: Mock<(input: any) => Promise<unknown>>;
let deleteRole: Mock<(input: any) => Promise<unknown>>;
let updateRole: Mock<(input: any) => Promise<unknown>>;
let createAccount: Mock<(input: any) => Promise<unknown>>;
let updateAccount: Mock<(input: any) => Promise<unknown>>;

beforeEach(() => {
  showToast.mockReset();
  roles = [];
  createRole = vi.fn(async (input: any) => {
    if (input.permissions.includes('pools:close')) {
      throw new ApiError('permission_denied', 'Droits supérieurs aux vôtres');
    }
    const role = { id: 'r1', description: '', ...input };
    roles.push(role);
    return role;
  });
  deleteRole = vi.fn(async () => {
    roles = [];
    return { deleted: true };
  });
  updateRole = vi.fn(async (input: any) => {
    roles = roles.map(r => (r.id === input.roleId ? { ...r, permissions: input.permissions } : r));
    return roles[0];
  });
  createAccount = vi.fn(async (input: any) => {
    // Le moteur seul impose l'arène de l'arbitre (ADR-0029)
    if (input.role === 'referee' && !input.scopes) {
      throw new ApiError('invalid_input', 'Le rôle arbitre exige une arène');
    }
    return { id: 'a1', ...input };
  });
  updateAccount = vi.fn(async (input: any) => ({ id: input.accountId, ...input }));
  (window as any).electronAPI = {
    api: fakeApiBridge({
      listRoles: async () => ({
        roles: [...roles],
        systemRoles: [
          { id: 'assistant', permissions: ['checkin:write', 'pools:draw'] },
          { id: 'public', permissions: ['pools:draw'] },
        ],
      }),
      createRole,
      deleteRole,
      updateRole,
      listPermissions: async () => ({
        permissions: [
          { id: 'checkin:write', risk: 'write', scopes: ['station'], grantable: true },
          { id: 'pools:draw', risk: 'write', scopes: ['station'], grantable: true },
          { id: 'pools:close', risk: 'write', scopes: ['station'], grantable: true },
          { id: 'station:admin', risk: 'admin', scopes: ['station'], grantable: false },
        ],
      }),
      listStationAudit: async () => ({
        entries: [
          {
            at: '2026-12-15T10:00:00.000Z',
            account: 'a1',
            session: 's1',
            command: 'grantStationAccount',
            permission: 'pools:draw',
            scope: 'competition:c1',
            decision: 'scope_denied',
          },
        ],
      }),
      listCompetitions: async () => [
        { id: 'c1', title: 'Sabre M15' },
        { id: 'c2', title: 'Fleuret F13' },
      ],
      listStationAccounts: async () => ({
        accounts: [
          {
            id: 'a7',
            login: 'Zoe',
            role: 'assistant',
            competitionIds: ['c1'],
            roleIds: ['assistant', 'r9'],
            scopes: [{ type: 'competition', id: 'c1' }],
          },
        ],
      }),
      createStationAccount: createAccount,
      updateStationAccount: updateAccount,
    }),
  };
});

afterEach(() => {
  delete (window as any).electronAPI;
});

describe('rôles personnalisés (ADR-0054 § 2)', () => {
  it('cases des seules permissions accordables ; rôle créé puis supprimé par le contrat', async () => {
    render(<StationRolesSettings />);
    expect(await screen.findByLabelText('checkin:write')).toBeInTheDocument();
    expect(screen.queryByLabelText('station:admin')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nom du rôle'), { target: { value: 'Pointeur' } });
    fireEvent.click(screen.getByLabelText('checkin:write'));
    fireEvent.click(screen.getByText('Créer le rôle'));
    await waitFor(() =>
      expect(createRole).toHaveBeenCalledWith({ name: 'Pointeur', permissions: ['checkin:write'] })
    );
    expect(await screen.findByText('Pointeur')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Supprimer le rôle'));
    await waitFor(() => expect(deleteRole).toHaveBeenCalledWith({ roleId: 'r1' }));
  });

  it('refus du moteur affiché, jamais décidé par l’écran', async () => {
    render(<StationRolesSettings />);
    await screen.findByLabelText('pools:close');
    fireEvent.change(screen.getByLabelText('Nom du rôle'), { target: { value: 'Trop' } });
    fireEvent.click(screen.getByLabelText('pools:close'));
    fireEvent.click(screen.getByText('Créer le rôle'));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(expect.stringContaining('Droits supérieurs'), 'error')
    );
  });

  it('création de compte : rôle système ou rôle personnalisé choisi', async () => {
    roles = [{ id: 'r9', name: 'Pointeur', description: '', permissions: ['checkin:write'] }];
    render(<StationAccountsSettings />);
    await screen.findByText('Pointeur');
    fireEvent.change(screen.getByLabelText('Identifiant'), { target: { value: 'Alice' } });
    fireEvent.change(screen.getByLabelText('Mot de passe · 8 car. min.'), {
      target: { value: 'mot-de-passe-1' },
    });
    fireEvent.change(screen.getByLabelText('Rôle'), { target: { value: 'r9' } });
    fireEvent.click(screen.getByText('Créer le compte'));
    await waitFor(() =>
      expect(createAccount).toHaveBeenCalledWith(
        expect.objectContaining({ login: 'Alice', roleIds: ['r9'] })
      )
    );
    fireEvent.change(screen.getByLabelText('Identifiant'), { target: { value: 'Bob' } });
    fireEvent.change(screen.getByLabelText('Mot de passe · 8 car. min.'), {
      target: { value: 'mot-de-passe-2' },
    });
    fireEvent.change(screen.getByLabelText('Rôle'), { target: { value: 'referee' } });
    // arbitre sans arène : refus du moteur affiché, l'écran ne décide pas
    fireEvent.click(screen.getByText('Créer le compte'));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(expect.stringContaining('exige une arène'), 'error')
    );
    fireEvent.change(screen.getByLabelText('Type de portée'), { target: { value: 'arena' } });
    fireEvent.change(screen.getByLabelText('Portée du compte'), { target: { value: '2' } });
    fireEvent.click(screen.getByText('Créer le compte'));
    await waitFor(() =>
      expect(createAccount).toHaveBeenLastCalledWith(
        expect.objectContaining({ role: 'referee', scopes: [{ type: 'arena', id: '2' }] })
      )
    );
  });
});

describe('éditeur de rôle, portée, matrice (ADR-0054 lot 5)', () => {
  it('permissions d’un rôle modifiées par updateRole', async () => {
    roles = [{ id: 'r1', name: 'Pointeur', description: '', permissions: ['checkin:write'] }];
    render(<StationRolesSettings />);
    fireEvent.click(await screen.findByLabelText('Modifier les permissions du rôle'));
    const box = (await screen.findAllByLabelText('pools:draw'))[0];
    fireEvent.click(box);
    fireEvent.click(screen.getByText('Enregistrer le rôle'));
    await waitFor(() =>
      expect(updateRole).toHaveBeenCalledWith({
        roleId: 'r1',
        permissions: ['checkin:write', 'pools:draw'],
      })
    );
  });

  it('les rôles système sont proposés à la création', async () => {
    render(<StationAccountsSettings />);
    const select = await screen.findByLabelText('Rôle');
    const labels = Array.from(select.querySelectorAll('option')).map(o => o.textContent);
    expect(labels).toEqual(
      expect.arrayContaining([
        'Administrateur (--server)',
        'Directeur de journée',
        "Directeur technique d'épreuve",
        'Assistant',
        'Pointage',
        'Gestionnaire de club',
        'Arbitre',
        'Public',
      ])
    );
  });

  it('arbitre : sa piste devient une portée arena ; autres rôles : épreuves désignées', async () => {
    render(<StationAccountsSettings />);
    await screen.findByLabelText('Rôle');
    const fillAccount = (login: string) => {
      fireEvent.change(screen.getByLabelText('Identifiant'), { target: { value: login } });
      fireEvent.change(screen.getByLabelText('Mot de passe · 8 car. min.'), {
        target: { value: 'mot-de-passe-1' },
      });
    };
    fillAccount('Arb');
    fireEvent.change(screen.getByLabelText('Rôle'), { target: { value: 'referee' } });
    fireEvent.change(screen.getByLabelText('Type de portée'), { target: { value: 'arena' } });
    fireEvent.change(screen.getByLabelText('Portée du compte'), { target: { value: '3' } });
    fireEvent.click(screen.getByText('Créer le compte'));
    await waitFor(() =>
      expect(createAccount).toHaveBeenCalledWith(
        expect.objectContaining({ role: 'referee', scopes: [{ type: 'arena', id: '3' }] })
      )
    );
    fillAccount('Dt');
    fireEvent.change(screen.getByLabelText('Rôle'), { target: { value: 'competitionDirector' } });
    fireEvent.change(screen.getByLabelText('Type de portée'), {
      target: { value: 'competition' },
    });
    fireEvent.click(screen.getByLabelText('Sabre M15'));
    fireEvent.click(screen.getByLabelText('Fleuret F13'));
    fireEvent.click(screen.getByText('Créer le compte'));
    await waitFor(() =>
      expect(createAccount).toHaveBeenLastCalledWith(
        expect.objectContaining({ competitionIds: ['c1', 'c2'] })
      )
    );
  });

  it('matrice en lecture : rôles et permissions fournis par le moteur', async () => {
    render(<StationRolesMatrix />);
    expect(screen.getByText('Matrice des rôles système')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('columnheader')).toHaveLength(3));
    // groupe pools : 1 permission sur 1 pour les deux rôles ; groupe checkin : assistant seul
    expect(screen.getAllByText('1/1').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('0/1')).toBeInTheDocument();
  });

  it('rôle porté par un compte : refus du catalogue traduit', async () => {
    roles = [{ id: 'r1', name: 'Pointeur', description: '', permissions: ['checkin:write'] }];
    deleteRole.mockRejectedValueOnce(new ApiError('role_in_use', 'brut'));
    render(<StationRolesSettings />);
    fireEvent.click(await screen.findByLabelText('Supprimer le rôle'));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(expect.stringContaining('retirez-le'), 'error')
    );
  });

  it('nom de rôle déjà pris : refus du catalogue traduit', async () => {
    createRole.mockRejectedValueOnce(new ApiError('role_name_taken', 'brut'));
    render(<StationRolesSettings />);
    await screen.findByLabelText('checkin:write');
    fireEvent.change(screen.getByLabelText('Nom du rôle'), { target: { value: 'Pointeur' } });
    fireEvent.click(screen.getByLabelText('checkin:write'));
    fireEvent.click(screen.getByText('Créer le rôle'));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(expect.stringContaining('déjà pris'), 'error')
    );
  });
});

describe('journal de sécurité (ADR-0054 § 8)', () => {
  it('refus et changements affichés, identifiants seulement', async () => {
    render(<StationAuditSettings />);
    expect(await screen.findByText('grantStationAccount')).toBeInTheDocument();
    expect(screen.getByText(/pools:draw · competition:c1 · portée refusée/)).toBeInTheDocument();
  });
});

describe('modification du rôle d’un compte existant', () => {
  it('rôle et portée remplacés par le contrat ; les autres rôles du compte sont gardés', async () => {
    render(<StationAccountsSettings />);
    await screen.findByText('Zoe');
    fireEvent.click(screen.getByLabelText('Modifier le rôle et la portée'));
    fireEvent.change(screen.getAllByLabelText('Rôle')[0], { target: { value: 'checkIn' } });
    fireEvent.click(screen.getByText('Enregistrer le rôle'));
    await waitFor(() =>
      expect(updateAccount).toHaveBeenCalledWith({
        accountId: 'a7',
        roleIds: ['checkIn', 'r9'],
        scopes: [{ type: 'competition', id: 'c1' }],
      })
    );
    fireEvent.click(screen.getByLabelText('Modifier le rôle et la portée'));
    fireEvent.change(screen.getAllByLabelText('Type de portée')[0], { target: { value: 'arena' } });
    fireEvent.change(screen.getAllByLabelText('Portée du compte')[0], { target: { value: '3' } });
    fireEvent.click(screen.getByText('Enregistrer le rôle'));
    await waitFor(() =>
      expect(updateAccount).toHaveBeenLastCalledWith({
        accountId: 'a7',
        roleIds: ['assistant', 'r9'],
        scopes: [{ type: 'arena', id: '3' }],
      })
    );
  });

  it('refus du moteur à la modification : affiché, jamais décidé par l’écran', async () => {
    updateAccount.mockRejectedValueOnce(
      new ApiError('permission_denied', 'Le compte admin ne se modifie qu’en --server')
    );
    render(<StationAccountsSettings />);
    await screen.findByText('Zoe');
    fireEvent.click(screen.getByLabelText('Modifier le rôle et la portée'));
    fireEvent.click(screen.getByText('Enregistrer le rôle'));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.stringContaining('ne se modifie qu’en'),
        'error'
      )
    );
  });
});

describe('sélecteur d’épreuves du compte', () => {
  it('liste déroulante à choix multiple : les épreuves cochées deviennent ses portées', async () => {
    render(<StationAccountsSettings />);
    await screen.findByText('Zoe');
    fireEvent.change(screen.getByLabelText('Identifiant'), { target: { value: 'Max' } });
    fireEvent.change(screen.getByLabelText('Mot de passe · 8 car. min.'), {
      target: { value: 'mot-de-passe-3' },
    });
    // Un seul sélecteur de création (celui de la ligne de Zoe n'est pas ouvert) : par épreuve
    const boxes = screen.getAllByLabelText('Fleuret F13');
    fireEvent.click(boxes[boxes.length - 1]);
    const sabre = screen.getAllByLabelText('Sabre M15');
    fireEvent.click(sabre[sabre.length - 1]);
    fireEvent.click(screen.getByText('Créer le compte'));
    await waitFor(() =>
      expect(createAccount).toHaveBeenCalledWith(
        expect.objectContaining({ login: 'Max', competitionIds: ['c2', 'c1'] })
      )
    );
  });
});
