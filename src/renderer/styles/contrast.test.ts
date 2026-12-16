/**
 * Contraste WCAG AA des teintes sémantiques (#1531) : texte `--*-on-soft`
 * sur fond `--*-soft` composé sur chaque surface, clair et sombre (>= 4.5:1).
 * Licensed under GPL-3.0
 */

import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (f: string) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const theme = read('theme.css');
const tokens = read('tokens.css');
const design = read('design.css');

type RGB = [number, number, number];

function decl(css: string, prop: string, from = 0): string {
  const m = new RegExp(`${prop}:\\s*([^;]+);`).exec(css.slice(from));
  if (!m) throw new Error(`variable absente : ${prop}`);
  return m[1].trim();
}

function parse(v: string): { rgb: RGB; a: number } {
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], a: 1 };
  }
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(v);
  if (!m) throw new Error(`couleur illisible : ${v}`);
  return { rgb: [+m[1], +m[2], +m[3]], a: +m[4] };
}

const luminance = ([r, g, b]: RGB) => {
  const [R, G, B] = [r, g, b].map(c => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};

const ratio = (a: RGB, b: RGB) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

function check(css: string, from: number, surfaces: string[]) {
  const rows: string[] = [];
  for (const t of ['success', 'warning', 'danger', 'info']) {
    const soft = parse(decl(css, `--${t}-soft`, from));
    const text = parse(decl(css, `--${t}-on-soft`, from)).rgb;
    for (const s of surfaces) {
      const bg = parse(s).rgb;
      const mixed = bg.map((c, i) => soft.rgb[i] * soft.a + c * (1 - soft.a)) as RGB;
      const r = ratio(text, mixed);
      if (r < 4.5) rows.push(`${t} sur ${s} : ${r.toFixed(2)}`);
    }
  }
  return rows;
}

describe('contraste AA des teintes sémantiques (#1531)', () => {
  it('thème clair', () => {
    const surfaces = [
      decl(design, '--color-bg'),
      decl(design, '--color-surface'),
      decl(design, '--color-surface-2'),
    ];
    expect(check(theme, theme.indexOf(':root'), surfaces)).toEqual([]);
  });

  it('thème sombre', () => {
    const from = tokens.indexOf('.theme-dark {');
    const surfaces = [
      decl(tokens, '--color-bg', from),
      decl(tokens, '--color-surface', from),
      decl(tokens, '--color-surface-2', from),
    ];
    expect(check(tokens, from, surfaces)).toEqual([]);
  });
});

// Jetons de texte et de bordure (RGAA 3.2 / 3.3, #2471) : texte >= 4.5:1, bordure de champ >= 3:1,
// écran et pages distantes, clair et sombre
const remote = fs.readFileSync(path.join(__dirname, '../../remote/tokens.css'), 'utf8');

function tokenRows(css: string, from: number, texts: string[], borders: string[]) {
  const surfaces = ['--color-bg', '--color-surface', '--color-surface-2'].map(s => ({
    name: s,
    rgb: parse(decl(css, s, from)).rgb,
  }));
  const rows: string[] = [];
  for (const [vars, min] of [
    [texts, 4.5],
    [borders, 3],
  ] as const) {
    for (const v of vars) {
      const fg = parse(decl(css, v, from)).rgb;
      for (const s of surfaces) {
        const r = ratio(fg, s.rgb);
        if (r < min) rows.push(`${v} sur ${s.name} : ${r.toFixed(2)}`);
      }
    }
  }
  return rows;
}

const TEXTS = ['--color-text', '--color-text-light', '--color-text-muted'];

describe('contraste des jetons de texte et de bordure (#2471)', () => {
  it('écran, thème clair', () => {
    expect(tokenRows(design, design.indexOf(':root {'), TEXTS, [])).toEqual([]);
    // Bordure de champ : déclarée dans tokens.css, mesurée sur les surfaces de design.css
    const border = parse(decl(tokens, '--color-border-input', tokens.indexOf(':root {'))).rgb;
    for (const s of ['--color-bg', '--color-surface', '--color-surface-2']) {
      expect(ratio(border, parse(decl(design, s)).rgb)).toBeGreaterThanOrEqual(3);
    }
  });

  it('écran, thème sombre', () => {
    const from = tokens.indexOf('.theme-dark {');
    expect(tokenRows(tokens, from, TEXTS, ['--color-border-input'])).toEqual([]);
  });

  it('pages distantes, clair et sombre', () => {
    expect(tokenRows(remote, remote.indexOf(':root {'), TEXTS, [])).toEqual([]);
    expect(tokenRows(remote, remote.indexOf('.theme-dark {'), TEXTS, [])).toEqual([]);
  });

  it('bandeau du champion : texte lisible sur les deux teintes du dégradé', () => {
    for (const [css, from, textFrom] of [
      [design, design.indexOf(':root {'), tokens.indexOf(':root {')],
      [tokens, tokens.indexOf('.theme-dark {'), tokens.indexOf('.theme-dark {')],
    ] as const) {
      const text = parse(decl(tokens, '--color-champion-text', textFrom)).rgb;
      const stops = decl(css, '--color-champion-bg', from).match(/#[0-9a-f]{6}/gi) ?? [];
      expect(stops.length).toBe(2);
      for (const s of stops) expect(ratio(text, parse(s).rgb)).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// Mode daltonien (#2472) : teintes douces redéfinies dans vision.css, mêmes exigences AA
describe('contraste AA des teintes du mode daltonien (#2472)', () => {
  const vision = read('vision.css');
  const CB = ":root[data-color-vision='colorblind'] body";

  function soft(from: number, surfaces: string[]) {
    const rows: string[] = [];
    for (const t of ['success', 'danger']) {
      const bg = parse(decl(vision, `--${t}-soft`, from));
      const text = parse(decl(vision, `--${t}-on-soft`, from)).rgb;
      for (const s of surfaces) {
        const base = parse(s).rgb;
        const mixed = base.map((c, i) => bg.rgb[i] * bg.a + c * (1 - bg.a)) as RGB;
        const r = ratio(text, mixed);
        if (r < 4.5) rows.push(`${t} sur ${s} : ${r.toFixed(2)}`);
      }
    }
    return rows;
  }

  it('thème clair', () => {
    const surfaces = ['--color-bg', '--color-surface', '--color-surface-2'].map(s =>
      decl(design, s)
    );
    expect(soft(vision.indexOf(`${CB} {`), surfaces)).toEqual([]);
  });

  it('thème sombre', () => {
    const from = tokens.indexOf('.theme-dark {');
    const surfaces = ['--color-bg', '--color-surface', '--color-surface-2'].map(s =>
      decl(tokens, s, from)
    );
    expect(soft(vision.indexOf(`${CB}.theme-dark {`), surfaces)).toEqual([]);
  });
});
