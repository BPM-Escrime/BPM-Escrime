/**
 * BPM - Escrime - Tests escrime artistique : fixture de l'annexe, N3, zéro explicite, classement (docs/adr/0087).
 * Licensed under GPL-3.0
 */

import { describe, expect, it } from 'vitest';
import {
  CLASSICAL_FFE_2024_V4_1 as CL,
  LASER_ASL_FFE_2026_2027 as LA,
  checkArtisticConfig,
  getArtisticProfile,
  listArtisticProfiles,
  rankPerformances,
  scoreClassicalFreeJudge,
  scoreClassicalPerformance,
  scoreClassicalTechniqueJudge,
  scoreLaserJudge,
  scoreLaserPerformance,
  type JudgeBallot,
  type PhraseMark,
} from './index';

const phrases = (marks: [string, PhraseMark['difficulty'], number | null][]): PhraseMark[] =>
  marks.map(([phraseId, difficulty, mark]) => ({ phraseId, difficulty, mark }));

const FIXTURE = phrases([
  ['p1', 'simple', 10],
  ['p2', 'complex', 8],
  ['p3', 'advanced', 9],
]);
const CRIT = { story: 7.5, scenography: 8.75, space: 6.25, harmony: 7.5, interpretation: 10 };

describe('profils', () => {
  it('N3 absent des deux profils officiels, config N3 refusée', () => {
    expect(listArtisticProfiles().every(p => !p.allowsN3)).toBe(true);
    expect(checkArtisticConfig({ profileId: LA.id, n3Enabled: true })).toBe('n3_not_allowed');
    expect(checkArtisticConfig({ profileId: CL.id, n3Enabled: true })).toBe('n3_not_allowed');
    expect(checkArtisticConfig({ profileId: 'x' })).toBe('unknown_profile');
    expect(checkArtisticConfig({ profileId: LA.id })).toBeNull();
  });
  it('formules distinctes, pas de 2×N1+N2 en classique', () => {
    expect(getArtisticProfile(LA.id)?.scoreFormulaId).toBe('laser_nfj_2n1_n2');
    expect(CL.scoreFormulaId).toBe('classical_two_programs');
    expect(LA.bonusEnabled).toBe(false);
  });
});

describe('garde-fous du domaine', () => {
  it('profils gelés, formule aiguillée, config N3 levée par la notation', () => {
    expect(Object.isFrozen(LA.tieBreakers)).toBe(true);
    expect(Object.isFrozen(CL.difficultyCoefficients)).toBe(true);
    const empty = { judgeId: 'a', phrases: [], criteria: {} };
    expect(() => scoreClassicalTechniqueJudge(LA, empty)).toThrow('formula_mismatch');
    expect(() => scoreClassicalFreeJudge(LA, empty)).toThrow('formula_mismatch');
    expect(() => scoreLaserJudge(CL, { judgeId: 'a', phrases: [], criteria: {} })).toThrow(
      'formula_mismatch'
    );
    expect(() => scoreLaserPerformance(LA, { profileId: CL.id }, [], [])).toThrow(
      'profile_mismatch'
    );
    expect(() => scoreLaserPerformance(CL, { profileId: CL.id }, [], [])).toThrow(
      'formula_mismatch'
    );
    expect(() => scoreLaserPerformance(LA, { profileId: LA.id, n3Enabled: true }, [], [])).toThrow(
      'n3_not_allowed'
    );
    expect(() =>
      scoreClassicalPerformance(LA, { profileId: LA.id }, { technique: [], free: [] }, [])
    ).toThrow('formula_mismatch');
  });
  it('aucun pas de 0,25 imposé', () => {
    const j = scoreLaserJudge(LA, {
      judgeId: 'a',
      phrases: phrases([['p', 'advanced', 7.3]]),
      criteria: CRIT,
    });
    expect(j.n1).toBeCloseTo(7.3, 9);
  });
});

describe('laser : NFJ = 2×N1 + N2', () => {
  it('reproduit la fixture de l’annexe', () => {
    const j = scoreLaserJudge(LA, { judgeId: 'j1', phrases: FIXTURE, criteria: CRIT });
    expect(j.status).toBe('complete');
    expect(j.n1).toBeCloseTo(8.0666667, 6);
    expect(j.n2).toBe(8);
    expect(j.total).toBeCloseTo(24.1333333, 6);
  });
  it('critère vide ou phrase vide = bulletin incomplet, jamais zéro implicite', () => {
    const j = scoreLaserJudge(LA, {
      judgeId: 'j1',
      phrases: phrases([['p1', 'simple', null]]),
      criteria: { ...CRIT, space: null },
    });
    expect(j.status).toBe('incomplete');
    expect(j.total).toBeNull();
    expect(j.missing).toEqual(['phrase:p1', 'criterion:space']);
  });
  it('zéro explicite accepté et compté au dénominateur', () => {
    const j = scoreLaserJudge(LA, {
      judgeId: 'j1',
      phrases: phrases([
        ['p1', 'advanced', 10],
        ['p2', 'advanced', 0],
      ]),
      criteria: { story: 0, scenography: 0, space: 0, harmony: 0, interpretation: 0 },
    });
    expect(j.n1).toBe(5);
    expect(j.total).toBe(10);
  });
  it('note hors barème refusée, aucune phrase = incomplet, pas de limite de 25 phrases', () => {
    expect(
      scoreLaserJudge(LA, { judgeId: 'a', phrases: phrases([['p', 'simple', 11]]), criteria: CRIT })
        .status
    ).toBe('incomplete');
    expect(scoreLaserJudge(LA, { judgeId: 'a', phrases: [], criteria: CRIT }).missing).toContain(
      'phrases'
    );
    const many = Array.from({ length: 40 }, (_, i) => ({
      phraseId: `p${i}`,
      difficulty: 'advanced' as const,
      mark: 10,
    }));
    expect(scoreLaserJudge(LA, { judgeId: 'a', phrases: many, criteria: CRIT }).n1).toBe(10);
  });
});

const ballot = (judgeId: string, mark: number): JudgeBallot => ({
  judgeId,
  phrases: phrases([['p1', 'advanced', mark]]),
  criteria: { story: 5, scenography: 5, space: 5, harmony: 5, interpretation: 5 },
});

describe('laser : performance', () => {
  const judges = [ballot('a', 10), ballot('b', 8), ballot('c', 6), ballot('d', 9), ballot('e', 7)];
  it('moyenne des NFJ moins pénalités validées', () => {
    const r = scoreLaserPerformance(LA, { profileId: LA.id }, judges, [
      { id: 'x', points: 0.5 },
      { id: 'y', points: 1 },
    ]);
    expect(r.status).toBe('complete');
    expect(r.meanTotal).toBeCloseTo(21, 9);
    expect(r.penalty).toBe(1.5);
    expect(r.final).toBeCloseTo(19.5, 9);
    expect(r.provisional).toBe(false);
  });
  it('retrait des extrêmes sur option : écarte un haut et un bas, résultat provisoire', () => {
    const r = scoreLaserPerformance(LA, { profileId: LA.id, dropExtremes: true }, judges, []);
    expect([...r.dropped].sort()).toEqual(['a', 'c']);
    expect(r.meanTotal).toBeCloseTo(21, 9);
    expect(r.provisional).toBe(true);
  });
  it('pas de retrait sous 5 juges', () => {
    const r = scoreLaserPerformance(
      LA,
      { profileId: LA.id, dropExtremes: true },
      judges.slice(0, 4),
      []
    );
    expect(r.dropped).toEqual([]);
  });
  it('un bulletin incomplet bloque la note finale', () => {
    const r = scoreLaserPerformance(
      LA,
      { profileId: LA.id },
      [...judges, { judgeId: 'f', phrases: [] }],
      []
    );
    expect(r.status).toBe('incomplete');
    expect(r.final).toBeNull();
  });
  it('une élimination retire la note finale', () => {
    const r = scoreLaserPerformance(LA, { profileId: LA.id }, judges, [
      { id: 'k', points: 0, eliminated: true },
    ]);
    expect(r.status).toBe('eliminated');
    expect(r.final).toBeNull();
  });
});

describe('classique : deux programmes', () => {
  const tech: JudgeBallot = {
    judgeId: 'j1',
    phrases: phrases([
      ['p1', 'simple', 8],
      ['p2', 'simple', 6],
      ['p3', 'advanced', 9],
    ]),
  };
  const free: JudgeBallot = {
    ...tech,
    criteria: { scenario: 8, staging: 8, costumes: 8, theatrical: 8, physical: 8, space: 8 },
  };
  it('moyenne par niveau avant coefficient (effectifs différents), puis moyenne des deux programmes', () => {
    // technique : simple moy 7 × 0,8 = 5,6 ; avancée 9 × 1 = 9 ; moyenne des niveaux = 7,3
    const r = scoreClassicalPerformance(
      CL,
      { profileId: CL.id },
      { technique: [tech], free: [free] },
      []
    );
    expect(r.technique.score).toBeCloseTo(7.3, 9);
    // libre : (7,3 + 8) / 2 = 7,65 ; final = (7,3 + 7,65) / 2
    expect(r.free.score).toBeCloseTo(7.65, 9);
    expect(r.final).toBeCloseTo(7.475, 9);
    expect(r.provisional).toBe(true);
  });
  it('un critère du Libre manquant laisse le programme incomplet', () => {
    const r = scoreClassicalPerformance(
      CL,
      { profileId: CL.id },
      { technique: [tech], free: [{ ...free, criteria: { scenario: 8 } }] },
      []
    );
    expect(r.status).toBe('incomplete');
    expect(r.final).toBeNull();
  });
  it('pénalité validée soustraite une fois', () => {
    const r = scoreClassicalPerformance(
      CL,
      { profileId: CL.id },
      { technique: [tech], free: [free] },
      [{ id: 'p', points: 0.25 }]
    );
    expect(r.final).toBeCloseTo(7.225, 9);
  });
});

describe('classement et départage', () => {
  const item = (
    id: string,
    final: number | null,
    penalty = 0,
    n1: number | null = 5,
    n2: number | null = 5
  ) => ({
    id,
    final,
    penalty,
    n1,
    n2,
  });
  it('ordre par note finale, non classées exclues', () => {
    const r = rankPerformances(LA, [item('b', 20), item('a', 25), item('x', null)]);
    expect(r.map(x => [x.id, x.rank])).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });
  it('égalité : sans pénalité, puis N1, puis N2, puis jury', () => {
    expect(rankPerformances(LA, [item('p', 20, 1), item('s', 20, 0)]).map(x => x.id)).toEqual([
      's',
      'p',
    ]);
    const byN1 = rankPerformances(LA, [item('a', 20, 0, 8), item('b', 20, 0, 9)]);
    expect(byN1.map(x => x.id)).toEqual(['b', 'a']);
    expect(byN1[1].tieReason).toBe('n1');
    const byN2 = rankPerformances(LA, [item('a', 20, 0, 8, 6), item('b', 20, 0, 8, 7)]);
    expect(byN2[1].tieReason).toBe('n2');
    const jury = rankPerformances(LA, [item('a', 20), item('b', 20)]);
    expect(jury.map(x => x.rank)).toEqual([1, 1]);
    expect(jury.every(x => x.juryRequired)).toBe(true);
  });
  it('classique : départage par la meilleure note technique', () => {
    const r = rankPerformances(CL, [item('a', 7, 0, 6), item('b', 7, 0, 8)]);
    expect(r.map(x => x.id)).toEqual(['b', 'a']);
    expect(r[1].tieReason).toBe('technical');
  });

  it('phrase « manquante » : annotation ignorée du calcul, zéro compté au dénominateur', () => {
    const base = [
      { phraseId: 'p1', difficulty: 'simple' as const, mark: 8 },
      { phraseId: 'p2', difficulty: 'complex' as const, mark: 0 },
    ];
    const annotated = base.map((p, i) => (i === 1 ? { ...p, missing: true } : p));
    const plain = scoreLaserJudge(LA, { judgeId: 'j', phrases: base, criteria: CRIT });
    const withTag = scoreLaserJudge(LA, { judgeId: 'j', phrases: annotated, criteria: CRIT });
    expect(withTag).toEqual(plain);
    expect(withTag.n1).toBeCloseTo((8 * 0.8 + 0) / 2, 9);
  });
});

describe('pénalité issue du chronométrage (#2313)', () => {
  const judges = [ballot('a', 10), ballot('b', 8), ballot('c', 6)];
  it('note encore provisoire si la décision « time:… » est remise à 0 point (ADR-0088)', () => {
    const zero = [{ id: 'time:opposition_low:T1', points: 0 }];
    expect(scoreLaserPerformance(LA, { profileId: LA.id }, judges, zero).provisional).toBe(true);
  });

  it('note provisoire si une décision « time:… » dépend d’un arrondi non confirmé', () => {
    const cfg = { profileId: LA.id };
    expect(scoreLaserPerformance(LA, cfg, judges, [{ id: 'jury-1', points: 1 }]).provisional).toBe(
      false
    );
    expect(
      scoreLaserPerformance(LA, cfg, judges, [{ id: 'time:duration_short:T1', points: 1 }])
        .provisional
    ).toBe(true);
  });
});
