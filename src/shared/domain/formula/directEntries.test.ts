/**
 * Entrées directes : entrants d'une phase, ordre d'entrée en blocs, déroulé à plusieurs tableaux,
 * classement final par phase atteinte (docs/adr/0048). Domaine pur.
 */
import { describe, expect, it } from 'vitest';
import { FencerStatus, Gender, type Fencer, type PoolRanking } from '../../types';
import type { DirectEntry, FormulaV2, PoolRoundPhase, TableauPhase } from './formulaV2';
import {
  composeEntryRanking,
  initialEntryOrder,
  isEntryOrderProvisional,
  directFromPhase,
  directEntrantsAfterStages,
  phaseEntrants,
  entryRows,
  fillCount,
  simulationEntriesOf,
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

describe('entrées par numéros de série et complément de l’effectif (ADR-0082)', () => {
  /** Tireur de numéro de série `ranking` (undefined : non classé) */
  const serial = (id: string, ranking?: number): Fencer => ({ ...fencer(0), id, ranking });
  /** Top 64 FIE (936 à 999), classés FFE (1001…), puis non classés : ordre d'entrée de l'épreuve */
  const field = (fie: number, ffe: number, unranked: number) => [
    ...Array.from({ length: fie }, (_, i) => serial(`fie${i + 1}`, 936 + i)),
    ...Array.from({ length: ffe }, (_, i) => serial(`ffe${i + 1}`, 1001 + i)),
    ...Array.from({ length: unranked }, (_, i) => serial(`nr${i + 1}`)),
  ];
  const ids = (rows: readonly PoolRanking[]) => rows.map(r => r.fencer.id);
  /** Classement de la qualificative : q1…qN, rang = place */
  const qualificative = (n: number) =>
    Array.from({ length: n }, (_, i) => row(serial(`q${i + 1}`, 5000 + i), i + 1));
  const serialCtx = (
    list: Fencer[],
    opts: {
      absent?: string[];
      qualif?: PoolRanking[] | null;
      /** Classement du tableau arrêté clos (phase d'index 1) */
      stage?: PoolRanking[] | null;
    } = {}
  ): EntryContext => ({
    initial: list.map((f, i) => row(f, i + 1)),
    phaseRanking: index =>
      index === 0 ? (opts.qualif ?? null) : index === 1 ? (opts.stage ?? null) : null,
    present: id => !(opts.absent ?? []).includes(id),
  });
  const entry = (patch: Partial<DirectEntry>): DirectEntry => ({ from: 'initial', ...patch });

  describe('sélection par numéros de série', () => {
    const f = formula(pool('p'), tableau('t'));
    const c = serialCtx(field(4, 5, 3));

    it('intervalle, bornes comprises ; bornes absentes : depuis le plus petit, jusqu’au plus grand', () => {
      expect(ids(entryRows(f, entry({ serials: { to: 1000 } }), c))).toEqual([
        'fie1',
        'fie2',
        'fie3',
        'fie4',
      ]);
      expect(ids(entryRows(f, entry({ serials: { from: 1001 } }), c))).toEqual([
        'ffe1',
        'ffe2',
        'ffe3',
        'ffe4',
        'ffe5',
      ]);
      // Bornes comprises : 939 (fie4) à 1002 (ffe2)
      expect(ids(entryRows(f, entry({ serials: { from: 939, to: 1002 } }), c))).toEqual([
        'fie4',
        'ffe1',
        'ffe2',
      ]);
      expect(ids(entryRows(f, entry({ serials: { from: 937, to: 937 } }), c))).toEqual(['fie2']);
      // Sans borne : tous les classés
      expect(entryRows(f, entry({ serials: {} }), c)).toHaveLength(9);
    });

    it('count : les premiers dans l’ordre d’entrée de l’épreuve, parmi ceux de l’intervalle', () => {
      expect(ids(entryRows(f, entry({ serials: { to: 1000 }, count: 2 }), c))).toEqual([
        'fie1',
        'fie2',
      ]);
      expect(ids(entryRows(f, entry({ serials: { from: 1001 }, count: 3 }), c))).toEqual([
        'ffe1',
        'ffe2',
        'ffe3',
      ]);
      // count au-delà de l'intervalle : tout l'intervalle
      expect(entryRows(f, entry({ serials: { to: 1000 }, count: 16 }), c)).toHaveLength(4);
      // L'ordre d'entrée prime sur l'ordre des numéros : épreuve dont l'ordre est inversé
      const reversed = serialCtx([...field(4, 5, 3)].reverse());
      expect(ids(entryRows(f, entry({ serials: { to: 1000 }, count: 2 }), reversed))).toEqual([
        'fie4',
        'fie3',
      ]);
    });

    it('non classés : jamais pris, même sans borne ni plafond', () => {
      for (const e of [
        entry({ serials: {} }),
        entry({ serials: { from: 1 } }),
        entry({ serials: { to: 99999 }, count: 100 }),
      ]) {
        expect(ids(entryRows(f, e, c)).some(id => id.startsWith('nr'))).toBe(false);
      }
      // Un numéro 0 ou négatif n'est pas un numéro de série (même règle que l'ordre d'entrée)
      const odd = serialCtx([serial('zero', 0), serial('neg', -3), serial('ok', 7)]);
      expect(ids(entryRows(f, entry({ serials: {} }), odd))).toEqual(['ok']);
    });

    it('un tireur qui a joué une phase antérieure n’entre plus par son numéro : son ranking est devenu un rang d’entrée', () => {
      const g = formula(
        pool('q'),
        tableau('tq', { stopAt: 8 }),
        pool('n', { target: 12, entries: [entry({ serials: { to: 1000 }, count: 3 })] }),
        tableau('t')
      );
      // « jou » a joué la qualificative, puis le tableau arrêté a écrit son rang d'entrée (5) dans
      // son ranking : sans cette règle il prendrait la place du FIE suivant
      const jou = serial('jou', 5);
      const list = [
        serial('fie1', 936),
        jou,
        serial('fie2', 937),
        serial('fie3', 938),
        ...field(0, 2, 0),
      ];
      const before = serialCtx(list);
      expect(ids(entryRows(g, (g.phases[2] as PoolRoundPhase).entries![0], before))).toEqual([
        'fie1',
        'jou',
        'fie2',
      ]);
      const after = serialCtx(list, { qualif: [row(jou, 1)] });
      expect(ids(entryRows(g, (g.phases[2] as PoolRoundPhase).entries![0], after))).toEqual([
        'fie1',
        'fie2',
        'fie3',
      ]);
    });

    it('phaseEntrants : un bloc par entrée, absents retirés mais comptés dans count', () => {
      const g = formula(
        pool('q'),
        pool('n', {
          entries: [
            entry({ serials: { to: 1000 }, count: 3 }),
            entry({ serials: { from: 1001 }, count: 2 }),
          ],
        }),
        tableau('t')
      );
      const out = phaseEntrants(g, 1, serialCtx(field(4, 5, 3), { absent: ['fie2', 'ffe1'] }));
      expect(out.blocks.map(ids)).toEqual([['fie1', 'fie3'], ['ffe2']]);
      expect(out.excluded.has('fie4')).toBe(false);
      expect(out.excluded.has('fie2') && out.excluded.has('ffe1')).toBe(true);
    });
  });

  describe('entrée qui complète l’effectif (fill)', () => {
    /** 23.2 : qualificative, tableau arrêté à 64, nationale de 96 */
    const nationale = (patch: Partial<PoolRoundPhase> = {}, stopAt = 64) =>
      formula(
        pool('q'),
        tableau('tq', { stopAt }),
        pool('n', {
          target: 96,
          entries: [
            entry({ serials: { to: 1000 }, count: 16 }),
            entry({ serials: { from: 1001 }, count: 16 }),
            { from: 'q', ranks: { from: 1, fill: true }, ties: 'initial_ranking' },
          ],
          ...patch,
        }),
        tableau('t')
      );
    const fillEntry = (f: FormulaV2) => entriesOfPhase(f, 2)[2];
    const entriesOfPhase = (f: FormulaV2, i: number) => (f.phases[i] as PoolRoundPhase).entries!;

    it('nombre = cible − entrées initial présentes − restants du tableau arrêté', () => {
      const f = nationale();
      // 5 du top 64 FIE, 20 classés FFE (16 entrent) : 96 − 21 − 64 = 11
      const c = serialCtx(field(5, 20, 50), { qualif: qualificative(100) });
      expect(fillCount(f, fillEntry(f), c)).toBe(11);
      expect(ids(entryRows(f, fillEntry(f), c))).toEqual(
        Array.from({ length: 11 }, (_, i) => `q${i + 1}`)
      );
      // Tableau arrêté à 60 : 4 de plus
      const g = nationale({}, 60);
      expect(fillCount(g, fillEntry(g), c)).toBe(15);
    });

    it('n FIE présents < 16 : plus de places complétées ; > 16 : seuls 16 entrent', () => {
      const f = nationale();
      // 2 du top 64 FIE, 16 FFE : 96 − 18 − 64 = 14
      expect(
        fillCount(f, fillEntry(f), serialCtx(field(2, 20, 50), { qualif: qualificative(100) }))
      ).toBe(14);
      // 20 du top 64 FIE : 16 entrent (les 4 autres jouent la qualificative), 96 − 32 − 64 = 0
      const many = serialCtx(field(20, 20, 50), { qualif: qualificative(100) });
      expect(ids(entryRows(f, entriesOfPhase(f, 2)[0], many))).toEqual(
        Array.from({ length: 16 }, (_, i) => `fie${i + 1}`)
      );
      expect(fillCount(f, fillEntry(f), many)).toBe(0);
      expect(entryRows(f, fillEntry(f), many)).toEqual([]);
    });

    it('0 au plus bas : jamais négatif, même si la cible est déjà atteinte', () => {
      const f = nationale({ target: 70 });
      const c = serialCtx(field(20, 20, 50), { qualif: qualificative(100) });
      expect(fillCount(f, fillEntry(f), c)).toBe(0);
      expect(entryRows(f, fillEntry(f), c)).toEqual([]);
    });

    it('forfait d’une entrée initial : X augmente d’un', () => {
      const f = nationale();
      const all = serialCtx(field(5, 20, 50), { qualif: qualificative(100) });
      const forfait = serialCtx(field(5, 20, 50), {
        qualif: qualificative(100),
        absent: ['fie3'],
      });
      expect(fillCount(f, fillEntry(f), all)).toBe(11);
      expect(fillCount(f, fillEntry(f), forfait)).toBe(12);
      expect(ids(entryRows(f, fillEntry(f), forfait))).toHaveLength(12);
      // Un forfait parmi les 16 FFE : de même
      const ffeOut = serialCtx(field(5, 20, 50), { qualif: qualificative(100), absent: ['ffe2'] });
      expect(fillCount(f, fillEntry(f), ffeOut)).toBe(12);
    });

    it('nombre fixé à la coupe : tableau arrêté clos, un forfait d’une entrée initial ne change plus les X', () => {
      const f = nationale();
      const qualif = qualificative(100);
      // Tableau qualificatif clos : les 69 tireurs des poules au-delà des 11 premiers y sont entrés
      const stage = qualif.slice(11, 80);
      const open = { qualif, absent: ['fie3'] };
      // Avant la clôture : le nombre se calcule, le forfait ajoute un X (12) qui est un futur entrant
      const before = serialCtx(field(5, 20, 50), open);
      expect(fillCount(f, fillEntry(f), before)).toBe(12);
      // Après la clôture : les mêmes X (q1 à q11), avec ou sans forfait, aucun doublon avec le tableau
      const after = serialCtx(field(5, 20, 50), { ...open, stage });
      const noForfait = serialCtx(field(5, 20, 50), { qualif, stage });
      const expected = Array.from({ length: 11 }, (_, i) => `q${i + 1}`);
      expect(ids(entryRows(f, fillEntry(f), after))).toEqual(expected);
      expect(ids(entryRows(f, fillEntry(f), noForfait))).toEqual(expected);
      expect(fillCount(f, fillEntry(f), after)).toBe(11);
      const entered = new Set(ids(stage));
      for (const x of ids(entryRows(f, fillEntry(f), after))) expect(entered.has(x)).toBe(false);
      // phaseEntrants : un tireur de moins dans la nationale (forfait), pas un entrant du tableau repris
      const out = phaseEntrants(f, 2, after);
      expect(out.blocks.map(b => b.length)).toEqual([4, 16, 11]);
    });

    it('nombre fixé à la coupe : départage des ex aequo à la borne gardé après la clôture', () => {
      const f = nationale();
      // Rang 10 partagé par q10 à q13 (ranking 4000, 3000, 2000, 1000) : X = 11 prend q13 et q12
      const q = qualificative(100).map((r, i) => ({
        ...r,
        rank: i < 9 ? i + 1 : i < 13 ? 10 : i + 1 - 3,
        fencer: {
          ...r.fencer,
          ranking: i >= 9 && i <= 12 ? [4000, 3000, 2000, 1000][i - 9] : r.fencer.ranking,
        },
      }));
      // Les non retenus du groupe (q10, q11) jouent le tableau, avec le reste jusqu'à q80
      const stage = q.slice(9, 80).filter(r => !['q12', 'q13'].includes(r.fencer.id));
      const c = serialCtx(field(5, 20, 50), { qualif: q, stage });
      expect(ids(entryRows(f, fillEntry(f), c))).toEqual([
        ...Array.from({ length: 9 }, (_, i) => `q${i + 1}`),
        'q12',
        'q13',
      ]);
    });

    it('null : entrée sans fill, entrée initial, phase sans cible ou sans tableau arrêté avant elle', () => {
      const f = nationale();
      const c = serialCtx(field(5, 20, 50), { qualif: qualificative(100) });
      expect(fillCount(f, entriesOfPhase(f, 2)[0], c)).toBeNull();
      expect(fillCount(f, { from: 'initial', ranks: { from: 1, fill: true } }, c)).toBeNull();
      const noTarget = nationale({ target: undefined });
      expect(fillCount(noTarget, fillEntry(noTarget), c)).toBeNull();
      const noStop = nationale({}, 0);
      (noStop.phases[1] as TableauPhase).stopAt = undefined;
      expect(fillCount(noStop, fillEntry(noStop), c)).toBeNull();
    });

    it('ex aequo à la borne de X : départagés par le classement initial (ties initial_ranking)', () => {
      const f = nationale();
      // 5 FIE, 20 FFE : X = 11. Qualificative : rangs 1 à 9, puis quatre ex aequo au rang 10
      const q = qualificative(30).map((r, i) => ({
        ...r,
        rank: i < 9 ? i + 1 : i < 13 ? 10 : i + 1 - 3,
        fencer: {
          ...r.fencer,
          ranking:
            i === 9 ? 4000 : i === 10 ? 3000 : i === 11 ? 2000 : i === 12 ? 1000 : r.fencer.ranking,
        },
      }));
      const c = serialCtx(field(5, 20, 50), { qualif: q });
      // 2 places pour q10 à q13 (ranking 4000, 3000, 2000, 1000) : les deux mieux classés
      expect(ids(entryRows(f, fillEntry(f), c))).toEqual([
        ...Array.from({ length: 9 }, (_, i) => `q${i + 1}`),
        'q13',
        'q12',
      ]);
      // Sans « ties » : coupe par position
      const g = nationale();
      delete (entriesOfPhase(g, 2)[2] as DirectEntry).ties;
      expect(ids(entryRows(g, fillEntry(g), c)).slice(9)).toEqual(['q10', 'q11']);
    });

    it('phaseEntrants : sans qualifierCount avec fill (la phase précédente donne son effectif)', () => {
      const f = nationale();
      const c = serialCtx(field(5, 20, 50), { qualif: qualificative(100) });
      const out = phaseEntrants(f, 2, c);
      expect(out.blocks.map(b => b.length)).toEqual([5, 16, 11]);
      expect(out.qualifierCount).toBeUndefined();
      // Même formule avec une plage fixe : l'effectif cible s'applique comme avant
      const fixed = nationale({
        entries: [
          entry({ serials: { to: 1000 }, count: 16 }),
          entry({ serials: { from: 1001 }, count: 16 }),
          { from: 'q', ranks: { from: 1, to: 11 } },
        ],
      });
      expect(phaseEntrants(fixed, 2, c).qualifierCount).toBe(96 - 32);
    });

    it('phaseEntrants de la phase suivant la source : les X sont écartés des qualifiés', () => {
      const f = nationale();
      const c = serialCtx(field(5, 20, 50), { qualif: qualificative(100) });
      // Tableau qualificatif (index 1) : les 21 initial et les 11 X n'y jouent pas
      const excluded = phaseEntrants(f, 1, c).excluded;
      expect(excluded.size).toBe(21 + 11);
      expect(excluded.has('q11') && !excluded.has('q12')).toBe(true);
    });
  });

  describe('simulationEntriesOf (simulation sans tireurs)', () => {
    it('serials : count places de l’ordre d’entrée ; sans count, la taille de l’intervalle', () => {
      const f = formula(
        pool('q'),
        pool('n', {
          entries: [
            entry({ serials: { to: 1000 }, count: 16 }),
            entry({ serials: { from: 10, to: 14 } }),
            entry({ serials: { from: 1001 } }),
          ],
        }),
        tableau('t')
      );
      expect(simulationEntriesOf(f, 1)).toEqual([
        { from: 'initial', ranks: { from: 1, to: 16 } },
        { from: 'initial', ranks: { from: 1, to: 5 } },
        { from: 'initial', ranks: { from: 1, to: 0 } },
      ]);
    });

    it('fill : borné par cible − entrées initial − restants du tableau arrêté', () => {
      const f = formula(
        pool('q'),
        tableau('tq', { stopAt: 64 }),
        pool('n', {
          target: 100,
          entries: [
            entry({ serials: { to: 1000 }, count: 16 }),
            entry({ serials: { from: 1001 }, count: 16 }),
            { from: 'q', ranks: { from: 1, fill: true } },
          ],
        }),
        tableau('t')
      );
      // 100 − 32 − 64 = 4
      expect(simulationEntriesOf(f, 2)[2]).toEqual({ from: 'q', ranks: { from: 1, to: 4 } });
      // Cible déjà atteinte : plage vide
      const full = {
        ...f,
        phases: f.phases.map(p => (p.id === 'n' ? { ...p, target: 90 } : p)),
      } as FormulaV2;
      expect(simulationEntriesOf(full, 2)[2]).toEqual({ from: 'q', ranks: { from: 1, to: 0 } });
    });

    it('plage de places : inchangée (to absent gardé)', () => {
      const f = formula(
        pool('q'),
        pool('n', {
          entries: [entry({ ranks: { from: 1, to: 4 } }), { from: 'q', ranks: { from: 3 } }],
        }),
        tableau('t')
      );
      expect(simulationEntriesOf(f, 1)).toEqual([
        { from: 'initial', ranks: { from: 1, to: 4 } },
        { from: 'q', ranks: { from: 3 } },
      ]);
    });
  });

  describe('classement final : entrées serials et fill (ADR-0048, ADR-0082)', () => {
    const f = formula(
      pool('q'),
      tableau('tq', { stopAt: 2 }),
      pool('n', {
        target: 6,
        entries: [
          entry({ serials: { to: 1000 }, count: 1 }),
          entry({ serials: { from: 1001 }, count: 1 }),
          { from: 'q', ranks: { from: 1, fill: true } },
        ],
      }),
      tableau('t')
    );
    const field6 = [serial('fie1', 936), serial('ffe1', 1001), ...field(0, 0, 0)];
    const q = [
      row(serial('x1', 2000), 1),
      row(serial('x2', 2001), 2),
      row(serial('tA', 2002), 3),
      row(serial('tB', 2003), 4),
      row(serial('tC', 2004), 5),
      row(serial('tD', 2005), 6),
      row(serial('nr1', 2006), 7),
    ];
    const byId = (id: string) => q.find(r => r.fencer.id === id)!;
    const stageRows = ['tA', 'tB', 'tC', 'tD'].map(byId);
    const c = serialCtx([...field6, ...q.map(r => r.fencer)], { qualif: q, stage: stageRows });

    it('directEntrantsAfterStages : numéros de série (FIE, FFE) et X qui complète l’effectif', () => {
      // X = 6 − 2 − 2 = 2 : x1 et x2
      expect([...directEntrantsAfterStages(f, 1, c)].sort()).toEqual(
        ['ffe1', 'fie1', 'x1', 'x2'].sort()
      );
      // Sans étape close : rien
      expect(directEntrantsAfterStages(f, 0, c).size).toBe(0);
    });

    it('classés avec les restants de la phase atteinte, devant les éliminés du tableau et des poules', () => {
      const stage: TableauStageRecord = {
        kind: 'tableau',
        stopAt: 2,
        matches: [
          { a: 'tA', b: 'tD', w: 'tA' },
          { a: 'tB', b: 'tC', w: 'tB' },
        ].map((m, i) => ({
          id: `m${i}`,
          round: 4,
          position: i,
          fencerA: byId(m.a).fencer,
          fencerB: byId(m.b).fencer,
          scoreA: m.w === m.a ? 15 : 3,
          scoreB: m.w === m.a ? 3 : 15,
          winner: byId(m.w).fencer,
          isBye: false,
          seedA: 1,
          seedB: 2,
        })),
        eliminated: [
          { fencerId: 'tC', round: 4, seed: 3 },
          { fencerId: 'tD', round: 4, seed: 4 },
        ],
      };
      // Classement reçu (nationale éliminés compris) : directs mêlés aux autres
      const received = [...q, row(serial('fie1', 936), 8), row(serial('ffe1', 1001), 9)].map(
        (r, i) => ({ ...r, rank: i + 1 })
      );
      const later = directEntrantsAfterStages(f, 1, c);
      const without = rankAfterStages(received, [stage]).ranking.map(r => r.fencer.id);
      const withLater = rankAfterStages(received, [stage], later).ranking.map(r => r.fencer.id);
      // Sans les entrées directes, fie1 et ffe1 passeraient après les éliminés du tableau
      expect(without.indexOf('fie1')).toBeGreaterThan(without.indexOf('tC'));
      // Avec : devant eux, avec les restants du tableau, les éliminés du tableau (tC, tD) ensuite
      expect(withLater.slice(0, 6).sort()).toEqual(['ffe1', 'fie1', 'tA', 'tB', 'x1', 'x2'].sort());
      expect(withLater.slice(6)).toEqual(['tC', 'tD', 'nr1']);
    });
  });
});
