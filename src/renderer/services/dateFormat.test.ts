// @vitest-environment jsdom
/**
 * Tests - format d'affichage des dates de naissance (Mode Club)
 * Licensed under GPL-3.0
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  DATE_FORMAT_STORAGE_KEY,
  dateFormatLang,
  loadDateFormat,
  normalizeDateFormat,
  saveDateFormat,
  reloadDateFormat,
} from './dateFormat';

describe('dateFormat', () => {
  beforeEach(() => {
    localStorage.clear();
    saveDateFormat('system');
  });

  it('valeur par défaut : locale du système', () => {
    expect(normalizeDateFormat(undefined)).toBe('system');
    expect(normalizeDateFormat('n_importe_quoi')).toBe('system');
    expect(loadDateFormat()).toBe('system');
    expect(dateFormatLang('system')).toBeUndefined();
  });

  it('jour/mois et mois/jour imposent une langue au champ date', () => {
    expect(dateFormatLang('dmy')).toBe('fr-FR');
    expect(dateFormatLang('mdy')).toBe('en-US');
  });

  it('persiste et relit le réglage', () => {
    saveDateFormat('mdy');
    expect(localStorage.getItem(DATE_FORMAT_STORAGE_KEY)).toBe('mdy');
    localStorage.setItem(DATE_FORMAT_STORAGE_KEY, 'dmy');
    reloadDateFormat();
    expect(loadDateFormat()).toBe('dmy');
  });
});
