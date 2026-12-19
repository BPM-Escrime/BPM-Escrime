import { describe, expect, it } from 'vitest';
import type { ClubBout } from '../../types/club';
import {
  filterBoutsBySource,
  isCompetitionBout,
  opponentOf,
  weightedWinRate,
} from './competitionStats';
import { computeHeadToHead, computeLeaderboard, computeMemberStats } from '../../utils/clubStats';

const bout = (over: Partial<ClubBout>): ClubBout => ({
  id: 'b',
  sessionId: 's1',
  date: '2026-12-01',
  memberAId: 'm1',
  memberBId: 'm2',
  scoreA: 5,
  scoreB: 3,
  maxScore: 5,
  winnerId: 'm1',
  status: 'finished',
  entryMode: 'master',
  createdAt: 'x',
  updatedAt: 'x',
  ...over,
});
const comp = (over: Partial<ClubBout>): ClubBout =>
  bout({
    source: 'competition',
    sessionId: 'sc',
    memberBId: null,
    opponent: { name: 'Zoé Autre', club: 'Club B' },
    ...over,
  });

describe('statistiques d’un combat de compétition (ADR-0100)', () => {
  it('zones et cartons du côté membre comptés ; côté hors club ignoré', () => {
    const s = computeMemberStats('m1', [comp({ zonesA: 'AC', cardsA: 'J' })]);
    expect(s.bouts).toBe(1);
    expect(s.victories).toBe(1);
    expect(s.zonesScored).toMatchObject({ A: 1, C: 1 });
    expect(s.cards.J).toBe(1);
  });
  it('salves du côté membre comptées', () => {
    const s = computeMemberStats('m1', [comp({ salvesA: 3 })]);
    expect(s.salves).toBe(3);
    expect(s.salveBouts).toBe(1);
  });
});

describe('filterBoutsBySource', () => {
  const list = [bout({ id: 'a' }), comp({ id: 'b' })];
  it('salle, compétition, tout', () => {
    expect(filterBoutsBySource(list, 'club').map(b => b.id)).toEqual(['a']);
    expect(filterBoutsBySource(list, 'competition').map(b => b.id)).toEqual(['b']);
    expect(filterBoutsBySource(list, 'all')).toHaveLength(2);
    expect(filterBoutsBySource(list, undefined)).toHaveLength(2);
    expect(isCompetitionBout(list[1])).toBe(true);
  });
});

describe('opponentOf', () => {
  it('membre : son identifiant', () => {
    expect(opponentOf(bout({}), 'm1')).toEqual({ id: 'm2', external: false });
    expect(opponentOf(bout({}), 'm2')).toEqual({ id: 'm1', external: false });
    expect(opponentOf(bout({}), 'm9')).toBeNull();
  });
  it('hors club : clé nom et club normalisés, licence ignorée (ADR-0100)', () => {
    const a = opponentOf(comp({ opponent: { name: 'Zoé  AUTRE', club: 'club b' } }), 'm1')!;
    const b = opponentOf(comp({ opponent: { name: 'zoe autre', club: 'Club B' } }), 'm1')!;
    expect(a.id).toBe(b.id);
    expect(a).toMatchObject({ external: true, name: 'Zoé  AUTRE' });
    expect(opponentOf(comp({ opponent: { name: 'X', license: '12 34' } }), 'm1')!.id).toBe(
      'ext:x|'
    );
    expect(opponentOf(comp({ opponent: undefined }), 'm1')).toBeNull();
  });
});

describe('statistiques avec compétitions', () => {
  const list = [
    bout({ id: '1' }),
    comp({ id: '2', winnerId: 'opponent', scoreA: 2, scoreB: 5 }),
    comp({ id: '3', winnerId: 'm1' }),
  ];
  it('bilan : les combats de compétition comptent, pas comme séances', () => {
    const s = computeMemberStats('m1', list);
    expect(s).toMatchObject({ bouts: 3, victories: 2, defeats: 1, sessions: 1 });
  });
  it('face-à-face : adversaire hors club regroupé par clé, avec son nom', () => {
    const h = computeHeadToHead('m1', list);
    const ext = h.find(x => x.opponentId.startsWith('ext:'))!;
    expect(ext).toMatchObject({ bouts: 2, victories: 1, defeats: 1, opponentName: 'Zoé Autre' });
    expect(h.find(x => x.opponentId === 'm2')).toMatchObject({ bouts: 1, victories: 1 });
  });
  it('classement : seuls les membres, jamais l’adversaire hors club', () => {
    expect(computeLeaderboard(list).map(s => s.memberId)).toEqual(['m1', 'm2']);
  });
  it('pondération : taux pondéré, classement sur ce taux seulement si demandé', () => {
    // m1 : 1 victoire de salle, 1 victoire et 1 défaite de compétition (coefficient 2)
    expect(weightedWinRate('m1', list, 2)).toBeCloseTo((1 + 2) / (1 + 2 + 2));
    expect(weightedWinRate('m1', list, undefined)).toBeCloseTo(2 / 3);
    expect(weightedWinRate('m9', list, 2)).toBe(0);
    const plain = computeLeaderboard(list);
    expect(plain[0].weightedWinRate).toBeUndefined();
    const weighted = computeLeaderboard(list, { competitionWeight: 2 });
    expect(weighted[0].weightedWinRate).toBeCloseTo(0.6);
  });
  it('le coefficient change l’ordre du classement', () => {
    const l = [
      bout({ id: 's1' }), // salle : m1 bat m2
      comp({ id: 'c1', winnerId: 'opponent', scoreA: 2, scoreB: 5 }), // m1 perd en compétition
      comp({ id: 'c2', memberAId: 'm2', winnerId: 'm2' }), // m2 gagne en compétition
      comp({ id: 'c3', memberAId: 'm2', winnerId: 'm2' }),
    ];
    expect(computeLeaderboard(l).map(s => s.memberId)[0]).toBe('m2');
    expect(computeLeaderboard(l, { competitionWeight: 0.1 }).map(s => s.memberId)[0]).toBe('m1');
  });
  it('pondération sans compétition : aucun taux pondéré', () => {
    expect(
      computeLeaderboard([bout({})], { competitionWeight: 2 })[0].weightedWinRate
    ).toBeUndefined();
  });
});
