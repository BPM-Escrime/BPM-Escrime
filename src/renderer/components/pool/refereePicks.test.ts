import { describe, it, expect } from 'vitest';
import type { Referee } from '../../../shared/types';
import { refereeErrorMessage } from './refereeErrors';
import { picksOfPool, principalsByStrip, resizePoolReferees, withPicks } from './refereePicks';

const ref = (id: string) => ({ id, firstName: 'F', lastName: id }) as unknown as Referee;
const entry = (id: string, role: 'P' | 'A', strip: number) => ({
  referee: { id, firstName: 'F', lastName: id },
  role,
  strip,
});

describe('refereePicks (docs/adr/0084)', () => {
  it('relit rôle et piste des refereeRoles du moteur', () => {
    const pool = {
      referees: [ref('a'), ref('c'), ref('b')],
      refereeRoles: [entry('a', 'P', 0), entry('c', 'P', 1), entry('b', 'A', 0)],
    };
    expect(picksOfPool(pool, 2).map(p => [p.referee.id, p.role, p.strip])).toEqual([
      ['a', 'P', 0],
      ['b', 'A', 0],
      ['c', 'P', 1],
    ]);
    expect(principalsByStrip(picksOfPool(pool, 2), 2).map(r => r?.id)).toEqual(['a', 'c']);
  });

  it('sans refereeRoles : aucun rôle déduit de la position, seul le principal connu est P', () => {
    // Le second (« b ») n'est pas A : sans refereeRoles son rôle est inconnu, il n'est pas posé
    expect(
      picksOfPool({ referees: [ref('a'), ref('b')] }, 1).map(p => [p.referee.id, p.role])
    ).toEqual([['a', 'P']]);
    // Poule dédoublée : « b » n'est pas P de la piste 1
    expect(picksOfPool({ referees: [ref('a'), ref('b')] }, 2).map(p => [p.role, p.strip])).toEqual([
      ['P', 0],
    ]);
    expect(picksOfPool({ referees: [] }, 1)).toEqual([]);
  });

  it('withPicks : principaux d’abord dans referees, rôles et pistes dans refereeRoles', () => {
    const picks = [
      { referee: ref('a'), role: 'P' as const, strip: 0 },
      { referee: ref('b'), role: 'A' as const, strip: 0 },
      { referee: ref('c'), role: 'P' as const, strip: 1 },
    ];
    const out = withPicks({ referees: [], refereeRoles: [] }, picks);
    expect(out.referees.map(r => r.id)).toEqual(['a', 'c', 'b']);
    expect(out.refereeRoles!.map(e => [e.referee.id, e.role, e.strip])).toEqual([
      ['a', 'P', 0],
      ['b', 'A', 0],
      ['c', 'P', 1],
    ]);
  });

  it('nombre de pistes changé : à une piste tous restent (P puis A), à plusieurs les pistes en trop partent', () => {
    const two = {
      referees: [ref('a'), ref('c'), ref('b')],
      refereeRoles: [entry('a', 'P', 0), entry('c', 'P', 1), entry('b', 'A', 0)],
    };
    const one = resizePoolReferees(two, 2, 1);
    expect(one.refereeRoles!.map(e => [e.referee.id, e.role, e.strip])).toEqual([
      ['a', 'P', 0],
      ['b', 'A', 0],
      ['c', 'A', 0],
    ]);
    expect(resizePoolReferees(one, 1, 2).refereeRoles!.every(e => e.strip === 0)).toBe(true);
  });
});

describe('refereeErrorMessage', () => {
  const t = (key: string) => `traduit:${key}`;
  it('referee_already_assigned traduit, autre refus : message du moteur', () => {
    expect(refereeErrorMessage({ code: 'referee_already_assigned', message: 'brut' }, t)).toBe(
      'traduit:apiError.referee_already_assigned'
    );
    expect(refereeErrorMessage(Object.assign(new Error('brut'), { code: 'x' }), t)).toBe('brut');
  });
});
