/**
 * Abandon pendant un tour de poules d'un tireur issu d'une phase antérieure, classé dernier des
 * tireurs de la phase (docs/adr/0083) : tireurs concernés et place au classement final
 */
import { describe, expect, it } from 'vitest';
import { FencerStatus, type Fencer, type Pool, type PoolRanking } from '../../types';
import type { FormulaV2, PoolRoundPhase, TableauPhase } from '../formula/formulaV2';
import type { TableauStageRecord } from '../tableau/tableauStage';
import { originFinalRanking } from '../formula/splitPlan';
import { abandonLastPlacements, placeAbandonLast } from './abandonLast';
import { resultsRanking } from './resultsRanking';
import { finalRanking } from './finalRanking';

const fencer = (id: string, patch: Partial<Fencer> = {}): Fencer =>
  ({ id, firstName: id, lastName: id, status: FencerStatus.CHECKED_IN, ...patch }) as Fencer;

const pool = (fencers: Fencer[]): Pool =>
  ({ id: `p-${fencers[0]?.id}`, fencers, matches: [] }) as unknown as Pool;

const row = (f: Fencer | string, rank: number): PoolRanking =>
  ({
    fencer: typeof f === 'string' ? fencer(f) : f,
    rank,
    victories: 0,
    defeats: 0,
    matchesPlayed: 0,
    touchesScored: 0,
    touchesReceived: 0,
    index: 0,
    ratio: 0,
  }) as PoolRanking;

const poolPhase = (id: string, patch: Partial<PoolRoundPhase> = {}): PoolRoundPhase => ({
  kind: 'pool',
  id,
  sizeMin: 5,
  sizeMax: 5,
  maxScore: 5,
  timerSeconds: 180,
  qualification: { mode: 'all' },
  seeding: 'previous_round',
  boutOrder: 'fie',
  ...patch,
});
const tableauPhase = (id: string, patch: Partial<TableauPhase> = {}): TableauPhase => ({
  kind: 'tableau',
  id,
  maxScore: 15,
  timerSeconds: 180,
  thirdPlace: false,
  allPlaces: false,
  ...patch,
});
const formula = (...phases: FormulaV2['phases']): FormulaV2 =>
  ({ version: 2, phases, general: { restTimeSeconds: 0 } }) as unknown as FormulaV2;

/** Tableau arrêté clos dont les tireurs `ids` ont joué */
const stage = (ids: string[]): TableauStageRecord =>
  ({
    kind: 'tableau',
    stopAt: 2,
    matches: [{ id: 'm', round: 4, fencerA: fencer(ids[0]), fencerB: fencer(ids[1]) }],
    eliminated: [],
  }) as unknown as TableauStageRecord;

/** Qualificative q1…q4 (tour 1), tableau arrêté (q1, q2), nationale : d1 (entrée initial), q1, q2, q3 */
function nationale(statuses: Record<string, Partial<Fencer>>, abandonLast = true) {
  const f = formula(
    poolPhase('qualificative'),
    tableauPhase('tableau-qualificatif', { stopAt: 2 }),
    poolPhase('nationale', {
      entries: [
        { from: 'initial', ranks: { from: 1, to: 1 } },
        { from: 'qualificative', ranks: { from: 3, to: 3 } },
      ],
      ...(abandonLast ? { abandonLast: true } : {}),
    }),
    tableauPhase('tableau-national')
  );
  const round1 = [pool(['q1', 'q2', 'q3', 'q4'].map(id => fencer(id)))];
  // Poule de la nationale : statut posé par le retrait en poule ; rang d'entrée du tour
  const inPool = (id: string, ranking: number) =>
    fencer(id, { ranking, ...(statuses[id]?.status ? { status: statuses[id].status } : {}) });
  const round2 = [pool([inPool('d1', 1), inPool('q3', 2), inPool('q1', 3), inPool('q2', 4)])];
  const fencers = ['d1', 'q1', 'q2', 'q3', 'q4'].map(id => fencer(id, statuses[id] ?? {}));
  return abandonLastPlacements({
    formula: f,
    rounds: [round1, round2],
    stages: [stage(['q1', 'q2'])],
    fencers,
  });
}

const ABANDON = { status: FencerStatus.ABANDONED };

describe('tireurs concernés (docs/adr/0083)', () => {
  it('abandon en cours de poule d’un tireur issu de la qualificative (entrée de phase, restant du tableau)', () => {
    const [p] = nationale({ q3: ABANDON, q1: ABANDON });
    expect(p.lastIds).toEqual(['q3', 'q1']);
    expect([...p.phaseIds].sort()).toEqual(['d1', 'q1', 'q2', 'q3']);
  });

  it('plusieurs : dans l’ordre d’entrée du tour', () => {
    const [p] = nationale({ q2: ABANDON, q3: ABANDON, q1: ABANDON });
    expect(p.lastIds).toEqual(['q3', 'q1', 'q2']);
  });

  it('entrée initial (aucune phase jouée avant) : pas concernée', () => {
    expect(nationale({ d1: ABANDON })).toEqual([]);
  });

  it('forfait, médical à l’appel (DNS) et exclusion : pas concernés', () => {
    expect(nationale({ q1: { status: FencerStatus.FORFAIT } })).toEqual([]);
    expect(nationale({ q1: { ...ABANDON, exclusionReason: 'dns' } })).toEqual([]);
    expect(nationale({ q1: { status: FencerStatus.EXCLUDED } })).toEqual([]);
  });

  it('abandon au tableau (statut courant seul, poule du tour sans abandon) : pas concerné', () => {
    const f = formula(
      poolPhase('qualificative'),
      poolPhase('nationale', { abandonLast: true }),
      tableauPhase('tableau')
    );
    const placements = abandonLastPlacements({
      formula: f,
      rounds: [[pool([fencer('a'), fencer('b')])], [pool([fencer('a'), fencer('b')])]],
      stages: [],
      fencers: [fencer('a', ABANDON), fencer('b')],
    });
    expect(placements).toEqual([]);
  });

  it('réintégré (statut courant rendu) : plus concerné', () => {
    const f = formula(poolPhase('q'), poolPhase('n', { abandonLast: true }));
    const placements = abandonLastPlacements({
      formula: f,
      rounds: [[pool([fencer('a'), fencer('b')])], [pool([fencer('a', ABANDON), fencer('b')])]],
      stages: [],
      fencers: [fencer('a'), fencer('b')],
    });
    expect(placements).toEqual([]);
  });

  it('réglage absent : aucun', () => {
    expect(nationale({ q1: ABANDON }, false)).toEqual([]);
  });

  it('réglage à false : aucun, comme absent', () => {
    const f = formula(poolPhase('q'), poolPhase('n', { abandonLast: false }));
    const placements = abandonLastPlacements({
      formula: f,
      rounds: [[pool([fencer('a'), fencer('b')])], [pool([fencer('a', ABANDON), fencer('b')])]],
      stages: [],
      fencers: [fencer('a', ABANDON), fencer('b')],
    });
    expect(placements).toEqual([]);
  });

  it('issu du seul tableau arrêté clos (pas des poules d’avant) : concerné', () => {
    // s entre directement au tableau arrêté, sans jouer le tour 1, puis joue la nationale
    const f = formula(
      poolPhase('qualificative'),
      tableauPhase('tableau-qualificatif', { stopAt: 2 }),
      poolPhase('nationale', { abandonLast: true })
    );
    const input = (stages: TableauStageRecord[]) =>
      abandonLastPlacements({
        formula: f,
        rounds: [
          [pool([fencer('a'), fencer('b')])],
          [pool([fencer('s', ABANDON), fencer('a'), fencer('n')])],
        ],
        stages,
        fencers: [fencer('s', ABANDON), fencer('a'), fencer('b'), fencer('n')],
      });
    expect(input([stage(['s', 'a'])]).map(p => p.lastIds)).toEqual([['s']]);
    // Sans le tableau arrêté : s n'a joué aucune phase avant
    expect(input([])).toEqual([]);
  });

  it('tour pas encore tiré : aucun', () => {
    const f = formula(poolPhase('q'), poolPhase('n', { abandonLast: true }));
    expect(
      abandonLastPlacements({
        formula: f,
        rounds: [[pool([fencer('a')])]],
        stages: [],
        fencers: [fencer('a', ABANDON)],
      })
    ).toEqual([]);
  });
});

describe('place au classement final (docs/adr/0083)', () => {
  // Nationale : n1…n3 classés, f1 forfait (entrée directe), a1 et a2 abandons concernés ; puis
  // les éliminés d'avant : t1 (tableau arrêté), p1 et p2 (poules de la qualificative, ex aequo)
  const ranking = [
    row('n1', 1),
    row('a1', 2),
    row('n2', 3),
    row('a2', 4),
    row('n3', 5),
    row('f1', 6),
    row('t1', 7),
    row('p1', 8),
    row('p2', 8),
  ];
  const placement = {
    phaseIds: new Set(['n1', 'n2', 'n3', 'f1', 'a1', 'a2']),
    lastIds: ['a2', 'a1'],
  };

  it('juste après le dernier autre tireur de la phase (forfait compris), devant les éliminés d’avant', () => {
    const out = placeAbandonLast(ranking, [placement]);
    expect(out.map(r => r.fencer.id)).toEqual([
      'n1',
      'n2',
      'n3',
      'f1',
      'a2',
      'a1',
      't1',
      'p1',
      'p2',
    ]);
    // Une place chacun ; ex aequo d'avant gardés
    expect(out.map(r => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 8]);
  });

  it('sans placement : classement inchangé', () => {
    expect(placeAbandonLast(ranking, [])).toEqual(ranking);
    expect(placeAbandonLast(ranking, [{ phaseIds: new Set(['n1']), lastIds: ['x'] }])).toEqual(
      ranking
    );
  });

  it('originFinalRanking applique la règle après l’ordre des phases (Q5)', () => {
    const out = originFinalRanking(ranking, [], [], undefined, [placement]);
    expect(out.ranking.map(r => r.fencer.id).slice(3, 7)).toEqual(['f1', 'a2', 'a1', 't1']);
    expect(originFinalRanking(ranking, [], []).ranking).toEqual(ranking);
  });

  it('resultsRanking (écran) : même règle que le moteur', () => {
    const out = resultsRanking({
      overallRanking: ranking,
      activeSplitGroup: null,
      stageHistory: [],
      splitHistory: [],
      abandonLast: [placement],
    });
    expect(out.ranking.map(r => r.fencer.id).slice(3, 7)).toEqual(['f1', 'a2', 'a1', 't1']);
  });

  it('un exclu de la phase reste au bas sans rang, derrière les abandons concernés ; les autres renumérotés (F4d)', () => {
    const excluded = fencer('n2', { status: FencerStatus.EXCLUDED });
    const withExcluded = ranking.map(r => (r.fencer.id === 'n2' ? row(excluded, r.rank) : r));
    const out = finalRanking({
      finalResults: [],
      poolRanking: originFinalRanking(withExcluded, [], [], undefined, [placement]).ranking,
    });
    expect(out.map(e => e.fencer.id)).toEqual([
      'n1',
      'n3',
      'f1',
      'a2',
      'a1',
      't1',
      'p1',
      'p2',
      'n2',
    ]);
    expect(out.map(e => e.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, null]);
  });

  it('classement du tour inchangé : le classement reçu n’est pas modifié', () => {
    const before = ranking.map(r => ({ ...r }));
    placeAbandonLast(ranking, [placement]);
    originFinalRanking(ranking, [], [], undefined, [placement]);
    expect(ranking).toEqual(before);
  });
});
