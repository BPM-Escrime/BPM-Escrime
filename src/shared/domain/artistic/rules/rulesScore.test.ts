/**
 * BPM - Escrime - Moteur de calcul d'un `RulesProfile` (docs/adr/0125 § 1, 0087, 0088, 0090 § 4).
 * Licensed under GPL-3.0
 */

import { describe, expect, it } from 'vitest';
import {
  RulesProfileError,
  RulesSanctionError,
  rankRulesPerformances,
  rulesTimingProposalsOf,
  scoreRulesPerformance,
  type RulesBallot,
  type RulesPhraseMarks,
  type RulesProfile,
  type RulesSanction,
} from './index';
import { CHOREO, CLASSICAL, KATA } from './rules.fixtures';

const n2 = (mark: number | null) => ({
  n2: { story: mark, scenography: mark, space: mark, harmony: mark, interpretation: mark },
});
const phrase = (
  phraseId: string,
  classId: string,
  [actions, moves, gesture]: (number | null)[],
  missing?: boolean
): RulesPhraseMarks => ({ phraseId, classId, marks: { actions, moves, gesture }, missing });
const choreo = (judgeId: string, art: number, ...phrases: RulesPhraseMarks[]): RulesBallot => ({
  judgeId,
  phrases: phrases.length > 0 ? phrases : [phrase('p1', 'advanced', [3, 3, 4])],
  criteria: n2(art),
});
const late: RulesSanction = { decisionId: 'd1', reason: 'late_call' };

describe('chorégraphie : somme pondérée', () => {
  it('N1 = 2 × moyenne(note × coefficient) sur 20, N2 sur 10, total sur 30', () => {
    // (10 × 0,8 + 7 × 1) / 2 = 7,5 → 15 ; N2 = 8
    const s = scoreRulesPerformance(CHOREO, {}, [
      choreo('j1', 8, phrase('p1', 'simple', [3, 3, 4]), phrase('p2', 'advanced', [2, 2, 3])),
    ]);
    expect(s.components.n1).toBeCloseTo(15, 9);
    expect(s.components.n2).toBeCloseTo(8, 9);
    expect(s.final).toBeCloseTo(23, 9);
    expect(s).toMatchObject({ status: 'complete', provisional: false, penalty: 0 });
  });

  it('saisie absente ou hors barème : incomplet, jamais zéro', () => {
    const bad = scoreRulesPerformance(CHOREO, {}, [
      choreo('j1', 8, phrase('p1', 'simple', [null, 4, 1])),
      { judgeId: 'j2', phrases: [], criteria: n2(7.5) },
    ]);
    expect(bad).toMatchObject({ status: 'incomplete', final: null, combined: null });
    expect(bad.programs[0].judges[0].missing).toEqual([
      'phrase:p1:actions',
      'invalid:phrase:p1:moves',
      'invalid:phrase:p1:gesture',
    ]);
    expect(bad.programs[0].judges[1].missing).toContain('phrases');
    expect(bad.programs[0].judges[1].missing).toContain('invalid:criterion:story');
    expect(scoreRulesPerformance(CHOREO, {}, []).status).toBe('incomplete');
  });

  it('phrase non jouée : zéro compté, ou retirée de la moyenne dans une copie', () => {
    const ballots = [
      choreo('j1', 8, phrase('p1', 'advanced', [3, 3, 4]), phrase('p2', 'simple', [], true)),
    ];
    expect(scoreRulesPerformance(CHOREO, {}, ballots).components.n1).toBeCloseTo(10, 9);
    const copy: RulesProfile = {
      ...CHOREO,
      units: { ...CHOREO.units, missedPhrase: 'excludeFromMean' } as RulesProfile['units'],
    };
    expect(scoreRulesPerformance(copy, {}, ballots).components.n1).toBeCloseTo(20, 9);
    const none = [choreo('j1', 8, phrase('p1', 'simple', [], true))];
    expect(scoreRulesPerformance(copy, {}, none).status).toBe('incomplete');
  });

  it('extrêmes retirés sur la note combinée, seulement si l’épreuve le demande', () => {
    const ballots = [2, 6, 8, 10].map((art, i) => choreo(`j${i}`, art));
    expect(scoreRulesPerformance(CHOREO, {}, ballots).final).toBeCloseTo(26.5, 9);
    const s = scoreRulesPerformance(CHOREO, { dropExtremes: true }, ballots);
    expect(s.final).toBeCloseTo(27, 9);
    expect(s.programs[0].dropped.map(d => d.judgeId)).toEqual(['j0', 'j3']);
    expect(s.provisional).toBe(true);
    const three = scoreRulesPerformance(CHOREO, { dropExtremes: true }, ballots.slice(1));
    expect(three.programs[0].dropped).toEqual([]);
  });

  it('extrêmes retirés composante par composante', () => {
    const perComponent: RulesProfile = {
      ...CHOREO,
      jury: { ...CHOREO.jury, extremesStage: 'perComponent' },
    };
    const low = phrase('p1', 'advanced', [1, 1, 2]); // 4 → 8
    const mid = phrase('p1', 'advanced', [2, 2, 3]); // 7 → 14
    const top = phrase('p1', 'advanced', [3, 3, 4]); // 10 → 20
    const ballots = [
      choreo('a', 10, low),
      choreo('b', 6, mid),
      choreo('c', 4, mid),
      choreo('d', 0, top),
    ];
    const s = scoreRulesPerformance(perComponent, { dropExtremes: true }, ballots);
    expect(s.components).toEqual({ n1: 14, n2: 5 });
    expect(s.combined).toBeCloseTo(19, 9);
  });

  it('N3 refusé ; document invalide refusé par le calcul', () => {
    expect(() => scoreRulesPerformance(CHOREO, { n3Enabled: true }, [])).toThrow('n3_not_allowed');
    expect(() => scoreRulesPerformance({ ...CLASSICAL, mode: 'choreo' }, {}, [])).toThrow(
      RulesProfileError
    );
  });
});

describe('sanctions et bonus', () => {
  const ballots = [choreo('j1', 8)]; // 28
  const final = (sanctions: RulesSanction[], profile = CHOREO) =>
    scoreRulesPerformance(profile, {}, ballots, sanctions).final;

  it('le montant vient du catalogue du règlement, jamais de la décision', () => {
    expect(final([{ ...late, points: 9, eliminated: true }])).toBeCloseTo(27.5, 9);
    const copy = {
      ...CHOREO,
      cards: [{ ...CHOREO.cards[0], effect: { kind: 'points' as const, points: 2 } }],
    };
    expect(final([late], copy)).toBeCloseTo(26, 9);
  });

  it('même décision : remplacée, pas ajoutée', () => {
    expect(final([late, late])).toBeCloseTo(27.5, 9);
    expect(final([late, { ...late, decisionId: 'd2' }])).toBeCloseTo(27, 9);
  });

  it('motif hors catalogue ou carton désactivé refusé ; `other` exige des points', () => {
    const issueOf = (s: RulesSanction, profile = CHOREO) => {
      try {
        final([s], profile);
      } catch (e) {
        return e instanceof RulesSanctionError ? e.issue : e;
      }
      return null;
    };
    const off = { ...CHOREO, cards: [{ ...CHOREO.cards[0], enabled: false }] };
    expect(issueOf({ decisionId: 'd', reason: 'zz' })).toBe('reason_unknown');
    expect(issueOf(late, off)).toBe('reason_unknown');
    expect(issueOf({ decisionId: 'd', reason: 'other' })).toBe('points_required');
    expect(issueOf({ decisionId: 'd', reason: 'other', points: 1 })).toBeNull();
    expect(
      issueOf(
        { decisionId: 'd', reason: 'other', points: 1 },
        { ...CHOREO, allowOtherReason: false }
      )
    ).toBe('reason_unknown');
    expect(issueOf({ decisionId: 'd', reason: 'too_long' })).toBe('measure_required');
  });

  it('carton noir : éliminé, sans note finale', () => {
    const s = scoreRulesPerformance(CHOREO, {}, ballots, [{ decisionId: 'd', reason: 'injury' }]);
    expect(s).toMatchObject({ status: 'eliminated', final: null });
    expect(s.combined).toBeCloseTo(28, 9);
  });

  it('plancher zéro sur la note finale, selon le règlement', () => {
    const big = [{ decisionId: 'd', reason: 'other', points: 40 }];
    expect(final(big)).toBe(0);
    const open = { ...CHOREO, combination: { ...CHOREO.combination, finalFloorZero: false } };
    expect(final(big, open)).toBeCloseTo(-12, 9);
  });

  it('bonus d’une copie ajouté à la note finale, dans sa limite', () => {
    const copy = {
      ...CHOREO,
      bonuses: [{ id: 'green', label: 'Carton vert', points: 0.5, maxCount: 1 }],
    };
    const s = scoreRulesPerformance(copy, {}, ballots, [late], ['green', 'green']);
    expect(s.bonus).toBe(0.5);
    expect(s.final).toBeCloseTo(28, 9);
    expect(() => scoreRulesPerformance(CHOREO, {}, ballots, [], ['green'])).toThrow(
      'bonus_unknown'
    );
  });
});

describe('durées et opposition du règlement', () => {
  const of = (durationMs: number, oppositionMs: number, category = 'duel') =>
    rulesTimingProposalsOf(CHOREO, category, 'single', { durationMs, oppositionMs });

  it('propose par tranche entamée, d’après les bornes du document', () => {
    expect(of(240_000, 144_000)).toEqual([]);
    expect(of(251_000, 251_000)).toEqual([
      { decisionId: 'time:over_duration', reason: 'over_duration', measure: 11_000, points: 2 },
    ]);
    expect(of(250_000, 250_000)[0].points).toBe(1);
    // 60 % exigés, 50 % tenus : deux tranches de 5 %
    expect(of(200_000, 100_000)).toMatchObject([{ reason: 'missing_opposition', points: 2 }]);
    expect(of(200_000, 0, 'ensemble')).toEqual([]);
    expect(of(220_000, 0, 'ensemble')).toMatchObject([{ reason: 'over_duration', points: 1 }]);
    expect(of(999_000, 0, 'zz')).toEqual([]);
  });

  it('modifier une borne dans une copie change la proposition', () => {
    const [duel] = CHOREO.categories;
    const copy = {
      ...CHOREO,
      categories: [{ ...duel, timings: [{ ...duel.timings[0], maxMs: 300_000 }] }],
    };
    const measured = { durationMs: 251_000, oppositionMs: 251_000 };
    expect(rulesTimingProposalsOf(copy, 'duel', 'single', measured)).toEqual([]);
  });

  it('décidée, elle est déduite et rend la note provisoire', () => {
    const [proposal] = of(251_000, 251_000);
    const s = scoreRulesPerformance(
      { ...CHOREO, unconfirmedRules: [] },
      {},
      [choreo('j1', 8)],
      [proposal]
    );
    expect(s.final).toBeCloseTo(26, 9);
    expect(s.provisional).toBe(true);
    const card = { decisionId: 'd', reason: 'too_long', measure: 11_000 };
    expect(scoreRulesPerformance(CHOREO, {}, [choreo('j1', 8)], [card]).final).toBeCloseTo(26, 9);
  });
});

describe('classique : moyenne de deux programmes', () => {
  const mark = (phraseId: string, classId: string, m: number) => ({
    phraseId,
    classId,
    marks: { phrase: m },
  });
  const ballots: RulesBallot[] = [
    {
      judgeId: 'j1',
      program: 'technique',
      phrases: [mark('p1', 'simple', 10), mark('p2', 'simple', 5), mark('p3', 'advanced', 8)],
    },
    {
      judgeId: 'j1',
      program: 'free',
      phrases: [mark('p1', 'advanced', 6)],
      criteria: {
        free_artistic: {
          scenario: 8,
          staging: 8,
          costumes: 8,
          theatrical: 8,
          physical: 8,
          space: 8,
        },
      },
    },
  ];

  it('moyenne par niveau, Libre = (technique + artistique) / 2', () => {
    // Technique : (7,5 × 0,8 + 8) / 2 = 7 ; Libre : (6 + 8) / 2 = 7
    const s = scoreRulesPerformance(CLASSICAL, {}, ballots);
    expect(s.programs.map(p => p.score)).toEqual([7, 7]);
    expect(s.final).toBeCloseTo(7, 9);
    expect(s.provisional).toBe(true);
  });

  it('un programme manquant : incomplet', () => {
    expect(scoreRulesPerformance(CLASSICAL, {}, ballots.slice(0, 1)).status).toBe('incomplete');
  });
});

describe('Kata : cellules soustractives, note sur 100 ramenée sur 20', () => {
  const cells = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
  const each = <T>(v: T) => Object.fromEntries(cells.map(c => [c, v]));
  const clean = Array.from({ length: 6 }, () => ({}));
  // Un bulletin par passage (docs/adr/0088, amendement A4)
  const run1: RulesBallot = { judgeId: 'j1', program: 'run1', passes: each(clean) };
  const run2: RulesBallot = {
    judgeId: 'j1',
    program: 'run2',
    cellCriteria: { engagement: each({ fluidity: 8, interpretation: 8, focus: 4 }) },
  };

  it('sans faute : 75 + 20 = 95 → 19 ; toujours provisoire', () => {
    const s = scoreRulesPerformance(KATA, {}, [run1, run2]);
    expect(s.programs.map(p => p.program)).toEqual(['run1', 'run2']);
    expect(s.combined).toBeCloseTo(95, 9);
    expect(scoreRulesPerformance(KATA, {}, [run1]).status).toBe('incomplete');
    expect(s.components.technical).toBeCloseTo(75, 9);
    expect(s.components.engagement).toBeCloseTo(20, 9);
    expect(s.final).toBeCloseTo(19, 9);
    expect(s.provisional).toBe(true);
  });

  it('fautes, passe manquée à zéro, plancher par cellule, passe non saisie incomplète', () => {
    const technical = (c1: RulesBallot['passes']) =>
      scoreRulesPerformance(KATA, {}, [{ ...run1, passes: { ...each(clean), ...c1 } }, run2]);
    const faults = technical({ c1: [{ faults: { form: 1, posture: 2 } }, ...clean.slice(1)] });
    expect(faults.components.technical).toBeCloseTo(72.5, 9);
    const missed = technical({ c1: [{ missed: true }, ...clean.slice(1)] });
    expect(missed.components.technical).toBeCloseTo(75 - 12.5 / 6, 9);
    const floored = technical({ c1: [{ faults: { form: 20 } }, ...clean.slice(1)] });
    expect(floored.components.technical).toBeCloseTo(62.5, 9);
    const absent = technical({ c1: [null, ...clean.slice(1)] });
    expect(absent.programs[0].judges[0].missing).toEqual(['pass:c1:1']);
    expect(technical({ c1: [{ faults: { zz: 1 } }, ...clean.slice(1)] }).status).toBe('incomplete');
  });

  it('pénalités avant ÷ 5, limitées en nombre ; cartons après', () => {
    const exits = [1, 2, 3, 4].map(n => ({ decisionId: `e${n}`, reason: 'area_exit' }));
    const s = scoreRulesPerformance(
      KATA,
      {},
      [run1, run2],
      [
        ...exits,
        { decisionId: 's', reason: 'salute_forgotten' },
        { decisionId: 'g', reason: 'blade_ground_hit' },
      ]
    );
    // (95 − 15 − 10) / 5 − 0,5
    expect(s.final).toBeCloseTo(13.5, 9);
    expect(s.penalty).toBeCloseTo(5.5, 9);
  });
});

describe('classement', () => {
  const run = (
    id: string,
    art: number,
    phraseMarks: number[],
    sanctions: RulesSanction[] = []
  ) => ({
    id,
    score: scoreRulesPerformance(
      CHOREO,
      {},
      [choreo('j1', art, phrase('p1', 'advanced', phraseMarks))],
      sanctions
    ),
  });

  it('note, puis cascade du règlement, puis jury', () => {
    const other = { decisionId: 'd', reason: 'other', points: 2 };
    const rows = rankRulesPerformances(CHOREO, [
      run('penalty', 6, [3, 3, 4], [other]), // 24
      run('low_n1', 8, [2, 2, 4]), // 24
      run('high_n1', 4, [3, 3, 4]), // 24
      run('tie1', 5, [2, 2, 3]), // 19
      run('tie2', 5, [2, 2, 3]),
      run('out', 5, [2, 2, 3], [{ decisionId: 'd', reason: 'injury' }]),
    ]);
    expect(rows.map(r => [r.id, r.rank, r.tieBreak?.kind, r.juryRequired])).toEqual([
      ['high_n1', 1, undefined, false],
      ['low_n1', 2, 'componentScore', false],
      ['penalty', 3, 'noPenalty', false],
      ['tie1', 4, undefined, true],
      ['tie2', 4, undefined, true],
    ]);
  });

  it('Kata : moins de points de pénalité d’abord', () => {
    const item = (id: string, penalty: number, technical: number) => ({
      id,
      score: { final: 15, penalty, components: { technical, engagement: 1 } },
    });
    const rows = rankRulesPerformances(KATA, [
      item('a', 2, 70),
      item('b', 1, 60),
      item('c', 1, 65),
    ]);
    expect(rows.map(r => r.id)).toEqual(['c', 'b', 'a']);
    expect(rows[2].tieBreak).toEqual({ kind: 'lowestPenaltyPoints' });
  });
});

describe('règles non confirmées hors du calcul (docs/adr/0125 § 3)', () => {
  it('effectifs et taille du jury ne rendent pas la note provisoire ; barème et plancher, si', () => {
    const provisional = (unconfirmedRules: RulesProfile['unconfirmedRules']) =>
      scoreRulesPerformance({ ...CHOREO, unconfirmedRules }, {}, [
        choreo('j1', 8, phrase('p1', 'advanced', [3, 3, 4])),
      ]).provisional;
    expect(provisional(['category_limits', 'jury_size'])).toBe(false);
    expect(provisional(['phrase_marks'])).toBe(true);
    expect(provisional(['final_floor'])).toBe(true);
  });
});

describe('durée trop courte', () => {
  it('propose par tranche entamée sous le minimum du règlement', () => {
    const copy = {
      ...CHOREO,
      formulaPenalties: CHOREO.formulaPenalties
        .filter(f => f.measure === 'overDuration')
        .map(f => ({ ...f, measure: 'underDuration' as const })),
    };
    const min = CHOREO.categories[0].timings[0].minMs!;
    const of = (durationMs: number) =>
      rulesTimingProposalsOf(copy, 'duel', 'single', { durationMs, oppositionMs: durationMs });
    expect(of(min)).toEqual([]);
    expect(of(min - 1_000)).toMatchObject([{ measure: 1_000, points: 1 }]);
  });
});

describe('motif libre et pénalités de temps par programme', () => {
  it('`other` éliminatoire exige aussi des points', () => {
    const sanction = { decisionId: 'd', reason: 'other', eliminated: true };
    expect(() => scoreRulesPerformance(CHOREO, {}, [choreo('j1', 8)], [sanction])).toThrow(
      RulesSanctionError
    );
  });

  it('deux programmes en dépassement : deux identifiants distincts', () => {
    const [category] = CLASSICAL.categories;
    const copy = {
      ...CLASSICAL,
      categories: [
        {
          ...category,
          timings: (['technique', 'free'] as const).map(program => ({
            program,
            minMs: null,
            maxMs: 1_000,
            slotMs: null,
          })),
        },
      ],
      formulaPenalties: CHOREO.formulaPenalties.filter(f => f.measure === 'overDuration'),
    };
    const ids = (['technique', 'free'] as const).flatMap(program =>
      rulesTimingProposalsOf(copy, category.id, program, {
        durationMs: 2_000,
        oppositionMs: 0,
      }).map(p => p.decisionId)
    );
    expect(ids).toEqual(['time:over_duration:technique', 'time:over_duration:free']);
  });
});
