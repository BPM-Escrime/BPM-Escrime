/**
 * Comptes du multi-poste (docs/adr/0029, lot 3) : fichier du poste, mot de passe haché,
 * identifiant unique, rôle assistant seul, sessions de 8 h, révocation.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createStationAccounts, type StationAccounts } from './stationAccounts';
import { TOKEN_TTL_MS } from './remote/auth';

const PASSWORD = 'mot-de-passe-1';
let dir: string;
let clock: number;
let accounts: StationAccounts;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-accounts-'));
  clock = Date.parse('2026-12-06T08:00:00Z');
  accounts = createStationAccounts(
    () => dir,
    () => clock
  );
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const create = (login = 'Assistant-1', password = PASSWORD) =>
  accounts.create({ login, password, role: 'assistant' });

describe('comptes du multi-poste (docs/adr/0029)', () => {
  it('sans fichier : aucun compte, mode multi-poste inactif', () => {
    expect(accounts.list()).toEqual([]);
    expect(accounts.hasAccounts()).toBe(false);
  });

  it('mot de passe haché dans le fichier, jamais renvoyé ni en clair', () => {
    const account = create();
    expect(account).not.toHaveProperty('passwordHash');
    const file = path.join(dir, 'station-accounts.json');
    const raw = fs.readFileSync(file, 'utf8');
    expect(raw).not.toContain(PASSWORD);
    expect(raw).toContain('scrypt$');
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o077).toBe(0);
    // Relu par un autre poste démarré sur le même dossier
    expect(createStationAccounts(() => dir).list()).toEqual([account]);
  });

  it('identifiant unique sans casse ni espaces, valide ; mot de passe robuste ; tous les rôles système créables', () => {
    create();
    expect(() => create(' assistant-1 ')).toThrow(expect.objectContaining({ code: 'login_taken' }));
    expect(() => create('x')).toThrow(expect.objectContaining({ code: 'invalid_input' }));
    expect(() => create('b<script>')).toThrow(expect.objectContaining({ code: 'invalid_input' }));
    expect(() => create('b2', 'court')).toThrow(expect.objectContaining({ code: 'weak_password' }));
    expect(() => create('b2', '')).toThrow(expect.objectContaining({ code: 'weak_password' }));
    for (const role of [
      'admin',
      'dayDirector',
      'competitionDirector',
      'checkIn',
      'public',
    ] as const) {
      expect(accounts.create({ login: `r-${role}`, password: PASSWORD, role }).role).toBe(role);
    }
    // Arbitre : portée `arena` obligatoire, imposée par le moteur et non par l'écran (ADR-0029)
    expect(() =>
      accounts.create({ login: 'r-referee', password: PASSWORD, role: 'referee' })
    ).toThrow(expect.objectContaining({ code: 'invalid_input' }));
    const referee = accounts.create({
      login: 'r-referee',
      password: PASSWORD,
      role: 'referee',
      scopes: [{ type: 'arena', id: '3' }],
    });
    expect(referee.role).toBe('referee');
    expect(referee.arena).toBe(3);
    // Les épreuves désignées à la création deviennent des portées `competition`
    const dt = accounts.create({
      login: 'r-dt',
      password: PASSWORD,
      role: 'competitionDirector',
      competitionIds: ['c1', 'c2'],
    });
    expect(dt.scopes).toEqual([
      { type: 'competition', id: 'c1' },
      { type: 'competition', id: 'c2' },
    ]);
    // Portée d'arme du Mode Club (ADR-0054 § 3)
    const club = accounts.create({
      login: 'r-club',
      password: PASSWORD,
      role: 'clubManager',
      scopes: [{ type: 'weapon', id: 'E' }],
    });
    expect(club.scopes).toEqual([{ type: 'weapon', id: 'E' }]);
    expect(() =>
      accounts.create({ login: 'x1', password: PASSWORD, role: 'inconnu' as never })
    ).toThrow(expect.objectContaining({ code: 'permission_denied' }));
    expect(() => accounts.remove('absent')).toThrow(
      expect.objectContaining({ code: 'account_not_found' })
    );
  });

  it('retrait d’une arme : réservé à un compte limité à des armes (ADR-0054 § 3)', () => {
    const plain = accounts.create({ login: 'w-plain', password: PASSWORD, role: 'admin' });
    const input = {
      kind: 'revoke' as const,
      permission: 'club:write',
      scope: { type: 'weapon' as const, id: 'F' },
    };
    expect(() => accounts.addGrant(plain.id, input, 'x')).toThrow(
      expect.objectContaining({ code: 'invalid_input' })
    );
    const limited = accounts.create({
      login: 'w-lim',
      password: PASSWORD,
      role: 'clubManager',
      scopes: [{ type: 'weapon', id: 'F' }],
    });
    expect(() => accounts.addGrant(limited.id, input, 'x')).not.toThrow();
  });

  it('connexion : identifiant sans casse, mot de passe exact', async () => {
    const account = create();
    expect(await accounts.authenticate('ASSISTANT-1', PASSWORD)).toEqual(account);
    expect(await accounts.authenticate('assistant-1', 'mauvais')).toBeNull();
    expect(await accounts.authenticate('inconnu', PASSWORD)).toBeNull();
    expect(await accounts.authenticate(undefined, PASSWORD)).toBeNull();
  });

  it('session : 8 h, puis refusée', () => {
    const account = create();
    const { token, sessionId } = accounts.openSession(account.id);
    expect(accounts.resolveSession(token)).toEqual({ account, sessionId });
    clock += TOKEN_TTL_MS;
    expect(accounts.resolveSession(token)).toBeNull();
    expect(accounts.resolveSession('inconnu')).toBeNull();
  });

  it('épreuves désignées modifiées sans fermer la session ; mot de passe changé : fermée', () => {
    const account = create();
    const revoked: string[] = [];
    accounts.onRevoked(id => revoked.push(id));
    const { token } = accounts.openSession(account.id);
    accounts.update(account.id, { competitionIds: ['m15', 'm15', ' '] });
    expect(accounts.resolveSession(token)?.account.competitionIds).toEqual(['m15']);
    expect(revoked).toEqual([]);
    accounts.update(account.id, { password: 'nouveau-mot-de-passe' });
    expect(accounts.resolveSession(token)).toBeNull();
    expect(revoked).toEqual([account.id]);
  });

  it('compte supprimé : sessions fermées, auditeurs prévenus', () => {
    const account = create();
    const revoked: string[] = [];
    accounts.onRevoked(id => revoked.push(id));
    const { token } = accounts.openSession(account.id);
    accounts.remove(account.id);
    expect(accounts.resolveSession(token)).toBeNull();
    expect(revoked).toEqual([account.id]);
    expect(accounts.hasAccounts()).toBe(false);
  });
});

describe('compte initial du mode --server (docs/adr/0060, lot 2)', () => {
  beforeEach(() => {
    accounts = createStationAccounts(
      () => dir,
      () => clock,
      { serverMode: true }
    );
  });
  it('ensureInitialAccount : crée admin / admin, marqué à changer, si le poste n’a aucun compte', async () => {
    accounts.ensureInitialAccount();
    const [admin] = accounts.list();
    expect(admin).toMatchObject({ login: 'admin', role: 'admin', competitionIds: [] });
    expect(accounts.initialPasswordPending()).toBe(true);
    expect(accounts.requiresPasswordChange(admin.id)).toBe(true);
    expect(await accounts.authenticate('admin', 'admin')).not.toBeNull();
    // Le fichier garde la marque, et un haché scrypt : jamais le mot de passe en clair
    const raw = fs.readFileSync(path.join(dir, 'station-accounts.json'), 'utf8');
    const stored = JSON.parse(raw).accounts[0];
    expect(stored.mustChangePassword).toBe(true);
    expect(stored.passwordHash).toMatch(/^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    expect(stored.passwordHash).not.toBe('admin');
    expect(raw).not.toContain('"password"');
  });

  it('ne recrée rien tant qu’un compte existe', () => {
    accounts.ensureInitialAccount();
    const assistant = create();
    accounts.ensureInitialAccount();
    expect(accounts.list().map(a => a.login)).toEqual(['admin', assistant.login]);
    accounts.remove(assistant.id);
    accounts.ensureInitialAccount();
    expect(accounts.list().map(a => a.login)).toEqual(['admin']);
  });

  it('dernier administrateur protégé : suppression et retrait du rôle refusés (ADR-0096 § 3)', () => {
    accounts.ensureInitialAccount();
    const assistant = create();
    const [admin] = accounts.list();
    expect(() => accounts.remove(admin.id)).toThrowError(
      expect.objectContaining({ code: 'last_admin_required' })
    );
    expect(() => accounts.update(admin.id, { roleIds: ['assistant'] })).toThrowError(
      expect.objectContaining({ code: 'last_admin_required' })
    );
    // Rien n'a été écrit, et un autre compte reste modifiable
    expect(accounts.list().map(a => a.login)).toEqual(['admin', assistant.login]);
    accounts.remove(assistant.id);
    expect(accounts.list().map(a => a.login)).toEqual(['admin']);
  });

  it('retrait explicite de station:admin au dernier administrateur refusé (ADR-0096 § 3)', () => {
    accounts.ensureInitialAccount();
    const [admin] = accounts.list();
    expect(() =>
      accounts.addGrant(
        admin.id,
        { kind: 'revoke', permission: 'station:admin', scope: { type: 'station' } },
        'test'
      )
    ).toThrowError(expect.objectContaining({ code: 'last_admin_required' }));
    expect(accounts.list()[0].directGrants ?? []).toEqual([]);
  });

  it('un second administrateur permet de retirer le premier, jamais le dernier (ADR-0096 § 3)', () => {
    accounts.ensureInitialAccount();
    const second = accounts.create({ login: 'second', password: PASSWORD, role: 'admin' });
    const [first] = accounts.list();
    accounts.remove(first.id);
    expect(accounts.list().map(a => a.login)).toEqual(['second']);
    expect(() => accounts.remove(second.id)).toThrowError(
      expect.objectContaining({ code: 'last_admin_required' })
    );
  });

  it('fichier vide ([]) : le compte initial est créé', () => {
    fs.writeFileSync(path.join(dir, 'station-accounts.json'), '[]');
    accounts.ensureInitialAccount();
    expect(accounts.list()).toMatchObject([{ login: 'admin', role: 'admin' }]);
  });

  it('le fichier rechargé garde le compte admin (rôle lu)', () => {
    accounts.ensureInitialAccount();
    const reloaded = createStationAccounts(
      () => dir,
      () => clock,
      { serverMode: true }
    );
    expect(reloaded.list()).toMatchObject([{ login: 'admin', role: 'admin' }]);
    expect(reloaded.initialPasswordPending()).toBe(true);
  });

  it('changement : mot de passe actuel exigé, « admin » refusé, robuste accepté, marque retirée', async () => {
    accounts.ensureInitialAccount();
    expect(await accounts.changeInitialPassword('admin', 'mauvais', PASSWORD)).toBeNull();
    await expect(accounts.changeInitialPassword('admin', 'admin', 'admin')).rejects.toMatchObject({
      code: 'weak_password',
    });
    await expect(accounts.changeInitialPassword('admin', 'admin', 'court')).rejects.toMatchObject({
      code: 'weak_password',
    });
    expect(accounts.initialPasswordPending()).toBe(true);
    const changed = await accounts.changeInitialPassword('admin', 'admin', PASSWORD);
    expect(changed).toMatchObject({ login: 'admin', role: 'admin' });
    expect(accounts.initialPasswordPending()).toBe(false);
    expect(await accounts.authenticate('admin', 'admin')).toBeNull();
    expect(await accounts.authenticate('admin', PASSWORD)).not.toBeNull();
    // Compte changé : plus jamais de changement initial
    expect(
      await accounts.changeInitialPassword('admin', PASSWORD, 'autre-mot-de-passe-2')
    ).toBeNull();
  });

  it('changement par la voie normale d’un mot de passe lève aussi la marque', async () => {
    accounts.ensureInitialAccount();
    const [admin] = accounts.list();
    accounts.update(admin.id, { password: PASSWORD });
    expect(accounts.initialPasswordPending()).toBe(false);
  });

  it('sans appel d’ensureInitialAccount : aucun compte initial', () => {
    expect(accounts.list()).toEqual([]);
    expect(accounts.initialPasswordPending()).toBe(false);
  });
});

describe('compte initial : fichier existant jamais écrasé (docs/adr/0060)', () => {
  it('fichier illisible : rien n’est créé ni écrasé', () => {
    const file = path.join(dir, 'station-accounts.json');
    fs.writeFileSync(file, '{ pas du json');
    accounts.ensureInitialAccount();
    expect(fs.readFileSync(file, 'utf8')).toBe('{ pas du json');
  });

  it('comptes à rôle non reconnu : fichier conservé tel quel', () => {
    const file = path.join(dir, 'station-accounts.json');
    const content = JSON.stringify([
      {
        id: 'x',
        login: 'Juge',
        role: 'role-futur',
        passwordHash: 'scrypt$00$00',
        createdAt: '',
        updatedAt: '',
      },
    ]);
    fs.writeFileSync(file, content);
    accounts.ensureInitialAccount();
    expect(fs.readFileSync(file, 'utf8')).toBe(content);
  });
});

describe('compte admin : utilisable seulement en --server (ADR-0060)', () => {
  it('poste de bureau : le dernier admin n’est pas protégé (ADR-0096 § 3, amendé)', () => {
    accounts.ensureInitialAccount();
    const serverAccounts = createStationAccounts(
      () => dir,
      () => clock,
      { serverMode: true }
    );
    const [admin] = serverAccounts.list();
    const desktop = createStationAccounts(
      () => dir,
      () => clock
    );
    expect(() => desktop.remove(admin.id)).not.toThrow();
  });

  it('poste de bureau : le compte admin du fichier est invisible, ne se connecte pas, ne se résout pas', async () => {
    accounts.ensureInitialAccount();
    const serverAccounts = createStationAccounts(
      () => dir,
      () => clock,
      { serverMode: true }
    );
    const [admin] = serverAccounts.list();
    const session = serverAccounts.openSession(admin.id);
    const desktop = createStationAccounts(
      () => dir,
      () => clock
    );
    expect(desktop.list()).toEqual([]);
    expect(desktop.hasAccounts()).toBe(false);
    expect(await desktop.authenticate('admin', 'admin')).toBeNull();
    expect(desktop.resolveSession(session.token)).toBeNull();
    // Le fichier garde le compte : un assistant créé sur le poste de bureau ne l'écrase pas
    desktop.create({ login: 'Assistant-2', password: PASSWORD, role: 'assistant' });
    const reloaded = createStationAccounts(
      () => dir,
      () => clock,
      { serverMode: true }
    );
    expect(
      reloaded
        .list()
        .map(a => a.login)
        .sort()
    ).toEqual(['Assistant-2', 'admin']);
  });

  it('changement initial refusé hors --server', async () => {
    accounts.ensureInitialAccount();
    const desktop = createStationAccounts(
      () => dir,
      () => clock
    );
    expect(await desktop.changeInitialPassword('admin', 'admin', PASSWORD)).toBeNull();
    expect(accounts.initialPasswordPending()).toBe(true);
  });

  it('révocation : session ouverte puis changement initial → session fermée', async () => {
    const server = createStationAccounts(
      () => dir,
      () => clock,
      { serverMode: true }
    );
    server.ensureInitialAccount();
    const [admin] = server.list();
    const session = server.openSession(admin.id);
    expect(server.resolveSession(session.token)).not.toBeNull();
    await server.changeInitialPassword('admin', 'admin', PASSWORD);
    expect(server.resolveSession(session.token)).toBeNull();
  });
});

describe('fichier version 2 (docs/adr/0054 § 6)', () => {
  const file = () => path.join(dir, 'station-accounts.json');
  const v1 = [
    {
      id: 'a1',
      login: 'Juge',
      role: 'assistant',
      competitionIds: ['c1'],
      passwordHash: 'x',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ];

  it('un fichier v1 est lu tel quel : même rôle, mêmes épreuves, portées dérivées', () => {
    fs.writeFileSync(file(), JSON.stringify(v1));
    const [a] = accounts.list();
    expect(a.role).toBe('assistant');
    expect(a.competitionIds).toEqual(['c1']);
    expect(a.roleIds).toEqual(['assistant']);
    expect(a.scopes).toEqual([{ type: 'competition', id: 'c1' }]);
  });

  it('une lecture seule ne réécrit pas le fichier v1', () => {
    const text = JSON.stringify(v1);
    fs.writeFileSync(file(), text);
    accounts.list();
    expect(fs.readFileSync(file(), 'utf8')).toBe(text);
  });

  it('la première écriture migre en v2 et conserve une copie v1', () => {
    const text = JSON.stringify(v1);
    fs.writeFileSync(file(), text);
    create('Nouveau');
    const written = JSON.parse(fs.readFileSync(file(), 'utf8'));
    expect(written.version).toBe(2);
    expect(written.accounts).toHaveLength(2);
    expect(written.accounts[0]).not.toHaveProperty('role');
    expect(written.accounts[0].roleIds).toEqual(['assistant']);
    expect(fs.readFileSync(path.join(dir, 'station-accounts.v1.json'), 'utf8')).toBe(text);
  });

  it('un fichier v2 se relit : rôles, portées, attributions', () => {
    const grant = {
      id: 'g1',
      kind: 'grant',
      permission: 'checkin:write',
      scope: { type: 'station' },
      at: '2026-12-15T10:00:00.000Z',
      by: 'a0',
    };
    fs.writeFileSync(
      file(),
      JSON.stringify({
        version: 2,
        accounts: [
          {
            ...v1[0],
            role: undefined,
            roleIds: ['r-1', 'assistant'],
            scopes: [],
            directGrants: [grant],
          },
        ],
        roles: [
          {
            id: 'r-1',
            name: 'Pointeur',
            description: '',
            permissions: ['checkin:write'],
            createdAt: '2026-12-15T10:00:00.000Z',
            updatedAt: '2026-12-15T10:00:00.000Z',
          },
        ],
      })
    );
    const [a] = accounts.list();
    expect(a.roleIds).toEqual(['r-1', 'assistant']);
    expect(a.role).toBe('assistant');
    expect(a.directGrants).toEqual([grant]);
    expect(a.customPermissions).toEqual(['checkin:write']);
  });

  it('version inconnue ou fichier illisible : aucun compte, jamais d’admin, jamais écrasé', () => {
    const server = createStationAccounts(
      () => dir,
      () => clock,
      { serverMode: true }
    );
    for (const text of ['{ pas du json', JSON.stringify({ version: 3, accounts: [] })]) {
      fs.writeFileSync(file(), text);
      server.ensureInitialAccount();
      expect(server.list()).toEqual([]);
      expect(() =>
        server.create({ login: 'Zoe', password: PASSWORD, role: 'assistant' })
      ).toThrow();
      expect(fs.readFileSync(file(), 'utf8')).toBe(text);
    }
  });

  it('le compte initial en v2 reste masqué hors --server', () => {
    const server = createStationAccounts(
      () => dir,
      () => clock,
      { serverMode: true }
    );
    server.ensureInitialAccount();
    expect(server.list()).toHaveLength(1);
    expect(accounts.list()).toEqual([]);
  });

  it('le poste local peut afficher le compte admin masqué, sans le rendre utilisable', async () => {
    const server = createStationAccounts(
      () => dir,
      () => clock,
      { serverMode: true }
    );
    server.ensureInitialAccount();
    expect(accounts.list(true).map(a => a.login)).toEqual(['admin']);
    expect(accounts.list()).toEqual([]);
    expect(accounts.hasAccounts()).toBe(false);
    expect(await accounts.authenticate('admin', 'admin')).toBeNull();
  });
});

describe('lecture défensive du fichier v2 (docs/adr/0054 §§ 1, 4, 6)', () => {
  const file = () => path.join(dir, 'station-accounts.json');
  const base = {
    id: 'a1',
    login: 'Juge',
    roleIds: ['public'],
    scopes: [],
    passwordHash: 'x',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  };
  const grant = (over: object) => ({
    id: 'g',
    kind: 'grant',
    permission: 'checkin:write',
    scope: { type: 'station' },
    at: '2026-12-15T10:00:00.000Z',
    by: 'a0',
    ...over,
  });

  it('attribution sans date ou auteur, ou permission du poste : écartée', () => {
    const directGrants = [
      grant({ id: '1' }),
      grant({ id: '2', at: undefined }),
      grant({ id: '3', by: undefined }),
      grant({ id: '4', permission: 'station:admin' }),
      grant({ id: '5', scope: { type: 'inconnu', id: 'x' } }),
    ];
    fs.writeFileSync(
      file(),
      JSON.stringify({ version: 2, accounts: [{ ...base, directGrants }], roles: [] })
    );
    expect(accounts.list()[0].directGrants?.map(g => g.id)).toEqual(['1']);
  });

  it('rôle personnalisé portant une permission du poste : écarté', () => {
    const role = (id: string, permissions: string[]) => ({
      id,
      name: id,
      description: '',
      permissions,
      createdAt: 'x',
      updatedAt: 'x',
    });
    fs.writeFileSync(
      file(),
      JSON.stringify({
        version: 2,
        accounts: [{ ...base, roleIds: ['bon', 'mauvais'] }],
        roles: [role('bon', ['checkin:write']), role('mauvais', ['station:admin'])],
      })
    );
    expect(accounts.list()[0].customPermissions).toEqual(['checkin:write']);
  });

  it('comptes v1 de tous les rôles système lus et conservés à la migration', () => {
    const v1 = ['referee', 'checkIn', 'dayDirector'].map((role, i) => ({
      id: `a${i}`,
      login: `Compte ${i}`,
      role,
      competitionIds: [],
      ...(role === 'referee' ? { arena: 2 } : {}),
      passwordHash: 'x',
      createdAt: 'x',
      updatedAt: 'x',
    }));
    fs.writeFileSync(file(), JSON.stringify(v1));
    expect(accounts.list().map(a => a.role)).toEqual(['referee', 'checkIn', 'dayDirector']);
    create('Nouveau');
    const written = JSON.parse(fs.readFileSync(file(), 'utf8'));
    expect(written.accounts).toHaveLength(4);
    expect(written.accounts[0].scopes).toEqual([{ type: 'arena', id: '2' }]);
  });
});

describe('doute à la lecture = refus ; mise à jour des épreuves (docs/adr/0054 § 6, § 3)', () => {
  const file = () => path.join(dir, 'station-accounts.json');
  const stamp = { passwordHash: 'x', createdAt: 'x', updatedAt: 'x' };

  it('épreuves v1 illisibles ou portées v2 invalides : compte écarté, pas tout le poste', () => {
    fs.writeFileSync(
      file(),
      JSON.stringify([
        { id: 'a', login: 'Aa', role: 'assistant', competitionIds: 'c1', ...stamp },
        { id: 'b', login: 'Bb', role: 'assistant', ...stamp },
        { id: 'c', login: 'Cc', role: 'assistant', competitionIds: ['c1'], ...stamp },
      ])
    );
    expect(accounts.list().map(a => a.id)).toEqual(['c']);
    fs.writeFileSync(
      file(),
      JSON.stringify({
        version: 2,
        roles: [],
        accounts: [
          { id: 'd', login: 'Dd', roleIds: ['assistant'], ...stamp },
          { id: 'e', login: 'Ee', roleIds: ['assistant'], scopes: [{ type: 'inconnu' }], ...stamp },
          {
            id: 'w',
            login: 'Ww',
            roleIds: ['clubManager'],
            scopes: [{ type: 'weapon', id: 'X' }],
            ...stamp,
          },
          { id: 'f', login: 'Ff', roleIds: ['assistant'], scopes: [], ...stamp },
        ],
      })
    );
    const fresh = createStationAccounts(
      () => dir,
      () => clock
    );
    expect(fresh.list().map(a => a.id)).toEqual(['f']);
  });

  it('le signalement : fichier illisible journalisé', async () => {
    const { logger } = await import('../shared/services/logger');
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    fs.writeFileSync(file(), '{ pas du json');
    accounts.list();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('update des épreuves conserve les autres portées (piste, arène)', () => {
    fs.writeFileSync(
      file(),
      JSON.stringify({
        version: 2,
        roles: [],
        accounts: [
          {
            id: 'g',
            login: 'Gg',
            roleIds: ['assistant'],
            scopes: [
              { type: 'piste', id: '3' },
              { type: 'competition', id: 'c1' },
            ],
            ...stamp,
          },
        ],
      })
    );
    const next = accounts.update('g', { competitionIds: ['c2'] });
    expect(next.scopes).toEqual([
      { type: 'piste', id: '3' },
      { type: 'competition', id: 'c2' },
    ]);
    expect(next.competitionIds).toEqual(['c2']);
  });
});

describe('rôle admin : tout le poste seulement (docs/adr/0060)', () => {
  it('admin limité à une portée refusé à la création et à la mise à jour', () => {
    const scopes = [{ type: 'competition' as const, id: 'c1' }];
    expect(() =>
      accounts.create({ login: 'Adm', password: PASSWORD, role: 'admin', scopes })
    ).toThrow(expect.objectContaining({ code: 'invalid_input' }));
    const a = create('Aa');
    expect(() => accounts.update(a.id, { roleIds: ['admin'], scopes })).toThrow(
      expect.objectContaining({ code: 'invalid_input' })
    );
    expect(accounts.update(a.id, { roleIds: ['admin'], scopes: [] }).role).toBe('admin');
  });
});

describe('comptes illisibles : signalés et gardés avant réécriture (docs/adr/0054 § 6)', () => {
  it('un compte v2 écarté est signalé, le fichier d’origine copié à la première écriture', async () => {
    const { logger } = await import('../shared/services/logger');
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const file = path.join(dir, 'station-accounts.json');
    const stamp = { passwordHash: 'x', createdAt: 'x', updatedAt: 'x' };
    const text = JSON.stringify({
      version: 2,
      roles: [],
      accounts: [
        { id: 'ok', login: 'Okok', roleIds: ['assistant'], scopes: [], ...stamp },
        {
          id: 'ko',
          login: 'Koko',
          roleIds: ['assistant'],
          scopes: [{ type: 'inconnu' }],
          ...stamp,
        },
      ],
    });
    fs.writeFileSync(file, text);
    expect(accounts.list().map(a => a.id)).toEqual(['ok']);
    expect(warn).toHaveBeenCalledWith(expect.anything(), expect.stringContaining('1 compte'));
    create('Nouveau');
    expect(fs.readFileSync(path.join(dir, 'station-accounts.avant-purge.json'), 'utf8')).toBe(text);
    warn.mockRestore();
  });
});
