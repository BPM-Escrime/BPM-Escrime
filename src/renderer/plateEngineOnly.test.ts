/**
 * Cliquet (ADR-0078, amendée le 2026-12-14, ADR-0017) : seul le moteur crée la consolante ; l'écran
 * la relit dans l'état et n'appelle que les fonctions du domaine de sa fin et de son classement.
 * Aucun fichier de l'écran n'importe ni n'appelle `buildPlate` ni `syncPlate`.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = __dirname;
const SELF = 'plateEngineOnly.test.ts';
// Noms construits : ce fichier ne se désigne pas lui-même
const CREATORS = new RegExp(`\\b(${['build', 'sync'].map(v => `${v}Plate`).join('|')})\\b`);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && name !== SELF ? [path] : [];
  });
}

describe('consolante : seul le moteur la crée (ADR-0078)', () => {
  it('l’écran lit des fichiers .ts / .tsx', () => {
    expect(files(ROOT).length).toBeGreaterThan(100);
  });

  it('aucun fichier de src/renderer n’importe ni n’appelle buildPlate / syncPlate', () => {
    const creators = files(ROOT)
      .filter(f => CREATORS.test(readFileSync(f, 'utf8')))
      .map(f => relative(ROOT, f).replace(/\\/g, '/'))
      .sort();
    expect(creators).toEqual([]);
  });

  it('le garde-fou détecte une importation', () => {
    expect(CREATORS.test("import { buildPlate } from '@shared/domain/tableau/plate';")).toBe(true);
    expect(CREATORS.test('const p = syncPlate(a, b);')).toBe(true);
    expect(CREATORS.test("import { plateSettled } from '../plate';")).toBe(false);
  });
});
