/**
 * BPM - Escrime - Format d'affichage des dates de naissance (Mode Club) : locale du système
 * ou jour/mois/année, mois/jour/année. Persisté en local, comme le format des heures.
 * Le champ natif type="date" suit l'attribut lang : on le pilote par là.
 * Licensed under GPL-3.0
 */
import { useSyncExternalStore } from 'react';

export const DATE_FORMAT_STORAGE_KEY = 'bellepoule-date-format';
export const DATE_FORMATS = ['system', 'dmy', 'mdy'] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

/** Langue BCP 47 passée à l'attribut lang du champ date ; undefined = locale du système. */
const DATE_FORMAT_LANG: Record<DateFormat, string | undefined> = {
  system: undefined,
  dmy: 'fr-FR',
  mdy: 'en-US',
};

export function normalizeDateFormat(value: unknown): DateFormat {
  return value === 'dmy' || value === 'mdy' ? value : 'system';
}

export function dateFormatLang(format: DateFormat): string | undefined {
  return DATE_FORMAT_LANG[format];
}

export function loadDateFormat(): DateFormat {
  try {
    return normalizeDateFormat(localStorage.getItem(DATE_FORMAT_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

let current: DateFormat | null = null;
const listeners = new Set<() => void>();

function getDateFormat(): DateFormat {
  if (current === null) current = loadDateFormat();
  return current;
}

export function saveDateFormat(format: DateFormat): void {
  current = format;
  try {
    localStorage.setItem(DATE_FORMAT_STORAGE_KEY, format);
  } catch {
    /* stockage indisponible : réglage limité à la session */
  }
  listeners.forEach(l => l());
}

/** Relit le stockage (import de réglages). */
export function reloadDateFormat(): void {
  current = loadDateFormat();
  listeners.forEach(l => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDateFormat(): DateFormat {
  return useSyncExternalStore(subscribe, getDateFormat, () => 'system');
}
