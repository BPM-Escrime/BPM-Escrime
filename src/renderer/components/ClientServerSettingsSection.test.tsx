// @vitest-environment jsdom
/**
 * Paramètres → Mode Client-Serveur (docs/adr/0029) : mode serveur (activation, port, HTTPS,
 * empreinte en infobulle de l'adresse) ; comptes déclarés une fois pour toutes les épreuves,
 * créés, modifiés et supprimés par le contrat, refus du moteur affiché.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StationAccountsSettings, StationServerSettings } from './ClientServerSettingsSection';
import type { StationServerStatus } from '../../shared/types/stationServer';
import { fakeApiBridge } from '../testUtils/apiBridge';
import { ApiError } from '../../shared/api/client';
import type { StationAccountView } from '../../shared/domain/stations/accounts';

vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
const showToast = vi.fn();
vi.mock('./Toast', () => ({ useToast: () => ({ showToast }) }));

let accounts: StationAccountView[];
let create: Mock<(input: any) => Promise<unknown>>;
let remove: Mock<(input: any) => Promise<unknown>>;
let update: Mock<(input: any) => Promise<unknown>>;
let server: StationServerStatus;
let defaultRole = 'assistant';
let setServer: Mock<(input: any) => Promise<StationServerStatus>>;
let serverUpdate: any;
let getUpdate: Mock<(input: any) => Promise<unknown>>;
let installUpdate: Mock<(input: any) => Promise<unknown>>;
let listBackups: Mock<(input: any) => Promise<unknown>>;
let restoreBackup: Mock<(input: any) => Promise<unknown>>;
let createBackup: Mock<(input: any) => Promise<unknown>>;
let disk: {
  totalBytes: number;
  freeBytes: number;
  usedBytes: number;
  usedPercent: number;
  warning: boolean;
} | null;

const FP = Array.from({ length: 32 }, () => 'AB').join(':');

beforeEach(() => {
  showToast.mockReset();
  accounts = [];
  defaultRole = 'assistant';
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
  disk = null;
  serverUpdate = {
    supported: true,
    channel: 'stable',
    current: { version: '3.1.0', build: 2475 },
    available: null,
    pending: false,
  };
  getUpdate = vi.fn(async (input: any) =>
    input.check
      ? { ...serverUpdate, available: { version: '3.2.0', build: 2500, fileName: 'bpm_arm64.deb' } }
      : serverUpdate
  );
  installUpdate = vi.fn(async () => ({ version: '3.2.0', build: 2500 }));
  listBackups = vi.fn(async () => [
    {
      name: 'BPM-Escrime-avant-mise-a-jour-X.bpm',
      kind: 'update',
      date: '2026-12-20T10:00:00.000Z',
      size: 10,
    },
  ]);
  restoreBackup = vi.fn(async () => ({}));
  createBackup = vi.fn(async () => ({ name: 'BPM-Escrime-a-la-demande-X.bpm' }));
  server = { enabled: false, port: 8065, useHttps: true, startAtLaunch: false, running: false };
  setServer = vi.fn(async (patch: any) => {
    server = { ...server, ...patch };
    server = server.enabled
      ? {
          ...server,
          running: true,
          actualPort: server.port,
          url: `${server.useHttps ? 'https' : 'http'}://192.168.1.10:${server.port}`,
          ...(server.useHttps ? { fingerprint: FP } : {}),
        }
      : {
          enabled: false,
          port: server.port,
          useHttps: server.useHttps,
          startAtLaunch: server.startAtLaunch,
          running: false,
        };
    return server;
  });
  (window as any).electronAPI = {
    api: fakeApiBridge({
      getStationServerStatus: async () => server,
      getServerDiskUsage: async () => disk,
      getServerUpdate: getUpdate,
      installServerUpdate: installUpdate,
      listServerBackups: listBackups,
      restoreServerBackup: restoreBackup,
      createServerBackup: createBackup,
      updateStationServerSettings: setServer,
      updateStationAccount: update,
      listStationAccounts: async () => ({ accounts: [...accounts] }),
      getDefaultAccountRole: async () => ({ roleId: defaultRole }),
      createStationAccount: create,
      deleteStationAccount: remove,
    }),
  };
});

afterEach(() => {
  delete (window as any).electronAPI;
});

const renderPanel = () => render(<StationAccountsSettings />);

const fill = (login: string, password: string) => {
  fireEvent.change(screen.getByLabelText('Identifiant'), { target: { value: login } });
  fireEvent.change(screen.getByLabelText('Mot de passe · 8 car. min.'), {
    target: { value: password },
  });
};

describe('mode serveur (docs/adr/0029)', () => {
  it('désactivé par défaut, port 8065 ; activé : adresse, empreinte en infobulle', async () => {
    render(<StationServerSettings />);
    expect(await screen.findByText('Arrêté.')).toBeInTheDocument();
    expect(screen.getByLabelText('Port')).toHaveValue(8065);
    expect(screen.getByLabelText('HTTPS (recommandé)')).toBeChecked();
    fireEvent.click(screen.getByLabelText('Activer le mode serveur'));
    const url = await screen.findByText('https://192.168.1.10:8065');
    expect(setServer).toHaveBeenCalledWith({ enabled: true });
    expect(url).toHaveAttribute(
      'data-tooltip',
      `Empreinte du certificat (SHA-256), à comparer sur le poste client : ${FP}`
    );
    expect(screen.queryByText(FP)).not.toBeInTheDocument();
    // QR « Rejoindre la salle » (#2460) proposé par le poste serveur en HTTPS
    expect(screen.getByText('Rejoindre la salle (QR)')).toBeInTheDocument();
  });

  it('port changé à la sortie du champ ; HTTP signalé, sans empreinte', async () => {
    render(<StationServerSettings />);
    await screen.findByText('Arrêté.');
    fireEvent.change(screen.getByLabelText('Port'), { target: { value: '9100' } });
    fireEvent.blur(screen.getByLabelText('Port'));
    await waitFor(() => expect(setServer).toHaveBeenCalledWith({ port: 9100 }));
    fireEvent.click(screen.getByLabelText('HTTPS (recommandé)'));
    await screen.findByText(/circulent en clair/);
    fireEvent.click(screen.getByLabelText('Activer le mode serveur'));
    const url = await screen.findByText('http://192.168.1.10:9100');
    expect(url).not.toHaveAttribute('data-tooltip');
  });

  it('option « au démarrage » : réglage enregistré, mode serveur non démarré pour autant', async () => {
    render(<StationServerSettings />);
    await screen.findByText('Arrêté.');
    fireEvent.click(screen.getByLabelText('Activer le mode serveur au démarrage de l’application'));
    await waitFor(() => expect(setServer).toHaveBeenCalledWith({ startAtLaunch: true }));
    expect(
      screen.getByLabelText('Activer le mode serveur au démarrage de l’application')
    ).toBeChecked();
    expect(screen.getByText('Arrêté.')).toBeInTheDocument();
  });

  it('démarrage impossible : motif affiché', async () => {
    server = { ...server, enabled: true, error: 'port_in_use' };
    const { unmount } = render(<StationServerSettings />);
    expect(await screen.findByText('Démarrage impossible : aucun port libre')).toBeInTheDocument();
    unmount();
    server = { ...server, error: 'tls_cert_failed' };
    render(<StationServerSettings />);
    expect(
      await screen.findByText('Démarrage impossible : certificat TLS impossible à générer')
    ).toBeInTheDocument();
  });
});

describe('espace disque du serveur (ADR-0095 § 10)', () => {
  const GO = 1024 ** 3;

  it('sous 80 % : volume affiché, sans alerte', async () => {
    disk = {
      totalBytes: 100 * GO,
      freeBytes: 60 * GO,
      usedBytes: 40 * GO,
      usedPercent: 40,
      warning: false,
    };
    render(<StationServerSettings />);
    const line = await screen.findByTestId('server-disk');
    expect(line).toHaveTextContent('Disque : 40 % utilisé, 60.0 Go libres.');
    expect(line).toHaveAttribute('role', 'status');
  });

  it('à partir de 80 % : avertissement', async () => {
    disk = {
      totalBytes: 100 * GO,
      freeBytes: 10 * GO,
      usedBytes: 90 * GO,
      usedPercent: 90,
      warning: true,
    };
    render(<StationServerSettings />);
    const line = await screen.findByTestId('server-disk');
    expect(line).toHaveTextContent('Disque presque plein : 90 % utilisé');
    expect(line).toHaveAttribute('role', 'alert');
  });

  it('mesure indisponible : rien d’affiché', async () => {
    render(<StationServerSettings />);
    await screen.findByText('Arrêté.');
    expect(screen.queryByTestId('server-disk')).not.toBeInTheDocument();
  });
});

describe('mise à jour du serveur depuis la console (ADR-0095 § 5 et 7)', () => {
  it('version installée affichée sans requête du dépôt ; recherche seulement au clic', async () => {
    render(<StationServerSettings />);
    const box = await screen.findByTestId('server-update');
    expect(box).toHaveTextContent('Version installée : 3.1.0 (build 2475).');
    expect(getUpdate).toHaveBeenCalledTimes(1);
    expect(getUpdate).toHaveBeenLastCalledWith({ check: false });
    fireEvent.click(screen.getByRole('button', { name: 'Rechercher une mise à jour' }));
    expect(await screen.findByText('Version stable 3.2.0 disponible.')).toBeInTheDocument();
    expect(getUpdate).toHaveBeenLastCalledWith({ check: true });
  });

  it('préparer la mise à jour : commande envoyée, dépôt annoncé, bouton bloqué', async () => {
    render(<StationServerSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rechercher une mise à jour' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Préparer la mise à jour' }));
    expect(await screen.findByText(/Mise à jour déposée/)).toBeInTheDocument();
    expect(installUpdate).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Rechercher une mise à jour' })).toBeDisabled();
  });

  it('à jour : message, aucune proposition', async () => {
    getUpdate.mockImplementation(async () => serverUpdate);
    render(<StationServerSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rechercher une mise à jour' }));
    expect(await screen.findByText('Le serveur est à jour (canal stable).')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Préparer la mise à jour' })).toBeNull();
  });

  it('refus de la mise à jour : code traduit, pas de message brut', async () => {
    installUpdate.mockRejectedValue(new ApiError('update_refused', 'SHA brut du moteur'));
    render(<StationServerSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rechercher une mise à jour' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Préparer la mise à jour' }));
    expect(
      await screen.findByText(/Mise à jour impossible : Mise à jour refusée/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/SHA brut/)).toBeNull();
  });

  it('hors image : section absente', async () => {
    serverUpdate = { ...serverUpdate, supported: false };
    render(<StationServerSettings />);
    await screen.findByText('Arrêté.');
    expect(screen.queryByTestId('server-update')).not.toBeInTheDocument();
  });
});

describe('restauration d’une sauvegarde depuis la console (ADR-0106)', () => {
  it('liste les copies ; la confirmation prévient, rien n’est envoyé avant elle', async () => {
    render(<StationServerSettings />);
    const box = await screen.findByTestId('server-backups');
    expect(box).toHaveTextContent('Avant mise à jour');
    fireEvent.click(screen.getByRole('button', { name: 'Restaurer' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('reviennent à l’état de cette copie'.replace('’', "'"));
    expect(alert).toHaveTextContent(
      "Les réglages du poste et les comptes restent ceux d'aujourd'hui"
    );
    expect(alert).toHaveTextContent('peut réapparaître');
    expect(alert).toHaveTextContent('La console sera indisponible pendant le redémarrage');
    expect(restoreBackup).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(restoreBackup).not.toHaveBeenCalled();
  });

  it('confirmer : commande avec le NOM de la copie (jamais un chemin), redémarrage annoncé', async () => {
    render(<StationServerSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Restaurer' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmer la restauration' }));
    expect(await screen.findByText(/le serveur redémarre/)).toBeInTheDocument();
    expect(restoreBackup).toHaveBeenCalledWith({ name: 'BPM-Escrime-avant-mise-a-jour-X.bpm' });
  });

  it('refus du serveur utilisé : code traduit, pas de message brut', async () => {
    restoreBackup.mockRejectedValue(new ApiError('restore_busy', 'brut moteur'));
    render(<StationServerSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Restaurer' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmer la restauration' }));
    expect(
      await screen.findByText(/Restauration impossible : Opération impossible maintenant/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/brut moteur/)).toBeNull();
  });

  it('hors image : aucune liste demandée, section absente', async () => {
    serverUpdate = { ...serverUpdate, supported: false };
    render(<StationServerSettings />);
    await screen.findByText('Arrêté.');
    expect(listBackups).not.toHaveBeenCalled();
    expect(screen.queryByTestId('server-backups')).not.toBeInTheDocument();
  });

  it('sans copie : la section reste, avec le bouton de création (image seulement)', async () => {
    listBackups.mockResolvedValue([]);
    render(<StationServerSettings />);
    const box = await screen.findByTestId('server-backups');
    expect(box).toContainElement(
      screen.getByRole('button', { name: 'Créer une sauvegarde maintenant' })
    );
    expect(screen.queryByRole('button', { name: 'Restaurer' })).toBeNull();
  });

  it('créer une sauvegarde : commande sans entrée, message, liste rafraîchie', async () => {
    render(<StationServerSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Créer une sauvegarde maintenant' }));
    expect(await screen.findByText(/Sauvegarde créée le \d.*\d/)).toBeInTheDocument();
    expect(screen.queryByText(/\{\{/)).toBeNull();
    expect(createBackup).toHaveBeenCalledWith({});
    expect(listBackups).toHaveBeenCalledTimes(2);
  });

  it('erreur interne : traduite, jamais le message brut', async () => {
    createBackup.mockRejectedValue(new ApiError('internal', '/chemin/brut/secret'));
    render(<StationServerSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Créer une sauvegarde maintenant' }));
    expect(await screen.findByText(/Sauvegarde impossible : /)).toBeInTheDocument();
    expect(screen.queryByText(/secret/)).toBeNull();
  });

  it('création réussie puis liste en échec : le message de réussite reste', async () => {
    render(<StationServerSettings />);
    const button = await screen.findByRole('button', { name: 'Créer une sauvegarde maintenant' });
    listBackups.mockRejectedValue(new Error('liste'));
    fireEvent.click(button);
    expect(await screen.findByText(/Sauvegarde créée le \d.*\d/)).toBeInTheDocument();
    expect(screen.queryByText(/\{\{/)).toBeNull();
    expect(screen.queryByText(/Sauvegarde impossible/)).toBeNull();
  });

  it('espace insuffisant : code traduit, pas de message brut', async () => {
    createBackup.mockRejectedValue(new ApiError('backup_no_space', 'brut moteur'));
    render(<StationServerSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Créer une sauvegarde maintenant' }));
    expect(
      await screen.findByText(/Sauvegarde impossible : Espace disque insuffisant/)
    ).toBeInTheDocument();
    expect(screen.queryByText(/brut moteur/)).toBeNull();
  });
});

describe('comptes des postes clients (docs/adr/0029)', () => {
  it('sans compte : poste seul ; compte créé pour toutes les épreuves', async () => {
    renderPanel();
    await screen.findByText('Aucun compte : poste seul');
    expect(screen.getByText('Créer le compte')).toBeDisabled();
    fill('assistant-1', 'mot-de-passe-1');
    fireEvent.click(screen.getByText('Créer le compte'));
    await screen.findByText('assistant-1');
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ login: 'assistant-1', role: 'assistant', competitionIds: [] })
    );
    expect(screen.getByText(/Assistant · Toutes les épreuves/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Supprimer le compte'));
    await screen.findByText('Aucun compte : poste seul');
    expect(remove).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'a1' }));
  });

  it('rôle présélectionné à la création : le rôle par défaut du poste (ADR-0099 § 3)', async () => {
    defaultRole = 'checkIn';
    renderPanel();
    await waitFor(() => expect(screen.getByLabelText('Rôle')).toHaveValue('checkIn'));
  });

  it('rôle par défaut absent ou refusé : assistant présélectionné', async () => {
    renderPanel();
    expect(await screen.findByLabelText('Rôle')).toHaveValue('assistant');
  });

  it('portée d’arme du Mode Club : armes choisies, envoyées en portées weapon', async () => {
    renderPanel();
    await screen.findByText('Aucun compte : poste seul');
    fireEvent.change(screen.getByLabelText('Type de portée'), { target: { value: 'weapon' } });
    fireEvent.click(screen.getByLabelText('Épée'));
    fireEvent.click(screen.getByLabelText('Sabre'));
    fill('club-1', 'mot-de-passe-1');
    fireEvent.click(screen.getByText('Créer le compte'));
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        competitionIds: [],
        scopes: [
          { type: 'weapon', id: 'E' },
          { type: 'weapon', id: 'S' },
        ],
      })
    );
  });

  it('refus du moteur traduit (ADR-0009), saisie gardée', async () => {
    renderPanel();
    await screen.findByText('Aucun compte : poste seul');
    fill('assistant-1', 'court');
    fireEvent.click(screen.getByText('Créer le compte'));
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.stringContaining('8 caractères minimum'),
        'error'
      )
    );
    expect(screen.getByLabelText('Identifiant')).toHaveValue('assistant-1');
  });

  it('compte créé avant le mode Client-Serveur : épreuves désignées gardées', async () => {
    accounts = [
      {
        id: 'a9',
        login: 'ancien',
        role: 'assistant',
        competitionIds: ['c1', 'c2'],
        createdAt: '',
        updatedAt: '',
      },
    ];
    renderPanel();
    expect(await screen.findByText(/Assistant · Épreuves désignées : 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Changer le mot de passe'));
    fireEvent.change(screen.getByLabelText('Nouveau mot de passe · 8 car. min.'), {
      target: { value: 'nouveau-mot-de-passe' },
    });
    fireEvent.click(screen.getByText('Définir le mot de passe'));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith({ accountId: 'a9', password: 'nouveau-mot-de-passe' })
    );
  });

  it('mot de passe changé par updateStationAccount', async () => {
    renderPanel();
    await screen.findByText('Aucun compte : poste seul');
    fill('assistant-1', 'mot-de-passe-1');
    fireEvent.click(screen.getByText('Créer le compte'));
    await screen.findByText('assistant-1');
    fireEvent.click(screen.getByLabelText('Changer le mot de passe'));
    fireEvent.change(screen.getByLabelText('Nouveau mot de passe · 8 car. min.'), {
      target: { value: 'nouveau-mot-de-passe' },
    });
    fireEvent.click(screen.getByText('Définir le mot de passe'));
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
