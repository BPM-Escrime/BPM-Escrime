/**
 * Incidents et délibération (EA-11 #2314, docs/adr/0090) : agrégation par phrase et motif,
 * seuils classique et laser (jury pair et impair), sanction la plus faible, rien n'est déduit
 * sans décision acceptée.
 */
import { describe, expect, it } from 'vitest';
import {
  LASER_PENALTY_REASONS,
  CLASSICAL_PENALTY_REASONS,
  groupIncidents,
  incidentIdOf,
  penaltyReasonsOf,
  proposedPenaltyOf,
  thresholdMet,
  thresholdOf,
  validatedPenaltiesOf,
  type PenaltyReport,
  penaltyTotalsOf,
  rulingPenaltyOf,
  viewerRestrictedOf,
} from './incidents';

const rep = (over: Partial<PenaltyReport> = {}): PenaltyReport => ({
  reportId: 'r1',
  program: 'single',
  phraseId: 'p4',
  elapsedMs: 72_000,
  color: 'yellow',
  reason: 'involuntary_contact',
  authorId: 'J1',
  withdrawn: false,
  ...over,
});

describe('agrégation en incidents', () => {
  it('deux juges, même phrase, même motif : un incident, deux sources distinctes', () => {
    const [i, ...rest] = groupIncidents(
      [rep(), rep({ reportId: 'r2', authorId: 'J2', elapsedMs: 74_000 })],
      new Map()
    );
    expect(rest).toEqual([]);
    expect(i.reports).toHaveLength(2);
    expect(i.authors).toEqual(['J1', 'J2']);
    expect(i.elapsedMs).toBe(72_000);
    expect(i.status).toBe('proposed');
  });

  it('un juge qui signale deux fois compte une seule fois', () => {
    const [i] = groupIncidents([rep(), rep({ reportId: 'r2' })], new Map());
    expect(i.reports).toHaveLength(2);
    expect(i.authors).toEqual(['J1']);
  });

  it('la proximité de temps seule n’agrège pas deux fautes distinctes', () => {
    const list = groupIncidents(
      [
        rep(),
        rep({ reportId: 'r2', authorId: 'J2', reason: 'dangerous_execution', elapsedMs: 72_000 }),
        rep({ reportId: 'r3', authorId: 'J3', phraseId: 'p5', elapsedMs: 72_000 }),
      ],
      new Map()
    );
    expect(list).toHaveLength(3);
  });

  it('incident hors phrase accepté : clé sans phrase', () => {
    const id = incidentIdOf(rep({ phraseId: null, reason: 'late_call' }));
    expect(id).toBe('inc:single:-:late_call');
    const [i] = groupIncidents(
      [rep({ phraseId: null, reason: 'late_call', elapsedMs: null })],
      new Map()
    );
    expect(i.phraseId).toBeNull();
    expect(i.elapsedMs).toBeNull();
  });

  it('couleurs différentes : la sanction la plus faible', () => {
    const [i] = groupIncidents(
      [rep({ color: 'red' }), rep({ reportId: 'r2', authorId: 'J2', color: 'yellow' })],
      new Map()
    );
    expect(i.color).toBe('yellow');
  });

  it('changer jaune en rouge ne crée pas un second incident', () => {
    const [i, ...rest] = groupIncidents([rep({ color: 'red' })], new Map());
    expect(rest).toEqual([]);
    expect(i.color).toBe('red');
  });

  it('un signalement retiré est ignoré', () => {
    expect(groupIncidents([rep({ withdrawn: true })], new Map())).toEqual([]);
  });
});

describe('seuils', () => {
  it.each([
    [1, 1, 1],
    [2, 1, 2],
    [3, 2, 2],
    [4, 2, 3],
    [5, 3, 3],
    [6, 3, 4],
  ])('%i juges : classique %i, laser %i', (n, classical, laser) => {
    expect(thresholdOf('classical_two_programs', n)).toBe(classical);
    expect(thresholdOf('laser_nfj_2n1_n2', n)).toBe(laser);
  });

  it('jury pair : 50 % suffit en classique, pas en laser', () => {
    const jury = ['J1', 'J2', 'J3', 'J4'];
    const inc = { supporters: ['J1', 'J2'] };
    expect(thresholdMet(inc, jury, 'classical_two_programs')).toBe(true);
    expect(thresholdMet(inc, jury, 'laser_nfj_2n1_n2')).toBe(false);
  });

  it('jury impair : majorité stricte dans les deux', () => {
    const jury = ['J1', 'J2', 'J3', 'J4', 'J5'];
    expect(thresholdMet({ supporters: ['J1', 'J2'] }, jury, 'classical_two_programs')).toBe(false);
    expect(thresholdMet({ supporters: ['J1', 'J2', 'J3'] }, jury, 'laser_nfj_2n1_n2')).toBe(true);
  });

  it('un auteur hors jury ne fait pas nombre', () => {
    expect(thresholdMet({ supporters: ['X1', 'X2'] }, ['J1', 'J2', 'J3'], 'laser_nfj_2n1_n2')).toBe(
      false
    );
  });
});

describe('sanction proposée et décisions', () => {
  it('tableau laser : jaune 0,5, rouge 1, noir élimine', () => {
    const p = (reason: string) => proposedPenaltyOf(LASER_PENALTY_REASONS, { reason });
    expect(p('involuntary_contact')).toEqual({ points: 0.5, eliminated: false });
    expect(p('dangerous_execution')).toEqual({ points: 1, eliminated: false });
    expect(p('injury')).toEqual({ points: 0, eliminated: true });
    expect(p('other')).toBeNull();
    expect(p('inconnu')).toBeNull();
  });

  it('classique : motif libre seulement (tableau non confirmé)', () => {
    expect(penaltyReasonsOf('classical_two_programs')).toBe(CLASSICAL_PENALTY_REASONS);
    expect(CLASSICAL_PENALTY_REASONS.map(x => x.code)).toEqual(['other']);
  });

  it('sans décision acceptée : 0 déduit, même avec plusieurs signalements', () => {
    const reports = [
      rep(),
      rep({ reportId: 'r2', authorId: 'J2' }),
      rep({ reportId: 'r3', authorId: 'J3' }),
    ];
    expect(validatedPenaltiesOf(groupIncidents(reports, new Map()))).toEqual([]);
    const id = incidentIdOf(rep());
    const rejected = new Map([
      [id, { outcome: 'rejected' as const, points: 0, eliminated: false, authorityId: 'DT' }],
    ]);
    expect(validatedPenaltiesOf(groupIncidents(reports, rejected))).toEqual([]);
    const accepted = new Map([
      [id, { outcome: 'accepted' as const, points: 0.5, eliminated: false, authorityId: 'DT' }],
    ]);
    expect(validatedPenaltiesOf(groupIncidents(reports, accepted))).toEqual([
      { id, points: 0.5, eliminated: false },
    ]);
  });
});

describe('décision, indépendance et totaux (#2314)', () => {
  const cat = { points: 0.5, eliminated: false };
  it('catalogue prioritaire ; motif libre : entrée requise', () => {
    expect(rulingPenaltyOf(cat, { points: 9, eliminated: true })).toEqual(cat);
    expect(rulingPenaltyOf(null, {})).toBeNull();
    expect(rulingPenaltyOf(null, { points: 2 })).toEqual({ points: 2, eliminated: false });
    expect(rulingPenaltyOf(null, { points: 0, eliminated: true })).toEqual({
      points: 0,
      eliminated: true,
    });
  });
  it('juge restreint tant que tous ses bulletins ne sont pas clos ; hors jury ou absent : DT', () => {
    const ballots = [{ program: 'single', judgeId: 'j1', closed: true }];
    expect(viewerRestrictedOf('j1', ['j1', 'j2'], ['single'], ballots)).toBe(false);
    expect(viewerRestrictedOf('j2', ['j1', 'j2'], ['single'], ballots)).toBe(true);
    expect(viewerRestrictedOf('j1', ['j1'], ['single', 'free'], ballots)).toBe(true);
    expect(viewerRestrictedOf('zz', ['j1'], ['single'], [])).toBe(false);
    expect(viewerRestrictedOf(undefined, ['j1'], ['single'], [])).toBe(false);
  });
  it('totaux des pénalités validées', () => {
    expect(penaltyTotalsOf([])).toEqual({ points: 0, eliminated: false });
    expect(penaltyTotalsOf([{ points: 0.5 }, { points: 1, eliminated: true }])).toEqual({
      points: 1.5,
      eliminated: true,
    });
  });
});
