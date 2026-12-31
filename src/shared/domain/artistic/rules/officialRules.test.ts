/**
 * BPM - Escrime - Règlements officiels génériques (docs/adr/0125 § 3) et règlement posé sur une
 * épreuve (§ 5, § 6) : valeurs livrées, règles notables, équivalence avec le classique publié.
 * Licensed under GPL-3.0
 */

import { describe, expect, it } from 'vitest';
import { readChoreg, RulesProfileSchema, writeChoreg } from '../../../api/rulesProfileSchema';
import {
  ARTISTIC_EVENT as E,
  CHOREO_LASER_2026_2027_R2 as CHOREO,
  CLASSICAL_FFE_V4_1_R2 as CLASSICAL,
  getOfficialRules,
  isScorableRules,
  KATA_LASER_2026_2027 as KATA,
  listArtisticProfiles,
  OFFICIAL_RULES_PROFILES,
  personalRulesCopy,
  projectArtistic,
  publicViewOf,
  rulesReasonsOf,
  rulesScaleOf,
  scorableOfficialRules,
  standingsOf,
  type ArtisticReplayEvent,
  type RulesMarkInput,
  type RulesProfile,
} from '../index';

describe('officiels génériques (§ 3)', () => {
  it('quatre identifiants nouveaux, valides, exportables, distincts des profils publiés', () => {
    expect(OFFICIAL_RULES_PROFILES.map(p => p.id)).toEqual([
      'kata-laser-2026-2027',
      'kata-laser-2026-2027-r2',
      'choreo-laser-2026-2027-r2',
      'classical-ffe-v4.1-r2',
    ]);
    for (const p of OFFICIAL_RULES_PROFILES) {
      expect(p.builtin, p.id).toBe(true);
      expect(RulesProfileSchema.parse(p), p.id).toEqual(p);
      expect(readChoreg(writeChoreg(p))).toEqual(p);
      expect(listArtisticProfiles().some(x => x.id === p.id)).toBe(false);
      expect(getOfficialRules(p.id)).toBe(p);
    }
  });

  it('constantes figées en profondeur', () => {
    const frozen = (v: unknown): boolean =>
      typeof v !== 'object' || v === null || (Object.isFrozen(v) && Object.values(v).every(frozen));
    expect(frozen(OFFICIAL_RULES_PROFILES)).toBe(true);
  });

  it('valeurs sans article validé : listées, donc provisoires', () => {
    expect(KATA.unconfirmedRules).toEqual(['draft_proposal', 'timing_penalty_rounding']);
    expect(CHOREO.unconfirmedRules).toEqual([
      'extremes_removal',
      'timing_penalty_rounding',
      'phrase_marks',
      'criteria_step',
      'final_floor',
      'category_limits',
      'jury_size',
    ]);
    expect(CLASSICAL.unconfirmedRules).toEqual([
      'extremes_removal',
      'level_aggregation',
      'free_criteria_scale',
      'phrase_marks',
      'final_floor',
      'category_limits',
    ]);
  });

  it('valeurs de #3081 § 3.4', () => {
    const duration = (p: RulesProfile) =>
      p.categories.map(c => [
        c.id,
        c.minFighters,
        c.maxFighters,
        c.timings[0].minMs,
        c.timings[0].maxMs,
        c.timings[0].slotMs,
        c.opposition?.ratio ?? null,
      ]);
    expect(duration(CHOREO)).toEqual([
      ['duel', 2, 2, 120_000, 240_000, 600_000, 0.6],
      ['battle', 3, 6, 240_000, 420_000, 780_000, 0.5],
      ['ensemble', 3, 8, 150_000, 210_000, 780_000, null],
    ]);
    expect(duration(CLASSICAL)).toEqual([
      ['solo', 1, 1, 90_000, 240_000, null, null],
      ['duel', 2, 2, 90_000, 240_000, null, null],
      ['battle', 3, 8, 90_000, 240_000, null, null],
      ['ensemble', 3, 12, 90_000, 240_000, null, null],
    ]);
    // Aucune durée n'est donnée pour le Kata : rien d'inventé
    expect(KATA.categories[0].timings).toEqual([
      { program: 'run1', minMs: null, maxMs: null, slotMs: null },
      { program: 'run2', minMs: null, maxMs: null, slotMs: null },
    ]);
    const cards = (p: RulesProfile) =>
      ['yellow', 'red', 'black'].map(c => p.cards.filter(x => x.color === c).length);
    expect(cards(KATA)).toEqual([3, 4, 3]);
    expect(cards(CHOREO)).toEqual([5, 5, 4]);
    expect(CLASSICAL.cards).toEqual([]);
    for (const p of [KATA, CHOREO])
      for (const c of p.cards)
        expect(c.effect).toEqual(
          c.color === 'black'
            ? { kind: 'elimination' }
            : { kind: 'points', points: c.color === 'yellow' ? 0.5 : 1 }
        );
  });
});

describe('règlement notable de bout en bout (§ 6)', () => {
  const classical = (patch: Partial<RulesProfile>) =>
    isScorableRules({ ...personalRulesCopy(CLASSICAL, 'club'), ...patch });

  it('les quatre officiels et leurs copies', () => {
    expect(scorableOfficialRules()).toEqual(OFFICIAL_RULES_PROFILES);
    for (const p of OFFICIAL_RULES_PROFILES)
      expect(isScorableRules(personalRulesCopy(p, 'copie')), p.id).toBe(true);
  });

  it('copie Chorégraphie refusée dès qu’une règle dépasse la saisie', () => {
    const choreo = (patch: Partial<RulesProfile>) =>
      isScorableRules({ ...personalRulesCopy(CHOREO, 'club'), ...patch });
    const input = (value: RulesMarkInput, max = 10) => ({
      components: CHOREO.components.map(c =>
        c.kind === 'perUnitGrid'
          ? { ...c, criteria: [{ id: 'x', label: 'X', max, input: value }] }
          : c
      ),
    });
    expect(choreo(input({ kind: 'integer' }))).toBe(true);
    expect(choreo(input({ kind: 'step', step: 0.5 }))).toBe(true);
    // Trop de notes possibles, ou libres : pas de rangée de boutons
    expect(choreo(input({ kind: 'step', step: 0.1 }))).toBe(false);
    expect(choreo(input({ kind: 'free' }))).toBe(false);
    const [duel] = CHOREO.categories;
    expect(choreo({ categories: [duel] })).toBe(true);
    expect(choreo({ categories: [{ ...duel, id: 'trio' }] })).toBe(false);
    const viaCard = {
      ...CHOREO.cards[5],
      effect: { kind: 'formula' as const, formulaPenaltyId: 'over_duration' },
    };
    expect(choreo({ cards: [viaCard] })).toBe(false);
    expect(choreo({ cards: [{ ...viaCard, enabled: false }] })).toBe(true);
    const bonuses = [{ id: 'green', label: 'Vert', points: 1, maxCount: null }];
    expect(choreo({ bonuses })).toBe(false);
  });

  it('barème Chorégraphie : trois critères par phrase, catégories, N1 /20 et N2 /10', () => {
    const scale = rulesScaleOf(CHOREO);
    expect(scale).toMatchObject({
      discipline: 'laser_choreography',
      scoreFormulaId: 'weighted_sum',
      phraseMax: 10,
      componentMax: { n1: 20, n2: 10 },
      categories: [{ id: 'duel' }, { id: 'battle' }, { id: 'ensemble' }],
    });
    expect(scale.phraseCriteria?.map(c => [c.id, c.choices.map(x => x.points)])).toEqual([
      ['actions', [1, 2, 3]],
      ['moves', [1, 2, 3]],
      ['gesture', [2, 3, 4]],
    ]);
    // Officiel : libellés traduits par l'écran, aucun libellé du document
    expect(JSON.stringify(scale.phraseCriteria)).not.toContain('label');
    expect(rulesReasonsOf(CHOREO).every(r => r.label === undefined)).toBe(true);
    const own = rulesScaleOf(personalRulesCopy(CHOREO, 'club'), 2);
    expect(own.phraseCriteria?.[0]).toEqual({
      id: 'actions',
      label: 'Actions',
      max: 3,
      choices: [
        { points: 1, label: 'Faible' },
        { points: 2, label: 'Correct' },
        { points: 3, label: 'Bon' },
      ],
    });
  });

  it('copie classique refusée dès qu’une règle dépasse la saisie', () => {
    const bonuses = [{ id: 'green', label: 'Vert', points: 1, maxCount: null }];
    expect(classical({ bonuses })).toBe(false);
    expect(classical({ formulaPenalties: CHOREO.formulaPenalties })).toBe(false);
    expect(classical({ allowOtherReason: false })).toBe(false);
    const units = CLASSICAL.units as Extract<RulesProfile['units'], { kind: 'declaredPhrases' }>;
    expect(classical({ units: { ...units, missedPhrase: 'excludeFromMean' } })).toBe(false);
    expect(classical({ units: { ...units, minPhrases: 3 } })).toBe(false);
    expect(classical({ units: { ...units, classes: units.classes.slice(1) } })).toBe(false);
    const jury = { ...CLASSICAL.jury, extremesStage: 'perComponent' as const };
    expect(classical({ jury })).toBe(false);
    for (const patch of [{ displayDecimals: 3 }, { finalDivisor: 2 }])
      expect(classical({ combination: { ...CLASSICAL.combination, ...patch } })).toBe(false);
    const two = CLASSICAL.components.map(c =>
      c.kind === 'perUnitGrid'
        ? { ...c, criteria: [c.criteria[0], { ...c.criteria[0], id: 'x' }] }
        : c
    );
    expect(classical({ components: two })).toBe(false);
  });

  it('libellés : traduits pour un officiel, propres au règlement pour une copie', () => {
    const official = rulesScaleOf(CLASSICAL);
    expect(official.criteria.every(c => c.label === undefined)).toBe(true);
    expect([official.difficultyLabels, official.revision]).toEqual([undefined, undefined]);
    const own = rulesScaleOf(personalRulesCopy(CLASSICAL, 'club', 'Open'), 4);
    expect(own).toMatchObject({ id: 'club', label: 'Open', revision: 4 });
    expect(own.criteria[0]).toEqual({ id: 'scenario', label: 'Scénario', max: 10 });
    expect(own.difficultyLabels).toEqual({
      simple: 'Simple',
      complex: 'Complexe',
      advanced: 'Avancée',
    });
    expect(own.phraseMarks?.technique).toEqual({ max: 10, step: 0.5 });
  });
});

const CRITERIA = ['scenario', 'staging', 'costumes', 'theatrical', 'physical', 'space'];
const ev = (type: string, payload: Record<string, unknown>): ArtisticReplayEvent => ({
  type,
  payload,
});
const ballots = (performanceId: string, judgeId: string, technique: number, free: number) =>
  (['technique', 'free'] as const).map(program =>
    ev(E.ballotSubmitted, {
      performanceId,
      program,
      judgeId,
      phrases: [
        { phraseId: 'p1', difficulty: 'advanced', mark: technique },
        { phraseId: 'p2', difficulty: 'advanced', mark: technique - 1 },
        { phraseId: 'p3', difficulty: 'simple', mark: technique },
      ],
      criteria: program === 'free' ? Object.fromEntries(CRITERIA.map(c => [c, free])) : {},
      ballotVersion: 1,
    })
  );
const register = (performanceId: string, order: number, status = 'running') => [
  ev(E.performanceRegistered, { performanceId, title: performanceId, order, fencerIds: [] }),
  ev(E.statusChanged, { performanceId, status }),
];
const facts = [
  ...register('a', 1),
  ...ballots('a', 'j1', 8, 9),
  ...ballots('a', 'j2', 6.5, 7),
  ...ballots('a', 'j3', 9, 4),
  ...register('b', 2),
  ...ballots('b', 'j1', 9, 9),
  ...ballots('b', 'j2', 9.5, 9),
  ...ballots('b', 'j3', 7, 8.5),
  ev(E.penaltyDecided, { performanceId: 'b', decisionId: 'd', points: 1 }),
  ...register('out', 3),
  ...ballots('out', 'j1', 9, 9),
  ev(E.penaltyDecided, { performanceId: 'out', decisionId: 'd', points: 0, eliminated: true }),
];
const replay = (profile: Record<string, unknown>, events = facts) =>
  projectArtistic([
    ev(E.profileSet, profile),
    ev(E.juryComposed, { judgeIds: ['j1', 'j2', 'j3'], presidentId: 'j1' }),
    ...events,
  ]);

describe('épreuve à règlement générique (§ 5)', () => {
  it('mêmes notes, juges et rangs que le classique publié sur les mêmes bulletins', () => {
    for (const dropExtremes of [false, true]) {
      const generic = standingsOf(replay({ profileId: CLASSICAL.id, dropExtremes }));
      const published = standingsOf(replay({ profileId: 'classical-ffe-2024-v4.1', dropExtremes }));
      expect(generic.performances).toHaveLength(3);
      generic.performances.forEach((p, i) => {
        const q = published.performances[i];
        expect(p.score.status).toBe(q.score.status);
        expect(p.score.provisional).toBe(true);
        for (const program of ['technique', 'free'] as const) {
          expect(p[program]?.dropped).toEqual(q[program]?.dropped);
          p[program]!.judges.forEach((j, k) => {
            const other = q[program]!.judges[k];
            expect(j.judgeId).toBe(other.judgeId);
            expect(j.total).toBeCloseTo(other.total as number, 9);
          });
        }
        if (q.score.final === null) expect(p.score.final).toBeNull();
        else expect(p.score.final).toBeCloseTo(q.score.final, 9);
      });
      expect(generic.ranking.map(r => [r.id, r.rank])).toEqual(
        published.ranking.map(r => [r.id, r.rank])
      );
    }
  });

  it('règlement figé : la note suit le document du journal, pas l’officiel', () => {
    const copy = personalRulesCopy(CLASSICAL, 'club');
    const rules: RulesProfile = {
      ...copy,
      units: {
        ...(copy.units as Extract<RulesProfile['units'], { kind: 'declaredPhrases' }>),
        classes: [
          { id: 'simple', label: 'Simple', coefficient: 0.1 },
          { id: 'complex', label: 'Complexe', coefficient: 0.9 },
          { id: 'advanced', label: 'Avancée', coefficient: 1 },
        ],
      },
    };
    const own = standingsOf(replay({ profileId: 'club', rules, rulesRevision: 2 }));
    const official = standingsOf(replay({ profileId: CLASSICAL.id }));
    expect(own.performances[0].score.final).toBeLessThan(
      official.performances[0].score.final as number
    );
    expect(standingsOf(replay({ profileId: 'club' }))).toEqual({ performances: [], ranking: [] });
  });

  it('cartons du règlement : montant du catalogue, pénalité fixe bornée, motif libre', () => {
    const rules: RulesProfile = {
      ...personalRulesCopy(CLASSICAL, 'club'),
      cards: [
        {
          id: 'late',
          label: 'Retard',
          color: 'yellow',
          enabled: true,
          effect: { kind: 'points', points: 0.5 },
          appliesTo: 'final',
        },
        {
          id: 'off',
          label: 'Inactif',
          color: 'red',
          enabled: false,
          effect: { kind: 'points', points: 1 },
          appliesTo: 'final',
        },
      ],
      fixedPenalties: [
        { id: 'salute', label: 'Salut oublié', points: 1, maxCount: 1, appliesTo: 'final' },
      ],
    };
    expect(rulesReasonsOf(rules)).toEqual([
      { code: 'salute', label: 'Salut oublié', color: 'yellow', points: 1, eliminates: false },
      { code: 'late', label: 'Retard', color: 'yellow', points: 0.5, eliminates: false },
      { code: 'other', color: 'yellow', points: null, eliminates: false },
    ]);
    const incident = (reason: string, phraseId: string, points: number) => [
      ev(E.penaltyReported, {
        performanceId: 'a',
        reportId: `${reason}-${phraseId}`,
        program: 'free',
        phraseId,
        color: 'yellow',
        reason,
        authorId: 'j1',
      }),
      ev(E.incidentDecided, {
        performanceId: 'a',
        incidentId: `inc:free:${phraseId}:${reason}`,
        outcome: 'accepted',
        points,
        authorityId: 'dt',
      }),
    ];
    const [performance] = standingsOf(
      replay({ profileId: 'club', rules, rulesRevision: 1 }, [
        ...register('a', 1),
        ...ballots('a', 'j1', 9, 9),
        ...incident('late', 'p1', 0.5),
        ...incident('salute', 'p1', 1),
        ...incident('salute', 'p2', 1),
        ev(E.penaltyDecided, { performanceId: 'a', decisionId: 'd', points: 0.25 }),
      ])
    ).performances;
    const s = performance.score;
    // Au-delà du maximum : la ligne du rapport vaut 0 (docs/adr/0090 § 4)
    expect(performance.deducted).toMatchObject({
      'inc:free:p1:salute': 1,
      'inc:free:p2:salute': 0,
    });
    expect(s.penalty).toBeCloseTo(1.75, 9);
    expect(s.final).toBeCloseTo((s.meanTotal as number) - 1.75, 9);
  });

  it('public : provisoire, ni note ni rang ; aucun nom de règlement ni libellé', () => {
    const rules = personalRulesCopy(CLASSICAL, 'club', 'Open secret');
    const view = publicViewOf(
      replay({ profileId: 'club', rules, rulesRevision: 1 }, [
        ...register('a', 1, 'published'),
        ...ballots('a', 'j1', 9, 9),
      ])
    );
    expect(view.results).toMatchObject([{ final: null, rank: null, provisional: true }]);
    expect(JSON.stringify(view)).not.toContain('Open secret');
  });
});
