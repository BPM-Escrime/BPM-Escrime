/**
 * Fin de match d'arène sur un match de barrage des ex aequo (docs/adr/0049) : la tablette ou
 * l'appareil de piste écrit par recordScore (ScoreRecorded avec `barrageId`, BarrageCompleted) ;
 * au-delà de 5 touches, refus (NAK de l'appareil). Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../database';
import { hasNodeSqlite } from '../../database/testing/nodeSqliteDatabase';
import { Category, CompetitionSettings, FencerStatus, Gender, Weapon } from '../../shared/types';
import { buildDefaultCompetitionSettings } from '../../shared/utils/defaultCompetitionSettings';
import { flatSettingsOf } from '../../shared/domain/formula/formulaV2';
import { formulaV2, poolRound, tableau } from '../../shared/domain/formula/presets/presetBuilders';
import { invoke } from '../engine/api/engine';
import type { CommandContext } from '../engine/commands/context';
import { checkFinishedScore, recordFinishedScore } from './scoreCommand';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));
vi.mock('../ipc/dbHandlers', () => ({ emitCompetitionEvent: () => undefined }));

const d = hasNodeSqlite ? describe : describe.skip;
let db: DatabaseManager;
let ctx: CommandContext;
beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;

d('fin de match d’arène : barrage (docs/adr/0049)', () => {
  it('appareil de piste : score du barrage par recordScore, barrage clos ; 6 touches refusées', async () => {
    const weapon = Weapon.EPEE;
    const f = formulaV2([
      {
        ...poolRound({
          sizeMin: 3,
          sizeMax: 6,
          maxScore: 5,
          qualification: { mode: 'fixed_count', count: 3, ties: 'barrage' },
        }),
        id: 'poules',
      },
      tableau({ maxScore: 15 }),
    ]);
    const base = buildDefaultCompetitionSettings({
      weapon,
      category: Category.SENIOR,
    }) as CompetitionSettings;
    const comp = db.createCompetition({
      title: 'Barrage',
      date: new Date('2026-12-06'),
      weapon,
      gender: Gender.MIXED,
      category: Category.SENIOR,
      settings: { ...base, ...flatSettingsOf(f, weapon), formula: f } as never,
    });
    for (let i = 0; i < 6; i++)
      db.addFencer(comp.id, {
        lastName: `NOM${i + 1}`,
        firstName: `P${i + 1}`,
        club: `Club${i}`,
        ranking: i + 1,
        status: FencerStatus.CHECKED_IN,
      });
    const ids = db
      .getFencersByCompetition(comp.id)
      .sort((a, b) => a.ranking! - b.ranking!)
      .map(x => x.id);
    // Deux poules de 3 identiques : rangs 1, 1, 3, 3, 5, 5 ; 3 places : barrage au rang 3
    const groups = [ids.slice(0, 3), ids.slice(3)];
    const composition = groups.map((g, p) => ({
      poolId: `p${p}`,
      number: p + 1,
      fencerIds: g,
      matches: [
        [g[0], g[1]],
        [g[0], g[2]],
        [g[1], g[2]],
      ].map(([a, b], m) => ({ matchId: `p${p}-m${m}`, fencerAId: a, fencerBId: b })),
    }));
    await call('generatePools', { competitionId: comp.id, composition });
    for (const pool of composition)
      for (const m of pool.matches)
        await call('recordScore', {
          competitionId: comp.id,
          matchId: m.matchId,
          scoreA: 5,
          scoreB: 0,
        });
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 3 },
    });
    const m = g.matches[0];
    const base6 = { competitionId: comp.id, matchId: m.matchId, winner: 'A' as const };
    // 6 touches : refus avant tout ACK (NAK)
    expect(
      checkFinishedScore(db, { ...base6, scoreA: 6, scoreB: 2, source: 'cyrano' })
    ).toMatchObject({ kind: 'refused', code: 'score_above_max' });
    expect(recordFinishedScore(db, { ...base6, scoreA: 5, scoreB: 2, source: 'cyrano' })).toEqual({
      kind: 'accepted',
    });
    const log = db.eventLog.getSince(comp.id, 0);
    const scored = log.filter(e => e.type === 'ScoreRecorded').pop()!;
    expect(scored).toMatchObject({ source: 'cyrano' });
    expect((scored.payload as any).barrageId).toBe(g.barrageId);
    expect(log.some(e => e.type === 'BarrageCompleted')).toBe(true);
  });
});
