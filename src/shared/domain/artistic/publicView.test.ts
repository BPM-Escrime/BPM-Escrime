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
    expect(Object.keys(publicViewOf(withReports)).sort()).toEqual([
      'current',
      'max',
      'next',
      'results',
      'revealed',
    ]);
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
  it('sans rang public, les lignes suivent l’ordre de passage, pas le classement provisoire', () => {
    const titles = (...more: ArtisticReplayEvent[]) =>
      publicViewOf(
        projectArtistic([
          ...head,
          ...perf('a', 1, 4, 'published'),
          ...perf('b', 2, 9, 'published'),
          ...more,
        ])
      ).results.map(r => r.title);
    expect(titles()).toEqual(['T-b', 'T-a']);
    expect(
      titles(ev(E.penaltyDecided, { performanceId: 'b', decisionId: 'time:duration', points: 1 }))
    ).toEqual(['T-a', 'T-b']);
  });
  it('sans rang public, à numéro égal : ordre de la liste, pas le classement caché', () => {
    const view = publicViewOf(
      projectArtistic([
        ...head,
        ...perf('a', 1, 4, 'published'),
        ...perf('b', 1, 9, 'published'),
        ev(E.penaltyDecided, { performanceId: 'b', decisionId: 'time:duration', points: 1 }),
      ])
    );
    expect(view.results.map(r => r.title)).toEqual(['T-a', 'T-b']);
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
      revealed: null,
      max: null,
    });
  });
});

describe('dernière note (docs/adr/0128 § 10)', () => {
  const status = (id: string, s: string) => ev(E.statusChanged, { performanceId: id, status: s });
  const revealedAfter = (...events: ArtisticReplayEvent[]) =>
    publicViewOf(projectArtistic([...head, ...events])).revealed;
  const a = perf('a', 1, 6, 'published');

  it('la dernière prestation publiée, avec sa ligne de résultat', () => {
    expect(revealedAfter(...a)).toMatchObject({ performanceId: 'a', rank: 1, provisional: false });
    expect(revealedAfter(...a)?.final).not.toBeNull();
    // Dernière par l'ordre du journal, pas par le numéro ni le rang
    const two = [...perf('b', 2, 9, 'validated'), ...perf('a', 1, 6, 'validated')];
    expect(revealedAfter(...two, status('b', 'published'), status('a', 'published'))?.title).toBe(
      'T-a'
    );
  });
  it('reste à l’appel et à la préparation de la suivante, tombe à son départ', () => {
    const next = perf('b', 2, 0);
    expect(revealedAfter(...a, ...next, status('b', 'called'))?.title).toBe('T-a');
    const ready = [...a, ...next, status('b', 'called'), status('b', 'ready')];
    expect(revealedAfter(...ready)?.title).toBe('T-a');
    expect(revealedAfter(...ready, status('b', 'running'))).toBeNull();
  });
  it('reprise après interruption : pas un départ', () => {
    const cut = [...perf('b', 2, 0, 'running'), status('b', 'interrupted')];
    expect(revealedAfter(...cut, ...a, status('b', 'running'))?.title).toBe('T-a');
  });
  it('fin de saisie et validation ne révèlent rien', () => {
    for (const upTo of ['finished', 'deliberating', 'validated'])
      expect(revealedAfter(...perf('a', 1, 6, upTo))).toBeNull();
    const closed = ev(E.ballotClosed, {
      performanceId: 'a',
      program: 'single',
      judgeId: 'j1',
      ballotVersion: undefined,
    });
    expect(revealedAfter(...perf('a', 1, 6, 'finished'), closed)).toBeNull();
  });
  it('provisoire : ni note ni rang', () => {
    const view = publicViewOf(
      projectArtistic([
        ev(E.profileSet, { profileId: 'laser-asl-ffe-2026-2027', dropExtremes: true }),
        ...a,
      ])
    );
    expect(view.revealed).toMatchObject({ provisional: true, final: null, rank: null });
  });
  it('à deux programmes, le départ d’un passage compte, sa reprise non', () => {
    const passage = (s: string) =>
      ev(E.passageStatusChanged, { performanceId: 'b', program: 'technique', status: s });
    const kata = (...events: ArtisticReplayEvent[]) =>
      publicViewOf(
        projectArtistic([
          ev(E.profileSet, { profileId: 'classical-ffe-2024-v4.1' }),
          ...perf('b', 2, 0),
          ...events,
        ])
      ).revealed;
    const published = perf('a', 1, 0, 'published');
    expect(kata(...published, passage('called'))?.title).toBe('T-a');
    expect(kata(...published, passage('called'), passage('running'))).toBeNull();
    const cut = [passage('called'), passage('running'), passage('interrupted')];
    expect(kata(...cut, ...published, passage('running'))?.title).toBe('T-a');
  });
});

describe('contexte de la note (docs/adr/0128 § 11)', () => {
  it('catégorie de chaque prestation ; null sans catégorie', () => {
    const duel = (id: string, order: number, upTo?: string) =>
      perf(id, order, upTo === 'published' ? 6 : 0, upTo).map(e =>
        e.type === E.performanceRegistered
          ? { ...e, payload: { ...e.payload, category: 'duel' } }
          : e
      );
    const view = publicViewOf(
      projectArtistic([
        ...head,
        ...duel('b', 2, 'called'),
        ...duel('a', 1, 'published'),
        ...duel('c', 3),
        ...perf('d', 4, 6, 'published'),
      ])
    );
    expect(view.current?.category).toBe('duel');
    expect(view.next?.category).toBe('duel');
    expect(view.results.map(r => [r.title, r.category])).toEqual([
      ['T-a', 'duel'],
      ['T-d', null],
    ]);
    expect(view.revealed?.category).toBeNull();
  });
  it('note maximale du règlement', () => {
    expect(publicViewOf(projectArtistic(head)).max).toBe(30);
  });
});
