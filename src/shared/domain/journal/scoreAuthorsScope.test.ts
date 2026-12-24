// @vitest-environment node
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : [p];
  });

describe('auteur d’un score (docs/adr/0108)', () => {
  it('absent de l’écran public, des tablettes et des PDF', () => {
    const src = path.resolve(__dirname, '../../..');
    const scanned = [
      ...files(path.join(src, 'remote')),
      ...files(path.join(src, 'shared/utils/pdfExport')),
      path.join(src, 'renderer/components/KioskDisplay.tsx'),
    ];
    expect(
      scanned.filter(f => /listScoreAuthors|ScoreAuthorNote/.test(fs.readFileSync(f, 'utf8')))
    ).toEqual([]);
  });
});
