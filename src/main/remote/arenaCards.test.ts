/**
 * Cartons des appareils de piste (docs/adr/0104 § 7) : différence des compteurs, carton P ignoré
 * en poule, rejeu sans doublon. Base SQLite réelle.
 */
import { CardReason } from '../../shared/types';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../database';
import { hasNodeSqlite } from '../../database/testing/nodeSqliteDatabase';
import { Category, Gender, Weapon, type Fencer } from '../../shared/types';
import { buildDefaultCompetitionSettings } from '../../shared/domain/formula/defaults';
import {
  cancelLastArenaCard,
  giveArenaCard,
  matchFaultHistory,
  recordDeviceMatchCards,
} from './arenaCards';
import { handleArenaControl, type ArenaControlContext } from './arenaControl';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

let db: DatabaseManager;
let competitionId: string;
let matchId: string;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  competitionId = db.createCompetition({
    title: 'Pistes',
    date: new Date('2026-12-22'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
    }) as never,
  }).id;
  const add = (lastName: string) =>
    db.addFencer(competitionId, { firstName: 'P', lastName } as never) as Fencer;
  const phase = db.createPhase(competitionId, 'pool', 1, 'Poules');
  const pool = db.createPool(phase.id, 1);
  matchId = db.createMatch(
    { number: 1, fencerA: add('A'), fencerB: add('B'), maxScore: 5 },
    pool.id
  ).id;
});
afterEach(() => db.close());

const types = () => db.getCards(matchId).map(c => c.cardType);

(hasNodeSqlite ? describe : describe.skip)('cartons des pistes (ADR-0104)', () => {
  it('appareil : seuls les nouveaux cartons sont enregistrés ; P ignoré en poule', () => {
    const match = { competitionId, matchId };
    recordDeviceMatchCards(db, match, { A: ['yellow', 'p-red'] });
    recordDeviceMatchCards(db, match, { A: ['yellow'] });
    expect(types()).toEqual(['yellow']);
    recordDeviceMatchCards(db, match, { A: ['yellow', 'red'] });
    expect(types()).toEqual(['yellow', 'red']);
    expect(db.eventLog.getSince(competitionId).map(e => e.source)).toEqual(['cyrano', 'cyrano']);
  });

  it('carton P d’appareil au tableau : enregistré des deux côtés (ADR-0104 § 5)', () => {
    const [a, b] = db.getFencersByCompetition(competitionId);
    db.upsertTableauMatch({
      competitionId,
      matchId: '2-0',
      round: 2,
      position: 0,
      fencerAId: a.id,
      fencerBId: b.id,
    });
    recordDeviceMatchCards(db, { competitionId, matchId: '2-0' }, { A: ['p-red'], B: ['p-red'] });
    expect(db.getCards(`${competitionId}-2-0`).map(c => c.cardType)).toEqual(['p-red', 'p-red']);
  });

  it('match hors base (consolante) : carton d’appareil enregistré (ADR-0104 § 6)', () => {
    const [a, b] = db.getFencersByCompetition(competitionId);
    db.saveSessionState(competitionId, {
      consolationBrackets: [
        {
          id: 'c',
          name: '3e place',
          parentBracketId: 'main',
          sourceRound: 4,
          matches: [
            { id: 'cons-2-0', round: 2, position: 0, fencerA: a, fencerB: b, isBye: false },
          ],
        },
      ],
    } as never);
    recordDeviceMatchCards(db, { competitionId, matchId: 'cons-2-0' }, { A: ['yellow'] });
    expect(db.getCards(`${competitionId}-cons-2-0`).map(c => c.cardType)).toEqual(['yellow']);
  });

  it('fautes du match par côté et par groupe, pour une tablette rafraîchie (ADR-0104)', () => {
    giveArenaCard(db, { competitionId, matchId }, 'A', { reason: CardReason.FIE_UNFAIR_FIGHT });
    expect(matchFaultHistory(db, { competitionId, matchId })).toEqual({
      A: { 1: 0, 2: 0, 3: 1 },
      B: { 1: 0, 2: 0, 3: 0 },
    });
  });

  it('OPP2 : journalisé « opp2 » ; tablette : « tablet »', () => {
    recordDeviceMatchCards(db, { competitionId, matchId }, { B: ['red'] }, 'opp2');
    giveArenaCard(db, { competitionId, matchId }, 'A', { type: 'yellow' });
    expect(db.eventLog.getSince(competitionId).map(e => e.source)).toEqual(['opp2', 'tablet']);
  });

  it('tablette : même commandId rejoué (file hors ligne), un seul carton', () => {
    const give = () =>
      giveArenaCard(db, { competitionId, matchId }, 'A', { type: 'yellow' }, { commandId: 'c-1' });
    give();
    give();
    expect(types()).toEqual(['yellow']);
  });

  it('correction par l’arbitre : dernier carton du tireur, puis le précédent (§ 8)', () => {
    const match = { competitionId, matchId };
    giveArenaCard(db, match, 'A', { type: 'yellow' });
    giveArenaCard(db, match, 'A', { type: 'red' });
    expect(cancelLastArenaCard(db, match, 'B', false)).toBeNull();
    expect(cancelLastArenaCard(db, match, 'A', false)).toMatchObject({ type: 'red' });
    expect(types()).toEqual(['yellow']);
  });

  it('card_cancel : réglage coupé ou match terminé, rien d’annulé (§ 8)', () => {
    giveArenaCard(db, { competitionId, matchId }, 'A', { type: 'yellow' });
    const arena = { status: 'in_progress', currentMatch: { id: matchId } };
    const ctx = {
      db,
      session: { competitionId },
      getArena: () => arena,
      isTrainingMode: false,
      sessionCardCorrection: false,
    };
    const socket = { id: 't1', emit: vi.fn() };
    const cancel = () =>
      handleArenaControl(ctx as unknown as ArenaControlContext, socket as never, {
        arenaId: 'arena1',
        action: 'card_cancel',
        side: 'A',
      });
    cancel();
    ctx.sessionCardCorrection = true;
    arena.status = 'finished';
    cancel();
    expect(types()).toEqual(['yellow']);
    arena.status = 'in_progress';
    cancel();
    expect(types()).toEqual([]);
    expect(db.eventLog.getSince(competitionId).slice(-1)[0]).toMatchObject({
      type: 'MatchCardCancelled',
      source: 'tablet',
    });
    expect(socket.emit.mock.calls.map(c => c[1].card?.type ?? null)).toEqual([
      null,
      null,
      'yellow',
    ]);
  });

  it('carton P : la paire est annulée (§ 8)', () => {
    const [a, b] = db.getFencersByCompetition(competitionId);
    db.upsertTableauMatch({
      competitionId,
      matchId: '2-0',
      round: 2,
      position: 0,
      fencerAId: a.id,
      fencerBId: b.id,
    });
    const match = { competitionId, matchId: '2-0' };
    recordDeviceMatchCards(db, match, { A: ['p-red'], B: ['p-red'] });
    const emit = vi.fn();
    const ctx = {
      db,
      session: { competitionId },
      getArena: () => ({ status: 'in_progress', currentMatch: { id: '2-0' } }),
      isTrainingMode: false,
      sessionCardCorrection: true,
    };
    handleArenaControl(ctx as unknown as ArenaControlContext, { id: 't1', emit } as never, {
      arenaId: 'arena1',
      action: 'card_cancel',
      side: 'A',
      passivity: true,
    });
    expect(emit).toHaveBeenCalledWith(
      'arena:arena1:card_cancelled',
      expect.objectContaining({ passivity: true })
    );
    expect(db.getCards(`${competitionId}-2-0`)).toEqual([]);
  });

  it('card_cancel : appareil de piste maître en ligne, rien d’annulé (§ 8)', () => {
    giveArenaCard(db, { competitionId, matchId }, 'A', { type: 'yellow' });
    const arena = {
      status: 'in_progress',
      currentMatch: { id: matchId },
      cyrano: { piste: '1', mode: 'master', online: true },
    };
    const ctx = {
      db,
      session: { competitionId },
      getArena: () => arena,
      isTrainingMode: false,
      sessionCardCorrection: true,
    };
    handleArenaControl(
      ctx as unknown as ArenaControlContext,
      { id: 't1', emit: vi.fn() } as never,
      { arenaId: 'arena1', action: 'card_cancel', side: 'A' }
    );
    expect(types()).toEqual(['yellow']);
  });
});
