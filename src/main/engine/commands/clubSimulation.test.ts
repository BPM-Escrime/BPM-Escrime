/**
 * Club de démonstration simulé par le contrat (#2512) : base SQLite réelle, statistiques
 * annuelles, prêts, autres clubs intacts, suppression du club = démo effacée.
 */
import { afterEach, beforeEach, expect, it, vi, describe } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import type { OperationName } from '../../../shared/api/contract';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;
beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db };
});
afterEach(() => db.close());

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const op = (name: OperationName, input: Record<string, unknown> = {}) =>
  invoke(ctx, name, input) as Promise<any>;

const INPUT = {
  name: 'Démo',
  from: '2025-09-01',
  to: '2026-08-31',
  weekdays: [2, 4, 6],
  memberCount: 20,
  attendanceRate: 0.6,
  boutsPerMember: 3,
  weapon: 'F',
  stripCount: 3,
  holidays: true,
  inventory: true,
  seed: 2512,
};

d('simulateClubSeason', () => {
  it('Sabre Laser : salves simulées écrites sur les combats, lues par les statistiques (docs/adr/0056)', async () => {
    const r = await op('simulateClubSeason', {
      ...INPUT,
      weapon: 'L',
      memberCount: 6,
      to: '2025-10-31',
      inventory: false,
    });
    const bouts = await op('listClubBouts', { clubId: r.club.id });
    expect(bouts.length).toBeGreaterThan(0);
    expect(bouts.every((b: { salvesA?: number }) => typeof b.salvesA === 'number')).toBe(true);
    const board = await op('getClubLeaderboard', { clubId: r.club.id });
    expect(board.some((m: { salveBouts: number }) => m.salveBouts > 0)).toBe(true);
    // Cartons : non tirés par la simulation, NULL (docs/adr/0094)
    expect(bouts.every((b: { cardsA?: string }) => b.cardsA === undefined)).toBe(true);
    expect(board.every((m: { cardBouts: number }) => m.cardBouts === 0)).toBe(true);
    // Fleuret : pas de salves (non comptées)
    const foil = await op('simulateClubSeason', {
      ...INPUT,
      memberCount: 4,
      to: '2025-10-31',
      inventory: false,
    });
    const foilBouts = await op('listClubBouts', { clubId: foil.club.id });
    expect(foilBouts.every((b: { salvesA?: number }) => b.salvesA === undefined)).toBe(true);
  });

  it('écrit un club complet lisible par les statistiques', async () => {
    const real = await op('createClub', { name: 'Vrai club' });
    await op('registerClubMember', { clubId: real.id, details: { firstName: 'A', lastName: 'B' } });

    const r = await op('simulateClubSeason', INPUT);
    expect(r.seed).toBe(2512);
    expect(r.members).toBe(20);
    expect(r.sessions).toBeGreaterThan(100);
    expect(r.bouts).toBeGreaterThan(500);
    expect(r.loans).toBeGreaterThan(0);

    const sessions = await op('listClubSessions', { clubId: r.club.id });
    expect(sessions).toHaveLength(r.sessions);
    expect(sessions.every((s: { status: string }) => s.status === 'closed')).toBe(true);
    expect(sessions.some((s: { attendeeIds: string[] }) => s.attendeeIds.length > 0)).toBe(true);

    const board = await op('getClubLeaderboard', {
      clubId: r.club.id,
      from: '2025-09-01',
      to: '2026-08-31',
    });
    expect(board.length).toBeGreaterThan(10);
    const bouts = await op('listClubBouts', { clubId: r.club.id });
    expect(bouts).toHaveLength(r.bouts);
    expect(bouts[0].weapon).toBe('F');
    for (const b of bouts) {
      const w = b.scoreA > b.scoreB ? b.memberAId : b.scoreB > b.scoreA ? b.memberBId : null;
      expect(b.winnerId).toBe(w);
      expect(b.finishedAt > b.startedAt).toBe(true);
    }
    for (const s of sessions) expect(s.closedAt > s.openedAt).toBe(true);
    // Bilans : séance (note, textes) et remarques par tireur, relus par les opérations du club
    const rated = sessions.filter((s: { feedback?: { rating?: number } }) => s.feedback?.rating);
    expect(rated.length).toBeGreaterThan(sessions.length / 2);
    const withRemarks = sessions.find(
      (s: { memberFeedback: Record<string, string> }) => Object.keys(s.memberFeedback).length > 0
    );
    expect(withRemarks).toBeDefined();
    const [memberId] = Object.keys(withRemarks.memberFeedback);
    expect(withRemarks.attendeeIds).toContain(memberId);
    const remarks = await op('listClubMemberFeedback', { memberId });
    expect(remarks.length).toBeGreaterThan(0);

    const loans = await op('listClubLoans', { clubId: r.club.id });
    expect(loans).toHaveLength(r.loans);
    const items = await op('listClubItems', { clubId: r.club.id });
    for (const it of items) expect(it.availableQuantity).toBeGreaterThanOrEqual(0);

    // Vrai club intact ; supprimer la démo efface tout
    await op('deleteClub', { clubId: r.club.id });
    expect(await op('listClubBouts', {})).toEqual([]);
    expect(await op('listClubMembers', { clubId: real.id })).toHaveLength(1);
  });

  it('même graine, mêmes volumes', async () => {
    const a = await op('simulateClubSeason', INPUT);
    const b = await op('simulateClubSeason', INPUT);
    expect({ ...a, club: undefined }).toEqual({ ...b, club: undefined });
  });

  it('refuse une période sans jour d’ouverture', async () => {
    await expect(
      op('simulateClubSeason', { ...INPUT, from: '2025-12-22', to: '2025-12-30' })
    ).rejects.toMatchObject({ code: 'club_refused' });
    expect(await op('listClubs')).toEqual([]);
  });

  it('refuse une période de plus de 366 jours, sans rien écrire', async () => {
    await expect(
      op('simulateClubSeason', { ...INPUT, from: '2025-01-01', to: '2026-06-30' })
    ).rejects.toMatchObject({ code: 'club_refused', message: expect.stringMatching(/366/) });
    expect(await op('listClubs')).toEqual([]);
  });

  it('n’écrit rien au journal (ADR-0022)', async () => {
    const append = vi.spyOn(db.eventLog, 'append');
    await op('simulateClubSeason', { ...INPUT, memberCount: 4, inventory: false });
    expect(append).not.toHaveBeenCalled();
  });
});
