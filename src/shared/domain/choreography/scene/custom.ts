/**
 * BPM - Escrime - Geste d'un libellé pour un document (docs/adr/0123) : la copie réglée du document
 * l'emporte sur la table par défaut.
 * Licensed under GPL-3.0
 */
import type { Choreography } from '../choreography.types';
import { gestureKey, type GestureKind, type GestureTuning } from '../gestures';
import { footworkGesture, type FootworkGesture } from './footwork';
import { GUARD_HAND, techniqueGesture, type Mark, type TechniqueGesture } from './techniques';

const tuningOf = (
  doc: Choreography,
  kind: GestureKind,
  label: string
): GestureTuning | undefined => {
  const wanted = gestureKey(kind, label);
  return doc.gestures?.find(g => gestureKey(g.kind, g.label) === wanted)?.gesture;
};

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
  return base && tuneTechnique(base, tuning);
}

export function footworkFor(doc: Choreography, label: string): FootworkGesture | undefined {
  const tuning = tuningOf(doc, 'footwork', label);
  if (!tuning) return footworkGesture(label);
  const base = footworkGesture(tuning.base);
  return base && tuneFootwork(base, tuning);
}
