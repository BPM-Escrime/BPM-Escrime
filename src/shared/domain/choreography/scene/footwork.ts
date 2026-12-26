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

/** Paramètres d'un geste (ADR-0123) : hauteur, côté (+ gauche), sens (+ direct), amplitude avant */
export interface FootworkParams {
  height: number;
  side: number;
  sense: number;
  amplitude: number;
  stride: number;
}

export interface FootworkGesture {
  /** Identifiant stable : plusieurs libellés partagent un geste et ne diffèrent que de réglage */
  id: string;
  params: FootworkParams;
  keys: readonly FootworkKey[];
  /** Temps écrits par un club ou le poste (et non un geste repris) */
  composed?: boolean;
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

const params = (p: Partial<FootworkParams>): FootworkParams => ({
  height: 0,
  side: 0,
  sense: 0,
  amplitude: 0,
  stride: GUARD_STRIDE,
  ...p,
});

/** Trois temps : départ en garde, milieu, arrivée en garde, ailleurs */
function travel(id: string, given: Partial<FootworkParams>): FootworkGesture {
  const p = params(given);
  return {
    id,
    params: p,
    keys: [
      key(0),
      key(0.5, p.amplitude / 2, p.side / 2, p.sense / 2, p.height, p.stride),
      key(1, p.amplitude, p.side, p.sense),
    ],
  };
}

/** Aller et retour : le combattant revient à son départ (esquive, fente, appel) */
function reach(id: string, given: Partial<FootworkParams>): FootworkGesture {
  const p = params(given);
  return {
    id,
    params: p,
    keys: [key(0), key(0.5, p.amplitude, p.side, p.sense, p.height, p.stride), key(1)],
  };
}

const LABELS: Readonly<Record<string, FootworkGesture>> = {
  Appel: reach('stamp', { height: 4 }),
  Balestra: travel('jump', { amplitude: 70, height: 20 }),
  'Bond arrière': travel('jump', { amplitude: -90, height: 25 }),
  'Bond avant': travel('jump', { amplitude: 90, height: 25 }),
  'Bond en croissant de lune': travel('jump', { amplitude: 90, side: 90, sense: 90, height: 40 }),
  Butterfly: travel('butterfly', { amplitude: 100, sense: 360, height: 60 }),
  'Contre Volte arrière': travel('volte', { amplitude: -60, sense: -360 }),
  'Contre Volte avant': travel('volte', { amplitude: 60, sense: -360 }),
  'Demi fente': reach('lunge', { amplitude: 15, height: -10, stride: 90 }),
  'Déplacement en croisant arrière': travel('cross', { amplitude: -60, side: 30, stride: 20 }),
  'Déplacement en croisant de face': travel('cross', { amplitude: 60, side: 30, stride: 20 }),
  'Double inquartata': reach('inquartata', { side: -80, sense: 180 }),
  Esquive: reach('evade', { side: 35, height: -10 }),
  'Esquive arrière': reach('evade', { amplitude: -40 }),
  'Esquive latérale': reach('evade', { side: 60 }),
  'Esquive partielle de la jambe': reach('evade', { height: 5, stride: 20 }),
  "Esquive partielle vers l'arrière": reach('evade', { amplitude: -20 }),
  'Esquive partielle vers le bas': reach('evade', { height: -35 }),
  'Esquive sautée': reach('evade', { height: 35 }),
  Fente: reach('lunge', { amplitude: 35, height: -20, stride: 130 }),
  'Feuille morte': reach('fallingLeaf', { sense: 180, height: -60 }),
  'Glissade avant': travel('slide', { amplitude: 80, height: -25, stride: 110 }),
  'Glissement arrière': travel('step', { amplitude: -35 }),
  'Glissement avant': travel('step', { amplitude: 35 }),
  'Grand recul': travel('step', { amplitude: -150 }),
  'Grande avancée': travel('step', { amplitude: 150 }),
  'Grande avancée marquée': travel('step', { amplitude: 150, height: 12, stride: 70 }),
  Inquartata: reach('inquartata', { side: -60, sense: 90 }),
  'Pas chassé': travel('chasse', { amplitude: 60, height: 6, stride: 15 }),
  'Pas croisé arrière': travel('pass', { amplitude: -50, stride: 10 }),
  'Pas croisé avant': travel('pass', { amplitude: 50, stride: 10 }),
  'Retrait sur la jambe arrière': reach('rearLegWithdraw', {
    amplitude: -30,
    height: -8,
    stride: 20,
  }),
  Roue: travel('cartwheel', { side: 160, height: 30, stride: 70 }),
  Roulade: travel('roll', { amplitude: 140, height: -65, stride: 20 }),
  'Saut du Croissant de lune': travel('jump', { amplitude: 60, side: 60, sense: 180, height: 50 }),
  'Saut en Pleine Lune': travel('jump', { amplitude: 60, sense: 360, height: 55 }),
  Volte: travel('volte', { sense: 360 }),
  'Volte arrière': travel('volte', { amplitude: -60, sense: 360 }),
  'Volte avant': travel('volte', { amplitude: 60, sense: 360 }),
  'Volte sautée arrière': travel('volte', { amplitude: -70, sense: 360, height: 35 }),
  // Actions de jambe du modèle FFE d’escrime artistique
  Marche: travel('step', { amplitude: 40 }),
  'Demi-Marche': travel('step', { amplitude: 20 }),
  Retraite: travel('step', { amplitude: -40 }),
  'Demi-Retraite': travel('step', { amplitude: -20 }),
  'Déplacement latéral interne': travel('step', { side: 40 }),
  'Déplacement latéral externe': travel('step', { side: -40 }),
  'Passe avant': travel('pass', { amplitude: 60, stride: 10 }),
  'Demi-Passe avant': travel('pass', { amplitude: 30, stride: 10 }),
  'Passe arrière': travel('pass', { amplitude: -60, stride: 10 }),
  'Demi-Passe arrière': travel('pass', { amplitude: -30, stride: 10 }),
  'Changement de garde avant': travel('guardChange', { amplitude: 60, stride: 10 }),
  'Changement de garde arrière': travel('guardChange', { amplitude: -60, stride: 10 }),
  'Redoublement de fente': reach('lunge', { amplitude: 90, height: -20, stride: 130 }),
  "Retour en garde vers l'avant": travel('recover', { amplitude: 30 }),
  "Retour en garde vers l'arrière": travel('recover', { amplitude: -30 }),
  Flèche: travel('fleche', { amplitude: 150, height: 15, stride: 40 }),
  'Contre-Volte avant': travel('volte', { amplitude: 60, sense: -360 }),
  'Contre-Volte arrière': travel('volte', { amplitude: -60, sense: -360 }),
  'Demi-Volte avant interne': travel('volte', { amplitude: 30, sense: 180 }),
  'Quart de Volte avant interne': travel('volte', { amplitude: 15, sense: 90 }),
  'Demi-Volte avant externe': travel('volte', { amplitude: 30, sense: -180 }),
  'Quart de Volte avant externe': travel('volte', { amplitude: 15, sense: -90 }),
  'Demi-Volte arrière interne': travel('volte', { amplitude: -30, sense: 180 }),
  'Quart de Volte arrière interne': travel('volte', { amplitude: -15, sense: 90 }),
  'Demi-Volte arrière externe': travel('volte', { amplitude: -30, sense: -180 }),
  'Quart de Volte arrière externe': travel('volte', { amplitude: -15, sense: -90 }),
  'Appel de pied avant': reach('stamp', { height: 4 }),
  'Appel de pied arrière': reach('stamp', { height: 4, amplitude: -5 }),
  'Fente inversée': reach('lunge', { amplitude: -35, height: -20, stride: 130 }),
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
