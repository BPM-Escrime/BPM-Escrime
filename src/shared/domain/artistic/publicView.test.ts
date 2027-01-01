/**
 * Vue publique artistique (docs/adr/0093) : en cours, prochain, résultats publiés seulement.
 */
import { describe, expect, it } from 'vitest';
import {
  ARTISTIC_EVENT as E,
  projectArtistic,
  publicViewOf,
  type ArtisticReplayEvent,
} from './index';

const ev = (type: string, payload: Record<string, unknown>): ArtisticReplayEvent => ({
  type,
  payload,
});
const crit = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };
const steps = ['called', 'ready', 'running', 'finished', 'deliberating', 'validated', 'published'];
function perf(id: string, order: number, mark: number, upTo?: string, judge = 'j1') {
  const out = [
    ev(E.performanceRegistered, { performanceId: id, title: `T-${id}`, order, fencerIds: ['f1'] }),
  ];
  if (mark > 0)
    out.push(
      ev(E.ballotSubmitted, {
        performanceId: id,
        program: 'single',
        judgeId: judge,
        phrases: [{ phraseId: 'p1', difficulty: 'simple', mark }],
        criteria: crit,
      })
    );
  if (upTo)
    for (const s of steps.slice(0, steps.indexOf(upTo) + 1))
      out.push(ev(E.statusChanged, { performanceId: id, status: s }));
  return out;
}
const head = [
  ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027' }),
  ev(E.juryComposed, { judgeIds: ['j1'] }),
];

describe('vue publique', () => {
  const state = projectArtistic([
    ...head,
    ...perf('a', 1, 6, 'published'),
    ...perf('b', 2, 9, 'validated'),
    ...perf('c', 3, 5, 'running'),
    ...perf('d', 4, 0),
    ...perf('e', 5, 0),
  ]);
  const view = publicViewOf(state);

  it('en cours : première prestation sur le praticable ; prochaine : première prévue', () => {
    expect(view.current?.performanceId).toBe('c');
    expect(view.next?.performanceId).toBe('d');
  });
  it('résultats : publiées seulement, jamais une validée ni une en cours', () => {
    expect(view.results.map(r => r.performanceId)).toEqual(['a']);
    expect(JSON.stringify(view)).not.toContain('"b"');
  });
  it('aucun bulletin, juge ni signalement dans la vue', () => {
    const text = JSON.stringify(view);
    expect(text).not.toContain('j1');
    expect(text).not.toContain('ballot');
    expect(text).not.toContain('penalt');
  });
  it('vote collégial : ni vote, ni voix, ni juge dans la vue (ADR-0093 § 3)', () => {
    const fault = { performanceId: 'c', program: 'single', phraseId: 'p1', reason: 'late_call' };
    const voted = projectArtistic([
      ...head,
      ...perf('c', 3, 5, 'running'),
      ev(E.voteOpened, fault),
      ev(E.voteCast, {
        performanceId: 'c',
        incidentId: 'inc:single:p1:late_call',
        judgeId: 'j1',
        choice: 'for',
      }),
    ]);
    expect(voted.performances[0].votes).toHaveLength(1);
    expect(JSON.stringify(publicViewOf(voted))).not.toMatch(/j1|vote|late_call/);
  });
  it('en cours : appelée, prête, interrompue comptent ; première par ordre de passage', () => {
    for (const status of ['called', 'ready', 'running'])
      expect(
        publicViewOf(
          projectArtistic([...head, ...perf('z', 2, 0, status), ...perf('y', 1, 0, 'called')])
        ).current?.performanceId
      ).toBe('y');
    const interrupted = projectArtistic([
      ...head,
      ...perf('a', 1, 0, 'running'),
      ev(E.statusChanged, { performanceId: 'a', status: 'interrupted' }),
    ]);
    expect(publicViewOf(interrupted).current?.performanceId).toBe('a');
    expect(
      publicViewOf(projectArtistic([...head, ...perf('a', 1, 0, 'finished')])).current
    ).toBeNull();
  });
  it('aucun signalement, carton non tranché ni décision dans la vue ; vue sans profil', () => {
    const withReports = projectArtistic([
      ...head,
      ...perf('a', 1, 6, 'published'),
      ev(E.penaltyReported, {
        performanceId: 'a',
        reportId: 'r1',
        program: 'single',
        phraseId: 'p1',
        elapsedMs: 1000,
        color: 'red',
        reason: 'other',
        authorId: 'secret-author',
      }),
    ]);
    const text = JSON.stringify(publicViewOf(withReports));
    for (const w of ['secret-author', 'red', 'r1', 'other', 'inc:', 'penalt'])
      expect(text).not.toContain(w);
    expect(Object.keys(publicViewOf(withReports)).sort()).toEqual(['current', 'next', 'results']);
  });
  it('un résultat provisoire parmi les publiés : aucun rang public, note masquée sur lui seul', () => {
    const mixed = publicViewOf(
      projectArtistic([
        ...head,
        ...perf('a', 1, 6, 'published'),
        ...perf('b', 2, 9, 'published'),
        ev(E.penaltyDecided, { performanceId: 'b', decisionId: 'time:duration', points: 1 }),
      ])
    );
    expect(mixed.results).toHaveLength(2);
    expect(mixed.results.every(r => r.rank === null)).toBe(true);
    const a = mixed.results.find(r => r.title === 'T-a');
    const b = mixed.results.find(r => r.title === 'T-b');
    expect(a).toMatchObject({ provisional: false });
    expect(a?.final).not.toBeNull();
    expect(b).toMatchObject({ provisional: true, final: null });
  });
  it('résultat définitif publié : rang et note', () => {
    expect(view.results[0].final).not.toBeNull();
    expect(view.results[0].rank).toBe(1);
  });
  it('résultat provisoire (règle non confirmée) : ni rang ni note', () => {
    const prov = publicViewOf(
      projectArtistic([
        ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027', dropExtremes: true }),
        ev(E.juryComposed, { judgeIds: ['j1'] }),
        ...perf('a', 1, 6, 'published'),
      ])
    );
    expect(prov.results).toHaveLength(1);
    expect(prov.results[0]).toMatchObject({
      rank: null,
      final: null,
      provisional: true,
      title: 'T-a',
    });
  });
  it('épreuve sans prestation : vue vide', () => {
    expect(publicViewOf(projectArtistic([]))).toEqual({
      current: null,
      next: null,
      results: [],
    });
  });
});
