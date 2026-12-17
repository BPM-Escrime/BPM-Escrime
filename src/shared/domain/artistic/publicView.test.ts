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
    expect(prov.results[0]).toMatchObject({ rank: null, final: null, title: 'T-a' });
  });
  it('épreuve sans prestation : vue vide', () => {
    expect(publicViewOf(projectArtistic([]))).toEqual({
      profileId: null,
      current: null,
      next: null,
      results: [],
    });
  });
});
