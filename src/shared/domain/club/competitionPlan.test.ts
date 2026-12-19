import { describe, expect, it } from 'vitest';
import { planCompetition, type SourceCompetition } from './competitionPlan';

const members = [
  { id: 'm1', firstName: 'Léa', lastName: 'Dupont', license: '111' },
  { id: 'm2', firstName: 'Paul', lastName: 'Martin' },
];

const comp = (over: Partial<SourceCompetition> = {}): SourceCompetition => ({
  id: 'e1',
  title: 'Tournoi',
  date: '2026-12-06',
  weapon: 'E',
  isTeamEvent: false,
  fencers: [
    { id: 'f1', firstName: 'Léa', lastName: 'Dupont', license: '111', finalRank: 3 },
    { id: 'f2', firstName: 'Paul', lastName: 'Martin', club: 'Club A', finalRank: 1 },
    { id: 'f3', firstName: 'Zoé', lastName: 'Autre', club: 'Club B', license: '777' },
  ],
  matches: [
    {
      id: 'x1',
      phase: 'pool',
      status: 'finished',
      maxScore: 5,
      scoreA: { value: 5 },
      scoreB: { value: 2 },
      fencerAId: 'f1',
      fencerBId: 'f3',
    },
    {
      id: 'x2',
      phase: 'tableau',
      round: 8,
      status: 'finished',
      maxScore: 15,
      scoreA: { value: 15 },
      scoreB: { value: 12 },
      fencerAId: 'f2',
      fencerBId: 'f1',
    },
    {
      id: 'x3',
      phase: 'pool',
      status: 'finished',
      maxScore: 5,
      scoreA: { value: 5 },
      scoreB: { value: 1 },
      fencerAId: 'f3',
      fencerBId: null,
    },
  ],
  ...over,
});

describe('planCompetition', () => {
  it('rapproche, convertit, établit le palmarès', () => {
    const p = planCompetition(comp(), members);
    expect(p.ref).toBe('e1');
    expect(p.fencers.map(f => f.match.status)).toEqual(['matched', 'matched', 'unknown']);
    expect(p.bouts.map(b => b.sourceMatchId)).toEqual(['x1', 'x2']);
    expect(p.bouts[0]).toMatchObject({
      memberAId: 'm1',
      memberBId: null,
      opponent: { name: 'Autre Zoé', club: 'Club B', license: '777' },
    });
    expect(p.bouts[1]).toMatchObject({ memberAId: 'm2', memberBId: 'm1', phase: 'tableau:8' });
    expect(p.skipped.bye).toBe(1);
    expect(p.results).toEqual([
      { memberId: 'm1', rank: 3, participants: 3 },
      { memberId: 'm2', rank: 1, participants: 3 },
    ]);
    expect([...p.memberIds].sort()).toEqual(['m1', 'm2']);
  });

  it('choix de l’utilisateur : tireur inconnu associé à un membre, tireur ignoré', () => {
    const key = planCompetition(comp(), members).fencers[2].key;
    const p = planCompetition(comp(), members, { [key]: 'm2' });
    expect(p.fencers[2].match).toMatchObject({ status: 'matched', memberId: 'm2', by: 'saved' });
    // m2 rencontre m2 ? deux tireurs sur le même membre : le choix enregistré reste honoré
    expect(p.bouts[0]).toMatchObject({ memberAId: 'm1', memberBId: 'm2' });
    const ignored = planCompetition(comp(), members, { [key]: null });
    expect(ignored.fencers[2].match.ignored).toBe(true);
    expect(ignored.bouts[0].memberBId).toBeNull();
  });

  it('épreuve par équipes : aucun combat retenu', () => {
    const p = planCompetition(comp({ isTeamEvent: true }), members);
    expect(p.bouts).toEqual([]);
    expect(p.skipped).toEqual({ not_finished: 0, no_score: 0, forfeit: 0, bye: 0, no_member: 0 });
  });

  it('tireur de match absent de la liste : match écarté (bye)', () => {
    const p = planCompetition(
      comp({
        matches: [
          {
            id: 'x9',
            phase: 'pool',
            status: 'finished',
            maxScore: 5,
            scoreA: { value: 5 },
            scoreB: { value: 1 },
            fencerAId: 'f1',
            fencerBId: 'inconnu',
          },
        ],
      }),
      members
    );
    expect(p.bouts).toEqual([]);
    expect(p.skipped.bye).toBe(1);
  });
});
