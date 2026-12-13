/**
 * Couches (docs/adr/0030, « Où vit le code ») : `src/shared/platform` sert l'interface ;
 * `src/main` et `src/shared/domain` ne l'importent jamais. Les modules purs du dossier PDF, que le
 * moteur importe (export_results, format book), ne l'importent pas non plus.
 * Imports indirects : amendement #2755 (dette, un seul passage par pdfExport/core.ts).
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'fs';
import { dirname, join, relative, resolve } from 'path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const PLATFORM = join(ROOT, 'src', 'shared', 'platform');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

const ALIASES: Record<string, string> = {
  '@shared/': join(ROOT, 'src', 'shared'),
  '@main/': join(ROOT, 'src', 'main'),
  '@renderer/': join(ROOT, 'src', 'renderer'),
  '@database/': join(ROOT, 'src', 'database'),
};

/**
 * Cibles (sans extension) des imports et réexportations d'un fichier ; paquets exclus.
 * `import type` / `export type` effacés à la compilation : ignorés (aucune dépendance à l'exécution).
 */
function importTargets(file: string): string[] {
  const src = readFileSync(file, 'utf8');
  const specs = [
    ...[...src.matchAll(/\b(?:import|export)\s+(type\s+)?(?:[^'";]*?\bfrom\s*)?'([^']+)'/g)]
      .filter(([, typeOnly]) => !typeOnly)
      .map(m => m[2]),
    ...[...src.matchAll(/\bimport\s*\(\s*'([^']+)'/g)].map(m => m[1]),
  ];
  return specs.flatMap(spec => {
    const alias = Object.keys(ALIASES).find(a => spec.startsWith(a));
    if (alias) return [join(ALIASES[alias], spec.slice(alias.length))];
    return spec.startsWith('.') ? [resolve(dirname(file), spec)] : [];
  });
}

const inPlatform = (target: string) => target === PLATFORM || target.startsWith(PLATFORM + '/');

/** Le fichier importe-t-il `src/shared/platform` (chemin relatif ou alias @shared) ? */
function importsPlatform(file: string): boolean {
  return importTargets(file).some(inPlatform);
}

/** Fichier source d'une cible d'import (.ts, .tsx, index) ; null hors source TypeScript */
function sourceOf(target: string): string | null {
  for (const c of [target, `${target}.ts`, `${target}.tsx`, join(target, 'index.ts')]) {
    if (/\.tsx?$/.test(c) && existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

/** Fichiers atteints depuis `roots`, imports indirects compris, sans entrer dans la plateforme */
function reachable(roots: string[]): string[] {
  const seen = new Set<string>();
  const todo = [...roots];
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const t of importTargets(file)) {
      const next = sourceOf(t);
      if (next && !inPlatform(next)) todo.push(next);
    }
  }
  return [...seen];
}

const offenders = (files: string[]) => files.filter(importsPlatform).map(f => relative(ROOT, f));

describe('src/shared/platform : réservé à l’interface (ADR-0030)', () => {
  it('src/main ne l’importe pas', () => {
    expect(offenders(sources(join(ROOT, 'src', 'main')))).toEqual([]);
  });

  it('src/shared/domain ne l’importe pas', () => {
    expect(offenders(sources(join(ROOT, 'src', 'shared', 'domain')))).toEqual([]);
  });

  it('les modules purs du dossier PDF lus par le moteur ne l’importent pas', () => {
    const dir = join(ROOT, 'src', 'shared', 'utils', 'pdfExport');
    expect(
      offenders(
        ['bookAssembly.ts', 'bookCover.ts', 'fullCompetitionBook.ts', 'bookToc.ts'].map(f =>
          join(dir, f)
        )
      )
    ).toEqual([]);
  });

  // Amendement #2755 : dette notée, un seul passage indirect (core.ts : savePDF / printHTML)
  it('imports indirects : src/main n’atteint la plateforme que par pdfExport/core.ts', () => {
    const gates = offenders(reachable(sources(join(ROOT, 'src', 'main'))));
    expect(gates).toEqual(['src/shared/utils/pdfExport/core.ts']);
  });

  it('imports indirects : src/shared/domain n’atteint pas la plateforme', () => {
    expect(offenders(reachable(sources(join(ROOT, 'src', 'shared', 'domain'))))).toEqual([]);
  });

  // Amendement #2755 : le moteur n'appelle jamais l'enregistrement du poste (il rend par renderPdf)
  it('src/main n’appelle ni savePDF ni printHTML', () => {
    const callers = sources(join(ROOT, 'src', 'main'))
      .filter(f => /\b(?:savePDF|printHTML)\b/.test(readFileSync(f, 'utf8')))
      .map(f => relative(ROOT, f));
    expect(callers).toEqual([]);
  });

  it('le contrôle reconnaît un import de la plateforme', () => {
    expect(importsPlatform(join(ROOT, 'src', 'shared', 'utils', 'pdfExport', 'bookPdf.ts'))).toBe(
      true
    );
  });
});
