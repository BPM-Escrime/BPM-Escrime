/**
 * Catalogue des permissions, rôles système et décision à portées (#2526, docs/adr/0054, lot 2)
 */
import { describe, expect, it } from 'vitest';
import { holdsLease, type CompetitionLease } from './lease';
import {
  acceptsScope,
  PERMISSION_IDS,
  PERMISSIONS,
  PERMISSION_RISKS,
  permissionRisk,
  scopeCovers,
  scopeWithin,
  type PermissionId,
  type ScopeTarget,
} from './permissions';
import {
  canGrant,
  decideGrantAccess,
  type EffectiveAccount,
  grantIsValid,
  LEGACY_RIGHT_PERMISSIONS,
  ROLE_RIGHTS,
  SYSTEM_ROLE_PERMISSIONS,
  type StationRole,
} from './roles';

const TARGET: ScopeTarget = {
  competitionId: 'm15',
  phaseId: 'poules-1',
  poolId: 'poule-a',
  pisteId: 'piste-3',
  matchId: 'match-7',
};

const LEASE_A: CompetitionLease = {
  competitionId: 'm15',
  holder: { stationId: 'poste-a', accountId: 'dt' },
  acquiredAt: 0,
  lastBeatAt: 0,
};

function account(
  grants: EffectiveAccount['grants'],
  withdrawals: EffectiveAccount['withdrawals'] = []
): EffectiveAccount {
  return { id: 'compte', grants, withdrawals, managesLeases: false };
}

describe('catalogue', () => {
  it('chaque permission a un identifiant domaine:action, un risque et des portées', () => {
    for (const id of PERMISSION_IDS) {
      expect(id).toMatch(/^[a-z_]+:[a-z_]+$/);
      expect(PERMISSION_RISKS).toContain(permissionRisk(id));
      expect(PERMISSIONS[id].scopes.length).toBeGreaterThan(0);
    }
  });

  it('correction d’un match terminé : destructive, jamais sur un appareil ou une piste seule', () => {
    expect(permissionRisk('score:correct_finished')).toBe('destructive');
    expect(acceptsScope('score:correct_finished', 'piste')).toBe(false);
    expect(acceptsScope('score:correct_finished', 'match')).toBe(true);
  });

  it('chaque droit historique renvoie à des permissions du catalogue', () => {
    for (const perms of Object.values(LEGACY_RIGHT_PERMISSIONS)) {
      for (const p of perms) expect(PERMISSION_IDS).toContain(p);
    }
  });
});

describe('rôles système', () => {
  const roles = Object.keys(SYSTEM_ROLE_PERMISSIONS) as StationRole[];

  it('score:correct_finished : seulement admin et DT général', () => {
    const holders = roles.filter(r => SYSTEM_ROLE_PERMISSIONS[r].has('score:correct_finished'));
    expect(holders.sort()).toEqual(['admin', 'dayDirector']);
  });

  it('station:manage_accounts : seulement admin', () => {
    const holders = roles.filter(r => SYSTEM_ROLE_PERMISSIONS[r].has('station:manage_accounts'));
    expect(holders).toEqual(['admin']);
  });

  it('le DT d’épreuve a tout le DT général sauf la correction', () => {
    const dt = SYSTEM_ROLE_PERMISSIONS.dayDirector;
    const cd = SYSTEM_ROLE_PERMISSIONS.competitionDirector;
    // Le DT d'épreuve n'a pas non plus le Mode Club (ADR-0029, table des rôles)
    expect([...dt].filter(p => !cd.has(p)).sort()).toEqual([
      'club:read',
      'club:write',
      'score:correct_finished',
    ]);
  });

  it('matrice historique dérivée : le pointage ne saisit pas, l’arbitre ne pointe pas', () => {
    expect(ROLE_RIGHTS.checkIn.has('score:write')).toBe(false);
    expect(ROLE_RIGHTS.referee.has('checkin:write')).toBe(false);
  });
});

describe('portées', () => {
  it('station couvre tout ; sans cible, seule la station couvre', () => {
    expect(scopeCovers({ type: 'station' }, TARGET)).toBe(true);
    expect(scopeCovers({ type: 'station' }, undefined)).toBe(true);
    expect(scopeCovers({ type: 'competition', id: 'm15' }, undefined)).toBe(false);
  });

  it('épreuve, phase, poule : couvrent les éléments qu’elles contiennent', () => {
    expect(scopeCovers({ type: 'competition', id: 'm15' }, TARGET)).toBe(true);
    expect(scopeCovers({ type: 'competition', id: 'm17' }, TARGET)).toBe(false);
    expect(scopeCovers({ type: 'phase', id: 'poules-1' }, TARGET)).toBe(true);
    expect(scopeCovers({ type: 'pool', id: 'poule-b' }, TARGET)).toBe(false);
  });

  it('piste et match ne sont couverts que par eux-mêmes', () => {
    expect(scopeCovers({ type: 'piste', id: 'piste-3' }, TARGET)).toBe(true);
    expect(scopeCovers({ type: 'piste', id: 'piste-4' }, TARGET)).toBe(false);
    expect(scopeCovers({ type: 'match', id: 'match-7' }, TARGET)).toBe(true);
  });

  it('inclusion : conservatrice (égalité ou station seulement)', () => {
    expect(scopeWithin({ type: 'pool', id: 'a' }, { type: 'station' })).toBe(true);
    expect(
      scopeWithin({ type: 'competition', id: 'm15' }, { type: 'competition', id: 'm15' })
    ).toBe(true);
    expect(scopeWithin({ type: 'pool', id: 'a' }, { type: 'competition', id: 'm15' })).toBe(false);
    expect(scopeWithin({ type: 'station' }, { type: 'competition', id: 'm15' })).toBe(false);
  });
});

describe('décision à portées', () => {
  const saisieM15 = account([
    { permission: 'score:write_pool', scope: { type: 'competition', id: 'm15' } },
  ]);

  it('accordée sur la portée qui couvre la cible', () => {
    expect(
      decideGrantAccess(saisieM15, {
        permissions: ['score:write_pool'],
        target: TARGET,
        stationId: 'pc',
      })
    ).toEqual({ ok: true });
  });

  it('droit présent mais sur une autre épreuve : scope_denied', () => {
    const autre = { ...TARGET, competitionId: 'm17' };
    expect(
      decideGrantAccess(saisieM15, {
        permissions: ['score:write_pool'],
        target: autre,
        stationId: 'pc',
      })
    ).toEqual({ ok: false, code: 'scope_denied' });
  });

  it('droit absent : permission_denied', () => {
    expect(
      decideGrantAccess(saisieM15, { permissions: ['pools:draw'], target: TARGET, stationId: 'pc' })
    ).toEqual({ ok: false, code: 'permission_denied' });
  });

  it('plusieurs permissions : combinées par ET', () => {
    const req = {
      permissions: ['score:write_pool', 'checkin:write'] as PermissionId[],
      target: TARGET,
      stationId: 'pc',
    };
    expect(decideGrantAccess(saisieM15, req).ok).toBe(false);
  });

  it('retrait explicite : l’emporte sur une attribution couvrante', () => {
    const retire = account(
      [{ permission: 'score:write_pool', scope: { type: 'station' } }],
      [{ permission: 'score:write_pool', scope: { type: 'piste', id: 'piste-3' } }]
    );
    expect(
      decideGrantAccess(retire, {
        permissions: ['score:write_pool'],
        target: TARGET,
        stationId: 'pc',
      })
    ).toEqual({ ok: false, code: 'permission_denied' });
    const autrePiste = { ...TARGET, pisteId: 'piste-1' };
    expect(
      decideGrantAccess(retire, {
        permissions: ['score:write_pool'],
        target: autrePiste,
        stationId: 'pc',
      })
    ).toEqual({ ok: true });
  });

  it('orchestration : bail exigé en plus de la portée', () => {
    const dt = account([{ permission: 'pools:draw', scope: { type: 'competition', id: 'm15' } }]);
    const base = {
      permissions: ['pools:draw'] as PermissionId[],
      target: TARGET,
      leased: true,
      stationId: 'poste-a',
    };
    expect(decideGrantAccess(dt, { ...base, lease: null })).toEqual({
      ok: false,
      code: 'lease_required',
    });
    expect(decideGrantAccess(dt, { ...base, lease: LEASE_A })).toEqual({ ok: true });
    expect(holdsLease(LEASE_A, 'poste-a')).toBe(true);
  });
});

describe('attribution', () => {
  const dt = account([
    { permission: 'score:write_pool', scope: { type: 'competition', id: 'm15' } },
    { permission: 'pools:draw', scope: { type: 'competition', id: 'm15' } },
  ]);

  it('valide si la permission accepte le type de portée', () => {
    expect(
      grantIsValid({ permission: 'score:correct_finished', scope: { type: 'piste', id: 'p' } })
    ).toBe(false);
    expect(
      grantIsValid({ permission: 'score:write_pool', scope: { type: 'piste', id: 'p' } })
    ).toBe(true);
  });

  it('anti-escalade : ne donne que ce qu’il détient, sur une portée incluse', () => {
    expect(
      canGrant(dt, { permission: 'score:write_pool', scope: { type: 'competition', id: 'm15' } })
    ).toBe(true);
    expect(
      canGrant(dt, { permission: 'score:write_pool', scope: { type: 'pool', id: 'poule-a' } })
    ).toBe(false);
    expect(
      canGrant(dt, { permission: 'score:write_tableau', scope: { type: 'competition', id: 'm15' } })
    ).toBe(false);
    expect(canGrant(dt, { permission: 'score:write_pool', scope: { type: 'station' } })).toBe(
      false
    );
  });
});

describe('permissions par rôle : vérification des rôles', () => {
  it('chaque rôle système ne contient que des permissions du catalogue', () => {
    for (const set of Object.values(SYSTEM_ROLE_PERMISSIONS)) {
      for (const p of set) expect(PERMISSION_IDS as PermissionId[]).toContain(p);
    }
  });
});
