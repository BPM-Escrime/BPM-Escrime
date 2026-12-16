import { describe, expect, it } from 'vitest';
import {
  canAssign,
  canSeeCompetition,
  visibleCompetitions,
  visibleClubWeapons,
  canSeeClubWeapon,
  canSeeClubMember,
  canDefineRole,
  canGrantStrict,
  canManageAccount,
  cleanPermissions,
  effectiveAccountV2,
  isGrantablePermission,
  isValidRoleName,
  legacyFields,
  legacyScopes,
  primaryRole,
  rolePermissions,
  type CustomRole,
  type DirectGrant,
  type StationAccountV2,
} from './accountsV2';
import { effectiveAccount, SYSTEM_ROLE_PERMISSIONS, type StationRole } from './roles';
import type { Scope } from './permissions';

const ROLES = Object.keys(SYSTEM_ROLE_PERMISSIONS) as StationRole[];

const key = (g: { permission: string; scope: Scope }) =>
  `${g.permission}@${g.scope.type}:${g.scope.type === 'station' ? '' : g.scope.id}`;
const sorted = (grants: readonly { permission: string; scope: Scope }[]) => grants.map(key).sort();

const account = (over: Partial<StationAccountV2> = {}): StationAccountV2 => ({
  id: 'a1',
  role: 'assistant',
  competitionIds: [],
  ...over,
});

describe('parité avec les comptes de la version 1 (ADR-0054 § 6 : aucun droit gagné ni perdu)', () => {
  const shapes: Array<[string, Partial<StationAccountV2>]> = [
    ['tout le poste', { competitionIds: [] }],
    ['deux épreuves', { competitionIds: ['c1', 'c2'] }],
    ['arène 3', { arena: 3 }],
    ['sans arène', {}],
  ];
  for (const role of ROLES) {
    for (const [label, over] of shapes) {
      it(`${role}, ${label}`, () => {
        const v1 = account({ role, ...over });
        const a = effectiveAccount(v1);
        const b = effectiveAccountV2(v1);
        expect(sorted(b.grants)).toEqual(sorted(a.grants));
        expect(b.withdrawals).toEqual(a.withdrawals);
        expect(b.managesLeases).toBe(a.managesLeases);
      });
    }
  }

  it('un compte converti (rôles et portées explicites) donne les mêmes droits', () => {
    for (const role of ROLES) {
      const v1 = account({ role, competitionIds: role === 'referee' ? [] : ['c1'], arena: 2 });
      const converted = account({
        role,
        competitionIds: v1.competitionIds,
        arena: 2,
        roleIds: [role],
        scopes: legacyScopes(v1),
      });
      expect(sorted(effectiveAccountV2(converted).grants)).toEqual(
        sorted(effectiveAccount(v1).grants)
      );
    }
  });
});

describe('liste de rôles et portées', () => {
  it('l’union des rôles : un assistant et un pointage ont les droits des deux', () => {
    const e = effectiveAccountV2(account({ role: 'assistant', roleIds: ['assistant', 'checkIn'] }));
    const permissions = new Set(e.grants.map(g => g.permission));
    for (const p of SYSTEM_ROLE_PERMISSIONS.assistant) expect(permissions.has(p)).toBe(true);
    for (const p of SYSTEM_ROLE_PERMISSIONS.checkIn) expect(permissions.has(p)).toBe(true);
  });

  it('le rôle arbitre ne vaut que sur une arène, même avec une portée d’épreuve', () => {
    const e = effectiveAccountV2(
      account({
        role: 'referee',
        roleIds: ['referee'],
        scopes: [
          { type: 'arena', id: '1' },
          { type: 'competition', id: 'c1' },
        ],
      })
    );
    const writes = e.grants.filter(g => g.permission === 'score:write_pool');
    expect(writes.map(g => g.scope)).toEqual([{ type: 'arena', id: '1' }]);
  });

  it('une portée vide vaut tout le poste, sauf pour l’arbitre', () => {
    const wide = effectiveAccountV2(account({ roleIds: ['assistant'], scopes: [] }));
    expect(
      wide.grants.some(g => g.permission === 'checkin:write' && g.scope.type === 'station')
    ).toBe(true);
    const ref = effectiveAccountV2(account({ role: 'referee', roleIds: ['referee'], scopes: [] }));
    expect(ref.grants.some(g => g.permission === 'score:write_pool')).toBe(false);
  });

  it('une permission n’est accordée que sur les portées que le catalogue accepte', () => {
    // competition:create n'accepte que le poste
    const e = effectiveAccountV2(
      account({
        roleIds: ['dayDirector'],
        scopes: [{ type: 'competition', id: 'c1' }],
      })
    );
    expect(e.grants.some(g => g.permission === 'competition:create')).toBe(false);
    expect(
      e.grants.some(g => g.permission === 'pools:draw' && g.scope.type === 'competition')
    ).toBe(true);
  });

  it('un rôle supprimé (identifiant inconnu) n’accorde rien', () => {
    const e = effectiveAccountV2(account({ roleIds: ['inconnu'], scopes: [] }));
    expect(e.grants).toEqual([]);
  });

  it('les permissions des rôles personnalisés s’ajoutent sur les portées du compte', () => {
    const e = effectiveAccountV2(
      account({
        roleIds: ['public'],
        customPermissions: ['checkin:write'],
        scopes: [{ type: 'competition', id: 'c7' }],
      })
    );
    expect(e.grants).toContainEqual({
      permission: 'checkin:write',
      scope: { type: 'competition', id: 'c7' },
    });
  });

  it('DT général et admin gèrent les baux', () => {
    expect(effectiveAccountV2(account({ roleIds: ['dayDirector'] })).managesLeases).toBe(true);
    expect(effectiveAccountV2(account({ roleIds: ['admin'] })).managesLeases).toBe(true);
    expect(effectiveAccountV2(account({ roleIds: ['competitionDirector'] })).managesLeases).toBe(
      false
    );
  });
});

describe('attributions directes (ADR-0054 § 4)', () => {
  const grant = (over: Partial<DirectGrant>): DirectGrant => ({
    id: 'g1',
    kind: 'grant',
    permission: 'score:correct_finished',
    scope: { type: 'competition', id: 'c1' },
    at: '2026-12-15T10:00:00.000Z',
    by: 'a0',
    ...over,
  });

  it('une permission en plus s’ajoute sur sa portée', () => {
    const e = effectiveAccountV2(account({ roleIds: ['assistant'], directGrants: [grant({})] }));
    expect(e.grants).toContainEqual({
      permission: 'score:correct_finished',
      scope: { type: 'competition', id: 'c1' },
    });
  });

  it('une permission sur une portée refusée par le catalogue est ignorée', () => {
    const e = effectiveAccountV2(
      account({
        roleIds: ['assistant'],
        directGrants: [
          grant({ permission: 'competition:create', scope: { type: 'competition', id: 'c1' } }),
        ],
      })
    );
    expect(e.grants.some(g => g.permission === 'competition:create')).toBe(false);
  });

  it('un retrait explicite est rendu comme retrait', () => {
    const e = effectiveAccountV2(
      account({
        roleIds: ['assistant'],
        directGrants: [
          grant({ kind: 'revoke', permission: 'checkin:write', scope: { type: 'station' } }),
        ],
      })
    );
    expect(e.withdrawals).toEqual([{ permission: 'checkin:write', scope: { type: 'station' } }]);
  });
});

describe('anti-escalade (ADR-0054 § 2)', () => {
  const dt = effectiveAccountV2(account({ roleIds: ['dayDirector'], scopes: [] }));
  const compDt = effectiveAccountV2(
    account({ roleIds: ['competitionDirector'], scopes: [{ type: 'competition', id: 'c1' }] })
  );

  it('on ne définit qu’un rôle dont on détient toutes les permissions', () => {
    expect(canDefineRole(dt, ['checkin:write', 'pools:draw'])).toBe(true);
    // le DT d'épreuve n'a pas competition:create
    expect(canDefineRole(compDt, ['competition:create'])).toBe(false);
  });

  it('les fonctions du poste ne sont jamais accordables, station:manage_accounts et club:* le sont', () => {
    for (const p of ['station:admin', 'remote:admin']) {
      expect(isGrantablePermission(p)).toBe(false);
    }
    // Mode Club accordable (ADR-0054 § 1, amendée le 2026-12-15)
    for (const p of ['club:read', 'club:write']) expect(isGrantablePermission(p)).toBe(true);
    expect(isGrantablePermission('station:manage_accounts')).toBe(true);
    expect(isGrantablePermission('nimporte:quoi')).toBe(false);
    expect(cleanPermissions(['checkin:write', 'checkin:write'])).toEqual(['checkin:write']);
    expect(cleanPermissions(['checkin:write', 'station:admin'])).toBeNull();
  });

  it('une portée plus large que la sienne est refusée', () => {
    const perms = ['pools:draw'] as const;
    expect(canAssign(compDt, perms, [{ type: 'competition', id: 'c1' }])).toBe(true);
    expect(canAssign(compDt, perms, [{ type: 'competition', id: 'c2' }])).toBe(false);
    // liste vide = tout le poste : plus large que l'épreuve du DT
    expect(canAssign(compDt, perms, [])).toBe(false);
    expect(canAssign(dt, perms, [])).toBe(true);
  });

  it('un retrait explicite chez le gestionnaire interdit de l’accorder', () => {
    const limited = effectiveAccountV2(
      account({
        roleIds: ['dayDirector'],
        scopes: [],
        directGrants: [
          {
            id: 'r1',
            kind: 'revoke',
            permission: 'pools:draw',
            scope: { type: 'station' },
            at: '2026-12-15T10:00:00.000Z',
            by: 'a0',
          },
        ],
      })
    );
    expect(canGrantStrict(limited, { permission: 'pools:draw', scope: { type: 'station' } })).toBe(
      false
    );
    expect(canDefineRole(limited, ['pools:draw'])).toBe(false);
  });

  it('une lecture retirée au gestionnaire ne s’attribue ni ne se gère (ADR-0054 § 2)', () => {
    const noCards = effectiveAccountV2(
      account({
        roleIds: ['dayDirector'],
        scopes: [],
        directGrants: [
          {
            id: 'r2',
            kind: 'revoke',
            permission: 'cards:read',
            scope: { type: 'station' },
            at: '2026-12-15T10:00:00.000Z',
            by: 'a0',
          },
        ],
      })
    );
    const readers = effectiveAccountV2(account({ roleIds: ['assistant'], scopes: [] }));
    expect(canAssign(noCards, ['cards:read'], [])).toBe(false);
    expect(canAssign(dt, ['cards:read'], [])).toBe(true);
    expect(canManageAccount(noCards, readers)).toBe(false);
    expect(canManageAccount(dt, readers)).toBe(true);
  });

  it('on ne gère pas un compte plus puissant que soi', () => {
    const assistant = effectiveAccountV2(account({ roleIds: ['assistant'], scopes: [] }));
    expect(canManageAccount(dt, assistant)).toBe(true);
    expect(canManageAccount(assistant, dt)).toBe(false);
    expect(canManageAccount(compDt, dt)).toBe(false);
  });
});

describe('rôles personnalisés', () => {
  const role = (over: Partial<CustomRole>): CustomRole => ({
    id: 'r-1',
    name: 'Pointeur',
    description: '',
    permissions: ['checkin:write'],
    createdAt: '2026-12-15T10:00:00.000Z',
    updatedAt: '2026-12-15T10:00:00.000Z',
    ...over,
  });

  it('les permissions d’une liste de rôles se réunissent', () => {
    const perms = rolePermissions(
      ['checkIn', 'r-1', 'r-2'],
      [role({}), role({ id: 'r-2', permissions: ['pools:draw'] })]
    );
    expect(perms).toEqual(expect.arrayContaining(['checkin:write', 'pools:draw']));
    expect(new Set(perms).size).toBe(perms.length);
  });

  it('nom de rôle', () => {
    expect(isValidRoleName('Pointeur')).toBe(true);
    expect(isValidRoleName('P')).toBe(false);
    expect(isValidRoleName(' '.repeat(5))).toBe(false);
    expect(isValidRoleName('x'.repeat(61))).toBe(false);
  });
});

describe('champs hérités et rôle principal', () => {
  it('competitionIds et arena viennent des portées', () => {
    expect(
      legacyFields([
        { type: 'competition', id: 'c1' },
        { type: 'arena', id: '4' },
        { type: 'competition', id: 'c2' },
      ])
    ).toEqual({ competitionIds: ['c1', 'c2'], arena: 4 });
  });

  it('le rôle principal est le plus large, et public sans rôle système', () => {
    expect(primaryRole(['assistant', 'dayDirector'])).toBe('dayDirector');
    expect(primaryRole(['custom-1'])).toBe('public');
    expect(primaryRole([])).toBe('public');
  });
});

describe('permissions jamais accordables (ADR-0054 § 1)', () => {
  it('ignorées même si le fichier les porte', () => {
    const e = effectiveAccountV2(
      account({
        roleIds: ['public'],
        customPermissions: ['station:admin'] as never,
        directGrants: [
          {
            id: 'g',
            kind: 'grant',
            permission: 'remote:admin' as never,
            scope: { type: 'station' },
            at: '2026-12-15T10:00:00.000Z',
            by: 'a0',
          },
        ],
      })
    );
    const ids = e.grants.map(g => g.permission);
    for (const p of ['station:admin', 'remote:admin']) expect(ids).not.toContain(p);
  });
});

describe('Mode Club accordable (ADR-0054 § 1, amendée le 2026-12-15)', () => {
  it('un rôle personnalisé ou l’attribution directe porte club:*, à la portée station', () => {
    const e = effectiveAccountV2(
      account({ roleIds: ['public'], customPermissions: ['club:read', 'club:write'] })
    );
    const club = e.grants.filter(g => g.permission.startsWith('club:'));
    expect(club.map(g => g.permission).sort()).toEqual(['club:read', 'club:write']);
    expect(club.every(g => g.scope.type === 'station')).toBe(true);
  });

  it('club:* n’est accordé qu’à la portée station, jamais sur une épreuve', () => {
    const e = effectiveAccountV2(
      account({
        roleIds: ['public'],
        customPermissions: ['club:read', 'club:write'],
        scopes: [{ type: 'competition', id: 'c1' }],
      })
    );
    expect(
      e.grants.filter(g => g.permission.startsWith('club:') && g.scope.type !== 'station')
    ).toEqual([]);
  });

  it('l’attribution directe accorde club:write à la portée station', () => {
    const e = effectiveAccountV2(
      account({
        roleIds: ['public'],
        directGrants: [
          {
            id: 'g2',
            kind: 'grant',
            permission: 'club:write',
            scope: { type: 'station' },
            at: '2026-12-15T10:00:00.000Z',
            by: 'a0',
          },
        ],
      })
    );
    expect(e.grants).toContainEqual({ permission: 'club:write', scope: { type: 'station' } });
  });

  it('seuls admin, dayDirector et clubManager portent club:* parmi les rôles système', () => {
    const holders = (
      ['admin', 'dayDirector', 'competitionDirector', 'assistant', 'clubManager'] as const
    ).filter(role =>
      effectiveAccountV2(account({ roleIds: [role] })).grants.some(
        g => g.permission === 'club:write'
      )
    );
    expect(holders).toEqual(['admin', 'dayDirector', 'clubManager']);
    // Gestionnaire de club : lecture des épreuves, aucune écriture d'épreuve
    const perms = effectiveAccountV2(account({ roleIds: ['clubManager'] })).grants.map(
      g => g.permission
    );
    expect(perms).toEqual(expect.arrayContaining(['competition:read', 'club:read', 'club:write']));
    expect(perms.some(p => p.startsWith('score:') || p.startsWith('pools:'))).toBe(false);
  });
});

describe('épreuves visibles (ADR-0029, amendée le 2026-12-15)', () => {
  it('portées d’épreuve : seulement celles-là ; station ou aucune portée : toutes', () => {
    const scoped = account({
      roleIds: ['assistant'],
      scopes: [
        { type: 'competition', id: 'c1' },
        { type: 'competition', id: 'c2' },
      ],
    });
    const vis = visibleCompetitions(scoped);
    expect(vis).toEqual(new Set(['c1', 'c2']));
    expect(canSeeCompetition(vis, 'c1')).toBe(true);
    expect(canSeeCompetition(vis, 'c3')).toBe(false);
    expect(visibleCompetitions(account({ roleIds: ['assistant'], scopes: [] }))).toBe('all');
    expect(visibleCompetitions(account({ roleIds: ['admin'] }))).toBe('all');
  });

  it('competitionDirector et checkIn à portées d’épreuve : seulement celles-là', () => {
    for (const r of ['competitionDirector', 'checkIn'] as const) {
      const vis = visibleCompetitions(
        account({ roleIds: [r], scopes: [{ type: 'competition', id: 'c1' }] })
      );
      expect(vis).toEqual(new Set(['c1']));
    }
  });

  it('une écriture accordée sur la portée station donne toutes les épreuves', () => {
    const vis = visibleCompetitions(
      account({
        roleIds: ['assistant'],
        scopes: [{ type: 'competition', id: 'c1' }],
        directGrants: [
          {
            id: 'g3',
            kind: 'grant',
            permission: 'club:write',
            scope: { type: 'station' },
            at: '2026-12-15T10:00:00.000Z',
            by: 'a0',
          },
        ],
      })
    );
    expect(vis).toBe('all');
  });

  it('clubManager à portée d’épreuve : pas de club:write, lecture de toutes les épreuves (comme public)', () => {
    const a = account({
      roleIds: ['clubManager'],
      scopes: [{ type: 'competition', id: 'c1' }],
    });
    const e = effectiveAccountV2(a);
    expect(e.grants.some(g => g.permission === 'club:write')).toBe(false);
    expect(e.grants).toContainEqual({ permission: 'club:read', scope: { type: 'station' } });
    expect(visibleCompetitions(a)).toBe('all');
  });

  it('clubManager sans portée : toutes les armes ; portée d’arme : ses armes seulement', () => {
    expect(visibleClubWeapons(account({ roleIds: ['clubManager'] }))).toBe('all');
    const a = account({
      roleIds: ['clubManager'],
      scopes: [
        { type: 'weapon', id: 'E' },
        { type: 'weapon', id: 'F' },
      ],
    });
    expect(visibleClubWeapons(a)).toEqual(new Set(['E', 'F']));
    expect(visibleCompetitions(a)).toBe('all');
    const perms = effectiveAccountV2(a).grants.map(g => g.permission);
    expect(perms).toContain('club:read');
    expect(perms).toContain('club:write');
  });

  it('élève, séance : visibles si l’arme est celle du compte ou si aucune arme n’est précisée', () => {
    const vis = new Set(['E']);
    expect(canSeeClubWeapon(vis, 'E')).toBe(true);
    expect(canSeeClubWeapon(vis, 'F')).toBe(false);
    expect(canSeeClubWeapon(vis, undefined)).toBe(true);
    expect(canSeeClubMember(vis, [])).toBe(true);
    expect(canSeeClubMember(vis, ['F', 'E'])).toBe(true);
    expect(canSeeClubMember(vis, ['F'])).toBe(false);
    expect(canSeeClubMember('all', ['F'])).toBe(true);
  });

  it('lecture seule (public) et arbitre d’une arène : toutes les épreuves', () => {
    expect(visibleCompetitions(account({ roleIds: ['public'] }))).toBe('all');
    expect(
      visibleCompetitions(account({ roleIds: ['referee'], scopes: [{ type: 'arena', id: '2' }] }))
    ).toBe('all');
  });
});
