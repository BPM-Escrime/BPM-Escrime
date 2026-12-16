/**
 * Mode daltonien (#2472) : paires de couleurs qui portent un sens (réussite / erreur, côtés
 * des tireurs) distinguables en protanopie, deutéranopie et tritanopie.
 * Simulation de Machado, Oliveira et Fernandes (2009), sévérité 1, en RGB linéaire ;
 * écart perceptif CIEDE2000 entre les deux couleurs simulées.
 * Licensed under GPL-3.0
 */

import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

type RGB = [number, number, number];
type Deficiency = 'protan' | 'deutan' | 'tritan';
type Mat = [RGB, RGB, RGB];

const MACHADO: Record<Deficiency, Mat> = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};
const DEFICIENCIES = Object.keys(MACHADO) as Deficiency[];

const hexToLinear = (hex: string): RGB => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`couleur illisible : ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as RGB;
};

const simulate = (rgb: RGB, d?: Deficiency): RGB =>
  d
    ? (MACHADO[d].map(r =>
        Math.min(1, Math.max(0, r[0] * rgb[0] + r[1] * rgb[1] + r[2] * rgb[2]))
      ) as RGB)
    : rgb;

const toLab = ([r, g, b]: RGB): RGB => {
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
};

/** CIEDE2000 (Sharma, Wu, Dalal 2005) */
function deltaE2000([L1, a1, b1]: RGB, [L2, a2, b2]: RGB): number {
  const rad = Math.PI / 180;
  const Cbar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1 = Math.hypot(a1p, b1);
  const C2 = Math.hypot(a2p, b2);
  const hue = (x: number, y: number) => {
    if (x === 0 && y === 0) return 0;
    const h = Math.atan2(y, x) / rad;
    return h < 0 ? h + 360 : h;
  };
  const h1 = hue(a1p, b1);
  const h2 = hue(a2p, b2);
  let dh = 0;
  if (C1 * C2 !== 0) {
    dh = h2 - h1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dL = L2 - L1;
  const dC = C2 - C1;
  const dH = 2 * Math.sqrt(C1 * C2) * Math.sin((dh / 2) * rad);
  const Lb = (L1 + L2) / 2;
  const Cb = (C1 + C2) / 2;
  let hb = h1 + h2;
  if (C1 * C2 !== 0) {
    if (Math.abs(h1 - h2) > 180) hb += hb < 360 ? 360 : -360;
    hb /= 2;
  }
  const T =
    1 -
    0.17 * Math.cos((hb - 30) * rad) +
    0.24 * Math.cos(2 * hb * rad) +
    0.32 * Math.cos((3 * hb + 6) * rad) -
    0.2 * Math.cos((4 * hb - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hb - 275) / 25) ** 2));
  const RC = 2 * Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7));
  const SL = 1 + (0.015 * (Lb - 50) ** 2) / Math.sqrt(20 + (Lb - 50) ** 2);
  const SC = 1 + 0.045 * Cb;
  const SH = 1 + 0.015 * Cb * T;
  const RT = -Math.sin(2 * dTheta * rad) * RC;
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

/** Écart le plus faible entre deux couleurs, vision normale et trois déficiences */
const minDelta = (a: string, b: string): { worst: number; by: Deficiency | 'normal' } => {
  let worst = Infinity;
  let by: Deficiency | 'normal' = 'normal';
  for (const d of [undefined, ...DEFICIENCIES]) {
    const de = deltaE2000(toLab(simulate(hexToLinear(a), d)), toLab(simulate(hexToLinear(b), d)));
    if (de < worst) [worst, by] = [de, d ?? 'normal'];
  }
  return { worst, by };
};

const read = (...p: string[]) => fs.readFileSync(path.join(__dirname, ...p), 'utf8');

/** Valeur d'une variable dans le premier bloc qui commence par `selector`, var() résolus */
function token(css: string, selector: string, prop: string, defs = css): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`bloc absent : ${selector}`);
  const block = css.slice(start, css.indexOf('}', start));
  const m = new RegExp(`${prop}:\\s*([^;]+);`).exec(block);
  if (!m) throw new Error(`variable absente : ${prop} dans ${selector}`);
  const v = m[1].trim();
  const ref = /^var\((--[\w-]+)\)$/.exec(v);
  return ref ? token(defs, ':root', ref[1], defs) : v;
}

/** Écart minimal exigé : différence nette, au-delà d'une simple nuance (ΔE00 ≈ 20) */
const MIN = 20;

function failures(pairs: Array<[string, string, string]>, min = MIN): string[] {
  return pairs
    .map(([name, a, b]) => ({ name, a, b, ...minDelta(a, b) }))
    .filter(r => r.worst < min)
    .map(r => `${r.name} (${r.a} / ${r.b}) : ${r.worst.toFixed(1)} en ${r.by}`);
}

describe('mode daltonien du poste (#2472)', () => {
  const vision = read('vision.css');
  const design = read('design.css');
  const CB = ":root[data-color-vision='colorblind'] body";
  const cb = (prop: string) => token(vision, CB, prop);
  const cbDark = (prop: string) => token(vision, `${CB}.theme-dark`, prop);

  it('réussite / erreur, avertissement, côtés des tireurs : distincts dans les trois déficiences', () => {
    const warning = token(design, ':root', '--color-warning');
    expect(
      failures([
        ['réussite / erreur', cb('--cvd-positive'), cb('--cvd-negative')],
        ['réussite / avertissement', cb('--cvd-positive'), warning],
        ['texte réussite / erreur (clair)', cb('--success-on-soft'), cb('--danger-on-soft')],
        [
          'texte réussite / erreur (sombre)',
          cbDark('--success-on-soft'),
          cbDark('--danger-on-soft'),
        ],
        ['côté vert / côté rouge', cb('--cvd-side-green'), cb('--cvd-side-red')],
      ])
    ).toEqual([]);
    // Erreur / avertissement : deux alertes, toujours accompagnées d'un libellé ; écart moindre
    // admis en tritanopie (16,7, contre 11,9 avec le rouge standard)
    expect(failures([['erreur / avertissement', cb('--cvd-negative'), warning]], 15)).toEqual([]);
  });

  it('texte blanc lisible sur les fonds réussite et erreur (AA, 4,5:1)', () => {
    const lum = (hex: string) => {
      const [r, g, b] = hexToLinear(hex);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const p of ['--cvd-positive', '--cvd-negative', '--cvd-side-green']) {
      expect(1.05 / (lum(cb(p)) + 0.05), p).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('feuilles importées par les deux points d’entrée', () => {
    for (const entry of [
      ['..', 'index.tsx'],
      ['..', 'web', 'index.tsx'],
    ]) {
      const src = read(...entry);
      expect(src).toMatch(/styles\/vision\.css'/);
      expect(src).toContain('applyColorVision(loadColorVision())');
    }
  });
});

describe('mode daltonien des pages distantes (#2472)', () => {
  const remote = path.join('..', '..', 'remote');
  const tokens = read(remote, 'tokens.css');
  const t = (prop: string) => token(tokens, ':root', prop);

  it('rouge / vert des côtés : confondus sans le mode (deutéranopie)', () => {
    expect(minDelta(t('--green-500'), t('--red-500')).worst).toBeLessThan(MIN);
  });

  it('bleu / orange du mode : distincts dans les trois déficiences', () => {
    expect(
      failures([
        ['tablette (600)', t('--blue-600'), t('--tw-orange-600')],
        ['écran d’arène (500)', t('--blue-500'), t('--tw-orange-500')],
        ['kiosque (400)', t('--tw-blue-400'), t('--tw-orange-400')],
      ])
    ).toEqual([]);
  });

  it('chaque page à côtés rouge / vert déclare son mode daltonien', () => {
    for (const page of ['referee.html', 'arena.html', 'public.html', 'kiosk.html', 'pool.html']) {
      expect(read(remote, page), page).toMatch(/\.colorblind\b/);
    }
  });
});
