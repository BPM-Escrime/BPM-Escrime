// @vitest-environment jsdom
/**
 * Chemin complet de #2315 (docs/adr/0098) : bouton de l'écran artistique → vrai gestionnaire de
 * la saisie distante → volet « Jury artistique » → `configureArtisticJuryAccess`.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BpmClientProvider } from '../../api/BpmClientContext';
import ArtisticRemote from './ArtisticRemote';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'fr' }),
}));
vi.mock('../../hooks/useArtisticState', () => ({ useIsArtistic: () => true }));

const competition = { id: 'c1', title: 'Chorégraphies', weapon: 'L' } as never;
const session = { competitionId: 'c1', strips: [], isRunning: true };
const reply = async (name: string): Promise<unknown> => {
  if (name === 'configureArtisticJuryAccess') return { enabled: true, codes: [] };
  if (name === 'getRemoteServerInfo') return { url: 'http://10.0.0.1:8066' };
  if (name === 'getRemoteSession' || name === 'startRemoteSession') return session;
  if (name === 'getArtisticJuryAccessStatus')
    return { running: true, enabled: false, judgeIds: [] };
  return name.startsWith('list') || name.includes('Themes') ? [] : null;
};
const call = vi.fn(reply);
const query = vi.fn(reply);
const client = { call, query, subscribe: () => () => {} } as never;

// L'état du serveur se lit en chaîne : on la laisse finir avant la fermeture de jsdom, sinon une
// mise à jour tardive lève « window is not defined »
afterEach(async () => {
  cleanup();
  await act(() => new Promise(resolve => setTimeout(resolve, 50)));
});

describe('saisie distante artistique (#2315)', () => {
  it('ouvre l’accès du jury depuis l’écran artistique', async () => {
    render(
      <BpmClientProvider client={client}>
        <ArtisticRemote competition={competition} />
      </BpmClientProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'competitionHeader.remote_button' }));
    const open = await screen.findByRole('button', { name: 'rsm.jury_open' });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('configureArtisticJuryAccess', {
        competitionId: 'c1',
        enabled: true,
      })
    );
  });

  it('l’adresse de l’écran de projecteur se copie depuis le volet (docs/adr/0128 § 9)', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    render(
      <BpmClientProvider client={client}>
        <ArtisticRemote competition={competition} />
      </BpmClientProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'competitionHeader.remote_button' }));
    // Adresse du serveur lue de façon asynchrone : le QR code la porte en titre
    const url = 'http://10.0.0.1:8066/competition/c1/ecran';
    const card = (await screen.findByTitle(url)).closest<HTMLElement>('.arena-url-card')!;
    fireEvent.click(within(card).getByText('rsm.copy_url_short'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(url));
    // QR code de la même carte : il ouvre la fenêtre du QR avec cette adresse
    expect(within(card).getByText('themeEditor.l_public')).toBeTruthy();
    expect(screen.queryByText(url)).toBeNull();
    fireEvent.click(within(card).getByRole('button', { name: /rsm\.qr_code/ }));
    expect(await screen.findByText(url)).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
