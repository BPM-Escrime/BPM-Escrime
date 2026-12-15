/**
 * BPM - Escrime - Date et heure annoncées imprimées sur les feuilles (#2702, docs/adr/0079 §9,
 * docs/adr/0064). L'heure vient de la dernière version publiée du plan de la journée : jj/mm/aaaa
 * et HH:MM en heure locale, à la minute, sans « ≈ » (c'est une annonce, pas une estimation).
 * Une valeur absente ou illisible donne une chaîne vide : la case reste blanche.
 * Licensed under GPL-3.0
 */

const two = (n: number): string => String(n).padStart(2, '0');

const dateOf = (iso: string | null | undefined): Date | null => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Date annoncée, `jj/mm/aaaa` en heure locale ; vide sans heure annoncée */
export function announcedDateLabel(iso: string | null | undefined): string {
  const d = dateOf(iso);
  return d ? `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}` : '';
}

/** Heure annoncée, `HH:MM` en heure locale (tronquée à la minute) ; vide sans heure annoncée */
export function announcedTimeLabel(iso: string | null | undefined): string {
  const d = dateOf(iso);
  return d ? `${two(d.getHours())}:${two(d.getMinutes())}` : '';
}
