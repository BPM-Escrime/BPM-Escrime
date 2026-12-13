/**
 * Couches (docs/adr/0030, « Où vit le code ») : `src/shared/platform` sert l'interface ;
 * `src/main` et `src/shared/domain` ne l'importent jamais. Les modules purs du dossier PDF, que le
 * moteur importe (export_results, format book), ne l'importent pas non plus.
 */
import { readdirSync, readFileSync } from 'fs';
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

/** Le fichier importe-t-il `src/shared/platform` (chemin relatif ou alias @shared) ? */
function importsPlatform(file: string): boolean {
  const src = readFileSync(file, 'utf8');
  return [...src.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].some(([, spec]) => {
    const target = spec.startsWith('@shared/')
      ? join(ROOT, 'src', 'shared', spec.slice('@shared/'.length))
      : spec.startsWith('.')
        ? resolve(dirname(file), spec)
        : null;
    return !!target && (target === PLATFORM || target.startsWith(PLATFORM + '/'));
  });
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
      offenders(['bookAssembly.ts', 'fullCompetitionBook.ts', 'bookToc.ts'].map(f => join(dir, f)))
    ).toEqual([]);
  });

  it('le contrôle reconnaît un import de la plateforme', () => {
    expect(importsPlatform(join(ROOT, 'src', 'shared', 'utils', 'pdfExport', 'bookPdf.ts'))).toBe(
      true
    );
  });
});
