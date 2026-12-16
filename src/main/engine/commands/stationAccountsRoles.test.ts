/**
 * Rôles personnalisés, attributions et anti-escalade (docs/adr/0054 §§ 2, 3, 4, 7) : le moteur
 * vérifie à l'écriture ; le poste local n'a pas de limite, un compte du réseau est borné par ses
 * propres permissions, portées comprises.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createStationAccounts, type StationAccounts } from '../../stationAccounts';
import { createStationAudit } from '../../stationAudit';
import { stationAccountHandlers as h } from './stationAccounts';
import type { CommandContext, StationPort } from './context';

const PASSWORD = 'mot-de-passe-1';
let dir: string;
let accounts: StationAccounts;
let local: CommandContext;

const as = (accountId: string): CommandContext => ({
  ...local,
  actor: { source: 'station', author: `${accountId}@s1` },
});

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-roles-'));
  accounts = createStationAccounts(
    () => dir,
    () => Date.parse('2026-12-15T10:00:00Z')
  );
  const audit = createStationAudit(
    () => dir,
    () => Date.parse('2026-12-15T10:00:00Z')
  );
  local = { station: { accounts, audit } as unknown as StationPort } as CommandContext;
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const create = (login: string, extra: Record<string, unknown> = {}, ctx = local) =>
  h.createStationAccount(ctx, { login, password: PASSWORD, role: 'assistant', ...extra } as never);

describe('rôles personnalisés (ADR-0054 § 2)', () => {
  it('créer, lister, modifier, supprimer ; stockés avec les comptes', () => {
    const role = h.createRole(local, { name: 'Pointeur', permissions: ['checkin:write'] }) as any;
    expect((h.listRoles(local, {}) as any).roles).toHaveLength(1);
    const file = JSON.parse(fs.readFileSync(path.join(dir, 'station-accounts.json'), 'utf8'));
    expect(file.roles[0].id).toBe(role.id);
    h.updateRole(local, { roleId: role.id, description: 'Pointage seul' });
    expect(accounts.roles()[0].description).toBe('Pointage seul');
    expect(h.deleteRole(local, { roleId: role.id })).toEqual({ deleted: true });
    expect(accounts.roles()).toEqual([]);
  });

  it('listRoles : les 8 rôles système et leurs permissions, en lecture (matrice de l’écran)', () => {
    const { systemRoles } = h.listRoles(local, {}) as any;
    expect(systemRoles.map((r: any) => r.id)).toEqual([
      'admin',
      'dayDirector',
      'competitionDirector',
      'assistant',
      'checkIn',
      'clubManager',
      'referee',
      'public',
    ]);
    expect(systemRoles.find((r: any) => r.id === 'assistant').permissions).toContain(
      'checkin:write'
    );
  });

  it('une écriture de compte conserve les rôles du fichier', () => {
    h.createRole(local, { name: 'Pointeur', permissions: ['checkin:write'] });
    create('Aa');
    expect(
      JSON.parse(fs.readFileSync(path.join(dir, 'station-accounts.json'), 'utf8')).roles
    ).toHaveLength(1);
  });

  it('refus : permission du poste, inconnue, nom pris, rôle porté', () => {
    for (const permissions of [['station:admin'], ['remote:admin'], ['inconnue:x']]) {
      expect(() => h.createRole(local, { name: 'Mauvais', permissions })).toThrow(
        expect.objectContaining({ code: 'permission_denied' })
      );
    }
    // Mode Club accordable à un rôle personnalisé (ADR-0054 § 1, amendée le 2026-12-15)
    expect(
      (h.createRole(local, { name: 'Club', permissions: ['club:read', 'club:write'] }) as any)
        .permissions
    ).toEqual(['club:read', 'club:write']);
    const role = h.createRole(local, { name: 'Pointeur', permissions: ['checkin:write'] }) as any;
    expect(() =>
      h.createRole(local, { name: ' pointeur ', permissions: ['checkin:write'] })
    ).toThrow(expect.objectContaining({ code: 'role_name_taken' }));
    create('Aa', { roleIds: [role.id] });
    expect(() => h.deleteRole(local, { roleId: role.id })).toThrow(
      expect.objectContaining({ code: 'role_in_use' })
    );
    expect(() => h.updateRole(local, { roleId: 'absent' })).toThrow(
      expect.objectContaining({ code: 'role_not_found' })
    );
  });

  it('listPermissions : catalogue, accordable ou non', () => {
    const list = (h.listPermissions(local, {}) as any).permissions;
    expect(list.find((p: any) => p.id === 'station:admin').grantable).toBe(false);
    expect(list.find((p: any) => p.id === 'station:manage_accounts').grantable).toBe(true);
    expect(list.find((p: any) => p.id === 'checkin:write').grantable).toBe(true);
  });
});

describe('comptes : rôles, portées, attributions', () => {
  it('liste de rôles : permissions du rôle personnalisé, portée du compte', () => {
    const role = h.createRole(local, { name: 'Pointeur', permissions: ['checkin:write'] }) as any;
    const a = create('Aa', {
      roleIds: ['public', role.id],
      scopes: [{ type: 'competition', id: 'c1' }],
    }) as any;
    expect(a.roleIds).toEqual(['public', role.id]);
    expect(a.competitionIds).toEqual(['c1']);
    expect(a.customPermissions).toEqual(['checkin:write']);
    expect(() => create('Bb', { roleIds: ['inconnu'] })).toThrow(
      expect.objectContaining({ code: 'role_not_found' })
    );
  });

  it('attribution : datée, signée, remplacée par la suivante ; refus de portée et de permission du poste', () => {
    const a = create('Aa') as any;
    const grant = {
      accountId: a.id,
      permission: 'score:correct_finished',
      scope: { type: 'competition', id: 'c1' },
    };
    const g = h.grantStationAccount(local, grant as never) as any;
    expect(g.directGrants).toHaveLength(1);
    expect(g.directGrants[0]).toMatchObject({ kind: 'grant', by: 'station' });
    expect(Date.parse(g.directGrants[0].at)).toBe(Date.parse('2026-12-15T10:00:00Z'));
    const r = h.revokeStationAccount(local, grant as never) as any;
    expect(r.directGrants.map((d: any) => d.kind)).toEqual(['revoke']);
    // permission sur une portée que le catalogue n'accepte pas
    expect(() =>
      h.grantStationAccount(local, {
        accountId: a.id,
        permission: 'competition:create',
        scope: { type: 'competition', id: 'c1' },
      } as never)
    ).toThrow(expect.objectContaining({ code: 'permission_denied' }));
    // jamais accordable
    expect(() =>
      h.grantStationAccount(local, {
        accountId: a.id,
        permission: 'station:admin',
        scope: { type: 'station' },
      } as never)
    ).toThrow(expect.objectContaining({ code: 'permission_denied' }));
    // annulation par identifiant
    const cancelled = h.updateStationAccount(local, {
      accountId: a.id,
      cancelGrantIds: [r.directGrants[0].id],
    } as never) as any;
    expect(cancelled.directGrants).toEqual([]);
  });
});

describe('anti-escalade à l’écriture (ADR-0054 § 2)', () => {
  let manager: string;
  let admin: string;
  beforeEach(() => {
    admin = (create('Boss', { role: 'admin' }) as any).id;
    manager = (
      create('Mgr', {
        role: 'competitionDirector',
        scopes: [{ type: 'competition', id: 'c1' }],
      }) as any
    ).id;
    h.grantStationAccount(local, {
      accountId: manager,
      permission: 'station:manage_accounts',
      scope: { type: 'station' },
    } as never);
  });
  const denied = expect.objectContaining({ code: 'scope_denied' });
  // droit absent sur toute portée de l'appelant (ADR-0054 § 5)
  const absent = expect.objectContaining({ code: 'permission_denied' });

  it('rôle personnalisé : seulement des permissions détenues', () => {
    expect(() =>
      h.createRole(as(manager), { name: 'Trop', permissions: ['competition:create'] })
    ).toThrow(absent);
    expect(
      h.createRole(as(manager), { name: 'Pointeur', permissions: ['checkin:write'] })
    ).toBeDefined();
  });

  it('création de compte : rôle et portée inclus dans les siens', () => {
    const c1 = [{ type: 'competition', id: 'c1' }];
    expect(() => create('X1', { roleIds: ['dayDirector'], scopes: c1 }, as(manager))).toThrow(
      absent
    );
    expect(() =>
      create(
        'X2',
        { roleIds: ['assistant'], scopes: [{ type: 'competition', id: 'c2' }] },
        as(manager)
      )
    ).toThrow(denied);
    expect(() => create('X3', { roleIds: ['assistant'], scopes: [] }, as(manager))).toThrow(denied);
    expect(create('X4', { roleIds: ['assistant'], scopes: c1 }, as(manager))).toBeDefined();
  });

  it('modifier, supprimer, changer le mot de passe : jamais un compte plus puissant', () => {
    // admin : compte masqué hors --server, introuvable pour un compte du réseau
    expect(() =>
      h.updateStationAccount(as(manager), {
        accountId: admin,
        password: 'N0uveau-mdp-fort',
      } as never)
    ).toThrow(expect.objectContaining({ code: 'account_not_found' }));
    expect(() => h.deleteStationAccount(as(manager), { accountId: admin })).toThrow(
      expect.objectContaining({ code: 'account_not_found' })
    );
    // compte de tout le poste : permissions détenues sur une portée plus large que la sienne
    const wide = (create('Large') as any).id;
    expect(() => h.deleteStationAccount(as(manager), { accountId: wide })).toThrow(denied);
    const own = (create('Propre', { scopes: [{ type: 'competition', id: 'c1' }] }) as any).id;
    expect(h.deleteStationAccount(as(manager), { accountId: own })).toEqual({ deleted: true });
  });

  it('attribution : permission détenue sur la portée, pas au-delà', () => {
    const target = (create('Cc', { scopes: [{ type: 'competition', id: 'c1' }] }) as any).id;
    const ok = {
      accountId: target,
      permission: 'pools:draw',
      scope: { type: 'competition', id: 'c1' },
    };
    expect(h.grantStationAccount(as(manager), ok as never)).toBeDefined();
    expect(() =>
      h.grantStationAccount(as(manager), {
        ...ok,
        scope: { type: 'competition', id: 'c2' },
      } as never)
    ).toThrow(denied);
    expect(() =>
      h.grantStationAccount(as(manager), {
        ...ok,
        permission: 'station:admin',
        scope: { type: 'station' },
      } as never)
    ).toThrow(absent);
  });

  it("attribution faite par un compte du réseau : `by` = identifiant de l'appelant, `at` daté", () => {
    const target = (create('Dd', { scopes: [{ type: 'competition', id: 'c1' }] }) as any).id;
    const done = h.grantStationAccount(as(manager), {
      accountId: target,
      permission: 'pools:draw',
      scope: { type: 'competition', id: 'c1' },
    } as never) as any;
    const grant = done.directGrants.find((g: any) => g.permission === 'pools:draw');
    expect(grant.by).toBe(manager);
    expect(grant.at).toBe('2026-12-15T10:00:00.000Z');
    // poste local : `station`
    const local2 = h.grantStationAccount(local, {
      accountId: target,
      permission: 'pools:close',
      scope: { type: 'competition', id: 'c1' },
    } as never) as any;
    expect(local2.directGrants.find((g: any) => g.permission === 'pools:close').by).toBe('station');
  });

  it('rôle personnalisé avec un rôle système : les portées demandées sont conservées', () => {
    const role = h.createRole(local, { name: 'Pointeur2', permissions: ['checkin:write'] }) as any;
    const made = create(
      'Ff',
      {
        role: 'competitionDirector',
        roleIds: ['competitionDirector', role.id],
        competitionIds: ['c1'],
      },
      local
    ) as any;
    expect(made.scopes).toEqual([{ type: 'competition', id: 'c1' }]);
  });

  it('ligne `changed` : permission et portée de l’attribution demandée', () => {
    const c1 = [{ type: 'competition', id: 'c1' }];
    const target = (create('Gg', { scopes: c1 }) as any).id;
    h.grantStationAccount(as(manager), {
      accountId: target,
      permission: 'pools:draw',
      scope: { type: 'competition', id: 'c1' },
    } as never);
    const { entries } = h.listStationAudit(local, {}) as any;
    expect(entries[0]).toMatchObject({
      command: 'grantStationAccount',
      permission: 'pools:draw',
      scope: 'competition:c1',
      decision: 'changed',
    });
  });

  it('portée sans effet pour les rôles : refusée à l’écriture (ADR-0054 § 3)', () => {
    expect(() => create('Hh', { role: 'checkIn', scopes: [{ type: 'match', id: 'm1' }] })).toThrow(
      absent
    );
    const ok = create('Ii', {
      role: 'checkIn',
      scopes: [{ type: 'competition', id: 'c1' }],
    }) as any;
    expect(() =>
      h.updateStationAccount(local, {
        accountId: ok.id,
        scopes: [{ type: 'match', id: 'm1' }],
      } as never)
    ).toThrow(absent);
  });

  it('compte initial et mot de passe initial consignés (ADR-0054 § 8)', async () => {
    const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-init-'));
    const lines: any[] = [];
    const store = createStationAccounts(() => dir2, undefined, {
      serverMode: true,
      audit: e => lines.push(e),
    });
    store.ensureInitialAccount();
    expect(lines[0]).toMatchObject({ command: 'createInitialAccount', decision: 'changed' });
    await store.changeInitialPassword('admin', 'admin', 'un-mot-de-passe-solide-1');
    expect(lines[1]).toMatchObject({ command: 'changeInitialPassword', decision: 'changed' });
    expect(JSON.stringify(lines)).not.toContain('un-mot-de-passe');
    fs.rmSync(dir2, { recursive: true, force: true });
  });

  it('mise à jour : le moteur impose aussi l’arène à un compte arbitre (ADR-0029)', () => {
    const id = (create('Arb2', { role: 'referee', scopes: [{ type: 'arena', id: '1' }] }) as any)
      .id;
    expect(() =>
      h.updateStationAccount(local, {
        accountId: id,
        scopes: [{ type: 'competition', id: 'c1' }],
      } as never)
    ).toThrow(expect.objectContaining({ code: 'invalid_input' }));
    const ok = h.updateStationAccount(local, {
      accountId: id,
      scopes: [{ type: 'arena', id: '2' }],
    } as never) as any;
    expect(ok.arena).toBe(2);
  });

  it('appelant inconnu : refus', () => {
    expect(() => h.listRoles(as('inconnu'), {})).not.toThrow();
    expect(() =>
      h.createRole(as('inconnu'), { name: 'Aa', permissions: ['checkin:write'] })
    ).toThrow(expect.objectContaining({ code: 'permission_denied' }));
  });
});

describe('journal de sécurité (ADR-0054 § 8)', () => {
  it('changements consignés, sans nom ni identifiant de connexion ; lecture par listStationAudit', () => {
    const a = create('Dupont-Jean') as any;
    h.createRole(local, { name: 'Pointeur', permissions: ['checkin:write'] });
    h.grantStationAccount(local, {
      accountId: a.id,
      permission: 'checkin:write',
      scope: { type: 'station' },
    } as never);
    h.deleteStationAccount(local, { accountId: a.id });
    const { entries } = h.listStationAudit(local, {}) as any;
    expect(entries.map((e: any) => e.command)).toEqual([
      'deleteStationAccount',
      'grantStationAccount',
      'createRole',
      'createStationAccount',
    ]);
    expect(entries.every((e: any) => e.decision === 'changed' && e.account === 'anonymous')).toBe(
      true
    );
    expect(JSON.stringify(entries)).not.toContain('Dupont');
  });

  it('sans journal : indisponible', () => {
    expect(() => h.listStationAudit({ station: { accounts } } as never, {})).toThrow(
      expect.objectContaining({ code: 'unavailable' })
    );
  });
});

describe('anti-escalade : mises à jour et rôles partagés (ADR-0054 § 2)', () => {
  let manager: string;
  const c1 = [{ type: 'competition', id: 'c1' }];
  const denied = expect.objectContaining({ code: 'scope_denied' });
  // droit absent sur toute portée de l'appelant (ADR-0054 § 5)
  const absent = expect.objectContaining({ code: 'permission_denied' });
  beforeEach(() => {
    manager = (create('Mgr', { role: 'competitionDirector', scopes: c1 }) as any).id;
    h.grantStationAccount(local, {
      accountId: manager,
      permission: 'station:manage_accounts',
      scope: { type: 'station' },
    } as never);
  });

  it('la gestion des baux ne se transmet pas : dayDirector ni attribué ni géré sans les baux (ADR-0029)', () => {
    const wide = (create('Large2', { role: 'competitionDirector' }) as any).id;
    // toutes les permissions du dayDirector, mais pas son rôle : pas de gestion des baux
    for (const permission of ['score:correct_finished', 'station:manage_accounts']) {
      h.grantStationAccount(local, {
        accountId: wide,
        permission,
        scope: { type: 'station' },
      } as never);
    }
    expect(() => create('Jour', { role: 'dayDirector' }, as(wide))).toThrow(absent);
    const day = (create('Jour2', { role: 'dayDirector' }) as any).id;
    expect(() => h.deleteStationAccount(as(wide), { accountId: day })).toThrow();
    expect(() =>
      h.updateStationAccount(as(wide), { accountId: day, password: 'autre-mot-de-passe' } as never)
    ).toThrow();
  });

  it('les portées hors épreuve d’un compte restent contrôlées quand on change ses épreuves', () => {
    // compte déjà porteur d'une portée match, hors de celle du gestionnaire
    const target = (
      create('Cc', {
        role: 'assistant',
        scopes: [
          { type: 'competition', id: 'c1' },
          { type: 'match', id: 'm1' },
        ],
      }) as any
    ).id;
    expect(() =>
      h.updateStationAccount(as(manager), {
        accountId: target,
        roleIds: ['competitionDirector'],
      } as never)
    ).toThrow(denied);
  });

  it('modifier un rôle ne l’étend pas à des comptes plus larges que le gestionnaire', () => {
    const role = h.createRole(local, { name: 'Pointeur', permissions: ['checkin:write'] }) as any;
    create('Large', { roleIds: [role.id], scopes: [] });
    expect(() =>
      h.updateRole(as(manager), { roleId: role.id, permissions: ['checkin:write', 'pools:draw'] })
    ).toThrow(denied);
  });

  it('les rôles système ne se modifient ni ne se suppriment', () => {
    expect(() => h.updateRole(local, { roleId: 'assistant', name: 'Autre' } as never)).toThrow(
      expect.objectContaining({ code: 'role_not_found' })
    );
    expect(() => h.deleteRole(local, { roleId: 'admin' })).toThrow(
      expect.objectContaining({ code: 'role_not_found' })
    );
  });

  it('refus de l’anti-escalade consignés au journal de sécurité, sans nom', () => {
    expect(() =>
      h.createRole(as(manager), { name: 'Trop', permissions: ['competition:create'] })
    ).toThrow(absent);
    const { entries } = h.listStationAudit(local, {}) as any;
    expect(entries[0]).toMatchObject({
      account: manager,
      command: 'createRole',
      permission: 'competition:create',
      scope: 'station',
      decision: 'permission_denied',
    });
    expect(JSON.stringify(entries)).not.toContain('Trop');
  });

  it('refus consigné avec la permission et la portée demandées (ADR-0054 § 8)', () => {
    const target = (create('Ee', { scopes: c1 }) as any).id;
    expect(() =>
      h.grantStationAccount(as(manager), {
        accountId: target,
        permission: 'pools:draw',
        scope: { type: 'competition', id: 'c2' },
      } as never)
    ).toThrow(denied);
    const { entries } = h.listStationAudit(local, {}) as any;
    expect(entries[0]).toMatchObject({
      command: 'grantStationAccount',
      permission: 'pools:draw',
      scope: 'competition:c2',
      decision: 'scope_denied',
    });
  });
});

describe('compte admin du mode --server sur un poste de bureau (ADR-0060)', () => {
  const withInitialAdmin = () => {
    createStationAccounts(
      () => dir,
      () => Date.parse('2026-12-15T10:00:00Z'),
      { serverMode: true }
    ).ensureInitialAccount();
  };

  it('le poste local le voit et peut le gérer ; un compte du réseau ne le voit pas', () => {
    // Compte initial créé par un poste --server, puis fichier relu par le poste de bureau
    withInitialAdmin();
    accounts = createStationAccounts(
      () => dir,
      () => Date.parse('2026-12-15T10:00:00Z')
    );
    local = { station: { accounts } as unknown as StationPort } as CommandContext;
    const boss = create('boss') as any;
    expect((h.listStationAccounts(local, {}) as any).accounts.map((a: any) => a.login)).toEqual(
      expect.arrayContaining(['admin', 'boss'])
    );
    expect(
      (h.listStationAccounts(as(boss.id), {}) as any).accounts.map((a: any) => a.login)
    ).toEqual(['boss']);
    const admin = (h.listStationAccounts(local, {}) as any).accounts.find(
      (a: any) => a.login === 'admin'
    );
    // Hors --server, lui retirer le rôle l'exposerait au réseau avec son mot de passe initial
    expect(() =>
      h.updateStationAccount(local, { accountId: admin.id, roleIds: ['dayDirector'], scopes: [] })
    ).toThrow(/ne se modifie qu/);
    expect(accounts.hasAccounts()).toBe(true); // boss seul : l'admin n'allume pas le multi-poste
    expect(accounts.list().map(a => a.login)).toEqual(['boss']);
    // Mot de passe et suppression restent possibles depuis le poste local
    h.updateStationAccount(local, { accountId: admin.id, password: 'nouveau-mot-de-passe-9' });
    expect(h.deleteStationAccount(local, { accountId: admin.id })).toEqual({ deleted: true });
  });
});
