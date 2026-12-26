/**
 * BPM - Escrime - Caméra et projection en perspective d'une scène (docs/adr/0123) : `(poses,
 * caméra) → segments et disques` en coordonnées d'écran, du plus loin au plus proche. Pur.
 * Licensed under GPL-3.0
 */
import type { ChoreographyStage } from '../choreography.types';
import { fromBody, vec, type Vec3 } from './geometry';
import type { FighterPose } from './scene';

export interface Camera {
  position: Vec3;
  /** Base orthonormée : droite, haut, devant */
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  /** Distance focale, en unités d'écran */
  focal: number;
}

export interface Point2 {
  x: number;
  y: number;
}

export type Shape =
  | {
      kind: 'line';
      from: Point2;
      to: Point2;
      width: number;
      depth: number;
      fighterId?: number;
      part: 'body' | 'blade' | 'floor' | 'audience';
      faded?: boolean;
    }
  | {
      kind: 'disc';
      at: Point2;
      radius: number;
      depth: number;
      fighterId?: number;
      part: 'head' | 'foot' | 'contact';
      faded?: boolean;
    };

/** Rien de plus proche que ce plan n'est dessiné (cm) */
const NEAR = 35;
const EYE_AHEAD = 8;

const sub = (a: Vec3, b: Vec3): Vec3 => vec(a.x - b.x, a.y - b.y, a.z - b.z);
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** Base d'une caméra regardant selon un cap (0 = vers le fond) et une plongée, en degrés */
function aim(position: Vec3, yawDeg: number, pitchDeg: number, focal: number): Camera {
  const y = (yawDeg * Math.PI) / 180;
  const p = (pitchDeg * Math.PI) / 180;
  return {
    position,
    forward: vec(Math.cos(p) * -Math.sin(y), Math.cos(p) * Math.cos(y), -Math.sin(p)),
    right: vec(Math.cos(y), Math.sin(y), 0),
    up: vec(Math.sin(p) * -Math.sin(y), Math.sin(p) * Math.cos(y), Math.cos(p)),
    focal,
  };
}

/** Caméra tournant autour du centre du plateau ; `yaw` 0 : vue depuis l'avant-scène */
export function orbitCamera(yawDeg: number, pitchDeg: number, distanceCm: number): Camera {
  const camera = aim(vec(0, 0, 100), yawDeg, pitchDeg, 700);
  const f = camera.forward;
  camera.position = vec(-f.x * distanceCm, -f.y * distanceCm, 100 - f.z * distanceCm);
  return camera;
}

/** « Ma partie » : à travers les yeux du combattant */
export function eyeCamera(pose: FighterPose): Camera {
  const { head } = pose.skeleton;
  const { facingDeg } = pose.at;
  const ahead = fromBody(0, 0, facingDeg, EYE_AHEAD, 0, 0);
  // Cap de la caméra : 0 vers +y ; le corps mesure le sien depuis +x
  return aim(vec(head.x + ahead.x, head.y + ahead.y, head.z), facingDeg - 90, 8, 380);
}

const view = (c: Camera, p: Vec3): Vec3 => {
  const v = sub(p, c.position);
  return vec(dot(v, c.right), dot(v, c.up), dot(v, c.forward));
};
const screenOf = (c: Camera, v: Vec3): Point2 => ({
  x: (c.focal * v.x) / v.z,
  y: (-c.focal * v.y) / v.z,
});

/** Segment projeté, coupé au plan proche ; `undefined` s'il est entièrement derrière */
function segment(c: Camera, a: Vec3, b: Vec3, widthCm: number) {
  let from = view(c, a);
  let to = view(c, b);
  if (from.z < NEAR && to.z < NEAR) return undefined;
  const cut = (inside: Vec3, outside: Vec3): Vec3 => {
    const k = (inside.z - NEAR) / (inside.z - outside.z);
    return vec(inside.x + (outside.x - inside.x) * k, inside.y + (outside.y - inside.y) * k, NEAR);
  };
  if (from.z < NEAR) from = cut(to, from);
  else if (to.z < NEAR) to = cut(from, to);
  const depth = (from.z + to.z) / 2;
  return {
    kind: 'line' as const,
    from: screenOf(c, from),
    to: screenOf(c, to),
    width: (c.focal * widthCm) / depth,
    depth,
  };
}

function disc(c: Camera, p: Vec3, radiusCm: number) {
  const v = view(c, p);
  if (v.z < NEAR) return undefined;
  return {
    kind: 'disc' as const,
    at: screenOf(c, v),
    radius: (c.focal * radiusCm) / v.z,
    depth: v.z,
  };
}

/** Plateau, bord du public, combattants et contacts ; `eyesOf` : combattant qui regarde */
export function projectScene(
  poses: readonly FighterPose[],
  stage: ChoreographyStage,
  camera: Camera,
  eyesOf?: number
): Shape[] {
  const shapes: Shape[] = [];
  const w = stage.widthCm / 2;
  const d = stage.depthCm / 2;
  const corner = [vec(-w, -d, 0), vec(w, -d, 0), vec(w, d, 0), vec(-w, d, 0)];
  const audience = { front: 0, right: 1, back: 2, left: 3 }[stage.audience];
  corner.forEach((from, i) => {
    const s = segment(camera, from, corner[(i + 1) % 4], i === audience ? 6 : 1.5);
    // Le sol reste derrière les corps
    if (s) shapes.push({ ...s, depth: Infinity, part: i === audience ? 'audience' : 'floor' });
  });

  for (const pose of poses) {
    const s = pose.skeleton;
    const own = pose.fighterId === eyesOf;
    // Terme sans geste : translucide même avec une place écrite
    const faded = !!pose.unknownLabel || pose.origin === 'unknown';
    const mark = { fighterId: pose.fighterId, ...(faded && { faded }) };
    const bone = (a: Vec3, b: Vec3, width: number, part: 'body' | 'blade' = 'body') => {
      const line = segment(camera, a, b, width);
      if (line) shapes.push({ ...line, ...mark, part });
    };
    const ball = (p: Vec3, radius: number, part: 'head' | 'foot') => {
      const found = disc(camera, p, radius);
      if (found) shapes.push({ ...found, ...mark, part });
    };
    bone(s.rightShoulder, s.rightElbow, 7);
    bone(s.rightElbow, s.rightHand, 6);
    bone(s.leftShoulder, s.leftElbow, 7);
    bone(s.leftElbow, s.leftHand, 6);
    for (const blade of pose.blades) bone(blade.base, blade.tip, 3, 'blade');
    bone(s.rightHip, s.rightKnee, 10);
    bone(s.rightKnee, s.rightFoot, 8);
    bone(s.leftHip, s.leftKnee, 10);
    bone(s.leftKnee, s.leftFoot, 8);
    ball(s.rightFoot, 7, 'foot');
    ball(s.leftFoot, 7, 'foot');
    // Ses propres tête et buste boucheraient la vue
    if (!own) {
      bone(s.rightShoulder, s.leftShoulder, 12);
      bone(s.pelvis, s.neck, 24);
      bone(s.rightHip, s.leftHip, 12);
      ball(s.head, 13, 'head');
    }
    if (pose.contact) {
      const found = disc(camera, pose.contact, 8);
      if (found) shapes.push({ ...found, fighterId: pose.fighterId, part: 'contact' });
    }
  }
  return shapes.sort((a, b) => b.depth - a.depth);
}
