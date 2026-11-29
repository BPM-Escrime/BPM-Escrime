/**
 * Réglage du poste `formulaPreview` (docs/adr/0032) : « Le moteur, le contrat, le MCP et le
 * mode headless ne le lisent jamais ». Seuls sa déclaration (AppSettings), son schéma de
 * lecture et d'écriture (contractStation, ADR-0022) et l'écran (src/renderer) le nomment.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '../../..');
/** Fichiers autorisés hors de l'écran : déclaration et schéma du réglage */
const ALLOWED = new Set(['src/shared/types/appSettings.ts', 'src/shared/api/contractStation.ts']);

function sources(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return sources(rel);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [rel] : [];
  });
}

describe('formulaPreview : réglage lu par l’écran seulement (ADR-0032)', () => {
  it('aucune lecture dans le moteur, le MCP, la base ni le domaine', () => {
    const readers = ['src/main', 'src/database', 'src/shared']
      .flatMap(sources)
      .filter(f => !ALLOWED.has(f))
      .filter(f => fs.readFileSync(path.join(ROOT, f), 'utf8').includes('formulaPreview'));
    expect(readers).toEqual([]);
  });
});
