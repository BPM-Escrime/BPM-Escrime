/**
 * BPM - Escrime - Périmètre du suivi des impressions (docs/adr/0064, Conséquences) : le PV de
 * tirage, les feuilles de vague et le tableau par équipes ne sont pas suivis. Aucun de ces écrans
 * ne reçoit le suivi ni n'appelle `recordPrint`.
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const outOfScope = [
  'components/tableau/TableauDrawPanel.tsx',
  'hooks/usePoolWavesView.ts',
  'components/TeamTableauView.tsx',
];

describe('suivi des impressions : documents hors périmètre (docs/adr/0064)', () => {
  it.each(outOfScope)('%s : ni printTracking, ni recordPrint, ni usePrintTracking', file => {
    const src = readFileSync(join(root, file), 'utf8');
    expect(src).not.toMatch(/printTracking|recordPrint|usePrintTracking/i);
  });
});
