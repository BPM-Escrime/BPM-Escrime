import { describe, expect, it } from 'vitest';
import {
  fencersMatchingName,
  fencersWithLicense,
  normalizeLicense,
  normalizePersonName,
} from './memberCheckIn';

describe('memberCheckIn (docs/adr/0051)', () => {
  it('normalise la licence : espaces retirés, majuscules', () => {
    expect(normalizeLicense(' 12 34 ab ')).toBe('1234AB');
    expect(normalizeLicense(123)).toBe('123');
    expect(normalizeLicense('  ')).toBeNull();
    expect(normalizeLicense(undefined)).toBeNull();
  });

  it('retrouve le tireur par la licence normalisée', () => {
    const fencers = [{ id: 'a', license: '12 34ab' }, { id: 'b', license: '999' }, { id: 'c' }];
    expect(fencersWithLicense(fencers, '1234AB').map(f => f.id)).toEqual(['a']);
    expect(fencersWithLicense(fencers, '')).toEqual([]);
    expect(fencersWithLicense(fencers, '000')).toEqual([]);
  });

  it('compare les noms sans accents ni casse', () => {
    expect(normalizePersonName("  Éloïse  D'Artagnan ")).toBe('eloise d artagnan');
  });

  it('candidats par nom : nom et prénom, prénom facultatif', () => {
    const fencers = [
      { id: 'a', lastName: 'Dupont', firstName: 'Léa' },
      { id: 'b', lastName: 'DUPONT', firstName: 'Paul' },
      { id: 'c', lastName: 'Martin', firstName: 'Léa' },
    ];
    expect(fencersMatchingName(fencers, 'dupont', 'lea').map(f => f.id)).toEqual(['a']);
    expect(fencersMatchingName(fencers, 'Dupont', '').map(f => f.id)).toEqual(['a', 'b']);
    expect(fencersMatchingName(fencers, '', 'Léa')).toEqual([]);
  });
});
