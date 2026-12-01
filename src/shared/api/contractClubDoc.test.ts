/**
 * docs/API_CONTRACT.md liste les opérations du poste dans une section à part (docs/adr/0022) :
 * le décompte annoncé pour le Mode Club suit le contrat.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { clubOperations } from './contractClub';

const DOC = join(__dirname, '..', '..', '..', 'docs', 'API_CONTRACT.md');

describe('docs/API_CONTRACT.md : opérations du Mode Club', () => {
  it('le décompte annoncé est celui de contractClub.ts', () => {
    const line = readFileSync(DOC, 'utf8')
      .split('\n')
      .find(l => l.includes('`src/shared/api/contractClub.ts`'));
    expect(line).toBeDefined();
    expect(line).toMatch(new RegExp(`\\| ${Object.keys(clubOperations).length} opérations`));
  });
});
