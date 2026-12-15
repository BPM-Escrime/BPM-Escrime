/**
 * Cliquet (ADR-0076 décision 5, amendée le 2026-12-15) : l'écran n'écrit plus le XML des
 * résultats ; il le demande au moteur (requête `getResultsXml`). Aucun fichier de l'interface
 * (src/renderer, src/features, ADR-0004), hors tests, n'appelle `exportResultsXMLFFE` ni
 * `exportTeamResultsXMLFFE`.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = __dirname;
const FEATURES = join(__dirname, '..', 'features');
// Noms construits : ce fichier ne se désigne pas lui-même
const WRITERS = new RegExp(`\\b(export(Team)?ResultsXML${'FFE'})\\b`);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return files(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('XML des résultats : construit par le moteur seul (ADR-0076 décision 5)', () => {
  it('l’écran lit des fichiers .ts / .tsx', () => {
    expect(files(ROOT).length).toBeGreaterThan(100);
  });

  it('aucun fichier de src/renderer ni de src/features n’appelle l’écrivain XML', () => {
    const writers = [...files(ROOT), ...files(FEATURES)]
      .filter(f => WRITERS.test(readFileSync(f, 'utf8')))
      .map(f => relative(join(ROOT, '..'), f).replace(/\\/g, '/'))
      .sort();
    expect(writers).toEqual([]);
  });

  it('le garde-fou détecte un appel', () => {
    expect(WRITERS.test('xml.exportTeamResultsXMLFFE(competition, results)')).toBe(true);
    expect(WRITERS.test("import { exportResultsXMLFFE } from '../multiFormatExport';")).toBe(true);
    expect(WRITERS.test("client.query('getResultsXml', input)")).toBe(false);
  });
});
