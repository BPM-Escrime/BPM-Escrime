// @vitest-environment jsdom
/**
 * Volet « Jury artistique » de la saisie distante (docs/adr/0098) : état lu par
 * getArtisticJuryAccessStatus, codes rendus une seule fois par configureArtisticJuryAccess.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach, type Mock } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { JuryAccessPanel } from './JuryAccessPanel';
import { fakeApiBridge } from '../../testUtils/apiBridge';

vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
const showToast = vi.fn();
vi.mock('../Toast', () => ({ useToast: () => ({ showToast }) }));

let status: { running: boolean; enabled: boolean; judgeIds: string[] };
let configure: Mock<(input: any) => Promise<unknown>>;

beforeEach(() => {
  showToast.mockReset();
  onQr.mockReset();
  status = { running: true, enabled: false, judgeIds: [] };
  configure = vi.fn(async (input: any) => {
    if (input.enabled === false) {
      status = { running: true, enabled: false, judgeIds: [] };
      return { dryRun: false, enabled: false, codes: [] };
    }
    status = { running: true, enabled: true, judgeIds: ['j1', 'j2'] };
    return {
      dryRun: false,
      enabled: true,
      codes: [
        { judgeId: 'j1', code: 'ABCDE23456' },
        { judgeId: 'j2', code: 'FGHJK78923' },
      ],
    };
  });
  (window as any).electronAPI = {
    api: fakeApiBridge({
      getArtisticJuryAccessStatus: async () => ({ ...status }),
      configureArtisticJuryAccess: configure,
    }),
  };
});

afterEach(() => {
  delete (window as any).electronAPI;
});

const onQr = vi.fn();
const renderPanel = () =>
  render(
    <JuryAccessPanel
      competitionId="c1"
      serverUrl="https://192.168.1.10:8066"
      isRemoteActive
      copiedIndex={null}
      onCopy={vi.fn()}
      onQr={onQr}
    />
  );

describe('JuryAccessPanel (docs/adr/0098)', () => {
  it('affiche l’URL /jury/ ; fermé par défaut', async () => {
    renderPanel();
    expect(screen.getByTitle('https://192.168.1.10:8066/jury/')).toBeInTheDocument();
    expect(await screen.findByText('Fermé')).toBeInTheDocument();
  });

  it('QR : l’adresse /jury/ seule, sans code', async () => {
    renderPanel();
    await screen.findByText('Fermé');
    const qr = document.querySelector('.btn-qr') as HTMLElement;
    fireEvent.click(qr);
    expect(onQr).toHaveBeenCalledWith('https://192.168.1.10:8066/jury/', 'Jury');
    expect(onQr.mock.calls[0][0]).not.toMatch(/\?|#|[A-Z2-9]{10}/);
  });

  it('ouvrir : un code par juge, en deux groupes de cinq, fermer les efface de l’écran', async () => {
    renderPanel();
    const open = await screen.findByText('Ouvrir l’accès par code');
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    expect(await screen.findByText('ABCDE 23456')).toBeInTheDocument();
    expect(screen.getByText('FGHJK 78923')).toBeInTheDocument();
    expect(configure).toHaveBeenCalledWith({ competitionId: 'c1', enabled: true });
    expect(await screen.findByText('Codes actifs : 2')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Fermer l’accès'));
    await waitFor(() => expect(screen.queryByText('ABCDE 23456')).not.toBeInTheDocument());
    expect(configure).toHaveBeenLastCalledWith({ competitionId: 'c1', enabled: false });
  });

  it('régénérer : nouvelle demande de codes', async () => {
    status = { running: true, enabled: true, judgeIds: ['j1', 'j2'] };
    renderPanel();
    fireEvent.click(await screen.findByText('Régénérer les codes'));
    await waitFor(() =>
      expect(configure).toHaveBeenCalledWith({ competitionId: 'c1', regenerate: true })
    );
  });

  it('refus du moteur : message affiché', async () => {
    configure.mockRejectedValueOnce(new Error('Jury non composé'));
    renderPanel();
    const open = await screen.findByText('Ouvrir l’accès par code');
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        'Accès des juges impossible : Jury non composé',
        'error'
      )
    );
  });

  it('saisie distante arrêtée : ouverture désactivée', async () => {
    status = { running: false, enabled: false, judgeIds: [] };
    renderPanel();
    expect(await screen.findByText('Ouvrir l’accès par code')).toBeDisabled();
  });
});
