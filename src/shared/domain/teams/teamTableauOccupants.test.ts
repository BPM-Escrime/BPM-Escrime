/** Équipes d'une case du tableau d'équipes, même partielles (#2381) ; rencontre refusée (o.99.8) */
import { describe, it, expect } from 'vitest';
import {
  placeRankedTeamsInTable,
  resolveTeamTableauOccupants,
  resolveTeamTableauSlot,
  teamTableauSlotWinner,
} from './teamCalculations';
import { isRefusedMeeting } from './teamWithdrawal';
import type { TeamMatchRow, TeamRow } from './team.types';

const team = (id: string): TeamRow => ({ id, name: id, club: '', fencers: [] });
const four = ['A', 'B', 'C', 'D'].map(team);
const byId = new Map(four.map(t => [t.id, t]));
const placements = placeRankedTeamsInTable(four, 4); // A, D, C, B
const row = (round: number, position: number, a: string, b: string, winnerId: string | null) =>
  ({
    id: `t${round}-${position}`,
    round,
    position,
    teamAId: a,
    teamBId: b,
    scoreBoutsA: 0,
    scoreBoutsB: 0,
    status: winnerId ? 'finished' : 'in_progress',
    winnerId,
    currentBoutIndex: 0,
    bouts: [],
  }) as TeamMatchRow;

describe('resolveTeamTableauOccupants', () => {
  it('case en attente : l’équipe qualifiée est connue avant son adversaire', () => {
    const byKey = new Map([
      ['2-0', row(2, 0, 'A', 'D', 'A')],
      ['2-1', row(2, 1, 'C', 'B', null)],
    ]);
    expect(resolveTeamTableauSlot(1, 0, 4, placements, byKey, byId).teamA).toBeNull();
    const [a, b] = resolveTeamTableauOccupants(1, 0, 4, placements, byKey, byId);
    expect([a?.id, b?.id]).toEqual(['A', undefined]);
  });

  it('premier tour non tiré : équipes du placement ; rencontre tirée : ses équipes', () => {
    const [a, b] = resolveTeamTableauOccupants(2, 1, 4, placements, new Map(), byId);
    expect([a?.id, b?.id]).toEqual(['C', 'B']);
    const byKey = new Map([['2-1', row(2, 1, 'B', 'C', null)]]);
    const [x, y] = resolveTeamTableauOccupants(2, 1, 4, placements, byKey, byId);
    expect([x?.id, y?.id]).toEqual(['B', 'C']);
  });

  it('teamTableauSlotWinner : exempt ou vainqueur, rien tant que la rencontre court', () => {
    const three = placeRankedTeamsInTable(four.slice(0, 3), 4); // A exempt
    const bye = resolveTeamTableauSlot(2, 0, 4, three, new Map(), byId);
    expect(teamTableauSlotWinner(bye, byId)?.id).toBe('A');
    const live = new Map([['2-1', row(2, 1, 'C', 'B', null)]]);
    expect(
      teamTableauSlotWinner(resolveTeamTableauSlot(2, 1, 4, three, live, byId), byId)
    ).toBeNull();
  });
});

describe('isRefusedMeeting', () => {
  it('équipe retirée : refusée tant que la rencontre n’est pas finie', () => {
    const w = new Set(['B']);
    expect(isRefusedMeeting(row(2, 1, 'C', 'B', null), w)).toBe(true);
    expect(isRefusedMeeting(row(2, 1, 'C', 'B', 'C'), w)).toBe(false);
    expect(isRefusedMeeting(row(2, 0, 'A', 'D', null), w)).toBe(false);
  });
});
