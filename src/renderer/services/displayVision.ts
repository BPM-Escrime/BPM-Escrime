/**
 * BPM - Escrime - Affichage adapté (#2472) : vision des couleurs et contraste.
 * Attributs data-color-vision et data-contrast sur <html> (vision.css), persistés en local.
 * Mode daltonien : vert → bleu, rouge → orange pour les côtés des tireurs, comme sur les
 * pages distantes (`?cb=1`). Contraste élevé : même rendu que la préférence système
 * `prefers-contrast: more`.
 * Licensed under GPL-3.0
 */

export const COLOR_VISION_STORAGE_KEY = 'bellepoule-color-vision';
export const COLOR_VISIONS = ['standard', 'colorblind'] as const;
export type ColorVision = (typeof COLOR_VISIONS)[number];

export const CONTRAST_STORAGE_KEY = 'bellepoule-contrast';
export const CONTRASTS = ['system', 'more'] as const;
export type Contrast = (typeof CONTRASTS)[number];

export function normalizeColorVision(value: unknown): ColorVision {
  return (COLOR_VISIONS as readonly unknown[]).includes(value)
    ? (value as ColorVision)
    : 'standard';
}

export function normalizeContrast(value: unknown): Contrast {
  return (CONTRASTS as readonly unknown[]).includes(value) ? (value as Contrast) : 'system';
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* stockage indisponible : réglage limité à la session */
  }
}

export const loadColorVision = (): ColorVision =>
  normalizeColorVision(read(COLOR_VISION_STORAGE_KEY));

export const loadContrast = (): Contrast => normalizeContrast(read(CONTRAST_STORAGE_KEY));

export function applyColorVision(
  value: ColorVision,
  root: HTMLElement = document.documentElement
): void {
  root.setAttribute('data-color-vision', value);
}

export function applyContrast(value: Contrast, root: HTMLElement = document.documentElement): void {
  root.setAttribute('data-contrast', value);
}

export function saveColorVision(value: ColorVision): void {
  applyColorVision(value);
  write(COLOR_VISION_STORAGE_KEY, value);
}

export function saveContrast(value: Contrast): void {
  applyContrast(value);
  write(CONTRAST_STORAGE_KEY, value);
}
