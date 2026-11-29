/**
 * BPM - Escrime - Clés i18n inutilisées (#2219) : les locales de l'écran sont embarquées entières
 * (budget du bundle) ; une clé de fr.json sans référence dans src/ est retirée avec
 * `npm run find:unused-i18n -- --write`.
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';

interface Tokens {
  tokens: Set<string>;
  prefixes: Set<string>;
  literals: Set<string>;
}
const script = require('../../../scripts/find-unused-i18n.js') as {
  analyse: () => { frFlat: Record<string, string>; unused: string[] };
  collectTokens: (text: string, withPrefixes?: boolean) => Tokens;
  findUnused: (fr: Record<string, string>, tokens: Tokens) => string[];
  removeKeys: (obj: Record<string, unknown>, keys: string[]) => Record<string, unknown>;
};

const unusedIn = (keys: string[], code: string): string[] =>
  script.findUnused(Object.fromEntries(keys.map(k => [k, 'x'])), script.collectTokens(code));

describe('find-unused-i18n : détection', () => {
  it('une clé citée dans un appel t() est gardée, les autres sont signalées', () => {
    expect(unusedIn(['a.used', 'a.dead'], "t('a.used')")).toEqual(['a.dead']);
  });

  it('pluriel : le jeton sans _one / _other garde les deux formes', () => {
    expect(unusedIn(['a.n_one', 'a.n_other', 'a.m_one'], "t('a.n', { count })")).toEqual([
      'a.m_one',
    ]);
  });

  it('un nom terminé par _two n’est pas pris pour un pluriel', () => {
    expect(unusedIn(['pdf.team_min_two'], "pdfT('team_min_two', 'x')")).toEqual([]);
  });

  it('préfixe dynamique : gabarit et concaténation gardent toute la famille', () => {
    const keys = ['s.status.a', 's.status.b', 's.tab_x', 's.other'];
    const code = "t(`s.status.${v}`); t('s.tab_' + id);";
    expect(unusedIn(keys, code)).toEqual(['s.other']);
  });

  it('un préfixe sans point (a${x}) ne garde rien', () => {
    expect(unusedIn(['a.b'], 'const k = `a${x}`;')).toEqual(['a.b']);
  });

  it('chemin cité comme base (const base = "a.b") garde son sous-arbre', () => {
    expect(unusedIn(['a.b.c', 'a.z'], "const base = 'a.b';")).toEqual(['a.z']);
  });

  it('errors : code du catalogue en clé d’objet ou en chaîne', () => {
    const code = 'const e = { port_in_use: 1 };';
    expect(unusedIn(['errors.port_in_use', 'errors.gone'], code)).toEqual(['errors.gone']);
  });

  it('les préfixes ne sont pas relevés dans les fichiers du process principal', () => {
    expect(script.collectTokens('`settings.${k}`', false).prefixes.size).toBe(0);
  });

  it('removeKeys retire les feuilles et les objets devenus vides', () => {
    const tree = { a: { x: '1', y: '2' }, b: { z: '3' }, c: '4' };
    expect(script.removeKeys(tree, ['a.x', 'b.z'])).toEqual({ a: { y: '2' }, c: '4' });
  });
});

describe('locales : pas de clé inutilisée', () => {
  it('fr.json n’a aucune clé sans référence dans src/', () => {
    // Échec : `npm run find:unused-i18n` liste les clés, `-- --write` les retire des 10 locales
    expect(script.analyse().unused).toEqual([]);
  }, 30_000);
});
