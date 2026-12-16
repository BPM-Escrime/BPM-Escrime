// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import {
  COLOR_VISION_STORAGE_KEY,
  CONTRAST_STORAGE_KEY,
  applyColorVision,
  applyContrast,
  loadColorVision,
  loadContrast,
  normalizeColorVision,
  normalizeContrast,
  saveColorVision,
  saveContrast,
} from './displayVision';
import { parseSettingsImport } from './settingsTransfer';

describe('affichage adapté : vision des couleurs et contraste (#2472)', () => {
  const root = document.documentElement;

  beforeEach(() => {
    localStorage.clear();
    root.removeAttribute('data-color-vision');
    root.removeAttribute('data-contrast');
  });

  it('valeurs admises uniquement ; standard et système par défaut', () => {
    expect(normalizeColorVision('colorblind')).toBe('colorblind');
    expect(normalizeColorVision('protanopia')).toBe('standard');
    expect(normalizeColorVision(null)).toBe('standard');
    expect(normalizeContrast('more')).toBe('more');
    expect(normalizeContrast('max')).toBe('system');
    expect(loadColorVision()).toBe('standard');
    expect(loadContrast()).toBe('system');
  });

  it('enregistrement : attributs appliqués et relus au démarrage', () => {
    saveColorVision('colorblind');
    saveContrast('more');
    expect(localStorage.getItem(COLOR_VISION_STORAGE_KEY)).toBe('colorblind');
    expect(localStorage.getItem(CONTRAST_STORAGE_KEY)).toBe('more');
    expect(root.getAttribute('data-color-vision')).toBe('colorblind');
    expect(root.getAttribute('data-contrast')).toBe('more');
    root.removeAttribute('data-color-vision');
    root.removeAttribute('data-contrast');
    applyColorVision(loadColorVision());
    applyContrast(loadContrast());
    expect(root.getAttribute('data-color-vision')).toBe('colorblind');
    expect(root.getAttribute('data-contrast')).toBe('more');
  });

  it('export des paramètres : réglages transférés, valeur inconnue refusée', () => {
    const file = (v: string) =>
      JSON.stringify({
        format: 'bellepoule-settings',
        version: 1,
        exportedAt: '2026-12-16',
        settings: { [COLOR_VISION_STORAGE_KEY]: v, [CONTRAST_STORAGE_KEY]: 'more' },
      });
    expect(parseSettingsImport(file('colorblind'))).toEqual({
      [COLOR_VISION_STORAGE_KEY]: 'colorblind',
      [CONTRAST_STORAGE_KEY]: 'more',
    });
    expect(parseSettingsImport(file('rouge'))).toEqual({ [CONTRAST_STORAGE_KEY]: 'more' });
  });
});
