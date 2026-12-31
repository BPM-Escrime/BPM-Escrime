/**
 * Chorégraphie r2 (docs/adr/0125 § 6) : journal rejoué, trois notes par phrase, N2, retrait des
 * extrêmes, pénalités à formule, départage, vue publique, chronométrage du règlement.
 */
import { describe, expect, it } from 'vitest';
import {
  ARTISTIC_EVENT as E,
  CHOREO_LASER_2026_2027_R2 as CHOREO,
  formulaReasonOf,
  normalizePhrases,
  patchPhrase,
  patchPhraseMarks,
  personalRulesCopy,
  phraseTotalOf,
  projectArtistic,
  publicViewOf,
  resultsReportOf,
  rulesSheetOf,
  rulesTimingLimitsOf,
  sameSheet,
  standingsOf,
  type ArtisticReplayEvent,
  type PhraseMark,
  type RulesProfile,
} from '../index';

const ev = (type: string, payload: Record<string, unknown>): ArtisticReplayEvent => ({
  type,
  payload,
});
const N2 = ['story', 'scenography', 'space', 'harmony', 'interpretation'];
type Level = [
  difficulty: PhraseMark['difficulty'],
  actions: number,
  moves: number,
  gesture: number,
];
const phrase = ([difficulty, actions, moves, gesture]: Level, i: number): PhraseMark => ({
  phraseId: `p${i + 1}`,
  difficulty,
  mark: actions + moves + gesture,
  marks: { actions, moves, gesture },
});
const ballot = (performanceId: string, judgeId: string, levels: Level[], n2: number) =>
  ev(E.ballotSubmitted, {
    performanceId,
    program: 'single',
    judgeId,
    phrases: levels.map(phrase),
    criteria: Object.fromEntries(N2.map(c => [c, n2])),
    ballotVersion: 1,
  });
const reg = (performanceId: string, order: number, status = 'validated') => [
  ev(E.performanceRegistered, {
    performanceId,
    title: performanceId,
    order,
    fencerIds: [],
    category: 'duel',
  }),
  ev(E.statusChanged, { performanceId, status }),
];
const replay = (events: ArtisticReplayEvent[], profile: Record<string, unknown> = {}) =>
  projectArtistic([ev(E.profileSet, { profileId: CHOREO.id, ...profile }), ...events]);

const BEST: Level[] = [['advanced', 3, 3, 4]];

describe('Chorégraphie r2 : note', () => {
  it('N1 = 2 × moyenne (somme des trois notes × coefficient), N2 = moyenne des critères', () => {
    const state = replay([
      ...reg('a', 1),
      // (10 × 0,8 + 8 × 0,9 + 9 × 1) / 3 × 2 = 16,1333 ; N2 8
      ballot(
        'a',
        'j1',
        [
          ['simple', 3, 3, 4],
          ['complex', 2, 3, 3],
          ['advanced', 3, 2, 4],
        ],
        8
      ),
      ballot('a', 'j2', [['advanced', 3, 2, 4]], 7),
    ]);
    const { score } = standingsOf(state).performances[0];
    expect(score.judges[0].n1).toBeCloseTo((8 + 7.2 + 9) * (2 / 3), 9);
    expect(score.judges[0].n2).toBeCloseTo(8, 9);
    expect(score.judges[1].total).toBeCloseTo(25, 9);
    expect(score.final).toBeCloseTo((24.2 * (2 / 3) + 8 + 25) / 2, 9);
    expect(score.meanN1).toBeCloseTo((24.2 * (2 / 3) + 18) / 2, 9);
    // Barème sans article validé : toujours provisoire
    expect(score.provisional).toBe(true);
    expect(score.status).toBe('complete');
  });

  it('note absente, hors niveau ou note de phrase seule : bulletin incomplet, jamais zéro', () => {
    for (const p of [
      { phraseId: 'p1', difficulty: 'simple', mark: 8 },
      { phraseId: 'p1', difficulty: 'simple', mark: null, marks: { actions: 3, moves: 3 } },
      {
        phraseId: 'p1',
        difficulty: 'simple',
        mark: 7,
        marks: { actions: 3, moves: 3, gesture: 1 },
      },
    ]) {
      const event = ballot('a', 'j1', BEST, 8);
      const state = replay([
        ...reg('a', 1),
        { ...event, payload: { ...event.payload, phrases: [p] } },
      ]);
      const { score } = standingsOf(state).performances[0];
      expect([score.status, score.final]).toEqual(['incomplete', null]);
      expect(score.judges[0].missing.join()).toMatch(/phrase:p1/);
    }
  });

  it('phrase manquante : zéro compté au dénominateur', () => {
    const event = ballot('a', 'j1', BEST, 10);
    const phrases = [
      ...BEST.map(phrase),
      { phraseId: 'p2', difficulty: 'simple', mark: 0, missing: true },
    ];
    const state = replay([...reg('a', 1), { ...event, payload: { ...event.payload, phrases } }]);
    expect(standingsOf(state).performances[0].score.final).toBeCloseTo(20, 9);
  });

  it('extrêmes retirés dès quatre juges, sur la note combinée du juge', () => {
    const events = [
      ...reg('a', 1),
      ...[2, 6, 8, 10].map((n, i) => ballot('a', `j${i}`, BEST, n)),
      ...reg('b', 2),
      ...[2, 6, 10].map((n, i) => ballot('b', `j${i}`, BEST, n)),
    ];
    const [a, b] = standingsOf(replay(events, { dropExtremes: true })).performances;
    expect(a.score.dropped).toEqual(['j0', 'j3']);
    expect(a.score.final).toBeCloseTo(27, 9);
    expect(b.score.dropped).toEqual([]);
  });

  it('égalité : sans pénalité, puis N1, puis N2, puis le jury', () => {
    const good: Level[] = [['advanced', 3, 3, 3]];
    const events = [
      ...reg('n2', 1),
      ballot('n2', 'j1', good, 10),
      ...reg('n1', 2),
      ballot('n1', 'j1', BEST, 8),
      ...reg('pen', 3),
      ballot('pen', 'j1', BEST, 9),
      ev(E.penaltyDecided, { performanceId: 'pen', decisionId: 'd', points: 1 }),
      ...reg('same', 4),
      ballot('same', 'j1', good, 10),
    ];
    const { ranking } = standingsOf(replay(events));
    expect(ranking.map(r => [r.id, r.rank, r.tieReason, r.juryRequired])).toEqual([
      ['n1', 1, undefined, false],
      ['n2', 2, 'n1', true],
      ['same', 2, undefined, true],
      ['pen', 4, 'no_penalty', false],
    ]);
  });

  it('plancher à zéro ; carton noir : éliminée ; public : ni note ni rang', () => {
    const events = [
      ...reg('low', 1, 'published'),
      ballot('low', 'j1', [['simple', 1, 1, 2]], 0),
      ev(E.penaltyDecided, { performanceId: 'low', decisionId: 'd', points: 50 }),
      ...reg('out', 2, 'published'),
      ballot('out', 'j1', BEST, 10),
      ev(E.penaltyDecided, { performanceId: 'out', decisionId: 'd', points: 0, eliminated: true }),
    ];
    const state = replay(events);
    const [low, out] = standingsOf(state).performances;
    expect(low.score.final).toBe(0);
    expect([out.score.status, out.score.final]).toEqual(['eliminated', null]);
    for (const r of publicViewOf(state).results)
      expect([r.final, r.rank, r.provisional]).toEqual([null, null, true]);
  });
});

describe('Chorégraphie r2 : pénalités à formule', () => {
  it('le montant se recalcule de l’écart journalisé ; rapport : motif et couleur', () => {
    const state = replay([
      ...reg('a', 1),
      ballot('a', 'j1', BEST, 10),
      ev(E.penaltyDecided, {
        performanceId: 'a',
        decisionId: 'time:over_duration',
        points: 2,
        eliminated: false,
        reason: 'over_duration',
        measure: 10_001,
      }),
      ev(E.penaltyDecided, {
        performanceId: 'a',
        decisionId: 'time:missing_opposition',
        points: 9,
        reason: 'missing_opposition',
        measure: 0.1,
      }),
    ]);
    // 2 tranches de 10 s entamées, puis 2 tranches de 5 %
    expect(standingsOf(state).performances[0].score.penalty).toBeCloseTo(4, 9);
    const [row] = resultsReportOf(state, 'validated').rows;
    expect(row.final).toBeCloseTo(26, 9);
    expect(row.penalties[0]).toMatchObject({ reason: 'over_duration', color: 'red', points: 2 });
    expect(row.programs).toMatchObject([{ program: 'single', judges: [{ n1: 20, n2: 10 }] }]);
  });

  it('même décision reprise : remplacée ; 0 point sans motif : annulée', () => {
    const late = (measure: number) =>
      ev(E.penaltyDecided, {
        performanceId: 'a',
        decisionId: 'time:over_duration',
        points: 1,
        reason: 'over_duration',
        measure,
      });
    const base = [...reg('a', 1), ballot('a', 'j1', BEST, 10)];
    const penalty = (events: ArtisticReplayEvent[]) =>
      standingsOf(replay([...base, ...events])).performances[0].score.penalty;
    expect(penalty([late(30_000), late(10_000)])).toBe(1);
    const cancel = { performanceId: 'a', decisionId: 'time:over_duration', points: 0 };
    expect(penalty([late(30_000), ev(E.penaltyDecided, cancel)])).toBe(0);
  });
});

describe('chronométrage du règlement', () => {
  const sheet = (rules: RulesProfile, category: string, durationMs: number, oppositionMs: number) =>
    rulesSheetOf(rules, category, 'T1', [], 0, { timekeeperId: 'T1', durationMs, oppositionMs });
  const points = (s: ReturnType<typeof sheet>) => s.proposals.map(p => [p.decisionId, p.points]);

  it('bornes par catégorie, tranches entamées, aucune proposition dans les bornes', () => {
    expect(rulesTimingLimitsOf(CHOREO, 'duel')).toEqual({
      minMs: 120_000,
      maxMs: 240_000,
      oppositionRatio: 0.6,
      minFighters: 2,
    });
    expect(rulesTimingLimitsOf(CHOREO, 'trio')).toBeNull();
    expect(sheet(CHOREO, 'duel', 240_000, 144_000).proposals).toEqual([]);
    expect(points(sheet(CHOREO, 'duel', 240_001, 200_000))).toEqual([['time:over_duration', 1]]);
    expect(points(sheet(CHOREO, 'duel', 100_000, 100_000))).toEqual([['time:under_duration', 2]]);
    // 49 % d’opposition : 11 % manquants, trois tranches entamées
    expect(points(sheet(CHOREO, 'duel', 200_000, 98_000))).toEqual([
      ['time:missing_opposition', 3],
    ]);
    expect(sheet(CHOREO, 'ensemble', 200_000, 0).violations).toEqual([]);
  });

  it('respiration et combattants engagés : ceux du règlement', () => {
    const marks = (fighters?: number) =>
      [
        { timekeeperId: 'T1', kind: 'performance_start', at: 0 },
        { timekeeperId: 'T1', kind: 'opposition_start', at: 10_000, fighters },
        { timekeeperId: 'T1', kind: 'opposition_stop', at: 20_000 },
        { timekeeperId: 'T1', kind: 'performance_end', at: 300_000 },
      ] as const;
    expect(rulesSheetOf(CHOREO, 'battle', 'T1', marks(3), 0).oppositionMs).toBe(15_000);
    expect(rulesSheetOf(CHOREO, 'battle', 'T1', marks(2), 0).oppositionMs).toBe(0);
    const running = rulesSheetOf(CHOREO, 'duel', 'T1', marks(2).slice(0, 2), 400_000);
    expect([running.state, running.violations, running.proposals]).toEqual(['running', [], []]);
  });

  it('copie sans formule : l’écart se voit, rien n’est proposé ; borne absente : aucun écart', () => {
    const copy = personalRulesCopy(CHOREO, 'club');
    const none = sheet({ ...copy, formulaPenalties: [] }, 'duel', 300_000, 300_000);
    expect(none.violations).toEqual([{ kind: 'duration_long', deviationMs: 60_000 }]);
    expect(none.proposals).toEqual([]);
    const [duel] = copy.categories;
    const free = {
      ...copy,
      categories: [{ ...duel, timings: [{ ...duel.timings[0], maxMs: null, slotMs: null }] }],
    };
    expect(sheet(free, 'duel', 900_000, 900_000).violations).toEqual([]);
    expect(formulaReasonOf(CHOREO, 'time:under_duration')).toBe('under_duration');
    expect(formulaReasonOf(CHOREO, 'time:duration_long:T1')).toBeUndefined();
  });
});

describe('saisie d’une phrase à trois notes', () => {
  const ids = ['actions', 'moves', 'gesture'];
  it('note de la phrase : somme refaite par le moteur, jamais celle reçue', () => {
    const sent = { phraseId: 'p1', difficulty: 'simple' as const, mark: 10 };
    const marks = { actions: 1, moves: 2, gesture: 3 };
    expect(normalizePhrases(CHOREO, [{ ...sent, marks: { ...marks, other: 9 } }])).toEqual([
      { ...sent, mark: 6, marks },
    ]);
    expect(normalizePhrases(CHOREO, [{ ...sent, marks: { actions: 1 } }])).toEqual([
      { ...sent, mark: null, marks: { actions: 1, moves: null, gesture: null } },
    ]);
    expect(normalizePhrases(CHOREO, [{ ...sent, missing: true, marks }])).toEqual([
      { ...sent, mark: 0, missing: true },
    ]);
    // Profil publié : aucun détail par critère au journal
    expect(normalizePhrases(null, [{ ...sent, marks }])).toEqual([sent]);
  });

  it('feuille : total, modification, annulation, feuilles différentes', () => {
    expect(phraseTotalOf(ids, { actions: 1, moves: 2 })).toBeNull();
    const [one] = patchPhraseMarks([], 0, ids, { actions: 1, moves: 2, gesture: 3 }, 'advanced');
    expect(one).toEqual({
      phraseId: 'p1',
      difficulty: 'advanced',
      mark: 6,
      marks: { actions: 1, moves: 2, gesture: 3 },
    });
    const [two] = patchPhraseMarks([one], 0, ids, { actions: 2, moves: 1, gesture: 3 });
    expect([two.mark, two.difficulty]).toEqual([6, 'advanced']);
    expect(sameSheet([one], [two])).toBe(false);
    expect(patchPhrase([one], 0, { difficulty: 'simple' })[0].marks).toEqual(one.marks);
    expect(patchPhrase([one], 0, { mark: null })[0]).toEqual({
      phraseId: 'p1',
      difficulty: 'advanced',
      mark: null,
    });
  });
});
