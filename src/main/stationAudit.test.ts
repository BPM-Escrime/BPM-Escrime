/**
 * Journal de sécurité du poste (docs/adr/0054 § 8) : JSON ligne à ligne, rotation bornée à deux
 * fichiers, conservation de 12 mois supprimée au démarrage et à la rotation, lecture récente d'abord.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createStationAudit } from './stationAudit';
import { auditLine, type AuditEntry } from '../shared/domain/stations/audit';

let dir: string;
let clock: number;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-audit-'));
  clock = Date.parse('2026-12-15T10:00:00Z');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const entry = (n: number, at = '2026-12-15T09:00:00.000Z'): AuditEntry => ({
  at,
  account: `a${n}`,
  session: 's',
  command: 'checkIn',
  permission: 'checkin:write',
  scope: 'station',
  decision: 'permission_denied',
});
const audit = (max?: number) =>
  createStationAudit(
    () => dir,
    () => clock,
    max
  );

describe('journal de sécurité du poste', () => {
  it('écrit une ligne JSON par entrée, lisible du seul utilisateur, relue récent d’abord', () => {
    const a = audit();
    a.record(entry(1));
    a.record(entry(2));
    const file = path.join(dir, 'station-audit.log');
    expect(fs.readFileSync(file, 'utf8').trim().split('\n')).toHaveLength(2);
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o077).toBe(0);
    expect(a.list().map(e => e.account)).toEqual(['a2', 'a1']);
    expect(a.list(1).map(e => e.account)).toEqual(['a2']);
  });

  it('rotation : deux fichiers au plus, l’ancien remplacé', () => {
    const a = audit(200);
    for (let i = 0; i < 12; i++) a.record(entry(i));
    const files = fs.readdirSync(dir).sort();
    expect(files).toEqual(['station-audit.1.log', 'station-audit.log']);
    expect(fs.statSync(path.join(dir, 'station-audit.log')).size).toBeLessThan(400);
    // la lecture couvre les deux fichiers
    expect(a.list(1000).length).toBeGreaterThan(2);
  });

  it('à la rotation : lignes de plus de 12 mois supprimées de l’ancien fichier', () => {
    const a = audit(300);
    a.record(entry(1));
    // le temps passe : la première ligne a plus de 12 mois quand la rotation survient
    clock = Date.parse('2027-12-16T10:00:00Z');
    for (let i = 2; i < 8; i++) a.record(entry(i, '2027-12-16T09:00:00.000Z'));
    const all = a.list(1000).map(e => e.account);
    expect(all).not.toContain('a1');
    expect(all).toContain('a7');
  });

  it('défaut : rotation à 5 Mo', () => {
    const file = path.join(dir, 'station-audit.log');
    const line = `${auditLine(entry(0))}\n`;
    fs.writeFileSync(file, line.repeat(Math.ceil((5 * 1024 * 1024) / line.length)));
    createStationAudit(
      () => dir,
      () => clock
    ).record(entry(1));
    expect(fs.existsSync(path.join(dir, 'station-audit.1.log'))).toBe(true);
    expect(fs.statSync(file).size).toBeLessThan(1024);
  });

  it('au démarrage : lignes de plus de 12 mois supprimées', () => {
    fs.writeFileSync(
      path.join(dir, 'station-audit.log'),
      `${auditLine(entry(1, '2025-01-01T00:00:00.000Z'))}\n${auditLine(entry(2))}\n`
    );
    const a = audit();
    expect(a.list().map(e => e.account)).toEqual(['a2']);
    expect(fs.readFileSync(path.join(dir, 'station-audit.log'), 'utf8')).not.toContain('"a1"');
  });

  it('une erreur d’écriture ne bloque jamais l’appelant', () => {
    const blocked = path.join(dir, 'fichier');
    fs.writeFileSync(blocked, 'x');
    const a = createStationAudit(
      () => path.join(blocked, 'sous-dossier'),
      () => clock
    );
    expect(() => a.record(entry(1))).not.toThrow();
    expect(a.list()).toEqual([]);
  });
});
