/**
 * BPM - Escrime - Couleur d'en-tête lisible (RGAA 3.2, #2471)
 * La couleur d'une épreuve (choisie librement) sert de fond à l'en-tête, en texte blanc :
 * une teinte claire (cyan, jaune…) le rendait illisible (2:1). La couleur est assombrie
 * jusqu'à ce que le blanc, et les textes blancs translucides de l'en-tête, atteignent 4,5:1.
 * Licensed under GPL-3.0
 */

type RGB = [number, number, number];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

const parse = (hex: string): RGB | null => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map(c => c + c).join('') : m[1];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const toHex = (c: RGB) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');

/** Mélange : `a` pondéré par `w` (0..1), `b` par 1 - w */
const mix = (a: RGB, b: RGB, w: number): RGB => a.map((v, i) => v * w + b[i] * (1 - w)) as RGB;

const luminance = (c: RGB) => {
  const [r, g, b] = c.map(v => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrastRatio = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Opacités de l'en-tête (design.css) : reflet clair du dégradé, pastilles, textes secondaires */
const SHEEN = 0.04;
const PILL_BG = 0.12;
const SOFT_TEXT = 0.9;

/** Pire cas de l'en-tête sur le fond `base` : blanc, puis blanc translucide, sur un voile */
export function headerContrast(base: RGB): number {
  const bg = mix(WHITE, base, SHEEN);
  return Math.min(
    contrastRatio(WHITE, mix(WHITE, bg, PILL_BG)),
    // Texte secondaire translucide posé sur un voile (compteurs de l'en-tête)
    contrastRatio(mix(WHITE, mix(WHITE, bg, PILL_BG), SOFT_TEXT), mix(WHITE, bg, PILL_BG))
  );
}

/**
 * Couleur d'en-tête lisible : la couleur de l'épreuve, assombrie par pas de 5 % vers le noir
 * jusqu'à 4,5:1 dans le pire cas. Couleur absente ou illisible : renvoyée telle quelle.
 */
export function readableHeaderColor(color: string | undefined, min = 4.5): string | undefined {
  const rgb = color ? parse(color) : null;
  if (!rgb) return color;
  if (headerContrast(rgb) >= min) return color;
  // Contrôle sur la couleur arrondie (hexadécimal) réellement appliquée
  for (let k = 1; k <= 20; k++) {
    const hex = toHex(mix(BLACK, rgb, k * 0.05));
    if (headerContrast(parse(hex)!) >= min) return hex;
  }
  return '#000000';
}
