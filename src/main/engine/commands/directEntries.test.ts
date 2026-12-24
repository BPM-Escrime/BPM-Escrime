/**
 * Entrées directes, effectif cible et tableau qui suit un tableau arrêté pilotés par le moteur
 * (docs/adr/0048 ; ADR-0042 amendée) : formule mixte A de la FIE, entrées échelonnées aux tours
 * 2 et 3, nationale réunie selon la qualificative, effectif cible, classement final, journal.
 * Par le contrat (invoke), base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import {
  Category,
  CompetitionSettings,
  FencerStatus,
  Gender,
  MatchStatus,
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
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import {
  planTableau,
  tableauEmplacements,
} from '../../../shared/domain/tableau/tableauCalculations';
import { drawnEntryRanking, phaseEntrants } from '../../../shared/domain/formula/directEntries';
import { entrySeeds } from '../../../shared/domain/tableau/tableauStage';
import { getAdvancementCount } from '../../../shared/domain/formula/customFormulaSettings';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import { compareWithState, stateView } from '../../../shared/domain/journal/compareWithState';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { resultsData } from './sport';
import { sessionEntryContext } from './directEntries';
import { initialEntryOrder, poolEntryOrder } from '../../../shared/domain/formula/directEntries';
import { mulberry32 } from '../../../shared/domain/tableau/tableauDraw';
import { buildPools } from '../../../shared/domain/pools/poolOrchestration';
import { CONTRACT_MCP_TOOLS } from '../api/mcpAdapter';
import { FFE_EPEE_2025_2026 } from '../../../shared/domain/formula/presets/ffe-2025-2026-epee';
import { competitionResultsXml, exportResults } from './exportResults';
import { handleMcpMessage } from '../../mcp/mcpServer';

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

const weapon = Weapon.FOIL;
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
const tableau = (id: string, patch: Partial<TableauPhase> = {}): TableauPhase => ({
  kind: 'tableau',
  id,
  maxScore: 15,
  timerSeconds: 540,
  thirdPlace: false,
  allPlaces: false,
  ...patch,
});
const formula = (...phases: FormulaV2['phases']): FormulaV2 => ({
  version: 2,
  phases,
  general: {},
});

/** FIE, formule mixte A (o.83 à o.88) */
const fieMixedA = () =>
  formula(
    pool('poules', { qualification: { mode: 'percentage', percentage: 70 } }),
    tableau('preliminaire', { stopAt: 32 }),
    tableau('principal', {
      draw: 'pairs',
      drawUpTo: 16,
      entries: [
        { from: 'initial', ranks: { from: 1, to: 16 } },
        { from: 'poules', ranks: { from: 1, to: 16 } },
      ],
    })
  );

/** Épreuve de `count` tireurs pointés, rang d'entrée 1 à `count` (nom NOM001…) */
function competition(f: FormulaV2, count: number) {
  const comp = db.createCompetition({
    title: 'Entrées directes',
    date: new Date('2026-12-06'),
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
      club: `Club${i}`,
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  return comp;
}

const entryRank = (id: string) => Number(db.getFencer(id)!.lastName.slice(3));
const idsByRank = (competitionId: string, ranks: number[]) => {
  const byRank = new Map(
    db.getFencersByCompetition(competitionId).map(f => [entryRank(f.id), f.id])
  );
  return ranks.map(r => byRank.get(r)!);
};
const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Joue les poules du tour : le meilleur rang d'entrée gagne, score du perdant varié */
async function playPools(competitionId: string) {
  for (const p of session(competitionId).pools as Pool[]) {
    for (const m of p.matches) {
      const a = entryRank(m.fencerA!.id);
      const b = entryRank(m.fencerB!.id);
      const loser = (a + b) % m.maxScore;
      await call('recordScore', {
        competitionId,
        matchId: m.id,
        scoreA: a < b ? m.maxScore : loser,
        scoreB: a < b ? loser : m.maxScore,
      });
    }
  }
}

/** Joue le tableau (tours au-dessus de `stopAt`) : `aWins(m)` désigne le vainqueur */
async function playBracket(
  competitionId: string,
  stopAt = 1,
  aWins: (m: TableauMatch) => boolean = m => (m.seedA ?? 999) < (m.seedB ?? 999)
) {
  for (let guard = 0; guard < 20; guard++) {
    const ready = (session(competitionId).tableauMatches as TableauMatch[]).filter(
      m => m.fencerA && m.fencerB && !m.winner && !m.isBye && m.round > stopAt
    );
    if (ready.length === 0) return;
    for (const m of ready) {
      const a = aWins(m);
      await call('recordScore', {
        competitionId,
        matchId: m.id,
        scoreA: a ? 15 : 9,
        scoreB: a ? 9 : 15,
      });
    }
  }
}

/** Rang d'entrée relu sur les matchs du premier tour (seedA, seedB) */
const seedsOf = (matches: TableauMatch[]) => {
  const out = new Map<number, string>();
  for (const m of matches) {
    if (m.fencerA && m.seedA != null) out.set(m.seedA, m.fencerA.id);
    if (m.fencerB && m.seedB != null) out.set(m.seedB, m.fencerB.id);
  }
  return out;
};

/** Journal rejoué comparé à l'état tenu par le moteur (ADR-0017) */
function replayDivergences(competitionId: string) {
  const facts = projectCompetition(db.eventLog.getSince(competitionId));
  const statuses = Object.fromEntries(
    db.getFencersByCompetition(competitionId).map(f => [f.id, f.status as string])
  );
  return compareWithState(
    facts,
    stateView((db.getSessionState(competitionId) ?? {}) as Record<string, unknown>),
    statuses
  );
}

d('formule mixte A de la FIE (o.83 à o.88, ADR-0048)', () => {
  it('exemptés, 16 premiers des poules, préliminaire jusqu’à 32, tableau de 64 en trois blocs', async () => {
    const comp = competition(fieMixedA(), 100);
    const id = comp.id;
    // Poules : les 16 exemptés FIE n'y sont pas (ni répartition, ni qualification)
    await call('generatePools', { competitionId: id });
    const drawn = (session(id).pools as Pool[]).flatMap(p => p.fencers.map(f => f.id));
    expect(drawn).toHaveLength(84);
    const exempted = idsByRank(id, range(1, 16));
    for (const e of exempted) expect(drawn).not.toContain(e);
    // Rang d'entrée figé au premier tirage
    expect((session(id).entryOrder as string[]).slice(0, 16)).toEqual(exempted);
    await playPools(id);

    // Tableau préliminaire : qualifiés des poules (70 %) sans les 16 premiers
    const poolRanking = [...(session(id).overallRanking as PoolRanking[])].sort(
      (a, b) => a.rank - b.rank
    );
    const top16 = poolRanking.slice(0, 16).map(r => r.fencer.id);
    const qualified = getAdvancementCount(84, { mode: 'percentage', percentage: 70 })!;
    const prelim = await call('generateTableau', { competitionId: id, seed: 1 });
    // Ex aequo à la barre gardés (ADR-0040) : au moins 70 % des tireurs des poules
    expect(prelim.qualified + 16).toBeGreaterThanOrEqual(qualified);
    const prelimMatches = session(id).tableauMatches as TableauMatch[];
    const inPrelim = new Set(
      prelimMatches.flatMap(m => [m.fencerA?.id, m.fencerB?.id]).filter((x): x is string => !!x)
    );
    for (const x of [...top16, ...exempted]) expect(inPrelim.has(x)).toBe(false);
    expect(inPrelim).toEqual(
      new Set(poolRanking.slice(16, 16 + prelim.qualified).map(r => r.fencer.id))
    );
    await playBracket(id, 32);
    expect(await call('closeTableauStage', { competitionId: id })).toMatchObject({
      stopAt: 32,
      qualified: 32,
    });
    expect(session(id).currentPhase).toBe(3);
    const stage = session(id).stageHistory[0];
    // Tirage du préliminaire gardé avec l'étape close (docs/adr/0045), état du tableau vidé
    expect(stage.draw).toMatchObject({ mode: 'strict', order: expect.any(Array) });
    expect(session(id).tableauDraw).toBeUndefined();
    const out = new Set(stage.eliminated.map((e: { fencerId: string }) => e.fencerId));
    const restants = [...entrySeeds(stage.matches).keys()].filter(x => !out.has(x));
    expect(restants).toHaveLength(32);

    // Tableau principal, même commande : trois blocs, exemptés tirés par paires (drawUpTo 16)
    const main = await call('generateTableau', { competitionId: id, seed: 7 });
    expect(main).toMatchObject({ size: 64, qualified: 64, thirdPlaceMatch: false });
    expect(main.draw).toMatchObject({ mode: 'pairs', seed: 7 });
    const matches = session(id).tableauMatches as TableauMatch[];
    // Rang d'entrée de chaque tireur (ex aequo des poules gardés dans leur bloc)
    const seedOf = entrySeeds(matches);
    expect(exempted.map(x => seedOf.get(x))).toEqual(range(1, 16));
    const inBlock = (ids: string[], from: number, to: number) =>
      ids.every(x => seedOf.get(x)! >= from && seedOf.get(x)! <= to);
    expect(inBlock(top16, 17, 32)).toBe(true);
    expect(inBlock(restants, 33, 64)).toBe(true);
    // Chaque bloc à son classement : indice des poules
    const byPool = (ids: string[]) =>
      [...ids].sort(
        (a, b) =>
          poolRanking.findIndex(r => r.fencer.id === a) -
          poolRanking.findIndex(r => r.fencer.id === b)
      );
    const bySeed = (ids: string[]) => [...ids].sort((a, b) => seedOf.get(a)! - seedOf.get(b)!);
    expect(bySeed(top16).map(x => seedOf.get(x))).toEqual(byPool(top16).map(x => seedOf.get(x)));
    expect(bySeed(restants).map(x => seedOf.get(x))).toEqual(
      byPool(restants).map(x => seedOf.get(x))
    );
    // Paires 1-2, 3-4… jusqu'à 16 (o.87.2), placement strict au-delà
    const strict = tableauEmplacements(
      planTableau(drawnEntryRanking(matches, []), {
        playAllPositions: false,
        thirdPlaceMatch: false,
      }).matches
    );
    const slots = tableauEmplacements(matches);
    exempted.forEach((x, i) => {
      const pair = i - (i % 2);
      expect([strict[exempted[pair]], strict[exempted[pair + 1]]]).toContain(slots[x]);
    });
    const others = [...top16, ...restants];
    expect(new Set(others.map(x => slots[x]))).toEqual(new Set(others.map(x => strict[x])));
    const seeds = seedOf;
    const generated = db.eventLog.getSince(id).filter(e => e.type === 'TableauGenerated');
    expect(generated).toHaveLength(2);

    // Le 16e exempté perd au premier tour : classé avec les éliminés du tableau de 64, à son
    // rang d'entrée, devant les éliminés du préliminaire et des poules
    const sixteenth = exempted[15];
    await playBracket(id, 1, m =>
      m.fencerA!.id === sixteenth ? false : m.fencerB!.id === sixteenth ? true : m.seedA! < m.seedB!
    );
    const final = resultsData(ctx, id).finalRanking;
    expect(final).toHaveLength(100);
    expect(final.slice(0, 64).every(r => seeds.has(r.fencer.id))).toBe(true);
    expect(final[32].fencer.id).toBe(sixteenth);
    expect(final[32].rank).toBe(33);
    // Pas de match pour la 3e place (o.88)
    expect(matches.some(m => m.round === 3)).toBe(false);
    expect(replayDivergences(id)).toEqual([]);
  }, 60_000);
});

d('entrées échelonnées aux tours 2 et 3 (EHS, #2356)', () => {
  it('séries 2 et 1 entrées aux tours 2 et 3, en tête du serpentin', async () => {
    const f = formula(
      pool('t1', { sizeMin: 6, sizeMax: 6, qualification: { mode: 'fixed_count', count: 12 } }),
      pool('t2', {
        sizeMin: 6,
        sizeMax: 6,
        qualification: { mode: 'fixed_count', count: 12 },
        entries: [{ from: 'initial', ranks: { from: 7, to: 12 } }],
      }),
      pool('t3', {
        sizeMin: 6,
        sizeMax: 6,
        entries: [{ from: 'initial', ranks: { from: 1, to: 6 } }],
      }),
      tableau('t')
    );
    const comp = competition(f, 30);
    const id = comp.id;
    const r1 = await call('generatePools', { competitionId: id, minPerPool: 6, maxPerPool: 6 });
    expect(r1.fencerCount).toBe(18);
    const drawn1 = (session(id).pools as Pool[]).flatMap(p => p.fencers.map(x => entryRank(x.id)));
    expect(drawn1.sort((a, b) => a - b)).toEqual(range(13, 30));
    await playPools(id);
    expect(await call('closePoolRound', { competitionId: id })).toMatchObject({
      qualified: 12,
      eliminated: 6,
    });
    const eliminated = () =>
      db
        .getFencersByCompetition(id)
        .filter(x => x.status === FencerStatus.ELIMINATED)
        .map(x => x.id);
    const outRound1 = eliminated();

    const r2 = await call('generatePools', { competitionId: id });
    expect(r2.fencerCount).toBe(18);
    const seeded2 = r2.pools.flatMap((p: any) => p.fencers) as Array<{
      id: string;
      ranking: number;
    }>;
    // Série 2 (rangs 7 à 12) en tête : rangs 1 à 6 du serpentin, dans l'ordre d'entrée
    expect(
      seeded2
        .filter(x => x.ranking <= 6)
        .sort((a, b) => a.ranking - b.ranking)
        .map(x => entryRank(x.id))
    ).toEqual(range(7, 12));
    expect(seeded2.some(x => entryRank(x.id) <= 6)).toBe(false);
    await playPools(id);
    expect(await call('closePoolRound', { competitionId: id })).toMatchObject({ qualified: 12 });
    const outRound2 = eliminated().filter(x => !outRound1.includes(x));
    expect(outRound2).toHaveLength(6);

    const r3 = await call('generatePools', { competitionId: id });
    const seeded3 = r3.pools.flatMap((p: any) => p.fencers) as Array<{
      id: string;
      ranking: number;
    }>;
    expect(
      seeded3
        .filter(x => x.ranking <= 6)
        .sort((a, b) => a.ranking - b.ranking)
        .map(x => entryRank(x.id))
    ).toEqual(range(1, 6));
    expect(r3.fencerCount).toBe(18);
    await playPools(id);
    await call('generateTableau', { competitionId: id });
    await playBracket(id);
    // Classement final par phase atteinte : tableau, éliminés du tour 2, puis du tour 1
    const final = resultsData(ctx, id).finalRanking.map(r => r.fencer.id);
    expect(final).toHaveLength(30);
    expect(new Set(final.slice(-6))).toEqual(new Set(outRound1));
    expect(new Set(final.slice(-12, -6))).toEqual(new Set(outRound2));
    expect(replayDivergences(id)).toEqual([]);
  }, 60_000);
});

d('nationale réunie selon la qualificative (EH M17, #2357 ; RS fleuret 19.2.1)', () => {
  it('32 directs et 64 qualifiés par le tableau réunis en 96, placés selon la qualificative', async () => {
    const f = formula(
      pool('qualif', { sizeMin: 4, sizeMax: 5 }),
      tableau('tq', { stopAt: 64 }),
      pool('nationale', {
        sizeMin: 4,
        sizeMax: 6,
        target: 96,
        entries: [{ from: 'qualif', ranks: { from: 1, to: 32 } }],
      }),
      tableau('tn')
    );
    const comp = competition(f, 110);
    const id = comp.id;
    await call('generatePools', { competitionId: id, minPerPool: 4, maxPerPool: 5 });
    await playPools(id);
    const qualif = [...(session(id).overallRanking as PoolRanking[])]
      .sort((a, b) => a.rank - b.rank)
      .map(r => r.fencer.id);
    // Tableau de la qualificative : sans les 32 premiers, qualifie 64 tireurs
    const tq = await call('generateTableau', { competitionId: id, seed: 3 });
    expect(tq.qualified).toBe(78);
    await playBracket(id, 64);
    await call('closeTableauStage', { competitionId: id });
    const stage = session(id).stageHistory[0];
    const out = new Set(stage.eliminated.map((e: { fencerId: string }) => e.fencerId));

    const r = await call('generatePools', { competitionId: id });
    expect(r.fencerCount).toBe(96);
    const seeded = (
      r.pools.flatMap((p: any) => p.fencers) as Array<{ id: string; ranking: number }>
    )
      .sort((a, b) => a.ranking - b.ranking)
      .map(x => x.id);
    // Directs (1 à 32 de la qualificative) puis restants du tableau, à leur rang d'entrée :
    // l'ordre de la qualificative
    expect(seeded).toEqual(qualif.filter(x => !out.has(x)).slice(0, 96));
    expect(seeded.slice(0, 32)).toEqual(qualif.slice(0, 32));
    expect(replayDivergences(id)).toEqual([]);
  }, 60_000);
});

d('numéros de série et entrée qui complète l’effectif (23.2, épée hommes senior, ADR-0082)', () => {
  /** Modèle FFE épée « Épreuve nationale seniors hommes » : le règlement 23.2 à pleine échelle */
  const model = (): FormulaV2 => {
    const t = FFE_EPEE_2025_2026.find(
      x => x.id === 'ffe-2025-2026/epee-ind-nationale-seniors-hommes'
    );
    if (t?.body.kind !== 'formula') throw new Error('modèle 23.2 absent');
    return structuredClone(t.body.formula);
  };
  /** Même forme à petite échelle : 2 + 2 directs, tableau arrêté à 8, nationale de 20 en poules de 5 */
  const scaled = (): FormulaV2 =>
    formula(
      pool('qualificative', {
        sizeMin: 5,
        sizeMax: 5,
        qualification: { mode: 'percentage', percentage: 70 },
      }),
      tableau('tableau-qualificatif', { stopAt: 8 }),
      pool('nationale', {
        sizeMin: 5,
        sizeMax: 5,
        target: 20,
        qualification: { mode: 'fixed_count', count: 8, ties: 'barrage' },
        entries: [
          { from: 'initial', serials: { to: 1000 }, count: 2 },
          { from: 'initial', serials: { from: 1001 }, count: 2 },
          { from: 'qualificative', ranks: { from: 1, fill: true }, ties: 'initial_ranking' },
        ],
      }),
      tableau('tableau-national')
    );

  /**
   * Numéros de série : `fie` tireurs du top 64 FIE (936…), puis des classés FFE (1001…), puis
   * `unranked` non classés. Tireur NOM001… dans cet ordre : le plus fort joue en premier rang
   */
  const serialsOf = (fie: number, ranked: number, unranked = 0): Array<number | undefined> => [
    ...Array.from({ length: fie }, (_, i) => 936 + i),
    ...Array.from({ length: ranked }, (_, i) => 1001 + i),
    ...Array.from({ length: unranked }, () => undefined),
  ];

  function epeeCompetition(f: FormulaV2, serials: ReadonlyArray<number | undefined>) {
    const comp = db.createCompetition({
      title: 'Nationale épée hommes senior',
      date: new Date('2026-12-06'),
      weapon: Weapon.EPEE,
      gender: Gender.MALE,
      category: Category.SENIOR,
      settings: {
        ...(buildDefaultCompetitionSettings({
          weapon: Weapon.EPEE,
          category: Category.SENIOR,
        }) as CompetitionSettings),
        ...flatSettingsOf(f),
        formula: f,
      } as never,
    });
    serials.forEach((ranking, i) =>
      db.addFencer(comp.id, {
        lastName: `NOM${String(i + 1).padStart(3, '0')}`,
        firstName: `P${i + 1}`,
        gender: Gender.MALE,
        club: `Club${i}`,
        ...(ranking !== undefined ? { ranking } : {}),
        status: FencerStatus.CHECKED_IN,
      })
    );
    return comp.id;
  }

  /** Poules jouées par place dans la poule : mêmes résultats partout, ex aequo entre les poules */
  async function playPoolsByPlace(competitionId: string) {
    for (const p of session(competitionId).pools as Pool[]) {
      const place = (fid: string) => p.fencers.findIndex(x => x.id === fid);
      for (const m of p.matches) {
        const aWins = place(m.fencerA!.id) < place(m.fencerB!.id);
        await call('recordScore', {
          competitionId,
          matchId: m.id,
          scoreA: aWins ? m.maxScore : 0,
          scoreB: aWins ? 0 : m.maxScore,
        });
      }
    }
  }

  /** Classement de la qualificative, par rang */
  const qualificativeRanking = (id: string) =>
    [...(session(id).overallRanking as PoolRanking[])].sort((a, b) => a.rank - b.rank);

  /**
   * Les `x` premiers de la qualificative ; à la borne, les ex aequo départagés par leur numéro de
   * série (le mieux classé d'abord, non classés en dernier) : lecture indépendante du moteur
   */
  function expectedFill(ranking: PoolRanking[], x: number): string[] {
    if (x <= 0) return [];
    if (x >= ranking.length || ranking[x - 1].rank !== ranking[x].rank)
      return ranking.slice(0, x).map(r => r.fencer.id);
    const bar = ranking[x - 1].rank;
    const sure = ranking.filter(r => r.rank < bar);
    const tied = ranking
      .filter(r => r.rank === bar)
      .sort((a, b) => (a.fencer.ranking ?? Infinity) - (b.fencer.ranking ?? Infinity));
    return [...sure, ...tied.slice(0, x - sure.length)].map(r => r.fencer.id);
  }

  interface Run {
    id: string;
    /** Tireurs de la qualificative tirés en poules */
    drawn: string[];
    ranking: PoolRanking[];
    /** Tireurs du tableau qualificatif */
    inTableau: Set<string>;
    /** Restants du tableau qualificatif */
    restants: string[];
    /** Les trois entrées de la nationale, après le tableau */
    nationale: { fencerCount: number; ids: string[] };
  }

  /**
   * Épreuve jouée de bout en bout jusqu'au tirage des poules de la nationale : qualificative,
   * tableau qualificatif arrêté, tirage de la nationale. `forfait` : numéros de nom (NOMnnn)
   * déclarés forfait après les poules de la qualificative, avant la coupe
   */
  async function run(
    f: FormulaV2,
    serials: ReadonlyArray<number | undefined>,
    opts: {
      byPlace?: boolean;
      forfait?: number[];
      forfaitAfterStage?: number[];
      /** Tireurs du tableau qualificatif qui perdent leur match (selon le classement de la qualificative) */
      losers?: (ranking: PoolRanking[]) => string[];
    } = {}
  ): Promise<Run> {
    const id = epeeCompetition(f, serials);
    const stopAt = (f.phases[1] as TableauPhase).stopAt!;
    // Premier tour : tailles de la formule passées par l'appelant (l'écran les lit de la formule)
    const first = f.phases[0] as PoolRoundPhase;
    await call('generatePools', {
      competitionId: id,
      minPerPool: first.sizeMin,
      maxPerPool: first.sizeMax,
    });
    const drawn = (session(id).pools as Pool[]).flatMap(p => p.fencers.map(x => x.id));
    if (opts.byPlace) await playPoolsByPlace(id);
    else await playPools(id);
    const ranking = qualificativeRanking(id);
    for (const n of opts.forfait ?? [])
      db.updateFencer(idsByRank(id, [n])[0], { status: FencerStatus.FORFAIT });
    await call('generateTableau', { competitionId: id, seed: 1 });
    const inTableau = new Set(
      (session(id).tableauMatches as TableauMatch[])
        .flatMap(m => [m.fencerA?.id, m.fencerB?.id])
        .filter((x): x is string => !!x)
    );
    const losers = new Set(opts.losers?.(ranking) ?? []);
    await playBracket(id, stopAt, m =>
      losers.has(m.fencerA!.id)
        ? false
        : losers.has(m.fencerB!.id)
          ? true
          : (m.seedA ?? 999) < (m.seedB ?? 999)
    );
    await call('closeTableauStage', { competitionId: id });
    const stage = session(id).stageHistory[0];
    const out = new Set(stage.eliminated.map((e: { fencerId: string }) => e.fencerId));
    const restants = [...entrySeeds(stage.matches).keys()].filter(x => !out.has(x));
    // Forfait après la coupe : le nombre de X est déjà fixé (docs/adr/0082)
    for (const n of opts.forfaitAfterStage ?? [])
      db.updateFencer(idsByRank(id, [n])[0], { status: FencerStatus.FORFAIT });
    const r = await call('generatePools', { competitionId: id });
    const ids = (r.pools.flatMap((p: any) => p.fencers) as Array<{ id: string }>).map(x => x.id);
    expect(replayDivergences(id)).toEqual([]);
    return {
      id,
      drawn,
      ranking,
      inTableau,
      restants,
      nationale: { fencerCount: r.fencerCount, ids },
    };
  }

  /** Les tireurs de ces numéros de nom */
  const named = (id: string, ns: number[]) => idsByRank(id, ns);

  describe('modèle 23.2 à pleine échelle (nationale de 96)', () => {
    it('5 du top 64 FIE : X = 96 − 21 − 64 = 11, nationale de 96 = 21 directs + 11 + 64 du tableau', async () => {
      // 5 FIE (936…940), 20 classés FFE (1001…1020), 111 autres classés, 10 non classés : 146
      const r = await run(model(), serialsOf(5, 131, 10));
      const id = r.id;
      const fie = named(id, range(1, 5));
      const ffeTop16 = named(id, range(6, 21));
      const ffeAfter16 = named(id, range(22, 25));
      // Qualificative : les 21 directs n'y jouent pas, les FFE au-delà du 16e y jouent
      expect(r.drawn).toHaveLength(125);
      for (const x of [...fie, ...ffeTop16]) expect(r.drawn).not.toContain(x);
      for (const x of ffeAfter16) expect(r.drawn).toContain(x);
      // X = les 11 premiers des poules, hors du tableau qualificatif, comme les 21 directs
      const fill = expectedFill(r.ranking, 11);
      expect(fill).toHaveLength(11);
      for (const x of [...fill, ...fie, ...ffeTop16]) expect(r.inTableau.has(x)).toBe(false);
      expect(r.restants).toHaveLength(64);
      // Nationale de 96 : 5 FIE, 16 premiers FFE, X, restants du tableau
      expect(r.nationale.fencerCount).toBe(96);
      expect(new Set(r.nationale.ids)).toEqual(
        new Set([...fie, ...ffeTop16, ...fill, ...r.restants])
      );
      expect(new Set(r.nationale.ids).size).toBe(96);
    }, 120_000);

    it('20 du top 64 FIE : seuls 16 entrent, les 4 autres jouent la qualificative, X = 0', async () => {
      // 20 FIE, 110 classés FFE : 130 tireurs
      const r = await run(model(), serialsOf(20, 110));
      const id = r.id;
      const entering = named(id, range(1, 16));
      const staying = named(id, range(17, 20));
      const ffeTop16 = named(id, range(21, 36));
      expect(r.drawn).toHaveLength(130 - 32);
      for (const x of [...entering, ...ffeTop16]) expect(r.drawn).not.toContain(x);
      for (const x of staying) expect(r.drawn).toContain(x);
      // 96 − 32 − 64 = 0 : aucune entrée directe depuis les poules, même les premiers jouent le tableau
      for (const x of r.ranking.slice(0, 3)) expect(r.inTableau.has(x.fencer.id)).toBe(true);
      expect(r.restants).toHaveLength(64);
      expect(r.nationale.fencerCount).toBe(96);
      expect(new Set(r.nationale.ids)).toEqual(new Set([...entering, ...ffeTop16, ...r.restants]));
    }, 120_000);
  });

  describe('même forme à petite échelle (2 FIE, 2 FFE, X, tableau arrêté à 8, nationale de 20)', () => {
    /** Qualificative de 30 tireurs en 6 poules de 5, résultats identiques : ex aequo par groupes de 6 */
    const field = (fie: number, ffe: number) =>
      serialsOf(fie, ffe + 30 + Math.min(fie, 2) + 2 - fie - ffe);

    it('n FIE présents = 2 : X = 20 − 4 − 8 = 8, ex aequo à la borne (rang 7, 2 places sur 6) départagés par le classement initial', async () => {
      const r = await run(scaled(), field(2, 4), { byPlace: true });
      expect(r.drawn).toHaveLength(30);
      // Précondition : la borne de X coupe un groupe d'ex aequo (positions 7 à 12)
      expect(r.ranking[7].rank).toBe(r.ranking[6].rank);
      expect(r.ranking[11].rank).toBe(r.ranking[7].rank);
      const fill = expectedFill(r.ranking, 8);
      expect(fill).toHaveLength(8);
      // Les 2 retenus du groupe d'ex aequo (positions 7 à 12) sont les mieux classés initialement
      const group = r.ranking.slice(6, 12).map(x => x.fencer);
      const best = [...group]
        .sort((a, b) => (a.ranking ?? Infinity) - (b.ranking ?? Infinity))
        .slice(0, 2)
        .map(x => x.id);
      expect(fill.slice(6).sort()).toEqual(best.sort());
      for (const x of fill) expect(r.inTableau.has(x)).toBe(false);
      // Les 4 du groupe écartés jouent le tableau qualificatif
      const left = r.ranking
        .slice(6, 12)
        .map(x => x.fencer.id)
        .filter(x => !fill.includes(x));
      expect(left).toHaveLength(4);
      for (const x of left) expect(r.inTableau.has(x)).toBe(true);
      const directs = named(r.id, [1, 2, 3, 4]);
      expect(r.nationale.fencerCount).toBe(20);
      expect(new Set(r.nationale.ids)).toEqual(new Set([...directs, ...fill, ...r.restants]));
    }, 60_000);

    it('moins de FIE que la place prévue : 0 FIE, X = 20 − 2 − 8 = 10 (les 4 premières places de FFE ne comptent pas)', async () => {
      const r = await run(scaled(), serialsOf(0, 32));
      const fill = expectedFill(r.ranking, 10);
      expect(fill).toHaveLength(10);
      expect(r.nationale.fencerCount).toBe(20);
      const ffeFirst = named(r.id, [1, 2]);
      expect(new Set(r.nationale.ids)).toEqual(new Set([...ffeFirst, ...fill, ...r.restants]));
    }, 60_000);

    it('plus de FIE que la place prévue : 5 FIE, 2 entrent ; les 3 autres jouent la qualificative', async () => {
      const r = await run(scaled(), serialsOf(5, 29));
      expect(r.drawn).toHaveLength(30);
      for (const x of named(r.id, [3, 4, 5])) expect(r.drawn).toContain(x);
      const fill = expectedFill(r.ranking, 8);
      expect(r.nationale.fencerCount).toBe(20);
      expect(new Set(r.nationale.ids)).toEqual(
        new Set([...named(r.id, [1, 2, 6, 7]), ...fill, ...r.restants])
      );
    }, 60_000);

    it('forfait d’une entrée directe (FIE) : X augmente d’un (9), la nationale reste à 20', async () => {
      const r = await run(scaled(), field(2, 4), { byPlace: true, forfait: [1] });
      const fill = expectedFill(r.ranking, 9);
      expect(fill).toHaveLength(9);
      // La place libre n'est pas reprise par le FIE suivant : X complète l'effectif
      expect(r.nationale.fencerCount).toBe(20);
      expect(new Set(r.nationale.ids)).toEqual(
        new Set([...named(r.id, [2, 3, 4]), ...fill, ...r.restants])
      );
      expect(r.nationale.ids).not.toContain(named(r.id, [1])[0]);
      for (const x of fill) expect(r.inTableau.has(x)).toBe(false);
    }, 60_000);

    it('forfait d’un FIE après la clôture du tableau qualificatif : X fixé à la coupe, un tireur de moins', async () => {
      // Le 9e du classement des X (celui que le forfait ajouterait sans le gel) perd au tableau
      // qualificatif : il en est éliminé, il ne doit pas revenir par l'entrée qui complète l'effectif
      const ninth = (ranking: PoolRanking[]) =>
        expectedFill(ranking, 9).filter(x => !expectedFill(ranking, 8).includes(x));
      const r = await run(scaled(), field(2, 4), {
        byPlace: true,
        forfaitAfterStage: [1],
        losers: ninth,
      });
      expect(r.inTableau.has(ninth(r.ranking)[0])).toBe(true);
      expect(r.restants).not.toContain(ninth(r.ranking)[0]);
      // X reste celui de la coupe (8), pas 9 : le 9e serait un entrant du tableau qualificatif.
      // Le moteur écarte déjà les éliminés et les doublons : la preuve du gel est au domaine
      // (directEntries.test.ts du domaine) ; ici, le résultat de bout en bout
      const fill = expectedFill(r.ranking, 8);
      expect(fill).toHaveLength(8);
      const forfait = named(r.id, [1])[0];
      expect(r.nationale.fencerCount).toBe(19);
      expect(r.nationale.ids).toHaveLength(new Set(r.nationale.ids).size);
      expect(new Set(r.nationale.ids)).toEqual(
        new Set([...named(r.id, [2, 3, 4]), ...fill, ...r.restants])
      );
      expect(r.nationale.ids).not.toContain(forfait);
      // Aucun éliminé du tableau qualificatif repris par l'entrée qui complète l'effectif
      const eliminated = [...r.inTableau].filter(x => !r.restants.includes(x));
      for (const x of eliminated) expect(r.nationale.ids).not.toContain(x);
    }, 60_000);

    it('classement final : un entrant serials et un entrant fill éliminés à la nationale, devant les éliminés du tableau qualificatif et de la qualificative', async () => {
      const f = scaled();
      (f.phases[2] as PoolRoundPhase).qualification = {
        mode: 'fixed_count',
        count: 8,
        ties: 'initial_ranking',
      };
      const r = await run(f, field(2, 4), { byPlace: true });
      const id = r.id;
      const fill = expectedFill(r.ranking, 8);
      // Un FIE (numéros de série) et le dernier des X (complète l'effectif) perdent tous leurs matchs
      const weak = [named(id, [2])[0], fill[fill.length - 1]];
      for (const p of session(id).pools as Pool[])
        for (const m of p.matches) {
          const a = m.fencerA!.id;
          const b = m.fencerB!.id;
          const aWins = weak.includes(b) || (!weak.includes(a) && entryRank(a) < entryRank(b));
          await call('recordScore', {
            competitionId: id,
            matchId: m.id,
            scoreA: aWins ? m.maxScore : 2,
            scoreB: aWins ? 2 : m.maxScore,
          });
        }
      await call('generateTableau', { competitionId: id });
      await playBracket(id);
      const final = resultsData(ctx, id).finalRanking.map(x => x.fencer.id);
      expect(final).toHaveLength(34);
      // Les 20 de la nationale d'abord (entrants directs, X, restants), puis le reste
      expect(new Set(final.slice(0, 20))).toEqual(new Set(r.nationale.ids));
      for (const x of weak) {
        expect(final.indexOf(x)).toBeGreaterThanOrEqual(8);
        expect(final.indexOf(x)).toBeLessThan(20);
      }
      // Éliminés du tableau qualificatif puis de la qualificative : derrière
      const tableauOut = [...r.inTableau].filter(x => !r.restants.includes(x));
      expect(tableauOut.length).toBeGreaterThan(0);
      for (const x of tableauOut) expect(final.indexOf(x)).toBeGreaterThanOrEqual(20);
      const pouleOut = r.drawn.filter(x => !r.inTableau.has(x) && !r.nationale.ids.includes(x));
      for (const x of pouleOut) {
        expect(final.indexOf(x)).toBeGreaterThanOrEqual(20);
        for (const y of tableauOut) expect(final.indexOf(x)).toBeGreaterThan(final.indexOf(y));
      }
      expect(replayDivergences(id)).toEqual([]);
    }, 60_000);

    describe('abandon pendant les poules de la nationale d’un tireur issu de la qualificative (abandonLast, ADR-0083)', () => {
      /** Nationale jouée avec des retraits après le premier match de chaque retiré ; classement final */
      async function withWithdrawals(abandonLast: boolean) {
        const f = scaled();
        const nationale = f.phases[2] as PoolRoundPhase;
        nationale.qualification = { mode: 'fixed_count', count: 8, ties: 'initial_ranking' };
        if (abandonLast) nationale.abandonLast = true;
        const r = await run(f, field(2, 4), { byPlace: true });
        const id = r.id;
        const fill = new Set(expectedFill(r.ranking, 8));
        const directs = new Set(named(id, [1, 2, 3, 4]));
        const drawn = session(id).pools as Pool[];
        const poolOf = (fid: string) => drawn.findIndex(p => p.fencers.some(y => y.id === fid));
        // Retraits issus de la qualificative (un X, un restant du tableau qualificatif) dans les
        // premières poules ; entrées sans phase avant (FIE : abandon, FFE : forfait) dans les
        // dernières. Le classement générique range les retraits dans l'ordre des poules : sans
        // la règle, les issus de la qualificative passeraient devant les entrées directes.
        const byPool = (ids: string[]) => [...ids].sort((a, b) => poolOf(a) - poolOf(b));
        const x = byPool([...fill])[0];
        const restant = byPool(r.restants)[0];
        const fie = byPool(named(id, [1, 2]))[1];
        const ffe = byPool(named(id, [3, 4]))[1];
        expect(directs.has(fie) && directs.has(ffe)).toBe(true);
        expect(Math.max(poolOf(x), poolOf(restant))).toBeLessThan(
          Math.min(poolOf(fie), poolOf(ffe))
        );
        // Ordre d'entrée du tour (rang porté par le tireur de la poule)
        const seedOf = (fid: string) =>
          drawn.flatMap(p => p.fencers).find(y => y.id === fid)!.ranking ?? Infinity;
        const issued = [x, restant].sort((a, b) => seedOf(a) - seedOf(b));
        const withdrawals: Array<[string, 'abandon' | 'forfait']> = [
          [x, 'abandon'],
          [restant, 'abandon'],
          [fie, 'abandon'],
          [ffe, 'forfait'],
        ];
        const pools = () => session(id).pools as Pool[];
        const score = async (m: Pool['matches'][number]) => {
          const aWins = entryRank(m.fencerA!.id) < entryRank(m.fencerB!.id);
          await call('recordScore', {
            competitionId: id,
            matchId: m.id,
            scoreA: aWins ? m.maxScore : 2,
            scoreB: aWins ? 2 : m.maxScore,
          });
        };
        // Un match joué par retiré (motif autre que DNS), puis le retrait
        for (const [fencerId, reason] of withdrawals) {
          const first = pools()
            .flatMap(p => p.matches)
            .find(
              m =>
                m.status !== MatchStatus.FINISHED &&
                (m.fencerA?.id === fencerId || m.fencerB?.id === fencerId) &&
                !withdrawals.some(
                  ([w]) => w !== fencerId && (m.fencerA?.id === w || m.fencerB?.id === w)
                )
            );
          if (first) await score(first);
          await call('withdrawFencer', { competitionId: id, fencerId, reason });
        }
        for (const p of pools())
          for (const m of p.matches) if (m.status !== MatchStatus.FINISHED) await score(m);
        await call('generateTableau', { competitionId: id });
        // Classement du tour (enregistré) et qualifiés du tableau final, par nom
        const nameOf = (fid: string) => db.getFencer(fid)!.lastName;
        const roundRanking = (session(id).overallRanking as Array<{ fencer: { id: string } }>).map(
          e => nameOf(e.fencer.id)
        );
        const qualified = [
          ...new Set(
            (session(id).tableauMatches as TableauMatch[])
              .flatMap(m => [m.fencerA?.id, m.fencerB?.id])
              .filter((y): y is string => !!y)
          ),
        ]
          .map(nameOf)
          .sort();
        await playBracket(id);
        return { id, r, x, restant, fie, ffe, issued, roundRanking, qualified };
      }

      it('classés aux deux dernières places de la nationale (ordre d’entrée), derrière forfait et abandon des entrées directes, devant les éliminés d’avant ; FFF et XML ffe / fie suivent', async () => {
        const { id, r, x, fie, ffe, issued } = await withWithdrawals(true);
        expect(db.getFencer(x)!.exclusionReason).not.toBe('dns');
        const final = resultsData(ctx, id).finalRanking;
        const order = final.map(e => e.fencer.id);
        expect(order).toHaveLength(34);
        expect(new Set(order.slice(0, 20))).toEqual(new Set(r.nationale.ids));
        // Les deux dernières places de la nationale, dans l'ordre d'entrée du tour
        expect(order.slice(18, 20)).toEqual(issued);
        expect(final.slice(18, 20).map(e => e.rank)).toEqual([19, 20]);
        for (const y of [fie, ffe]) expect(order.indexOf(y)).toBeLessThan(18);
        const tableauOut = [...r.inTableau].filter(y => !r.restants.includes(y));
        for (const y of tableauOut) expect(order.indexOf(y)).toBeGreaterThanOrEqual(20);
        expect(replayDivergences(id)).toEqual([]);

        // Exports : même rang (FFF, XML ffe, XML fie)
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-abandon-last-'));
        try {
          const fff = await exportResults(ctx, id, {
            format: 'fff',
            outputPath: path.join(dir, 'r.fff'),
            overwrite: true,
          });
          const lines = fs.readFileSync(fff.path, 'latin1').split(/\r?\n/);
          const fffRank = (fid: string) => {
            const name = db.getFencer(fid)!.lastName;
            const line = lines.find(l => l.startsWith(`${name},`));
            return Number(line!.split(';')[3].replace(/,$/, ''));
          };
          expect(issued.map(fffRank)).toEqual([19, 20]);
          for (const profile of ['ffe', 'fie'] as const) {
            const xml = competitionResultsXml(ctx, id, { profile });
            const xmlRank = (fid: string) => {
              const name = db.getFencer(fid)!.lastName;
              const line = xml
                .split('\n')
                .find(l => /<Tireur\b/.test(l) && l.includes(`"${name}"`));
              return Number(/Classement="(\d+)"/.exec(line!)![1]);
            };
            expect(issued.map(xmlRank), profile).toEqual([19, 20]);
            // Statut inchangé : abandon (A) au profil ffe, motif médical (MED) au profil fie
            const statut = profile === 'ffe' ? 'A' : 'MED';
            for (const fid of issued) {
              const name = db.getFencer(fid)!.lastName;
              const line = xml
                .split('\n')
                .find(l => /<Tireur\b/.test(l) && l.includes(`"${name}"`));
              expect(line, profile).toContain(`Statut="${statut}"`);
            }
          }
          // Export XML de l'écran : construit par le moteur (getResultsXml, ADR-0076)
          for (const profile of ['ffe', 'fie'] as const) {
            const { content } = (await call('getResultsXml', { competitionId: id, profile })) as {
              content: string;
            };
            const ranks = issued.map(fid => {
              const name = db.getFencer(fid)!.lastName;
              const line = content
                .split('\n')
                .find(l => /<Tireur\b/.test(l) && l.includes(`"${name}"`))!;
              return Number(/Classement="(\d+)"/.exec(line)![1]);
            });
            expect(ranks, profile).toEqual([19, 20]);
          }
          // CSV et HTML (source du PDF) du moteur : les issus de la qualificative après les
          // retraits des entrées directes
          for (const format of ['csv', 'html'] as const) {
            const out = await exportResults(ctx, id, {
              format,
              outputPath: path.join(dir, `r.${format}`),
              overwrite: true,
            });
            const text = fs.readFileSync(out.path, 'utf-8');
            const at = (fid: string) => text.indexOf(db.getFencer(fid)!.lastName);
            for (const y of [fie, ffe])
              for (const z of issued) expect(at(z), format).toBeGreaterThan(at(y));
            expect(at(issued[0]), format).toBeLessThan(at(issued[1]));
          }
          // Outil MCP export_results : même rang (FFF, XML FIE)
          const deps = {
            db,
            notify: () => {},
            remoteServers: () => [],
            allowedRoots: () => [dir],
          } as never;
          const tool = async (format: string, file: string) => {
            const reply = (await handleMcpMessage(
              {
                jsonrpc: '2.0',
                id: 1,
                method: 'tools/call',
                params: {
                  name: 'export_results',
                  arguments: { competitionId: id, format, path: path.join(dir, file) },
                },
              },
              deps,
              '1',
              undefined,
              true
            )) as { result?: { isError?: boolean; content: Array<{ text: string }> } };
            expect(reply.result?.isError, reply.result?.content[0].text).toBeFalsy();
            return path.join(dir, file);
          };
          const mcpLines = fs.readFileSync(await tool('fff', 'mcp.fff'), 'latin1').split(/\r?\n/);
          const mcpRank = (fid: string) => {
            const name = db.getFencer(fid)!.lastName;
            return Number(
              mcpLines
                .find(l => l.startsWith(`${name},`))!
                .split(';')[3]
                .replace(/,$/, '')
            );
          };
          expect(issued.map(mcpRank)).toEqual([19, 20]);
          const mcpFie = fs.readFileSync(await tool('xml-fie', 'mcp-fie.xml'), 'utf-8');
          for (const [i, fid] of issued.entries()) {
            const name = db.getFencer(fid)!.lastName;
            const line = mcpFie
              .split('\n')
              .find(l => /<Tireur\b/.test(l) && l.includes(`"${name}"`))!;
            expect(line).toContain(`Classement="${19 + i}"`);
            expect(line).toContain('Statut="MED"');
          }
        } finally {
          fs.rmSync(dir, { recursive: true, force: true });
        }
      }, 60_000);

      it('classement du tour et qualification inchangés par le réglage : seul le classement final bouge', async () => {
        for (const setting of [true, false]) {
          const w = await withWithdrawals(setting);
          // Qualification : tableau final de 8, sans aucun tireur retiré
          expect(w.qualified, String(setting)).toHaveLength(8);
          for (const y of [w.x, w.restant, w.fie, w.ffe])
            expect(w.qualified, String(setting)).not.toContain(db.getFencer(y)!.lastName);
          // Classement du tour : les issus de la qualificative restent devant les entrées directes
          const name = (fid: string) => db.getFencer(fid)!.lastName;
          for (const y of [w.x, w.restant])
            expect(w.roundRanking.indexOf(name(y)), String(setting)).toBeLessThan(
              w.roundRanking.indexOf(name(w.fie))
            );
          // Classement final : derrière elles avec le réglage seulement
          const final = resultsData(ctx, w.id).finalRanking.map(e => e.fencer.id);
          expect(final.indexOf(w.x) > final.indexOf(w.fie), String(setting)).toBe(setting);
        }
      }, 120_000);

      it('réglage posé après les retraits, épreuve terminée : classement final recalculé', async () => {
        const { id, r, issued } = await withWithdrawals(false);
        const before = resultsData(ctx, id).finalRanking.map(e => e.fencer.id);
        expect(before.slice(18, 20)).not.toEqual(issued);
        await call('updateCompetitionFormula', {
          competitionId: id,
          operations: [{ op: 'setPhase', phase: 'pool-1', settings: { abandonLast: true } }],
        });
        const after = resultsData(ctx, id).finalRanking;
        expect(new Set(after.slice(0, 20).map(e => e.fencer.id))).toEqual(new Set(r.nationale.ids));
        expect(after.slice(18, 20).map(e => e.fencer.id)).toEqual(issued);
        expect(after.slice(18, 20).map(e => e.rank)).toEqual([19, 20]);
      }, 60_000);

      it('réglage absent : classement générique (retraits de la nationale ensemble, dans l’ordre des poules)', async () => {
        const { id, r, x, restant, fie, ffe } = await withWithdrawals(false);
        const order = resultsData(ctx, id).finalRanking.map(e => e.fencer.id);
        expect(new Set(order.slice(0, 20))).toEqual(new Set(r.nationale.ids));
        expect(new Set(order.slice(16, 20))).toEqual(new Set([x, restant, fie, ffe]));
        // Ordre des poules : les issus de la qualificative devant les entrées directes
        expect(new Set(order.slice(16, 18))).toEqual(new Set([x, restant]));
      }, 60_000);

      it('réintégré avant la fin du tour : plus classé dernier', async () => {
        // Tirage des poules figé : le rang du réintégré en dépend (sans quoi 1 essai sur 10 échoue)
        let state = 3;
        const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
          state = (state * 1664525 + 1013904223) % 2 ** 32;
          return state / 2 ** 32;
        });
        try {
          await reinstatedBeforeEndOfRound();
        } finally {
          spy.mockRestore();
        }
      }, 60_000);

      async function reinstatedBeforeEndOfRound() {
        const f = scaled();
        const nationale = f.phases[2] as PoolRoundPhase;
        nationale.qualification = { mode: 'fixed_count', count: 8, ties: 'initial_ranking' };
        nationale.abandonLast = true;
        const r = await run(f, field(2, 4), { byPlace: true });
        const id = r.id;
        const restant = r.restants[0];
        const first = (session(id).pools as Pool[])
          .flatMap(p => p.matches)
          .find(m => m.fencerA?.id === restant || m.fencerB?.id === restant)!;
        await call('recordScore', { competitionId: id, matchId: first.id, scoreA: 5, scoreB: 2 });
        await call('withdrawFencer', { competitionId: id, fencerId: restant, reason: 'abandon' });
        await call('reinstateFencer', { competitionId: id, fencerId: restant });
        await playPools(id);
        await call('generateTableau', { competitionId: id });
        await playBracket(id);
        const order = resultsData(ctx, id).finalRanking.map(e => e.fencer.id);
        expect(db.getFencer(restant)!.status).not.toBe(FencerStatus.ABANDONED);
        expect(order.indexOf(restant)).toBeLessThan(19);
      }
    });

    it('forfait d’un des premiers FFE : X augmente d’un aussi', async () => {
      const r = await run(scaled(), field(2, 4), { byPlace: true, forfait: [3] });
      expect(expectedFill(r.ranking, 9)).toHaveLength(9);
      expect(r.nationale.fencerCount).toBe(20);
      expect(r.nationale.ids).not.toContain(named(r.id, [3])[0]);
    }, 60_000);
  });
});

d('effectif cible (ADR-0048)', () => {
  const targetFormula = () =>
    formula(
      pool('t1'),
      pool('t2', {
        target: 12,
        sizeMin: 6,
        sizeMax: 6,
        entries: [{ from: 'initial', ranks: { from: 1, to: 4 } }],
      }),
      tableau('t')
    );

  it('tour suivant : qualifiés = cible − entrées directes présentes', async () => {
    const comp = competition(targetFormula(), 20);
    const id = comp.id;
    expect((await call('generatePools', { competitionId: id })).fencerCount).toBe(16);
    await playPools(id);
    // Une entrée directe forfait : 9 qualifiés pour réunir 12
    db.updateFencer(idsByRank(id, [2])[0], { status: FencerStatus.FORFAIT });
    expect(await call('closePoolRound', { competitionId: id })).toMatchObject({
      qualifierCount: 9,
      qualified: 9,
      eliminated: 7,
    });
    expect((await call('generatePools', { competitionId: id })).fencerCount).toBe(12);
  });

  it('tableau : entrées directes en tête, puis les meilleurs des poules jusqu’à la cible', async () => {
    const f = formula(
      pool('t1'),
      tableau('t', { target: 8, entries: [{ from: 'initial', ranks: { from: 1, to: 4 } }] })
    );
    const comp = competition(f, 20);
    const id = comp.id;
    await call('generatePools', { competitionId: id });
    await playPools(id);
    const res = await call('generateTableau', { competitionId: id });
    expect(res).toMatchObject({ size: 8, qualified: 8 });
    const seeds = seedsOf(session(id).tableauMatches as TableauMatch[]);
    const poolTop = [...(session(id).overallRanking as PoolRanking[])]
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 4)
      .map(r => r.fencer.id);
    expect(range(1, 4).map(s => entryRank(seeds.get(s)!))).toEqual(range(1, 4));
    expect(range(5, 8).map(s => seeds.get(s))).toEqual(poolTop);
  });
});

d('formule et MCP (ADR-0048)', () => {
  it('outils MCP générés : entries et target portés par update_competition_formula', () => {
    const tool = CONTRACT_MCP_TOOLS.write.find(t => t.name === 'update_competition_formula');
    expect(tool?.description).toMatch(/entries/);
    expect(tool?.description).toMatch(/target/);
    const bracket = CONTRACT_MCP_TOOLS.write.find(t => t.name === 'build_bracket');
    expect(bracket?.description).toMatch(/tableau suivant/);
  });

  it('serials, count et fill : décrits par l’outil MCP, enregistrés par updateCompetitionFormula et par l’outil', async () => {
    const tool = CONTRACT_MCP_TOOLS.write.find(t => t.name === 'update_competition_formula')!;
    expect(tool.description).toMatch(/serials/);
    expect(tool.description).toMatch(/count/);
    expect(tool.description).toMatch(/fill: true/);
    const operations = (key: string) => [
      { op: 'setPhase', phase: 'tableau', settings: { stopAt: 8 } },
      { op: 'insertPhase', brick: 'pool', at: 2 },
      {
        op: 'setPhase',
        phase: 'pool-1',
        settings: {
          sizeMin: 6,
          sizeMax: 6,
          target: 12,
          entries: [
            { from: 'initial', serials: { to: 1000 }, count: 2 },
            { from: 'initial', serials: { from: 1001 }, count: 2 },
            { from: key, ranks: { from: 1, fill: true }, ties: 'initial_ranking' },
          ],
        },
      },
    ];
    const stored = (id: string) => {
      const f = db.getCompetition(id)!.settings!.formula as FormulaV2;
      return {
        entries: (f.phases[2] as PoolRoundPhase).entries,
        target: (f.phases[2] as PoolRoundPhase).target,
      };
    };
    const expected = {
      entries: [
        { from: 'initial', serials: { to: 1000 }, count: 2 },
        { from: 'initial', serials: { from: 1001 }, count: 2 },
        { from: 'p', ranks: { from: 1, fill: true }, ties: 'initial_ranking' },
      ],
      target: 12,
    };
    // Par le contrat (écran, IPC)
    const a = competition(formula(pool('p'), tableau('t')), 10);
    await call('updateCompetitionFormula', {
      competitionId: a.id,
      operations: operations('pool-0'),
    });
    expect(stored(a.id)).toEqual(expected);
    // Par l'outil MCP : même schéma, même validation, même formule
    const deps = {
      db,
      notify: () => {},
      remoteServers: () => new Map(),
      allowedRoots: [],
    } as never;
    const b = competition(formula(pool('p'), tableau('t')), 10);
    await tool.run(deps, { competitionId: b.id, operations: operations('pool-0') });
    expect(stored(b.id)).toEqual(expected);
    // Refus : ranks avec serials, fill sans effectif cible (une remarque par ligne, clé de la phase)
    const c = competition(formula(pool('p'), tableau('t')), 10);
    const bad = (settings: Record<string, unknown>) =>
      tool.run(deps, {
        competitionId: c.id,
        operations: [
          { op: 'setPhase', phase: 'tableau', settings: { stopAt: 8 } },
          { op: 'insertPhase', brick: 'pool', at: 2 },
          { op: 'setPhase', phase: 'pool-1', settings },
        ],
      });
    await expect(
      bad({ entries: [{ from: 'initial', ranks: { from: 1, to: 2 }, serials: { to: 1000 } }] })
    ).rejects.toThrow(/invalid_settings/);
    await expect(
      bad({ entries: [{ from: 'pool-0', ranks: { from: 1, fill: true } }] })
    ).rejects.toThrow(/entrée qui complète l’effectif/);
    // Refus tout ou rien : la formule de l'épreuve n'a pas bougé
    expect((db.getCompetition(c.id)!.settings!.formula as FormulaV2).phases).toHaveLength(2);
  });

  it('abandonLast : décrit par l’outil MCP, enregistré par updateCompetitionFormula et par l’outil, refusé au premier tour (ADR-0083)', async () => {
    const tool = CONTRACT_MCP_TOOLS.write.find(t => t.name === 'update_competition_formula')!;
    expect(tool.description).toMatch(/abandonLast/);
    expect(tool.description).toMatch(/docs\/adr\/0083/);
    const operations = [
      { op: 'insertPhase', brick: 'pool', at: 1 },
      { op: 'setPhase', phase: 'pool-1', settings: { abandonLast: true } },
    ];
    const stored = (id: string) =>
      (db.getCompetition(id)!.settings!.formula as FormulaV2).phases.map(p =>
        p.kind === 'pool' ? (p.abandonLast ?? null) : p.kind
      );
    // Par le contrat (écran, IPC), relu par getCompetitionFormula
    const a = competition(formula(pool('p'), tableau('t')), 10);
    await call('updateCompetitionFormula', { competitionId: a.id, operations });
    expect(stored(a.id)).toEqual([null, true, 'tableau']);
    const read = await call('getCompetitionFormula', { competitionId: a.id });
    expect(JSON.stringify(read)).toMatch(/"abandonLast":true/);
    // Par l'outil MCP : même formule
    const deps = {
      db,
      notify: () => {},
      remoteServers: () => new Map(),
      allowedRoots: [],
    } as never;
    const b = competition(formula(pool('p'), tableau('t')), 10);
    await tool.run(deps, { competitionId: b.id, operations });
    expect(stored(b.id)).toEqual([null, true, 'tableau']);
    // Premier tour : refusé (invalid_settings), formule inchangée
    const c = competition(formula(pool('p'), tableau('t')), 10);
    await expect(
      tool.run(deps, {
        competitionId: c.id,
        operations: [{ op: 'setPhase', phase: 'pool-0', settings: { abandonLast: true } }],
      })
    ).rejects.toThrow(/invalid_settings/);
    expect(stored(c.id)).toEqual([null, 'tableau']);
  });

  it('updateCompetitionFormula : entrées par la clé de la phase, verrou S6, équipes refusées', async () => {
    const comp = competition(formula(pool('p'), tableau('t')), 40);
    const id = comp.id;
    await call('updateCompetitionFormula', {
      competitionId: id,
      operations: [
        { op: 'setPhase', phase: 'tableau', settings: { stopAt: 16 } },
        { op: 'insertPhase', brick: 'tableau', at: 2 },
        {
          op: 'setPhase',
          phase: 'tableau-1',
          settings: { entries: [{ from: 'pool-0', ranks: { from: 1, to: 8 } }] },
        },
      ],
    });
    const stored = db.getCompetition(id)!.settings!.formula as FormulaV2;
    expect(stored.phases.map(p => p.kind)).toEqual(['pool', 'tableau', 'tableau']);
    expect((stored.phases[2] as TableauPhase).entries).toEqual([
      { from: 'p', ranks: { from: 1, to: 8 } },
    ]);
    // Phase commencée : ses entrées ne changent plus
    await call('generatePools', { competitionId: id });
    await expect(
      call('updateCompetitionFormula', {
        competitionId: id,
        operations: [
          {
            op: 'setPhase',
            phase: 'pool-0',
            settings: { entries: [{ from: 'initial', ranks: { from: 1, to: 2 } }] },
          },
        ],
      })
    ).rejects.toMatchObject({
      code: 'invalid_settings',
      message: expect.stringContaining('[pool-0]'),
    });
    const team = competition(formula(pool('p'), tableau('t')), 8);
    db.updateCompetition(team.id, { isTeamEvent: true } as never);
    await expect(
      call('updateCompetitionFormula', {
        competitionId: team.id,
        operations: [{ op: 'setPhase', phase: 'tableau', settings: { target: 8 } }],
      })
    ).rejects.toMatchObject({
      code: 'invalid_settings',
      message: expect.stringContaining('entrées directes'),
    });
  });
});

d('tableau qui suit un tableau arrêté : réglages de sa phase (ADR-0036 amendée, ADR-0048)', () => {
  it('score maximum et petite finale du second tableau ; effectif cible verrouillé (S6)', async () => {
    const f = formula(
      pool('p'),
      tableau('pre', { stopAt: 8 }),
      tableau('main', { maxScore: 10, thirdPlace: true })
    );
    const comp = competition(f, 20);
    const id = comp.id;
    await call('generatePools', { competitionId: id });
    await playPools(id);
    await call('generateTableau', { competitionId: id, seed: 1 });
    // Préliminaire : 15 touches (sa phase)
    await playBracket(id, 8);
    await call('closeTableauStage', { competitionId: id });
    const main = await call('generateTableau', { competitionId: id, seed: 2 });
    expect(main).toMatchObject({ size: 8, thirdPlaceMatch: true });
    const first = (session(id).tableauMatches as TableauMatch[]).find(
      m => m.fencerA && m.fencerB && !m.isBye
    )!;
    // Second tableau : 10 touches, pas 15 (réglage du premier tableau)
    await expect(
      call('recordScore', { competitionId: id, matchId: first.id, scoreA: 15, scoreB: 9 })
    ).rejects.toMatchObject({ code: 'score_above_max' });
    await call('recordScore', { competitionId: id, matchId: first.id, scoreA: 10, scoreB: 6 });
    expect(
      (session(id).tableauMatches as TableauMatch[]).find(m => m.id === first.id)?.winner?.id
    ).toBe(first.fencerA!.id);
    // Phase commencée (pas la première) : son effectif cible seul ne change plus (S6)
    await expect(
      call('updateCompetitionFormula', {
        competitionId: id,
        operations: [{ op: 'setPhase', phase: 'tableau-1', settings: { target: 8 } }],
      })
    ).rejects.toMatchObject({
      code: 'invalid_settings',
      message: expect.stringMatching(/\[tableau-1\].*effectif cible/),
    });
  }, 60_000);
});

d('ordre d’entrée de l’épreuve (ADR-0048 amendée)', () => {
  it('figé au premier tirage, pas recalculé par un nouveau tirage, rendu par getCompetitionState', async () => {
    const f = formula(
      pool('t1'),
      pool('t2', { entries: [{ from: 'initial', ranks: { from: 1, to: 4 } }] }),
      tableau('t')
    );
    const comp = competition(f, 20);
    const id = comp.id;
    await call('generatePools', { competitionId: id });
    const frozen = session(id).entryOrder as string[];
    expect(frozen).toEqual(idsByRank(id, range(1, 20)));
    // Rang d'entrée modifié après le premier tirage, puis nouveau tirage du tour
    db.updateFencer(frozen[0], { ranking: 99 });
    await call('generatePools', { competitionId: id });
    expect(session(id).entryOrder).toEqual(frozen);
    const { state } = await call('getCompetitionState', { competitionId: id });
    expect(state.entryOrder).toEqual(frozen);
  });
});

d('ordre d’entrée : ex aequo et non classés tirés (ADR-0048 amendée)', () => {
  const f = () =>
    formula(
      pool('t1'),
      pool('t2', { entries: [{ from: 'initial', ranks: { from: 1, to: 4 } }] }),
      tableau('t')
    );
  /** 20 tireurs : rang 1, quatre ex aequo au rang 2, rangs 6…15, quatre non classés */
  function field() {
    const comp = competition(f(), 20);
    const ids = idsByRank(comp.id, range(1, 20));
    const ranking = (rank: number): number | undefined => {
      if (rank === 1) return 1;
      if (rank <= 5) return 2;
      if (rank <= 16) return rank;
      return undefined;
    };
    ids.forEach((id, i) => db.updateFencer(id, { ranking: ranking(i + 1) as never }));
    return { id: comp.id, ids };
  }

  it('départage au hasard du moteur ; non classés à la suite ; figé, rendu par getCompetitionState', async () => {
    // Rangs (numéros de nom) : deux épreuves distinctes, identifiants différents
    const orders: number[][] = [];
    for (const value of [0, 0.999]) {
      const spy = vi.spyOn(Math, 'random').mockReturnValue(value);
      try {
        const { id, ids } = field();
        await call('generatePools', { competitionId: id });
        const order = session(id).entryOrder as string[];
        orders.push(order.map(entryRank));
        expect(order).toHaveLength(20);
        expect(order[0]).toBe(ids[0]);
        expect([...order.slice(1, 5)].sort()).toEqual([...ids.slice(1, 5)].sort());
        expect(order.slice(5, 16)).toEqual(ids.slice(5, 16));
        expect([...order.slice(16)].sort()).toEqual([...ids.slice(16)].sort());
        // Figé : un nouveau tirage ne le retire pas au sort une seconde fois
        await call('generatePools', { competitionId: id });
        expect(session(id).entryOrder).toEqual(order);
        const { state } = await call('getCompetitionState', { competitionId: id });
        expect(state.entryOrder).toEqual(order);
      } finally {
        spy.mockRestore();
      }
    }
    // Deux hasards, deux ordres (ex aequo et non classés)
    expect(orders[0].slice(1, 5)).not.toEqual(orders[1].slice(1, 5));
    expect(orders[0].slice(16)).not.toEqual(orders[1].slice(16));
  }, 60_000);
});

d('serpentin du premier tour sur l’ordre d’entrée figé (o.68.1, #2663)', () => {
  const lcg = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
  /** Poules (tireurs, sans l'ordre de placement tiré dans la poule, FIE §3) */
  const poolSets = (id: string) =>
    (session(id).pools as Pool[]).map(p => p.fencers.map(x => x.id).sort());
  /** Serpentin sans conflit (clubs distincts) sur 2 poules : places 0, 3, 4, 7… puis 1, 2, 5, 6… */
  const serpentine = (order: string[]) =>
    [0, 1].map(k => order.filter((_, i) => [0, 1, 1, 0][i % 4] === k).sort());

  it('épreuve sans entrée directe, tous non classés : poules tirées sur l’ordre figé, réutilisé au retirage', async () => {
    const orders: number[][] = [];
    for (const seed of [1, 2]) {
      const spy = vi.spyOn(Math, 'random').mockImplementation(lcg(seed));
      try {
        const comp = competition(formula(pool('p'), tableau('t')), 14);
        const id = comp.id;
        const ids = idsByRank(id, range(1, 14));
        ids.forEach(x => db.updateFencer(x, { ranking: undefined as never }));
        await call('generatePools', { competitionId: id });
        const order = session(id).entryOrder as string[];
        expect([...order].sort()).toEqual([...ids].sort());
        // Le serpentin suit l'ordre figé, pas l'ordre d'inscription
        expect(poolSets(id)).toEqual(serpentine(order));
        orders.push(order.map(entryRank));
        // Nouveau tirage : ordre figé relu, pas tiré une seconde fois ; mêmes poules
        await call('generatePools', { competitionId: id, replace: true });
        expect(session(id).entryOrder).toEqual(order);
        expect(poolSets(id)).toEqual(serpentine(order));
        expect(replayDivergences(id)).toEqual([]);
      } finally {
        spy.mockRestore();
      }
    }
    // Deux hasards : deux ordres de non classés, au moins un loin de l'ordre d'inscription
    expect(orders[0]).not.toEqual(orders[1]);
    expect(orders.some(o => o.join() !== range(1, 14).join())).toBe(true);
  }, 60_000);

  it('classés : serpentin sur le classement, ex aequo dans l’ordre figé', async () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(lcg(3));
    try {
      const comp = competition(formula(pool('p'), tableau('t')), 14);
      const id = comp.id;
      const ids = idsByRank(id, range(1, 14));
      // Rangs 1 à 6, huit ex aequo au rang 7
      ids.forEach((x, i) => db.updateFencer(x, { ranking: Math.min(i + 1, 7) }));
      await call('generatePools', { competitionId: id });
      const order = session(id).entryOrder as string[];
      expect(order.slice(0, 6)).toEqual(ids.slice(0, 6));
      expect(poolSets(id)).toEqual(serpentine(order));
    } finally {
      spy.mockRestore();
    }
  }, 60_000);

  /** Rangs 1 à 6, huit non classés ; poules préparées par l'écran sur son ordre provisoire */
  function screenPrepared(seed: number) {
    const comp = competition(formula(pool('p'), tableau('t')), 14);
    const id = comp.id;
    const ids = idsByRank(id, range(1, 14));
    ids.forEach((x, i) => db.updateFencer(x, { ranking: (i < 6 ? i + 1 : undefined) as never }));
    const fencers = db.getFencersByCompetition(id);
    // Écran : ordre provisoire tiré (même fonction que le gel), serpentin sur cet ordre
    const order = initialEntryOrder(fencers, undefined, mulberry32(seed));
    let n = 0;
    const pools = buildPools(poolEntryOrder(fencers, order), {
      poolMaxScore: 5,
      newId: () => `id-${seed}-${n++}`,
      random: mulberry32(seed + 100),
      now: () => new Date(),
    });
    const composition = pools.map(p => ({
      poolId: p.id,
      number: p.number,
      strip: null,
      fencerIds: p.fencers.map(f => f.id),
      matches: p.matches.map(m => ({
        matchId: m.id,
        fencerAId: m.fencerA!.id,
        fencerBId: m.fencerB!.id,
      })),
    }));
    const sets = pools.map(p => p.fencers.map(f => f.id).sort());
    return { id, ids, order, composition, sets };
  }

  it('premier lancement par composition : l’ordre de l’écran est figé ; un retirage redonne ses poules', async () => {
    const orders: number[][] = [];
    for (const seed of [1, 2]) {
      const { id, order, composition, sets } = screenPrepared(seed);
      await call('generatePools', { competitionId: id, composition, entryOrder: order });
      expect(session(id).entryOrder).toEqual(order);
      expect(poolSets(id)).toEqual(sets);
      // Retirage par le moteur (MCP, sans composition) : ordre figé relu, mêmes poules
      await call('generatePools', { competitionId: id, replace: true });
      expect(session(id).entryOrder).toEqual(order);
      expect(poolSets(id)).toEqual(sets);
      // Relance de l'écran : ordre figé renvoyé tel quel, admis
      await call('generatePools', {
        competitionId: id,
        composition,
        entryOrder: order,
        replace: true,
      });
      expect(poolSets(id)).toEqual(sets);
      expect(replayDivergences(id)).toEqual([]);
      orders.push(order.map(entryRank));
    }
    expect(orders[0].slice(6)).not.toEqual(orders[1].slice(6));
  }, 60_000);

  it('ordre de l’écran incompatible ou différent de l’ordre figé : invalid_composition, rien d’écrit', async () => {
    const { id, ids, order, composition } = screenPrepared(3);
    const refused = async (entryOrder: string[]) => {
      await expect(
        call('generatePools', { competitionId: id, composition, entryOrder })
      ).rejects.toMatchObject({ code: 'invalid_composition' });
      expect(session(id)?.entryOrder).toBeUndefined();
    };
    // Non classé avant un classé ; classés permutés ; tireur oublié ; tireur répété ; inconnu
    await refused([order[6], ...order.filter(x => x !== order[6])]);
    await refused([order[1], order[0], ...order.slice(2)]);
    await refused(order.slice(1));
    await refused([...order.slice(0, 13), order[0]]);
    await refused([...order.slice(0, 13), 'inconnu']);
    expect(ids).toHaveLength(14);
    // Figé ensuite : un autre ordre, même recevable, est refusé
    await call('generatePools', { competitionId: id, composition, entryOrder: order });
    const other = [...order.slice(0, 6), ...order.slice(6).reverse()];
    await expect(
      call('generatePools', { competitionId: id, composition, entryOrder: other, replace: true })
    ).rejects.toMatchObject({ code: 'invalid_composition' });
    expect(session(id).entryOrder).toEqual(order);
  }, 60_000);
});

d('ordre d’entrée figé avant tout calcul du premier tirage (ADR-0048 amendée)', () => {
  /** Rang 1, quatre ex aequo au rang 2 (places 2 à 5), rangs 6 à `count` */
  function tiedField(f: FormulaV2, count = 20) {
    const comp = competition(f, count);
    const ids = idsByRank(comp.id, range(1, count));
    ids.forEach((fid, i) => db.updateFencer(fid, { ranking: i === 0 ? 1 : i <= 4 ? 2 : i + 1 }));
    return { id: comp.id, ids };
  }
  const poolIds = (id: string) => (session(id).pools as Pool[]).map(p => p.fencers.map(x => x.id));

  it('ex aequo à cheval sur la borne d’une plage initial : chaque tireur joue le tour 1 ou entre directement, une fois', async () => {
    const f = formula(
      pool('t1', { qualification: { mode: 'fixed_count', count: 12 } }),
      pool('t2', { entries: [{ from: 'initial', ranks: { from: 1, to: 4 } }] }),
      tableau('t')
    );
    // Ex aequo de la borne (places 2 à 5) écartés selon l'ordre figé, quel que soit le hasard
    const reserved: number[][] = [];
    for (const value of [0, 0.999]) {
      const spy = vi.spyOn(Math, 'random').mockReturnValue(value);
      try {
        const { id, ids } = tiedField(f);
        await call('generatePools', { competitionId: id });
        const order = session(id).entryOrder as string[];
        const direct = order.slice(0, 4);
        reserved.push(direct.map(entryRank));
        const round1 = poolIds(id).flat();
        // Tour 1 : tous sauf les quatre premiers de l'ordre figé, chacun une fois
        expect(new Set(round1).size).toBe(round1.length);
        expect(round1.filter(x => direct.includes(x))).toEqual([]);
        expect(new Set([...round1, ...direct])).toEqual(new Set(ids));
        await playPools(id);
        await call('closePoolRound', { competitionId: id });
        // Entrées directes du tour 2 : les mêmes quatre, aucun n'est éliminé ni oublié
        for (const x of direct) expect(db.getFencer(x)!.status).not.toBe(FencerStatus.ELIMINATED);
        await call('generatePools', { competitionId: id });
        const round2 = poolIds(id).flat();
        for (const x of direct) expect(round2).toContain(x);
        expect(session(id).entryOrder).toEqual(order);
        expect(replayDivergences(id)).toEqual([]);
      } finally {
        spy.mockRestore();
      }
    }
    // Deux hasards : l'appartenance suit l'ordre figé, pas l'ordre provisoire par nom
    expect(reserved[0]).not.toEqual(reserved[1]);
  }, 60_000);

  it('entrée initial ajoutée après le tirage du tour 1 : lit l’ordre figé au tour 1, stable', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const { id, ids } = tiedField(formula(pool('t1'), pool('t2'), tableau('t')));
      // Formule sans entrée par rang d'entrée : ordre figé quand même au premier tirage
      await call('generatePools', { competitionId: id });
      const order = session(id).entryOrder as string[];
      expect(order).toHaveLength(20);
      // Ex aequo tirés (hasard 0), pas l'ordre provisoire par nom
      expect(order.slice(1, 5)).not.toEqual(ids.slice(1, 5));
      await call('updateCompetitionFormula', {
        competitionId: id,
        operations: [
          {
            op: 'setPhase',
            phase: 'pool-1',
            settings: { entries: [{ from: 'initial', ranks: { from: 1, to: 4 } }] },
          },
        ],
      });
      const read = () => {
        const comp = db.getCompetition(id)!;
        const fencers = db.getFencersByCompetition(id);
        const entryCtx = sessionEntryContext(comp, session(id), fencers)!;
        const plan = phaseEntrants(comp.settings!.formula!, 1, entryCtx);
        return plan.blocks.flat().map(r => r.fencer.id);
      };
      expect(read()).toEqual(order.slice(0, 4));
      // Rang d'entrée modifié ensuite : l'entrée lit toujours l'ordre figé
      db.updateFencer(order[4], { ranking: 1 });
      expect(read()).toEqual(order.slice(0, 4));
      expect(session(id).entryOrder).toEqual(order);
    } finally {
      spy.mockRestore();
    }
  }, 60_000);

  it('épreuve sans entrée directe : mêmes poules au même hasard, entryOrder ajouté à l’état seul', async () => {
    const lcg = (seed: number) => () => {
      seed = (seed * 1664525 + 1013904223) % 2 ** 32;
      return seed / 2 ** 32;
    };
    const comp = competition(formula(pool('p'), tableau('t')), 20);
    const id = comp.id;
    let spy = vi.spyOn(Math, 'random').mockImplementation(lcg(42));
    await call('generatePools', { competitionId: id });
    spy.mockRestore();
    const first = poolIds(id);
    expect(session(id).entryOrder).toEqual(idsByRank(id, range(1, 20)));
    // Même hasard, ordre déjà figé (tirage d'avant le correctif) : composition identique
    spy = vi.spyOn(Math, 'random').mockImplementation(lcg(42));
    await call('generatePools', { competitionId: id, replace: true });
    spy.mockRestore();
    expect(poolIds(id)).toEqual(first);
    expect(replayDivergences(id)).toEqual([]);
  }, 60_000);

  /** Ordre du tirage du tableau (journal) ; l'état de session porte le même */
  const drawnOrder = (id: string) => {
    const generated = db.eventLog.getSince(id).filter(e => e.type === 'TableauGenerated');
    expect(generated).toHaveLength(1);
    return (generated[0].payload as { draw: { order: string[] } }).draw.order;
  };

  it('épreuve sans poules : skipPools ne fige rien, le tableau fige son ordre d’entrée', async () => {
    const comp = competition(formula(tableau('t')), 12);
    const id = comp.id;
    await call('skipPools', { competitionId: id });
    // Pas un tirage : ni gel, ni hasard
    expect(session(id).entryOrder).toBeUndefined();
    await call('generateTableau', { competitionId: id, seed: 7 });
    const order = session(id).entryOrder as string[];
    expect(order).toEqual(idsByRank(id, range(1, 12)));
    expect(order).toEqual(drawnOrder(id));
    expect(order).toEqual(session(id).tableauDraw.order);
    // Stable ensuite (tableau refait : l'ordre figé ne change pas)
    await call('generateTableau', { competitionId: id, seed: 8, replace: true });
    expect(session(id).entryOrder).toEqual(order);
    expect(replayDivergences(id)).toEqual([]);
  }, 60_000);

  it('épreuve sans poules, ex aequo et non classés : entryOrder suit la graine du tableau, un seul départage', async () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      const orders: number[][] = [];
      for (const seed of [1, 2, 3, 4, 5, 6]) {
        const { id } = tiedField(formula(tableau('t')));
        // Deux non classés
        const ids = idsByRank(id, range(1, 20));
        db.updateFencer(ids[18], { ranking: 0 });
        db.updateFencer(ids[19], { ranking: 0 });
        await call('skipPools', { competitionId: id });
        expect(session(id).entryOrder).toBeUndefined();
        await call('generateTableau', { competitionId: id, seed });
        const order = session(id).entryOrder as string[];
        expect(order).toHaveLength(20);
        expect(order).toEqual(drawnOrder(id));
        expect(order).toEqual(session(id).tableauDraw.order);
        // Le hasard du moteur n'intervient pas : même graine, même ordre
        const again = tiedField(formula(tableau('t')));
        const idsAgain = idsByRank(again.id, range(1, 20));
        db.updateFencer(idsAgain[18], { ranking: 0 });
        db.updateFencer(idsAgain[19], { ranking: 0 });
        await call('skipPools', { competitionId: again.id });
        await call('generateTableau', { competitionId: again.id, seed });
        expect((session(again.id).entryOrder as string[]).map(entryRank)).toEqual(
          order.map(entryRank)
        );
        orders.push(order.map(entryRank));
        expect(replayDivergences(id)).toEqual([]);
      }
      // Le rang 1 reste premier ; selon la graine, ex aequo et non classés changent d'ordre
      expect(new Set(orders.map(o => o.join(','))).size).toBeGreaterThan(1);
      for (const o of orders) expect(o[0]).toBe(1);
    } finally {
      spy.mockRestore();
    }
  }, 60_000);

  it('épreuve sans poules, tirage manuel : entryOrder = ordre d’entrée issu de la saisie', async () => {
    const { id, ids } = tiedField(formula(tableau('t')), 8);
    await call('skipPools', { competitionId: id });
    // Ex aequo des places 2 à 5 saisis dans un autre ordre
    const manualOrder = [ids[0], ids[3], ids[2], ids[1], ids[4], ids[5], ids[6], ids[7]];
    await call('generateTableau', { competitionId: id, manualOrder });
    const order = session(id).entryOrder as string[];
    expect(order).toEqual(drawnOrder(id));
    expect(order).toEqual(session(id).tableauDraw.order);
    expect(session(id).tableauDraw.manual).toBe(true);
    expect(new Set(order)).toEqual(new Set(ids));
    expect(replayDivergences(id)).toEqual([]);
  }, 60_000);
});
