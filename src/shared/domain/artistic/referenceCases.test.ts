/**
 * Cas de référence EA-01 (#2304), de bout en bout : événements du journal → état → rapport → exports.
 * Annexe docs/escrime-artistique/ANNEXE-NOTATION-SANS-N3.md ; valeurs fictives de test de calcul,
 * pas un résultat de championnat validé.
 */
import { describe, expect, it } from 'vitest';
import {
  ARTISTIC_EVENT as E,
  listArtisticProfiles,
  projectArtistic,
  csvOf,
  resultsRowsOf,
  resultsDetailRowsOf,
  resultsReportOf,
  type ArtisticReplayEvent,
} from './index';

const ev = (type: string, payload: Record<string, unknown>): ArtisticReplayEvent => ({
  type,
  payload,
});
const STEPS = ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'];
const publish = (id: string) =>
  STEPS.map(status => ev(E.statusChanged, { performanceId: id, status }));
const reg = (id: string, order: number) =>
  ev(E.performanceRegistered, { performanceId: id, title: `T-${id}`, order, fencerIds: [] });
const LASER = [
  ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027' }),
  ev(E.juryComposed, { judgeIds: ['j1'] }),
];
const laserBallot = (id: string, mark: number, level: number) =>
  ev(E.ballotSubmitted, {
    performanceId: id,
    program: 'single',
    judgeId: 'j1',
    phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark }],
    criteria: {
      story: level,
      scenography: level,
      space: level,
      harmony: level,
      interpretation: level,
    },
  });

describe('EA-01 : laser, fixture chiffrée de l’annexe', () => {
  const annex = [
    ...LASER,
    reg('a', 1),
    ev(E.ballotSubmitted, {
      performanceId: 'a',
      program: 'single',
      judgeId: 'j1',
      phrases: [
        { phraseId: 'p1', difficulty: 'simple', mark: 10 },
        { phraseId: 'p2', difficulty: 'complex', mark: 8 },
        { phraseId: 'p3', difficulty: 'advanced', mark: 9 },
      ],
      criteria: { story: 7.5, scenography: 8.75, space: 6.25, harmony: 7.5, interpretation: 10 },
    }),
    ...publish('a'),
  ];
  const row = resultsReportOf(projectArtistic(annex), 'validated').rows[0];

  it('N1 = 8,0667 ; N2 = moyenne de cinq critères sur 10 = 8 ; NFJ = 2×N1 + N2 = 24,1333', () => {
    expect(row.meanN1).toBeCloseTo(8.066666, 5);
    expect(row.meanN2).toBeCloseTo(8, 9);
    expect(row.meanTotal).toBeCloseTo(24.133333, 5);
    expect(row.final).toBeCloseTo(24.133333, 5);
  });
  it('N2 est une moyenne, jamais l’ancienne somme 5×2 du classeur', () => {
    expect(row.meanN2).toBeLessThanOrEqual(10);
    expect(row.meanN2).not.toBeCloseTo(7.5 + 8.75 + 6.25 + 7.5 + 10, 3);
  });
  it('les exports portent la valeur du calcul, sans arrondi intermédiaire', () => {
    const report = resultsReportOf(projectArtistic(annex), 'validated');
    const csv = csvOf(resultsRowsOf(report, () => ''));
    expect(csv).toContain(String(row.meanN1));
    expect(csv).toContain(String(row.final));
    expect(csvOf(resultsDetailRowsOf(report))).toContain(String(row.meanN1));
  });
  it('N3 refusé : aucun profil officiel ne l’autorise', () => {
    expect(listArtisticProfiles().every(p => p.allowsN3 === false)).toBe(true);
  });
});

describe('EA-01 : départages de bout en bout (laser)', () => {
  const run = (...perfs: ArtisticReplayEvent[][]) =>
    resultsReportOf(projectArtistic([...LASER, ...perfs.flat()]), 'validated').rows;
  it('égalité parfaite : même rang, jury requis', () => {
    const rows = run(
      [reg('a', 1), laserBallot('a', 8, 6), ...publish('a')],
      [reg('b', 2), laserBallot('b', 8, 6), ...publish('b')]
    );
    expect(rows.map(r => r.rank)).toEqual([1, 1]);
    expect(rows.every(r => r.juryRequired)).toBe(true);
  });
  it('NFJ égal : le N1 le plus haut passe devant (motif n1)', () => {
    // a : N1 8, N2 4 → 20 ; b : N1 7, N2 6 → 20
    const rows = run(
      [reg('a', 1), laserBallot('a', 8, 4), ...publish('a')],
      [reg('b', 2), laserBallot('b', 7, 6), ...publish('b')]
    );
    expect(rows.map(r => [r.performanceId, r.rank])).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
    expect(rows[1].tieReason).toBe('n1');
  });
  it('NFJ égal, une seule a une pénalité : sans pénalité devant (motif no_penalty)', () => {
    // a : 20 − 1 = 19 ; b : N1 7, N2 5 → 19, sans pénalité
    const rows = run(
      [
        reg('a', 1),
        laserBallot('a', 8, 4),
        ev(E.penaltyDecided, { performanceId: 'a', decisionId: 'd1', points: 1 }),
        ...publish('a'),
      ],
      [reg('b', 2), laserBallot('b', 7, 5), ...publish('b')]
    );
    expect(rows.map(r => r.performanceId)).toEqual(['b', 'a']);
    expect(rows[1].tieReason).toBe('no_penalty');
  });
});

describe('EA-01 : classique FFE v4.1, deux programmes seulement', () => {
  const crit6 = {
    scenario: 8,
    staging: 8,
    costumes: 8,
    theatrical: 8,
    physical: 8,
    space: 8,
  };
  const events = [
    ev(E.profileSet, { profileId: 'classical-ffe-2024-v4.1' }),
    ev(E.juryComposed, { judgeIds: ['j1'] }),
    reg('a', 1),
    ev(E.ballotSubmitted, {
      performanceId: 'a',
      program: 'technique',
      judgeId: 'j1',
      phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark: 8 }],
    }),
    ev(E.ballotSubmitted, {
      performanceId: 'a',
      program: 'free',
      judgeId: 'j1',
      phrases: [{ phraseId: 'p1', difficulty: 'advanced', mark: 6 }],
      criteria: crit6,
    }),
    ...publish('a'),
  ];
  const report = resultsReportOf(projectArtistic(events), 'validated');
  it('le rapport présente Technique et Libre, jamais un programme unique ni NFJ', () => {
    expect(report.rows[0].programs.map(p => p.program)).toEqual(['technique', 'free']);
    expect(JSON.stringify(report)).not.toMatch(/NFJ|2×N1|"single"/);
  });
  it('les exports CSV ne proposent aucune formule 2×N1+N2', () => {
    const text = csvOf(resultsRowsOf(report, () => '')) + csvOf(resultsDetailRowsOf(report));
    expect(text).not.toMatch(/NFJ|2×N1|2xN1/i);
    expect(text).toContain('technique');
    expect(text).toContain('free');
  });
  it('aucun profil classique n’utilise la formule laser', () => {
    for (const p of listArtisticProfiles().filter(x => x.discipline === 'classical'))
      expect(p.scoreFormulaId).toBe('classical_two_programs');
  });
});
