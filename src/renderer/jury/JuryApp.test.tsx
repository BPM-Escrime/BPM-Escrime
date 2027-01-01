// @vitest-environment jsdom
/**
 * Page du juré (docs/adr/0098 § 6) : espace fermé, saisie du code, puis feuille du juge.
 * Aucun appel à window.electronAPI : le contrat passe par WsClient.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { JuryApp } from './JuryApp';

vi.mock('../contexts/TranslationContext', async () => ({
  ...(await import('../testUtils/i18nMock')),
  translateStatic: (k: string) => k,
}));
vi.mock('../components/artistic/ArtisticJudgeView', async () => {
  const { useToast } = await import('../components/Toast');
  return {
    default: function Sheet(p: { judgeId: string; president: boolean; deliberation?: boolean }) {
      const { showToast } = useToast();
      return (
        <p>
          feuille {p.judgeId} {p.president ? 'président' : 'juge'}
          {p.deliberation ? ' délibération' : ''}
          <button onClick={() => showToast('Serveur injoignable', 'error')}>couper</button>
        </p>
      );
    },
  };
});
let seat: unknown;
vi.mock('../hooks/useArtisticState', () => ({ useArtisticSeat: () => seat }));
vi.mock('../api/WsClient', () => ({
  createWsClient: () => ({ query: vi.fn(), call: vi.fn(), subscribe: vi.fn(), close: vi.fn() }),
}));

const json = (body: unknown, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: async () => body } as Response);

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  seat = { kind: 'judge', judgeId: 'j2', president: false };
});
afterEach(() => vi.unstubAllGlobals());

describe('JuryApp', () => {
  it('perte du réseau : le refus s’affiche (fournisseur de toasts présent)', async () => {
    fetchMock.mockReturnValue(
      json({ enabled: true, authenticated: true, competitionId: 'c1', judgeId: 'j2' })
    );
    render(<JuryApp />);
    fireEvent.click(await screen.findByRole('button', { name: 'couper' }));
    expect(await screen.findByText('Serveur injoignable')).toBeInTheDocument();
  });

  it('espace fermé : message', async () => {
    fetchMock.mockReturnValue(json({ enabled: false, authenticated: false }));
    render(<JuryApp />);
    expect(await screen.findByText(/L’accès des juges est fermé/)).toBeInTheDocument();
  });

  it('code faux puis juste : cookie, puis feuille du juge du code', async () => {
    let logged = false;
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/jury/login') {
        const ok = JSON.parse(String(init?.body)).code === 'ABCDE23456';
        logged = ok;
        return json(ok ? { success: true } : { error: 'wrong_code' }, ok ? 200 : 401);
      }
      return json(
        logged
          ? { enabled: true, authenticated: true, competitionId: 'c1', judgeId: 'j2' }
          : { enabled: true, authenticated: false }
      );
    });
    render(<JuryApp />);
    const input = await screen.findByLabelText('Code du juge');
    fireEvent.change(input, { target: { value: 'AAAAAAAAAA' } });
    fireEvent.click(screen.getByText('Se connecter'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Code inconnu ou périmé');
    fireEvent.change(input, { target: { value: 'ABCDE23456' } });
    fireEvent.click(screen.getByText('Se connecter'));
    // La page du jury (code) passe `deliberation` ; la vue ne l'ouvre qu'au président (ArtisticJudgeView.test)
    expect(await screen.findByText('feuille j2 juge délibération')).toBeInTheDocument();
  });

  it('président par code : la page passe `deliberation` à la vue (ADR-0098 § 4)', async () => {
    seat = { kind: 'judge', judgeId: 'j1', president: true };
    fetchMock.mockImplementation(() =>
      json({ enabled: true, authenticated: true, competitionId: 'c1', judgeId: 'j1' })
    );
    render(<JuryApp />);
    expect(await screen.findByText(/feuille j1 président délibération/)).toBeInTheDocument();
  });

  it('trop de tentatives : message dédié', async () => {
    fetchMock.mockImplementation((url: string) =>
      url === '/api/jury/login' ? json({}, 429) : json({ enabled: true, authenticated: false })
    );
    render(<JuryApp />);
    fireEvent.change(await screen.findByLabelText('Code du juge'), { target: { value: 'X' } });
    fireEvent.click(screen.getByText('Se connecter'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Trop de tentatives'));
  });

  it('code d’un juge sorti du jury : la feuille ne s’ouvre pas', async () => {
    seat = { kind: 'none', judgeId: null, president: false };
    fetchMock.mockReturnValue(
      json({ enabled: true, authenticated: true, competitionId: 'c1', judgeId: 'j2' })
    );
    render(<JuryApp />);
    expect(await screen.findByText(/ne correspond plus à un juge/)).toBeInTheDocument();
  });
});
