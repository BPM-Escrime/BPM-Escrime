/**
 * BPM - Escrime - Non-régression des profils publiés (docs/adr/0125 § 2) : des journaux d'épreuve
 * complets sont rejoués ; note, rang et statut provisoire sont figés en clair. Un écart ici change
 * des résultats archivés : corriger le code, jamais la valeur.
 * Licensed under GPL-3.0
 */

import { describe, expect, it } from 'vitest';
import {
  ARTISTIC_EVENT as E,
  projectArtistic,
  standingsOf,
  scoreRulesPerformance,
  type ArtisticReplayEvent,
  type RulesProfile,
} from '../index';
import { CHOREO } from './rules.fixtures';

const ev = (type: string, payload: Record<string, unknown>): ArtisticReplayEvent => ({
  type,
  payload,
});
const reg = (performanceId: string, order: number) =>
  ev(E.performanceRegistered, { performanceId, title: performanceId, order, fencerIds: [] });
const all = (keys: string[], mark: number) => Object.fromEntries(keys.map(k => [k, mark]));
type Phrase = [difficulty: string, mark: number, missing?: boolean];
const ballot = (
  performanceId: string,
  judgeId: string,
  phrases: Phrase[],
  criteria: Record<string, number>,
  program = 'single'
) =>
  ev(E.ballotSubmitted, {
    performanceId,
    program,
    judgeId,
    phrases: phrases.map(([difficulty, mark, missing], i) => ({
      phraseId: `p${i + 1}`,
      difficulty,
      mark,
      ...(missing ? { missing } : {}),
    })),
    criteria,
    ballotVersion: 1,
  });

/** Note finale, rang et statut provisoire de chaque prestation, dans l'ordre de passage. */
function summary(events: ArtisticReplayEvent[]) {
  const s = standingsOf(projectArtistic(events));
  return s.performances.map(p => ({
    id: p.performanceId,
    final: p.score.final === null ? null : Number(p.score.final.toFixed(6)),
    rank: s.ranking.find(r => r.id === p.performanceId)?.rank ?? null,
    provisional: p.score.provisional,
  }));
}

const LASER_CRITERIA = ['story', 'scenography', 'space', 'harmony', 'interpretation'];

describe('journaux des profils publiés rejoués à l’identique', () => {
  const laser = [
    ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027' }),
    ev(E.juryComposed, { judgeIds: ['j1', 'j2'], presidentId: 'j1' }),
    // a : N1 (8 + 7,2 + 9) / 3, N2 8 ; j2 : N1 9, N2 7 → (24,1333 + 25) / 2
    reg('a', 1),
    ballot(
      'a',
      'j1',
      [
        ['simple', 10],
        ['complex', 8],
        ['advanced', 9],
      ],
      all(LASER_CRITERIA, 8)
    ),
    ballot('a', 'j2', [['advanced', 9]], all(LASER_CRITERIA, 7)),
    // b : phrase manquante comptée zéro (N1 5) ; carton accepté 0,5 ; dépassement de durée 1
    reg('b', 2),
    ballot(
      'b',
      'j1',
      [
        ['advanced', 10],
        ['simple', 0, true],
      ],
      all(LASER_CRITERIA, 6)
    ),
    ballot(
      'b',
      'j2',
      [
        ['advanced', 10],
        ['simple', 0, true],
      ],
      all(LASER_CRITERIA, 6)
    ),
    ...['j1', 'j2'].map((authorId, i) =>
      ev(E.penaltyReported, {
        performanceId: 'b',
        reportId: `r${i}`,
        program: 'single',
        color: 'yellow',
        reason: 'late_call',
        authorId,
      })
    ),
    ev(E.incidentDecided, {
      performanceId: 'b',
      incidentId: 'inc:single:-:late_call',
      outcome: 'accepted',
      points: 0.5,
      authorityId: 'j1',
    }),
    ev(E.penaltyDecided, { performanceId: 'b', decisionId: 'time:duration_long:T1', points: 1 }),
    // c : pénalité plus forte que la note, aucun plancher ; d : éliminée ; e : incomplète
    reg('c', 3),
    ballot('c', 'j1', [['advanced', 1]], all(LASER_CRITERIA, 0)),
    ballot('c', 'j2', [['advanced', 1]], all(LASER_CRITERIA, 0)),
    ev(E.penaltyDecided, { performanceId: 'c', decisionId: 'd1', points: 3 }),
    reg('d', 4),
    ballot('d', 'j1', [['advanced', 10]], all(LASER_CRITERIA, 10)),
    ballot('d', 'j2', [['advanced', 10]], all(LASER_CRITERIA, 10)),
    ev(E.penaltyDecided, { performanceId: 'd', decisionId: 'd2', points: 0, eliminated: true }),
    reg('e', 5),
    ballot('e', 'j1', [['advanced', 10]], { story: 5 }),
  ];

  it('laser ASL-FFE 2026-2027', () => {
    expect(summary(laser)).toEqual([
      { id: 'a', final: 24.566667, rank: 1, provisional: false },
      { id: 'b', final: 14.5, rank: 2, provisional: true },
      { id: 'c', final: -1, rank: 3, provisional: false },
      { id: 'd', final: null, rank: null, provisional: false },
      { id: 'e', final: null, rank: null, provisional: false },
    ]);
  });

  it('laser, extrêmes retirés à cinq juges : provisoire', () => {
    const events = [
      ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027', dropExtremes: true }),
      reg('a', 1),
      ...[0, 5, 6, 7, 10].map((m, i) =>
        ballot('a', `j${i}`, [['advanced', m]], all(LASER_CRITERIA, m))
      ),
      reg('b', 2),
      ...[0, 6, 6, 10].map((m, i) =>
        ballot('b', `j${i}`, [['advanced', m]], all(LASER_CRITERIA, m))
      ),
    ];
    expect(summary(events)).toEqual([
      { id: 'a', final: 18, rank: 1, provisional: true },
      { id: 'b', final: 16.5, rank: 2, provisional: true },
    ]);
  });

  it('classique FFE v4.1', () => {
    const six = ['scenario', 'staging', 'costumes', 'theatrical', 'physical', 'space'];
    const perf = (id: string, order: number, tech: Phrase[], free: number, art: number) => [
      reg(id, order),
      ballot(id, 'j1', tech, {}, 'technique'),
      ballot(id, 'j1', [['advanced', free]], all(six, art), 'free'),
    ];
    const events = [
      ev(E.profileSet, { profileId: 'classical-ffe-2024-v4.1' }),
      // Technique (7,5 × 0,8 + 8) / 2 = 7 ; Libre (6 + 8) / 2 = 7
      ...perf(
        'a',
        1,
        [
          ['simple', 10],
          ['simple', 5],
          ['advanced', 8],
        ],
        6,
        8
      ),
      // 8 et 6 : même note que a, meilleure technique
      ...perf('b', 2, [['advanced', 8]], 6, 6),
      ...perf('c', 3, [['advanced', 9]], 9, 9),
      ev(E.penaltyDecided, { performanceId: 'c', decisionId: 'd', points: 0.5 }),
    ];
    expect(summary(events)).toEqual([
      { id: 'a', final: 7, rank: 3, provisional: true },
      { id: 'b', final: 7, rank: 2, provisional: true },
      { id: 'c', final: 8.5, rank: 1, provisional: true },
    ]);
  });

  it('sabre laser artistique /20 (proposition 2026)', () => {
    const five = ['composition', 'musicality', 'interpretation', 'flow', 'visualSpace'];
    const perf = (id: string, order: number, level: number, art: number) => [
      reg(id, order),
      ev(E.elementsDeclared, {
        performanceId: id,
        elements: [
          { elementId: 'p1', type: 'full_cell', cells: [1], baseValue: 2 },
          { elementId: 'p2', type: 'enriched_cell', cells: [2], baseValue: 2.5 },
        ],
      }),
      ballot(
        id,
        'j1',
        [
          ['advanced', level],
          ['advanced', level],
        ],
        all(five, art)
      ),
    ];
    const events = [
      ev(E.profileSet, { profileId: 'laser-art-proposal-2026' }),
      ...perf('a', 1, 100, 2),
      ...perf('b', 2, 100, 3),
      ev(E.penaltyDecided, { performanceId: 'b', decisionId: 'd', points: 30 }),
    ];
    expect(summary(events)).toEqual([
      { id: 'a', final: 14.5, rank: 1, provisional: true },
      { id: 'b', final: 0, rank: 2, provisional: true },
    ]);
  });

  it('la somme pondérée retrouve la note laser d’un même bulletin', () => {
    const [n1, n2] = CHOREO.components;
    const same: RulesProfile = {
      ...CHOREO,
      components: [
        {
          ...n1,
          kind: 'perUnitGrid',
          criteria: [{ id: 'mark', label: 'Note', max: 10, input: { kind: 'free' } }],
        },
        n2,
      ],
    };
    const phrases = [
      { phraseId: 'p1', classId: 'simple', marks: { mark: 10 } },
      { phraseId: 'p2', classId: 'complex', marks: { mark: 8 } },
      { phraseId: 'p3', classId: 'advanced', marks: { mark: 9 } },
    ];
    const s = scoreRulesPerformance(same, {}, [
      { judgeId: 'j1', phrases, criteria: { n2: all(LASER_CRITERIA, 8) } },
      {
        judgeId: 'j2',
        phrases: [{ phraseId: 'p1', classId: 'advanced', marks: { mark: 9 } }],
        criteria: { n2: all(LASER_CRITERIA, 7) },
      },
    ]);
    expect(s.final).toBeCloseTo(
      standingsOf(projectArtistic(laser)).performances[0].score.final!,
      9
    );
  });
});
