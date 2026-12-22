/**
 * docs/API_CONTRACT.md liste les opérations du poste dans une section à part (docs/adr/0022) :
 * le décompte annoncé pour le serveur distant suit le contrat, et les commandes de piste y figurent.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { remoteOperations } from './contractRemote';

const DOC = join(__dirname, '..', '..', '..', 'docs', 'API_CONTRACT.md');
const line = () =>
  readFileSync(DOC, 'utf8')
    .split('\n')
    .find(l => l.includes('`src/shared/api/contractRemote.ts`')) ?? '';

describe('docs/API_CONTRACT.md : opérations du serveur distant', () => {
  it('le décompte annoncé est celui de contractRemote.ts', () => {
    expect(line()).toMatch(new RegExp(`\\| ${Object.keys(remoteOperations).length} opérations`));
  });

  it('l’inversion rouge/vert d’une piste est listée', () => {
    expect(line()).toContain('`toggleArenaSwap`');
  });
});
