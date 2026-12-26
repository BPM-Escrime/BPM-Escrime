/**
 * BPM - Escrime - Geste d'un libellé pour un document (docs/adr/0123) : la copie réglée du document
 * l'emporte sur la table par défaut.
 * Licensed under GPL-3.0
 */
import type { Choreography } from '../choreography.types';
import {
  gestureKey,
  MARK_HEIGHTS,
  MARK_REACHES,
  MARK_SIDES,
  STEP_ADVANCES,
  STEP_LEVELS,
  STEP_SIDES,
  STEP_STANCES,
  STEP_TURNS,
  type FootworkStep,
  type GestureKey,
  type GestureKind,
  type GestureTuning,
  type NamedMark,
} from '../gestures';
import { footworkGesture, GUARD_STRIDE, type FootworkGesture } from './footwork';
import {
  GUARD_HAND,
  techniqueGesture,
  type Mark,
  type TechniqueGesture,
  type TechniqueKey,
} from './techniques';

/** Centimètres des repères nommés, main droite ; la pointe va plus loin que la main */
const UP = { knee: -40, hip: 0, chest: 30, shoulder: 45, head: 65, above: 90 };
const HAND_LEFT = { left: 30, center: 0, right: -30 };
const TIP_LEFT = { left: 60, center: 0, right: -60 };
const HAND_AHEAD = { body: 10, front: 35, extended: 65 };
const TIP_AHEAD = { body: 20, front: 80, extended: 130 };
const LEAN = { none: 0, forward: 25, back: -20 };
const CROUCH = { none: 0, slight: -12, deep: -30 };
const TWIST = { none: 0, left: 45, right: -45 };

/** Sans adversaire, ou avant d'être résolue, la zone visée se lit comme ce repère */
const AIMED: NamedMark = { height: 'chest', side: 'center', reach: 'extended' };

function composedKey(k: GestureKey): TechniqueKey {
  const hand = {
    ahead: HAND_AHEAD[k.hand.reach],
    left: HAND_LEFT[k.hand.side],
    up: UP[k.hand.height],
  };
  const tip = k.tip === 'target' ? AIMED : k.tip;
  return {
    at: k.at / 100,
    hand,
    aim: {
      ahead: TIP_AHEAD[tip.reach] - hand.ahead,
      left: TIP_LEFT[tip.side] - hand.left,
      up: UP[tip.height] - hand.up,
    },
    lean: LEAN[k.lean ?? 'none'],
    crouch: CROUCH[k.crouch ?? 'none'],
    twist: TWIST[k.twist ?? 'none'],
  };
}

/** Geste repris, ses temps remplacés ; une pointe « zone visée » en fait une frappe */
export function composeTechnique(
  base: TechniqueGesture,
  keys: readonly GestureKey[]
): TechniqueGesture {
  const hit = keys.find(k => k.tip === 'target');
  const { feint: _feint, lean: _lean, contactAt: _at, ...rest } = base;
  return {
    ...rest,
    kind: hit ? 'strike' : base.kind === 'strike' ? 'wheel' : base.kind,
    ...(hit && { contactAt: hit.at / 100 }),
    keys: [GUARD_HAND, ...keys.map(composedKey), { ...GUARD_HAND, at: 1 }],
  };
}

/** Temps d'un geste repris, au repère le plus proche : point de départ de la saisie */
export function keysOf(base: TechniqueGesture): GestureKey[] {
  return base.keys
    .filter(k => k.at > 0 && k.at < 1)
    .map(k => ({
      at: Math.round(k.at * 100),
      ...(base.lean && { lean: 'forward' as const }),
      hand: {
        height: nearest(MARK_HEIGHTS, UP, k.hand.up),
        side: nearest(MARK_SIDES, HAND_LEFT, k.hand.left),
        reach: nearest(MARK_REACHES, HAND_AHEAD, k.hand.ahead),
      },
      tip:
        base.kind === 'strike' && k.at === 0.5
          ? 'target'
          : {
              height: nearest(MARK_HEIGHTS, UP, k.hand.up + k.aim.up),
              side: nearest(MARK_SIDES, TIP_LEFT, k.hand.left + k.aim.left),
              reach: nearest(MARK_REACHES, TIP_AHEAD, k.hand.ahead + k.aim.ahead),
            },
    }));
}

const tuningOf = (
  doc: Choreography,
  kind: GestureKind,
  label: string
): GestureTuning | undefined => {
  const wanted = gestureKey(kind, label);
  return doc.gestures?.find(g => gestureKey(g.kind, g.label) === wanted)?.gesture;
};

/** Centimètres et degrés des repères de déplacement */
const ADVANCE = { farBack: -100, back: -50, none: 0, forward: 50, farForward: 100 };
const SHIFT = { left: 50, none: 0, right: -50 };
const TURN = { none: 0, left: 90, right: -90, half: 180, fullLeft: 360, fullRight: -360 };
const LEVEL = { jump: 30, none: 0, slight: -15, deep: -35 };
const STANCE = { narrow: 30, guard: GUARD_STRIDE, wide: 100 };

const nearest = <T extends string>(
  names: readonly T[],
  table: Record<T, number>,
  value: number
): T => names.reduce((a, b) => (Math.abs(table[b] - value) < Math.abs(table[a] - value) ? b : a));

/** Geste repris, ses temps remplacés ; sans temps à la fin, la dernière place est tenue en garde */
export function composeFootwork(
  base: FootworkGesture,
  steps: readonly FootworkStep[]
): FootworkGesture {
  const start = { at: 0, ahead: 0, left: 0, turn: 0, lift: 0, stride: GUARD_STRIDE };
  // Un demi-tour n'a pas de sens écrit : il suit le temps tourné d'avant, sinon celui d'après
  const half = (i: number): number => {
    const near = [...steps.slice(0, i).reverse(), ...steps.slice(i + 1)].find(
      s => s.turn !== 'none' && s.turn !== 'half'
    );
    return near && TURN[near.turn] < 0 ? -180 : 180;
  };
  const keys = steps.map((s, i) => ({
    at: s.at / 100,
    ahead: ADVANCE[s.advance],
    left: SHIFT[s.side],
    turn: s.turn === 'half' ? half(i) : TURN[s.turn],
    lift: LEVEL[s.level],
    stride: STANCE[s.stance],
  }));
  const last = keys[keys.length - 1];
  const end = last.at < 1 ? [{ ...last, at: 1, lift: 0, stride: GUARD_STRIDE }] : [];
  return { ...base, composed: true, keys: [start, ...keys, ...end] };
}

/** Temps d'un déplacement repris, aux repères les plus proches */
export function stepsOf(base: FootworkGesture): FootworkStep[] {
  return base.keys
    .filter(k => k.at > 0)
    .map(k => ({
      at: Math.round(k.at * 100),
      advance: nearest(STEP_ADVANCES, ADVANCE, k.ahead),
      side: nearest(STEP_SIDES, SHIFT, k.left),
      // -180 s'écrit aussi « demi-tour » : son sens revient des temps voisins
      turn: nearest(STEP_TURNS, TURN, k.turn === -180 ? 180 : k.turn),
      level: nearest(STEP_LEVELS, LEVEL, k.lift),
      stance: nearest(STEP_STANCES, STANCE, k.stride),
    }));
}

export function tuneTechnique(base: TechniqueGesture, t: GestureTuning): TechniqueGesture {
  const guard = GUARD_HAND;
  /** Écart à la garde réduit par l'amplitude, côté et sens retournés, hauteur décalée */
  const mark = (m: Mark, rest: Mark, turn: number, up: number): Mark => ({
    ahead: rest.ahead + (m.ahead - rest.ahead) * t.amplitude,
    left: (rest.left + (m.left - rest.left) * t.amplitude) * turn,
    up: rest.up + (m.up - rest.up) * t.amplitude + up,
  });
  const middle = (k: { at: number }): boolean => k.at > 0 && k.at < 1;
  // Pied et buste d'un coup du corps : même réglage, depuis le sol pour le pied
  const floor = -85;
  const foot = base.foot && {
    ahead: base.foot.ahead * t.amplitude,
    left: (-12 + (base.foot.left + 12) * t.amplitude) * t.side,
    up: floor + (base.foot.up - floor) * t.amplitude + t.height,
  };
  return {
    ...base,
    ...(foot && { foot }),
    ...(base.lean && { lean: base.lean * t.amplitude }),
    params: {
      ...base.params,
      height: base.params.height + t.height,
      side: base.params.side * t.side,
      sense: base.params.sense * t.sense,
      amplitude: base.params.amplitude * t.amplitude,
    },
    keys: base.keys.map(k =>
      middle(k)
        ? {
            at: k.at,
            lean: (k.lean ?? 0) * t.amplitude,
            crouch: (k.crouch ?? 0) * t.amplitude,
            twist: (k.twist ?? 0) * t.amplitude * t.side,
            hand: mark(k.hand, guard.hand, t.side, t.height),
            aim: mark(k.aim, guard.aim, t.side * t.sense, 0),
          }
        : k
    ),
  };
}

export function tuneFootwork(base: FootworkGesture, t: GestureTuning): FootworkGesture {
  return {
    ...base,
    keys: base.keys.map(k => ({
      ...k,
      ahead: k.ahead * t.amplitude,
      left: k.left * t.amplitude * t.side,
      turn: k.turn * t.sense,
      lift: k.lift * t.amplitude + (k.at > 0 && k.at < 1 ? t.height : 0),
    })),
  };
}

export function techniqueFor(doc: Choreography, label: string): TechniqueGesture | undefined {
  const tuning = tuningOf(doc, 'technique', label);
  if (!tuning) return techniqueGesture(label);
  const base = techniqueGesture(tuning.base);
  if (!base) return undefined;
  return tuneTechnique(tuning.keys ? composeTechnique(base, tuning.keys) : base, tuning);
}

export function footworkFor(doc: Choreography, label: string): FootworkGesture | undefined {
  const tuning = tuningOf(doc, 'footwork', label);
  if (!tuning) return footworkGesture(label);
  const base = footworkGesture(tuning.base);
  if (!base) return undefined;
  return tuneFootwork(tuning.steps ? composeFootwork(base, tuning.steps) : base, tuning);
}
