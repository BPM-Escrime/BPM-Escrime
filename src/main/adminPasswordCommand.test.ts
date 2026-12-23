/**
 * Commandes du paquet pour le mot de passe admin de l'image Pi (docs/adr/0075 § 2 à 6) : affichage
 * unique sur la sortie standard, jamais sur la sortie d'erreur ni au journal, code de sortie.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runAdminPasswordCommand } from './adminPasswordCommand';
import { createStationAccounts } from './stationAccounts';
import { parseCliArgs } from './cliArgs';

let dir: string;
const fixed = (seed: number) => (count: number) =>
  Array.from({ length: count }, (_, i) => (seed + i * 7) % 200);

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-pwcmd-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function run(mode: 'init' | 'reset', seed = 5, opts: { real?: boolean; image?: boolean } = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const accounts = createStationAccounts(() => dir, Date.now, { serverMode: true });
  const result = runAdminPasswordCommand(mode, {
    accounts,
    random: opts.real ? undefined : fixed(seed),
    image: opts.image ?? true,
    out: t => out.push(t),
    err: t => err.push(t),
  });
  return { ...result, out: out.join(''), err: err.join(''), accounts };
}

describe('--init-admin-password / --reset-admin-password (ADR-0075)', () => {
  it('premier démarrage : le mot de passe est affiché une fois, sur la sortie standard seulement', () => {
    const r = run('init');
    expect(r.outcome).toBe('created');
    expect(r.exitCode).toBe(0);
    const password = r.out.trim().split('\n').pop()!;
    expect(password).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{16}$/);
    expect(r.err).toBe('');
    // Jamais en clair dans le fichier du poste (seul le hash y est écrit)
    expect(fs.readFileSync(path.join(dir, 'station-accounts.json'), 'utf8')).not.toContain(
      password
    );
    expect(fs.readdirSync(dir)).toEqual(['station-accounts.json']);
  });

  it('démarrages suivants : rien affiché, rien changé, code 0', () => {
    run('init');
    const before = fs.readFileSync(path.join(dir, 'station-accounts.json'), 'utf8');
    const r = run('init', 9);
    expect(r.outcome).toBe('unchanged');
    expect(r.exitCode).toBe(0);
    expect(r.out).toBe('');
    expect(fs.readFileSync(path.join(dir, 'station-accounts.json'), 'utf8')).toBe(before);
  });

  it('réinitialisation : nouveau mot de passe affiché une fois, différent, ancien refusé', async () => {
    const first = run('init', 5).out.trim().split('\n').pop()!;
    const r = run('reset', 11);
    expect(r.outcome).toBe('reset');
    const second = r.out.trim().split('\n').pop()!;
    expect(second).not.toBe(first);
    expect(await r.accounts.authenticate('admin', second)).not.toBeNull();
    expect(await r.accounts.authenticate('admin', first)).toBeNull();
    expect(r.accounts.initialPasswordPending()).toBe(true);
  });

  it('réinitialisation refusée : code 1, message sans mot de passe, rien d’affiché sur out', () => {
    const accounts = createStationAccounts(() => dir, Date.now, { serverMode: true });
    accounts.create({ login: 'arbitre-1', password: 'Mot-De-Passe-2026', role: 'assistant' });
    const r = run('reset');
    expect(r.outcome).toBe('refused');
    expect(r.exitCode).toBe(1);
    expect(r.out).toBe('');
    expect(r.err).toContain('refusée');
  });

  it('source aléatoire réelle : deux appareils ne partagent pas de mot de passe (ADR-0075 § 2)', () => {
    const a = run('init', 0, { real: true }).out.trim().split('\n').pop();
    fs.rmSync(path.join(dir, 'station-accounts.json'));
    const b = run('init', 0, { real: true }).out.trim().split('\n').pop();
    expect(a).toMatch(/^[a-km-zA-HJ-NP-Z2-9]{16}$/);
    expect(a).not.toBe(b);
  });

  it('hors image : refusé, aucun compte créé (ADR-0060 : pas de compte initial hors --server)', () => {
    const r = run('init', 5, { image: false });
    expect(r.exitCode).toBe(1);
    expect(r.out).toBe('');
    expect(fs.existsSync(path.join(dir, 'station-accounts.json'))).toBe(false);
  });

  it('options de la ligne de commande : implique --headless, sans serveur', () => {
    const a = parseCliArgs(['electron', '.', '--init-admin-password']);
    expect(a.initAdminPassword).toBe(true);
    expect(a.resetAdminPassword).toBe(false);
    expect(a.headless).toBe(true);
    expect(a.server).toBe(false);
    const b = parseCliArgs(['electron', '.', '--reset-admin-password']);
    expect(b.resetAdminPassword).toBe(true);
    expect(b.headless).toBe(true);
  });

  it('main.ts : la commande passe avant la base, sur la sortie standard seule', () => {
    const main = fs.readFileSync(path.resolve(__dirname, 'main.ts'), 'utf8');
    const iCmd = main.indexOf('runAdminPasswordCommand(');
    expect(iCmd).toBeGreaterThan(0);
    expect(iCmd).toBeLessThan(main.indexOf('await openDatabase();', iCmd - 400));
    expect(main).toMatch(
      /cli\.initAdminPassword \|\| cli\.resetAdminPassword\) \{\n\s+for \(const level/
    );
  });
});
