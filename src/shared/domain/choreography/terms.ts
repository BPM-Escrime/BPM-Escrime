/**
 * BPM - Escrime - Vocabulaire du club (docs/adr/0027 § 3, § 5 et § 6) : termes proposés à la
 * saisie, niveau par défaut d'une technique, lecture d'OptionsMouvements.csv. Règles pures.
 * Licensed under GPL-3.0
 */
import type { TechniqueLevel } from './choreography.types';
import type { GestureTuning } from './gestures';

/** Colonnes d'OptionsMouvements.csv : main, déplacement, zone */
export const TERM_KINDS = ['technique', 'footwork', 'zone'] as const;
export type TermKind = (typeof TERM_KINDS)[number];

export interface ChoreographyTerm {
  kind: TermKind;
  label: string;
  /** Niveau par défaut, techniques seulement */
  level?: TechniqueLevel;
  /** Geste réglé, techniques et déplacements (docs/adr/0123) */
  gesture?: GestureTuning;
}

export const MAX_TERMS = 1000;
export const MAX_TERM_LENGTH = 200;

const clean = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, MAX_TERM_LENGTH);
const key = (t: ChoreographyTerm): string => `${t.kind}:${clean(t.label).toLocaleLowerCase()}`;

/** Libellés nettoyés, vides et doublons retirés ; niveau gardé pour les seules techniques */
export function normalizeTerms(terms: readonly ChoreographyTerm[]): ChoreographyTerm[] {
  const seen = new Set<string>();
  const out: ChoreographyTerm[] = [];
  for (const term of terms) {
    const label = clean(term.label);
    if (!label || seen.has(key(term))) continue;
    seen.add(key(term));
    out.push({
      kind: term.kind,
      label,
      ...(term.kind === 'technique' && term.level && { level: term.level }),
      ...(term.kind !== 'zone' && term.gesture && { gesture: term.gesture }),
    });
  }
  return out;
}

/** OptionsMouvements.csv : « Main;Deplacement;Zone », première ligne = en-tête */
export function parseOptionsCsv(text: string): ChoreographyTerm[] {
  const [header = '', ...rows] = text.replace('\uFEFF', '').split('\n');
  const columns = header.split(';').map(c => clean(c).toLocaleLowerCase());
  if (columns[0] !== 'main' || columns[1] !== 'deplacement' || columns[2] !== 'zone') {
    throw new Error('Fichier non reconnu : en-tête « Main;Deplacement;Zone » attendu');
  }
  const terms = rows.flatMap(row => {
    const cells = row.split(';');
    return TERM_KINDS.map((kind, i) => ({ kind, label: cells[i] ?? '' }));
  });
  return normalizeTerms(terms);
}

/** Ajoute les termes absents ; les termes présents (et leur niveau) ne changent pas */
export function mergeTerms(
  current: readonly ChoreographyTerm[],
  added: readonly ChoreographyTerm[]
): ChoreographyTerm[] {
  return normalizeTerms([...current, ...added]);
}

/** Niveau par défaut d'une technique saisie ; `undefined` : aucun */
export function defaultLevel(
  terms: readonly ChoreographyTerm[],
  technique: string
): TechniqueLevel | undefined {
  const wanted = key({ kind: 'technique', label: technique });
  return terms.find(t => t.kind === 'technique' && key(t) === wanted)?.level;
}
