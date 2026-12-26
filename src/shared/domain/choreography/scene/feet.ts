/**
 * BPM - Escrime - Appuis d'un déplacement (docs/adr/0123) : quel pied part, lequel reste, lequel
 * passe devant. Écarts à la garde, relatifs au bassin : nuls au début et à la fin du geste.
 * Licensed under GPL-3.0
 */
import { GUARD_STRIDE, type FootworkGesture, type FootworkKey } from './footwork';

export interface FootOffset {
  ahead: number;
  left: number;
  up: number;
}

export interface Feet {
  right: FootOffset;
  left: FootOffset;
}

/** `step` : pied de tête puis l'autre ; `pass` : le pied arrière passe devant (ou l'inverse) */
type Pattern = 'step' | 'pass' | 'jump' | 'lunge' | 'stamp' | 'turn';

const PATTERNS: Readonly<Record<string, Pattern>> = {
  step: 'step',
  slide: 'step',
  recover: 'step',
  chasse: 'step',
  pass: 'pass',
  cross: 'pass',
  guardChange: 'pass',
  fleche: 'pass',
  jump: 'jump',
  lunge: 'lunge',
  stamp: 'stamp',
  volte: 'turn',
};

const clamp = (x: number): number => Math.max(0, Math.min(1, x));
const smooth = (x: number): number => clamp(x) * clamp(x) * (3 - 2 * clamp(x));
/** Arc d'un pied levé pendant sa course, au sol avant et après */
const arc = (x: number, height: number): number => height * Math.sin(Math.PI * clamp(x));

const offset = (ahead = 0, left = 0, up = 0): FootOffset => ({ ahead, left, up });

/** Écart avant d'un pied en garde : droit devant, gauche derrière */
const GUARD = GUARD_STRIDE / 2;
/** Jusqu'où le pied qui passe dépasse le bassin */
const CROSS = 45;

/**
 * Appuis entre deux temps `a` et `b`, à la fraction `u` : `ahead` et `left` sont le trajet du
 * bassin. Aller et retour (fente, appel) : un seul trajet, du départ au départ.
 */
function pattern(kind: Pattern, a: FootworkKey, b: FootworkKey, u: number): Feet {
  const ahead = b.ahead - a.ahead;
  const side = b.left - a.left;
  const feet: Feet = { right: offset(), left: offset() };
  if (kind === 'step') {
    if (!ahead && !side) return feet;
    // On part du pied du côté où l'on va
    const rightLeads = ahead ? ahead > 0 : side < 0;
    const lead = rightLeads ? feet.right : feet.left;
    const trail = rightLeads ? feet.left : feet.right;
    const first = smooth(u / 0.55) - u;
    const second = smooth((u - 0.45) / 0.55) - u;
    Object.assign(lead, offset(ahead * first, side * first, arc(u / 0.55, 12)));
    Object.assign(trail, offset(ahead * second, side * second, arc((u - 0.45) / 0.55, 9)));
  } else if (kind === 'pass') {
    if (!ahead) return feet;
    const sense = Math.sign(ahead);
    const moving = sense > 0 ? feet.left : feet.right;
    const staying = sense > 0 ? feet.right : feet.left;
    const half = Math.min(1, u * 2);
    const rest = Math.max(0, u * 2 - 1);
    // Positions comptées dans le sens de la marche
    const goes = -GUARD + (GUARD + CROSS) * (smooth(half) - smooth(rest));
    const waits =
      u < 0.5 ? GUARD - Math.abs(ahead) * u : GUARD - (Math.abs(ahead) / 2) * (1 - rest);
    moving.ahead = sense * (goes + GUARD);
    moving.up = arc(half, 14);
    staying.ahead = sense * (waits - GUARD);
    staying.up = arc(rest, 10);
  } else if (kind === 'jump') {
    feet.right.up = feet.left.up = arc(u, 14);
  } else if (kind === 'turn') {
    feet.right.up = arc(u * 2, 10);
    feet.left.up = arc(u * 2 - 1, 10);
  }
  return feet;
}

/** Fente et appel : le pied qui travaille est celui du côté où l'on va ; l'autre reste */
function outAndBack(kind: Pattern, gesture: FootworkGesture, t: number): Feet {
  const feet: Feet = { right: offset(), left: offset() };
  const front = gesture.params.amplitude < 0 ? feet.left : feet.right;
  front.up = kind === 'stamp' ? arc((t - 0.2) / 0.45, 20) : arc(t * 2, 10);
  return feet;
}

/** Appuis à la fraction `t` (0 à 1) du geste */
export function feetAt(gesture: FootworkGesture, t: number): Feet {
  const kind = PATTERNS[gesture.id];
  const at = clamp(t);
  if (!kind) return { right: offset(), left: offset() };
  const { keys } = gesture;
  if (!gesture.composed && (kind === 'lunge' || kind === 'stamp')) {
    return outAndBack(kind, gesture, at);
  }
  // Déplacement composé : un appui par temps écrit ; geste repris : un seul, du début à la fin
  if (!gesture.composed) return pattern(kind, keys[0], keys[keys.length - 1], at);
  const next = Math.max(
    1,
    keys.findIndex(k => k.at >= at)
  );
  const a = keys[next - 1];
  const b = keys[next];
  return pattern(kind, a, b, b.at === a.at ? 1 : clamp((at - a.at) / (b.at - a.at)));
}
