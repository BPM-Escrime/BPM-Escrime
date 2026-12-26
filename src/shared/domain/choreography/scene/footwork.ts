/**
 * BPM - Escrime - Déplacements en données (docs/adr/0123 § « Gestes en données ») : identifiant
 * stable, temps relatifs au corps (bassin et rotation), et table libellé ASL → geste.
 * Licensed under GPL-3.0
 */

/** Position du bassin à l'instant `at` (0 à 1) du geste, relative à son départ */
export interface FootworkKey {
  at: number;
  /** cm vers l'avant et vers la gauche, repère du combattant au départ du geste */
  ahead: number;
  left: number;
  /** Rotation du corps en degrés, sens direct */
  turn: number;
  /** cm au-dessus (saut) ou au-dessous (flexion) de la garde */
  lift: number;
  /** cm d'écart entre les pieds, sur l'axe avant-arrière */
  stride: number;
}

export interface FootworkGesture {
  id: string;
  keys: readonly FootworkKey[];
}

export const GUARD_STRIDE = 60;

const key = (
  at: number,
  ahead = 0,
  left = 0,
  turn = 0,
  lift = 0,
  stride = GUARD_STRIDE
): FootworkKey => ({ at, ahead, left, turn, lift, stride });

/** Trois temps : départ en garde, milieu, arrivée en garde */
const move = (
  id: string,
  ahead: number,
  left = 0,
  turn = 0,
  mid: { lift?: number; stride?: number } = {}
): FootworkGesture => ({
  id,
  keys: [
    key(0),
    key(0.5, ahead / 2, left / 2, turn / 2, mid.lift ?? 0, mid.stride ?? GUARD_STRIDE),
    key(1, ahead, left, turn),
  ],
});

/** Aller et retour : le combattant revient à son départ (esquive, fente, appel) */
const reach = (
  id: string,
  mid: { ahead?: number; left?: number; lift?: number; stride?: number; turn?: number }
): FootworkGesture => ({
  id,
  keys: [
    key(0),
    key(
      0.5,
      mid.ahead ?? 0,
      mid.left ?? 0,
      mid.turn ?? 0,
      mid.lift ?? 0,
      mid.stride ?? GUARD_STRIDE
    ),
    key(1),
  ],
});

const LABELS: Readonly<Record<string, FootworkGesture>> = {
  Appel: reach('stamp', { lift: 4 }),
  Balestra: move('balestra', 70, 0, 0, { lift: 20 }),
  'Bond arrière': move('jumpBack', -90, 0, 0, { lift: 25 }),
  'Bond avant': move('jumpForward', 90, 0, 0, { lift: 25 }),
  'Bond en croissant de lune': move('crescentLeap', 90, 90, 90, { lift: 40 }),
  Butterfly: move('butterfly', 100, 0, 360, { lift: 60 }),
  'Contre Volte arrière': move('counterVolteBack', -60, 0, -360),
  'Contre Volte avant': move('counterVolte', 60, 0, -360),
  'Demi fente': reach('halfLunge', { ahead: 30, lift: -10, stride: 90 }),
  'Déplacement en croisant arrière': move('crossBack', -60, 30, 0, { stride: 20 }),
  'Déplacement en croisant de face': move('crossForward', 60, 30, 0, { stride: 20 }),
  'Double inquartata': reach('doubleInquartata', { left: -80, turn: 180 }),
  Esquive: reach('evade', { left: 35, lift: -10 }),
  'Esquive arrière': reach('evadeBack', { ahead: -40 }),
  'Esquive latérale': reach('evadeSide', { left: 60 }),
  'Esquive partielle de la jambe': reach('evadeLeg', { lift: 5, stride: 20 }),
  "Esquive partielle vers l'arrière": reach('leanBack', { ahead: -20 }),
  'Esquive partielle vers le bas': reach('duck', { lift: -35 }),
  'Esquive sautée': reach('evadeJump', { lift: 35 }),
  Fente: reach('lunge', { ahead: 60, lift: -20, stride: 130 }),
  'Feuille morte': reach('fallingLeaf', { lift: -60, turn: 180 }),
  'Glissade avant': move('slideForward', 80, 0, 0, { lift: -25, stride: 110 }),
  'Glissement arrière': move('glideBack', -35),
  'Glissement avant': move('glideForward', 35),
  'Grand recul': move('longRetreat', -150),
  'Grande avancée': move('longAdvance', 150),
  'Grande avancée marquée': move('markedAdvance', 150, 0, 0, { lift: 12, stride: 90 }),
  Inquartata: reach('inquartata', { left: -60, turn: 90 }),
  'Pas chassé': move('crossStep', 60, 0, 0, { lift: 6, stride: 15 }),
  'Pas croisé arrière': move('passBack', -50, 0, 0, { stride: 10 }),
  'Pas croisé avant': move('passForward', 50, 0, 0, { stride: 10 }),
  'Retrait sur la jambe arrière': reach('rearLegWithdraw', { ahead: -30, lift: -8, stride: 20 }),
  Roue: move('cartwheel', 0, 160, 0, { lift: 30, stride: 110 }),
  Roulade: move('roll', 140, 0, 0, { lift: -70, stride: 20 }),
  'Saut du Croissant de lune': move('crescentJump', 60, 60, 180, { lift: 50 }),
  'Saut en Pleine Lune': move('fullMoonJump', 60, 0, 360, { lift: 55 }),
  Volte: move('volte', 0, 0, 360),
  'Volte arrière': move('volteBack', -60, 0, 360),
  'Volte avant': move('volteForward', 60, 0, 360),
  'Volte sautée arrière': move('jumpVolteBack', -70, 0, 360, { lift: 35 }),
};

const normalize = (label: string): string => label.replace(/\s+/g, ' ').trim().toLocaleLowerCase();
const INDEX = new Map(Object.entries(LABELS).map(([l, g]) => [normalize(l), g]));

/** Geste d'un libellé de déplacement ; `undefined` : sans geste, jamais un geste voisin */
export function footworkGesture(label: string): FootworkGesture | undefined {
  return INDEX.get(normalize(label));
}

/** Bassin à l'instant `t` (0 à 1) : interpolation linéaire entre les deux temps encadrants */
export function footworkAt(gesture: FootworkGesture, t: number): FootworkKey {
  const at = Math.max(0, Math.min(1, t));
  const next = gesture.keys.findIndex(k => k.at >= at);
  const b = gesture.keys[next];
  const a = gesture.keys[Math.max(0, next - 1)];
  const k = b.at === a.at ? 1 : (at - a.at) / (b.at - a.at);
  const mix = (x: number, y: number): number => x + (y - x) * k;
  return {
    at,
    ahead: mix(a.ahead, b.ahead),
    left: mix(a.left, b.left),
    turn: mix(a.turn, b.turn),
    lift: mix(a.lift, b.lift),
    stride: mix(a.stride, b.stride),
  };
}
