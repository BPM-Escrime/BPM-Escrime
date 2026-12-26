/**
 * BPM - Escrime - Aides à la relecture d'une chorégraphie (docs/adr/0123) : lame qui traverse un
 * combattant non visé, touche masquée au public. Géométrique, non bloquant, **pas un contrôle de
 * sécurité**.
 * Licensed under GPL-3.0
 */
import type { Choreography } from '../choreography.types';
import { distance, vec, type Vec3 } from './geometry';
import { DEFAULT_STAGE, sceneAt, timeline, type Blade, type FighterPose } from './scene';

export type SceneWarning =
  | { kind: 'crossing'; fighter: number; other: number; sequence: number; action: number }
  | { kind: 'hidden'; fighter: number; sequence: number; action: number };

/** Instants relevés par action */
const SAMPLES = 20;
/** Entre deux instants, la lame est rejouée tous les tant de cm : c'est la surface balayée */
const SWEEP_CM = 5;
const EYE_HEIGHT = 160;
/** La fin du regard, au ras de la touche, ne compte pas : c'est le corps touché */
const TOUCH_MARGIN = 18;

/** Corps en capsules : segment et rayon */
function capsules(p: FighterPose): [Vec3, Vec3, number][] {
  const s = p.skeleton;
  return [
    [s.pelvis, s.neck, 14],
    [s.head, s.head, 12],
    [s.rightHip, s.rightKnee, 8],
    [s.rightKnee, s.rightFoot, 6],
    [s.leftHip, s.leftKnee, 8],
    [s.leftKnee, s.leftFoot, 6],
  ];
}

const along = (a: Vec3, b: Vec3, k: number): Vec3 =>
  vec(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);

/** Le segment [a, b] passe-t-il dans la capsule ? Échantillonnage tous les 3 cm environ */
function meets(a: Vec3, b: Vec3, [from, to, radius]: [Vec3, Vec3, number]): boolean {
  const steps = Math.max(1, Math.ceil(distance(a, b) / 3));
  const axis = vec(to.x - from.x, to.y - from.y, to.z - from.z);
  const size = axis.x ** 2 + axis.y ** 2 + axis.z ** 2;
  for (let i = 0; i <= steps; i++) {
    const p = along(a, b, i / steps);
    const t =
      size === 0
        ? 0
        : ((p.x - from.x) * axis.x + (p.y - from.y) * axis.y + (p.z - from.z) * axis.z) / size;
    if (distance(p, along(from, to, Math.max(0, Math.min(1, t)))) <= radius) return true;
  }
  return false;
}

/** Positions de la lame entre deux instants, bouts compris */
function swept(from: Blade, to: Blade): Blade[] {
  const travel = Math.max(distance(from.tip, to.tip), distance(from.base, to.base));
  const steps = Math.max(1, Math.ceil(travel / SWEEP_CM));
  return Array.from({ length: steps + 1 }, (_, i) => ({
    ...to,
    base: along(from.base, to.base, i / steps),
    tip: along(from.tip, to.tip, i / steps),
  }));
}

/** Œil du public : au milieu du bord déclaré, un peu en retrait */
export function audienceEye(doc: Choreography): Vec3 {
  const { widthCm, depthCm, audience } = doc.stage ?? DEFAULT_STAGE;
  const x = widthCm / 2 + 200;
  const y = depthCm / 2 + 200;
  return {
    front: vec(0, -y, EYE_HEIGHT),
    back: vec(0, y, EYE_HEIGHT),
    left: vec(-x, 0, EYE_HEIGHT),
    right: vec(x, 0, EYE_HEIGHT),
  }[audience];
}

/** Avertissements de tout le document, une fois par action et par combattant */
export function sceneWarnings(doc: Choreography): SceneWarning[] {
  const eye = audienceEye(doc);
  const found = new Map<string, SceneWarning>();
  const add = (w: SceneWarning) => found.set(Object.values(w).join(':'), w);
  const steps = timeline(doc);
  for (const [index, step] of steps.entries()) {
    const where = { sequence: step.sequence, action: step.action };
    // Sans durée, une action n'a pas d'instant à elle, sauf la dernière : sa pose reste affichée
    if (step.durationMs <= 0 && index < steps.length - 1) continue;
    let before: FighterPose[] | undefined;
    for (let i = 0; i <= SAMPLES; i++) {
      // La borne de fin appartient déjà à l’action suivante
      const at = Math.min((step.durationMs * i) / SAMPLES, step.durationMs - 1);
      const poses = sceneAt(doc, step.startMs + Math.max(0, at));
      for (const [n, pose] of poses.entries()) {
        const blades = pose.blades.flatMap(b => {
          const last = before?.[n].blades.find(x => x.hand === b.hand);
          return last ? swept(last, b) : [b];
        });
        for (const other of poses) {
          if (other === pose || other.fighterId === pose.attacks) continue;
          if (blades.some(b => capsules(other).some(c => meets(b.base, b.tip, c))))
            add({ kind: 'crossing', fighter: pose.fighterId, other: other.fighterId, ...where });
        }
        // La touche est jugée au moment du contact, à l'échantillon le plus proche
        if (i !== 0 || pose.attacks === undefined) continue;
        const hitMs = step.startMs + step.durationMs * (pose.contactAt ?? 0.5);
        const hit = sceneAt(doc, Math.min(hitMs, step.startMs + Math.max(0, step.durationMs - 1)));
        const touching = hit[n];
        if (touching.outOfMeasure) continue;
        const tip = touching.blades.find(b => b.hand === touching.attackHand)?.tip;
        if (!tip) continue;
        const length = distance(eye, tip);
        const seen = along(eye, tip, Math.max(0, 1 - TOUCH_MARGIN / length));
        if (hit.some(p => capsules(p).some(c => meets(eye, seen, c))))
          add({ kind: 'hidden', fighter: pose.fighterId, ...where });
      }
      before = poses;
    }
  }
  return [...found.values()];
}
