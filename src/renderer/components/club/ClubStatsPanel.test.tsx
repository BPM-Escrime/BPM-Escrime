// @vitest-environment jsdom
/**
 * Tests de composant - Mode Club (#1872) : statistiques par période
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
const saveTextFile = vi.fn().mockResolvedValue(true);
vi.mock('./clubFiles', async importOriginal => ({
  ...(await importOriginal<typeof import('./clubFiles')>()),
  saveTextFile: (...args: unknown[]) => saveTextFile(...args),
}));
import { ClubStatsPanel, scopeFilter } from './ClubStatsPanel';
import { clubElectron } from '../../testUtils/clubBridge';

const stats = (memberId: string, v: number, d: number) => ({
  memberId,
  bouts: v + d,
  victories: v,
  defeats: d,
  draws: 0,
  winRate: v / (v + d),
  touchesScored: 10,
  touchesReceived: 7,
  indice: 3,
  sessions: 2,
});
const member = (id: string, lastName: string) => ({
  id,
  firstName: 'X',
  lastName,
  weapons: [],
  active: true,
  cardCode: 'A1B2C3D4E5',
  createdAt: '',
  updatedAt: '',
});

let api: Record<string, ReturnType<typeof vi.fn>>;

beforeEach(() => {
  api = {
    listSessions: vi
      .fn()
      .mockResolvedValue([{ id: 's1', date: '2026-11-16', label: 'Soir', attendeeIds: [] }]),
    listMembers: vi.fn().mockResolvedValue([member('a', 'ALPHA'), member('b', 'BRAVO')]),
    getLeaderboard: vi.fn().mockResolvedValue([stats('a', 3, 1), stats('b', 1, 3)]),
    getMemberFeedback: vi
      .fn()
      .mockResolvedValue([
        { sessionId: 's1', date: '2026-11-16', label: 'Soir', text: 'Bonne parade' },
      ]),
    getMemberReport: vi.fn().mockResolvedValue({
      stats: stats('a', 3, 1),
      headToHead: [
        {
          opponentId: 'b',
          bouts: 4,
          victories: 3,
          defeats: 1,
          draws: 0,
          touchesScored: 18,
          touchesReceived: 12,
        },
      ],
      progression: [
        { period: { kind: 'month', key: '2026-10', from: '', to: '' }, stats: stats('a', 1, 1) },
        { period: { kind: 'month', key: '2026-11', from: '', to: '' }, stats: stats('a', 2, 0) },
      ],
    }),
  };
  (window as unknown as { electronAPI: unknown }).electronAPI = clubElectron(api);
});

describe('scopeFilter', () => {
  it('saison, trimestre, mois, séance, tout', () => {
    expect(scopeFilter('season', '', '2026-11-16')).toEqual({
      from: '2026-09-01',
      to: '2027-08-31',
    });
    expect(scopeFilter('quarter', '', '2026-11-16')).toEqual({
      from: '2026-10-01',
      to: '2026-12-31',
    });
    expect(scopeFilter('month', '', '2026-11-16')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(scopeFilter('session', 's1')).toEqual({ sessionId: 's1' });
    expect(scopeFilter('all', 's1')).toEqual({});
  });
});

describe('ClubStatsPanel', () => {
  it('classement de la saison, changement de période', async () => {
    render(<ClubStatsPanel clubId="c1" />);
    expect(await screen.findByText('ALPHA')).toBeInTheDocument();
    expect(screen.getByText('75 %')).toBeInTheDocument();
    expect(api.getLeaderboard).toHaveBeenCalledWith(
      expect.objectContaining({ from: expect.stringMatching(/-09-01$/) })
    );
    fireEvent.change(screen.getByLabelText('Période'), { target: { value: 'session' } });
    await waitFor(() =>
      expect(api.getLeaderboard).toHaveBeenLastCalledWith({ sessionId: 's1', clubId: 'c1' })
    );
  });

  it('fiche membre : progression par trimestre et face-à-face', async () => {
    render(<ClubStatsPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('ALPHA'));
    expect(await screen.findByText('2026-11')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Face-à-face' })).toBeInTheDocument();
    expect(await screen.findByText('Bonne parade')).toBeInTheDocument();
    expect(screen.getByText('BRAVO X')).toBeInTheDocument();
    // Quatre mannequins toujours montrés dès qu'il y a des combats (zones connues ou non)
    expect(screen.getByRole('heading', { name: 'Répartition des touches' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Regrouper par'), { target: { value: 'quarter' } });
    await waitFor(() =>
      expect(api.getMemberReport).toHaveBeenLastCalledWith('a', expect.any(Object), 'quarter')
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retour au classement' }));
    expect(await screen.findByRole('heading', { name: 'Classement du club' })).toBeInTheDocument();
  });

  it('filtre par arme ; points des zones affichés au Sabre Laser seulement (#2522)', async () => {
    render(<ClubStatsPanel clubId="c1" />);
    await screen.findByText('ALPHA');
    fireEvent.change(screen.getByLabelText('Arme'), { target: { value: 'E' } });
    await waitFor(() =>
      expect(api.getLeaderboard).toHaveBeenLastCalledWith(expect.objectContaining({ weapon: 'E' }))
    );
    fireEvent.click(screen.getByText('ALPHA'));
    await screen.findByRole('heading', { name: 'Répartition des touches' });
    expect(screen.queryByText(/[ABC] · \d+pts?/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Arme'), { target: { value: 'L' } });
    expect((await screen.findAllByText('A · 1pt')).length).toBeGreaterThan(0);
  });

  it('fiche membre : touches portées et reçues par zone du corps, par période (docs/adr/0055)', async () => {
    const fetchReport = api.getMemberReport as unknown as () => Promise<{ stats: object }>;
    const report = await fetchReport();
    const zones = { B: 0, A: 0, M: 0, J: 0, C: 0, P: 0, T: 0, R: 0, H: 0 };
    api.getMemberReport.mockResolvedValue({
      ...report,
      stats: {
        ...report.stats,
        corpsScored: { ...zones, M: 3 },
        corpsReceived: { ...zones, T: 2 },
      },
    });
    render(<ClubStatsPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('ALPHA'));
    await screen.findByRole('heading', { name: 'Zones du corps touchées' });
    expect(screen.getByRole('img', { name: /Touches données — .*M=3/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Touches reçues — .*T=2/ })).toBeInTheDocument();
    // La période choisie borne le rapport de la fiche : ici la séance, à la place de la saison
    expect(api.getMemberReport).not.toHaveBeenCalledWith(
      'a',
      { sessionId: 's1', clubId: 'c1' },
      'month'
    );
    fireEvent.change(screen.getByLabelText('Période'), { target: { value: 'session' } });
    await waitFor(() =>
      expect(api.getMemberReport).toHaveBeenLastCalledWith(
        'a',
        { sessionId: 's1', clubId: 'c1' },
        'month'
      )
    );
  });

  it('fiche membre : export CSV des statistiques détaillées', async () => {
    render(<ClubStatsPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('ALPHA'));
    await screen.findByText('2026-11');
    fireEvent.click(screen.getByRole('button', { name: 'Exporter (CSV)' }));
    await waitFor(() => expect(saveTextFile).toHaveBeenCalledTimes(1));
    const [file, content, , ext] = saveTextFile.mock.calls[0] as [string, string, string, string];
    expect(file).toMatch(/^stats-club_ALPHA.*\.csv$/);
    expect(ext).toBe('csv');
    expect(content).toContain('ALPHA X');
    expect(content).toContain('BRAVO X;4;3;1;0;18;12');
  });

  it('fiche membre Sabre Laser : mannequins des touches portées et reçues (docs/adr/0031)', async () => {
    api.getMemberReport.mockResolvedValue({
      stats: {
        ...stats('a', 3, 1),
        zonesScored: { A: 4, B: 2, C: 1 },
        zonesReceived: { A: 1, B: 0, C: 2 },
      },
      headToHead: [],
      progression: [],
    });
    render(<ClubStatsPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('ALPHA'));
    expect(
      await screen.findByRole('heading', { name: 'Répartition des touches' })
    ).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Touches données — A=4 B=2 C=1/ })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Touches reçues — A=1 B=0 C=2/ })).toBeInTheDocument();
  });

  it('fiche membre : salves et moyenne par combat compté, absentes sans salves (docs/adr/0056)', async () => {
    api.getMemberReport.mockResolvedValue({
      stats: { ...stats('a', 3, 1), salves: 7, salveBouts: 2 },
      headToHead: [],
      progression: [],
    });
    const { unmount } = render(<ClubStatsPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('ALPHA'));
    expect(await screen.findByText('Salves')).toBeInTheDocument();
    expect(screen.getByText('3.5 par combat compté')).toBeInTheDocument();
    unmount();

    api.getMemberReport.mockResolvedValue({
      stats: { ...stats('a', 3, 1), salves: 0, salveBouts: 0 },
      headToHead: [],
      progression: [],
    });
    render(<ClubStatsPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('ALPHA'));
    await screen.findByText('Séances');
    expect(screen.queryByText('Salves')).not.toBeInTheDocument();
  });

  it('fiche membre : cartons par couleur, absents sans combat relevé (docs/adr/0094)', async () => {
    api.getMemberReport.mockResolvedValue({
      stats: { ...stats('a', 3, 1), cards: { B: 1, J: 2, R: 0, N: 0, P: 1 }, cardBouts: 2 },
      headToHead: [],
      progression: [],
    });
    const { unmount } = render(<ClubStatsPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('ALPHA'));
    expect(await screen.findByText('Cartons')).toBeInTheDocument();
    expect(
      screen.getByText(/1 blanc · 2 jaune · 0 rouge · 0 noir · 1 passivité/)
    ).toBeInTheDocument();
    unmount();

    api.getMemberReport.mockResolvedValue({
      stats: { ...stats('a', 3, 1), cards: { B: 0, J: 0, R: 0, N: 0, P: 0 }, cardBouts: 0 },
      headToHead: [],
      progression: [],
    });
    render(<ClubStatsPanel clubId="c1" />);
    fireEvent.click(await screen.findByText('ALPHA'));
    await screen.findByText('Séances');
    expect(screen.queryByText('Cartons')).not.toBeInTheDocument();
  });
});
