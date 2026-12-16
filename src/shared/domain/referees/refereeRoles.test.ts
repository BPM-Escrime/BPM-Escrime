/**
 * Rôles des arbitres d'une rencontre (docs/adr/0084 §1, §3, §6) : contrôle, compatibilité
 * d'entrée, héritage d'un match de poule, ajout et déplacement d'un rôle.
 */
import { describe, it, expect } from 'vitest';
import type { RefereeAssignment } from '../../types';
import {
  checkRefereeRoles,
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
const A = (refereeId: string, position = 0): RefereeAssignment => ({
  refereeId,
  role: 'A',
  strip: 0,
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

  it('poule : jamais V ; poule dédoublée : un P par piste, ni A ni V', () => {
    expect(checkRefereeRoles([P('a'), A('b')], { kind: 'pool', strips: 1 })).toBeNull();
    expect(checkRefereeRoles([P('a'), V('b')], { kind: 'pool', strips: 1 })?.code).toBe(
      'invalid_input'
    );
    const split = { kind: 'pool', strips: 2 } as const;
    expect(checkRefereeRoles([P('a', 0), P('b', 1)], split)).toBeNull();
    expect(checkRefereeRoles([P('a', 0), A('b')], split)?.code).toBe('invalid_input');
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

  it('null retire le P de la piste, les A ou le V ; P d’une autre piste refusé', () => {
    const list = [P('a', 0), P('b', 1)];
    expect(withRefereeRole(list, null, 'P', 1)).toEqual([P('a', 0)]);
    expect(withRefereeRole([P('a'), A('b'), A('c', 1)], null, 'A')).toEqual([P('a')]);
    expect(withRefereeRole([P('a'), V('v')], null, 'V')).toEqual([P('a')]);
    const v = withRefereeRole(list, 'a', 'P', 1);
    expect(isRoleViolation(v) && v.code).toBe('referee_already_assigned');
  });
});
