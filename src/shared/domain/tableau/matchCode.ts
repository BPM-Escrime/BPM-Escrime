/**
 * BPM - Escrime - Code court d'un match de tableau (#2476)
 * Lettre du tour + rang du match dans le tour, de haut en bas : F, D1, Q3, H5, S12, T30 ; tableau
 * de 128 et plus : taille + M (`128M1`). Tableaux de classement : lettre de suite EnGarde collée
 * devant (`BF`, `CD1`, `B128M5`), dans l'ordre de l'export XML (docs/adr/0046) : chaque tableau
 * suivi de ceux de ses perdants, du plus grand tour au plus petit. La suite principale (`A`) est
 * omise. Les lettres découlent de la structure prévue (taille, barrages, « toutes les places »,
 * `placesUpTo`), pas des tableaux déjà créés : un code ne change ni à la saisie d'un résultat, ni
 * à la création d'un tableau de classement, ni au placement d'un exempt. Unique dans un tableau
 * d'une épreuve. Pur : ni heure ni hasard.
 * Licensed under GPL-3.0
 */
import {
  consolationBracketId,
  consolationFirstPlace,
  consolationTableauSize,
  drawsPlace,
} from './tableauCalculations';
import { deriveFirstRound, type ConsolationBracket, type TableauMatch } from './tableauTypes';

/** Lettres de tour, par taille du tableau (finale = tableau de 2) */
const ROUND_LETTERS: Readonly<Record<number, string>> = {
  2: 'F',
  4: 'D',
  8: 'Q',
  16: 'H',
  32: 'S',
  64: 'T',
};

/** Code du tour d'un tableau de `size` tireurs : F, D, Q, H, S, T ; 128 et plus : `128M` */
export const roundCode = (size: number): string => ROUND_LETTERS[size] ?? `${size}M`;

/**
 * Code d'un match : `suite` (vide pour le tableau principal), tour, rang (position + 1). La
 * finale n'a pas de rang.
 */
export function matchCode(suite: string, size: number, position: number): string {
  return size === 2 ? `${suite}F` : `${suite}${roundCode(size)}${position + 1}`;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Lettre de la suite n (A… Z, puis AA, AB…), comme l'export XML */
export const suiteLetter = (n: number): string =>
  n < 26 ? LETTERS[n] : suiteLetter(Math.floor(n / 26) - 1) + LETTERS[n % 26];

/**
 * Saisie normalisée : majuscules, sans espaces, points, tirets ni soulignés (`c.d1` → `CD1`,
 * `128m1` → `128M1`)
 */
export const normalizeMatchCode = (input: string): string =>
  input.toUpperCase().replace(/[\s.\-_]/g, '');

/** Code bien formé (après normalisation) : suite facultative, puis F, D1…T32 ou 128M1 */
const CODE_PATTERN = /^([A-Z]{1,2})?(F|[DQHST][1-9]\d*|[1-9]\d*M[1-9]\d*)$/;
export const isWellFormedMatchCode = (code: string): boolean => CODE_PATTERN.test(code);

/** Réglages qui fixent la structure prévue des tableaux de classement (formule) */
export interface MatchCodeOptions {
  /** « Toutes les places » : tableaux de classement */
  allPlaces?: boolean;
  /** Dernière place tirée ; absente : toutes (docs/adr/0046) */
  placesUpTo?: number;
}

/** Suffixe de la suite « petite finale » d'un tableau dans la table des lettres */
const THIRD = '#3';

/**
 * Lettres des suites de l'individuel, dans l'ordre de l'export XML (individualBracket +
 * layoutSuites) : suite principale, puis pour chaque tableau, du barrage à la demi-finale, la
 * suite de ses perdants (tableau de classement, ou petite finale à la demi-finale). Clés :
 * identifiant du tableau (`main`, `cons-16`…), et `<id>#3` pour sa petite finale.
 */
export function individualSuiteLetters(
  main: readonly TableauMatch[],
  options: MatchCodeOptions = {}
): Map<string, string> {
  const letters = new Map<string, string>();
  let next = 0;
  const take = (key: string) => letters.set(key, suiteLetter(next++));
  const draws = (firstPlace: number) =>
    !!options.allPlaces && drawsPlace(firstPlace, options.placesUpTo);

  /** Tableau de classement à `entrants` tireurs (tableau de taille consolationTableauSize) */
  const visit = (id: string, firstPlace: number, entrants: number) => {
    take(id);
    const size = consolationTableauSize(entrants);
    for (let r = size; r >= 4; r /= 2) {
      if (r === 4) {
        take(id + THIRD);
        continue;
      }
      const losers = r === size ? entrants - size / 2 : r / 2;
      const fp = consolationFirstPlace(firstPlace, r);
      if (losers > 0 && draws(fp)) visit(consolationBracketId(id, r), fp, losers);
    }
  };

  take('main');
  const size = deriveFirstRound([...main]);
  if (size < 2) return letters;
  const barrages = main.filter(m => m.round === size * 2).length;
  if (barrages > 0 && draws(size + 1))
    visit(consolationBracketId('main', size * 2), size + 1, barrages);
  for (let r = size; r >= 4; r /= 2) {
    if (r > 4) {
      const fp = consolationFirstPlace(1, r);
      if (draws(fp)) visit(consolationBracketId('main', r), fp, r / 2);
    } else if (main.some(m => m.round === 3)) take('main' + THIRD);
  }
  return letters;
}

/**
 * Codes des matchs de l'individuel, par identifiant de match : tableau principal (barrages et
 * petite finale compris) et tableaux de classement. Un tableau de classement hors de la
 * structure prévue (épreuve ancienne) reçoit les lettres suivantes, dans l'ordre de la liste.
 */
export function individualMatchCodes(
  main: readonly TableauMatch[],
  brackets: readonly Pick<ConsolationBracket, 'id' | 'matches'>[] = [],
  options: MatchCodeOptions = {}
): Map<string, string> {
  const letters = individualSuiteLetters(main, options);
  let extra = letters.size;
  const letterOf = (key: string): string => {
    let l = letters.get(key);
    if (l === undefined) {
      l = suiteLetter(extra++);
      letters.set(key, l);
    }
    return l;
  };
  const codes = new Map<string, string>();
  const add = (bracketId: string, matches: readonly TableauMatch[]) => {
    for (const m of matches) {
      if (m.round === 3) codes.set(m.id, matchCode(letterOf(bracketId + THIRD), 2, 0));
      else {
        const letter = letterOf(bracketId);
        codes.set(m.id, matchCode(letter === 'A' ? '' : letter, m.round, m.position));
      }
    }
  };
  add('main', main);
  for (const b of brackets) add(b.id, b.matches);
  return codes;
}

/** Recherche d'un match par code saisi : normalisé, insensible à la casse */
export type MatchCodeLookup<T> =
  | { kind: 'found'; code: string; item: T }
  | { kind: 'unknown'; code: string }
  | { kind: 'malformed'; code: string };

export function findByMatchCode<T>(
  input: string,
  items: Iterable<T>,
  codeOf: (item: T) => string | undefined
): MatchCodeLookup<T> {
  const code = normalizeMatchCode(input);
  if (!isWellFormedMatchCode(code)) return { kind: 'malformed', code };
  for (const item of items) if (codeOf(item) === code) return { kind: 'found', code, item };
  return { kind: 'unknown', code };
}
