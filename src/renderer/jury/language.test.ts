/**
 * Langue de la page du juré : celle du navigateur (docs/adr/0098 § 6).
 */
import { describe, it, expect } from 'vitest';
import { applyBrowserLanguage } from './language';

const store = (initial?: string) => {
  const map = new Map<string, string>(initial ? [['bellepoule-language', initial]] : []);
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
};

describe('applyBrowserLanguage', () => {
  it('première visite : langue du navigateur', () => {
    const s = store();
    applyBrowserLanguage(s, ['de-DE', 'en']);
    expect(s.map.get('bellepoule-language')).toBe('de');
  });

  it('choix déjà fait : conservé', () => {
    const s = store('en');
    applyBrowserLanguage(s, ['de-DE']);
    expect(s.map.get('bellepoule-language')).toBe('en');
  });

  it('stockage indisponible : sans erreur', () => {
    expect(() =>
      applyBrowserLanguage(
        {
          getItem: () => {
            throw new Error('refusé');
          },
          setItem: () => undefined,
        },
        ['fr']
      )
    ).not.toThrow();
  });
});
