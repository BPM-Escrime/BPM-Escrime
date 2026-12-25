/**
 * Cartons des matchs individuels par le moteur (docs/adr/0104) : escalade sur le match, journal,
 * carton noir (retrait), carton P, annulation, refus. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import {
  CardReason,
  Category,
  FencerStatus,
  Gender,
  Weapon,
  type Fencer,
} from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/domain/formula/defaults';
import { CONTRACT_MCP_TOOLS } from '../api/mcpAdapter';
import type { CommandContext } from './context';
import { listMatches } from './sport';
import { invoke } from '../api/engine';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;

let db: DatabaseManager;
let ctx: CommandContext;
let competitionId: string;
let a: Fencer;
let poolMatchId: string;
let tableauMatchId: string;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
  competitionId = db.createCompetition({
    title: 'Cartons',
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
    db.addFencer(competitionId, {
      firstName: 'P',
      lastName,
      status: FencerStatus.CHECKED_IN,
    } as never) as Fencer;
  a = add('Dupont');
  const b = add('Martin');
  const phase = db.createPhase(competitionId, 'pool', 1, 'Poules');
  const pool = db.createPool(phase.id, 1);
  poolMatchId = db.createMatch({ number: 1, fencerA: a, fencerB: b, maxScore: 5 }, pool.id).id;
  db.upsertTableauMatch({
    competitionId,
    matchId: '2-0',
    round: 2,
    position: 0,
    fencerAId: a.id,
    fencerBId: b.id,
  });
  tableauMatchId = `${competitionId}-2-0`;
});
afterEach(() => db.close());

const call = (op: string, input: Record<string, unknown>, c: CommandContext = ctx) =>
  invoke(c, op as never, { competitionId, ...input } as never) as Promise<any>;
const give = (input: Record<string, unknown>, matchId = poolMatchId) =>
  call('giveMatchCard', { matchId, side: 'A', ...input });
const events = () => db.eventLog.getSince(competitionId);
const status = () => db.getFencersByCompetition(competitionId).find(f => f.id === a.id)!.status;

d('cartons des matchs individuels (ADR-0104)', () => {
  it('motif : escalade sur le match, groupe enregistré, MatchCardGiven sans nom', async () => {
    const first = await give({ reason: CardReason.FIE_BODY_CONTACT });
    const second = await give({ reason: CardReason.FIE_BODY_CONTACT });
    expect([first.card.type, second.card.type]).toEqual(['yellow', 'red']);
    expect(db.getCards(poolMatchId).map(c => c.cardGroup)).toEqual([1, 1]);
    // Autre match : escalade repartie de zéro (t.159)
    expect((await give({ reason: CardReason.FIE_BODY_CONTACT }, tableauMatchId)).card.type).toBe(
      'yellow'
    );
    expect(events()[0]).toMatchObject({
      type: 'MatchCardGiven',
      payload: {
        matchId: poolMatchId,
        fencerId: a.id,
        cardId: first.card.id,
        type: 'yellow',
        reason: CardReason.FIE_BODY_CONTACT,
      },
    });
  });

  it('type d’appareil : motif et groupe absents', async () => {
    await give({ type: 'red' });
    expect(db.getCards(poolMatchId)[0]).toMatchObject({ reason: null, cardGroup: null });
  });

  it('dryRun : rien d’écrit', async () => {
    await give({ type: 'black', dryRun: true });
    expect(db.getCards(poolMatchId)).toHaveLength(0);
    expect(events()).toHaveLength(0);
    expect(status()).toBe(FencerStatus.CHECKED_IN);
  });

  it('noir : tireur retiré dans la même commande ; second noir refusé sans écriture', async () => {
    const r = await give({ type: 'black' });
    expect(r.fencerWithdrawn).toBe(true);
    expect(status()).toBe(FencerStatus.EXCLUDED);
    expect(events().map(e => e.type)).toEqual(['MatchCardGiven', 'FencerWithdrawn']);
    await expect(give({ type: 'black' })).rejects.toMatchObject({ code: 'already_withdrawn' });
    expect(db.getCards(poolMatchId)).toHaveLength(1);
    await expect(
      call('cancelMatchCard', { matchId: poolMatchId, cardId: r.card.id })
    ).rejects.toMatchObject({ code: 'already_withdrawn' });
  });

  it('carton P : tableau accepté, poule refusée', async () => {
    await expect(give({ type: 'p-red' })).rejects.toMatchObject({ code: 'unsupported_format' });
    expect((await give({ type: 'p-red' }, tableauMatchId)).card.type).toBe('p-red');
  });

  it('refus : motif et type ensemble ou absents, match d’une autre épreuve', async () => {
    for (const input of [{}, { type: 'red', reason: CardReason.FIE_BODY_CONTACT }]) {
      await expect(give(input)).rejects.toMatchObject({ code: 'invalid_input' });
    }
    await expect(give({ type: 'red' }, 'absent')).rejects.toMatchObject({
      code: 'match_not_found',
    });
  });

  it('annulation par la tablette : dernier carton du tireur seulement (§ 8)', async () => {
    const first = (await give({ type: 'yellow' })).card;
    const last = (await give({ type: 'red' })).card;
    const tablet = { ...ctx, actor: { source: 'tablet' } as never };
    const cancel = (cardId: string, as = tablet) =>
      call('cancelMatchCard', { matchId: poolMatchId, cardId }, as);
    await expect(cancel(first.id)).rejects.toMatchObject({ code: 'permission_denied' });
    for (const source of ['cyrano', 'opp2']) {
      await expect(cancel(last.id, { ...ctx, actor: { source } as never })).rejects.toMatchObject({
        code: 'permission_denied',
      });
    }
    await cancel(last.id);
    expect(db.getCards(poolMatchId).map(c => c.id)).toEqual([first.id]);
  });

  it('annulation : Directoire technique, MatchCardCancelled', async () => {
    const { card } = await give({ type: 'yellow' });
    const input = { matchId: poolMatchId, cardId: card.id };
    await call('cancelMatchCard', input);
    expect(db.getCards(poolMatchId)).toHaveLength(0);
    expect(events()[events().length - 1]).toMatchObject({
      type: 'MatchCardCancelled',
      payload: input,
    });
    await expect(call('cancelMatchCard', input)).rejects.toMatchObject({ code: 'card_not_found' });
  });

  it('aucun effet sur le score ; les cartons survivent à un rejeu', async () => {
    const before = db.getMatch(poolMatchId);
    await give({ type: 'red' });
    const after = db.getMatch(poolMatchId);
    expect([after?.scoreA, after?.scoreB, after?.status]).toEqual([
      before?.scoreA,
      before?.scoreB,
      before?.status,
    ]);
    await call('rebuildCompetitionState', {});
    expect(db.getCards(poolMatchId)).toHaveLength(1);
  });

  it('noir avec score, tireur déjà retiré : carton et score enregistrés, retrait gardé', async () => {
    for (const lastName of ['Petit', 'Durand', 'Leroy', 'Moreau']) {
      db.addFencer(competitionId, {
        firstName: 'P',
        lastName,
        status: FencerStatus.CHECKED_IN,
      } as never);
    }
    await call('generatePools', { poolCount: 1 });
    const [m] = listMatches({ db }, competitionId, { state: 'ready' });
    await call('withdrawFencer', { fencerId: m.fencerA!.id, reason: 'abandon' });
    const r = await call('giveMatchCard', {
      matchId: m.matchId,
      side: 'A',
      type: 'black',
      score: { scoreA: 1, scoreB: 5 },
    });
    expect(db.getCards(r.matchId)).toHaveLength(1);
    expect(events().map(e => e.type)).toContain('ScoreRecorded');
    expect(events().filter(e => e.type === 'FencerWithdrawn')).toHaveLength(1);
  });

  it('match hors base (consolante, classement) : noir et cartons enregistrés (ADR-0104 § 6)', async () => {
    db.saveSessionState(competitionId, {
      consolationBrackets: [
        {
          id: 'c',
          name: '3e place',
          parentBracketId: 'main',
          sourceRound: 4,
          matches: [
            {
              id: 'cons-2-0',
              round: 2,
              position: 0,
              fencerA: a,
              fencerB: db.getFencersByCompetition(competitionId).find(f => f.id !== a.id),
              scoreA: null,
              scoreB: null,
              winner: null,
              isBye: false,
            },
          ],
        },
      ],
    } as never);
    await give({ type: 'yellow' }, 'cons-2-0');
    const r = await give({ type: 'black' }, `${competitionId}-cons-2-0`);
    expect(r.matchId).toBe(`${competitionId}-cons-2-0`);
    expect(db.getCards(r.matchId).map(c => c.cardType)).toEqual(['yellow', 'black']);
    expect(status()).toBe(FencerStatus.EXCLUDED);
    // Purge sans cascade : supprimer le tireur efface ses cartons
    db.deleteFencer(a.id);
    expect(db.getCards(r.matchId)).toEqual([]);
  });

  it('phase supprimée : cartons des matchs de poule purgés (ADR-0104 § 6)', async () => {
    await give({ type: 'yellow' });
    const phase = db.getPhasesByCompetition(competitionId)[0];
    db.deletePhase(phase.id);
    expect(db.getCards(poolMatchId)).toEqual([]);
  });

  it('poules remplacées ou tous les tireurs supprimés : cartons purgés (ADR-0104 § 6)', async () => {
    await give({ type: 'yellow' });
    db.clearPoolsForPhase(db.getPhasesByCompetition(competitionId)[0].id);
    expect(db.getCards(poolMatchId)).toEqual([]);
    await give({ type: 'yellow' }, tableauMatchId);
    db.deleteAllFencers(competitionId);
    expect(db.getCards(tableauMatchId)).toEqual([]);
  });

  it('barrage : noir enregistré et tireur retiré, sans score (ADR-0104 § 4, ADR-0049)', async () => {
    const [x, y] = db.getFencersByCompetition(competitionId);
    db.saveSessionState(competitionId, {
      barrages: [
        {
          barrageId: 'b1',
          phase: 'pool-1',
          places: 1,
          fencerIds: [x.id, y.id],
          maxScore: 5,
          pool: {
            id: 'bp',
            number: 1,
            fencers: [x, y],
            matches: [{ id: 'bar-1', fencerA: x, fencerB: y, status: 'not_started', maxScore: 5 }],
          },
        },
      ],
    } as never);
    const r = await give({ type: 'black', score: { scoreA: 1, scoreB: 2 } }, 'bar-1');
    expect(db.getCards(r.matchId).map(c => c.cardType)).toEqual(['black']);
    expect(db.getFencer(x.id)!.status).toBe(FencerStatus.EXCLUDED);
    expect(events().map(e => e.type)).not.toContain('ScoreRecorded');
    // Tireur déjà retiré : le carton noir est encore enregistré, le retrait gardé
    await give({ type: 'black' }, 'bar-1');
    expect(db.getCards(r.matchId)).toHaveLength(2);
    expect(events().filter(e => e.type === 'FencerWithdrawn')).toHaveLength(1);
  });

  it('consolante (plate, ADR-0078) : carton enregistré', async () => {
    const [x, y] = db.getFencersByCompetition(competitionId);
    db.saveSessionState(competitionId, {
      tableauMatches: [],
      plate: {
        id: 'plate',
        size: 2,
        isComplete: false,
        entrants: [x.id, y.id],
        matches: [{ id: 'plate-2-0', round: 2, position: 0, fencerA: x, fencerB: y, isBye: false }],
      },
    } as never);
    const r = await give({ type: 'yellow' }, 'plate-2-0');
    expect(db.getCards(r.matchId).map(c => c.cardType)).toEqual(['yellow']);
  });

  it('outils MCP', () => {
    const names = CONTRACT_MCP_TOOLS.write.map(t => t.name);
    expect(names).toEqual(expect.arrayContaining(['give_match_card', 'cancel_match_card']));
  });
});
