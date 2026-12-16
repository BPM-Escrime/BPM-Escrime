/**
 * Rôles des arbitres d'une rencontre (docs/adr/0084 §1, §3, §6) : contrôle, compatibilité
 * d'entrée, héritage d'un match de poule, ajout et déplacement d'un rôle.
 */
import { describe, it, expect } from 'vitest';
import type { RefereeAssignment } from '../../types';
import {
  allowedRoles,
  checkRefereeRoles,
  orderByRole,
  principalEntry,
  effectiveMatchRoles,
  inheritedMatchRoles,
  isRoleViolation,
  principalIds,
  principalOf,
  rolesFromRefereeIds,
  sameRefereeRoles,
  sortRefereeRoles,
  withRefereeRole,
} from './refereeRoles';

const P = (refereeId: string, strip = 0): RefereeAssignment => ({
  refereeId,
  role: 'P',
  strip,
  position: 0,
});
const A = (refereeId: string, position = 0, strip = 0): RefereeAssignment => ({
  refereeId,
  role: 'A',
  strip,
  position,
});
const V = (refereeId: string): RefereeAssignment => ({
  refereeId,
  role: 'V',
  strip: 0,
  position: 0,
});

describe('checkRefereeRoles', () => {
  it('match de tableau : P, A et V admis', () => {
    expect(checkRefereeRoles([P('a'), A('b'), V('c')], { kind: 'tableauMatch' })).toBeNull();
  });

  it('un arbitre, un seul rôle ; deux P ou deux V : referee_already_assigned', () => {
    const t = { kind: 'tableauMatch' } as const;
    expect(checkRefereeRoles([P('a'), A('a')], t)?.code).toBe('referee_already_assigned');
    expect(checkRefereeRoles([P('a'), P('b')], t)?.code).toBe('referee_already_assigned');
    expect(checkRefereeRoles([V('a'), V('b')], t)?.code).toBe('referee_already_assigned');
  });

  it('poule : jamais V ; poule dédoublée : sur chaque piste un P et des A, un arbitre sur une seule piste', () => {
    expect(checkRefereeRoles([P('a'), A('b')], { kind: 'pool', strips: 1 })).toBeNull();
    expect(checkRefereeRoles([P('a'), V('b')], { kind: 'pool', strips: 1 })?.code).toBe(
      'invalid_input'
    );
    const split = { kind: 'pool', strips: 2 } as const;
    expect(checkRefereeRoles([P('a', 0), P('b', 1)], split)).toBeNull();
    expect(checkRefereeRoles([P('a', 0), A('b', 0, 0), P('c', 1), A('d', 0, 1)], split)).toBeNull();
    expect(checkRefereeRoles([P('a', 0), P('b', 0)], split)?.code).toBe('referee_already_assigned');
    expect(checkRefereeRoles([P('a', 0), A('a', 0, 1)], split)?.code).toBe(
      'referee_already_assigned'
    );
    expect(checkRefereeRoles([P('a', 0), A('b', 0, 2)], split)?.code).toBe('invalid_input');
    expect(checkRefereeRoles([P('a', 0), V('b')], split)?.code).toBe('invalid_input');
    expect(checkRefereeRoles([P('a', 0), P('b', 2)], split)?.code).toBe('invalid_input');
    expect(checkRefereeRoles([P('a', 0), P('a', 1)], split)?.code).toBe('referee_already_assigned');
    expect(checkRefereeRoles([V('a')], { kind: 'poolMatch', split: false })?.code).toBe(
      'invalid_input'
    );
  });
});

describe('compatibilité et lecture', () => {
  it('refereeIds : premier P, suivants A ; poule dédoublée : un P par piste', () => {
    expect(rolesFromRefereeIds(['a', 'b', 'c'], false)).toEqual([P('a'), A('b', 0), A('c', 1)]);
    expect(rolesFromRefereeIds(['a', 'b'], true)).toEqual([P('a', 0), P('b', 1)]);
  });

  it('ordre P (par piste), A, V ; principaux et principal d’une piste', () => {
    const list = [V('v'), A('a2', 1), P('p1', 1), A('a1', 0), P('p0', 0)];
    expect(sortRefereeRoles(list).map(a => a.refereeId)).toEqual(['p0', 'p1', 'a1', 'a2', 'v']);
    expect(principalIds(list)).toEqual(['p0', 'p1']);
    expect(principalOf(list, 1)).toBe('p1');
    expect(principalOf([], 0)).toBeNull();
  });

  it('match de poule : hérite de sa poule (poule dédoublée : le P de sa piste) sauf affectation propre', () => {
    expect(inheritedMatchRoles([P('a'), A('b')], null)).toEqual([P('a'), A('b')]);
    expect(inheritedMatchRoles([P('a', 0), P('b', 1)], 1)).toEqual([P('b')]);
    // Poule dédoublée : le P et les A de sa piste, dans l'ordre
    const split = [P('a', 0), P('b', 1), A('c', 0, 0), A('d', 0, 1), A('e', 1, 1)];
    expect(inheritedMatchRoles(split, 1)).toEqual([P('b'), A('d', 0), A('e', 1)]);
    expect(inheritedMatchRoles(split, 0)).toEqual([P('a'), A('c', 0)]);
    expect(effectiveMatchRoles([P('x')], [P('a'), A('b')], null)).toEqual([P('x')]);
    expect(effectiveMatchRoles([], [P('a'), A('b')], null)).toEqual([P('a'), A('b')]);
    expect(sameRefereeRoles([A('b'), P('a')], [P('a'), A('b')])).toBe(true);
    expect(sameRefereeRoles([P('a')], [P('a'), A('b')])).toBe(false);
  });
});

describe('withRefereeRole', () => {
  it('P remplace, A s’ajoute, V unique ; déplacement d’un arbitre entre rôles', () => {
    let list = withRefereeRole([], 'a', 'P');
    expect(list).toEqual([P('a')]);
    list = withRefereeRole(list as RefereeAssignment[], 'b', 'A');
    list = withRefereeRole(list as RefereeAssignment[], 'c', 'V');
    expect(list).toEqual([P('a'), A('b'), V('c')]);
    // b passe vidéo : refus, c l'est déjà
    expect(isRoleViolation(withRefereeRole(list as RefereeAssignment[], 'b', 'V'))).toBe(true);
    // c passe assistant : vidéo libérée
    list = withRefereeRole(list as RefereeAssignment[], 'c', 'A');
    expect(list).toEqual([P('a'), A('b', 0), A('c', 1)]);
    // b devient principal : a quitte la rencontre
    list = withRefereeRole(list as RefereeAssignment[], 'b', 'P');
    expect(list).toEqual([P('b'), A('c', 0)]);
  });

  it('poule dédoublée : A posé sur sa piste, après les A de cette piste ; retrait par piste', () => {
    let list = withRefereeRole([P('a', 0), P('b', 1)], 'c', 'A', 1) as RefereeAssignment[];
    list = withRefereeRole(list, 'd', 'A', 0) as RefereeAssignment[];
    list = withRefereeRole(list, 'e', 'A', 1) as RefereeAssignment[];
    expect(list).toEqual([P('a', 0), P('b', 1), A('d', 0, 0), A('c', 0, 1), A('e', 1, 1)]);
    // Un arbitre d'une piste ne passe pas sur l'autre
    const moved = withRefereeRole(list, 'c', 'A', 0);
    expect(isRoleViolation(moved) && moved.code).toBe('referee_already_assigned');
    expect(withRefereeRole(list, null, 'A', 1)).toEqual([P('a', 0), P('b', 1), A('d', 0, 0)]);
  });

  it('null retire le P de la piste, les A ou le V ; P d’une autre piste refusé', () => {
    const list = [P('a', 0), P('b', 1)];
    expect(withRefereeRole(list, null, 'P', 1)).toEqual([P('a', 0)]);
    expect(withRefereeRole([P('a'), A('b'), A('c', 1)], null, 'A')).toEqual([P('a')]);
    expect(withRefereeRole([P('a'), V('v')], null, 'V')).toEqual([P('a')]);
    const v = withRefereeRole(list, 'a', 'P', 1);
    expect(isRoleViolation(v) && v.code).toBe('referee_already_assigned');
  });
});

describe('aides de l’écran (docs/adr/0084 §9)', () => {
  it('rôles admis : P et A en poule et en match de poule, P, A et V au tableau', () => {
    expect(allowedRoles({ kind: 'pool', strips: 1 })).toEqual(['P', 'A']);
    expect(allowedRoles({ kind: 'poolMatch', split: false })).toEqual(['P', 'A']);
    expect(allowedRoles({ kind: 'tableauMatch' })).toEqual(['P', 'A', 'V']);
  });

  it('rangement P, A…, V en gardant l’ordre de saisie dans un même rôle', () => {
    const list = [
      { id: 'v', role: 'V' as const },
      { id: 'a2', role: 'A' as const },
      { id: 'p', role: 'P' as const },
      { id: 'a1', role: 'A' as const },
    ];
    expect(orderByRole(list).map(e => e.id)).toEqual(['p', 'a2', 'a1', 'v']);
    expect(list.map(e => e.id)).toEqual(['v', 'a2', 'p', 'a1']);
  });

  it('principal d’une liste, par piste', () => {
    const list = [
      { id: 'a', role: 'A' as const, strip: 1 },
      { id: 'p1', role: 'P' as const, strip: 1 },
      { id: 'p0', role: 'P' as const, strip: 0 },
    ];
    expect(principalEntry(list)?.id).toBe('p1');
    expect(principalEntry(list, 0)?.id).toBe('p0');
    expect(principalEntry(list, 2)).toBeUndefined();
  });
});

describe('poule dédoublée : principaux sans trou (docs/adr/0074 §5)', () => {
  const a = (refereeId: string, role: 'P' | 'A', strip: number): RefereeAssignment => ({
    refereeId,
    role,
    strip,
    position: 0,
  });
  const split = { kind: 'pool' as const, strips: 3 };

  it('un principal par piste à partir de la piste 0 : conforme', () => {
    expect(checkRefereeRoles([a('x', 'P', 0), a('y', 'P', 1)], split)).toBeNull();
    expect(checkRefereeRoles([a('x', 'P', 0), a('z', 'A', 0)], split)).toBeNull();
  });

  it('pas de principal sur la piste 0, ou un trou entre deux pistes : refusé', () => {
    expect(checkRefereeRoles([a('y', 'P', 1)], split)?.code).toBe('invalid_input');
    expect(checkRefereeRoles([a('x', 'P', 0), a('z', 'P', 2)], split)?.code).toBe('invalid_input');
  });

  it('un assistant sur une piste sans principal : refusé', () => {
    expect(checkRefereeRoles([a('x', 'P', 0), a('y', 'A', 1)], split)?.code).toBe('invalid_input');
  });

  it('poule ordinaire : un assistant sans principal reste admis (pas de piste)', () => {
    expect(checkRefereeRoles([a('x', 'A', 0)], { kind: 'pool', strips: 1 })).toBeNull();
  });
});
