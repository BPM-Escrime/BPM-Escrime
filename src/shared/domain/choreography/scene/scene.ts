/**
 * BPM - Escrime - Scène d'une chorégraphie à un instant (docs/adr/0123) : `(document, instant) →
 * squelettes et lames` en points 3D. Pur : ni interface, ni horloge.
 * Une valeur écrite dans le document l'emporte sur la valeur déduite ; chaque pose dit son origine.
 * Licensed under GPL-3.0
 */
import type {
  Choreography,
  ChoreographyMove,
  ChoreographyPosition,
  ChoreographyStage,
  WeaponKind,
  FighterLook,
} from '../choreography.types';
import { GUARD_HAND, techniqueAt, type Mark, type TechniqueGesture } from './techniques';
import { footworkFor, techniqueFor } from './custom';
import { feetAt, type Feet } from './feet';
import { zonePoint } from './zones';
import { footworkAt, GUARD_STRIDE, type FootworkKey } from './footwork';
import {
  distance,
  fromBody,
  lerp,
  lerpAngle,
  reachableStride,
  solveJoint,
  vec,
  type Vec3,
} from './geometry';

export const DEFAULT_ACTION_MS = 1000;
/** Temps de lecture d'une réplique, pour une action sans durée écrite */
const SPEECH_CHAR_MS = 60;
const SPEECH_MAX_MS = 10_000;

/** Durée déduite : celle d'une action, allongée pour lire sa réplique la plus longue */
function deducedMs(moves: readonly ChoreographyMove[]): number {
  const chars = Math.max(0, ...moves.map(m => m.speech?.trim().length ?? 0));
  return Math.max(DEFAULT_ACTION_MS, Math.min(SPEECH_MAX_MS, chars * SPEECH_CHAR_MS));
}
export const DEFAULT_STAGE: ChoreographyStage = { widthCm: 800, depthCm: 600, audience: 'front' };

export interface TimelineStep {
  sequence: number;
  action: number;
  startMs: number;
  durationMs: number;
}

export type PoseOrigin = 'written' | 'deduced' | 'unknown';

export interface Skeleton {
  head: Vec3;
  neck: Vec3;
  pelvis: Vec3;
  rightShoulder: Vec3;
  leftShoulder: Vec3;
  rightElbow: Vec3;
  leftElbow: Vec3;
  rightHand: Vec3;
  leftHand: Vec3;
  rightHip: Vec3;
  leftHip: Vec3;
  rightKnee: Vec3;
  leftKnee: Vec3;
  rightFoot: Vec3;
  leftFoot: Vec3;
}

export interface Blade {
  hand: 'right' | 'left';
  kind: WeaponKind;
  /** Seconde lame d’une arme double */
  rear?: boolean;
  base: Vec3;
  tip: Vec3;
}

export interface FighterPose {
  fighterId: number;
  origin: PoseOrigin;
  /** Déplacement sans geste connu, à afficher avec le mannequin translucide */
  unknownLabel?: string;
  /** Réplique de l'action en cours */
  speech?: string;
  /** Un temps du geste dépassait la portée des jambes : ramené à la limite */
  limited?: boolean;
  /** La lame n'atteint pas la zone visée, pas compris */
  outOfMeasure?: boolean;
  /** La zone visée a un emplacement non confirmé */
  zoneUnconfirmed?: boolean;
  /** Point de rencontre de la parade avec la lame qu'elle arrête */
  contact?: Vec3;
  /** Combattant que la frappe en cours vise, et main qui frappe */
  attacks?: number;
  /** Moment de l'action (0 à 1) où la frappe en cours touche */
  contactAt?: number;
  /** Demi-durée de la fenêtre de ce contact (part de l'action) */
  contactSpan?: number;
  attackHand?: 'right' | 'left';
  at: ChoreographyPosition;
  skeleton: Skeleton;
  blades: Blade[];
  look?: FighterLook;
}

/** Actions à la suite, avec les pauses ; un `startMs` de phrase ne peut que retarder */
export function timeline(doc: Choreography): TimelineStep[] {
  const steps: TimelineStep[] = [];
  let cursor = 0;
  doc.sequences.forEach((s, sequence) => {
    cursor = Math.max(cursor, s.startMs ?? 0);
    s.actions.forEach((a, action) => {
      const durationMs = a.durationMs ?? deducedMs(a.moves);
      steps.push({ sequence, action, startMs: cursor, durationMs });
      cursor += durationMs;
    });
    cursor += s.pauseMs ?? 0;
  });
  return steps;
}

export function sceneDuration(doc: Choreography): number {
  const steps = timeline(doc);
  const last = steps[steps.length - 1];
  return last ? last.startMs + last.durationMs : 0;
}

/** Départ écrit, sinon combattants répartis en cercle, tournés vers le centre */
export function startPosition(doc: Choreography, index: number): ChoreographyPosition {
  const written = doc.fighters[index]?.start;
  if (written) return written;
  const n = doc.fighters.length;
  if (n < 2) return { xCm: 0, yCm: 0, facingDeg: 0 };
  const angle = 180 + (360 * index) / n;
  const radius = n === 2 ? 150 : 200;
  const a = (angle * Math.PI) / 180;
  return {
    xCm: Math.round(radius * Math.cos(a)) || 0,
    yCm: Math.round(radius * Math.sin(a)) || 0,
    facingDeg: Math.round(angle + 180) % 360,
  };
}

interface Placement {
  at: ChoreographyPosition;
  lift: number;
  stride: number;
  feet?: Feet;
}

/** Coordonnée déduite arrêtée au bord du plateau ; qui est déjà dehors (écrit) ne s'éloigne plus */
const onStage = (value: number, from: number, sizeCm: number): number =>
  Math.max(Math.min(-sizeCm / 2, from), Math.min(Math.max(sizeCm / 2, from), value));

/** Placement d'un combattant à la fraction `t` d'un mouvement parti de `from` */
function place(
  doc: Choreography,
  from: ChoreographyPosition,
  move: ChoreographyMove | undefined,
  t: number
): Placement {
  const gesture = move && footworkFor(doc, move.footwork);
  const k: FootworkKey = gesture
    ? footworkAt(gesture, t)
    : { at: t, ahead: 0, left: 0, turn: 0, lift: 0, stride: GUARD_STRIDE };
  const p = fromBody(from.xCm, from.yCm, from.facingDeg, k.ahead, k.left, 0);
  const { widthCm, depthCm } = doc.stage ?? DEFAULT_STAGE;
  const at = {
    xCm: onStage(p.x, from.xCm, widthCm),
    yCm: onStage(p.y, from.yCm, depthCm),
    facingDeg: (((from.facingDeg + k.turn) % 360) + 360) % 360,
  };
  const to = move?.position;
  if (!to) {
    const feet = gesture ? feetAt(gesture, t) : undefined;
    return { at, lift: k.lift, stride: feet?.stride ?? k.stride, feet };
  }
  // Place écrite : le geste garde sa forme et finit exactement là
  const end = place(doc, from, { ...move, position: undefined }, 1).at;
  // Les appuis suivent le trajet réellement fait, dans le repère du départ
  const dx = to.xCm - end.xCm;
  const dy = to.yCm - end.yCm;
  const facing = (from.facingDeg * Math.PI) / 180;
  const feet =
    gesture &&
    feetAt(gesture, t, {
      ahead: dx * Math.cos(facing) + dy * Math.sin(facing),
      left: dy * Math.cos(facing) - dx * Math.sin(facing),
      turn: ((((to.facingDeg - end.facingDeg) % 360) + 540) % 360) - 180,
    });
  return {
    at: {
      xCm: at.xCm + dx * t,
      yCm: at.yCm + dy * t,
      facingDeg: lerpAngle(at.facingDeg, at.facingDeg + (to.facingDeg - end.facingDeg), t),
    },
    lift: k.lift,
    stride: feet?.stride ?? k.stride,
    feet,
  };
}

const PELVIS_UP = 85;
export const SEGMENT_LEG_CM = 46;
const BLADE_CM: Readonly<Record<WeaponKind, number>> = {
  none: 0,
  saber: 100,
  staffSaber: 90,
  sword: 100,
  dagger: 35,
  staff: 90,
  other: 80,
};

const PELVIS_MIN = 20;

/** Bassin et écart des pieds tenus dans la portée des jambes ; `limited` : un des deux a été ramené */
export function legReach(
  lift: number,
  wanted: number
): { height: number; stride: number; limited: boolean } {
  const asked = PELVIS_UP + Math.min(0, lift);
  const height = Math.max(PELVIS_MIN, asked);
  const stride = reachableStride(wanted, height, 2 * SEGMENT_LEG_CM);
  return { height, stride, limited: height > asked || stride < wanted - 0.5 };
}

const ARM = { upper: 30, lower: 28 };
/** Ajustement de mesure borné : pas en arrière ou en avant au moment de la frappe (cm) */
const MEASURE = { back: -40, forward: 70, lean: 25, tolerance: 8 };
/** Écart sous lequel deux lames se touchent (cm) */
const TOUCH_CM = 6;

/** Mains posées par les gestes en cours ; à défaut, la garde */
interface Hands {
  right?: Vec3;
  left?: Vec3;
  /** Pied droit levé par un geste */
  rightFoot?: Vec3;
  /** Buste porté en avant (cm) */
  lean?: number;
  /** Buste baissé (cm, négatif) et tourné (degrés) */
  crouch?: number;
  twist?: number;
}

/** Mannequin en garde, mains aux points donnés par les gestes */
function body(
  { at, lift, stride: wanted, feet }: Placement,
  hands: Hands = {}
): Skeleton & { limited: boolean } {
  const point = (ahead: number, left: number, up: number): Vec3 =>
    fromBody(at.xCm, at.yCm, at.facingDeg, ahead, left, up);
  const ahead = point(1, 0, 0);
  const origin = point(0, 0, 0);
  const forward = vec(ahead.x - origin.x, ahead.y - origin.y, 0);
  const down = vec(0, 0, -1);
  const { height, stride, limited } = legReach(lift, wanted);
  const air = Math.max(0, lift);
  const crouch = hands.crouch ?? 0;
  const low = Math.max(PELVIS_MIN, height + crouch);
  const sunk = low > height + crouch + 0.5;
  // En marchant, le bassin descend : le pied posé reste au sol au lieu d'être tiré en l'air
  const spread = (side: 1 | -1, o?: Feet['right']): number =>
    o ? Math.hypot((side * stride) / 2 + o.ahead, o.left) : 0;
  const widest = Math.max(spread(1, feet?.right), spread(-1, feet?.left));
  const room = Math.sqrt(Math.max(0, (2 * SEGMENT_LEG_CM) ** 2 - widest ** 2));
  const waist = (feet ? Math.max(PELVIS_MIN, Math.min(low, room)) : low) + air;
  const pelvis = point(0, 0, waist);
  const rightHip = point(0, -12, waist);
  const leftHip = point(0, 12, waist);
  const lean = hands.lean ?? 0;
  const twist = ((hands.twist ?? 0) * Math.PI) / 180;
  const across = { ahead: 20 * Math.sin(twist), left: 20 * Math.cos(twist) };
  const rightShoulder = point(lean + across.ahead, -across.left, waist + 52);
  const leftShoulder = point(lean - across.ahead, across.left, waist + 52);
  // La main ne dépasse jamais la portée du bras : ramenée à la limite et signalé
  let stretched = false;
  const within = (shoulder: Vec3, hand: Vec3): Vec3 => {
    const max = ARM.upper + ARM.lower;
    if (distance(shoulder, hand) <= max + 0.5) return hand;
    stretched = true;
    return toward(shoulder, hand, max);
  };
  const rightHand = within(rightShoulder, hands.right ?? point(38, -20, waist + 25));
  const leftHand = within(leftShoulder, hands.left ?? point(-5, 30, waist + 10));
  // Un pied levé par un geste ne dépasse pas la jambe
  const kick = (foot: Vec3): Vec3 => {
    if (distance(rightHip, foot) <= 2 * SEGMENT_LEG_CM + 0.5) return foot;
    stretched = true;
    return toward(rightHip, foot, 2 * SEGMENT_LEG_CM);
  };
  // Appuis du déplacement, ramenés à la longueur de la jambe
  const planted = (hip: Vec3, ahead: number, left: number, o?: Feet['right']): Vec3 => {
    const foot = point(ahead + (o?.ahead ?? 0), left + (o?.left ?? 0), air + (o?.up ?? 0));
    return distance(hip, foot) <= 2 * SEGMENT_LEG_CM ? foot : toward(hip, foot, 2 * SEGMENT_LEG_CM);
  };
  const rightFoot = hands.rightFoot
    ? kick(hands.rightFoot)
    : planted(rightHip, stride / 2, -12, feet?.right);
  const leftFoot = planted(leftHip, -stride / 2, 12, feet?.left);
  return {
    head: point(lean, 0, waist + 74),
    neck: point(lean, 0, waist + 55),
    pelvis,
    rightShoulder,
    leftShoulder,
    rightElbow: solveJoint(rightShoulder, rightHand, ARM.upper, ARM.lower, down),
    leftElbow: solveJoint(leftShoulder, leftHand, ARM.upper, ARM.lower, down),
    rightHand,
    leftHand,
    rightHip,
    leftHip,
    rightKnee: solveJoint(rightHip, rightFoot, SEGMENT_LEG_CM, SEGMENT_LEG_CM, forward),
    leftKnee: solveJoint(leftHip, leftFoot, SEGMENT_LEG_CM, SEGMENT_LEG_CM, forward),
    rightFoot,
    leftFoot,
    limited: limited || stretched || sunk,
  };
}

const toward = (from: Vec3, to: Vec3, length: number): Vec3 => {
  const d = Math.max(1e-6, distance(from, to));
  return vec(
    from.x + ((to.x - from.x) * length) / d,
    from.y + ((to.y - from.y) * length) / d,
    from.z + ((to.z - from.z) * length) / d
  );
};
const between = (a: Vec3, b: Vec3, k: number): Vec3 =>
  vec(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));
const delta = (from: Vec3, to: Vec3): Vec3 => vec(to.x - from.x, to.y - from.y, to.z - from.z);

/** Distance d'un point au segment [a, b] */
function offSegment(p: Vec3, a: Vec3, b: Vec3): number {
  const d = delta(a, b);
  const v = delta(a, p);
  const size = d.x * d.x + d.y * d.y + d.z * d.z;
  const k = Math.max(0, Math.min(1, (v.x * d.x + v.y * d.y + v.z * d.z) / Math.max(1e-6, size)));
  return distance(p, between(a, b, k));
}

const SIDES = ['right', 'left'] as const;
type Side = (typeof SIDES)[number];

/** Armes tenues ; sans choix écrit, celle de la discipline à droite */
export function weaponsOf(doc: Choreography, index: number): Record<Side, WeaponKind> {
  return (
    doc.fighters[index].weapons ?? {
      right: doc.discipline === 'artistic' ? 'sword' : 'saber',
      left: 'none',
    }
  );
}

/** Geste en cours d'une main */
interface Acting {
  side: Side;
  gesture: TechniqueGesture;
  zone: string;
  target: number;
}

interface State {
  index: number;
  placement: Placement;
  origin: PoseOrigin;
  unknownLabel?: string;
  speech?: string;
  /** Avancement dans l'action en cours (0 à 1) */
  t: number;
  acting: Acting[];
}

/** Placement avancé de `offset`, et mains et pointes telles que les gestes les écrivent */
function posed(state: State, offset: number) {
  const { at, lift, stride } = state.placement;
  const moved = fromBody(at.xCm, at.yCm, at.facingDeg, offset, 0, 0);
  const placement = { ...state.placement, at: { ...at, xCm: moved.x, yCm: moved.y } };
  const height = legReach(lift, stride).height;
  const base = height + Math.max(0, lift);
  // La flexion est celle du corps : la plus profonde des deux mains, bassin tenu au-dessus du sol
  const crouch = Math.min(0, ...state.acting.map(a => techniqueAt(a.gesture, state.t).crouch ?? 0));
  const sunk = Math.max(PELVIS_MIN, height + crouch) - height;
  const hands: Hands = {};
  if (crouch) hands.crouch = crouch;
  const aims: Partial<Record<Side, Vec3>> = {};
  for (const a of state.acting) {
    const key = techniqueAt(a.gesture, state.t);
    const mirrored = (m: Mark): Mark => (a.side === 'left' ? { ...m, left: -m.left } : m);
    const hand = mirrored(key.hand);
    const aim = mirrored(key.aim);
    if (key.twist) hands.twist = a.side === 'left' ? -key.twist : key.twist;
    if (key.lean) hands.lean = key.lean;
    const up = base + sunk + hand.up;
    hands[a.side] = fromBody(moved.x, moved.y, at.facingDeg, hand.ahead, hand.left, up);
    aims[a.side] = fromBody(0, 0, at.facingDeg, aim.ahead, aim.left, aim.up);
    const w = reachWeight(state.t, a.gesture.contactAt, contactSpan(a.gesture));
    const { foot, lean } = a.gesture;
    if (foot && w > 0) {
      const rest = fromBody(moved.x, moved.y, at.facingDeg, stride / 2, -12, Math.max(0, lift));
      const up = fromBody(moved.x, moved.y, at.facingDeg, foot.ahead, foot.left, base + foot.up);
      hands.rightFoot = between(rest, up, w);
    }
    if (lean && w > 0) hands.lean = lean * w;
  }
  return { placement, hands, aims };
}

/** Lames : direction du geste, sinon pointe devant et haute */
function blades(
  doc: Choreography,
  index: number,
  facingDeg: number,
  s: Skeleton,
  aims: Partial<Record<Side, Vec3>>
): Blade[] {
  const weapons = weaponsOf(doc, index);
  return SIDES.flatMap(hand => {
    const kind = weapons[hand];
    if (kind === 'none') return [];
    const base = hand === 'right' ? s.rightHand : s.leftHand;
    const { ahead, left, up } = GUARD_HAND.aim;
    const d = aims[hand] ?? fromBody(0, 0, facingDeg, ahead, left, up);
    const tip = toward(base, vec(base.x + d.x, base.y + d.y, base.z + d.z), BLADE_CM[kind]);
    const front: Blade = { hand, kind, base, tip };
    if (kind !== 'staffSaber' && kind !== 'staff') return [front];
    // Arme double : la seconde lame prolonge la première derrière la main
    const back = vec(2 * base.x - tip.x, 2 * base.y - tip.y, 2 * base.z - tip.z);
    return [front, { hand, kind, base, tip: back, rear: true }];
  });
}

/** Adversaire visé : la cible écrite, sinon l'autre combattant d'un duel */
function targetOf(doc: Choreography, index: number, target: number): number {
  if (target > 0) return doc.fighters.findIndex(f => f.id === target);
  return doc.fighters.length === 2 ? 1 - index : -1;
}

/** Écart du contact à son temps voisin le plus proche : les autres temps restent tels qu'écrits */
const contactSpan = ({ keys, contactAt = 0.5 }: TechniqueGesture): number =>
  Math.min(0.25, ...keys.map(k => Math.abs(k.at - contactAt)).filter(d => d > 0.001));

/** Part du geste passée au contact : 0 en garde et en préparation, 1 autour du contact */
const reachWeight = (t: number, contactAt = 0.5, span = 0.25): number => {
  const half = Math.min(span, contactAt, 1 - contactAt);
  return Math.max(0, Math.min(1, (half - Math.abs(t - contactAt)) / (0.8 * half)));
};

function pose(doc: Choreography, state: State, others: readonly FighterPose[]): FighterPose {
  const strike = state.acting.find(a => a.gesture.kind === 'strike');
  const me = doc.fighters[state.index].id;
  // La parade suit la frappe qu'elle arrête : même moment de contact
  const guard = state.acting.find(a => a.gesture.kind === 'parry');
  const attackers = guard ? others.filter(o => o.attacks === me) : [];
  const written = guard && doc.fighters.find(f => f.id === guard.target)?.id;
  const attacker = attackers.find(o => o.fighterId === written) ?? attackers[0];
  // Frappe et parade d'un même combattant ont chacune leur moment
  const contactAt = strike?.gesture.contactAt ?? 0.5;
  const span = strike && contactSpan(strike.gesture);
  const k = reachWeight(state.t, contactAt, span);
  const parryK = reachWeight(state.t, attacker?.contactAt ?? 0.5, attacker?.contactSpan);
  const length = (side: Side): number => {
    const kind = weaponsOf(doc, state.index)[side];
    return kind === 'none' ? 0 : BLADE_CM[kind];
  };
  let offset = 0;
  let lean = 0;
  let zoneUnconfirmed = false;
  let aimed: Vec3 | undefined;
  const victim = strike ? others[targetOf(doc, state.index, strike.target)] : undefined;
  if (strike && victim) {
    const zone = zonePoint(strike.zone, victim.skeleton);
    aimed = zone.point;
    zoneUnconfirmed = zone.unconfirmed;
    // La mesure : le pas comble, dans ses bornes, ce que bras et lame n'atteignent pas
    const probe = posed(state, 0);
    const rest = body(probe.placement, probe.hands);
    const shoulder = strike.side === 'right' ? rest.rightShoulder : rest.leftShoulder;
    const missing = distance(shoulder, aimed) - (ARM.upper + ARM.lower + length(strike.side));
    const step = Math.max(MEASURE.back, Math.min(MEASURE.forward, missing));
    lean = Math.max(0, Math.min(MEASURE.lean, missing - step));
    offset = step * k;
  }

  const { placement, hands, aims } = posed(state, offset);
  if (lean && k > 0) hands.lean = (hands.lean ?? 0) + lean * k;
  /** Fait passer une main et sa pointe vers la solution, selon l'avancement vers le contact */
  const blend = (side: Side, hand: Vec3, point: Vec3, k: number): void => {
    const solved = between(hands[side]!, hand, k);
    hands[side] = solved;
    aims[side] = between(aims[side]!, delta(solved, point), k);
  };
  if (strike && aimed && k > 0) {
    const s = body(placement, hands);
    const shoulder = strike.side === 'right' ? s.rightShoulder : s.leftShoulder;
    // Une feinte s'arrête en chemin ; un geste réglé moins ample atteint quand même la zone
    const goal = between(shoulder, aimed, strike.gesture.feint ? 0.7 : 1);
    const reach = distance(shoulder, goal) - length(strike.side);
    const arm = Math.max(15, Math.min(ARM.upper + ARM.lower, reach));
    blend(strike.side, toward(shoulder, goal, arm), goal, k);
  }

  // La parade répond à l'action : sa lame va sur la trajectoire de la lame qu'elle arrête
  const attack = attacker?.blades.find(b => b.hand === attacker.attackHand);
  let contact: Vec3 | undefined;
  if (guard && attack && parryK > 0) {
    const meet = between(attack.base, attack.tip, 0.7);
    const at = hands[guard.side]!;
    const reach = Math.min(distance(meet, at), length(guard.side) * 0.6);
    blend(guard.side, toward(meet, at, reach), meet, parryK);
  }

  const { limited, ...skeleton } = body(placement, hands);
  const held = blades(doc, state.index, placement.at.facingDeg, skeleton, aims);
  // La mesure se juge sur la pointe réellement posée au contact (orientation comprise)
  const tip = strike && held.find(b => b.hand === strike.side)?.tip;
  const outOfMeasure =
    k > 0.99 && !!aimed && !!tip && !strike!.gesture.feint
      ? distance(tip, aimed) > MEASURE.tolerance
      : false;
  // Contact seulement si les deux lames se touchent vraiment
  if (guard && attack && parryK > 0.99) {
    const meet = between(attack.base, attack.tip, 0.7);
    const mine = held.find(b => b.hand === guard.side);
    const hand = guard.side === 'right' ? skeleton.rightHand : skeleton.leftHand;
    const off = mine ? offSegment(meet, mine.base, mine.tip) : distance(meet, hand);
    if (off <= TOUCH_CM) contact = meet;
  }
  return {
    fighterId: me,
    origin: state.origin,
    ...(state.unknownLabel && { unknownLabel: state.unknownLabel }),
    ...(state.speech && { speech: state.speech }),
    ...(limited && { limited }),
    ...(outOfMeasure && { outOfMeasure }),
    ...(zoneUnconfirmed && { zoneUnconfirmed }),
    ...(contact && { contact }),
    ...(victim &&
      strike && {
        attacks: victim.fighterId,
        attackHand: strike.side,
        contactAt,
        contactSpan: span,
      }),
    at: placement.at,
    skeleton,
    blades: held,
    ...(doc.fighters[state.index].look && { look: doc.fighters[state.index].look }),
  };
}

/** Instant d'une action à montrer : celui de la première touche, sinon la mi-action */
export function keyInstant(doc: Choreography, step: TimelineStep): number {
  const middle = step.startMs + step.durationMs / 2;
  const hits = sceneAt(doc, middle).flatMap(p => p.contactAt ?? []);
  return hits.length ? step.startMs + step.durationMs * Math.min(...hits) : middle;
}

/** Part de l'action pendant laquelle on quitte la pose tenue à la fin de la précédente */
const SETTLE = 0.2;

/** Hauteur et écart hérités de l'action précédente (accroupi, saut, écart large), fondus au départ */
function settled(placement: Placement, held: Placement, t: number): Placement {
  const k = Math.min(1, t / SETTLE);
  const ease = (x: number): number => {
    const v = Math.max(0, Math.min(1, x));
    return v * v * (3 - 2 * v);
  };
  const left = 1 - ease(k);
  const lift = placement.lift + held.lift * left;
  const stride = placement.stride + (held.stride - GUARD_STRIDE) * left;
  // Écarts réellement posés, ramenés à la portée des jambes
  const before = legReach(held.lift, held.stride).stride;
  const now = legReach(lift, stride).stride;
  const after = legReach(placement.lift, placement.stride).stride;
  const moved = (before - after) / 2;
  return {
    ...placement,
    lift,
    stride,
    feet:
      // Condition constante pendant l'action : sinon la correction s'allume et s'éteint
      k < 1 && Math.abs(before - GUARD_STRIDE) > 2
        ? replaced(placement.feet, k, side => after / 2 + moved * (1 - ease(side)) - now / 2)
        : placement.feet,
  };
}

/** L'écart tenu se reprend un pied après l'autre : levé quand il bouge, immobile sinon */
function replaced(feet: Feet | undefined, k: number, spread: (own: number) => number): Feet {
  const hop = (x: number): number => 6 * Math.sin(Math.PI * Math.max(0, Math.min(1, x)));
  const still = { ahead: 0, left: 0, up: 0 };
  const right = feet?.right ?? still;
  const left = feet?.left ?? still;
  const first = k * 2;
  const second = k * 2 - 1;
  return {
    ...feet,
    right: { ...right, ahead: right.ahead + spread(first), up: Math.max(right.up, hop(first)) },
    left: { ...left, ahead: left.ahead - spread(second), up: Math.max(left.up, hop(second)) },
  };
}

/** Scène à l'instant `ms` (borné à la durée) */
export function sceneAt(doc: Choreography, ms: number): FighterPose[] {
  const steps = timeline(doc);
  const states: State[] = doc.fighters.map((fighter, index) => {
    let from = startPosition(doc, index);
    let placement: Placement = { at: from, lift: 0, stride: GUARD_STRIDE };
    let origin: PoseOrigin = fighter.start ? 'written' : 'deduced';
    let unknownLabel: string | undefined;
    let t = 0;
    let speech: string | undefined;
    let acting: Acting[] = [];
    let held: Placement = placement;
    for (const step of steps) {
      if (ms < step.startMs) break;
      const move = doc.sequences[step.sequence].actions[step.action].moves.find(
        m => m.fighterId === fighter.id
      );
      t = step.durationMs === 0 ? 1 : Math.min(1, (ms - step.startMs) / step.durationMs);
      placement = settled(place(doc, from, move, t), held, t);
      // Dite pendant l'action seulement : ni pendant la pause, ni après
      const spoken = ms <= step.startMs + step.durationMs;
      speech = (spoken && move?.speech?.trim()) || undefined;
      const hands = SIDES.flatMap(side => {
        const hand = side === 'right' ? move?.rightHand : move?.leftHand;
        return hand?.technique.trim() ? [{ side, hand }] : [];
      });
      acting = hands.flatMap(({ side, hand }) => {
        const gesture = techniqueFor(doc, hand.technique);
        return gesture ? [{ side, gesture, zone: hand.zone, target: hand.target }] : [];
      });
      const strange = [
        ...(move?.footwork.trim() && !footworkFor(doc, move.footwork) ? [move.footwork] : []),
        ...hands.filter(h => !techniqueFor(doc, h.hand.technique)).map(h => h.hand.technique),
      ].map(label => label.trim());
      const unknown = strange.length > 0;
      unknownLabel = unknown ? strange.join(', ') : undefined;
      // Bras et lame joués par un geste sont déduits, même d'un départ écrit
      const played = acting.length > 0 && !move?.position && !unknown;
      // Sans mouvement ni place écrite, le combattant n'a pas bougé : l'origine reste
      if (move?.position) origin = 'written';
      else if (unknown) origin = 'unknown';
      else if (move?.footwork.trim() || played) origin = 'deduced';
      const end = settled(place(doc, from, move, 1), held, 1);
      held = end;
      from = end.at;
    }
    return { index, placement, origin, unknownLabel, speech, t, acting };
  });

  // Les corps d'abord (cibles), puis les frappes, puis les parades qui leur répondent. Chaque
  // passe voit les poses déjà résolues : deux frappes simultanées ne s'avancent pas deux fois.
  const known = states.map(state => pose(doc, { ...state, acting: [] }, []));
  states.forEach((state, i) => {
    if (state.acting.length > 0) known[i] = pose(doc, state, known);
  });
  states.forEach((state, i) => {
    if (state.acting.some(a => a.gesture.kind === 'parry')) known[i] = pose(doc, state, known);
  });
  return known;
}
