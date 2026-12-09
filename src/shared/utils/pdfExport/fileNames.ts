/**
 * BPM - Escrime - Noms des PDF exportés (#2601)
 * Nom explicite : document, poule / tour / taille du tableau, épreuve, groupe. Plus de nom
 * générique (« tableau-elimination.pdf ») : plusieurs exports se distinguent dans un dossier.
 * Licensed under GPL-3.0
 */
import { pdfT } from './core';

/** Morceau de nom : caractères interdits retirés, espaces en tirets, accents conservés */
export function fileNamePart(part: string): string {
  return part
    .replace(/[\\/:*?"<>|]/g, ' ')
    .split('')
    .map(c => (c.charCodeAt(0) < 32 ? ' ' : c))
    .join('')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-{2,}/g, '-');
}

/**
 * Nom de fichier PDF : morceaux non vides joints par « _ », 120 caractères au plus, `.pdf`.
 * Ex. `pdfFileName(['Poules', 'Tour 1', 'Épée Dames M20'])` → `Poules_Tour-1_Épée-Dames-M20.pdf`
 */
export function pdfFileName(parts: ReadonlyArray<string | null | undefined>): string {
  const base = parts
    .map(p => fileNamePart(p ?? ''))
    .filter(Boolean)
    .join('_')
    .slice(0, 120)
    .replace(/[-_]+$/, '');
  return `${base || 'BPM-Escrime'}.pdf`;
}

/** Tours du tableau en abrégé, du plus grand au plus petit : « T16-T8 » ; un seul : « T16 » */
export function roundsPart(rounds: Iterable<number>): string {
  const sorted = [...new Set(rounds)].sort((a, b) => b - a);
  if (sorted.length === 0) return '';
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  // Tours consécutifs (T32, T16, T8) : bornes ; sinon la liste
  const consecutive = sorted.every((r, i) => i === 0 || sorted[i - 1] === r * 2);
  if (sorted.length > 2 && consecutive) return `T${first}-T${last}`;
  return sorted.map(r => `T${r}`).join('-');
}

/**
 * Nom du PDF des poules (#1413, #2601) : « Poules_Tour-1_<épreuve>.pdf » ; une seule poule :
 * « Poule-3_Tour-1_<épreuve>.pdf » ; une partie des poules (#2603) : « Poules-1-2-4_Tour-1_… »
 */
export function allPoolsFileName(
  competitionName?: string,
  round?: number,
  pools?: ReadonlyArray<{ number: number }>,
  /** Nombre de poules du tour : au-dessous, les numéros choisis entrent dans le nom */
  total?: number
): string {
  const numbers = [...(pools ?? [])].map(p => p.number).sort((a, b) => a - b);
  const what =
    numbers.length === 1
      ? pdfT('pool_n', 'Poule {{n}}', { n: numbers[0] })
      : total && numbers.length > 1 && numbers.length < total && numbers.length <= 8
        ? `${pdfT('pools_file', 'Poules')} ${numbers.join('-')}`
        : pdfT('pools_file', 'Poules');
  return pdfFileName([
    what,
    round ? pdfT('round_n', 'Tour {{n}}', { n: round }) : null,
    competitionName || pdfT('competition_file', 'Épreuve'),
  ]);
}
