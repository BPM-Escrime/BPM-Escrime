/**
 * BPM - Escrime - Lecteur de fichier .chore (Éditeur Chorégraphique ASL-FFE, XML V1/V2) — pur :
 * texte → projet, sans DOM, Node ni base (docs/adr/0027 § 5, docs/adr/0089). Lecture tolérante
 * comme l'éditeur : élément absent = défaut, élément inconnu ignoré, entier invalide = 0, booléen
 * vrai pour `true`, `1`, `yes`, `oui`. Seul un XML mal formé ou hors limites est refusé.
 * Aucune donnée n'est exécutée ni résolue : pas d'entité externe, pas de DTD.
 * Licensed under GPL-3.0
 */

/** Taille maximale du texte lu (caractères) */
export const MAX_CHORE_CHARS = 4 * 1024 * 1024;
const MAX_DEPTH = 32;
const MAX_ELEMENTS = 200_000;

export interface XmlElement {
  readonly name: string;
  text: string;
  readonly children: XmlElement[];
}

export class ChoreFormatError extends Error {
  constructor(readonly reason: 'too_large' | 'malformed' | 'not_chore') {
    super(`Fichier .chore illisible : ${reason}`);
  }
}

const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** Décode les cinq entités XML et les références numériques ; le reste est conservé tel quel. */
function decodeEntities(raw: string): string {
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const c = raw[i];
    if (c !== '&') {
      out += c;
      i++;
      continue;
    }
    const end = raw.indexOf(';', i + 1);
    if (end === -1 || end - i > 10) {
      out += c;
      i++;
      continue;
    }
    const ref = raw.slice(i + 1, end);
    let decoded: string | undefined = NAMED[ref];
    if (decoded === undefined && ref[0] === '#') {
      const hex = ref[1] === 'x' || ref[1] === 'X';
      const n = Number.parseInt(ref.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (Number.isInteger(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)) {
        decoded = String.fromCodePoint(n);
      }
    }
    if (decoded === undefined) {
      out += c;
      i++;
    } else {
      out += decoded;
      i = end + 1;
    }
  }
  return out;
}

function isNameChar(c: string): boolean {
  return !(c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '/' || c === '>');
}

/** Arbre d'éléments d'un XML 1.0 ; attributs ignorés (le format n'en porte pas). */
export function parseXmlTree(source: string): XmlElement {
  if (source.length > MAX_CHORE_CHARS) throw new ChoreFormatError('too_large');
  const text = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source;
  const stack: XmlElement[] = [];
  let root: XmlElement | null = null;
  let count = 0;
  let i = 0;
  const bad = (): never => {
    throw new ChoreFormatError('malformed');
  };
  while (i < text.length) {
    const lt = text.indexOf('<', i);
    const chunk = text.slice(i, lt === -1 ? text.length : lt);
    if (stack.length > 0) stack[stack.length - 1].text += decodeEntities(chunk);
    else if (chunk.trim() !== '') bad();
    if (lt === -1) break;
    i = lt;
    if (text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4);
      if (end === -1) bad();
      i = end + 3;
    } else if (text.startsWith('<![CDATA[', i)) {
      const end = text.indexOf(']]>', i + 9);
      if (end === -1 || stack.length === 0) bad();
      stack[stack.length - 1].text += text.slice(i + 9, end);
      i = end + 3;
    } else if (text.startsWith('<?', i)) {
      const end = text.indexOf('?>', i + 2);
      if (end === -1) bad();
      i = end + 2;
    } else if (text.startsWith('<!', i)) {
      // DTD / entités personnalisées : jamais lues (pas d'expansion), refus net
      bad();
    } else if (text.startsWith('</', i)) {
      const end = text.indexOf('>', i + 2);
      if (end === -1) bad();
      const name = text.slice(i + 2, end).trim();
      const open = stack.pop();
      if (!open || open.name !== name) bad();
      i = end + 1;
    } else {
      let j = i + 1;
      while (j < text.length && isNameChar(text[j])) j++;
      const name = text.slice(i + 1, j);
      if (name === '') bad();
      // fin de la balise, en sautant les valeurs d'attributs entre guillemets
      let quote = '';
      let k = j;
      for (; k < text.length; k++) {
        const c = text[k];
        if (quote) {
          if (c === quote) quote = '';
        } else if (c === '"' || c === "'") quote = c;
        else if (c === '>') break;
      }
      if (k >= text.length) bad();
      const selfClosing = text[k - 1] === '/' && !quote;
      if (++count > MAX_ELEMENTS) throw new ChoreFormatError('too_large');
      const el: XmlElement = { name, text: '', children: [] };
      if (stack.length > 0) stack[stack.length - 1].children.push(el);
      else if (root) bad();
      else root = el;
      if (!selfClosing) {
        stack.push(el);
        if (stack.length > MAX_DEPTH) throw new ChoreFormatError('too_large');
      }
      i = k + 1;
    }
  }
  if (!root || stack.length > 0) bad();
  return root as XmlElement;
}

const child = (el: XmlElement, name: string): XmlElement | undefined =>
  el.children.find(c => c.name === name);
const textOf = (el: XmlElement, name: string): string => (child(el, name)?.text ?? '').trim();
const kids = (el: XmlElement, name: string): XmlElement[] => child(el, name)?.children ?? [];

export function readBool(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'yes' || v === 'oui';
}

export function readInt(raw: string): number {
  const n = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(n) ? n : 0;
}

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

/** Catégorie du .chore : valeur de l'éditeur, dérivée du nombre de combattants */
export type ChoreCategory = 'none' | 'kata' | 'duel' | 'battle' | 'ensemble';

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

/** Catégorie de l'éditeur : 1 → kata, 2 → duel, 3 et + → bataille ou ensemble (IsMouvementEnsemble) */
export function choreCategoryOf(fighters: number, ensemble: boolean): ChoreCategory {
  if (fighters <= 0) return 'none';
  if (fighters === 1) return 'kata';
  if (fighters === 2) return 'duel';
  return ensemble ? 'ensemble' : 'battle';
}

export function parseChoreFile(source: string): ChoreProject {
  const root = parseXmlTree(source);
  if (root.name !== 'ProjetChoregraphique') throw new ChoreFormatError('not_chore');
  const fighters: ChoreFighter[] = kids(root, 'ListeCombattants')
    .filter(c => c.name === 'Combattant')
    .map(c => ({
      id: readInt(textOf(c, 'ID')),
      lastName: textOf(c, 'Nom'),
      firstName: textOf(c, 'Prenom'),
      license: textOf(c, 'NumeroLicence'),
      captain: readBool(textOf(c, 'Capitaine')),
    }));
  const phrases: ChorePhrase[] = kids(root, 'ChoregraphieSections')
    .filter(p => p.name === 'PhraseDArmes')
    .map(p => ({
      number: readInt(textOf(p, 'Numero')),
      actions: kids(p, 'ListeActions').filter(a => a.name === 'Action').length,
    }))
    .sort((a, b) => a.number - b.number);
  const ensemble = readBool(textOf(root, 'IsMouvementEnsemble'));
  return {
    title: textOf(root, 'Titre'),
    club: textOf(root, 'NomDuClub'),
    intrigue: textOf(root, 'Intrigue'),
    declaredDurationMs: parseChoreDuration(textOf(root, 'Duree')),
    declaredOppositionMs: parseChoreDuration(textOf(root, 'DureeOposition')),
    ensemble,
    category: choreCategoryOf(fighters.length, ensemble),
    fighters,
    phrases,
  };
}
