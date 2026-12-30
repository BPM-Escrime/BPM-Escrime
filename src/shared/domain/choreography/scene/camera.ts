/**
 * BPM - Escrime - Caméra et projection en perspective d'une scène (docs/adr/0123) : `(poses,
 * caméra) → segments et disques` en coordonnées d'écran, du plus loin au plus proche. Pur.
 * Licensed under GPL-3.0
 */
import type { ChoreographyStage, WeaponKind } from '../choreography.types';
import { fromBody, vec, type Vec3 } from './geometry';
import type { FighterPose } from './scene';
import type { StageSetting } from './setting';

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
      part: 'body' | 'shoe' | 'blade' | 'guard' | 'shadow' | 'floor' | 'grid' | 'audience';
      faded?: boolean;
      /** Côté du corps le plus loin de la caméra : assombri */
      far?: boolean;
      /** Couleur choisie (lame, masque, sol) : elle remplace celle du composant */
      color?: string;
      /** Lame lumineuse */
      glow?: boolean;
    }
  | {
      kind: 'disc';
      at: Point2;
      radius: number;
      depth: number;
      fighterId?: number;
      part: 'head' | 'mask' | 'hand' | 'guard' | 'foot' | 'contact';
      faded?: boolean;
      far?: boolean;
      color?: string;
    }
  | {
      /** Aplat du sol coloré */
      kind: 'area';
      points: Point2[];
      color: string;
      depth: number;
      part: 'floor';
      fighterId?: undefined;
      faded?: undefined;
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

/** Point d'écran d'un point de la scène ; `undefined` s'il est derrière la caméra */
export function projectPoint(c: Camera, p: Vec3): Point2 | undefined {
  const v = view(c, p);
  return v.z < NEAR ? undefined : screenOf(c, v);
}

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

/** Aplat au sol, coupé au plan proche ; `undefined` s'il est entièrement derrière */
function area(c: Camera, corners: readonly Vec3[]): Point2[] | undefined {
  const seen = corners.map(p => view(c, p));
  const kept: Vec3[] = [];
  seen.forEach((a, i) => {
    const b = seen[(i + 1) % seen.length];
    if (a.z >= NEAR) kept.push(a);
    if (a.z >= NEAR !== b.z >= NEAR) {
      const k = (a.z - NEAR) / (a.z - b.z);
      kept.push(vec(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, NEAR));
    }
  });
  return kept.length > 2 ? kept.map(v => screenOf(c, v)) : undefined;
}

/** Arme : épaisseur de lame, rayon de la garde, quillons de part et d'autre (cm) */
const WEAPON_LOOK: Readonly<
  Record<WeaponKind, { width: number; guard: number; quillon?: number; double?: boolean }>
> = {
  none: { width: 0, guard: 0 },
  saber: { width: 2.2, guard: 6 },
  staffSaber: { width: 2.2, guard: 0, double: true },
  sword: { width: 2.2, guard: 5, quillon: 10 },
  dagger: { width: 3.4, guard: 3, quillon: 5 },
  staff: { width: 4.5, guard: 0, double: true },
  other: { width: 3, guard: 4 },
};

/** Carreaux d'un mètre : on voit de combien un combattant se déplace */
const TILE_CM = 100;
/** Décalage de l'ombre au sol par centimètre de hauteur */
const LIGHT = { x: 0.3, y: 0.2 };

/** Plateau, bord du public, combattants et contacts ; `eyesOf` : combattant qui regarde */
export function projectScene(
  poses: readonly FighterPose[],
  stage: ChoreographyStage,
  camera: Camera,
  eyesOf?: number,
  setting?: StageSetting
): Shape[] {
  const shapes: Shape[] = [];
  const w = stage.widthCm / 2;
  const d = stage.depthCm / 2;
  const corner = [vec(-w, -d, 0), vec(w, -d, 0), vec(w, d, 0), vec(-w, d, 0)];
  const audience = { front: 0, right: 1, back: 2, left: 3 }[stage.audience];
  const floor = stage.floor && area(camera, corner);
  if (floor) {
    shapes.push({
      kind: 'area',
      points: floor,
      color: stage.floor!,
      depth: Infinity,
      part: 'floor',
    });
  }
  // Le sol reste derrière les corps : profondeur infinie, dans l'ordre de dessin
  const tile = (a: Vec3, b: Vec3) => {
    const s = segment(camera, a, b, 0.6);
    if (s) shapes.push({ ...s, depth: Infinity, part: 'grid' });
  };
  for (let x = -w + TILE_CM; x < w; x += TILE_CM) tile(vec(x, -d, 0), vec(x, d, 0));
  for (let y = -d + TILE_CM; y < d; y += TILE_CM) tile(vec(-w, y, 0), vec(w, y, 0));
  corner.forEach((from, i) => {
    const s = segment(camera, from, corner[(i + 1) % 4], i === audience ? 6 : 1.5);
    if (s) shapes.push({ ...s, depth: Infinity, part: i === audience ? 'audience' : 'floor' });
  });
  // Ombre portée : la silhouette couchée au sol, lumière venant de l'avant gauche
  const cast = (p: Vec3) => vec(p.x + p.z * LIGHT.x, p.y + p.z * LIGHT.y, 0);
  for (const { skeleton: k } of poses) {
    const limbs: [Vec3, Vec3, number][] = [
      [k.pelvis, k.neck, 22],
      [k.neck, k.head, 18],
      [k.rightHip, k.rightKnee, 13],
      [k.rightKnee, k.rightFoot, 9],
      [k.leftHip, k.leftKnee, 13],
      [k.leftKnee, k.leftFoot, 9],
      [k.rightShoulder, k.rightElbow, 9],
      [k.rightElbow, k.rightHand, 7],
      [k.leftShoulder, k.leftElbow, 9],
      [k.leftElbow, k.leftHand, 7],
    ];
    for (const [a, b, width] of limbs) {
      const shadow = segment(camera, cast(a), cast(b), width);
      if (shadow) shapes.push({ ...shadow, depth: Infinity, part: 'shadow' });
    }
  }

  for (const pose of poses) {
    const s = pose.skeleton;
    const own = pose.fighterId === eyesOf;
    // Terme sans geste : translucide même avec une place écrite
    const faded = !!pose.unknownLabel || pose.origin === 'unknown';
    const mark = { fighterId: pose.fighterId, ...(faded && { faded }) };
    const depthOf = (p: Vec3) => view(camera, p).z;
    // Le côté le plus loin est assombri : on distingue les deux jambes et les deux bras
    const farRight = depthOf(s.rightHip) > depthOf(s.leftHip) + 4;
    const farLeft = depthOf(s.leftHip) > depthOf(s.rightHip) + 4;
    const shade = (far: boolean) => ({ ...mark, ...(far && { far }) });
    // Membre effilé : des segments courts, de plus en plus fins
    const member = (a: Vec3, b: Vec3, fromCm: number, toCm: number, far = false) => {
      const along = (k: number) =>
        vec(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
      for (let i = 0; i < 6; i++) {
        const width = fromCm + ((toCm - fromCm) * (i + 0.5)) / 6;
        const line = segment(camera, along(i / 6), along((i + 1) / 6), width);
        if (line) shapes.push({ ...line, ...shade(far), part: 'body' });
      }
    };
    const ball = (
      p: Vec3,
      radius: number,
      part: 'head' | 'mask' | 'hand' | 'guard' | 'foot',
      far = false,
      nearer = 0
    ) => {
      const found = disc(camera, p, radius);
      const color = part === 'head' || part === 'mask' ? pose.look?.mask : undefined;
      if (found) {
        const depth = found.depth - nearer;
        shapes.push({ ...found, depth, ...shade(far), ...(color && { color }), part });
      }
    };
    const towards = (p: Vec3, ahead: number, up: number) =>
      fromBody(p.x, p.y, pose.at.facingDeg, ahead, 0, p.z + up);
    const arm = (shoulder: Vec3, elbow: Vec3, hand: Vec3, far: boolean) => {
      member(shoulder, elbow, 11, 8, far);
      member(elbow, hand, 8, 6, far);
      ball(hand, 5, 'hand', far, 1);
    };
    // Pied arrière à angle droit, comme en garde ; il se remet dans l'axe en passant devant
    const forward = fromBody(0, 0, pose.at.facingDeg, 1, 0, 0);
    const lead =
      (s.rightFoot.x - s.leftFoot.x) * forward.x + (s.rightFoot.y - s.leftFoot.y) * forward.y;
    const turnOut = 65 * Math.max(0, Math.min(1, lead / 40));
    const leg = (hip: Vec3, knee: Vec3, foot: Vec3, far: boolean, out: number) => {
      const ankle = vec(foot.x, foot.y, foot.z + 8);
      member(hip, knee, 16, 11, far);
      member(knee, ankle, 11, 7, far);
      ball(ankle, 4, 'foot', far);
      // Chaussure : semelle du talon à la pointe, empeigne jusqu'à la cheville
      const toe = (ahead: number, up: number) =>
        fromBody(foot.x, foot.y, pose.at.facingDeg + out, ahead, 0, foot.z + up);
      const piece = (a: Vec3, b: Vec3, width: number) => {
        const line = segment(camera, a, b, width);
        if (line) shapes.push({ ...line, depth: line.depth - 1, ...shade(far), part: 'shoe' });
      };
      piece(toe(-6, 3), toe(18, 3), 6);
      piece(toe(-2, 7), toe(9, 5), 8);
    };
    arm(s.rightShoulder, s.rightElbow, s.rightHand, farRight);
    arm(s.leftShoulder, s.leftElbow, s.leftHand, farLeft);
    for (const { base, tip, kind, hand } of pose.blades) {
      const { width, guard, quillon, double } = WEAPON_LOOK[kind];
      const color = hand === 'right' ? pose.look?.bladeRight : pose.look?.bladeLeft;
      const paint = {
        ...(color && { color }),
        ...(pose.look?.glow && { glow: true }),
      };
      // Arme double : la seconde lame prolonge la première derrière la main
      const ends = double
        ? [tip, vec(2 * base.x - tip.x, 2 * base.y - tip.y, 2 * base.z - tip.z)]
        : [tip];
      for (const end of ends) {
        const line = segment(camera, base, end, width);
        if (line) shapes.push({ ...line, ...mark, ...paint, part: 'blade' });
      }
      if (quillon) {
        // Perpendiculaires à la lame et à la verticale (vers le haut si la lame est verticale)
        const d = sub(tip, base);
        const flat = Math.hypot(d.x, d.y);
        const side = flat > 1 ? vec(-d.y / flat, d.x / flat, 0) : vec(1, 0, 0);
        const out = (k: number) =>
          vec(base.x + side.x * k, base.y + side.y * k, base.z + side.z * k);
        const bar = segment(camera, out(-quillon), out(quillon), 2);
        if (bar) shapes.push({ ...bar, depth: bar.depth - 2, ...mark, part: 'guard' });
      }
      if (guard) ball(base, guard, 'guard', false, 2);
    }
    leg(s.rightHip, s.rightKnee, s.rightFoot, farRight, 0);
    leg(s.leftHip, s.leftKnee, s.leftFoot, farLeft, turnOut);
    // Ses propres tête et buste boucheraient la vue
    if (!own) {
      member(s.rightShoulder, s.leftShoulder, 13, 13);
      member(s.pelvis, s.neck, 20, 28);
      member(s.rightHip, s.leftHip, 16, 16);
      ball(s.head, 12, 'head');
      // Grille du masque, tournée vers l'avant : elle dit de quel côté il regarde
      const face = towards(s.head, 4, -1);
      if (depthOf(face) < depthOf(s.head) + 3) ball(face, 8, 'mask', false, 14);
    }
    if (pose.contact) {
      const found = disc(camera, pose.contact, 8);
      if (found) shapes.push({ ...found, fighterId: pose.fighterId, part: 'contact' });
    }
  }
  // Décor : son emprise au sol ; figurant : une silhouette immobile, sans numéro
  for (const item of setting?.decor ?? []) {
    const hw = item.widthCm / 2;
    const hd = item.depthCm / 2;
    const base = [
      vec(item.xCm - hw, item.yCm - hd, 0),
      vec(item.xCm + hw, item.yCm - hd, 0),
      vec(item.xCm + hw, item.yCm + hd, 0),
      vec(item.xCm - hw, item.yCm + hd, 0),
    ];
    base.forEach((from, i) => {
      const s = segment(camera, from, base[(i + 1) % 4], 4);
      if (s) shapes.push({ ...s, part: 'floor' });
    });
  }
  for (const { at } of setting?.extras ?? []) {
    const body = segment(camera, vec(at.xCm, at.yCm, 0), vec(at.xCm, at.yCm, 140), 30);
    if (body) shapes.push({ ...body, part: 'body', faded: true });
    const head = disc(camera, vec(at.xCm, at.yCm, 160), 12);
    if (head) shapes.push({ ...head, part: 'head', faded: true });
  }
  return shapes.sort((a, b) => b.depth - a.depth);
}
