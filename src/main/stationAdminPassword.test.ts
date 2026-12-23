/**
 * Mot de passe `admin` de l'image Raspberry Pi (docs/adr/0075 § 2, 3, 4, 6) : haché, marque « à
 * changer », seulement au premier démarrage pour `init`, jamais recréé tant qu'un compte existe.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AuditEntry } from '../shared/domain/stations/audit';
import { createStationAccounts, type StationAccounts } from './stationAccounts';

let dir: string;
let accounts: StationAccounts;
const PW1 = 'Kq7mXvT3nRz9WpLc';
const PW2 = 'Hd4sFgY8bNx2JeQa';
const file = () => path.join(dir, 'station-accounts.json');
const raw = () => fs.readFileSync(file(), 'utf8');

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-adminpw-'));
  accounts = createStationAccounts(() => dir, Date.now, { serverMode: true });
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('setAdminPassword (ADR-0075)', () => {
  it('premier démarrage : compte admin créé, mot de passe haché, jamais en clair, à changer', () => {
    expect(accounts.setAdminPassword(PW1, 'init')).toBe('created');
    expect(raw()).not.toContain(PW1);
    expect(raw()).toContain('"mustChangePassword": true');
    expect(accounts.initialPasswordPending()).toBe(true);
  });

  it('le mot de passe généré ouvre le compte ; admin / admin ne l’ouvre pas', async () => {
    accounts.setAdminPassword(PW1, 'init');
    expect(await accounts.authenticate('admin', PW1)).not.toBeNull();
    expect(await accounts.authenticate('admin', 'admin')).toBeNull();
  });

  it('init ne fait rien si le poste a déjà des comptes (aucun réaffichage)', () => {
    accounts.setAdminPassword(PW1, 'init');
    const before = raw();
    expect(accounts.setAdminPassword(PW2, 'init')).toBe('unchanged');
    expect(raw()).toBe(before);
  });

  it('reset : nouveau mot de passe, marque « à changer » remise, ancien refusé', async () => {
    accounts.setAdminPassword(PW1, 'init');
    // Premier changement fait : la marque est levée
    await accounts.changeInitialPassword('admin', PW1, 'Un-Autre-Mot-2026');
    expect(accounts.initialPasswordPending()).toBe(false);
    expect(accounts.setAdminPassword(PW2, 'reset')).toBe('reset');
    expect(accounts.initialPasswordPending()).toBe(true);
    expect(await accounts.authenticate('admin', PW2)).not.toBeNull();
    expect(await accounts.authenticate('admin', 'Un-Autre-Mot-2026')).toBeNull();
    expect(raw()).not.toContain(PW2);
  });

  it('reset ne recrée pas admin tant qu’un autre compte existe', () => {
    accounts.create({ login: 'arbitre-1', password: 'Mot-De-Passe-2026', role: 'assistant' });
    const before = raw();
    expect(accounts.setAdminPassword(PW1, 'reset')).toBe('refused');
    expect(raw()).toBe(before);
  });

  it('reset sur un poste sans compte : admin recréé, à changer', () => {
    expect(accounts.setAdminPassword(PW1, 'reset')).toBe('created');
    expect(accounts.initialPasswordPending()).toBe(true);
  });

  it('journal de sécurité : création et réinitialisation consignées, sans mot de passe', () => {
    const entries: AuditEntry[] = [];
    const audited = createStationAccounts(() => dir, Date.now, {
      serverMode: true,
      audit: e => entries.push(e),
    });
    audited.setAdminPassword(PW1, 'init');
    audited.setAdminPassword(PW2, 'reset');
    expect(entries.map(e => e.command)).toEqual(['createInitialAccount', 'resetAdminPassword']);
    expect(JSON.stringify(entries)).not.toMatch(new RegExp(`${PW1}|${PW2}`));
  });

  it('fichier illisible : refus, fichier intact', () => {
    fs.writeFileSync(file(), '{ pas du json');
    expect(accounts.setAdminPassword(PW1, 'init')).toBe('refused');
    expect(raw()).toBe('{ pas du json');
  });

  it('droits et portées inchangés : compte admin système, aucune portée ajoutée (ADR-0075 § 7)', () => {
    accounts.setAdminPassword(PW1, 'init');
    const [admin] = JSON.parse(raw()).accounts ?? JSON.parse(raw());
    expect(admin.login).toBe('admin');
    expect(admin.roleIds).toEqual(['admin']);
    expect(admin.scopes).toEqual([]);
  });
});
