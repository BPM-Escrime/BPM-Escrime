// @vitest-environment jsdom
/**
 * Tests de composant - panneaux extraits de RemoteScoreManager (#1241)
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
  }),
}));
vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
import { OrgNotePanel } from './OrgNotePanel';
import { ConnectedScreensPanel } from './ConnectedScreensPanel';
import { RemoteArenaGrid } from './RemoteArenaGrid';
import type { RemoteScoreManagerCtx } from './remoteScoreManagerCtx';
import { remoteElectron } from '../../testUtils/remoteBridge';

let remote: Record<string, ReturnType<typeof vi.fn>>;
let emit: (name: string, event: unknown) => void;

beforeEach(() => {
  remote = {
    setOrgNote: vi.fn().mockResolvedValue({ success: true }),
    clearOrgNote: vi.fn().mockResolvedValue({ success: true }),
    getConnectedClients: vi.fn().mockResolvedValue({
      success: true,
      clients: [{ socketId: 'abcdefgh123', clientType: 'kiosk', label: 'Hall', ip: '10.0.0.2' }],
    }),
    renameClient: vi.fn().mockResolvedValue({ success: true }),
    identifyClient: vi.fn(),
    setClientKioskMode: vi.fn().mockResolvedValue({ success: true }),
    sendClientCommand: vi.fn().mockResolvedValue({ success: true }),
  };
  const electron = remoteElectron(remote);
  emit = electron.emit;
  (window as any).electronAPI = electron;
});

afterEach(() => {
  delete (window as any).electronAPI;
});

describe('OrgNotePanel', () => {
  it('publie puis masque la note', async () => {
    render(<OrgNotePanel competitionId="c1" />);
    const show = screen.getByText('rsm.org_note_show');
    expect(show).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('rsm.org_note_placeholder'), {
      target: { value: '  Pause  ' },
    });
    fireEvent.click(show);
    await waitFor(() => expect(screen.getByText('rsm.org_note_visible')).toBeInTheDocument());
    expect(remote.setOrgNote).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ type: 'free', message: 'Pause' })
    );
    fireEvent.click(screen.getByText('rsm.hide'));
    await waitFor(() => expect(remote.clearOrgNote).toHaveBeenCalledWith('c1'));
  });
});

describe('ConnectedScreensPanel', () => {
  it('ne requête rien hors session distante', () => {
    render(<ConnectedScreensPanel competitionId="c1" isRemoteActive={false} arenaCount={3} />);
    expect(remote.getConnectedClients).not.toHaveBeenCalled();
  });

  it("ignore la liste poussée par le serveur d'une autre compétition (#1292)", async () => {
    const push = (clients: any[], competitionId: string | null) =>
      emit('onRemoteClients', { competitionId, clients });
    render(<ConnectedScreensPanel competitionId="c1" isRemoteActive arenaCount={3} />);
    expect(await screen.findByText('Hall')).toBeInTheDocument();
    act(() => push([{ socketId: 'zzzzzzzz1', clientType: 'kiosk', label: 'Autre' }], 'c2'));
    expect(screen.queryByText('Autre')).not.toBeInTheDocument();
    act(() => push([{ socketId: 'zzzzzzzz1', clientType: 'kiosk', label: 'Propre' }], 'c1'));
    expect(screen.getByText('Propre')).toBeInTheDocument();
  });

  it('liste les écrans, renomme et envoie le mode kiosk', async () => {
    render(<ConnectedScreensPanel competitionId="c1" isRemoteActive arenaCount={3} />);
    expect(await screen.findByText('Hall')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('rsm.rename_placeholder'), {
      target: { value: 'Entrée' },
    });
    fireEvent.click(screen.getByTitle('rsm.rename'));
    await waitFor(() =>
      expect(remote.renameClient).toHaveBeenCalledWith('c1', 'abcdefgh123', 'Entrée')
    );
    fireEvent.click(screen.getByText('rsm.kiosk_mode'));
    fireEvent.click(screen.getByText('rsm.send_kiosk'));
    await waitFor(() =>
      expect(remote.setClientKioskMode).toHaveBeenCalledWith(
        'c1',
        'abcdefgh123',
        expect.objectContaining({ rotationSec: 15 })
      )
    );
  });

  it("change le type de l'écran à distance (affichage / arbitre / arène choisie)", async () => {
    render(<ConnectedScreensPanel competitionId="c1" isRemoteActive arenaCount={3} />);
    expect(await screen.findByText('Hall')).toBeInTheDocument();
    const role = screen.getByTitle('xiaomi.tablet_role') as HTMLSelectElement;
    expect(role.value).toBe('kiosk');
    fireEvent.change(role, { target: { value: 'affichage' } });
    await waitFor(() =>
      expect(remote.sendClientCommand).toHaveBeenLastCalledWith('c1', 'abcdefgh123', {
        type: 'navigate',
        url: '/arene1',
      })
    );
    expect((screen.getByTitle('xiaomi.tablet_role') as HTMLSelectElement).value).toBe('affichage');
    const arena = screen.getByTitle('xiaomi.arena') as HTMLSelectElement;
    fireEvent.change(arena, { target: { value: '3' } });
    await waitFor(() =>
      expect(remote.sendClientCommand).toHaveBeenLastCalledWith('c1', 'abcdefgh123', {
        type: 'navigate',
        url: '/arene3',
      })
    );
    fireEvent.change(screen.getByTitle('xiaomi.tablet_role'), { target: { value: 'arbitre' } });
    await waitFor(() =>
      expect(remote.sendClientCommand).toHaveBeenLastCalledWith('c1', 'abcdefgh123', {
        type: 'navigate',
        url: '/arene3/arbitre',
      })
    );
  });

  it("pas de sélecteur d'arène pour un kiosque", async () => {
    render(<ConnectedScreensPanel competitionId="c1" isRemoteActive arenaCount={3} />);
    expect(await screen.findByText('Hall')).toBeInTheDocument();
    expect(screen.queryByTitle('xiaomi.arena')).not.toBeInTheDocument();
  });

  it('annule le changement local si la commande échoue', async () => {
    remote.sendClientCommand.mockResolvedValueOnce({ success: false, error: 'server_not_started' });
    render(<ConnectedScreensPanel competitionId="c1" isRemoteActive arenaCount={3} />);
    expect(await screen.findByText('Hall')).toBeInTheDocument();
    fireEvent.change(screen.getByTitle('xiaomi.tablet_role'), { target: { value: 'affichage' } });
    await waitFor(() =>
      expect((screen.getByTitle('xiaomi.tablet_role') as HTMLSelectElement).value).toBe('kiosk')
    );
  });
});

describe('RemoteArenaGrid', () => {
  it('affiche le bouton d’inversion rouge/vert par piste et déclenche toggleArenaSwap (#2908)', () => {
    const toggleArenaSwap = vi.fn().mockResolvedValue(undefined);
    const ctx = {
      arenaUrls: [
        {
          number: 1,
          refereeUrl: 'http://x/arene1/arbitre',
          displayUrl: 'http://x/arene1',
          poolUrl: 'http://x/poule1',
          matchOrderUrl: 'http://x/matchs1',
          publicUrl: 'http://x/public1',
          overlayUrl: 'http://x/overlay1',
        },
        {
          number: 2,
          refereeUrl: 'http://x/arene2/arbitre',
          displayUrl: 'http://x/arene2',
          poolUrl: 'http://x/poule2',
          matchOrderUrl: 'http://x/matchs2',
          publicUrl: 'http://x/public2',
          overlayUrl: 'http://x/overlay2',
        },
      ],
      arenaThemes: {},
      arenaScreenTab: {},
      t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
      savedThemes: [],
      setArenaScreenTab: vi.fn(),
      handleArenaThemeChange: vi.fn(),
      setThemeEditorScreenType: vi.fn(),
      setThemeEditorTarget: vi.fn(),
      handleClearArenaThemeOverride: vi.fn(),
      handleClearArenaScreenTheme: vi.fn(),
      handleArenaScreenThemeChange: vi.fn(),
      copyToClipboard: vi.fn(),
      copiedIndex: null,
      setActiveQR: vi.fn(),
      arenaPasswords: {},
      setArenaPasswords: vi.fn(),
      applyArenaPassword: vi.fn(),
      arenaSwapped: { arena1: false, arena2: true },
      toggleArenaSwap,
    } as unknown as RemoteScoreManagerCtx;

    render(<RemoteArenaGrid ctx={ctx} />);
    const btn1 = screen.getByLabelText('rsm.swap_colors_strip {"number":1}');
    const btn2 = screen.getByLabelText('rsm.swap_colors_strip {"number":2}');
    expect(btn1).toHaveAttribute('aria-pressed', 'false');
    expect(btn1.className).not.toContain('active');
    expect(btn2).toHaveAttribute('aria-pressed', 'true');
    expect(btn2.className).toContain('active');

    fireEvent.click(btn1);
    expect(toggleArenaSwap).toHaveBeenCalledWith(1);
    fireEvent.click(btn2);
    expect(toggleArenaSwap).toHaveBeenCalledWith(2);
  });
});
