/**
 * BPM - Escrime - Gestes réglés par un club ou par le poste (docs/adr/0123) : un geste par défaut,
 * ajusté, rangé avec son terme ; le document en garde une copie pour se jouer ailleurs. Pur.
 * Licensed under GPL-3.0
 */
import type { Choreography } from './choreography.types';
import { addFighter, addSequence, emptyChoreography, emptyMove } from './edit';
import type { ChoreographyTerm } from './terms';

export interface GestureTuning {
  /** Libellé par défaut dont le geste est repris */
  base: string;
  /** Décalage vertical (cm) */
  height: number;
  /** -1 : côté opposé */
  side: 1 | -1;
  /** -1 : sens de rotation inverse */
  sense: 1 | -1;
  /** 1 : geste entier */
  amplitude: number;
  /** Temps placés à la main entre les deux gardes ; remplacent ceux du geste repris */
  keys?: GestureKey[];
  /** Déplacement : temps placés à la main depuis le départ ; remplacent ceux du geste repris */
  steps?: FootworkStep[];
}

/** Repères nommés, relatifs au corps (docs/adr/0123) */
export const MARK_HEIGHTS = ['knee', 'hip', 'chest', 'shoulder', 'head', 'above'] as const;
export const MARK_SIDES = ['left', 'center', 'right'] as const;
export const MARK_REACHES = ['body', 'front', 'extended'] as const;
export const TORSO_LEANS = ['none', 'forward', 'back'] as const;
export const TORSO_CROUCHES = ['none', 'slight', 'deep'] as const;
export const TORSO_TWISTS = ['none', 'left', 'right'] as const;

export interface NamedMark {
  height: (typeof MARK_HEIGHTS)[number];
  side: (typeof MARK_SIDES)[number];
  reach: (typeof MARK_REACHES)[number];
}

export interface GestureKey {
  /** Moment du geste, en pour cent entier (1 à 99) */
  at: number;
  hand: NamedMark;
  /** `target` : la pointe atteint la zone visée */
  tip: NamedMark | 'target';
  lean?: (typeof TORSO_LEANS)[number];
  crouch?: (typeof TORSO_CROUCHES)[number];
  twist?: (typeof TORSO_TWISTS)[number];
}

export const MAX_GESTURE_KEYS = 10;

/** Bassin, orientation et pieds en repères nommés, depuis le départ du déplacement */
export const STEP_ADVANCES = ['farBack', 'back', 'none', 'forward', 'farForward'] as const;
export const STEP_SIDES = ['left', 'none', 'right'] as const;
export const STEP_TURNS = ['none', 'left', 'right', 'half', 'fullLeft', 'fullRight'] as const;
export const STEP_LEVELS = ['jump', 'none', 'slight', 'deep'] as const;
export const STEP_STANCES = ['narrow', 'guard', 'wide'] as const;

export interface FootworkStep {
  /** Moment du geste, en pour cent entier (1 à 100) */
  at: number;
  advance: (typeof STEP_ADVANCES)[number];
  side: (typeof STEP_SIDES)[number];
  turn: (typeof STEP_TURNS)[number];
  level: (typeof STEP_LEVELS)[number];
  stance: (typeof STEP_STANCES)[number];
}

export const GESTURE_KINDS = ['technique', 'footwork'] as const;
export type GestureKind = (typeof GESTURE_KINDS)[number];

export const GESTURE_LIMITS = { heightCm: 60, minAmplitude: 0.2, maxAmplitude: 1 } as const;
export const MAX_GESTURES = 200;

export interface DocumentGesture {
  kind: GestureKind;
  label: string;
  gesture: GestureTuning;
}

export const defaultTuning = (base: string): GestureTuning => ({
  base,
  height: 0,
  side: 1,
  sense: 1,
  amplitude: 1,
});

export const gestureKey = (kind: GestureKind, label: string): string =>
  `${kind}:${label.replace(/\s+/g, ' ').trim().toLocaleLowerCase()}`;

/** Termes employés par les mouvements du document */
function usedKeys(doc: Choreography): Map<string, { kind: GestureKind; label: string }> {
  const used = new Map<string, { kind: GestureKind; label: string }>();
  const add = (kind: GestureKind, label: string) => {
    if (label.trim()) used.set(gestureKey(kind, label), { kind, label: label.trim() });
  };
  for (const move of doc.sequences.flatMap(s => s.actions.flatMap(a => a.moves))) {
    add('technique', move.rightHand.technique);
    add('technique', move.leftHand.technique);
    add('footwork', move.footwork);
  }
  return used;
}

/**
 * Document et sa copie des gestes employés : la copie déjà là l'emporte sur le vocabulaire
 * (le changer ne modifie pas la chorégraphie), les termes nouveaux la complètent.
 */
export function withGestures(doc: Choreography, terms: readonly ChoreographyTerm[]): Choreography {
  const known = new Map<string, GestureTuning>();
  for (const t of terms)
    if (t.gesture && t.kind !== 'zone') known.set(gestureKey(t.kind, t.label), t.gesture);
  for (const g of doc.gestures ?? []) known.set(gestureKey(g.kind, g.label), g.gesture);
  const gestures = [...usedKeys(doc)].flatMap(([key, { kind, label }]) => {
    const gesture = known.get(key);
    return gesture ? [{ kind, label, gesture }] : [];
  });
  const { gestures: _previous, ...rest } = doc;
  return gestures.length ? { ...rest, gestures: gestures.slice(0, MAX_GESTURES) } : rest;
}

/**
 * Vocabulaire applicable sans demande : un terme que la version enregistrée employait déjà sans
 * copie garde son jeu.
 */
export function newTerms(
  saved: Choreography,
  terms: readonly ChoreographyTerm[]
): ChoreographyTerm[] {
  const settled = usedKeys(saved);
  return terms.filter(t => t.kind === 'zone' || !settled.has(gestureKey(t.kind, t.label)));
}

/** Copie reprise du vocabulaire, à la demande ; un geste que le vocabulaire n'a plus reste */
export function refreshGestures(
  doc: Choreography,
  terms: readonly ChoreographyTerm[]
): Choreography {
  const replaced = new Set(
    terms.flatMap(t => (t.gesture && t.kind !== 'zone' ? [gestureKey(t.kind, t.label)] : []))
  );
  const kept = doc.gestures?.filter(g => !replaced.has(gestureKey(g.kind, g.label)));
  return withGestures({ ...doc, gestures: kept }, terms);
}

/** Duel d'une action qui joue le geste réglé, pour l'aperçu */
export function previewChoreography(
  kind: GestureKind,
  label: string,
  gesture: GestureTuning
): Choreography {
  const name = label.trim() || gesture.base;
  const doc = addSequence(addFighter(addFighter(emptyChoreography(name))), 'phrase');
  const move = {
    ...emptyMove(1),
    ...(kind === 'footwork'
      ? { footwork: name }
      : { rightHand: { technique: name, zone: '', target: 0 } }),
  };
  return {
    ...doc,
    fighters: doc.fighters.map((f, i) => ({
      ...f,
      start: { xCm: i === 0 ? -100 : 100, yCm: 0, facingDeg: i === 0 ? 0 : 180 },
    })),
    sequences: [{ ...doc.sequences[0], actions: [{ moves: [move] }] }],
    gestures: [{ kind, label: name, gesture }],
  };
}
