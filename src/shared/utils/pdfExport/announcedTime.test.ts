/**
 * BPM - Escrime - Date et heure annoncées sur les feuilles (#2702, docs/adr/0079 §9) :
 * jj/mm/aaaa et HH:MM en heure locale, tronqués à la minute, sans « ≈ ».
 * Licensed under GPL-3.0
 */
import { describe, it, expect } from 'vitest';
import { announcedDateLabel, announcedTimeLabel } from './announcedTime';

// Instant bâti en heure locale : le test ne dépend pas du fuseau de la machine
const iso = (y: number, mo: number, d: number, h: number, mi: number, s = 0) =>
  new Date(y, mo - 1, d, h, mi, s).toISOString();

describe('date et heure annoncées', () => {
  it('jj/mm/aaaa et HH:MM en heure locale', () => {
    const at = iso(2026, 1, 5, 9, 5);
    expect(announcedDateLabel(at)).toBe('05/01/2026');
    expect(announcedTimeLabel(at)).toBe('09:05');
  });

  it('tronquée à la minute, sans « ≈ »', () => {
    const at = iso(2026, 12, 15, 10, 29, 59);
    expect(announcedTimeLabel(at)).toBe('10:29');
    expect(announcedTimeLabel(at)).not.toContain('≈');
  });

  it('absente ou illisible : vide (case blanche)', () => {
    for (const v of [null, undefined, '', 'pas une date']) {
      expect(announcedDateLabel(v)).toBe('');
      expect(announcedTimeLabel(v)).toBe('');
    }
  });
});
