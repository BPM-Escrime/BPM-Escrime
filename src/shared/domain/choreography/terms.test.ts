/** Vocabulaire du club (docs/adr/0027 § 5 et § 6) */
import { describe, expect, it } from 'vitest';
import { defaultLevel, mergeTerms, normalizeTerms, parseOptionsCsv } from './terms';

describe('vocabulaire', () => {
  it('lit les trois colonnes du CSV, sans vides ni doublons', () => {
    const csv = '\uFEFFMain;Deplacement;Zone\r\n;;\r\nEstoc;Appel;Zone 1\r\nestoc;;\r\n';
    expect(parseOptionsCsv(csv)).toEqual([
      { kind: 'technique', label: 'Estoc' },
      { kind: 'footwork', label: 'Appel' },
      { kind: 'zone', label: 'Zone 1' },
    ]);
    expect(() => parseOptionsCsv('a;b;c')).toThrow('en-tête');
  });

  it('fusion : le niveau déjà saisi reste', () => {
    const merged = mergeTerms(
      [{ kind: 'technique', label: 'Estoc', level: 'advanced' }],
      [
        { kind: 'technique', label: 'ESTOC' },
        { kind: 'technique', label: 'Coulé' },
      ]
    );
    expect(merged).toHaveLength(2);
    expect(defaultLevel(merged, ' estoc ')).toBe('advanced');
    expect(defaultLevel(merged, 'Coulé')).toBeUndefined();
  });

  it('niveau refusé hors des techniques', () => {
    expect(normalizeTerms([{ kind: 'zone', label: 'Tête', level: 'simple' }])).toEqual([
      { kind: 'zone', label: 'Tête' },
    ]);
  });
});
