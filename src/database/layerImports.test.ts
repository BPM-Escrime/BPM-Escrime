/**
 * Couche de persistance (docs/adr/0002, tableau des couches) : `src/database` n'importe ni
 * `src/main`, ni l'interface. ESLint couvre renderer et features ; ce test couvre `main`.
 */
import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'testing' ? [] : sources(p);
    return /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [p] : [];
  });
}

describe('src/database : couche de persistance', () => {
  it('n’importe pas src/main (ADR-0002)', () => {
    const bad = sources(join(ROOT, 'src', 'database')).filter(f =>
      /from '(?:(?:\.\.\/)+main\/|@main\/)/.test(readFileSync(f, 'utf8'))
    );
    expect(bad.map(f => relative(ROOT, f))).toEqual([]);
  });

  it('le dépôt du club simulé ne lit que shared/types (ADR-0002, database ──▶ shared/types)', () => {
    const src = readFileSync(
      join(ROOT, 'src', 'database', 'repos', 'clubSimulationRepo.ts'),
      'utf8'
    );
    const shared = [...src.matchAll(/from '(?:\.\.\/)+shared\/([^']+)'/g)].map(m => m[1]);
    expect(shared.length).toBeGreaterThan(0);
    expect(shared.filter(p => !p.startsWith('types/'))).toEqual([]);
  });
});
