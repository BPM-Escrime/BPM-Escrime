/**
 * Barrage des ex aequo à une barre (docs/adr/0049) : coupe de qualification (closePoolRound,
 * generateTableau) et borne d'une entrée directe (mixte A, o.86.2), deux et trois ex aequo,
 * refus barrage_pending, generateBarrage, scores par recordScore / clearScore, clôture
 * (BarrageCompleted, tirage d'une égalité absolue), coupe relancée, statistiques des poules
 * inchangées, journal et projection, MCP, refus en équipes. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import {
  Category,
  CompetitionSettings,
  FencerStatus,
  Gender,
  Weapon,
  type PoolRanking,
} from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { flatSettingsOf, type FormulaV2 } from '../../../shared/domain/formula/formulaV2';
import {
  formulaV2,
  poolRound,
  tableau,
} from '../../../shared/domain/formula/presets/presetBuilders';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import { compareWithState, stateView } from '../../../shared/domain/journal/compareWithState';
import { CONTRACT_MCP_TOOLS } from '../api/mcpAdapter';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { listMatches } from './sport';
import { generatePoolMatchOrder } from '../../../shared/domain/pools/poolMatchOrder';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { tableauRankingOfScreen } from '../../../shared/domain/ranking/tableauRanking';
import { planTableau } from '../../../shared/domain/tableau/tableauCalculations';
import { tableauComposition } from '../../../shared/domain/tableau/tableauComposition';
import { closedBarrageOrder, barragesStateOf } from '../../../shared/domain/ranking/barrage';
import { tableauQualificationOf } from '../../../shared/domain/formula/formulaV2';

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

const call = (op: string, input: Record<string, unknown>) =>
  invoke(ctx, op as never, input as never) as Promise<any>;
const events = (id: string) => db.eventLog.getSince(id);
const session = (id: string) => (db.getSessionState(id) ?? {}) as Record<string, any>;
const gaps = (id: string) => {
  const statuses = Object.fromEntries(
    db.getFencersByCompetition(id).map(f => [f.id, f.status as string])
  );
  return compareWithState(projectCompetition(events(id)), stateView(session(id)), statuses);
};

const weapon = Weapon.EPEE;
const base = buildDefaultCompetitionSettings({
  weapon,
  category: Category.SENIOR,
}) as CompetitionSettings;
const pools = (qualification: Record<string, unknown>, id = 'poules') => ({
  ...poolRound({ sizeMin: 3, sizeMax: 6, maxScore: 5, qualification: qualification as never }),
  id,
});

function competition(f: FormulaV2, count = 6, team = false) {
  const comp = db.createCompetition({
    title: 'Barrage',
    date: new Date('2026-12-06'),
    weapon,
    gender: Gender.MIXED,
    category: Category.SENIOR,
    ...(team ? { isTeamEvent: true } : {}),
    settings: { ...base, ...flatSettingsOf(f), formula: f } as never,
  });
  for (let i = 0; i < count; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${i + 1}`,
      firstName: `P${i + 1}`,
      gender: Gender.MALE,
      club: `Club${i}`,
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  const ids = db
    .getFencersByCompetition(comp.id)
    .sort((a, b) => a.ranking! - b.ranking!)
    .map(f => f.id);
  return { comp, ids };
}

/** Poules imposées : `wins[i]` = [vainqueur, battu, touches du battu], scores en 5 touches */
async function play(
  competitionId: string,
  groups: string[][],
  result: (a: string, b: string) => [string, number]
) {
  const composition = groups.map((g, p) => {
    const matches: Array<{ matchId: string; fencerAId: string; fencerBId: string }> = [];
    g.forEach((a, i) =>
      g
        .slice(i + 1)
        .forEach((b, j) =>
          matches.push({ matchId: `${competitionId}-p${p}-${i}-${j}`, fencerAId: a, fencerBId: b })
        )
    );
    return { poolId: `${competitionId}-p${p}`, number: p + 1, fencerIds: g, matches };
  });
  await call('generatePools', { competitionId, composition });
  for (const pool of composition)
    for (const m of pool.matches) {
      const [winner, loserScore] = result(m.fencerAId, m.fencerBId);
      const aWins = winner === m.fencerAId;
      await call('recordScore', {
        competitionId,
        matchId: m.matchId,
        scoreA: aWins ? 5 : loserScore,
        scoreB: aWins ? loserScore : 5,
      });
    }
}

/** Deux poules de 3 identiques (le premier placé bat les suivants, 5-0) : ex aequo deux à deux */
const twinPools = (ids: string[]) => ({
  groups: [
    [ids[0], ids[1], ids[2]],
    [ids[3], ids[4], ids[5]],
  ],
  result: (a: string, b: string): [string, number] => {
    const rank = (x: string) => ids.indexOf(x) % 3;
    return [rank(a) < rank(b) ? a : b, 0];
  },
});

d('barrage des ex aequo (docs/adr/0049)', () => {
  it('coupe du tour (2 ex aequo) : simulation, barrage_pending, generateBarrage, score, coupe relancée', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 5, ties: 'barrage' }),
      pools({ mode: 'all' }, 'tour-2'),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    // Rang 5 : NOM3 et NOM6 ex aequo pour une place
    const sim = await call('closePoolRound', { competitionId: comp.id, dryRun: true });
    expect(sim.barrage).toMatchObject({ phase: 'poules', bar: 5, places: 1 });
    expect([...sim.barrage.fencerIds].sort()).toEqual([ids[2], ids[5]].sort());
    // Simulation : ex aequo marqués « barrage »
    expect(sim.tiedAtBar).toMatchObject({ rank: 5, places: 1, barrage: true });
    // Refus avec les ex aequo et le nombre de places
    const refused = await call('closePoolRound', { competitionId: comp.id }).catch(e => e);
    expect(refused).toMatchObject({
      code: 'barrage_pending',
      data: { phase: 'poules', bar: 5, places: 1 },
    });
    expect([...refused.data.fencerIds].sort()).toEqual([ids[2], ids[5]].sort());
    expect(events(comp.id).some(e => e.type === 'PoolRoundClosed')).toBe(false);

    const statsBefore = JSON.stringify(session(comp.id).overallRanking);
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 5 },
    });
    expect(g.matches).toHaveLength(1);
    expect(g.maxScore).toBe(5);
    expect(events(comp.id).filter(e => e.type === 'BarrageGenerated')).toHaveLength(1);
    const [match] = listMatches(ctx, comp.id).filter(m => m.kind === 'barrage');
    expect(match.matchId).toBe(g.matches[0].matchId);
    // 5 touches : au-delà refusé
    await expect(
      call('recordScore', { competitionId: comp.id, matchId: match.matchId, scoreA: 6, scoreB: 2 })
    ).rejects.toMatchObject({ code: 'score_above_max' });
    // NOM6 gagne le barrage
    const fencerB = g.matches[0].fencerBId;
    const aIsNom5 = g.matches[0].fencerAId === ids[5];
    const out = await call('recordScore', {
      competitionId: comp.id,
      matchId: match.matchId,
      scoreA: aIsNom5 ? 5 : 3,
      scoreB: aIsNom5 ? 3 : 5,
    });
    expect(out).toMatchObject({ kind: 'barrage', completed: true });
    expect(out.order[0]).toBe(ids[5]);
    expect(fencerB).toBeDefined();
    const completed = events(comp.id).find(e => e.type === 'BarrageCompleted')!.payload as any;
    expect(completed).toMatchObject({ order: [ids[5], ids[2]], drawn: false });
    // Statistiques des poules inchangées par le barrage
    expect(JSON.stringify(session(comp.id).overallRanking)).toBe(statsBefore);
    expect(gaps(comp.id)).toEqual([]);

    await call('closePoolRound', { competitionId: comp.id });
    const closed = events(comp.id).find(e => e.type === 'PoolRoundClosed')!.payload as any;
    expect([...closed.qualifiedIds].sort()).toEqual(
      [ids[0], ids[1], ids[3], ids[4], ids[5]].sort()
    );
    // Barrage appliqué : état effacé ; projection sans écart
    expect(session(comp.id).barrages).toBeUndefined();
    expect(gaps(comp.id)).toEqual([]);
  });

  it('tableau (3 ex aequo, égalité absolue tirée au sort), réouverture par clearScore', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 2, ties: 'barrage' }),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const [x, y, z, a, b, c] = ids;
    // Poule 1 : X bat Y et Z, Y bat Z 5-1 ; poule 2 : cercle A > B > C > A (5-0)
    const circle: Record<string, string> = { [a]: b, [b]: c, [c]: a };
    await play(
      comp.id,
      [
        [x, y, z],
        [a, b, c],
      ],
      (p, q) => {
        if (circle[p] === q) return [p, 0];
        if (circle[q] === p) return [q, 0];
        if (p === x || q === x) return [x, 0];
        return [y, 1];
      }
    );
    await expect(call('generateTableau', { competitionId: comp.id })).rejects.toMatchObject({
      code: 'barrage_pending',
    });
    const sim = await call('generateTableau', { competitionId: comp.id, dryRun: true });
    expect(sim.barrage).toMatchObject({ bar: 2, places: 1 });
    expect([...sim.barrage.fencerIds].sort()).toEqual([a, b, c].sort());
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 2 },
    });
    expect(g.matches).toHaveLength(3);
    // Ordre FIE des matchs de poule, sur l'ordre des ex aequo
    expect(g.matches.map((m: any) => [m.fencerAId, m.fencerBId])).toEqual(
      generatePoolMatchOrder(3).map(([i, j]) => [g.fencerIds[i - 1], g.fencerIds[j - 1]])
    );
    // Chacun gagne un match 5-0 : égalité absolue, tirée au sort
    const wins: Record<string, string> = { [a]: b, [b]: c, [c]: a };
    for (const m of g.matches) {
      const aWins = wins[m.fencerAId] === m.fencerBId;
      await call('recordScore', {
        competitionId: comp.id,
        matchId: m.matchId,
        scoreA: aWins ? 5 : 0,
        scoreB: aWins ? 0 : 5,
      });
    }
    const done = events(comp.id).find(e => e.type === 'BarrageCompleted')!.payload as any;
    expect(done.drawn).toBe(true);
    expect([...done.order].sort()).toEqual([a, b, c].sort());
    // clearScore rouvre le barrage clos ; le score rejoué le clôt de nouveau
    await call('clearScore', { competitionId: comp.id, matchId: g.matches[0].matchId });
    expect(session(comp.id).barrages[0].order).toBeUndefined();
    expect(gaps(comp.id)).toEqual([]);
    const m0 = g.matches[0];
    const aWins = wins[m0.fencerAId] === m0.fencerBId;
    await call('recordScore', {
      competitionId: comp.id,
      matchId: m0.matchId,
      scoreA: aWins ? 5 : 0,
      scoreB: aWins ? 0 : 5,
    });
    const order = session(comp.id).barrages[0].order as string[];
    const out = await call('generateTableau', { competitionId: comp.id });
    expect(out.qualified).toBe(2);
    const generated = events(comp.id).find(e => e.type === 'TableauGenerated')!.payload as any;
    const placed = new Set(generated.matches.flatMap((s: any) => [s.fencerAId, s.fencerBId]));
    expect(placed.has(x) && placed.has(order[0])).toBe(true);
    expect(session(comp.id).barrages).toBeUndefined();
    expect(gaps(comp.id)).toEqual([]);
  });

  it('ADR-0007 : BarrageGenerated et BarrageCompleted au passé en PascalCase, charges en identifiants et nombres', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 5, ties: 'barrage' }),
      pools({ mode: 'all' }, 'tour-2'),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 5 },
    });
    const m = g.matches[0];
    await call('recordScore', { competitionId: comp.id, matchId: m.matchId, scoreA: 5, scoreB: 1 });
    const known = new Set<string>([
      ...ids,
      g.barrageId,
      'poules',
      ...g.matches.map((x: any) => x.matchId),
    ]);
    // Feuilles d'une charge : identifiant connu (tireur, match, barrage, phase), nombre ou booléen
    const leaves = (v: unknown): unknown[] =>
      Array.isArray(v)
        ? v.flatMap(leaves)
        : v && typeof v === 'object'
          ? Object.values(v).flatMap(leaves)
          : [v];
    const barrageEvents = events(comp.id).filter(e => e.type.startsWith('Barrage'));
    expect(barrageEvents.map(e => e.type)).toEqual(['BarrageGenerated', 'BarrageCompleted']);
    for (const e of barrageEvents) {
      expect(e.type).toMatch(/^[A-Z][a-z]+(?:[A-Z][a-z]+)*ed$/);
      for (const leaf of leaves(e.payload)) {
        if (typeof leaf === 'string') expect(known.has(leaf)).toBe(true);
        else expect(['number', 'boolean']).toContain(typeof leaf);
      }
    }
  });

  it('relance (replace) après un retrait pendant un barrage à 3 : barrage à 2, le premier remplacé ; clos : replace refusé', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 2, ties: 'barrage' }),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const [x, y, z, a, b, c] = ids;
    const circle: Record<string, string> = { [a]: b, [b]: c, [c]: a };
    await play(
      comp.id,
      [
        [x, y, z],
        [a, b, c],
      ],
      (p, q) => {
        if (circle[p] === q) return [p, 0];
        if (circle[q] === p) return [q, 0];
        if (p === x || q === x) return [x, 0];
        return [y, 1];
      }
    );
    const at = { phase: 'poules', bar: 2 };
    const first = await call('generateBarrage', { competitionId: comp.id, at });
    expect(first.fencerIds).toHaveLength(3);
    // Sans replace : refus, un barrage est en cours
    await expect(call('generateBarrage', { competitionId: comp.id, at })).rejects.toMatchObject({
      code: 'barrage_pending',
    });
    // C se blesse : retiré, puis barrage relancé sur les ex aequo restants
    await call('withdrawFencer', { competitionId: comp.id, fencerId: c, reason: 'abandon' });
    const second = await call('generateBarrage', { competitionId: comp.id, at, replace: true });
    expect([...second.fencerIds].sort()).toEqual([a, b].sort());
    expect(second.matches).toHaveLength(1);
    expect(second.barrageId).not.toBe(first.barrageId);
    const list = session(comp.id).barrages as any[];
    expect(list).toHaveLength(1);
    expect(list[0].barrageId).toBe(second.barrageId);
    // Projection : le dernier BarrageGenerated de la coupe remplace le précédent
    expect(projectCompetition(events(comp.id)).barrages.map(b => b.barrageId)).toEqual([
      second.barrageId,
    ]);
    expect(gaps(comp.id)).toEqual([]);
    expect(
      (await call('rebuildCompetitionState', { competitionId: comp.id, dryRun: true })).repaired
    ).toEqual([]);
    // Ancien match de barrage : plus jouable
    await expect(
      call('recordScore', {
        competitionId: comp.id,
        matchId: first.matches[0].matchId,
        scoreA: 5,
        scoreB: 0,
      })
    ).rejects.toMatchObject({ code: 'match_not_found' });
    // Barrage joué : A bat B
    const m = second.matches[0];
    const aIsA = m.fencerAId === a;
    await call('recordScore', {
      competitionId: comp.id,
      matchId: m.matchId,
      scoreA: aIsA ? 5 : 2,
      scoreB: aIsA ? 2 : 5,
    });
    expect(session(comp.id).barrages[0].order).toEqual([a, b]);
    // Barrage clos : replace refusé
    await expect(
      call('generateBarrage', { competitionId: comp.id, at, replace: true })
    ).rejects.toMatchObject({ code: 'round_closed' });
    const out = await call('generateTableau', { competitionId: comp.id });
    expect(out.qualified).toBe(2);
    const generated = events(comp.id).find(e => e.type === 'TableauGenerated')!.payload as any;
    const placed = new Set(generated.matches.flatMap((s: any) => [s.fencerAId, s.fencerBId]));
    expect(placed.has(x) && placed.has(a) && !placed.has(b) && !placed.has(c)).toBe(true);
    expect(gaps(comp.id)).toEqual([]);
  });

  it('barrage ouvert devenu inutile (amendée le 2026-11-30) : relance refusée, coupe sans lui, barrage effacé de l’état et de la projection', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 3, ties: 'barrage' }),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const { groups, result } = twinPools(ids);
    await play(comp.id, groups, result);
    const [x, y, , a, b] = ids;
    const at = { phase: 'poules', bar: 3 };
    const open = await call('generateBarrage', { competitionId: comp.id, at });
    expect([...open.fencerIds].sort()).toEqual([y, b].sort());
    // B retiré : Y seul pour une place, la relance est refusée
    await call('withdrawFencer', { competitionId: comp.id, fencerId: b, reason: 'abandon' });
    await expect(
      call('generateBarrage', { competitionId: comp.id, at, replace: true })
    ).rejects.toMatchObject({ code: 'invalid_settings' });
    // La coupe passe sans barrage et efface le barrage ouvert
    const out = await call('generateTableau', { competitionId: comp.id });
    expect(out.qualified).toBe(3);
    const generated = events(comp.id).find(e => e.type === 'TableauGenerated')!.payload as any;
    const placed = new Set(generated.matches.flatMap((m: any) => [m.fencerAId, m.fencerBId]));
    expect([x, a, y].every(id => placed.has(id)) && !placed.has(b)).toBe(true);
    expect(session(comp.id).barrages).toBeUndefined();
    // Sans nouvel événement : la projection le retire au TableauGenerated
    expect(
      events(comp.id)
        .filter(e => e.type.startsWith('Barrage'))
        .map(e => e.type)
    ).toEqual(['BarrageGenerated']);
    expect(projectCompetition(events(comp.id)).barrages).toEqual([]);
    expect(gaps(comp.id)).toEqual([]);
    expect(
      (await call('rebuildCompetitionState', { competitionId: comp.id, dryRun: true })).repaired
    ).toEqual([]);
    // Score envoyé ensuite sur son match : refusé
    await expect(
      call('recordScore', {
        competitionId: comp.id,
        matchId: open.matches[0].matchId,
        scoreA: 5,
        scoreB: 0,
      })
    ).rejects.toMatchObject({ code: 'match_not_found' });
  });

  it('nouveau tirage des poules (PoolsGenerated, amendée le 2026-11-30) : barrage encore exigé gardé, devenu inutile effacé', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 3, ties: 'barrage' }),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const { groups, result } = twinPools(ids);
    await play(comp.id, groups, result);
    const open = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 3 },
    });
    // Sans retrait : Y et B toujours ex aequo pour une place, le barrage reste
    await call('generatePools', { competitionId: comp.id, replace: true });
    expect(session(comp.id).barrages.map((b: any) => b.barrageId)).toEqual([open.barrageId]);
    expect(projectCompetition(events(comp.id)).barrages.map(b => b.barrageId)).toEqual([
      open.barrageId,
    ]);
    expect(gaps(comp.id)).toEqual([]);
    // B retiré : devenu inutile, effacé au tirage suivant
    await call('withdrawFencer', { competitionId: comp.id, fencerId: ids[4], reason: 'abandon' });
    await call('generatePools', { competitionId: comp.id, replace: true });
    expect(session(comp.id).barrages).toBeUndefined();
    expect(projectCompetition(events(comp.id)).barrages).toEqual([]);
    expect(gaps(comp.id)).toEqual([]);
  });

  it('clôture du tour (PoolRoundClosed, amendée le 2026-11-30) : barrage devenu inutile effacé, un autre barrage se lance ensuite', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 5, ties: 'barrage' }),
      pools({ mode: 'fixed_count', count: 2, ties: 'barrage' }, 'poules2'),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const { groups, result } = twinPools(ids);
    await play(comp.id, groups, result);
    const [x, y, z, a, b, c] = ids;
    await call('generateBarrage', { competitionId: comp.id, at: { phase: 'poules', bar: 5 } });
    await call('withdrawFencer', { competitionId: comp.id, fencerId: c, reason: 'abandon' });
    await call('closePoolRound', { competitionId: comp.id });
    expect(session(comp.id).barrages).toBeUndefined();
    expect(projectCompetition(events(comp.id)).barrages).toEqual([]);
    expect(gaps(comp.id)).toEqual([]);
    // Tour 2 : chacun bat les deux suivants (cinq ex aequo pour deux places) ; nouveau barrage
    const ring = [x, y, z, a, b];
    await play(comp.id, [ring], (p, q) => {
      const gap = (ring.indexOf(q) - ring.indexOf(p) + 5) % 5;
      return gap <= 2 ? [p, 0] : [q, 0];
    });
    const next = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules2', bar: 1 },
    });
    expect([...next.fencerIds].sort()).toEqual([...ring].sort());
  });

  it('borne d’une entrée directe (mixte A, o.86.2) : préliminaire refusé avant le barrage, ordre gardé', async () => {
    const f = formulaV2([
      pools({ mode: 'all' }),
      tableau({ id: 'preliminaire', maxScore: 15, stopAt: 2 }),
      tableau({
        id: 'principal',
        maxScore: 15,
        entries: [{ from: 'poules', ranks: { from: 1, to: 1 }, ties: 'barrage' }],
      }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    // NOM1 et NOM4 ex aequo à la 1re place : une seule entrée directe
    const sim = await call('generateTableau', { competitionId: comp.id, dryRun: true });
    expect(sim.barrage).toMatchObject({ phase: 'poules', bar: 1, places: 1, entry: true });
    // Simulation : ex aequo de la borne marqués barrage (docs/adr/0049)
    expect(sim.tiedAtBar).toMatchObject({ rank: 1, places: 1, barrage: true });
    await expect(call('generateTableau', { competitionId: comp.id })).rejects.toMatchObject({
      code: 'barrage_pending',
    });
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 1 },
    });
    const m = g.matches[0];
    const aIsNom4 = m.fencerAId === ids[3];
    await call('recordScore', {
      competitionId: comp.id,
      matchId: m.matchId,
      scoreA: aIsNom4 ? 5 : 2,
      scoreB: aIsNom4 ? 2 : 5,
    });
    await call('generateTableau', { competitionId: comp.id });
    const prelim = events(comp.id).find(e => e.type === 'TableauGenerated')!.payload as any;
    const inPrelim = new Set(prelim.matches.flatMap((s: any) => [s.fencerAId, s.fencerBId]));
    // NOM4 gagne : entrée directe, hors du préliminaire ; NOM1 le joue
    expect(inPrelim.has(ids[3])).toBe(false);
    expect(inPrelim.has(ids[0])).toBe(true);
    // Barrage d'une borne d'entrée : gardé, la plage est relue au tableau suivant
    expect(session(comp.id).barrages[0].order[0]).toBe(ids[3]);
    expect(gaps(comp.id)).toEqual([]);
  });

  it('refus : aucun barrage en attente ; formule d’équipe ; MCP generate_barrage', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 3, ties: 'barrage' }),
      tableau({ maxScore: 15 }),
    ]);
    const { comp } = competition(f);
    await expect(
      call('generateBarrage', { competitionId: comp.id, at: { phase: 'poules', bar: 3 } })
    ).rejects.toMatchObject({ code: 'invalid_settings' });
    expect(CONTRACT_MCP_TOOLS.write.some(t => t.name === 'generate_barrage')).toBe(true);
    const team = competition(f, 0, true);
    await expect(
      call('generateBarrage', { competitionId: team.comp.id, at: { phase: 'poules', bar: 3 } })
    ).rejects.toMatchObject({ code: 'unsupported_format' });
  });

  it('tablettes : la poule de barrage part au serveur distant, matchs marqués, 5 touches', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 3, ties: 'barrage' }),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    const assignPools = vi.fn();
    ctx.remote = {
      stop: () => undefined,
      settingsChanged: () => undefined,
      admin: { server: () => ({ assignPools }) } as never,
    };
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 3 },
    });
    const [[sent]] = assignPools.mock.calls as any;
    expect(sent).toHaveLength(1);
    expect(sent[0].poolId).toBe(g.barrageId);
    expect(sent[0].matches[0]).toMatchObject({ barrageId: g.barrageId, maxScore: 5 });
    // Durée : celle des matchs du tour de poules coupé
    const timer = (f.phases[0] as { timerSeconds: number }).timerSeconds;
    expect(g.timerSeconds).toBe(timer);
    expect(sent[0].matches[0].timerSeconds).toBe(timer);
    expect(session(comp.id).barrages[0].timerSeconds).toBe(timer);
  });

  it('sans « barrage » : épreuve rejouée comme avant (tous les ex aequo passent)', async () => {
    const f = formulaV2([pools({ mode: 'fixed_count', count: 3 }), tableau({ maxScore: 15 })]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    const out = await call('generateTableau', { competitionId: comp.id });
    expect(out.qualified).toBe(4);
    expect(out.barrage).toBeNull();
    expect(events(comp.id).some(e => e.type === 'BarrageGenerated')).toBe(false);
    const ranking = session(comp.id).overallRanking as PoolRanking[];
    expect(ranking.length).toBe(6);
  });
  it('entrée à la borne réglée « initial_ranking » : ex aequo départagés par le rang d’entrée, sans barrage', async () => {
    const f = formulaV2([
      pools({ mode: 'all' }),
      tableau({ id: 'preliminaire', maxScore: 15, stopAt: 2 }),
      tableau({
        id: 'principal',
        maxScore: 15,
        entries: [{ from: 'poules', ranks: { from: 1, to: 1 }, ties: 'initial_ranking' }],
      }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    // NOM1 (rang 1) et NOM4 (rang 4) ex aequo : NOM1 entre directement
    const out = await call('generateTableau', { competitionId: comp.id });
    expect(out.barrage).toBeNull();
    const prelim = events(comp.id).find(e => e.type === 'TableauGenerated')!.payload as any;
    const inPrelim = new Set(prelim.matches.flatMap((s: any) => [s.fencerAId, s.fencerBId]));
    expect(inPrelim.has(ids[0])).toBe(false);
    expect(inPrelim.has(ids[3])).toBe(true);
    expect(events(comp.id).some(e => e.type === 'BarrageGenerated')).toBe(false);
  });

  it('tableau composé par l’écran après le barrage : coupe avec l’ordre du barrage acceptée, coupe sans lui refusée (ADR-0040, même fonction et mêmes entrées)', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 3, ties: 'barrage' }),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    // NOM2 et NOM5 ex aequo à la 3e place pour une place : barrage, NOM5 gagne
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 3 },
    });
    const m = g.matches[0];
    const aIsNom5 = m.fencerAId === ids[4];
    await call('recordScore', {
      competitionId: comp.id,
      matchId: m.matchId,
      scoreA: aIsNom5 ? 5 : 3,
      scoreB: aIsNom5 ? 3 : 5,
    });
    const s = session(comp.id);
    const overall = s.overallRanking as PoolRanking[];
    // Même calcul que l'écran (useScreenTableauRanking) : tableauRankingOfScreen
    const screen = (barrageOrder?: string[]) =>
      tableauComposition(
        planTableau(
          tableauRankingOfScreen(
            overall,
            s.pools,
            {
              poolWinnersOnly: false,
              customFormula: undefined,
              postPoolSplitCriteria: undefined,
              activeSplitGroup: null,
              splitOffCompetitionIds: undefined,
              tableauQualification: tableauQualificationOf(f),
              barrageOrder,
            },
            []
          ),
          { playAllPositions: false, thirdPlaceMatch: false }
        ).matches
      );
    const order = closedBarrageOrder(barragesStateOf(s), 'poules');
    expect(order?.[0]).toBe(ids[4]);
    // Sans l'ordre du barrage : les deux ex aequo placés, refus
    await expect(
      call('generateTableau', { competitionId: comp.id, composition: screen(undefined) })
    ).rejects.toMatchObject({ code: 'invalid_composition' });
    // Avec l'ordre du barrage (écran) : NOM5 qualifié, NOM2 éliminé
    const out = await call('generateTableau', {
      competitionId: comp.id,
      composition: screen(order),
    });
    expect(out.qualified).toBe(3);
    const generated = events(comp.id).find(e => e.type === 'TableauGenerated')!.payload as any;
    const placed = new Set(generated.matches.flatMap((x: any) => [x.fencerAId, x.fencerBId]));
    expect(placed.has(ids[4])).toBe(true);
    expect(placed.has(ids[1])).toBe(false);
    expect(gaps(comp.id)).toEqual([]);
  });

  it('borne d’une entrée sans « ties », ex aequo à cheval : coupe par position, inchangée', async () => {
    const f = formulaV2([
      pools({ mode: 'all' }),
      tableau({ id: 'preliminaire', maxScore: 15, stopAt: 2 }),
      tableau({
        id: 'principal',
        maxScore: 15,
        entries: [{ from: 'poules', ranks: { from: 1, to: 1 } }],
      }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    // NOM1 et NOM4 ex aequo à la 1re place : le premier dans l'ordre du classement entre
    const overall = (session(comp.id).overallRanking as PoolRanking[]).filter(r => r.rank === 1);
    expect(overall.map(r => r.fencer.id).sort()).toEqual([ids[0], ids[3]].sort());
    const first = overall[0].fencer.id;
    const other = overall[1].fencer.id;
    const sim = await call('generateTableau', { competitionId: comp.id, dryRun: true });
    expect(sim.barrage).toBeNull();
    await call('generateTableau', { competitionId: comp.id });
    const prelim = events(comp.id).find(e => e.type === 'TableauGenerated')!.payload as any;
    const inPrelim = new Set(prelim.matches.flatMap((x: any) => [x.fencerAId, x.fencerBId]));
    expect(inPrelim.has(first)).toBe(false);
    expect(inPrelim.has(other)).toBe(true);
    expect(events(comp.id).some(e => e.type === 'BarrageGenerated')).toBe(false);
  });

  it('borne d’une entrée en barrage, 3 ex aequo : poule de barrage tous contre tous, ordre appliqué à l’entrée', async () => {
    const f = formulaV2([
      pools({ mode: 'all' }),
      tableau({ id: 'preliminaire', maxScore: 15, stopAt: 2 }),
      tableau({
        id: 'principal',
        maxScore: 15,
        entries: [{ from: 'poules', ranks: { from: 1, to: 2 }, ties: 'barrage' }],
      }),
    ]);
    const { comp, ids } = competition(f);
    const [a, b, c, x, y, z] = ids;
    // Poule 1 : cercle A > B > C > A (5-0) ; poule 2 : X bat Y et Z (5-0), Y bat Z 5-1
    const circle: Record<string, string> = { [a]: b, [b]: c, [c]: a };
    await play(
      comp.id,
      [
        [a, b, c],
        [x, y, z],
      ],
      (p, q) => {
        if (circle[p] === q) return [p, 0];
        if (circle[q] === p) return [q, 0];
        if (p === x || q === x) return [x, 0];
        return [y, 1];
      }
    );
    // X 1er ; A, B, C ex aequo à la 2e place pour une place
    const sim = await call('generateTableau', { competitionId: comp.id, dryRun: true });
    expect(sim.barrage).toMatchObject({ phase: 'poules', bar: 2, places: 1, entry: true });
    expect([...sim.barrage.fencerIds].sort()).toEqual([a, b, c].sort());
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 2 },
    });
    expect(g.matches).toHaveLength(3);
    // Barrage : B bat A et C ; A bat C → B, A, C
    const winner = (p: string, q: string) => (p === b || q === b ? b : p === a || q === a ? a : c);
    for (const m of g.matches) {
      const w = winner(m.fencerAId, m.fencerBId);
      await call('recordScore', {
        competitionId: comp.id,
        matchId: m.matchId,
        scoreA: w === m.fencerAId ? 5 : 2,
        scoreB: w === m.fencerAId ? 2 : 5,
      });
    }
    expect(session(comp.id).barrages[0].order).toEqual([b, a, c]);
    await call('generateTableau', { competitionId: comp.id });
    const prelim = events(comp.id).find(e => e.type === 'TableauGenerated')!.payload as any;
    const inPrelim = new Set(prelim.matches.flatMap((x2: any) => [x2.fencerAId, x2.fencerBId]));
    // X et B entrent directement ; A et C jouent le préliminaire
    expect(inPrelim.has(x)).toBe(false);
    expect(inPrelim.has(b)).toBe(false);
    expect(inPrelim.has(a) && inPrelim.has(c)).toBe(true);
    expect(gaps(comp.id)).toEqual([]);
  });

  it('« barrage » réglé et coupe nette : ni barrage, ni refus', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 4, ties: 'barrage' }),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    // Rangs 1, 1, 3, 3, 5, 5 : 4 qualifiés sans ex aequo à la barre
    const sim = await call('generateTableau', { competitionId: comp.id, dryRun: true });
    expect(sim.tiedAtBar).toBeNull();
    expect(sim.barrage).toBeNull();
    const out = await call('generateTableau', { competitionId: comp.id });
    expect(out.qualified).toBe(4);
    expect(events(comp.id).some(e => e.type === 'BarrageGenerated')).toBe(false);
  });

  it('match de barrage : abandon, forfait, exclusion refusés (unsupported_format)', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 3, ties: 'barrage' }),
      tableau({ maxScore: 15 }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 3 },
    });
    const m = g.matches[0];
    for (const specialStatus of ['abandon', 'forfait', 'exclusion'])
      await expect(
        call('recordScore', {
          competitionId: comp.id,
          matchId: m.matchId,
          scoreA: 0,
          scoreB: 0,
          specialStatus,
          fencerId: m.fencerAId,
        })
      ).rejects.toMatchObject({ code: 'unsupported_format' });
    expect(
      events(comp.id).some(e => e.type === 'ScoreRecorded' && (e.payload as any).barrageId)
    ).toBe(false);
  });

  it('mixte A : l’ordre du barrage sert au tableau principal après le préliminaire et à un nouveau tirage ; plus de réouverture', async () => {
    const f = formulaV2([
      pools({ mode: 'all' }),
      tableau({ id: 'preliminaire', maxScore: 15, stopAt: 2 }),
      tableau({
        id: 'principal',
        maxScore: 15,
        entries: [{ from: 'poules', ranks: { from: 1, to: 1 }, ties: 'barrage' }],
      }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 1 },
    });
    const m = g.matches[0];
    const aIsNom4 = m.fencerAId === ids[3];
    await call('recordScore', {
      competitionId: comp.id,
      matchId: m.matchId,
      scoreA: aIsNom4 ? 5 : 2,
      scoreB: aIsNom4 ? 2 : 5,
    });
    // Tirage du préliminaire (sans les exemptés) : premier tirage après BarrageCompleted, le
    // barrage d'entrée est figé (docs/adr/0049, amendée le 2026-11-29)
    await call('generateTableau', { competitionId: comp.id });
    expect(session(comp.id).barrages[0].applied).toBe(true);
    // Coupe appliquée : le barrage ne se rouvre plus
    await expect(
      call('clearScore', { competitionId: comp.id, matchId: m.matchId })
    ).rejects.toMatchObject({ code: 'round_closed' });
    // Préliminaire joué jusqu'à 2 restants, clos, puis tableau principal
    for (let guard = 0; guard < 20; guard++) {
      const ready = (session(comp.id).tableauMatches as TableauMatch[]).filter(
        x => x.fencerA && x.fencerB && !x.winner && !x.isBye && x.round > 2
      );
      if (ready.length === 0) break;
      for (const x of ready)
        await call('recordScore', { competitionId: comp.id, matchId: x.id, scoreA: 15, scoreB: 9 });
    }
    await call('closeTableauStage', { competitionId: comp.id });
    // Entrée directe du tableau principal : rang d'entrée 1, avant les restants du préliminaire
    const seedOne = () => {
      const ms = session(comp.id).tableauMatches as TableauMatch[];
      const first = Math.max(...ms.map(x => x.round));
      for (const x of ms.filter(y => y.round === first)) {
        if (x.seedA === 1) return x.fencerA?.id;
        if (x.seedB === 1) return x.fencerB?.id;
      }
      return undefined;
    };
    await call('generateTableau', { competitionId: comp.id });
    expect(seedOne()).toBe(ids[3]);
    // Nouveau tirage du tableau principal : même entrée directe
    await call('generateTableau', { competitionId: comp.id, replace: true });
    expect(seedOne()).toBe(ids[3]);
    expect(session(comp.id).barrages[0].order[0]).toBe(ids[3]);
    expect(gaps(comp.id)).toEqual([]);
    // Cache perdu : rebuildCompetitionState reconstruit les barrages d'après le journal
    const { barrages: _lost, ...rest } = session(comp.id);
    db.saveSessionState(comp.id, rest as never);
    const rebuilt = await call('rebuildCompetitionState', { competitionId: comp.id });
    expect(rebuilt.repaired.some((x: any) => x.kind === 'barrage')).toBe(true);
    expect(session(comp.id).barrages).toHaveLength(1);
    expect(session(comp.id).barrages[0]).toMatchObject({ entry: true, applied: true });
    expect(session(comp.id).barrages[0].order[0]).toBe(ids[3]);
    await expect(
      call('clearScore', { competitionId: comp.id, matchId: m.matchId })
    ).rejects.toMatchObject({ code: 'round_closed' });
    expect(
      (await call('rebuildCompetitionState', { competitionId: comp.id, dryRun: true })).divergences
    ).toEqual([]);
  });

  it('borne calculée d’une entrée qui complète l’effectif (fill, docs/adr/0082) : barrage d’entrée reconstruit d’après le journal', async () => {
    // principal : 2 restants du préliminaire + 1 place complétée (cible 3) = la 1re place des poules
    const f = formulaV2([
      pools({ mode: 'all' }),
      tableau({ id: 'preliminaire', maxScore: 15, stopAt: 2 }),
      tableau({
        id: 'principal',
        maxScore: 15,
        target: 3,
        entries: [{ from: 'poules', ranks: { from: 1, fill: true }, ties: 'barrage' }],
      }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    // NOM1 et NOM4 ex aequo à la 1re place, une seule place : barrage d'entrée en attente
    const sim = await call('generateTableau', { competitionId: comp.id, dryRun: true });
    expect(sim.barrage).toMatchObject({ phase: 'poules', bar: 1, places: 1, entry: true });
    await expect(call('generateTableau', { competitionId: comp.id })).rejects.toMatchObject({
      code: 'barrage_pending',
    });
    const g = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 1 },
    });
    const m = g.matches[0];
    const aIsNom4 = m.fencerAId === ids[3];
    await call('recordScore', {
      competitionId: comp.id,
      matchId: m.matchId,
      scoreA: aIsNom4 ? 5 : 2,
      scoreB: aIsNom4 ? 2 : 5,
    });
    await call('generateTableau', { competitionId: comp.id });
    const prelim = events(comp.id).find(e => e.type === 'TableauGenerated')!.payload as any;
    const inPrelim = new Set(prelim.matches.flatMap((s: any) => [s.fencerAId, s.fencerBId]));
    // NOM4 gagne le barrage : entrée directe du principal, hors du préliminaire
    expect(inPrelim.has(ids[3])).toBe(false);
    expect(inPrelim.has(ids[0])).toBe(true);
    expect(session(comp.id).barrages[0]).toMatchObject({ entry: true, applied: true });
    // Cache perdu : le barrage de la borne calculée est gardé comme barrage d'entrée, pas effacé
    // comme barrage de coupe de qualification appliqué
    const { barrages: _lost, ...rest } = session(comp.id);
    db.saveSessionState(comp.id, rest as never);
    await call('rebuildCompetitionState', { competitionId: comp.id });
    expect(session(comp.id).barrages).toHaveLength(1);
    expect(session(comp.id).barrages[0]).toMatchObject({ entry: true, applied: true });
    expect(session(comp.id).barrages[0].order[0]).toBe(ids[3]);
    expect(gaps(comp.id)).toEqual([]);
  });

  it('entrée fill et coupe de la même source en barrage : le barrage de coupe n’est pas pris pour un barrage d’entrée (docs/adr/0082)', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 3, ties: 'barrage' }),
      tableau({ id: 'preliminaire', maxScore: 15, stopAt: 2 }),
      tableau({
        id: 'principal',
        maxScore: 15,
        target: 3,
        entries: [{ from: 'poules', ranks: { from: 1, fill: true }, ties: 'barrage' }],
      }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    // Borne fill : 3 − 2 restants du tableau arrêté = 1 place ; NOM1 et NOM4 ex aequo à la 1re
    const entry = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 1 },
    });
    const em = entry.matches[0];
    const aIsNom4 = em.fencerAId === ids[3];
    await call('recordScore', {
      competitionId: comp.id,
      matchId: em.matchId,
      scoreA: aIsNom4 ? 5 : 2,
      scoreB: aIsNom4 ? 2 : 5,
    });
    // Coupe de qualification à 3 : ex aequo au rang 3, au-delà de la borne fill (1)
    const pending = (await call('generateTableau', { competitionId: comp.id, dryRun: true }))
      .barrage;
    expect(pending).toMatchObject({ phase: 'poules', bar: 3 });
    expect(pending.entry).toBeFalsy();
    const cut = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: pending.phase, bar: pending.bar },
    });
    for (const [i, x] of cut.matches.entries())
      await call('recordScore', {
        competitionId: comp.id,
        matchId: x.matchId,
        scoreA: 5,
        scoreB: i,
      });
    await call('generateTableau', { competitionId: comp.id });
    // Cache perdu : reconstruit d'après le journal, seul le barrage de la borne fill est gardé
    const { barrages: _lost, ...rest } = session(comp.id);
    db.saveSessionState(comp.id, rest as never);
    await call('rebuildCompetitionState', { competitionId: comp.id });
    const kept = session(comp.id).barrages;
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ barrageId: entry.barrageId, entry: true, applied: true });
    expect(gaps(comp.id)).toEqual([]);
  });

  it('deux barrages : un seul en cours ; la borne d’entrée close reste à côté du barrage de coupe', async () => {
    const f = formulaV2([
      pools({ mode: 'fixed_count', count: 3, ties: 'barrage' }),
      tableau({ id: 'preliminaire', maxScore: 15, stopAt: 2 }),
      tableau({
        id: 'principal',
        maxScore: 15,
        entries: [{ from: 'poules', ranks: { from: 1, to: 1 }, ties: 'barrage' }],
      }),
    ]);
    const { comp, ids } = competition(f);
    const t = twinPools(ids);
    await play(comp.id, t.groups, t.result);
    // Borne d'entrée : NOM1 et NOM4 ex aequo à la 1re place
    const entry = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: 'poules', bar: 1 },
    });
    // Un seul barrage en cours : la coupe attend
    const sim = await call('generateTableau', { competitionId: comp.id, dryRun: true });
    expect(sim.barrage).toBeTruthy();
    expect(sim.barrage.entry).toBeFalsy();
    const cutAt = { phase: 'poules', bar: sim.barrage.bar };
    expect(cutAt.bar).not.toBe(1);
    await expect(
      call('generateBarrage', { competitionId: comp.id, at: cutAt })
    ).rejects.toMatchObject({ code: 'barrage_pending' });
    const em = entry.matches[0];
    const aIsNom4 = em.fencerAId === ids[3];
    await call('recordScore', {
      competitionId: comp.id,
      matchId: em.matchId,
      scoreA: aIsNom4 ? 5 : 2,
      scoreB: aIsNom4 ? 2 : 5,
    });
    // Second barrage : celui de la coupe de qualification, à côté du barrage d'entrée clos
    const pending = (await call('generateTableau', { competitionId: comp.id, dryRun: true }))
      .barrage;
    expect(pending).toBeTruthy();
    expect(pending.entry).toBeFalsy();
    const cut = await call('generateBarrage', {
      competitionId: comp.id,
      at: { phase: pending.phase, bar: pending.bar },
    });
    expect(session(comp.id).barrages).toHaveLength(2);
    for (const [i, x] of cut.matches.entries())
      await call('recordScore', {
        competitionId: comp.id,
        matchId: x.matchId,
        scoreA: 5,
        scoreB: i,
      });
    await call('generateTableau', { competitionId: comp.id });
    // Coupe appliquée : barrage de coupe effacé, barrage d'entrée gardé (appliqué)
    const left = session(comp.id).barrages;
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ barrageId: entry.barrageId, entry: true, applied: true });
    const prelim = events(comp.id).find(e => e.type === 'TableauGenerated')!.payload as any;
    const inPrelim = new Set(prelim.matches.flatMap((s: any) => [s.fencerAId, s.fencerBId]));
    expect(inPrelim.has(ids[3])).toBe(false);
    expect(gaps(comp.id)).toEqual([]);
    expect(
      (await call('rebuildCompetitionState', { competitionId: comp.id, dryRun: true })).divergences
    ).toEqual([]);
  });
});
