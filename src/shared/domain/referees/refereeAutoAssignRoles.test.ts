/**
 * Seconde passe du moteur unique (docs/adr/0084 §3) : assistant puis vidéo avec les arbitres
 * restants, mêmes règles, simultanéité d'un tour, poule dédoublée : un assistant par piste.
 */
import { describe, it, expect } from 'vitest';
import { autoAssignReferees } from './refereeAutoAssign';
import { NO_EXTRA_ROLES, type ResolvedRefereeRoles } from './refereeingSettings';
import type { Fencer, Match, Pool, Referee } from '../../types';
import { MatchStatus } from '../../types';

const NEUTRAL = { club: true, nationality: false, region: false };

const fencer = (id: string, club: string): Fencer =>
  ({ id, firstName: id, lastName: id, club, nationality: 'FRA' }) as Fencer;

const referee = (id: string, club: string, extra: Partial<Referee> = {}): Referee =>
  ({ id, firstName: id, lastName: '', club, status: 'available', ...extra }) as Referee;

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

const pool = (id: string, number: number, clubs: [string, string], strips?: number[]): Pool => {
  const fencers = [fencer(`${id}a`, clubs[0]), fencer(`${id}b`, clubs[1])];
  const matches = strips
    ? strips.map(strip => match(fencers[0], fencers[1], { poolId: id, strip }))
    : [match(fencers[0], fencers[1], { poolId: id })];
  return { id, number, fencers, matches, ...(strips ? { strips } : {}) } as Pool;
};

const roles = (patch: Partial<ResolvedRefereeRoles>): ResolvedRefereeRoles => ({
  ...NO_EXTRA_ROLES,
  ...patch,
});
const ASSISTANT_POOLS = roles({ assistant: { pools: true, fromRound: null } });

const tm = (id: string, round: number, clubs: [string, string]) => ({
  id,
  round,
  position: 0,
  fencerA: { club: clubs[0] },
  fencerB: { club: clubs[1] },
});

const extraOf = (res: ReturnType<typeof autoAssignReferees>, matchId: string) =>
  (res.roleAssignments.get(matchId) ?? []).map(e => `${e.role}:${e.referee.id}`);

describe('seconde passe : assistant en poules (ADR-0084 §3, §4)', () => {
  it('après les principaux, un assistant par poule parmi les arbitres restants', () => {
    const p1 = pool('p1', 1, ['A', 'B']);
    const p2 = pool('p2', 2, ['C', 'D']);
    const refs = ['R1', 'R2', 'R3', 'R4'].map(id => referee(id, `Z${id}`));
    const res = autoAssignReferees([...p1.matches, ...p2.matches], [p1, p2], refs, {
      neutrality: NEUTRAL,
      roles: ASSISTANT_POOLS,
    });
    const principals = [p1, p2].map(p => res.assignments.get(p.matches[0].id)!.id);
    const assistants = [p1, p2].map(p => res.roleAssignments.get(p.matches[0].id)![0]);
    expect(assistants.map(a => a.role)).toEqual(['A', 'A']);
    // Quatre arbitres distincts : jamais un principal assistant sur le même tour
    expect(new Set([...principals, ...assistants.map(a => a.referee.id)]).size).toBe(4);
    expect(res.roleShortages).toEqual([]);
  });

  it('réglage absent : principaux seulement', () => {
    const p1 = pool('p1', 1, ['A', 'B']);
    const refs = ['R1', 'R2'].map(id => referee(id, `Z${id}`));
    for (const opts of [{}, { roles: NO_EXTRA_ROLES }]) {
      const res = autoAssignReferees(p1.matches, [p1], refs, { neutrality: NEUTRAL, ...opts });
      expect(res.assignments.size).toBe(1);
      expect(res.roleAssignments.size).toBe(0);
    }
  });

  it('simultanéité : un arbitre posé sur le tour, même en réutilisation, n’est pas assistant', () => {
    const p1 = pool('p1', 1, ['A', 'B']);
    const p2 = pool('p2', 2, ['C', 'D']);
    const refs = ['R1', 'R2', 'R3'].map(id => referee(id, `Z${id}`));
    const res = autoAssignReferees([...p1.matches, ...p2.matches], [p1, p2], refs, {
      neutrality: NEUTRAL,
      reuseReferees: true,
      roles: ASSISTANT_POOLS,
    });
    const principals = new Set([p1, p2].map(p => res.assignments.get(p.matches[0].id)!.id));
    const assistants = [...res.roleAssignments.values()].flat();
    expect(assistants).toHaveLength(1);
    expect(principals.has(assistants[0].referee.id)).toBe(false);
    expect(res.roleShortages).toHaveLength(1);
    expect(res.roleShortages[0].role).toBe('A');
  });

  it('arbitres d’une rencontre gardée du tour (busyInRound) : jamais assistants', () => {
    const p1 = pool('p1', 1, ['A', 'B']);
    const refs = ['R1', 'R2'].map(id => referee(id, `Z${id}`));
    const res = autoAssignReferees(p1.matches, [p1], refs, {
      neutrality: NEUTRAL,
      roles: ASSISTANT_POOLS,
      busyInRound: new Set(['R2']),
    });
    expect(res.assignments.get(p1.matches[0].id)?.id).toBe('R1');
    expect(res.roleAssignments.size).toBe(0);
  });

  it('mêmes règles : neutralité, disponibilité, plafond maxMatchesPerDay', () => {
    const p1 = pool('p1', 1, ['A', 'B']);
    const refs = [
      referee('R1', 'Z'),
      referee('CLUB', 'A'),
      referee('ABSENT', 'Y', { status: 'unavailable' }),
      referee('PLEIN', 'X', { maxMatchesPerDay: 2, assignedMatches: 2 }),
      referee('AILLEURS', 'W'),
    ];
    const res = autoAssignReferees(p1.matches, [p1], refs, {
      neutrality: NEUTRAL,
      roles: ASSISTANT_POOLS,
      busyElsewhere: new Set(['AILLEURS']),
    });
    expect(res.assignments.get(p1.matches[0].id)?.id).toBe('R1');
    expect(res.roleAssignments.size).toBe(0);
    expect(res.roleShortages[0].conflicts.map(c => [c.referee.id, c.reasons])).toEqual([
      ['CLUB', ['club']],
    ]);
  });

  it('équilibrage : l’assistant est le moins chargé des arbitres restants', () => {
    const p1 = pool('p1', 1, ['A', 'B']);
    const refs = [referee('R1', 'Z'), referee('LOURD', 'Y'), referee('LEGER', 'X')];
    const res = autoAssignReferees(p1.matches, [p1], refs, {
      neutrality: NEUTRAL,
      roles: ASSISTANT_POOLS,
      matchesToday: new Map([
        ['R1', 0],
        ['LOURD', 5],
        ['LEGER', 1],
      ]),
    });
    expect(extraOf(res, p1.matches[0].id)).toEqual(['A:LEGER']);
  });

  it('poule dédoublée : un principal et au plus un assistant par piste, jamais de vidéo', () => {
    const split = pool('p1', 1, ['A', 'B'], [1, 2]);
    const refs = ['R1', 'R2', 'R3', 'R4', 'R5'].map(id => referee(id, `Z${id}`));
    const res = autoAssignReferees(split.matches, [split], refs, {
      neutrality: NEUTRAL,
      roles: roles({ assistant: { pools: true, fromRound: 64 }, video: { fromRound: 64 } }),
    });
    const principals = split.matches.map(m => res.assignments.get(m.id)!.id);
    const extras = split.matches.map(m => res.roleAssignments.get(m.id) ?? []);
    expect(extras.map(e => e.map(x => x.role))).toEqual([['A'], ['A']]);
    // Quatre arbitres distincts : deux pistes jouent en même temps
    expect(new Set([...principals, ...extras.flat().map(x => x.referee.id)]).size).toBe(4);
  });

  it('poule dédoublée sans réglage d’assistant : principaux seulement', () => {
    const split = pool('p1', 1, ['A', 'B'], [1, 2]);
    const refs = ['R1', 'R2', 'R3', 'R4'].map(id => referee(id, `Z${id}`));
    const res = autoAssignReferees(split.matches, [split], refs, {
      neutrality: NEUTRAL,
      roles: roles({ video: { fromRound: 64 } }),
    });
    expect(res.roleAssignments.size).toBe(0);
  });
});

describe('seconde passe : tableau, assistant puis vidéo selon le tour (ADR-0084 §3, §4)', () => {
  const FROM = roles({ assistant: { pools: false, fromRound: 8 }, video: { fromRound: 4 } });
  const refs = () => ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'].map(id => referee(id, `Z${id}`));

  it('tour de 16 : principal seul ; quarts : principal et assistant ; demies : P, A, V', () => {
    const t16 = tm('t16', 16, ['A', 'B']);
    const qf = tm('qf', 8, ['A', 'B']);
    const sf = tm('sf', 4, ['A', 'B']);
    const res = autoAssignReferees([t16, qf, sf], [], refs(), { neutrality: NEUTRAL, roles: FROM });
    expect(res.assignments.size).toBe(3);
    expect(extraOf(res, 't16')).toEqual([]);
    expect(extraOf(res, 'qf').map(e => e[0])).toEqual(['A']);
    expect(extraOf(res, 'sf').map(e => e[0])).toEqual(['A', 'V']);
  });

  it('un tour = un créneau : tous les arbitres du tour distincts, d’un tour à l’autre réutilisables', () => {
    const sf1 = tm('sf1', 4, ['A', 'B']);
    const sf2 = tm('sf2', 4, ['C', 'D']);
    const fin = tm('fin', 2, ['E', 'F']);
    const res = autoAssignReferees([sf1, sf2, fin], [], refs(), {
      neutrality: NEUTRAL,
      roles: FROM,
    });
    const ofRound = (ids: string[]) =>
      ids.flatMap(id => [
        res.assignments.get(id)!.id,
        ...(res.roleAssignments.get(id) ?? []).map(e => e.referee.id),
      ]);
    const semis = ofRound(['sf1', 'sf2']);
    expect(semis).toHaveLength(6);
    expect(new Set(semis).size).toBe(6);
    expect(new Set(ofRound(['fin'])).size).toBe(3);
  });

  it('vidéo après l’assistant, avec les arbitres restants ; sans principal, ni A ni V', () => {
    const sf = tm('sf', 4, ['A', 'B']);
    const two = [referee('R1', 'Z'), referee('R2', 'Y')];
    const res = autoAssignReferees([sf], [], two, { neutrality: NEUTRAL, roles: FROM });
    expect(extraOf(res, 'sf').map(e => e[0])).toEqual(['A']);
    expect(res.roleShortages.map(s => s.role)).toEqual(['V']);
    const none = autoAssignReferees([sf], [], [referee('CLUB', 'A')], {
      neutrality: NEUTRAL,
      roles: FROM,
    });
    expect(none.assignments.size).toBe(0);
    expect(none.roleAssignments.size).toBe(0);
  });
});
