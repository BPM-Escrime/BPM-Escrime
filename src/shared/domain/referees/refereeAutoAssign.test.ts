import { describe, it, expect } from 'vitest';
import { autoAssignReferees } from './refereeAutoAssign';
import { solveRefereeMatching } from './refereeMatching';
import { shareReferees } from './refereeGroups';
import type { Fencer, Match, Pool, Referee } from '../../types';
import { MatchStatus } from '../../types';

const fencer = (id: string, club: string, extra: Partial<Fencer> = {}): Fencer =>
  ({ id, firstName: id, lastName: id, club, nationality: 'FRA', ...extra }) as Fencer;

const referee = (id: string, club: string, extra: Partial<Referee> = {}): Referee =>
  ({
    id,
    firstName: id,
    lastName: '',
    club,
    nationality: 'FRA',
    status: 'available',
    ...extra,
  }) as Referee;

let n = 0;
const match = (a: Fencer, b: Fencer, extra: Partial<Match> = {}): Match =>
  ({
    id: `m${++n}`,
    number: n,
    fencerA: a,
    fencerB: b,
    status: MatchStatus.NOT_STARTED,
    ...extra,
  }) as Match;

const pool = (id: string, number: number, fencers: Fencer[]): Pool => {
  const matches = [match(fencers[0], fencers[1], { poolId: id })];
  return { id, number, fencers, matches } as Pool;
};

describe('autoAssignReferees', () => {
  it('exemple de l’issue : chaque poule a un arbitre neutre, même arbitre pour toute la poule', () => {
    const p1 = pool('p1', 1, [fencer('a1', 'A'), fencer('b1', 'B')]);
    const p2 = pool('p2', 2, [fencer('a2', 'A'), fencer('c2', 'C')]);
    p1.matches.push(match(p1.fencers[1], p1.fencers[0], { poolId: 'p1' }));
    const refs = [
      referee('R1', 'C', { category: 'Régional' }),
      referee('R2', 'X', { category: 'National' }),
    ];
    const pending = [...p1.matches, ...p2.matches];
    const res = autoAssignReferees(pending, [p1, p2], refs, {
      neutrality: { club: true, nationality: false, region: false },
    });
    expect(res.shortages).toEqual([]);
    for (const m of p1.matches) expect(res.assignments.get(m.id)?.id).toBe('R1');
    expect(res.assignments.get(p2.matches[0].id)?.id).toBe('R2');
  });

  it('ignore les arbitres occupés dans une autre épreuve et diagnostique le manque', () => {
    const p1 = pool('p1', 4, [fencer('a', 'Lyon'), fencer('b', 'Paris')]);
    const refs = [referee('R1', 'Lyon'), referee('R5', 'Metz')];
    const res = autoAssignReferees(p1.matches, [p1], refs, {
      neutrality: { club: true, nationality: false, region: false },
      busyElsewhere: new Set(['R5']),
    });
    expect(res.assignments.size).toBe(0);
    expect(res.shortages).toHaveLength(1);
    expect(res.shortages[0].slots).toEqual([{ kind: 'pool', number: 4 }]);
    expect(res.shortages[0].compatible).toEqual([]);
    expect(res.shortages[0].conflicts[0].referee.id).toBe('R1');
    expect(res.shortages[0].conflicts[0].reasons).toEqual(['club']);
  });

  it('garde l’arbitre verrouillé à la main', () => {
    const p1 = pool('p1', 1, [fencer('a', 'A'), fencer('b', 'B')]);
    const refs = [referee('R1', 'X'), referee('R2', 'Y')];
    const m = p1.matches[0];
    const res = autoAssignReferees(p1.matches, [p1], refs, {
      neutrality: { club: true, nationality: false, region: false },
      lockedMatchIds: new Set([m.id]),
      current: new Map([[m.id, refs[1]]]),
      matchesToday: new Map([['R2', 50]]),
    });
    expect(res.assignments.get(m.id)?.id).toBe('R2');
  });

  it('tableau : neutralité sur les deux tireurs, un arbitre par match du tour', () => {
    const m1 = match(fencer('x', 'A'), fencer('y', 'B'), { round: 8 });
    const m2 = match(fencer('z', 'C'), fencer('w', 'D'), { round: 8 });
    const refs = [referee('RA', 'C'), referee('RC', 'A')];
    const res = autoAssignReferees([m1, m2], [], refs, {
      neutrality: { club: true, nationality: false, region: false },
    });
    expect(res.assignments.get(m1.id)?.id).toBe('RA');
    expect(res.assignments.get(m2.id)?.id).toBe('RC');
    expect(res.shortages).toEqual([]);
  });
});

describe('autoAssignReferees — réutilisation et matchs de tableau (#1979, ADR-0014)', () => {
  it('sans reuseReferees : un arbitre pour deux poules simultanées → une poule en manque', () => {
    const p1 = pool('q1', 1, [fencer('x1', 'A'), fencer('y1', 'B')]);
    const p2 = pool('q2', 2, [fencer('x2', 'A'), fencer('y2', 'B')]);
    const res = autoAssignReferees([...p1.matches, ...p2.matches], [p1, p2], [referee('R', 'Z')], {
      neutrality: { club: true, nationality: false, region: false },
    });
    expect(res.assignments.size).toBe(1);
    expect(res.shortages.length).toBeGreaterThan(0);
  });

  it('avec reuseReferees : le même arbitre enchaîne les deux poules', () => {
    const p1 = pool('r1', 1, [fencer('x1', 'A'), fencer('y1', 'B')]);
    const p2 = pool('r2', 2, [fencer('x2', 'A'), fencer('y2', 'B')]);
    const res = autoAssignReferees([...p1.matches, ...p2.matches], [p1, p2], [referee('R', 'Z')], {
      neutrality: { club: true, nationality: false, region: false },
      reuseReferees: true,
    });
    expect(res.assignments.size).toBe(2);
    expect(res.shortages).toEqual([]);
  });

  it('réutilisation sans lever la neutralité : arbitre du club de la poule jamais choisi', () => {
    const p1 = pool('s1', 1, [fencer('x1', 'A'), fencer('y1', 'B')]);
    const res = autoAssignReferees(p1.matches, [p1], [referee('R', 'A')], {
      neutrality: { club: true, nationality: false, region: false },
      reuseReferees: true,
    });
    expect(res.assignments.size).toBe(0);
    expect(res.shortages[0].conflicts[0].reasons).toEqual(['club']);
  });

  it('accepte des matchs de tableau réduits (TableauMatch : round, position, arena)', () => {
    const tm = (id: string, position: number) => ({
      id,
      round: 8,
      position,
      arena: position + 1,
      fencerA: { club: 'A' },
      fencerB: { club: 'B' },
    });
    const res = autoAssignReferees(
      [tm('t1', 0), tm('t2', 1)],
      [],
      [referee('R1', 'Z'), referee('R2', 'Y')],
      {
        neutrality: { club: true, nationality: false, region: false },
      }
    );
    expect(res.assignments.size).toBe(2);
    expect(new Set([...res.assignments.values()].map(r => r.id)).size).toBe(2);
  });
});

describe('matchs verrouillés (docs/adr/0084 §5)', () => {
  const neutrality = { club: false, nationality: false, region: false };
  const split = () => {
    const p = pool('s', 1, [fencer('a', 'A'), fencer('b', 'B')]);
    p.strips = [1, 2];
    p.matches = [1, 2].map(strip => match(p.fencers[0], p.fencers[1], { poolId: 's', strip }));
    return p;
  };

  it('poule dédoublée : tenu sur une piste, jamais posé sur l’autre', () => {
    const p = split();
    const res = autoAssignReferees(p.matches, [p], [referee('R1', 'X'), referee('R2', 'Y')], {
      neutrality,
      heldSlots: new Map([['R1', new Set(['pool:s:1'])]]),
      matchesToday: new Map([['R2', 9]]),
    });
    expect(res.assignments.get(p.matches[0].id)?.id).toBe('R1');
    expect(res.assignments.get(p.matches[1].id)?.id).toBe('R2');
  });

  it('poule dédoublée : même arbitre verrouillé sur deux pistes, une seule', () => {
    const p = split();
    const r1 = referee('R1', 'X');
    const res = autoAssignReferees(p.matches, [p], [r1, referee('R2', 'Y')], {
      neutrality,
      lockedMatchIds: new Set(p.matches.map(m => m.id)),
      current: new Map(p.matches.map(m => [m.id, r1])),
    });
    expect(p.matches.map(m => res.assignments.get(m.id)?.id)).toEqual(['R1', 'R2']);
  });

  it('poule dédoublée : le verrou donne le principal de la piste du match', () => {
    const p = split();
    const refs = [referee('R1', 'X'), referee('R2', 'Y')];
    const busyR1 = { neutrality, matchesToday: new Map([['R1', 9]]) };
    const free = autoAssignReferees(p.matches, [p], refs, busyR1);
    expect(free.assignments.get(p.matches[0].id)?.id).toBe('R2');
    const res = autoAssignReferees(p.matches, [p], refs, {
      ...busyR1,
      lockedMatchIds: new Set([p.matches[1].id]),
      current: new Map([[p.matches[1].id, refs[1]]]),
    });
    expect(p.matches.map(m => res.assignments.get(m.id)?.id)).toEqual(['R1', 'R2']);
  });

  it('tenu dans sa poule : reste candidat assistant pour elle, pas ailleurs', () => {
    const p1 = pool('p1', 1, [fencer('a', 'A'), fencer('b', 'B')]);
    const res = autoAssignReferees(p1.matches, [p1], [referee('R1', 'X'), referee('R2', 'Y')], {
      neutrality,
      heldSlots: new Map([['R2', new Set(['pool:p1'])]]),
      matchesToday: new Map([['R2', 9]]),
      roles: { assistant: { pools: true, fromRound: null }, video: { fromRound: null } },
    });
    expect(res.roleAssignments.get(p1.matches[0].id)?.[0].referee.id).toBe('R2');
  });

  it('manque : arbitres compatibles listés', () => {
    const pools = [1, 2].map(n => pool(`q${n}`, n, [fencer('a', 'A'), fencer('b', 'B')]));
    const res = autoAssignReferees(
      pools.flatMap(p => p.matches),
      pools,
      [referee('R1', 'X')],
      { neutrality }
    );
    expect(res.shortages[0].missing).toBe(1);
    expect(res.shortages[0].compatible.map(r => r.id)).toEqual(['R1']);
  });
});

describe('résolution commune de plusieurs épreuves (docs/adr/0114)', () => {
  const rules = { club: true, nationality: false, region: false };
  const slot = (id: string, neutrality?: typeof rules) => ({ id, clubs: ['A'], neutrality });

  it('neutralité propre au créneau', () => {
    const res = solveRefereeMatching(
      [slot('stricte'), slot('libre', { ...rules, club: false })],
      [{ id: 'r1', club: 'A' }],
      { neutrality: rules }
    );
    expect([...res.assignments]).toEqual([['libre', 'r1']]);
  });
});

describe('shareReferees (docs/adr/0114)', () => {
  const slots = [
    { id: 'a1', group: 'a' },
    { id: 'b1', group: 'b' },
  ];
  const can = (ref: string, slot: string) => ref === 'polyvalent' || slot === 'a1';

  it('partage complet quel que soit l’ordre', () => {
    for (const refs of [
      ['polyvalent', 'fixe'],
      ['fixe', 'polyvalent'],
    ])
      expect(Object.fromEntries(shareReferees(slots, refs, can))).toEqual({
        fixe: 'a',
        polyvalent: 'b',
      });
  });
});
