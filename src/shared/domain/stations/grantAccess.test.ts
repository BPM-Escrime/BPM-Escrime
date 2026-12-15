/**
 * Décision par permissions et portées (ADR-0054 § 2, § 3, § 5) : groupes OU, permissions
 * effectives dérivées du rôle système.
 */
import { describe, expect, it } from 'vitest';
import type { PermissionRequirement } from './permissions';
import {
  decideGrantAccess,
  effectiveAccount,
  type EffectiveAccount,
  type StationAccount,
} from './roles';

const COMP = { competitionId: 'c1' };
const OTHER = { competitionId: 'c2' };
const base = { stationId: 'poste', lease: null };

const account = (grants: EffectiveAccount['grants']): EffectiveAccount => ({
  id: 'a',
  grants,
  withdrawals: [],
  managesLeases: false,
});

describe('groupe OU (ADR-0054 § 5, amendé le 2026-12-14)', () => {
  const pool = ['score:write_pool', 'score:write_tableau'] as const;
  const requirements: PermissionRequirement[] = [[...pool]];

  it('suffit de détenir une seule permission du groupe', () => {
    const acc = account([{ permission: 'score:write_tableau', scope: { type: 'station' } }]);
    expect(decideGrantAccess(acc, { ...base, permissions: requirements, target: COMP })).toEqual({
      ok: true,
    });
  });

  it('refuse si aucune permission du groupe n’est accordée', () => {
    const acc = account([{ permission: 'checkin:write', scope: { type: 'station' } }]);
    expect(decideGrantAccess(acc, { ...base, permissions: requirements, target: COMP })).toEqual({
      ok: false,
      code: 'permission_denied',
    });
  });

  it('scope_denied quand le droit du groupe existe seulement sur une autre épreuve', () => {
    const acc = account([
      { permission: 'score:write_pool', scope: { type: 'competition', id: 'c1' } },
    ]);
    expect(decideGrantAccess(acc, { ...base, permissions: requirements, target: OTHER })).toEqual({
      ok: false,
      code: 'scope_denied',
    });
  });

  it('une liste reste combinée par ET : chaque exigence doit être satisfaite', () => {
    const acc = account([{ permission: 'score:write_pool', scope: { type: 'station' } }]);
    const both: PermissionRequirement[] = [[...pool], 'referees:assign'];
    expect(decideGrantAccess(acc, { ...base, permissions: both, target: COMP }).ok).toBe(false);
  });
});

describe('opération de la journée (ADR-0029)', () => {
  const day = [['competition:create']] as const;
  it('réservée au DT général ou à l’admin', () => {
    const sans = account([{ permission: 'competition:create', scope: { type: 'station' } }]);
    expect(
      decideGrantAccess(sans, { ...base, permissions: [...day] as never, leased: true })
    ).toEqual({ ok: false, code: 'permission_denied' });
    const dt = { ...sans, managesLeases: true };
    expect(
      decideGrantAccess(dt, { ...base, permissions: [...day] as never, leased: true })
    ).toEqual({ ok: true });
  });
});

describe('permissions effectives d’un compte (ADR-0054 § 2 et § 3)', () => {
  const acc = (over: Partial<StationAccount>): StationAccount => ({
    id: 'x',
    role: 'assistant',
    competitionIds: [],
    ...over,
  });

  it('lecture accordée sur tout le poste, même si le compte est limité à une épreuve', () => {
    const eff = effectiveAccount(acc({ competitionIds: ['c1'] }));
    expect(
      decideGrantAccess(eff, { ...base, permissions: ['competition:read'], target: OTHER })
    ).toEqual({ ok: true });
  });

  it('écriture limitée aux épreuves désignées', () => {
    const eff = effectiveAccount(acc({ competitionIds: ['c1'] }));
    expect(
      decideGrantAccess(eff, { ...base, permissions: ['checkin:write'], target: OTHER })
    ).toEqual({ ok: false, code: 'scope_denied' });
    expect(
      decideGrantAccess(eff, { ...base, permissions: ['checkin:write'], target: COMP })
    ).toEqual({ ok: true });
  });

  it('arbitre : saisie sur sa seule arène', () => {
    const eff = effectiveAccount(acc({ role: 'referee', arena: 2 }));
    const arena2 = { competitionId: 'c1', arenaId: '2' };
    const arena3 = { competitionId: 'c1', arenaId: '3' };
    const req = { ...base, permissions: [['score:write_pool', 'score:write_tableau'] as const] };
    expect(
      decideGrantAccess(eff, { ...req, permissions: [...req.permissions] as never, target: arena2 })
        .ok
    ).toBe(true);
    expect(
      decideGrantAccess(eff, { ...req, permissions: [...req.permissions] as never, target: arena3 })
        .ok
    ).toBe(false);
  });

  it('un rôle sans la permission n’en reçoit aucune', () => {
    const eff = effectiveAccount(acc({ role: 'checkIn' }));
    expect(
      decideGrantAccess(eff, { ...base, permissions: ['referees:assign'], target: COMP })
    ).toEqual({ ok: false, code: 'permission_denied' });
  });
});

describe('retrait explicite et groupe OU (ADR-0054 § 4 et § 5)', () => {
  it('un retrait porte sur une permission : une autre permission du groupe reste accordée (ADR-0054 § 4)', () => {
    const acc: EffectiveAccount = {
      id: 'a',
      grants: [
        { permission: 'score:write_pool', scope: { type: 'station' } },
        { permission: 'score:write_tableau', scope: { type: 'station' } },
      ],
      withdrawals: [{ permission: 'score:write_pool', scope: { type: 'station' } }],
      managesLeases: false,
    };
    const req = {
      ...base,
      permissions: [['score:write_pool', 'score:write_tableau']] as PermissionRequirement[],
    };
    expect(decideGrantAccess(acc, { ...req, target: COMP }).ok).toBe(true);
  });

  it('un retrait sur le seul droit du groupe refuse l’accès', () => {
    const acc: EffectiveAccount = {
      id: 'a',
      grants: [{ permission: 'score:write_pool', scope: { type: 'station' } }],
      withdrawals: [{ permission: 'score:write_pool', scope: { type: 'station' } }],
      managesLeases: false,
    };
    expect(
      decideGrantAccess(acc, { ...base, permissions: [['score:write_pool']], target: COMP })
    ).toEqual({ ok: false, code: 'permission_denied' });
  });
});

describe('portées acceptées par le catalogue (ADR-0054 § 3)', () => {
  it('competition:create n’est jamais accordée sur une portée d’épreuve', () => {
    const eff = effectiveAccount({
      id: 'x',
      role: 'competitionDirector',
      competitionIds: ['c1'],
    });
    expect(
      eff.grants.some(g => g.permission === 'competition:create' && g.scope.type === 'competition')
    ).toBe(false);
  });
});
