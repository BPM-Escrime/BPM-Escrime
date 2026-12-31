/**
 * BPM - Escrime - Lecteur de fichier .chore (Éditeur Chorégraphique ASL-FFE, XML V1/V2) — pur :
 * texte → projet, sans DOM, Node ni base (docs/adr/0027 § 5, docs/adr/0089). Lecture tolérante
 * comme l'éditeur : élément absent = défaut, élément inconnu ignoré, entier invalide = 0, booléen
 * vrai pour `true`, `1`, `yes`, `oui`. Seul un XML mal formé ou hors limites est refusé.
 * L'analyse XML et ses limites sont dans `choreXml.ts` ; le projet est la projection du document
 * lu par `readChoreography` (docs/adr/0125 § 8).
 * Aucune donnée n'est exécutée ni résolue : pas d'entité externe, pas de DTD.
 * Licensed under GPL-3.0
 */

import { readNumberedChoreography } from './choreDocument';
import type { Choreography } from './choreography.types';
import { choreCategoryOf, type ChoreCategory } from './choreXml';

export {
  choreCategoryOf,
  ChoreFormatError,
  MAX_CHORE_CHARS,
  parseXmlTree,
  readBool,
  readInt,
  type ChoreCategory,
  type XmlElement,
} from './choreXml';

/**
 * Durée déclarée : `03m:45s`, `3m45s`, `03:45`, `250s`, `250`. Null si vide, nulle ou illisible
 * (l'éditeur ne valide pas la saisie : `00m:00s` est la valeur par défaut, donc « non déclarée »).
 */
export function parseChoreDuration(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  if (s === '') return null;
  const parts: Array<{ n: number; unit: string }> = [];
  let digits = '';
  for (const c of s) {
    if (c >= '0' && c <= '9') {
      digits += c;
    } else if (c === 'm' || c === 's' || c === ':') {
      if (digits !== '') {
        parts.push({ n: Number(digits), unit: c });
        digits = '';
      }
    } else if (c !== ' ') {
      return null;
    }
  }
  if (digits !== '') parts.push({ n: Number(digits), unit: '' });
  let seconds: number;
  if (parts.length === 1) seconds = parts[0].unit === 'm' ? parts[0].n * 60 : parts[0].n;
  else if (parts.length === 2) seconds = parts[0].n * 60 + parts[1].n;
  else return null;
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 24 * 3600) return null;
  return seconds * 1000;
}

export interface ChoreFighter {
  readonly id: number;
  readonly lastName: string;
  readonly firstName: string;
  /** Numéro de licence FFE, vide si non renseigné */
  readonly license: string;
  readonly captain: boolean;
}

export interface ChorePhrase {
  readonly number: number;
  readonly actions: number;
}

export interface ChoreProject {
  readonly title: string;
  readonly club: string;
  readonly intrigue: string;
  readonly declaredDurationMs: number | null;
  readonly declaredOppositionMs: number | null;
  readonly ensemble: boolean;
  readonly category: ChoreCategory;
  readonly fighters: readonly ChoreFighter[];
  readonly phrases: readonly ChorePhrase[];
}

export function parseChoreFile(source: string): ChoreProject {
  return readChoreFile(source).project;
}

/** Projet et document d'une seule lecture : le document porte Kata, difficultés et programmes */
export function readChoreFile(source: string): { project: ChoreProject; document: Choreography } {
  const { choreography: doc, sequenceNumbers } = readNumberedChoreography(source);
  const project: ChoreProject = {
    title: doc.title,
    club: doc.club,
    intrigue: doc.plot,
    declaredDurationMs: parseChoreDuration(doc.duration),
    declaredOppositionMs: parseChoreDuration(doc.opposition),
    ensemble: doc.ensemble,
    category: choreCategoryOf(doc.fighters.length, doc.ensemble),
    fighters: doc.fighters.map(({ id, lastName, firstName, license, captain }) => ({
      id,
      lastName,
      firstName,
      license,
      captain,
    })),
    phrases: doc.sequences.map((s, i) => ({
      number: sequenceNumbers[i],
      actions: s.actions.length,
    })),
  };
  return { project, document: doc };
}
