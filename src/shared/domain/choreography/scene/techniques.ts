/**
 * BPM - Escrime - Gestes de main en données (docs/adr/0123) : familles paramétrées, temps relatifs
 * au corps (préparation, contact, retour) et table libellé → geste. Le contact vise un repère de
 * l'adversaire, résolu par le moteur.
 * Licensed under GPL-3.0
 */
import { ASL_TECHNIQUES, FFE_DEFENSIVES, FFE_OFFENSIVES } from '../vocabulary';

/** Repère relatif au corps : devant et à gauche du centre, au-dessus du bassin (cm) */
export interface Mark {
  ahead: number;
  left: number;
  up: number;
}

export interface TechniqueKey {
  at: number;
  /** Main */
  hand: Mark;
  /** Direction de la pointe depuis la main */
  aim: Mark;
  /** Buste : avancé (cm), baissé (cm, négatif), tourné (degrés, sens direct) */
  lean?: number;
  crouch?: number;
  twist?: number;
}

/** `strike` vise un adversaire, `parry` répond à sa lame, `body` n'emploie pas la lame */
export type TechniqueKind = 'strike' | 'parry' | 'wheel' | 'body';

export interface TechniqueParams {
  height: number;
  side: number;
  sense: number;
  /** 1 = ample ; une feinte s'arrête en chemin */
  amplitude: number;
}

export interface TechniqueGesture {
  id: string;
  kind: TechniqueKind;
  params: TechniqueParams;
  keys: readonly TechniqueKey[];
  /** Pied droit au contact (coup de pied, de genou), repère relatif au corps */
  foot?: Mark;
  /** Buste porté en avant au contact (cm) */
  lean?: number;
  /** S'arrête en chemin : jamais « hors de mesure » */
  feint?: boolean;
  /** Moment du contact (0 à 1) ; par défaut la mi-geste */
  contactAt?: number;
}

const mark = (ahead: number, left: number, up: number): Mark => ({ ahead, left, up });

export const GUARD_HAND: TechniqueKey = {
  at: 0,
  hand: mark(38, -20, 25),
  aim: mark(80, 0, 60),
};

const three = (
  id: string,
  kind: TechniqueKind,
  params: TechniqueParams,
  prep: Omit<TechniqueKey, 'at'>,
  hit: Omit<TechniqueKey, 'at'>
): TechniqueGesture => ({
  id,
  kind,
  params,
  keys: [GUARD_HAND, { at: 0.25, ...prep }, { at: 0.5, ...hit }, { ...GUARD_HAND, at: 1 }],
});

const p = (given: Partial<TechniqueParams>): TechniqueParams => ({
  height: 0,
  side: 0,
  sense: 1,
  amplitude: 1,
  ...given,
});

/** Estoc : la main s'arme près du corps puis s'allonge, pointe devant */
function thrust(given: Partial<TechniqueParams> = {}): TechniqueGesture {
  const q = p(given);
  return three(
    'thrust',
    'strike',
    q,
    { hand: mark(20, -20, 25 + q.height), aim: mark(90, 0, 5) },
    { hand: mark(20 + 45 * q.amplitude, -15, 30 + q.height), aim: mark(100, 0, q.height / 4) }
  );
}

/** Taille : armée du côté `side` (+ gauche), tranche vers l'autre */
function cut(given: Partial<TechniqueParams> = {}): TechniqueGesture {
  const q = p(given);
  const from = q.side || -1;
  return three(
    'cut',
    'strike',
    q,
    {
      hand: mark(10, from * 40, 45 + q.height),
      aim: mark(-10, from * 60, 70),
    },
    { hand: mark(20 + 35 * q.amplitude, -from * 5, 30 + q.height), aim: mark(90, -from * 30, 0) }
  );
}

/** Parade : lame en travers, à la hauteur et du côté donnés */
function parry(given: Partial<TechniqueParams> = {}): TechniqueGesture {
  const q = p(given);
  const hit = {
    hand: mark(35, q.side * 30 - 10, 30 + q.height),
    aim: mark(20, -q.side * 40, q.height < 0 ? -80 : 80),
  };
  return three('parry', 'parry', q, hit, hit);
}

/** Orbite, moulinet, halo : la lame tourne, dans le sens donné, à la hauteur donnée */
function wheel(given: Partial<TechniqueParams> = {}): TechniqueGesture {
  const q = p(given);
  const s = q.sense;
  const hand = mark(30, -15, 35 + q.height);
  return {
    id: 'orbit',
    kind: 'wheel',
    params: q,
    keys: [
      GUARD_HAND,
      { at: 0.25, hand, aim: mark(0, s * 90, 20) },
      { at: 0.5, hand, aim: mark(-90, 0, 40) },
      { at: 0.75, hand, aim: mark(0, -s * 90, 20) },
      { ...GUARD_HAND, at: 1 },
    ],
  };
}

/** Action sans la lame : coup, saisie, esquive ; la main libre va au repère */
function body(
  id: string,
  hand: Mark,
  given: Partial<TechniqueParams> = {},
  kind: TechniqueKind = 'body'
): TechniqueGesture {
  const q = p(given);
  const at = { hand, aim: GUARD_HAND.aim };
  return three(id, kind, q, at, at);
}

const byLabel: Record<string, TechniqueGesture> = {};
const set = (gesture: TechniqueGesture, ...labels: string[]): void => {
  for (const label of labels) byLabel[label] = gesture;
};

set(thrust(), 'Estoc', 'Coup de pointe', "Attaque du Faucon (l')", 'Flèche', 'Développement');
set({ ...thrust({ amplitude: 0.5 }), feint: true }, 'Feinte');
set(cut(), 'Attaque', 'Tranché', 'Trancher', 'Chasse (la)', 'Banderole');
set({ ...body('takedown', mark(45, -10, -25)), lean: 25 }, 'Terrassement');
set(
  cut({ side: 1 }),
  'Tranché intérieur',
  'Attaque latérale',
  'Couper en biais ou horizontalement le torse'
);
set(cut({ side: -1 }), 'Tranché extérieur');
set(cut({ height: 30 }), 'Couronné', 'Frapper les tempes', 'Décapitation', 'Brisé');
set(cut({ height: 30, side: 1 }), 'Couronné revers', 'Brisé intérieur', 'Brisé intérieur inversé');
set(cut({ height: 30, side: -1 }), 'Brisé extérieur', 'Brisé extérieur inversé');
set(cut({ height: -30 }), 'Amputer', 'Feuille morte', 'Balayage (le)', 'Coupé par …');
set(
  cut(),
  'Coulé',
  'Dégagement par …',
  'Passage sous la lame',
  'Prise de lame',
  'Envelopper la lame',
  'Enrobement',
  'Enroulement',
  'Froissement',
  'Écraser de lame',
  'Pression (Jeté)',
  'Désarmer',
  'Détruire l’arme'
);
set(
  wheel(),
  'Orbite',
  'Orbite seule',
  'Orbite horizontale',
  'Moulinet extérieur',
  'Danse de lame (la)',
  'Nuée de Lames',
  'Enchaînement offensif de rotations horizontales',
  'Éclipse d’orbite'
);
set(wheel({ sense: -1 }), 'Moulinet intérieur', 'Moulinet extérieur inversé');
set(wheel({ height: -20 }), 'Orbite descendante', 'Orbite mineure', 'Moulinet intérieur inversé');
set(
  wheel({ height: 40 }),
  'Orbite ascendante',
  'Orbite majeure',
  'Halo',
  'Halo ou 3e orbite à droite / à gauche',
  'Éruption solaire',
  "Éruption solaire (l')",
  "Écharpe d'honneur (l')",
  'Lever le rideau',
  'Enchaînement offensif de rotations frontales',
  'Enchaînement offensif de rotations sagittales'
);
set(parry(), 'Parade', 'Parade directe', 'Parade verticale');
set(body('invitation', mark(35, -45, 15)), 'Invitation');
set(parry({ side: 1 }), 'Parade en cédant', 'Parade circulaire', 'Parade en double');
set(parry({ side: -1 }), 'Parade semi-circulaire', 'Parade inversée', 'Parade dague directe');
set(parry({ height: 40 }), 'Parade horizontale', 'Parade Zenith', 'Parade en croix');
set(
  parry({ height: -30 }),
  'Parade Nadir',
  'Parade dague circulaire',
  'Parade dague semi-circulaire'
);
set(
  body('guardArm', mark(35, 0, 40), {}, 'parry'),
  'Parade du bras',
  'Parade de main',
  'Blocage avec la main'
);
set(body('cover', mark(40, 10, 30), {}, 'parry'), 'Parade bouclier', 'Parade cape');
set(body('punch', mark(60, -10, 45)), 'Coup de poing', 'Revers du poing', 'Coup de pommeau');
set({ ...body('kick', GUARD_HAND.hand), foot: mark(75, -12, -15) }, 'Coup de pied');
set({ ...body('sideKick', GUARD_HAND.hand), foot: mark(20, -70, -15) }, 'Coup de pied latéral');
set({ ...body('knee', GUARD_HAND.hand), foot: mark(30, -12, -35) }, 'Coup de genou');
set({ ...body('headbutt', GUARD_HAND.hand), lean: 30 }, 'Coup de tête');
set(
  body('evade', mark(15, -30, 10)),
  'Esquive',
  'Esquive en sautant',
  'Esquive basse',
  'Esquive latérale intérieure',
  'Esquive latérale extérieure',
  'Esquive arrière',
  'Déséquilibre',
  'Ramassé'
);

const normalize = (label: string): string => label.replace(/\s+/g, ' ').trim().toLocaleLowerCase();
const INDEX = new Map(Object.entries(byLabel).map(([l, g]) => [normalize(l), g]));

/** Geste d'un libellé de technique ; `undefined` : sans geste, jamais un geste voisin */
export function techniqueGesture(label: string): TechniqueGesture | undefined {
  return INDEX.get(normalize(label));
}

export const DEFAULT_TECHNIQUE_LABELS: readonly string[] = [
  ...ASL_TECHNIQUES,
  ...FFE_OFFENSIVES,
  ...FFE_DEFENSIVES,
];

/** Main et direction de pointe à l'instant `t` (0 à 1) */
export function techniqueAt(gesture: TechniqueGesture, t: number): TechniqueKey {
  const at = Math.max(0, Math.min(1, t));
  const next = gesture.keys.findIndex(k => k.at >= at);
  const b = gesture.keys[next];
  const a = gesture.keys[Math.max(0, next - 1)];
  const k = b.at === a.at ? 1 : (at - a.at) / (b.at - a.at);
  const mix = (x: Mark, y: Mark): Mark => ({
    ahead: x.ahead + (y.ahead - x.ahead) * k,
    left: x.left + (y.left - x.left) * k,
    up: x.up + (y.up - x.up) * k,
  });
  const num = (x = 0, y = 0): number => x + (y - x) * k;
  return {
    at,
    hand: mix(a.hand, b.hand),
    aim: mix(a.aim, b.aim),
    lean: num(a.lean, b.lean),
    crouch: num(a.crouch, b.crouch),
    twist: num(a.twist, b.twist),
  };
}
