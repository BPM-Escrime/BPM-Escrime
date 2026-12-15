/**
 * Parité des rôles système (ADR-0054 § 2) : pour chaque opération du contrat et chaque rôle, le
 * droit exigé par les permissions (ET des exigences, OU des groupes) est accordé si et seulement
 * si l'ancien droit (ADR-0029, ROLE_RIGHTS) l'est. Les exceptions sont listées, pas tolérées.
 */
import { describe, expect, it } from 'vitest';
import { contract } from './contract';
import { LEGACY_RIGHTS } from './contractLegacy';
import { operationPermissions } from './contractDef';
import {
  LEGACY_RIGHT_PERMISSIONS,
  ROLE_RIGHTS,
  SYSTEM_ROLE_PERMISSIONS,
  type StationRole,
} from '../domain/stations/roles';

const ROLES = Object.keys(SYSTEM_ROLE_PERMISSIONS) as StationRole[];

/** Exigences satisfaites par les permissions d'un rôle (ET des exigences, OU des groupes) */
const newAllowed = (role: StationRole, op: keyof typeof contract): boolean => {
  const held = SYSTEM_ROLE_PERMISSIONS[role];
  return (contract[op].permissions as readonly (string | readonly string[])[]).every(r =>
    Array.isArray(r) ? r.some(p => held.has(p as never)) : held.has(r as never)
  );
};

describe('parité des rôles système avec l’ancienne matrice (ADR-0054 § 2)', () => {
  it('chaque opération a une décision identique par rôle', () => {
    const ecarts: string[] = [];
    for (const op of Object.keys(contract) as (keyof typeof contract)[]) {
      const legacy = LEGACY_RIGHTS[op as string];
      for (const role of ROLES) {
        const before = ROLE_RIGHTS[role].has(legacy as never);
        const after = newAllowed(role, op);
        if (before !== after) ecarts.push(`${role} ${String(op)} (${legacy})`);
      }
    }
    expect(ecarts).toEqual([]);
  });

  it('chaque permission déclarée appartient à l’ancien droit de l’opération (table § 1)', () => {
    const hors: string[] = [];
    for (const op of Object.keys(contract) as (keyof typeof contract)[]) {
      const legacy = LEGACY_RIGHTS[op as string] as keyof typeof LEGACY_RIGHT_PERMISSIONS;
      for (const p of operationPermissions(contract[op] as never)) {
        if (!(LEGACY_RIGHT_PERMISSIONS[legacy] as readonly string[]).includes(p))
          hors.push(`${String(op)} ${p}`);
      }
    }
    expect(hors).toEqual([]);
  });
});
