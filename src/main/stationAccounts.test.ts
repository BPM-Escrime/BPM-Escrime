/**
 * Comptes du multi-poste (docs/adr/0029, lot 3) : fichier du poste, mot de passe haché,
 * identifiant unique, rôle assistant seul, sessions de 8 h, révocation.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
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

  it('identifiant unique sans casse ni espaces, valide ; mot de passe robuste ; assistant seul', () => {
    create();
    expect(() => create(' assistant-1 ')).toThrow(expect.objectContaining({ code: 'login_taken' }));
    expect(() => create('x')).toThrow(expect.objectContaining({ code: 'invalid_input' }));
    expect(() => create('b<script>')).toThrow(expect.objectContaining({ code: 'invalid_input' }));
    expect(() => create('b2', 'court')).toThrow(expect.objectContaining({ code: 'weak_password' }));
    expect(() => create('b2', '')).toThrow(expect.objectContaining({ code: 'weak_password' }));
    expect(() => accounts.create({ login: 'dt', password: PASSWORD, role: 'admin' })).toThrow(
      expect.objectContaining({ code: 'permission_denied' })
    );
    expect(() => accounts.remove('absent')).toThrow(
      expect.objectContaining({ code: 'account_not_found' })
    );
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
