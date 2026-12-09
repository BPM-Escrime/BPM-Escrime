/**
 * BPM - Escrime - Noms des fichiers enregistrés (#2635)
 * Un seul assainisseur pour tout ce que le logiciel propose d'enregistrer : épreuve, exports,
 * PDF, sauvegardes. Convention `<Document>_<Précision>_<Épreuve>.<ext>` (#2601), nom valide
 * sous Windows, macOS et Linux quel que soit le titre de l'épreuve.
 * Pur : ni Node, ni DOM.
 * Licensed under GPL-3.0
 */

export interface FileNameOptions {
  /** Lettres latines sans accent, chiffres, `.`, `-`, `_` : fichiers envoyés sur un serveur (GREG, FTP) */
  ascii?: boolean;
}

export interface ExportFileNameOptions extends FileNameOptions {
  /** Nom si tous les morceaux sont vides après assainissement */
  fallback?: string;
}

/** Base : 120 caractères au plus ; nom complet : 255 octets UTF-8 (ext4 compte en octets) */
export const MAX_BASE_CHARS = 120;
export const MAX_NAME_BYTES = 255;

const DEFAULT_FALLBACK = 'BPM-Escrime';

/** Interdits sous Windows (et `/` partout) */
const FORBIDDEN = /[<>:"/\\|?*]/g;
/** Invisibles : espaces de largeur nulle, marques et forçages de sens d'écriture, BOM */
const INVISIBLE = /[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
/** Noms de périphériques réservés par Windows, avec ou sans extension */
const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³])$/i;
/** Lettres que la décomposition Unicode ne ramène pas à l'ASCII */
const LIGATURES: Record<string, string> = {
  Æ: 'AE',
  æ: 'ae',
  Œ: 'OE',
  œ: 'oe',
  ß: 'ss',
  Ø: 'O',
  ø: 'o',
  Ł: 'L',
  ł: 'l',
  Đ: 'D',
  đ: 'd',
  Þ: 'Th',
  þ: 'th',
};

/** Caractères de contrôle (0–31, 127) → espace */
const withoutControls = (s: string): string =>
  s.replace(/[\s\S]/g, c => {
    const code = c.charCodeAt(0);
    return code < 32 || code === 127 ? ' ' : c;
  });

/** Pas de point, d'espace, de tiret ni de soulignement en tête ou en fin */
const trimEdges = (s: string): string => s.replace(/^[\s._-]+|[\s._-]+$/g, '');

const toAscii = (s: string): string =>
  s
    .replace(/[ÆæŒœßØøŁłĐđÞþ]/g, c => LIGATURES[c] ?? c)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9._\s-]/g, ' ');

/**
 * Morceau de nom de fichier : caractères interdits, de contrôle et invisibles retirés,
 * espaces en tirets, accents conservés (NFC) sauf avec `ascii`.
 */
export function fileNamePart(text: unknown, options: FileNameOptions = {}): string {
  if (text === null || text === undefined) return '';
  let s = withoutControls(String(text).normalize('NFC'))
    .replace(INVISIBLE, '')
    .replace(FORBIDDEN, ' ');
  if (options.ascii) s = toAscii(s);
  s = s.replace(/\s+/g, '-').replace(/-{2,}/g, '-').replace(/_{2,}/g, '_');
  return trimEdges(s);
}

const utf8Length = (s: string): number => new TextEncoder().encode(s).length;

/** Coupe sur des points de code, jamais au milieu d'une paire de substitution */
function truncate(base: string, maxChars: number, maxBytes: number): string {
  const chars = Array.from(base).slice(0, maxChars);
  while (chars.length > 0 && utf8Length(chars.join('')) > maxBytes) chars.pop();
  return chars.join('');
}

/** `CON`, `nul.tar` … → `CON_`, `nul_.tar` */
function avoidReserved(base: string): string {
  const stem = base.split('.')[0];
  return RESERVED.test(stem) ? `${stem}_${base.slice(stem.length)}` : base;
}

/**
 * Nom de fichier proposé : morceaux non vides assainis, joints par `_`, puis l'extension.
 * Ex. `exportFileName(['Résultats', 'Épée Dames M20'], 'fff')` → `Résultats_Épée-Dames-M20.fff`
 */
export function exportFileName(
  parts: ReadonlyArray<string | number | null | undefined>,
  extension: string,
  options: ExportFileNameOptions = {}
): string {
  const ext = fileNamePart(extension, { ascii: true }).replace(/\./g, '');
  const suffix = ext ? `.${ext}` : '';
  const budget = MAX_NAME_BYTES - utf8Length(suffix) - 1; // `_` possible des noms réservés
  const build = (pieces: ReadonlyArray<unknown>) =>
    trimEdges(
      truncate(
        pieces
          .map(p => fileNamePart(p, options))
          .filter(Boolean)
          .join('_'),
        MAX_BASE_CHARS,
        budget
      )
    );
  const base = build(parts) || build([options.fallback ?? DEFAULT_FALLBACK]) || DEFAULT_FALLBACK;
  return `${avoidReserved(base)}${suffix}`;
}

/** Horodatage pour un nom de fichier, heure locale, sans `:` : `2026-12-09-14-05` */
export function fileTimestamp(date: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}-${p(date.getMinutes())}`;
}

/** Date locale pour un nom de fichier : `2026-12-09` */
export function fileDate(date: Date = new Date()): string {
  return fileTimestamp(date).slice(0, 10);
}
