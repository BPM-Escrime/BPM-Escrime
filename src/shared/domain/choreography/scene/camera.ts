/**
 * BPM - Escrime - Caméra et projection en perspective d'une scène (docs/adr/0123) : `(poses,
 * caméra) → segments et disques` en coordonnées d'écran, du plus loin au plus proche. Pur.
 * Licensed under GPL-3.0
 */
import type { ChoreographyStage } from '../choreography.types';
import { fromBody, vec, type Vec3 } from './geometry';
import { quillons, WEAPON_STYLES } from './weapons';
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
      part:
        | 'body'
        | 'shoe'
        | 'blade'
        | 'guard'
        | 'belt'
        | 'bib'
        | 'thumb'
        | 'trail'
        | 'shadow'
        | 'floor'
        | 'grid'
        | 'audience';
      /** Opacité d'une traînée de lame : la plus ancienne est la plus pâle */
      fade?: number;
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
export function orbitCamera(
  yawDeg: number,
  pitchDeg: number,
  distanceCm: number,
  target: { x: number; y: number } = { x: 0, y: 0 }
): Camera {
  const camera = aim(vec(0, 0, 100), yawDeg, pitchDeg, 700);
  const f = camera.forward;
  camera.position = vec(
    target.x - f.x * distanceCm,
    target.y - f.y * distanceCm,
    100 - f.z * distanceCm
  );
  return camera;
}

/** Point suivi : au milieu des combattants */
export function sceneCenter(poses: readonly FighterPose[]): { x: number; y: number } {
  const n = poses.length || 1;
  return {
    x: poses.reduce((sum, p) => sum + p.skeleton.pelvis.x, 0) / n,
    y: poses.reduce((sum, p) => sum + p.skeleton.pelvis.y, 0) / n,
  };
}

/** Recul de départ qui cadre les combattants : près pour un duel, plus loin s'ils sont étalés */
export function fitDistance(poses: readonly FighterPose[]): number {
  // La caméra libre vise le centre du plateau : c'est de lui qu'on mesure l'étalement
  const reach = Math.max(
    0,
    ...poses.map(p => Math.hypot(p.skeleton.pelvis.x, p.skeleton.pelvis.y))
  );
  return Math.round(Math.max(550, Math.min(1400, 370 + reach * 2)));
}

/** Vues prêtes : cap et plongée, en degrés, selon le côté du public */
export function viewPresets(audience: ChoreographyStage['audience']) {
  const yaw = { front: 0, back: 180, left: -90, right: 90 }[audience];
  const side = yaw >= 90 ? yaw - 90 : yaw + 90;
  return {
    audience: { yaw, pitch: 12 },
    side: { yaw: side, pitch: 12 },
    above: { yaw, pitch: 80 },
  };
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

/** Carreaux d'un mètre : on voit de combien un combattant se déplace */
const TILE_CM = 100;
/** Décalage de l'ombre au sol par centimètre de hauteur */
const LIGHT = { x: 0.3, y: 0.2 };
/** Segments d'un membre effilé : assez pour que le bord reste lisse */
const TAPER = 10;

/** Plateau, bord du public, combattants et contacts ; `eyesOf` : combattant qui regarde */
export function projectScene(
  poses: readonly FighterPose[],
  stage: ChoreographyStage,
  camera: Camera,
  eyesOf?: number,
  setting?: StageSetting,
  /** Poses des instants précédents, de la plus ancienne à la plus récente : traînée des lames */
  past: readonly (readonly FighterPose[])[] = []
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
      [k.rightShoulder, k.leftShoulder, 12],
      [k.rightHip, k.leftHip, 14],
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
      // Translucide : un seul segment, des segments recouverts cumuleraient leur opacité
      const parts = faded ? 1 : TAPER;
      for (let i = 0; i < parts; i++) {
        const width = fromCm + ((toCm - fromCm) * (i + 0.5)) / parts;
        const line = segment(camera, along(i / parts), along((i + 1) / parts), width);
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
      // Pouce : dans le prolongement de l'avant-bras, relevé
      const reach = Math.hypot(hand.x - elbow.x, hand.y - elbow.y, hand.z - elbow.z) || 1;
      const tip = vec(
        hand.x + ((hand.x - elbow.x) * 6) / reach,
        hand.y + ((hand.y - elbow.y) * 6) / reach,
        hand.z + ((hand.z - elbow.z) * 6) / reach + 3
      );
      const thumb = segment(camera, hand, tip, 3.5);
      if (thumb) shapes.push({ ...thumb, depth: thumb.depth - 1, ...shade(far), part: 'thumb' });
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
    for (const { base, tip, kind, hand, rear } of pose.blades) {
      const { width, guard, quillon } = WEAPON_STYLES[kind];
      const color = hand === 'right' ? pose.look?.bladeRight : pose.look?.bladeLeft;
      const paint = {
        ...(color && { color }),
        ...(pose.look?.glow && { glow: true }),
      };
      const line = segment(camera, base, tip, width);
      if (line) shapes.push({ ...line, ...mark, ...paint, part: 'blade' });
      // Arme double : une seule garde pour les deux lames
      if (rear) continue;
      if (quillon) {
        const bar = segment(camera, ...quillons(base, tip, quillon), 2);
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
      const piece = (a: Vec3, b: Vec3, width: number, part: 'belt' | 'bib', nearer: number) => {
        const line = segment(camera, a, b, width);
        const color = part === 'bib' ? pose.look?.mask : undefined;
        if (line) {
          const depth = line.depth - nearer;
          shapes.push({ ...line, depth, ...mark, ...(color && { color }), part });
        }
      };
      // Ceinture : un anneau autour de la taille, sa moitié arrière cachée par le buste
      const waist = vec(s.pelvis.x, s.pelvis.y, s.pelvis.z + 7);
      const lifted = (p: Vec3) => vec(p.x, p.y, waist.z);
      const ring = [
        lifted(s.rightHip),
        towards(waist, 11, 0),
        lifted(s.leftHip),
        towards(waist, -11, 0),
      ];
      ring.forEach((from, i) => piece(from, ring[(i + 1) % 4], 4, 'belt', 3));
      // Bavette du masque, sur le haut de la poitrine
      piece(towards(s.head, 4, -9), towards(s.head, 5, -13), 12, 'bib', 12);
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
  // Traînée : le chemin parcouru par chaque pointe aux instants précédents
  const moments = [...past, poses];
  for (const [i, pose] of poses.entries()) {
    for (const blade of pose.blades) {
      const tips = moments.map(
        m => m[i]?.blades.find(b => b.hand === blade.hand && b.rear === blade.rear)?.tip
      );
      for (let k = 0; k + 1 < tips.length; k++) {
        const [a, b] = [tips[k], tips[k + 1]];
        if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) < 3) continue;
        const line = segment(camera, a, b, 1.6 + (2 * (k + 1)) / tips.length);
        const color = blade.hand === 'right' ? pose.look?.bladeRight : pose.look?.bladeLeft;
        // Traînée d'un mannequin translucide : pâle comme lui
        const ghost = !!pose.unknownLabel || pose.origin === 'unknown';
        const fade = ((ghost ? 0.25 : 0.6) * (k + 1)) / (tips.length - 1);
        if (line) {
          shapes.push({
            ...line,
            fighterId: pose.fighterId,
            ...(color && { color }),
            fade,
            part: 'trail',
          });
        }
      }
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
