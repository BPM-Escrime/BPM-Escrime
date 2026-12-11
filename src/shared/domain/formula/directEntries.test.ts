/**
 * Entrées directes : entrants d'une phase, ordre d'entrée en blocs, déroulé à plusieurs tableaux,
 * classement final par phase atteinte (docs/adr/0048). Domaine pur.
 */
import { describe, expect, it } from 'vitest';
import { FencerStatus, Gender, type Fencer, type PoolRanking } from '../../types';
import type { FormulaV2, PoolRoundPhase, TableauPhase } from './formulaV2';
import {
  composeEntryRanking,
  initialEntryOrder,
  isEntryOrderProvisional,
  directFromPhase,
  phaseEntrants,
  entryOrderIssue,
  poolEntryOrder,
  poolRoundEntrants,
  type EntryContext,
} from './directEntries';
import { distributePools } from '../pools/poolDraw';
import { mulberry32 } from '../tableau/tableauDraw';
import { formulaSegment, nextTableauOf, stoppedTableauOf } from './formulaSteps';
import { rankAfterStages, type TableauStageRecord } from '../tableau/tableauStage';
import { finalRanking } from '../ranking/finalRanking';

const fencer = (n: number, status = FencerStatus.CHECKED_IN): Fencer =>
  ({
    id: `f${n}`,
    ref: n,
    lastName: `N${n}`,
    firstName: 'P',
    gender: Gender.MALE,
    nationality: 'FRA',
    ranking: n,
    status,
    createdAt: new Date(0),
    updatedAt: new Date(0),
  }) as Fencer;
const row = (f: Fencer, rank: number): PoolRanking => ({
  fencer: f,
  rank,
  victories: 0,
  defeats: 0,
  matchesPlayed: 0,
  touchesScored: 0,
  touchesReceived: 0,
  index: 0,
  ratio: 0,
});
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

const fencers = Array.from({ length: 40 }, (_, i) => fencer(i + 1));
/** Contexte : rang d'entrée = numéro ; classement de la phase 0 : f17, f18… (rang = place) */
const ctx = (absent: string[] = []): EntryContext => ({
  initial: fencers.map((f, i) => row(f, i + 1)),
  phaseRanking: index => (index === 0 ? fencers.slice(16).map((f, i) => row(f, i + 1)) : null),
  present: id => !absent.includes(id),
});

const fie = formula(
  pool('poules', { qualification: { mode: 'percentage', percentage: 70 } }),
  tableau('preliminaire', { stopAt: 32 }),
  tableau('principal', {
    entries: [
      { from: 'initial', ranks: { from: 1, to: 16 } },
      { from: 'poules', ranks: { from: 1, to: 16 } },
    ],
  })
);

describe('entrants d’une phase (ADR-0048)', () => {
  it('phase intermédiaire : entrées d’une phase ultérieure écartées (ni répartition, ni qualification)', () => {
    // Poules : exemptés FIE écartés ; leurs 16 premiers pas encore connus
    expect([...phaseEntrants(fie, 0, ctx()).excluded]).toEqual(fencers.slice(0, 16).map(f => f.id));
    // Préliminaire : exemptés et 16 premiers des poules écartés
    const prelim = phaseEntrants(fie, 1, ctx());
    expect(prelim.blocks).toEqual([]);
    expect(prelim.excluded.size).toBe(32);
    expect(prelim.excluded.has('f17') && prelim.excluded.has('f32')).toBe(true);
  });

  it('blocs dans l’ordre de « entries », à leur classement ; absents retirés', () => {
    const main = phaseEntrants(fie, 2, ctx(['f3']));
    expect(main.blocks.map(b => b.length)).toEqual([15, 16]);
    expect(main.blocks[0][0].fencer.id).toBe('f1');
    expect(main.blocks[1][0].fencer.id).toBe('f17');
    // Tireurs de la phase 0 qui rejoignent une phase ultérieure : jamais éliminés par sa coupe
    expect(directFromPhase(fie, 0, ctx()).size).toBe(16);
  });

  it('effectif cible : qualifiés = cible − entrées directes présentes', () => {
    const f = formula(
      pool('t1'),
      pool('t2', { target: 12, entries: [{ from: 'initial', ranks: { from: 1, to: 4 } }] }),
      tableau('t')
    );
    expect(phaseEntrants(f, 1, ctx()).qualifierCount).toBe(8);
    expect(phaseEntrants(f, 1, ctx(['f2'])).qualifierCount).toBe(9);
  });

  it('ordre d’entrée en blocs : rangs à la suite, ex aequo gardés dans un bloc', () => {
    const [a, b, c, d] = fencers;
    const out = composeEntryRanking([
      [row(a, 1), row(b, 2)],
      [row(c, 4), row(d, 4)],
    ]);
    expect(out.map(r => r.rank)).toEqual([1, 2, 3, 3]);
  });

  it('tour de poules : entrées en tête du serpentin, réservés écartés au premier tour', () => {
    const staggered = formula(
      pool('t1', { qualification: { mode: 'fixed_count', count: 12 } }),
      pool('t2', { entries: [{ from: 'initial', ranks: { from: 7, to: 12 } }] }),
      tableau('t')
    );
    const candidates = fencers.slice(0, 30);
    const first = poolRoundEntrants({
      formula: staggered,
      round: 1,
      candidates,
      ctx: ctx(),
      qualifiers: null,
    })!;
    expect(first.map(f => f.ranking)).toEqual(
      candidates.filter((_, i) => i < 6 || i >= 12).map(f => f.ranking)
    );
    const qualifiers = fencers.slice(12, 24).map((f, i) => row(f, i + 1));
    const second = poolRoundEntrants({
      formula: staggered,
      round: 2,
      candidates,
      ctx: ctx(),
      qualifiers,
    })!;
    expect(second.slice(0, 6).map(f => f.id)).toEqual(['f7', 'f8', 'f9', 'f10', 'f11', 'f12']);
    expect(second.map(f => f.ranking)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
  });
});

describe('déroulé à plusieurs tableaux (ADR-0048, ADR-0037 et 0042 amendées)', () => {
  it('tableau arrêté puis tableau : segment de chaque étape', () => {
    expect(stoppedTableauOf(fie)?.id).toBe('preliminaire');
    expect(stoppedTableauOf(fie, 1)).toBeNull();
    expect(nextTableauOf(fie, 1)?.id).toBe('principal');
    expect(formulaSegment(fie, 0)).toEqual({
      poolRounds: 1,
      hasDirectElimination: true,
      stopAt: 32,
    });
    expect(formulaSegment(fie, 1)).toEqual({ poolRounds: 1, hasDirectElimination: true });
    // Ancienne grammaire : tableau arrêté puis tours, plus de tableau après la clôture
    const old = formula(pool('a'), tableau('t', { stopAt: 8 }), pool('b'));
    expect(formulaSegment(old, 1)).toEqual({ poolRounds: 2, hasDirectElimination: false });
  });
});

describe('classement final par phase atteinte (ADR-0048)', () => {
  it('entrée directe éliminée à sa phase : devant les éliminés du tableau arrêté', () => {
    const [a, b, c, d, e] = fencers;
    const stage: TableauStageRecord = {
      kind: 'tableau',
      stopAt: 2,
      matches: [
        {
          id: 'm1',
          round: 4,
          position: 0,
          fencerA: a,
          fencerB: d,
          scoreA: 15,
          scoreB: 3,
          winner: a,
          isBye: false,
          seedA: 1,
          seedB: 4,
        },
        {
          id: 'm2',
          round: 4,
          position: 1,
          fencerA: b,
          fencerB: c,
          scoreA: 15,
          scoreB: 3,
          winner: b,
          isBye: false,
          seedA: 2,
          seedB: 3,
        },
      ],
      eliminated: [
        { fencerId: c.id, round: 4, seed: 3 },
        { fencerId: d.id, round: 4, seed: 4 },
      ],
    };
    // e : entrée directe au tour qui suit le tableau arrêté, classé ici après a et b
    const ranking = [a, b, e, c, d].map((f, i) => row(f, i + 1));
    expect(rankAfterStages(ranking, [stage]).ranking.map(r => r.fencer.id)).toEqual([
      'f1',
      'f2',
      'f3',
      'f4',
      'f5',
    ]);
    const out = rankAfterStages(ranking, [stage], new Set([e.id]));
    expect(out.ranking.map(r => r.fencer.id)).toEqual(['f1', 'f2', 'f5', 'f3', 'f4']);
    // Après un tableau final : les éliminés du tableau arrêté gardent « Tableau de 4 »
    const final = finalRanking({
      finalResults: [
        { rank: 1, fencer: a },
        { rank: 2, fencer: b },
        { rank: 3, fencer: e },
      ],
      poolRanking: out.ranking,
      stageEliminatedAt: out.eliminatedAt,
    });
    expect(final.map(r => [r.fencer.id, r.rank, r.eliminatedAt])).toEqual([
      ['f1', 1, undefined],
      ['f2', 2, undefined],
      ['f5', 3, undefined],
      ['f3', 4, 'Tableau de 4'],
      ['f4', 5, 'Tableau de 4'],
    ]);
  });
});

describe('ordre d’entrée de l’épreuve (ADR-0048 amendée)', () => {
  const field = [
    { ...fencer(1), ranking: 1 },
    { ...fencer(2), ranking: 2 },
    { ...fencer(3), ranking: 2 },
    { ...fencer(4), ranking: 2 },
    { ...fencer(5), ranking: undefined },
    { ...fencer(6), ranking: undefined },
    { ...fencer(7), ranking: 3 },
    fencer(8, FencerStatus.NOT_CHECKED_IN),
  ];

  it('gel avec hasard : ex aequo tirés, non classés après les classés, absents écartés', () => {
    const a = initialEntryOrder(field, undefined, mulberry32(1));
    const b = initialEntryOrder(field, undefined, mulberry32(3));
    expect(a).not.toEqual(b);
    for (const out of [a, b]) {
      expect(out).toHaveLength(7);
      expect(out[0]).toBe('f1');
      expect([...out.slice(1, 4)].sort()).toEqual(['f2', 'f3', 'f4']);
      expect(out[4]).toBe('f7');
      expect([...out.slice(5)].sort()).toEqual(['f5', 'f6']);
    }
  });

  it('sans hasard (aperçu) : par nom ; un ordre figé prime sur le hasard', () => {
    expect(initialEntryOrder(field)).toEqual(['f1', 'f2', 'f3', 'f4', 'f7', 'f5', 'f6']);
    expect(initialEntryOrder(field, ['f4', 'f1'], mulberry32(1))).toEqual(['f4', 'f1']);
  });
});

describe('ordre d’entrée provisoire (ADR-0048 amendée)', () => {
  const initial = formula(
    pool('t1'),
    pool('t2', { entries: [{ from: 'initial', ranks: { from: 1, to: 4 } }] }),
    tableau('t')
  );
  it('premier tour d’une formule à entrée initial, ordre pas encore figé', () => {
    expect(isEntryOrderProvisional(initial, 1, undefined)).toBe(true);
    // Figé par le moteur : l'écran lit l'ordre de l'état
    expect(isEntryOrderProvisional(initial, 1, ['a'])).toBe(false);
    expect(isEntryOrderProvisional(initial, 2, undefined)).toBe(false);
    // Sans entrée initial, le tour ne dépend pas de l'ordre
    expect(isEntryOrderProvisional(formula(pool('p'), tableau('t')), 1, undefined)).toBe(false);
    expect(isEntryOrderProvisional(undefined, 1, undefined)).toBe(false);
  });
});

describe('serpentin du premier tour : ordre d’entrée, non classés et ex aequo tirés (o.68.1, #2663)', () => {
  /** Rangs 1 à 4, trois ex aequo au rang 5, puis 9 non classés, inscrits dans l'ordre f1…f16 */
  const field = Array.from({ length: 16 }, (_, i) => ({
    ...fencer(i + 1),
    ranking: i < 4 ? i + 1 : i < 7 ? 5 : undefined,
  }));
  const ids = (list: readonly { id: string }[]) => list.map(f => f.id);
  const unranked = ids(field.slice(7));

  it('deux graines : deux ordres de non classés (et d’ex aequo) différents', () => {
    const a = poolEntryOrder(field, undefined, mulberry32(1));
    const b = poolEntryOrder(field, undefined, mulberry32(2));
    expect(ids(a.slice(7))).not.toEqual(ids(b.slice(7)));
    for (const out of [a, b]) {
      expect([...ids(out.slice(4, 7))].sort()).toEqual(['f5', 'f6', 'f7']);
      expect([...ids(out.slice(7))].sort()).toEqual([...unranked].sort());
    }
    // Plus l'ordre d'inscription : au moins une graine le quitte
    const seeds = [1, 2, 3, 4].map(seed => ids(poolEntryOrder(field, undefined, mulberry32(seed))));
    expect(seeds.some(o => o.slice(7).join() !== unranked.join())).toBe(true);
  });

  it('les classés gardent leur ordre, quelle que soit la graine', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(ids(poolEntryOrder(field, undefined, mulberry32(seed)).slice(0, 4))).toEqual([
        'f1',
        'f2',
        'f3',
        'f4',
      ]);
    }
  });

  it('même graine, même tirage (ordre et composition des poules)', () => {
    const order = (seed: number) => poolEntryOrder(field, undefined, mulberry32(seed));
    expect(ids(order(7))).toEqual(ids(order(7)));
    // Serpentin seul (sans séparation) : la composition suit l'ordre tiré
    const pools = (seed: number) =>
      distributePools(order(seed), {
        poolCount: 2,
        separation: [{ key: 'byRanking', enabled: true }],
        random: mulberry32(99),
      }).map(ids);
    expect(pools(7)).toEqual(pools(7));
    const many = new Set([1, 2, 3, 4, 5, 6].map(seed => JSON.stringify(pools(seed))));
    expect(many.size).toBeGreaterThan(1);
  });

  it('ordre figé réutilisé au retirage, graine ignorée ; pointés après le gel à leur rang', () => {
    const frozen = ids(poolEntryOrder(field, undefined, mulberry32(3)));
    for (const seed of [1, 2]) {
      expect(ids(poolEntryOrder(field, frozen, mulberry32(seed)))).toEqual(frozen);
    }
    // Pointés après le gel : non classé à la fin, classé 2 après le rang 2 ; l'ordre figé ne bouge pas
    const late = { ...fencer(17), ranking: undefined };
    const ranked = { ...fencer(18), ranking: 2 };
    const out = ids(poolEntryOrder([late, ranked, ...field], frozen, mulberry32(1)));
    expect(out).toEqual([...frozen.slice(0, 2), 'f18', ...frozen.slice(2), 'f17']);
  });

  it('ordre proposé par l’écran (ADR-0048 amendée le 2026-12-11) : seuls ex aequo et non classés permutés', () => {
    const drawn = ids(poolEntryOrder(field, undefined, mulberry32(9)));
    expect(entryOrderIssue(drawn, field)).toBeNull();
    // Ex aequo et non classés permutés : recevable
    const swapped = [...drawn.slice(0, 4), drawn[5], drawn[4], ...drawn.slice(6, 15), drawn[15]];
    expect(
      entryOrderIssue([...swapped.slice(0, 7), ...drawn.slice(7).reverse()], field)
    ).toBeNull();
    // Classés permutés, non classé avant un classé
    expect(entryOrderIssue([drawn[1], drawn[0], ...drawn.slice(2)], field)).toBe('rank');
    expect(entryOrderIssue([drawn[10], ...drawn.filter(x => x !== drawn[10])], field)).toBe('rank');
    // Oubli, répétition, inconnu, absent (non pointé)
    expect(entryOrderIssue(drawn.slice(1), field)).toBe('fencers');
    expect(entryOrderIssue([...drawn.slice(0, 15), drawn[0]], field)).toBe('fencers');
    expect(entryOrderIssue([...drawn.slice(0, 15), 'x'], field)).toBe('fencers');
    const absent = { ...fencer(20, FencerStatus.NOT_CHECKED_IN), ranking: undefined };
    expect(entryOrderIssue([...drawn, absent.id], [...field, absent])).toBe('fencers');
    expect(entryOrderIssue(drawn, [...field, absent])).toBeNull();
  });

  it('formule à entrées directes, premier tour sans bloc : tireurs libres dans l’ordre d’entrée', () => {
    const f = formula(pool('t1'), pool('t2', { target: 8 }), tableau('t'));
    const order = poolEntryOrder(field, undefined, mulberry32(5));
    const entryCtx: EntryContext = {
      initial: order.map((x, i) => row(x, i + 1)),
      phaseRanking: () => null,
      present: () => true,
    };
    const out = poolRoundEntrants({
      formula: f,
      round: 1,
      candidates: field,
      ctx: entryCtx,
      qualifiers: null,
    })!;
    expect(ids(out)).toEqual(ids(order));
  });
});
