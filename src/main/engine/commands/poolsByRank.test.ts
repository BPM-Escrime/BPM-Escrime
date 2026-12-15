/**
 * Poules de niveau au 2ᵉ tour (docs/adr/0080, #2798) : répartition « byRank » du tour de
 * poules, une poule par bloc de rangs consécutifs, sans séparation ; réglage par
 * updateCompetitionFormula (écran, MCP), refus au premier tour, classement du tour inchangé.
 * Par le contrat (invoke), base SQLite réelle.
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
  type Pool,
  type PoolRanking,
} from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import {
  flatSettingsOf,
  type FormulaV2,
  type PoolRoundPhase,
  type TableauPhase,
} from '../../../shared/domain/formula/formulaV2';
import { cumulativeRanking } from '../../../shared/domain/pools/roundSeeding';
import { computeOverallRankingFor } from '../../../shared/utils/poolOrchestration';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { CONTRACT_MCP_TOOLS } from '../api/mcpAdapter';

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
const session = (id: string) => db.getSessionState(id) as Record<string, any>;

const weapon = Weapon.EPEE;
const base = buildDefaultCompetitionSettings({
  weapon,
  category: Category.SENIOR,
}) as CompetitionSettings;

const pool = (id: string, patch: Partial<PoolRoundPhase> = {}): PoolRoundPhase => ({
  kind: 'pool',
  id,
  sizeMin: 5,
  sizeMax: 7,
  maxScore: 5,
  timerSeconds: 180,
  qualification: { mode: 'all' },
  seeding: 'previous_round',
  boutOrder: 'fie',
  ...patch,
});
const tableau = (id: string): TableauPhase => ({
  kind: 'tableau',
  id,
  maxScore: 15,
  timerSeconds: 540,
  thirdPlace: false,
  allPlaces: false,
});
const formula = (...phases: FormulaV2['phases']): FormulaV2 => ({
  version: 2,
  phases,
  general: {},
});

/** Épreuve de `count` tireurs pointés, rang d'entrée 1 à `count`, deux clubs en alternance */
function competition(f: FormulaV2, count: number) {
  const comp = db.createCompetition({
    title: 'Poules de niveau',
    date: new Date('2026-12-15'),
    weapon,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: { ...base, ...flatSettingsOf(f), formula: f } as never,
  });
  for (let i = 0; i < count; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${String(i + 1).padStart(3, '0')}`,
      firstName: `P${i + 1}`,
      gender: Gender.MALE,
      // Deux clubs seulement : un serpentin séparé par club déplacerait des tireurs
      club: `Club${i % 2}`,
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

const entryRank = (id: string) => Number(db.getFencer(id)!.lastName.slice(3));
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Joue les poules du tour : la plus petite clé (rang d'entrée par défaut) gagne, score du
 * perdant varié
 */
async function playPools(competitionId: string, key: (rank: number) => number = r => r) {
  for (const p of session(competitionId).pools as Pool[]) {
    for (const m of p.matches) {
      const a = entryRank(m.fencerA!.id);
      const b = entryRank(m.fencerB!.id);
      const aWins = key(a) < key(b);
      const loser = (a + b) % m.maxScore;
      await call('recordScore', {
        competitionId,
        matchId: m.id,
        scoreA: aWins ? m.maxScore : loser,
        scoreB: aWins ? loser : m.maxScore,
      });
    }
  }
}

type Drawn = { number: number; fencers: Array<{ id: string; ranking: number | null }> };
/** Places de l'ordre du tour (1 = première) de chaque poule, poule après poule */
const placesByPool = (res: { pools: Drawn[] }) =>
  [...res.pools]
    .sort((a, b) => a.number - b.number)
    .map(p => p.fencers.map(f => f.ranking!).sort((x, y) => x - y));
/** Identifiants de chaque poule de la session, poule après poule */
const sessionPools = (competitionId: string) =>
  [...(session(competitionId).pools as Pool[])]
    .sort((a, b) => a.number - b.number)
    .map(p => p.fencers.map(f => f.id).sort());

/** Ordre du tour : identifiants par place (`ranking` du tirage) */
const seedOrder = (res: { pools: Drawn[] }) =>
  res.pools
    .flatMap(p => p.fencers)
    .sort((a, b) => a.ranking! - b.ranking!)
    .map(f => f.id);

/** Deux tours : 12 tireurs, 10 qualifiés ; tour 2 en poules de 3 ou 4, par rang */
const twoRounds = () =>
  formula(
    pool('t1', { sizeMin: 6, sizeMax: 6, qualification: { mode: 'fixed_count', count: 10 } }),
    pool('t2', { sizeMin: 3, sizeMax: 4, distribution: 'byRank' }),
    tableau('t')
  );

/** Tour 1 joué (le meilleur rang d'entrée gagne) et clos */
async function closeFirstRound(f: FormulaV2 = twoRounds(), count = 12) {
  const comp = competition(f, count);
  await call('generatePools', { competitionId: comp.id, poolCount: 2 });
  await playPools(comp.id);
  await call('closePoolRound', { competitionId: comp.id });
  return comp;
}

d('poules de niveau au 2ᵉ tour (docs/adr/0080)', () => {
  it('une poule par bloc de rangs consécutifs, meilleurs en poule 1, plus grandes en tête', async () => {
    const comp = await closeFirstRound();
    const res = await call('generatePools', { competitionId: comp.id });
    expect(res).toMatchObject({ round: 2, fencerCount: 10, poolCount: 3 });
    // 10 tireurs en 3 poules : 4 (places 1–4), 3 (5–7), 3 (8–10)
    expect(placesByPool(res)).toEqual([range(1, 4), range(5, 7), range(8, 10)]);
    // Ordre du tour : classement du tour 1 (le meilleur rang d'entrée a tout gagné)
    const history = session(comp.id).poolHistory as Pool[][];
    const ranking = new Map(
      computeOverallRankingFor(history[0], false).map(r => [r.fencer.id, r.rank] as const)
    );
    const order = seedOrder(res);
    for (let i = 1; i < order.length; i++) {
      expect(ranking.get(order[i])!).toBeGreaterThanOrEqual(ranking.get(order[i - 1])!);
    }
    // Poules de la session : les mêmes blocs
    expect(sessionPools(comp.id)).toEqual([
      order.slice(0, 4).sort(),
      order.slice(4, 7).sort(),
      order.slice(7, 10).sort(),
    ]);
  });

  it('serpentin (sans réglage) : poules mêlées, pas de blocs', async () => {
    const f = twoRounds();
    const serp = formula(
      f.phases[0],
      { ...(f.phases[1] as PoolRoundPhase), distribution: undefined },
      f.phases[2]
    );
    const comp = await closeFirstRound(serp);
    const res = await call('generatePools', { competitionId: comp.id });
    expect(placesByPool(res)).not.toEqual([range(1, 4), range(5, 7), range(8, 10)]);
  });

  it('séparation reçue ignorée ; préparation enregistrée : classement seul (ADR-0066)', async () => {
    const comp = await closeFirstRound();
    const res = await call('generatePools', {
      competitionId: comp.id,
      separation: ['byClub', 'byRegion', 'byNation'],
    });
    expect(placesByPool(res)).toEqual([range(1, 4), range(5, 7), range(8, 10)]);
    const expected = [
      { key: 'byRanking', enabled: true },
      { key: 'byClub', enabled: false },
      { key: 'byRegion', enabled: false },
      { key: 'byNation', enabled: false },
    ];
    expect(session(comp.id).poolPreparation.separation).toEqual(expected);
    const all = db.eventLog.getSince(comp.id).filter(e => e.type === 'PoolsGenerated');
    const generated = all[all.length - 1];
    expect((generated.payload as any).preparation.separation).toEqual(expected);
  });

  it('entrées directes en tête : la poule 1 réunit les entrants directs (ADR-0048)', async () => {
    const f = formula(
      pool('t1', { sizeMin: 5, sizeMax: 5, qualification: { mode: 'fixed_count', count: 6 } }),
      pool('t2', {
        sizeMin: 3,
        sizeMax: 3,
        distribution: 'byRank',
        entries: [{ from: 'initial', ranks: { from: 1, to: 3 } }],
      }),
      tableau('t')
    );
    const comp = await closeFirstRound(f, 13);
    const res = await call('generatePools', { competitionId: comp.id });
    expect(res).toMatchObject({ round: 2, fencerCount: 9, poolCount: 3 });
    expect(placesByPool(res)).toEqual([range(1, 3), range(4, 6), range(7, 9)]);
    const first = sessionPools(comp.id)[0]
      .map(entryRank)
      .sort((a, b) => a - b);
    expect(first).toEqual([1, 2, 3]);
  });

  it('3ᵉ tour « cumulative » : blocs pris dans le classement cumulé (ADR-0036 Q4)', async () => {
    const f = formula(
      pool('t1', { sizeMin: 6, sizeMax: 6, qualification: { mode: 'fixed_count', count: 8 } }),
      pool('t2', { sizeMin: 4, sizeMax: 4, qualification: { mode: 'fixed_count', count: 6 } }),
      pool('t3', { sizeMin: 3, sizeMax: 3, seeding: 'cumulative', distribution: 'byRank' }),
      tableau('t')
    );
    // Tour 1 à l'envers, tour 2 sur une autre clé : le cumul diffère du tour 2 seul
    const comp = competition(f, 12);
    await call('generatePools', { competitionId: comp.id, poolCount: 2 });
    await playPools(comp.id, r => -r);
    await call('closePoolRound', { competitionId: comp.id });
    await call('generatePools', { competitionId: comp.id });
    await playPools(comp.id, r => (r % 3) * 20 + r);
    await call('closePoolRound', { competitionId: comp.id });
    const history = session(comp.id).poolHistory as Pool[][];
    const rankIn = (rows: PoolRanking[]) => new Map(rows.map(r => [r.fencer.id, r.rank] as const));
    const cumulative = rankIn(cumulativeRanking(history.slice(0, -1), history[1], false));
    const lastOnly = rankIn(computeOverallRankingFor(history[1], false));
    const res = await call('generatePools', { competitionId: comp.id });
    expect(res).toMatchObject({ round: 3, fencerCount: 6, poolCount: 2 });
    expect(placesByPool(res)).toEqual([range(1, 3), range(4, 6)]);
    const order = seedOrder(res);
    const sorted = (ranks: Map<string, number>) =>
      order.every((id, i) => i === 0 || ranks.get(id)! >= ranks.get(order[i - 1])!);
    // Ordre du tour : classement cumulé, pas le tour 2 seul
    expect(sorted(cumulative)).toBe(true);
    expect(sorted(lastOnly)).toBe(false);
    expect(sessionPools(comp.id)).toEqual([order.slice(0, 3).sort(), order.slice(3).sort()]);
  });

  it('classement du tour : calcul habituel sur tous les tireurs du tour', async () => {
    const comp = await closeFirstRound();
    await call('generatePools', { competitionId: comp.id });
    await playPools(comp.id);
    const pools = session(comp.id).pools as Pool[];
    const expected = new Map(
      computeOverallRankingFor(pools, false).map(r => [r.fencer.id, r.rank] as const)
    );
    const drawn = new Set(pools.flatMap(p => p.fencers.map(f => f.id)));
    const overall = (session(comp.id).overallRanking as PoolRanking[]).filter(r =>
      drawn.has(r.fencer.id)
    );
    expect(overall).toHaveLength(10);
    for (const r of overall) expect(r.rank).toBe(expected.get(r.fencer.id));
    // Conséquence assumée : le premier de la dernière poule (tout gagné) devance le dernier de
    // la poule 1
    const byNumber = [...pools].sort((a, b) => a.number - b.number);
    const best = (p: Pool) => p.fencers.map(f => f.id).sort((a, b) => entryRank(a) - entryRank(b));
    const weakWinner = best(byNumber[2])[0];
    const strong = best(byNumber[0]);
    const strongLast = strong[strong.length - 1];
    expect(expected.get(weakWinner)!).toBeLessThan(expected.get(strongLast)!);
  });
});

d('réglage par la formule (docs/adr/0080)', () => {
  it('updateCompetitionFormula : byRank au 2ᵉ tour, null le retire ; refusé au premier tour', async () => {
    const f = formula(
      pool('t1', { qualification: { mode: 'fixed_count', count: 10 } }),
      pool('t2'),
      tableau('t')
    );
    const comp = competition(f, 12);
    const set = (phase: string, distribution: unknown) =>
      call('updateCompetitionFormula', {
        competitionId: comp.id,
        operations: [{ op: 'setPhase', phase, settings: { distribution } }],
      });
    const stored = () => db.getCompetition(comp.id)!.settings!.formula as FormulaV2;
    await set('pool-1', 'byRank');
    expect((stored().phases[1] as PoolRoundPhase).distribution).toBe('byRank');
    await set('pool-1', null);
    expect((stored().phases[1] as PoolRoundPhase).distribution).toBeUndefined();
    await expect(set('pool-0', 'byRank')).rejects.toMatchObject({
      code: 'invalid_settings',
      message: expect.stringMatching(/\[pool-0\].*premier tour/),
    });
    await expect(set('pool-1', 'bogus')).rejects.toMatchObject({ code: 'invalid_settings' });
    expect((stored().phases[0] as PoolRoundPhase).distribution).toBeUndefined();
  });

  it('outil MCP update_competition_formula : byRank décrit', () => {
    const tool = CONTRACT_MCP_TOOLS.write.find(t => t.name === 'update_competition_formula');
    expect(tool?.description).toMatch(/serpentine \| byLevel \| byRank/);
    expect(tool?.description).toMatch(/docs\/adr\/0080/);
  });
});
