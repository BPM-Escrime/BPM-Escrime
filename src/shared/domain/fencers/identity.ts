/**
 * BPM - Escrime - Normalisation d'un nom pour la comparaison (#1880, RGPD #1882, docs/adr/0051)
 * Source unique : dédoublonnage (shared/utils/personIdentity) et pointage par nom.
 * Licensed under GPL-3.0
 */

/** Minuscules sans accents ni espaces superflus */
export function normalizeIdentity(text: unknown): string {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
