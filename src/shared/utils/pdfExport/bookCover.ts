/**
 * BPM - Escrime - Dossier PDF : informations de l'épreuve sur la page de garde (date, lieu,
 * organisateur, horaires d'appel, de scratch et de début), sans rendu ni accès au poste.
 * Licensed under GPL-3.0
 */

import type { Competition } from '../../types';
import { formatDay, formatTime } from '../localeFormat';
import { pdfT } from './core';
import type { BookCoverLine } from './bookToc';

export type BookCoverSource = Partial<
  Pick<
    Competition,
    'date' | 'location' | 'organizer' | 'checkInTime' | 'scratchTime' | 'startTime' | 'settings'
  >
>;

/** Heure « HH:MM » : horaire de l'épreuve (settings.schedule), sinon champ daté hérité */
const timeOf = (hhmm: string | undefined, legacy: unknown): string => {
  if (hhmm?.trim()) return hhmm.trim();
  if (!legacy) return '';
  const d = new Date(legacy as string);
  return Number.isNaN(d.getTime()) ? '' : formatTime(d, { hour: '2-digit', minute: '2-digit' });
};

/** Lignes de la page de garde ; les informations absentes sont omises */
export function bookCoverLines(c: BookCoverSource | undefined): BookCoverLine[] {
  if (!c) return [];
  const schedule = c.settings?.schedule;
  const day = formatDay(c.date, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const lines: [string, string][] = [
    [pdfT('col_date', 'Date'), day ? day.charAt(0).toUpperCase() + day.slice(1) : ''],
    [pdfT('book_location', 'Lieu'), c.location?.trim() ?? ''],
    [pdfT('book_organizer', 'Organisateur'), c.organizer?.trim() ?? ''],
    [pdfT('book_checkin_time', "Heure d'appel"), timeOf(schedule?.checkIn, c.checkInTime)],
    [pdfT('book_scratch_time', 'Heure de scratch'), timeOf(schedule?.scratch, c.scratchTime)],
    [pdfT('book_start_time', 'Heure de début'), timeOf(schedule?.start, c.startTime)],
  ];
  return lines.filter(([, value]) => value).map(([label, value]) => ({ label, value }));
}
