/**
 * Entrées directes, effectif cible et tableau qui suit un tableau arrêté pilotés par le moteur
 * (docs/adr/0048 ; ADR-0042 amendée) : formule mixte A de la FIE, entrées échelonnées aux tours
 * 2 et 3, nationale réunie selon la qualificative, effectif cible, classement final, journal.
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
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import {
  planTableau,
  tableauEmplacements,
} from '../../../shared/domain/tableau/tableauCalculations';
import { drawnEntryRanking, phaseEntrants } from '../../../shared/domain/formula/directEntries';
import { entrySeeds } from '../../../shared/domain/tableau/tableauStage';
import { getAdvancementCount } from '../../../shared/utils/customFormulaSettings';
import { projectCompetition } from '../../../shared/domain/journal/projectCompetition';
import { compareWithState, stateView } from '../../../shared/domain/journal/compareWithState';
import type { CommandContext } from './context';
import { invoke } from '../api/engine';
import { resultsData } from './sport';
import { sessionEntryContext } from './directEntries';
import { initialEntryOrder, poolEntryOrder } from '../../../shared/domain/formula/directEntries';
import { mulberry32 } from '../../../shared/domain/tableau/tableauDraw';
import { buildPools } from '../../../shared/utils/poolOrchestration';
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
