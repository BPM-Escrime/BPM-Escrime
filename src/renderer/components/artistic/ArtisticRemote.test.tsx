/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ArtisticRemote from './ArtisticRemote';
import type { Competition } from '../../../shared/types';

const remote = vi.hoisted(() => ({ getServerInfo: vi.fn() }));
vi.mock('../../api/remoteApi', () => ({ useRemoteApi: () => remote }));
vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('../RemoteScoreManager', () => ({
  default: (p: { isVisible?: boolean; isRemoteActive?: boolean }) =>
    p.isVisible ? <div>manager {p.isRemoteActive ? 'actif' : 'inactif'}</div> : null,
}));

const competition = { id: 'c1' } as Competition;

afterEach(cleanup);

describe('ArtisticRemote (#2315)', () => {
  it('ouvre la saisie distante par le bouton', async () => {
    remote.getServerInfo.mockResolvedValue({ success: false });
    render(<ArtisticRemote competition={competition} />);
    expect(screen.queryByText(/manager/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'competitionHeader.remote_button' }));
    expect(await screen.findByText('manager inactif')).toBeTruthy();
  });

  it('rétablit un serveur déjà démarré', async () => {
    remote.getServerInfo.mockResolvedValue({ success: true, serverInfo: { url: 'http://x' } });
    render(<ArtisticRemote competition={competition} />);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText('manager actif')).toBeTruthy();
  });
});
