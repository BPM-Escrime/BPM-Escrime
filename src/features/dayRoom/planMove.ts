/**
 * BPM - Escrime - Onglet Salle, vue Plan : géométrie d'un déplacement de bloc (#2702, docs/adr/0078 §4)
 * Fonctions pures : pistes consécutives à partir de la piste visée, heure « HH:MM » du jour du bloc.
 * Licensed under GPL-3.0
 */

/**
 * Pistes d'un bloc déplacé : `count` pistes consécutives, la piste saisie (`grabbedIndex`, rang
 * parmi les pistes du bloc) tombant sur `target` ; bornées à la salle (1 à `stripCount`).
 */
export function moveStrips(
  count: number,
  grabbedIndex: number,
  target: number,
  stripCount: number
): number[] {
  const n = Math.max(1, count);
  const max = Math.max(1, stripCount - n + 1);
  const first = Math.min(Math.max(Math.round(target) - Math.max(0, grabbedIndex), 1), max);
  return Array.from({ length: n }, (_, i) => first + i);
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** « HH:MM » (24 h, heure locale) d'un instant ISO */
export function localHhmm(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Instant ISO de « HH:MM » le jour (local) de `baseIso` ; null si l'heure est invalide */
export function isoAtLocalTime(baseIso: string, hhmm: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  const d = new Date(baseIso);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return d.toISOString();
}

/** Arrondit un instant (ms) à la minute */
export const roundToMinute = (ms: number): number => Math.round(ms / 60_000) * 60_000;
