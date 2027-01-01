/**
 * Jury de la création et participants (docs/adr/0127 § 2, § 3, § 8).
 */
import { describe, expect, it } from 'vitest';
import { canChangeStatus, PERFORMANCE_STATUSES, type PerformanceStatus } from './performanceStatus';
import {
  engagedFencerIds,
  fencerCountIssue,
  individualPerformances,
  juryOfCount,
  PERFORMANCE_EXITS,
  silentPresidentOf,
} from './participants';

describe('silentPresidentOf (docs/adr/0127 § 8)', () => {
  it('président hors des juges ; null s’il note, sans président ou sans jury', () => {
    expect(silentPresidentOf({ judgeIds: ['J1'], presidentId: 'P' })).toBe('P');
    expect(silentPresidentOf({ judgeIds: ['J1'], presidentId: 'J1' })).toBeNull();
    expect(silentPresidentOf({ judgeIds: ['J1'], presidentId: null })).toBeNull();
    expect(silentPresidentOf(null)).toBeNull();
  });
});

describe('juryOfCount', () => {
  it('J1…Jn ; le président note : il est dans les juges', () => {
    expect(juryOfCount(3, true)).toEqual({ judgeIds: ['J1', 'J2', 'J3'], presidentId: 'J1' });
  });
  it('le président ne note pas : hors de judgeIds, le nombre de juges ne change pas', () => {
    const jury = juryOfCount(3, false);
    expect(jury.judgeIds).toEqual(['J1', 'J2', 'J3']);
    expect(jury.judgeIds).not.toContain(jury.presidentId);
  });
  it('nombre ramené aux bornes du contrat', () => {
    expect(juryOfCount(0, true).judgeIds).toEqual(['J1']);
    expect(juryOfCount(99, true).judgeIds).toHaveLength(20);
  });
});

describe('fencerCountIssue (category_limits)', () => {
  const categories = [{ id: 'duel', minFighters: 2, maxFighters: 2 }];
  it('hors bornes : trop peu ou trop ; dans les bornes : rien', () => {
    expect(fencerCountIssue(1, 'duel', categories)).toBe('too_few');
    expect(fencerCountIssue(3, 'duel', categories)).toBe('too_many');
    expect(fencerCountIssue(2, 'duel', categories)).toBeNull();
  });
  it('sans catégorie ou sans bornes : rien', () => {
    expect(fencerCountIssue(9, null, categories)).toBeNull();
    expect(fencerCountIssue(9, 'duel', [{ id: 'duel' }])).toBeNull();
    expect(fencerCountIssue(9, 'duel', undefined)).toBeNull();
  });
});

describe('individualPerformances (Kata et solo)', () => {
  it('une prestation par tireur : libellé et numéro à la suite, jamais un nom', () => {
    expect(individualPerformances(['a', 'b'], 'Kata', [1, 4])).toEqual([
      { title: 'Kata 5', order: 5, fencerIds: ['a'] },
      { title: 'Kata 6', order: 6, fencerIds: ['b'] },
    ]);
  });
});

describe('sorties d’une prestation', () => {
  it('forfait / abandon → withdrawn, exclusion → excluded, erreur → cancelled', () => {
    expect(PERFORMANCE_EXITS.map(x => [x.reason, x.status])).toEqual([
      ['withdrawal', 'withdrawn'],
      ['exclusion', 'excluded'],
      ['mistake', 'cancelled'],
    ]);
    expect(PERFORMANCE_EXITS.every(x => canChangeStatus('planned', x.status))).toBe(true);
    expect(PERFORMANCE_EXITS.some(x => canChangeStatus('published', x.status))).toBe(false);
  });
});

describe('tireurs engagés (docs/adr/0127 § 4)', () => {
  it('ceux des prestations non sorties, publiées comprises', () => {
    const of = (status: PerformanceStatus) => [
      ...engagedFencerIds([{ status, fencerIds: [status] }]),
    ];
    expect(PERFORMANCE_STATUSES.flatMap(of)).toEqual(
      PERFORMANCE_STATUSES.filter(s => !['withdrawn', 'excluded', 'cancelled'].includes(s))
    );
  });
});
