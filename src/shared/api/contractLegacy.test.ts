/**
 * Correspondance avec les anciens droits (docs/adr/0054 § 1) : chaque opération du contrat a
 * son ancien droit, et aucune entrée ne reste orpheline.
 */
import { describe, expect, it } from 'vitest';
import { contract } from './contract';
import { LEGACY_RIGHTS } from './contractLegacy';

describe('correspondance des anciens droits (ADR-0054 § 1)', () => {
  it('chaque opération du contrat a son ancien droit, et seulement celles-là', () => {
    expect(Object.keys(LEGACY_RIGHTS).sort()).toEqual(Object.keys(contract).sort());
  });
});
