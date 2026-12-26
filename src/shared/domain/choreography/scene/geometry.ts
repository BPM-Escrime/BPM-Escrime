/**
 * BPM - Escrime - Géométrie de la scène (docs/adr/0123) : centimètres, origine au centre, x vers la
 * droite, y vers le fond, z vers le haut ; angle en degrés, 0 vers +x, sens direct vu de dessus.
 * Licensed under GPL-3.0
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
const sub = (a: Vec3, b: Vec3): Vec3 => vec(a.x - b.x, a.y - b.y, a.z - b.z);
const add = (a: Vec3, b: Vec3): Vec3 => vec(a.x + b.x, a.y + b.y, a.z + b.z);
const scale = (a: Vec3, k: number): Vec3 => vec(a.x * k, a.y * k, a.z * k);
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const length = (a: Vec3): number => Math.sqrt(dot(a, a));

export const distance = (a: Vec3, b: Vec3): number => length(sub(a, b));

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Interpolation d'angle par le plus court chemin, résultat dans [0, 360[ */
export function lerpAngle(from: number, to: number, t: number): number {
  const delta = ((((to - from) % 360) + 540) % 360) - 180;
  return (((from + delta * t) % 360) + 360) % 360;
}

/** Point exprimé devant / à gauche / au-dessus d'un corps placé en (x, y) et tourné de `facing` */
export function fromBody(
  x: number,
  y: number,
  facingDeg: number,
  ahead: number,
  left: number,
  up: number
): Vec3 {
  const a = (facingDeg * Math.PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  return vec(x + ahead * cos - left * sin, y + ahead * sin + left * cos, up);
}

/** Écart des pieds possible à cette hauteur de bassin : au-delà, ramené à la limite (ADR-0123) */
export function reachableStride(stride: number, pelvisUp: number, leg: number): number {
  return Math.min(stride, 2 * Math.sqrt(Math.max(0, leg * leg - pelvisUp * pelvisUp)));
}

/**
 * Articulation intermédiaire (coude, genou) d'un membre de deux segments, pliée vers `bend`.
 * Extrémité hors de portée : le membre est tendu vers elle.
 */
export function solveJoint(root: Vec3, end: Vec3, first: number, second: number, bend: Vec3): Vec3 {
  const span = sub(end, root);
  const d = Math.max(1e-6, Math.min(length(span), first + second - 1e-6));
  const axis = scale(span, 1 / Math.max(1e-6, length(span)));
  const along = (first * first - second * second + d * d) / (2 * d);
  const off = Math.sqrt(Math.max(0, first * first - along * along));
  const side = sub(bend, scale(axis, dot(bend, axis)));
  const n = length(side);
  return add(add(root, scale(axis, along)), n < 1e-6 ? vec(0, 0, 0) : scale(side, off / n));
}
