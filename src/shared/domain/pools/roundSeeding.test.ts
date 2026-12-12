import { describe, expect, it, vi } from 'vitest';
import {
  Category,
  CompetitionSettings,
  Fencer,
  FencerStatus,
  Pool,
  PoolRanking,
  Weapon,
} from '../../types';

/** Classement de chaque tour fourni par le test (pool.id → classement du tour) */
const rankings = new Map<string, PoolRanking[]>();
vi.mock('../../utils/poolOrchestration', () => ({
  computeOverallRankingFor: (pools: Pool[]) => rankings.get(pools[0]?.id ?? '') ?? [],
}));

import { buildDefaultCompetitionSettings } from '../../utils/defaultCompetitionSettings';
import { applyOperationsV2 } from '../formula/formulaV2Operations';
import {
  closingRanking,
  cumulativeRanking,
  nextRoundPlan,
  overallPoolRanking,
} from './roundSeeding';

const fencer = (id: string): Fencer =>
  ({ id, lastName: id, firstName: id, status: FencerStatus.CHECKED_IN }) as Fencer;
const row = (
  id: string,
  rank: number,
  v: number,
  m: number,
  td: number,
  tr: number
): PoolRanking => ({
  fencer: fencer(id),
  rank,
  victories: v,
  defeats: m - v,
  matchesPlayed: m,
  touchesScored: td,
  touchesReceived: tr,
  index: td - tr,
  ratio: v / m,
});
const round = (id: string, rows: PoolRanking[]): Pool[] => {
  rankings.set(id, rows);
  return [{ id } as Pool];
};

// Tour 1 : A domine, B moyen ; tour 2 : B gagne tout, A perd tout
const r1 = round('t1', [
  row('A', 1, 4, 4, 20, 5),
  row('B', 2, 2, 4, 14, 12),
  row('C', 3, 0, 4, 5, 20),
]);
const r2 = round('t2', [
  row('B', 1, 2, 2, 10, 4),
  row('C', 2, 1, 2, 7, 8),
  row('A', 3, 0, 2, 4, 10),
]);

describe('répartition du tour suivant (Q4, ADR-0036)', () => {
  it('cumul des tours : victoires et touches additionnées', () => {
    const r = cumulativeRanking([r1], r2, false);
    expect(r.map(x => [x.fencer.id, x.rank, x.victories, x.matchesPlayed, x.index])).toEqual([
      ['A', 1, 4, 6, 9],
      ['B', 2, 4, 6, 8],
      ['C', 3, 1, 6, -16],
    ]);
  });

  const settings = buildDefaultCompetitionSettings({
    weapon: Weapon.EPEE,
    category: Category.SENIOR,
  }) as CompetitionSettings;
  const plan = (formulaOps: Parameters<typeof applyOperationsV2>[1]) =>
    nextRoundPlan({
      weapon: Weapon.EPEE,
      settings: {
        ...settings,
        formula: applyOperationsV2(
          { weapon: Weapon.EPEE, category: Category.SENIOR, settings },
          formulaOps,
          () => 'x'
        ),
      },
      round: 2,
      pools: r2,
      history: [r1],
      isLaserSabre: false,
    });

  it('défaut : classement du tour terminé', () => {
    const p = plan([
      { op: 'insertPhase', brick: 'pool', at: 1 },
      { op: 'insertPhase', brick: 'pool', at: 2 },
    ]);
    expect(p.seeding).toBe('previous_round');
    expect(p.ranking[0].fencer.id).toBe('B');
  });

  it('cumul choisi sur le tour suivant, qualifiés du tour terminé', () => {
    const p = plan([
      { op: 'insertPhase', brick: 'pool', at: 1 },
      { op: 'insertPhase', brick: 'pool', at: 2 },
      { op: 'setPhase', phase: 'pool-1', settings: { qualifiers: 2 } },
      { op: 'setPhase', phase: 'pool-2', settings: { seeding: 'cumulative' } },
    ]);
    expect(p.seeding).toBe('cumulative');
    expect(p.ranking[0].fencer.id).toBe('A');
    expect(p.qualifierCount).toBe(2);
  });

  it('sans formule enregistrée : comportement historique', () => {
    const p = nextRoundPlan({
      weapon: Weapon.EPEE,
      settings: { ...settings, poolRounds: 3, poolRoundQualifiers: [0, 2] },
      round: 2,
      pools: r2,
      history: [r1],
      isLaserSabre: false,
    });
    expect([p.seeding, p.ranking[0].fencer.id, p.qualifierCount]).toEqual([
      'previous_round',
      'B',
      2,
    ]);
  });
});

describe('classement de clôture d’un tour par cumul des tours (#2735, ADR-0036)', () => {
  const settings = buildDefaultCompetitionSettings({
    weapon: Weapon.EPEE,
    category: Category.SENIOR,
  }) as CompetitionSettings;
  // Deux tours de poules puis le tableau ; tour 2 classé par cumul ou non
  const twoRounds = (ranking?: 'round' | 'cumulative') =>
    applyOperationsV2(
      { weapon: Weapon.EPEE, category: Category.SENIOR, settings },
      [
        { op: 'insertPhase', brick: 'pool', at: 1 },
        ...(ranking ? [{ op: 'setPhase' as const, phase: 'pool-1', settings: { ranking } }] : []),
      ],
      () => 'x'
    );
  // Tour 2 sans C (éliminé au tour 1)
  const r2b = round('t2b', [row('B', 1, 1, 1, 5, 2), row('A', 2, 0, 1, 2, 5)]);

  it('défaut : tour seul, puis éliminés du tour précédent (comportement actuel)', () => {
    const r = overallPoolRanking({
      formula: twoRounds(),
      current: r2b,
      history: [r1],
      isLaserSabre: false,
    });
    expect(r.map(x => [x.fencer.id, x.rank])).toEqual([
      ['B', 1],
      ['A', 2],
      ['C', 3],
    ]);
  });

  it('cumul : tireurs du tour classés sur tous les tours, éliminés du tour 1 derrière', () => {
    const r = overallPoolRanking({
      formula: twoRounds('cumulative'),
      current: r2b,
      history: [r1],
      isLaserSabre: false,
    });
    // A : 4 V / 5 M ; B : 3 V / 5 M ; C reste derrière (phase atteinte)
    expect(r.map(x => [x.fencer.id, x.rank, x.victories, x.matchesPlayed])).toEqual([
      ['A', 1, 4, 5],
      ['B', 2, 3, 5],
      ['C', 3, 0, 4],
    ]);
  });

  it('tour clos, pas encore tiré (poules en cours vides) : même classement', () => {
    const r = overallPoolRanking({
      formula: twoRounds('cumulative'),
      current: [],
      history: [r1, r2b],
      isLaserSabre: false,
    });
    expect(r.map(x => x.fencer.id)).toEqual(['A', 'B', 'C']);
  });

  it('premier tour : sans effet ; sans formule : tour seul', () => {
    const f = twoRounds('cumulative');
    expect(
      closingRanking({ formula: f, round: 0, pools: r1, before: [], isLaserSabre: false }).map(
        x => x.fencer.id
      )
    ).toEqual(['A', 'B', 'C']);
    expect(
      closingRanking({
        formula: undefined,
        round: 1,
        pools: r2b,
        before: [r1],
        isLaserSabre: false,
      }).map(x => x.fencer.id)
    ).toEqual(['B', 'A']);
  });

  it('coupe vers le tour suivant : cumul si le tour est classé par cumul', () => {
    const f = applyOperationsV2(
      { weapon: Weapon.EPEE, category: Category.SENIOR, settings },
      [
        { op: 'insertPhase', brick: 'pool', at: 1 },
        { op: 'insertPhase', brick: 'pool', at: 2 },
        { op: 'setPhase', phase: 'pool-1', settings: { qualifiers: 2, ranking: 'cumulative' } },
      ],
      () => 'x'
    );
    const p = nextRoundPlan({
      weapon: Weapon.EPEE,
      settings: { ...settings, formula: f },
      round: 2,
      pools: r2,
      history: [r1],
      isLaserSabre: false,
    });
    expect([p.seeding, p.ranking[0].fencer.id, p.qualifierCount]).toEqual([
      'previous_round',
      'A',
      2,
    ]);
  });
});

describe('classement par cumul : règles et cas limites (#2735, ADR-0036)', () => {
  const settings = buildDefaultCompetitionSettings({
    weapon: Weapon.EPEE,
    category: Category.SENIOR,
  }) as CompetitionSettings;
  /** Trois tours de poules ; réglages de chaque tour (clé de frise → réglages) */
  const three = (set: Record<string, Record<string, unknown>>) =>
    applyOperationsV2(
      { weapon: Weapon.EPEE, category: Category.SENIOR, settings },
      [
        { op: 'insertPhase', brick: 'pool', at: 1 },
        { op: 'insertPhase', brick: 'pool', at: 2 },
        ...Object.entries(set).map(([phase, s]) => ({
          op: 'setPhase' as const,
          phase,
          settings: s,
        })),
      ],
      () => 'x'
    );
  const ids = (rows: PoolRanking[]) => rows.map(x => [x.fencer.id, x.rank]);

  it('Sabre Laser : points Quest, puis indice, puis touches données (pas de V/M)', () => {
    const q = (
      id: string,
      rank: number,
      v: number,
      m: number,
      td: number,
      tr: number,
      qp: number
    ) => ({
      ...row(id, rank, v, m, td, tr),
      questPoints: qp,
    });
    const l1 = round('l1', [q('A', 1, 3, 3, 15, 3, 9), q('B', 2, 0, 3, 3, 15, 2)]);
    const l2 = round('l2', [q('B', 1, 3, 3, 15, 3, 9), q('A', 2, 0, 3, 3, 15, 1)]);
    // Points Quest : A 10, B 11 ; V/M à égalité (3/6)
    expect(ids(cumulativeRanking([l1], l2, true))).toEqual([
      ['B', 1],
      ['A', 2],
    ]);
  });

  it('égalité parfaite sur le cumul : même rang', () => {
    const e1 = round('e1', [row('A', 1, 1, 1, 5, 2), row('B', 2, 0, 1, 2, 5)]);
    const e2 = round('e2', [row('B', 1, 1, 1, 5, 2), row('A', 2, 0, 1, 2, 5)]);
    expect(ids(cumulativeRanking([e1], e2, false)).sort()).toEqual([
      ['A', 1],
      ['B', 1],
    ]);
  });

  it('entrée directe au tour 2 (ADR-0048) : ne cumule que les tours joués', () => {
    const d1 = round('d1', [row('A', 1, 2, 2, 10, 4), row('B', 2, 0, 2, 4, 10)]);
    const d2 = round('d2', [
      row('X', 1, 2, 2, 10, 3),
      row('A', 2, 1, 2, 8, 8),
      row('B', 3, 0, 2, 5, 10),
    ]);
    const r = cumulativeRanking([d1], d2, false);
    const x = r.find(y => y.fencer.id === 'X')!;
    expect([x.matchesPlayed, x.victories, x.rank]).toEqual([2, 2, 1]);
    expect(r.find(y => y.fencer.id === 'A')!.matchesPlayed).toBe(4);
  });

  it('trois tours, tour 2 classé par cumul : ses éliminés rangés sur le cumul, derrière le tour 3', () => {
    // Tour 2 : B, C, A au tour seul ; A, B, C au cumul ; A et C éliminés au tour 2 ; tour 3 : B
    const t3 = round('t3', [row('B', 1, 1, 1, 5, 1)]);
    const r = (f: ReturnType<typeof three>) =>
      overallPoolRanking({ formula: f, current: t3, history: [r1, r2], isLaserSabre: false }).map(
        x => x.fencer.id
      );
    // Éliminés du tour 2 dans l'ordre de clôture de leur tour : cumul (A, C), sinon tour seul (C, A)
    expect(r(three({ 'pool-1': { ranking: 'cumulative' } }))).toEqual(['B', 'A', 'C']);
    expect(r(three({}))).toEqual(['B', 'C', 'A']);
    const f = three({ 'pool-1': { ranking: 'cumulative' } });
    // Clôture du tour 2 sur le cumul : A, B, C (tour seul : B, C, A)
    expect(
      closingRanking({ formula: f, round: 1, pools: r2, before: [r1], isLaserSabre: false }).map(
        x => x.fencer.id
      )
    ).toEqual(['A', 'B', 'C']);
  });

  it('répartition par cumul du tour suivant seule : coupe sur le cumul, clôture sur le tour seul', () => {
    const f = three({ 'pool-1': { qualifiers: 2 }, 'pool-2': { seeding: 'cumulative' } });
    const plan = nextRoundPlan({
      weapon: Weapon.EPEE,
      settings: { ...settings, formula: f },
      round: 2,
      pools: r2,
      history: [r1],
      isLaserSabre: false,
    });
    expect(plan.ranking.map(x => x.fencer.id)).toEqual(['A', 'B', 'C']);
    const overall = overallPoolRanking({
      formula: f,
      current: [],
      history: [r1, r2],
      isLaserSabre: false,
    });
    expect(overall.map(x => x.fencer.id)).toEqual(['B', 'C', 'A']);
  });
});
