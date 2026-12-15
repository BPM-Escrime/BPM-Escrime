/**
 * Sorties du contrat (docs/adr/0008, amendée le 2026-12-02) : une sortie `z.custom<T>()` n'est
 * permise qu'aux fonctions du poste (docs/adr/0022), jamais servies sur le réseau.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { contract, type OperationName } from './contract';
import { STATION_PERMISSIONS, operationPermissions } from './contractDef';

const isCustom = (schema: unknown): boolean =>
  (schema as { _zod?: { def?: { type?: string } } })?._zod?.def?.type === 'custom';

const ops = Object.keys(contract) as OperationName[];

describe('sorties z.custom (ADR-0008 amendée)', () => {
  it('seules les fonctions du poste rendent z.custom<T>()', () => {
    expect(isCustom(contract.archiveClubSession.output)).toBe(true);
    const outside = ops.filter(
      n =>
        isCustom(contract[n].output) &&
        // Comptes et rôles : station:manage_accounts, fonctions du poste servies à qui la détient
        !operationPermissions(contract[n]).every(
          p => STATION_PERMISSIONS.has(p) || p === 'station:manage_accounts'
        )
    );
    expect(outside).toEqual([]);
  });

  it('archiveClubSession / unarchiveClubSession : commandes club:write (docs/adr/0057)', () => {
    for (const n of ['archiveClubSession', 'unarchiveClubSession'] as const) {
      expect(contract[n]).toMatchObject({ kind: 'command', permissions: ['club:write'] });
      expect(operationPermissions(contract[n]).every(p => STATION_PERMISSIONS.has(p))).toBe(true);
    }
  });

  it('archiveClubSession / unarchiveClubSession : T est un type nommé de src/shared/types', () => {
    const src = readFileSync(join(__dirname, 'contractClub.ts'), 'utf8');
    const fromTypes = new Set(
      [...src.matchAll(/import type \{([^}]*)\} from '\.\.\/types\/[^']+';/g)].flatMap(m =>
        m[1]
          .split(',')
          .map(x => x.trim())
          .filter(Boolean)
      )
    );
    for (const n of ['archiveClubSession', 'unarchiveClubSession']) {
      const block = src.slice(src.indexOf(`  ${n}: command(`));
      const t = /output: z\.custom<(\w+)/.exec(block)?.[1];
      expect(t).toBe('ClubSession');
      expect(fromTypes.has(t as string)).toBe(true);
    }
  });
});
