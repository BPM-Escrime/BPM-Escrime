/**
 * BPM - Escrime - Zone visée → point du corps (docs/adr/0123). L'emplacement des zones ASL 1 à 6
 * est **non confirmé** : la scène le signale jusqu'à validation par un référent.
 * Licensed under GPL-3.0
 */
import type { Skeleton } from './scene';
import { lerp, vec, type Vec3 } from './geometry';

type Point = (s: Skeleton) => Vec3;

const between = (a: Vec3, b: Vec3, t = 0.5): Vec3 =>
  vec(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));

const CHEST: Point = s => between(s.pelvis, s.neck, 0.7);

const NAMED: Readonly<Record<string, Point>> = {
  tête: s => s.head,
  figure: s => s.head,
  visage: s => s.head,
  épaule: s => s.rightShoulder,
  poitrine: CHEST,
  flanc: s => between(s.leftHip, s.leftShoulder, 0.35),
  ventre: s => between(s.pelvis, s.neck, 0.25),
  cuisse: s => between(s.rightHip, s.rightKnee),
  tibia: s => between(s.rightKnee, s.rightFoot),
  pied: s => s.rightFoot,
};

/** Non confirmé par un référent ASL */
const ASL: Readonly<Record<string, Point>> = {
  '1': s => s.head,
  '2': s => between(s.rightShoulder, s.rightElbow),
  '3': s => between(s.leftShoulder, s.leftElbow),
  '4': s => between(s.rightHip, s.rightShoulder, 0.35),
  '5': s => between(s.leftHip, s.leftShoulder, 0.35),
  '6': s => between(s.rightHip, s.rightKnee),
};

/** Point visé ; zone vide ou inconnue : la poitrine. Une zone combinée vise sa première zone. */
export function zonePoint(zone: string, s: Skeleton): { point: Vec3; unconfirmed: boolean } {
  const label = zone.trim().toLocaleLowerCase();
  const asl = /^zone\s*([1-6])/.exec(label);
  if (asl) return { point: ASL[asl[1]](s), unconfirmed: true };
  return { point: (NAMED[label] ?? CHEST)(s), unconfirmed: false };
}
