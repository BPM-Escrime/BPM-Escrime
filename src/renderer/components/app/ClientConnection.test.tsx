// @vitest-environment jsdom
/**
 * Poste client (docs/adr/0029, lot 4) : fenêtre de connexion (empreinte à confirmer,
 * avertissement HTTP, refus traduits) et bandeau de l'en-tête (compte, serveur, HTTP, coupure).
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ConnectServerModal } from './ConnectServerModal';
import {
  ClientConnectionControl,
  useClientConnection,
  useIsClientStation,
  isClientStation,
} from './ClientConnectionControl';
import { BpmClientProvider } from '../../api/BpmClientContext';
import type { BpmClient } from '../../../shared/api/client';
import { fakeApiBridge } from '../../testUtils/apiBridge';
import { ApiError } from '../../../shared/api/client';
import fr from '../../locales/fr.json';

let scanned = '';
vi.mock('../club/QrScanner', () => ({
  QrScanner: ({ onDecode }: { onDecode: (t: string) => void }) => (
    <button onClick={() => onDecode(scanned)}>lecture caméra</button>
  ),
}));
vi.mock('../club/qrImage', () => ({ decodeQrImage: async () => scanned }));
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
const showToast = vi.fn();
vi.mock('../Toast', () => ({ useToast: () => ({ showToast }) }));

const FP = 'AB:CD:EF';
let cert: Record<string, unknown>;
let connect: Mock<(input: any) => Promise<unknown>>;

beforeEach(() => {
  cert = {
    url: 'https://192.168.1.10:8066',
    secure: true,
    loopback: false,
    fingerprint: FP,
    pinned: 'none',
  };
  connect = vi.fn(async (input: any) => {
    if (input.password !== 'mot-de-passe-1') {
      throw new ApiError('invalid_credentials', 'Identifiant ou mot de passe incorrect');
    }
    return { status: 'connected', url: cert.url, login: input.login };
  });
  (window as any).electronAPI = {
    api: fakeApiBridge({
      getServerCertificate: async () => ({ ...cert }),
      listLanServers: async () => [
        { name: 'BPM - Escrime · pc-dt · 8066', url: 'https://192.168.1.10:8066', secure: true },
      ],
      connectServer: connect,
      disconnectServer: async () => ({ status: 'disconnected' }),
    }),
  };
});

afterEach(() => {
  delete (window as any).electronAPI;
});

const fillAccount = (password = 'mot-de-passe-1') => {
  fireEvent.change(screen.getByLabelText('Identifiant'), { target: { value: 'assistant-1' } });
  fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: password } });
};

const checkServer = async (url = '192.168.1.10:8066') => {
  fireEvent.change(screen.getByLabelText('Adresse du poste serveur'), { target: { value: url } });
  fireEvent.click(screen.getByText('Vérifier le serveur'));
};

describe('ConnectServerModal (docs/adr/0029)', () => {
  it('HTTPS, première fois : empreinte affichée, connexion après confirmation', async () => {
    const onConnected = vi.fn();
    render(<ConnectServerModal onClose={vi.fn()} onConnected={onConnected} />);
    await checkServer();
    await screen.findByText(FP);
    // Empreinte à comparer avec celle du poste serveur : Paramètres → Mode Client-Serveur
    expect(screen.getByText(/\(Paramètres → Mode Client-Serveur\)/)).toBeInTheDocument();
    fillAccount();
    const button = screen.getByText('Se connecter');
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByLabelText('L’empreinte est identique à celle du poste serveur'));
    expect(button).not.toBeDisabled();
    fireEvent.click(button);
    await waitFor(() => expect(onConnected).toHaveBeenCalled());
    expect(connect).toHaveBeenCalledWith(
      expect.objectContaining({ url: cert.url, login: 'assistant-1', confirmFingerprint: FP })
    );
  });

  it('recherche sur le réseau (mDNS) : un poste trouvé remplit l’adresse et vérifie', async () => {
    render(<ConnectServerModal onClose={vi.fn()} onConnected={vi.fn()} />);
    fireEvent.click(screen.getByText('Rechercher sur le réseau'));
    fireEvent.click(
      await screen.findByText('BPM - Escrime · pc-dt · 8066 — https://192.168.1.10:8066')
    );
    await screen.findByText(FP);
    expect(screen.getByLabelText('Adresse du poste serveur')).toHaveValue(
      'https://192.168.1.10:8066'
    );
  });

  const openQr = (text: string) => {
    scanned = text;
    fireEvent.change(screen.getByLabelText('Ou ouvrir une image du QR'), {
      target: { files: [new File(['x'], 'qr.png', { type: 'image/png' })] },
    });
  };
  const HEX = 'AB'.repeat(32);
  const LONG_FP = HEX.match(/../g)!.join(':');

  it('QR « Rejoindre la salle » : adresse remplie, empreinte confirmée (#2460)', async () => {
    cert.fingerprint = LONG_FP;
    const onConnected = vi.fn();
    render(<ConnectServerModal onClose={vi.fn()} onConnected={onConnected} />);
    openQr(`https://192.168.1.10:8066/#bpm-join=${HEX}`);
    await screen.findByText(LONG_FP);
    expect(screen.getByLabelText('Adresse du poste serveur')).toHaveValue(
      'https://192.168.1.10:8066'
    );
    fillAccount();
    fireEvent.click(screen.getByText('Se connecter'));
    await waitFor(() => expect(onConnected).toHaveBeenCalled());
    expect(connect).toHaveBeenCalledWith(expect.objectContaining({ confirmFingerprint: LONG_FP }));
  });

  it('QR dont l’empreinte diffère du certificat servi : refus (#2460)', async () => {
    cert.fingerprint = 'CD:'.repeat(31) + 'CD';
    render(<ConnectServerModal onClose={vi.fn()} onConnected={vi.fn()} />);
    openQr(`https://192.168.1.10:8066/#bpm-join=${HEX}`);
    expect(await screen.findByRole('alert')).toHaveTextContent(fr.apiError.certificate_mismatch);
    expect(screen.queryByLabelText('Mot de passe')).not.toBeInTheDocument();
    expect(connect).not.toHaveBeenCalled();
  });

  it('QR lu par la caméra : un autre QR est ignoré, puis adresse remplie (#2460)', async () => {
    cert.fingerprint = LONG_FP;
    render(<ConnectServerModal onClose={vi.fn()} onConnected={vi.fn()} />);
    fireEvent.click(screen.getByText('Scanner le QR'));
    scanned = 'https://exemple.test/';
    fireEvent.click(screen.getByText('lecture caméra'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    scanned = `https://192.168.1.10:8066/#bpm-join=${HEX}`;
    fireEvent.click(screen.getByText('lecture caméra'));
    await screen.findByText(LONG_FP);
    expect(screen.getByLabelText('Adresse du poste serveur')).toHaveValue(
      'https://192.168.1.10:8066'
    );
    expect(screen.queryByText('lecture caméra')).not.toBeInTheDocument();
  });

  it('autre QR : message, aucune vérification (#2460)', async () => {
    render(<ConnectServerModal onClose={vi.fn()} onConnected={vi.fn()} />);
    openQr('https://exemple.test/');
    expect(await screen.findByRole('alert')).toHaveTextContent('QR non reconnu');
  });

  it('empreinte différente de celle retenue : connexion impossible', async () => {
    cert.pinned = 'mismatch';
    render(<ConnectServerModal onClose={vi.fn()} onConnected={vi.fn()} />);
    await checkServer();
    await screen.findByRole('alert');
    expect(screen.queryByLabelText('Mot de passe')).not.toBeInTheDocument();
    expect(screen.getByText('Se connecter')).toBeDisabled();
  });

  it('HTTP hors boucle locale : avertissement à accepter, puis refus traduit', async () => {
    cert = { ...cert, url: 'http://192.168.1.10:8066', secure: false, fingerprint: null };
    render(<ConnectServerModal onClose={vi.fn()} onConnected={vi.fn()} />);
    await checkServer('http://192.168.1.10:8066');
    await screen.findByText(/Connexion HTTP non chiffrée/);
    fillAccount('mauvais');
    expect(screen.getByText('Se connecter')).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/J’accepte une connexion non chiffrée/));
    fireEvent.click(screen.getByText('Se connecter'));
    await screen.findByText(/Identifiant ou mot de passe incorrect/);
    expect(connect).toHaveBeenCalledWith(expect.objectContaining({ acceptInsecure: true }));
    expect(connect.mock.calls[0][0]).not.toHaveProperty('confirmFingerprint');
  });
});

describe('bandeau du mode client (docs/adr/0029)', () => {
  it('hors Electron (navigateur) : poste seul, sans erreur', async () => {
    delete (window as any).electronAPI;
    const Probe = () => <span>{useClientConnection().status}</span>;
    render(<Probe />);
    expect(await screen.findByText('disconnected')).toBeInTheDocument();
  });

  it('session fermée par le serveur : retour au poste seul annoncé après rechargement', () => {
    sessionStorage.setItem('bpm_client_closed_by_server', '1');
    render(<ClientConnectionControl state={{ status: 'disconnected' }} />);
    expect(showToast).toHaveBeenCalledWith(
      'Session fermée par le poste serveur : retour au poste seul',
      'warning'
    );
    expect(sessionStorage.getItem('bpm_client_closed_by_server')).toBeNull();
  });

  it('poste seul : bouton de connexion', () => {
    render(<ClientConnectionControl state={{ status: 'disconnected' }} />);
    expect(screen.getByTitle('Se connecter à un poste serveur')).toBeInTheDocument();
  });

  it('connecté : compte, serveur, HTTP et coupure signalés', () => {
    render(
      <ClientConnectionControl
        state={{
          status: 'reconnecting',
          url: 'http://192.168.1.10:8066',
          login: 'assistant-1',
          insecure: true,
        }}
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Client · assistant-1 @ 192.168.1.10:8066'
    );
    expect(screen.getByText('HTTP non chiffré')).toBeInTheDocument();
    expect(screen.getByText('Connexion coupée, reconnexion…')).toBeInTheDocument();
    expect(screen.getByLabelText('Se déconnecter du serveur')).toBeInTheDocument();
  });
});

describe('état de connexion suivi (#2721)', () => {
  /** Client d'API simulé : réponse de getClientConnection, avis onClientConnection à la main */
  const fakeClient = (answer: Promise<unknown>) => {
    let push: (s: unknown) => void = () => undefined;
    const client = {
      query: vi.fn(() => answer),
      subscribe: vi.fn((_n: string, _i: unknown, cb: (s: unknown) => void) => {
        push = cb;
        return () => undefined;
      }),
    } as unknown as BpmClient;
    return { client, push: (s: unknown) => push(s) };
  };

  it('session fermée par le serveur : indicateur posé, écran rechargé', async () => {
    const reload = vi.fn();
    const location = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...location, reload },
    });
    try {
      sessionStorage.clear();
      const { client, push } = fakeClient(Promise.resolve({ status: 'connected' }));
      const Probe = () => <span>{useClientConnection().status}</span>;
      render(
        <BpmClientProvider client={client}>
          <Probe />
        </BpmClientProvider>
      );
      await screen.findByText('connected');
      push({ status: 'disconnected', closedByServer: true });
      await screen.findByText('disconnected');
      expect(sessionStorage.getItem('bpm_client_closed_by_server')).toBe('1');
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: location });
    }
  });

  it('useIsClientStation : inconnu (null) avant la réponse, puis suivi des avis', async () => {
    let answer: (s: unknown) => void = () => undefined;
    const { client, push } = fakeClient(new Promise(r => (answer = r)));
    const Probe = () => <span>{String(useIsClientStation())}</span>;
    render(
      <BpmClientProvider client={client}>
        <Probe />
      </BpmClientProvider>
    );
    expect(screen.getByText('null')).toBeInTheDocument();
    answer({ status: 'disconnected' });
    await screen.findByText('false');
    push({ status: 'connected', url: 'https://srv', login: 'a' });
    await screen.findByText('true');
  });

  it('useIsClientStation : poste injoignable (requête refusée) → poste seul', async () => {
    const { client } = fakeClient(Promise.reject(new Error('indisponible')));
    const Probe = () => <span>{String(useIsClientStation())}</span>;
    render(
      <BpmClientProvider client={client}>
        <Probe />
      </BpmClientProvider>
    );
    await screen.findByText('false');
  });
});

describe('isClientStation : action ponctuelle (#2725)', () => {
  const clientOf = (query: () => Promise<unknown>) => ({ query }) as unknown as BpmClient;

  it('connecté ou en reconnexion : poste client', async () => {
    expect(await isClientStation(clientOf(async () => ({ status: 'connected' })))).toBe(true);
    expect(await isClientStation(clientOf(async () => ({ status: 'reconnecting' })))).toBe(true);
  });

  it('déconnecté, réponse vide ou requête refusée : poste seul', async () => {
    expect(await isClientStation(clientOf(async () => ({ status: 'disconnected' })))).toBe(false);
    expect(await isClientStation(clientOf(async () => null))).toBe(false);
    expect(
      await isClientStation(
        clientOf(async () => {
          throw new ApiError('unavailable', 'hors Electron');
        })
      )
    ).toBe(false);
  });
});
