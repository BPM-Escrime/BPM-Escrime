import { describe, expect, it } from 'vitest';
import type { Match, RefereeRole } from '../../types';
import { keptRefereeIds, matchRefereeList } from './matchRefereeList';

const roles = { assistant: { pools: true, fromRound: 8 }, video: { fromRound: null } };
const match = (entries: Array<[string, RefereeRole]>, poolId?: string) =>
  ({
    id: 'm1',
    poolId,
    round: 8,
    refereeRoles: entries.map(([id, role]) => ({ referee: { id }, role })),
  }) as unknown as Match;

describe('arbitres de l’affectation automatique (docs/adr/0084 §3, §6)', () => {
  const posed = match([
    ['old', 'P'],
    ['x', 'A'],
    ['v', 'V'],
  ]);

  it('rôle demandé repourvu, vidéo non demandée gardée et écartée des candidats', () => {
    expect(matchRefereeList(posed, roles, 'p', [{ refereeId: 'a', role: 'A' }])).toEqual([
      { refereeId: 'p', role: 'P' },
      { refereeId: 'a', role: 'A' },
      { refereeId: 'v', role: 'V' },
    ]);
    expect([...keptRefereeIds([posed], roles, new Set())]).toEqual(['v']);
  });

  it('match verrouillé : assistant et vidéo gardés, donc écartés', () => {
    expect([...keptRefereeIds([posed], roles, new Set(['m1']))]).toEqual(['x', 'v']);
  });

  it('rôle demandé non repourvu : l’ancien tombe ; sans principal, le match est vidé', () => {
    expect(matchRefereeList(posed, roles, 'p', [])).toEqual([
      { refereeId: 'p', role: 'P' },
      { refereeId: 'v', role: 'V' },
    ]);
    expect(matchRefereeList(posed, roles, undefined, [])).toEqual([]);
  });

  it('rien à remplacer : seul le principal change ; jamais deux rôles', () => {
    expect(matchRefereeList(match([]), roles, 'p', [])).toBeNull();
    expect(matchRefereeList(match([['p', 'V']]), roles, 'p', [])).toBeNull();
    expect(
      matchRefereeList(match([['p', 'V']]), roles, 'p', [{ refereeId: 'a', role: 'A' }])
    ).toHaveLength(2);
  });
});
