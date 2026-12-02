/**
 * Sorties du contrat (docs/adr/0008, amendée le 2026-12-02) : une sortie `z.custom<T>()` n'est
 * permise qu'aux fonctions du poste (docs/adr/0022), jamais servies sur le réseau.
 */
import { describe, expect, it } from 'vitest';
import { contract, type OperationName } from './contract';
import { STATION_PERMISSIONS } from './contractDef';

const isCustom = (schema: unknown): boolean =>
  (schema as { _zod?: { def?: { type?: string } } })?._zod?.def?.type === 'custom';

const ops = Object.keys(contract) as OperationName[];

describe('sorties z.custom (ADR-0008 amendée)', () => {
  it('seules les fonctions du poste rendent z.custom<T>()', () => {
    expect(isCustom(contract.archiveClubSession.output)).toBe(true);
    const outside = ops.filter(
      n => isCustom(contract[n].output) && !STATION_PERMISSIONS.has(contract[n].permission)
    );
    expect(outside).toEqual([]);
  });

  it('archiveClubSession / unarchiveClubSession : commandes club:write (docs/adr/0056)', () => {
    for (const n of ['archiveClubSession', 'unarchiveClubSession'] as const) {
      expect(contract[n]).toMatchObject({ kind: 'command', permission: 'club:write' });
      expect(STATION_PERMISSIONS.has(contract[n].permission)).toBe(true);
    }
  });
});
