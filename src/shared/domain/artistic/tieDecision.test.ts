/**
 * Départage par le jury (docs/adr/0127 § 12) : règles pures, et calcul du classement par le rejeu.
 */
import { describe, it, expect } from 'vitest';
import {
  ARTISTIC_EVENT as E,
  applyTieDecisions,
  isValidTieDecision,
  projectArtistic,
  publicViewOf,
  resultsReportOf,
  standingsOf,
  tieGroupsOf,
  withTieDecision,
  type PerformanceStatus,
  type RankedPerformance,
} from './index';

const row = (id: string, rank: number, over: Partial<RankedPerformance> = {}) => ({
  id,
  rank,
  final: 20,
  juryRequired: false,
  ...over,
});
const tied = (id: string, rank: number, over: Partial<RankedPerformance> = {}) =>
  row(id, rank, { juryRequired: true, ...over });
const view = (r: readonly RankedPerformance[]) =>
  r.map(x => [x.id, x.rank, x.tieReason, x.juryRequired]);

describe('application après la cascade', () => {
  it('ordre du jury, motif `jury`, `juryRequired` à faux ; le reste du classement inchangé', () => {
    const ranking = [row('z', 1), tied('a', 2, { tieReason: 'n1' }), tied('b', 2), row('y', 4)];
    expect(view(applyTieDecisions(ranking, [['b', 'a']]))).toEqual([
      ['z', 1, undefined, false],
      ['b', 2, 'n1', false],
      ['a', 3, 'jury', false],
      ['y', 4, undefined, false],
    ]);
  });
  it('nouvel ex aequo absent de la décision : sans effet, sans erreur', () => {
    const ranking = [tied('a', 1), tied('b', 1), tied('c', 1)];
    expect(applyTieDecisions(ranking, [['b', 'a']])).toEqual(ranking);
  });
  it('une prestation sortie de l’égalité : les autres gardent l’ordre du jury', () => {
    const ranking = [row('c', 1), tied('a', 2), tied('b', 2)];
    expect(applyTieDecisions(ranking, [['b', 'c', 'a']]).map(r => r.id)).toEqual(['c', 'b', 'a']);
  });
  it('la cascade prime : sans égalité, la décision ne change rien', () => {
    const ranking = [row('a', 1), row('b', 2, { tieReason: 'n2' })];
    expect(applyTieDecisions(ranking, [['b', 'a']])).toEqual(ranking);
  });
});

describe('décisions et groupes', () => {
  it('une décision remplace toute décision qui partage une prestation, et elles seules', () => {
    expect(
      withTieDecision(
        [
          ['a', 'b'],
          ['c', 'd'],
          ['e', 'f'],
        ],
        ['b', 'c']
      )
    ).toEqual([
      ['e', 'f'],
      ['b', 'c'],
    ]);
  });
  it('deux groupes voisins restent distincts, tranchés ou non', () => {
    const ranking = [tied('a', 1), tied('b', 1), tied('c', 3), tied('d', 3)];
    const ids = (r: readonly RankedPerformance[]) => tieGroupsOf(r).map(g => g.map(x => x.id));
    expect(ids(ranking)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(ids(applyTieDecisions(ranking, [['b', 'a']]))).toEqual([
      ['b', 'a'],
      ['c', 'd'],
    ]);
  });
  it('liste : exactement un groupe, chacune une fois, toutes validées, aucune publiée', () => {
    const ranking = [tied('a', 1), tied('b', 1), row('c', 3)];
    const valid = (ids: string[], b: PerformanceStatus = 'validated') =>
      isValidTieDecision(ids, ranking, id => (id === 'b' ? b : 'validated'));
    expect(valid(['b', 'a'])).toBe(true);
    for (const ids of [[], ['a'], ['a', 'b', 'c'], ['a', 'b', 'x'], ['a', 'b', 'a'], ['c']])
      expect(valid(ids)).toBe(false);
    expect(valid(['a', 'b'], 'deliberating')).toBe(false);
    expect(valid(['a', 'b'], 'published')).toBe(false);
  });
});

describe('rejeu', () => {
  const crit = { story: 8, scenography: 8, space: 8, harmony: 8, interpretation: 8 };
  const classical = {
    scenario: 7,
    staging: 7,
    costumes: 7,
    theatrical: 7,
    physical: 7,
    space: 7,
  };
  const ev = (type: string, payload: Record<string, unknown>) => ({ type, payload });
  const events = (profileId: string, status: string) => [
    ev(E.profileSet, { profileId }),
    ev(E.juryComposed, { judgeIds: ['j1'], presidentId: 'j1' }),
    ...['a', 'b'].flatMap((performanceId, i) => [
      ev(E.performanceRegistered, {
        performanceId,
        title: performanceId,
        order: i + 1,
        fencerIds: [],
      }),
      ...(profileId.startsWith('classical') ? ['technique', 'free'] : ['single']).map(program =>
        ev(E.ballotSubmitted, {
          performanceId,
          program,
          judgeId: 'j1',
          phrases: [{ phraseId: 'p', difficulty: 'simple', mark: 5 }],
          criteria: program === 'single' ? crit : classical,
          ballotVersion: 1,
        })
      ),
      ev(E.statusChanged, { performanceId, status }),
    ]),
  ];
  const decided = ev(E.tieDecided, { performanceIds: ['b', 'a'], authorityId: 'dt' });

  it.each(['laser-asl-ffe-2026-2027', 'classical-ffe-2024-v4.1', 'classical-ffe-v4.1-r2'])(
    'profil publié ou règlement générique (%s) : la décision sépare les ex aequo',
    profileId => {
      const before = events(profileId, 'validated');
      const tie = standingsOf(projectArtistic(before)).ranking;
      expect(tie.map(r => [r.rank, r.juryRequired])).toEqual([
        [1, true],
        [1, true],
      ]);
      expect(view(standingsOf(projectArtistic([...before, decided])).ranking)).toEqual([
        ['b', 1, undefined, false],
        ['a', 2, 'jury', false],
      ]);
    }
  );
  it('fichiers, feuilles et écran public suivent l’ordre du jury', () => {
    const state = projectArtistic([...events('laser-asl-ffe-2026-2027', 'published'), decided]);
    const rows = resultsReportOf(state, 'published').rows;
    expect(rows.map(r => [r.performanceId, r.rank, r.tieReason])).toEqual([
      ['b', 1, null],
      ['a', 2, 'jury'],
    ]);
    expect(publicViewOf(state).results.map(r => [r.performanceId, r.rank])).toEqual([
      ['b', 1],
      ['a', 2],
    ]);
  });
});
