/**
 * Tirage manuel du tableau individuel (docs/adr/0045 amendée le 2026-11-29) : `manualOrder`
 * contrôlé par le moteur (blocs du mode, ex aequo et non classés d'entrée), exclusif de `seed`
 * (invalid_draw), journal et état `manual: true` sans graine, projection, blocs de l'aperçu ;
 * « Rejouer avec cette graine » (même graine, `replace` si des matchs sont joués). Base SQLite
 * réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import { compareWithState, stateView } from '../../../shared/domain/journal/compareWithState';
import {
  planTableau,
  tableauEmplacements,
} from '../../../shared/domain/tableau/tableauCalculations';
import { tableauComposition } from '../../../shared/domain/tableau/tableauComposition';
import type { PoolRanking } from '../../../shared/types';
import type { CommandContext } from './context';
import { listMatches } from './sport';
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
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

type Session = Record<string, any>;
const session = (id: string) => (db.getSessionState(id) ?? {}) as Session;
const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;
const events = (id: string) => db.eventLog.getSince(id);
const generated = (id: string) => events(id).filter(e => e.type === 'TableauGenerated') as any[];

function setup(count: number, ranking: (i: number) => number | undefined = i => i + 1) {
  const weapon = Weapon.EPEE;
  const comp = db.createCompetition({
    title: 'Tirage manuel',
    date: new Date('2026-12-06'),
    weapon,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: buildDefaultCompetitionSettings({ weapon, category: Category.SENIOR }) as never,
  });
  for (let i = 0; i < count; i++) {
    const r = ranking(i);
    db.addFencer(comp.id, {
      lastName: `NOM${String(i).padStart(2, '0')}`,
      firstName: `P${i}`,
      gender: Gender.MALE,
      club: 'Paris',
      ...(r !== undefined ? { ranking: r } : {}),
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

async function setDraw(competitionId: string, draw: string) {
  await call('updateCompetitionFormula', {
    competitionId,
    operations: [{ op: 'setPhase', phase: 'tableau', settings: { draw } }],
  });
}

async function poolsPlayed(count: number) {
  const comp = setup(count);
  await call('generatePools', { competitionId: comp.id, poolCount: 2 });
  for (let guard = 0; guard < 200; guard++) {
    const ready = listMatches(ctx, comp.id, { state: 'ready' }).filter(m => m.kind === 'pool');
    if (ready.length === 0) break;
    for (const [i, m] of ready.entries())
      await call('recordScore', {
        competitionId: comp.id,
        matchId: m.matchId,
        scoreA: 5,
        scoreB: i % 4,
      });
  }
  return comp;
}

const gaps = (competitionId: string) => {
  const statuses = Object.fromEntries(
    db.getFencersByCompetition(competitionId).map(f => [f.id, f.status as string])
  );
  return compareWithState(
    projectCompetition(events(competitionId)),
    stateView(session(competitionId)),
    statuses
  );
};

/** Ordre d'entrée après poules (qualifiés par rang) */
const rankedIds = (competitionId: string) =>
  (session(competitionId).overallRanking as PoolRanking[])
    .slice()
    .sort((a, b) => a.rank - b.rank)
    .map(r => r.fencer.id);

d('generateTableau : tirage manuel (ADR-0045 amendée le 2026-11-29)', () => {
  it('par paires : aperçu avec blocs, manualOrder appliqué, journal et état manual sans graine, projection', async () => {
    const comp = await poolsPlayed(8);
    await setDraw(comp.id, 'pairs');
    const ids = rankedIds(comp.id);
    const preview = await call('generateTableau', { competitionId: comp.id, dryRun: true });
    expect(preview.draw.blocks).toEqual(
      [0, 2, 4, 6].map(k => ({
        emplacements: [k + 1, k + 2],
        ids: ids.slice(k, k + 2),
      }))
    );
    const manualOrder = [ids[1], ids[0], ids[2], ids[3], ids[5], ids[4], ids[7], ids[6]];
    const out = await call('generateTableau', { competitionId: comp.id, manualOrder });
    expect(out.draw).toMatchObject({ mode: 'pairs', manual: true });
    expect(out.draw.seed).toBeUndefined();
    const s = session(comp.id);
    // Emplacement k = manualOrder[k − 1]
    const at = tableauEmplacements(s.tableauMatches);
    manualOrder.forEach((id, k) => expect(at[id]).toBe(k + 1));
    // Rang d'entrée gardé (seedA / seedB)
    const ranks = new Map((s.overallRanking as PoolRanking[]).map(r => [r.fencer.id, r.rank]));
    for (const m of s.tableauMatches.filter((x: any) => x.round === 8)) {
      expect(m.seedA).toBe(ranks.get(m.fencerA.id));
      expect(m.seedB).toBe(ranks.get(m.fencerB.id));
    }
    expect(s.tableauDraw).toMatchObject({ mode: 'pairs', manual: true, order: ids });
    expect(s.tableauDraw.seed).toBeUndefined();
    expect(generated(comp.id).slice(-1)[0].payload.draw).toEqual({
      mode: 'pairs',
      manual: true,
      order: ids,
    });
    expect(projectCompetition(events(comp.id)).tableau?.draw).toEqual({
      mode: 'pairs',
      manual: true,
      order: ids,
    });
    expect(gaps(comp.id)).toEqual([]);
    // État lu par getCompetitionState
    const state = (await call('getCompetitionState', { competitionId: comp.id })).state;
    expect(state.tableauDraw).toMatchObject({ manual: true, order: ids });
  });

  it('refus invalid_draw : sortie de paire, oubli, doublon, avec seed ; rien d’écrit', async () => {
    const comp = await poolsPlayed(8);
    await setDraw(comp.id, 'pairs');
    const ids = rankedIds(comp.id);
    const bad = [
      { manualOrder: [ids[2], ids[1], ids[0], ...ids.slice(3)] },
      { manualOrder: ids.slice(0, 7) },
      { manualOrder: [...ids.slice(0, 7), ids[0]] },
      { manualOrder: ids, seed: 12 },
    ];
    for (const input of bad) {
      await expect(
        call('generateTableau', { competitionId: comp.id, ...input })
      ).rejects.toMatchObject({ code: 'invalid_draw' });
    }
    expect(generated(comp.id)).toEqual([]);
  });

  it('refus invalid_draw : manualOrder avec une composition de l’écran (strict après poules) ; rien d’écrit', async () => {
    const comp = await poolsPlayed(8);
    const ids = rankedIds(comp.id);
    const ranking = session(comp.id).overallRanking as PoolRanking[];
    const { matches } = planTableau(ranking, { playAllPositions: false, thirdPlaceMatch: false });
    await expect(
      call('generateTableau', {
        competitionId: comp.id,
        composition: tableauComposition(matches),
        manualOrder: ids,
      })
    ).rejects.toMatchObject({ code: 'invalid_draw' });
    expect(generated(comp.id)).toEqual([]);
  });

  it('tableau au rang d’entrée : ex aequo et non classés rangés par le DT, mentions gardées', async () => {
    // Rangs : 1, 2, 2, puis 1 non classé
    const comp = setup(4, i => [1, 2, 2, undefined][i]);
    await call('skipPools', { competitionId: comp.id });
    const byName = new Map(db.getFencersByCompetition(comp.id).map(f => [f.lastName, f.id]));
    const [a, b, c, u] = ['NOM00', 'NOM01', 'NOM02', 'NOM03'].map(n => byName.get(n)!);
    const preview = await call('generateTableau', { competitionId: comp.id, dryRun: true });
    expect(preview.draw.blocks).toEqual([
      { emplacements: [1], ids: [a] },
      { emplacements: [2, 3], ids: [b, c] },
      { emplacements: [4], ids: [u] },
    ]);
    // Le DT départage les ex aequo : c devant b
    await call('generateTableau', { competitionId: comp.id, manualOrder: [a, c, b, u] });
    const s = session(comp.id);
    expect(s.tableauDraw).toMatchObject({ mode: 'strict', manual: true, order: [a, c, b, u] });
    expect(gaps(comp.id)).toEqual([]);
    // Un classé ne quitte pas son rang
    await expect(
      call('generateTableau', { competitionId: comp.id, manualOrder: [b, a, c, u], replace: true })
    ).rejects.toMatchObject({ code: 'invalid_draw' });
  });

  it('Rejouer avec cette graine : même tirage ; matchs joués : bracket_has_scores sans replace', async () => {
    const comp = await poolsPlayed(8);
    await setDraw(comp.id, 'random');
    const first = await call('generateTableau', { competitionId: comp.id });
    const before = session(comp.id).tableauMatches.map((m: any) => [m.fencerA?.id, m.fencerB?.id]);
    const again = await call('generateTableau', { competitionId: comp.id, seed: first.draw.seed });
    expect(again.draw.seed).toBe(first.draw.seed);
    expect(session(comp.id).tableauMatches.map((m: any) => [m.fencerA?.id, m.fencerB?.id])).toEqual(
      before
    );
    const m = listMatches(ctx, comp.id, { state: 'ready' }).find(x => x.kind === 'bracket')!;
    await call('recordScore', {
      competitionId: comp.id,
      matchId: m.matchId,
      scoreA: 15,
      scoreB: 3,
    });
    await expect(
      call('generateTableau', { competitionId: comp.id, seed: first.draw.seed })
    ).rejects.toMatchObject({ code: 'bracket_has_scores' });
    await call('generateTableau', { competitionId: comp.id, seed: first.draw.seed, replace: true });
    expect(session(comp.id).tableauDraw.seed).toBe(first.draw.seed);
  });
});
