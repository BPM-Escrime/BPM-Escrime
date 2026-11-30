/**
 * Cliquet (ADR-0036, amendée le 2026-11-30, #2350) : plus aucun composant de l'écran ne lit ni
 * n'écrit la formule par `FormulaDraft` ; l'onglet « Formule » des Propriétés, dernier lecteur,
 * est passé à la formule v2 (PR 3).
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname);
/** Plus aucun lecteur à l'écran depuis la PR 3 (onglet Formule sur la formule v2) */
const ALLOWED: string[] = [];
const DRAFT = /\bFormulaDraft\b|\bdraftFromSettings\b|\bdraftToSettings\b/;

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('lecteurs de FormulaDraft à l’écran (ADR-0036)', () => {
  it('aucun (onglet Formule des Propriétés sur la formule v2)', () => {
    const readers = files(ROOT)
      .filter(f => DRAFT.test(readFileSync(f, 'utf8')))
      .map(f => relative(ROOT, f).replace(/\\\\/g, '/'))
      .sort();
    expect(readers).toEqual([...ALLOWED].sort());
  });
});
