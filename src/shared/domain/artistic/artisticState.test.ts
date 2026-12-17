/**
 * BPM - Escrime - Projection artistique rejouée du journal et transitions d'état (docs/adr/0088).
 * Licensed under GPL-3.0
 */

import { describe, expect, it } from 'vitest';
import {
  ARTISTIC_EVENT as E,
  canChangeStatus,
  programsOf,
  projectArtistic,
  standingsOf,
  type ArtisticReplayEvent,
  nextOrderOf,
  judgeScoreOf,
} from './index';

const ev = (type: string, payload: Record<string, unknown>): ArtisticReplayEvent => ({
  type,
  payload,
});
const crit = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };

describe('transitions d’état', () => {
  it('une étape en avant, interruption et reprise, sortie hors publiée', () => {
    expect(canChangeStatus('planned', 'called')).toBe(true);
    expect(canChangeStatus('planned', 'ready')).toBe(false);
    expect(canChangeStatus('running', 'interrupted')).toBe(true);
    expect(canChangeStatus('interrupted', 'running')).toBe(true);
    expect(canChangeStatus('interrupted', 'finished')).toBe(false);
    expect(canChangeStatus('validated', 'withdrawn')).toBe(true);
    expect(canChangeStatus('published', 'withdrawn')).toBe(false);
    expect(canChangeStatus('withdrawn', 'planned')).toBe(false);
    expect(canChangeStatus('running', 'excluded')).toBe(true);
    expect(canChangeStatus('ready', 'cancelled')).toBe(true);
    expect(canChangeStatus('excluded', 'cancelled')).toBe(false);
  });
  it('programmes selon la formule', () => {
    expect(programsOf('laser_nfj_2n1_n2')).toEqual(['single']);
    expect(programsOf('classical_two_programs')).toEqual(['technique', 'free']);
  });
});

describe('projectArtistic', () => {
  const events = [
    ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027' }),
    ev(E.performanceRegistered, { performanceId: 'b', title: 'B', order: 2, fencerIds: [] }),
    ev(E.performanceRegistered, { performanceId: 'a', title: 'A', order: 1, fencerIds: ['f'] }),
    ev(E.ballotSubmitted, {
      performanceId: 'a',
      program: 'single',
      judgeId: 'j1',
      phrases: [{ phraseId: 'p', difficulty: 'advanced', mark: 5 }],
      criteria: crit,
      ballotVersion: 1,
    }),
    ev(E.ballotSubmitted, {
      performanceId: 'a',
      program: 'single',
      judgeId: 'j1',
      phrases: [{ phraseId: 'p', difficulty: 'advanced', mark: 10 }],
      criteria: crit,
      ballotVersion: 2,
    }),
    ev(E.penaltyDecided, { performanceId: 'a', decisionId: 'd', points: 1, eliminated: false }),
    ev(E.statusChanged, { performanceId: 'a', status: 'called' }),
    ev('FencerCheckedIn', { fencerId: 'x' }),
  ];
  it('ordre de passage, dernier bulletin gagnant, événements étrangers ignorés', () => {
    const s = projectArtistic(events);
    expect(s.performances.map(p => p.performanceId)).toEqual(['a', 'b']);
    expect(s.performances[0].ballots).toHaveLength(1);
    expect(s.performances[0].ballots[0].ballotVersion).toBe(2);
    expect(s.performances[0].status).toBe('called');
  });
  it('rejeu identique et note : (2×10 + 8) − 1 = 27', () => {
    const s = projectArtistic(events);
    expect(projectArtistic(events)).toEqual(s);
    expect(standingsOf(s).performances[0].score.final).toBeCloseTo(27, 9);
  });
  it('journal vide : état vide, aucun classement', () => {
    expect(standingsOf(projectArtistic([])).ranking).toEqual([]);
  });

  it('numéro de passage suivant : à la suite du plus grand', () => {
    expect(nextOrderOf([])).toBe(1);
    expect(nextOrderOf([1, 4, 2])).toBe(5);
  });
});

describe('clôture du bulletin (#2312)', () => {
  const ballot = (version: number, mark: number) =>
    ev(E.ballotSubmitted, {
      performanceId: 'a',
      program: 'single',
      judgeId: 'j1',
      phrases: [{ phraseId: 'p1', difficulty: 'simple', mark }],
      criteria: crit,
      ballotVersion: version,
    });
  const close = (version: number) =>
    ev(E.ballotClosed, {
      performanceId: 'a',
      program: 'single',
      judgeId: 'j1',
      ballotVersion: version,
    });
  const head = [
    ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027' }),
    ev(E.performanceRegistered, { performanceId: 'a', title: 'A', order: 1, fencerIds: [] }),
  ];
  const closedOf = (events: ArtisticReplayEvent[]) =>
    projectArtistic(events).performances[0].ballots[0].closed;

  it('clos pour la version clôturée seulement ; une correction ou une clôture périmée ne comptent pas', () => {
    expect(closedOf([...head, ballot(1, 7)])).toBe(false);
    expect(closedOf([...head, ballot(1, 7), close(1)])).toBe(true);
    expect(closedOf([...head, ballot(1, 7), close(1), ballot(2, 8)])).toBe(false);
    expect(closedOf([...head, ballot(1, 7), ballot(2, 8), close(1)])).toBe(false);
    expect(closedOf([...head, ballot(1, 7), close(1), ballot(2, 8), close(2)])).toBe(true);
  });

  it('judgeScoreOf : note du juge pour son programme, absente sinon', () => {
    const st = standingsOf(projectArtistic([...head, ballot(1, 7)]));
    expect(judgeScoreOf(st.performances[0], 'single', 'j1')?.status).toBe('complete');
    expect(judgeScoreOf(st.performances[0], 'single', 'j9')).toBeUndefined();
    expect(judgeScoreOf(undefined, 'single', 'j1')).toBeUndefined();
  });
});

describe('relevés de temps (#2313)', () => {
  const head = [
    ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027' }),
    ev(E.performanceRegistered, {
      performanceId: 'a',
      title: 'A',
      order: 1,
      fencerIds: [],
      category: 'duel',
    }),
  ];
  const mark = (timekeeperId: string, kind: string, at: number) =>
    ev(E.timeMarked, { performanceId: 'a', timekeeperId, kind, at });

  it('rejoue la catégorie et les relevés dans l’ordre, sans les mélanger entre chronométreurs', () => {
    const s = projectArtistic([
      ...head,
      mark('T1', 'performance_start', 1000),
      mark('T2', 'performance_start', 1500),
    ]);
    const p = s.performances[0];
    expect(p.category).toBe('duel');
    expect(p.timeMarks.map(m => [m.timekeeperId, m.at])).toEqual([
      ['T1', 1000],
      ['T2', 1500],
    ]);
  });

  it('sans catégorie (journaux existants) : aucun relevé attendu', () => {
    const s = projectArtistic([
      head[0],
      ev(E.performanceRegistered, { performanceId: 'a', title: 'A', order: 1, fencerIds: [] }),
    ]);
    expect(s.performances[0].category ?? null).toBeNull();
    expect(s.performances[0].timeMarks).toEqual([]);
  });
});

describe('prestation importée d’un .chore (#2307)', () => {
  it('rejoue les valeurs déclarées ; absentes : null', () => {
    const declared = { durationMs: 180_000, oppositionMs: null, phrases: 4, fighters: 2 };
    const s = projectArtistic([
      ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027' }),
      ev(E.performanceRegistered, {
        performanceId: 'a',
        title: 'A',
        order: 1,
        fencerIds: [],
        declared,
      }),
      ev(E.performanceRegistered, { performanceId: 'b', title: 'B', order: 2, fencerIds: [] }),
    ]);
    expect(s.performances[0].declared).toEqual(declared);
    expect(s.performances[1].declared).toBeNull();
  });
});

describe('signalements et incidents (#2314)', () => {
  const head = [
    ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027' }),
    ev(E.juryComposed, { judgeIds: ['j1', 'j2'] }),
    ev(E.performanceRegistered, { performanceId: 'a', title: 'A', order: 1, fencerIds: [] }),
  ];
  const rep = (reportId: string, authorId: string, color = 'yellow') =>
    ev(E.penaltyReported, {
      performanceId: 'a',
      reportId,
      program: 'single',
      phraseId: 'p1',
      elapsedMs: null,
      color,
      reason: 'involuntary_contact',
      authorId,
    });
  const iid = 'inc:single:p1:involuntary_contact';

  it('un signalement seul ne déduit rien ; la décision acceptée déduit une fois', () => {
    const s1 = projectArtistic([...head, rep('r1', 'j1'), rep('r2', 'j2', 'red')]);
    expect(s1.performances[0].penalties).toEqual([]);
    const s2 = projectArtistic([
      ...head,
      rep('r1', 'j1'),
      rep('r2', 'j2', 'red'),
      ev(E.incidentDecided, {
        performanceId: 'a',
        incidentId: iid,
        outcome: 'accepted',
        points: 0.5,
        authorityId: 'dt',
      }),
    ]);
    expect(s2.performances[0].penalties).toHaveLength(1);
    expect(s2.performances[0].penalties[0]).toMatchObject({ id: iid, points: 0.5 });
  });

  it('décision orpheline (tous signalements retirés) : rien déduit ; rejetée : rien', () => {
    const base = [
      ...head,
      rep('r1', 'j1'),
      ev(E.incidentDecided, {
        performanceId: 'a',
        incidentId: iid,
        outcome: 'accepted',
        points: 1,
        authorityId: 'dt',
      }),
    ];
    const withdrawn = projectArtistic([
      ...base,
      ev(E.penaltyReportRevised, { performanceId: 'a', reportId: 'r1', withdrawn: true }),
    ]);
    expect(withdrawn.performances[0].penalties).toEqual([]);
    const rejected = projectArtistic([
      ...head,
      rep('r1', 'j1'),
      ev(E.incidentDecided, {
        performanceId: 'a',
        incidentId: iid,
        outcome: 'rejected',
        points: 0,
        authorityId: 'dt',
      }),
    ]);
    expect(rejected.performances[0].penalties).toEqual([]);
  });

  it('réouverture : validée → en délibération', () => {
    const run = ['called', 'ready', 'running', 'finished', 'deliberating', 'validated'].map(
      status => ev(E.statusChanged, { performanceId: 'a', status })
    );
    const s = projectArtistic([
      ...head,
      ...run,
      ev(E.performanceReopened, {
        performanceId: 'a',
        reasonCode: 'judge_error',
        authorityId: 'dt',
      }),
    ]);
    expect(s.performances[0].status).toBe('deliberating');
  });
});
