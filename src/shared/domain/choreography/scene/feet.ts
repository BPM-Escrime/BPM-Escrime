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
  /** Écart des pieds sur lequel les écarts sont comptés, s'il n'est pas celui du geste */
  stride?: number;
}

/** Trajet du bassin en plus de celui du geste (place écrite), repère du départ */
export interface Drift {
  ahead: number;
  left: number;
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

/** Jusqu'où le pied qui passe dépasse le bassin */
const CROSS = 45;

/** Au-delà, on avance en plusieurs pas */
const MAX_STEP_CM = 50;

const none = (): Feet => ({ right: offset(), left: offset() });

/** Vecteur du départ, vu par un corps tourné de `turn` degrés */
function turned(ahead: number, left: number, turn: number): [number, number] {
  const a = (turn * Math.PI) / 180;
  return [ahead * Math.cos(a) + left * Math.sin(a), left * Math.cos(a) - ahead * Math.sin(a)];
}

/** Pas marchés : le pied du côté où l'on va part, l'autre suit ; `turn` : cap du corps */
function steps(ahead: number, side: number, u: number, turn: number): Feet {
  const feet = none();
  const length = Math.hypot(ahead, side);
  if (length < 1) return feet;
  const count = Math.max(1, Math.ceil(length / MAX_STEP_CM));
  const step = Math.min(count - 1, Math.floor(u * count));
  const v = u * count - step;
  const [forward, sideways] = turned(ahead, side, turn);
  const rightLeads = Math.abs(forward) > 1 ? forward > 0 : sideways < 0;
  const first = (smooth(v / 0.55) - v) / count;
  const second = (smooth((v - 0.45) / 0.55) - v) / count;
  const move = (foot: FootOffset, k: number, up: number): void => {
    const [a, l] = turned(ahead * k, side * k, turn);
    Object.assign(foot, offset(a, l, up));
  };
  move(rightLeads ? feet.right : feet.left, first, arc(v / 0.55, 12));
  move(rightLeads ? feet.left : feet.right, second, arc((v - 0.45) / 0.55, 9));
  return feet;
}

/** Au-delà, on enchaîne plusieurs passes : le corps ne s'affaisse pas derrière un pied resté loin */
const MAX_PASS_CM = 150;

/**
 * Passe : le pied arrière dépasse l'autre, posé ; puis les deux, levés, reprennent la garde.
 * `stride` : écart de la garde de ce déplacement.
 */
function pass(total: number, at: number, stride: number): Feet {
  const feet = none();
  if (Math.abs(total) < 1) return feet;
  const count = Math.max(1, Math.ceil(Math.abs(total) / MAX_PASS_CM));
  const u = at * count - Math.min(count - 1, Math.floor(at * count));
  const ahead = total / count;
  const GUARD = stride / 2;
  const sense = Math.sign(ahead);
  const moving = sense > 0 ? feet.left : feet.right;
  const staying = sense > 0 ? feet.right : feet.left;
  const half = Math.min(1, u * 2);
  const rest = Math.max(0, u * 2 - 1);
  // Positions comptées dans le sens de la marche, depuis le bassin
  const goes = -GUARD + (GUARD + CROSS) * (smooth(half) - smooth(rest));
  const waited = GUARD - Math.abs(ahead) / 2;
  const waits = u < 0.5 ? GUARD - Math.abs(ahead) * u : waited + (GUARD - waited) * smooth(rest);
  moving.ahead = sense * (goes + GUARD);
  moving.up = u < 0.5 ? arc(half, 14) : arc(rest, 9);
  staying.ahead = sense * (waits - GUARD);
  staying.up = arc(rest, 12);
  return feet;
}

/**
 * Appuis entre deux temps `a` et `b`, à la fraction `u` ; `drift` : part de la place écrite sur cet
 * intervalle. Les rotations valent pour le corps, les trajets pour le repère du départ.
 */
function pattern(kind: Pattern, a: FootworkKey, b: FootworkKey, u: number, drift: Drift): Feet {
  const ahead = b.ahead - a.ahead + drift.ahead;
  const side = b.left - a.left + drift.left;
  const turn = a.turn + (b.turn - a.turn) * u;
  if (kind === 'step') return steps(ahead, side, u, turn);
  if (kind === 'pass') {
    const stride = a.stride + (b.stride - a.stride) * u;
    return pass(turned(ahead, side, (a.turn + b.turn) / 2)[0], u, stride);
  }
  const feet = none();
  if (kind === 'jump') {
    feet.right.up = feet.left.up = arc(u, 14);
  } else if (kind === 'turn') {
    feet.right.up = arc(u * 2, 10);
    feet.left.up = arc(u * 2 - 1, 10);
  }
  return feet;
}

/** Fente et appel : le pied qui travaille est celui du côté où l'on va ; l'autre reste */
function outAndBack(kind: Pattern, gesture: FootworkGesture, t: number, drift: Drift): Feet {
  // Place écrite ailleurs : on y va en marchant, en plus du geste
  const feet = steps(drift.ahead, drift.left, t, 0);
  const front = gesture.params.amplitude < 0 ? feet.left : feet.right;
  front.up += kind === 'stamp' ? arc((t - 0.2) / 0.45, 20) : arc(t * 2, 10);
  return feet;
}

/** Appuis à la fraction `t` (0 à 1) du geste */
export function feetAt(
  gesture: FootworkGesture,
  t: number,
  drift: Drift = { ahead: 0, left: 0 }
): Feet {
  const kind = PATTERNS[gesture.id];
  const at = clamp(t);
  const { keys } = gesture;
  if (!gesture.composed && (kind === 'lunge' || kind === 'stamp')) {
    return outAndBack(kind, gesture, at, drift);
  }
  // Déplacement composé : un appui par temps écrit ; geste repris : un seul, du début à la fin
  if (!gesture.composed) {
    const first = keys[0];
    const last = keys[keys.length - 1];
    // Sans appuis propres (esquive…), seul le trajet vers la place écrite se marche
    if (!kind) return steps(drift.ahead, drift.left, at, 0);
    if (kind !== 'pass') return pattern(kind, first, last, at, drift);
    // Passe reprise : depuis la garde, et non l'écart resserré du geste
    const guard = { ...first, stride: GUARD_STRIDE };
    const end = { ...last, stride: GUARD_STRIDE };
    return { ...pattern(kind, guard, end, at, drift), stride: GUARD_STRIDE };
  }
  const next = Math.max(
    1,
    keys.findIndex(k => k.at >= at)
  );
  const a = keys[next - 1];
  const b = keys[next];
  const share = b.at - a.at;
  return pattern(kind ?? 'step', a, b, share === 0 ? 1 : clamp((at - a.at) / share), {
    ahead: drift.ahead * share,
    left: drift.left * share,
  });
}
