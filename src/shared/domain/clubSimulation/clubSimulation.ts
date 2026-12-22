/**
 * BPM - Escrime - Mode Club : simulation d'un club de démonstration (#2512)
 * Membres fictifs, séances closes sur les jours d'ouverture, présences et absences, combats
 * entre présents, inventaire et prêts. Données écrites dans un club à part (« club de démo ») :
 * les vrais clubs ne sont jamais touchés ; effacer la démo = supprimer ce club.
 * Domaine pur (docs/adr/0002) : hasard injecté (`random`), aucune lecture de l'heure.
 * Licensed under GPL-3.0
 */
import type {
  ClubSessionFeedback,
  ClubItemCategoryStandard,
  ClubItemCondition,
  ClubSimulationWeapon,
  SimulatedBout,
  SimulatedItem,
  SimulatedLoan,
  SimulatedMember,
  SimulatedSession,
} from '../../types/club';
import { winnerByScore } from '../match/matchEndValidation';
import { bodyZoneInputCodes } from '../club/bodyZones';
import type { BodyZoneCode } from '../../types/club';

// Forme du plan : shared/types/club.ts (lue aussi par la persistance, docs/adr/0002)
export type {
  ClubSimulationWeapon,
  SimulatedBout,
  SimulatedItem,
  SimulatedLoan,
  SimulatedMember,
  SimulatedSession,
};

export interface ClubSimulationOptions {
  /** Premier jour (AAAA-MM-JJ) */
  from: string;
  /** Dernier jour inclus (AAAA-MM-JJ) */
  to: string;
  /** Jours d'ouverture (0 dimanche … 6 samedi) */
  weekdays: readonly number[];
  /** Nombre de membres fictifs */
  memberCount: number;
  /** Taux de présence moyen (0 à 1) */
  attendanceRate: number;
  /** Combats par présent et par séance (moyenne) */
  boutsPerMember: number;
  weapon: ClubSimulationWeapon;
  stripCount: number;
  /** Fermetures de Noël et d'été (pas de séance) */
  holidays: boolean;
  /** Inventaire et prêts */
  inventory: boolean;
}

export interface ClubSimulationPlan {
  members: SimulatedMember[];
  sessions: SimulatedSession[];
  items: SimulatedItem[];
  loans: SimulatedLoan[];
}

/** Bornes des options (l'écran et le contrat reprennent les mêmes) */
export const CLUB_SIMULATION_LIMITS = {
  maxDays: 366,
  minMembers: 2,
  maxMembers: 150,
  maxBoutsPerMember: 10,
  maxStrips: 20,
} as const;

// ─── Hasard ──────────────────────────────────────────────────────────────────

/** Générateur déterministe (mulberry32) : même graine, même club */
export function createSeededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const int = (r: Rng, min: number, max: number) => min + Math.floor(r() * (max - min + 1));
const pick = <T>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)];
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
/** Loi normale centrée réduite (Box-Muller) */
const gauss = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

function shuffle<T>(r: Rng, list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// ─── Dates (UTC, sans l'heure du système) ────────────────────────────────────

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const toUtc = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDaysIso = (d: string, n: number) => fromUtc(toUtc(d) + n * 86_400_000);
const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / 86_400_000);

/** Vacances de Noël (20 déc. → 3 janv.) et d'été (14 juil. → 31 août) */
function isHoliday(d: string): boolean {
  const md = d.slice(5);
  return md >= '12-20' || md <= '01-03' || (md >= '07-14' && md <= '08-31');
}

/** Période refusée : dates invalides ou inversées, ou plus de `maxDays` jours ; null si valable */
export function simulationPeriodError(
  o: Pick<ClubSimulationOptions, 'from' | 'to'>
): 'invalid_period' | 'period_too_long' | null {
  if (!ISO.test(o.from) || !ISO.test(o.to) || o.to < o.from) return 'invalid_period';
  return daysBetween(o.from, o.to) + 1 > CLUB_SIMULATION_LIMITS.maxDays ? 'period_too_long' : null;
}

/** Jours d'ouverture de la période (vide si la période est refusée), fermetures retirées si demandé */
export function simulationDates(
  o: Pick<ClubSimulationOptions, 'from' | 'to' | 'weekdays' | 'holidays'>
): string[] {
  if (simulationPeriodError(o)) return [];
  const span = daysBetween(o.from, o.to);
  const days = new Set(o.weekdays);
  const out: string[] = [];
  for (let i = 0; i <= span; i++) {
    const d = addDaysIso(o.from, i);
    if (!days.has(new Date(toUtc(d)).getUTCDay())) continue;
    if (o.holidays && isHoliday(d)) continue;
    out.push(d);
  }
  return out;
}

// ─── Membres ─────────────────────────────────────────────────────────────────

const FIRST_M = [
  'Lucas',
  'Hugo',
  'Louis',
  'Gabriel',
  'Arthur',
  'Jules',
  'Adam',
  'Raphaël',
  'Léo',
  'Paul',
  'Nathan',
  'Tom',
  'Malo',
  'Sacha',
  'Éthan',
  'Noé',
  'Théo',
  'Victor',
  'Martin',
  'Antoine',
  'Julien',
  'Thomas',
  'Nicolas',
  'Pierre',
  'Yann',
  'Erwan',
  'Gaël',
  'Mathis',
  'Robin',
  'Simon',
];
const FIRST_F = [
  'Emma',
  'Jade',
  'Louise',
  'Alice',
  'Chloé',
  'Léa',
  'Manon',
  'Inès',
  'Lina',
  'Zoé',
  'Camille',
  'Sarah',
  'Juliette',
  'Rose',
  'Anna',
  'Lou',
  'Clara',
  'Romane',
  'Margaux',
  'Nina',
  'Julie',
  'Claire',
  'Sophie',
  'Marie',
  'Anne',
  'Maëlle',
  'Gwen',
  'Elsa',
  'Agathe',
  'Mila',
];
const LAST = [
  'Martin',
  'Bernard',
  'Dubois',
  'Thomas',
  'Robert',
  'Richard',
  'Petit',
  'Durand',
  'Leroy',
  'Moreau',
  'Simon',
  'Laurent',
  'Lefebvre',
  'Michel',
  'Garcia',
  'David',
  'Bertrand',
  'Roux',
  'Vincent',
  'Fournier',
  'Morel',
  'Girard',
  'André',
  'Lefèvre',
  'Mercier',
  'Dupont',
  'Lambert',
  'Bonnet',
  'François',
  'Martinez',
  'Le Gall',
  'Le Goff',
  'Kerjean',
  'Tanguy',
  'Riou',
  'Guillou',
  'Fontaine',
  'Chevalier',
  'Rousseau',
  'Blanc',
  'Guérin',
  'Muller',
  'Henry',
  'Roussel',
  'Nicolas',
];

/** Année de naissance d'un âge tiré dans une pyramide de club (beaucoup de jeunes) */
function birthDateFor(r: Rng, refYear: number): string {
  const band = r();
  const age =
    band < 0.15
      ? int(r, 7, 9)
      : band < 0.55
        ? int(r, 10, 14)
        : band < 0.75
          ? int(r, 15, 19)
          : band < 0.9
            ? int(r, 20, 39)
            : int(r, 40, 65);
  const year = refYear - age;
  return `${year}-${String(int(r, 1, 12)).padStart(2, '0')}-${String(int(r, 1, 28)).padStart(2, '0')}`;
}

function makeMembers(r: Rng, o: ClubSimulationOptions, sessionCount: number): SimulatedMember[] {
  const refYear = +o.from.slice(0, 4);
  const used = new Set<string>();
  const members: SimulatedMember[] = [];
  for (let i = 0; i < o.memberCount; i++) {
    const gender: 'M' | 'F' = r() < 0.6 ? 'M' : 'F';
    let firstName = '';
    let lastName = '';
    for (let k = 0; k < 20; k++) {
      firstName = pick(r, gender === 'M' ? FIRST_M : FIRST_F);
      lastName = pick(r, LAST);
      if (!used.has(`${firstName} ${lastName}`)) break;
    }
    used.add(`${firstName} ${lastName}`);
    const birthDate = birthDateFor(r, refYear);
    const age = refYear - +birthDate.slice(0, 4);
    // Les jeunes progressent plus vite ; les adultes partent d'un niveau plus haut
    const level = (age < 12 ? -1 : age < 16 ? 0 : 0.6) + gauss(r) * 0.6;
    const growth = (age < 16 ? 0.9 : 0.4) * (0.3 + r() * 1.2);
    const assiduity = clamp(o.attendanceRate * (0.45 + r() * 1.1), 0.03, 0.98);
    const late = r() < 0.12 && sessionCount > 4;
    const quits = r() < 0.08 && sessionCount > 4;
    const joinIndex = late ? int(r, 1, Math.floor(sessionCount / 2)) : 0;
    members.push({
      firstName,
      lastName,
      gender,
      birthDate,
      laterality: r() < 0.15 ? 'L' : 'R',
      level,
      growth,
      assiduity,
      joinIndex,
      ...(quits
        ? {
            quitIndex: int(
              r,
              Math.max(joinIndex + 2, Math.floor(sessionCount / 3)),
              sessionCount - 1
            ),
          }
        : {}),
    });
  }
  return members;
}

// ─── Présences ───────────────────────────────────────────────────────────────

/**
 * Présents de chaque séance : assiduité propre, absences en série (blessure, examens),
 * arrivée en cours de saison, abandon. Deux présents au moins dès que possible.
 */
function makeAttendance(r: Rng, members: SimulatedMember[], sessionCount: number): number[][] {
  const away = members.map(() => 0);
  const out: number[][] = [];
  for (let s = 0; s < sessionCount; s++) {
    const present: number[] = [];
    members.forEach((m, i) => {
      if (s < m.joinIndex || (m.quitIndex !== undefined && s >= m.quitIndex)) return;
      if (away[i] > 0) {
        away[i]--;
        return;
      }
      if (r() < 0.015) {
        away[i] = int(r, 2, 6);
        return;
      }
      if (r() < m.assiduity) present.push(i);
    });
    const eligible = members
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => s >= m.joinIndex && (m.quitIndex === undefined || s < m.quitIndex))
      .map(({ i }) => i);
    while (present.length < 2 && eligible.length >= 2) {
      const i = pick(r, eligible);
      if (!present.includes(i)) present.push(i);
    }
    out.push(shuffle(r, present));
  }
  return out;
}

// ─── Combats ─────────────────────────────────────────────────────────────────

const LASER_ZONES: ReadonlyArray<['A' | 'B' | 'C', number]> = [
  ['A', 1],
  ['B', 3],
  ['C', 5],
];

/** Salves d'un tireur : environ un tiers à la moitié de ses touches, jamais plus de touches */
function salvesFor(r: Rng, touches: number): number {
  if (touches === 0) return 0;
  return Math.min(touches, Math.round(touches * (0.3 + r() * 0.2)));
}

/** Zones du corps saisies (docs/adr/0055, docs/adr/0058) : poids relatifs, bras et jambe les plus fréquents */
const BODY_ZONES: ReadonlyArray<[BodyZoneCode, number]> = [
  ['B', 36],
  ['J', 28],
  ['R', 16],
  ['T', 8],
  ['M', 7],
  ['H', 5],
];

/** Zone du corps d'une touche tirée au poids */
function pickBodyZone(r: Rng, weapon: ClubSimulationWeapon): BodyZoneCode {
  const offered = bodyZoneInputCodes(weapon);
  const zones = BODY_ZONES.filter(([code]) => offered.includes(code));
  const total = zones.reduce((sum, [, w]) => sum + w, 0);
  let x = r() * total;
  for (const [code, w] of zones) {
    x -= w;
    if (x < 0) return code;
  }
  return zones[zones.length - 1][0];
}

/** Combat entre deux niveaux : touches tirées une à une, nul possible à la fin du temps */
function fight(
  r: Rng,
  levelA: number,
  levelB: number,
  weapon: ClubSimulationWeapon
): Pick<
  SimulatedBout,
  | 'scoreA'
  | 'scoreB'
  | 'maxScore'
  | 'duration'
  | 'zonesA'
  | 'zonesB'
  | 'salvesA'
  | 'salvesB'
  | 'corpsA'
  | 'corpsB'
> {
  const laser = weapon === 'L';
  const maxScore = laser ? 15 : 5;
  const pA = 1 / (1 + Math.exp(-(levelA - levelB) * 1.1));
  let scoreA = 0;
  let scoreB = 0;
  let zonesA = '';
  let zonesB = '';
  let corpsA = '';
  let corpsB = '';
  let seconds = 0;
  const limit = 180;
  // Doubles en épée : les deux tireurs marquent
  while (scoreA < maxScore && scoreB < maxScore && seconds < limit) {
    seconds += int(r, 6, 30);
    if (weapon === 'E' && r() < 0.12) {
      scoreA++;
      scoreB++;
      corpsA += pickBodyZone(r, weapon);
      corpsB += pickBodyZone(r, weapon);
      continue;
    }
    const [zone, pts] = laser ? pick(r, LASER_ZONES) : (['A', 1] as const);
    if (r() < pA) {
      scoreA += pts;
      zonesA += zone;
      corpsA += pickBodyZone(r, weapon);
    } else {
      scoreB += pts;
      zonesB += zone;
      corpsB += pickBodyZone(r, weapon);
    }
  }
  // Double à 4-4 en épée : un seul vainqueur à 5
  if (scoreA >= maxScore && scoreB >= maxScore) {
    if (r() < pA) scoreB = maxScore - 1;
    else scoreA = maxScore - 1;
  }
  return {
    scoreA: Math.min(scoreA, laser ? 99 : maxScore),
    scoreB: Math.min(scoreB, laser ? 99 : maxScore),
    maxScore,
    duration: Math.min(seconds, limit) + int(r, 20, 60),
    ...(laser
      ? {
          zonesA,
          zonesB,
          // Salves : une part des touches de chaque tireur part en salve (0 à 2 par touche)
          salvesA: salvesFor(r, zonesA.length),
          salvesB: salvesFor(r, zonesB.length),
        }
      : {}),
    corpsA,
    corpsB,
  };
}

/** Niveau d'un membre à une fraction `t` (0 → 1) de la période, avec la forme du jour */
const levelAt = (r: Rng, m: SimulatedMember, t: number) => m.level + m.growth * t + gauss(r) * 0.25;

function makeBouts(
  r: Rng,
  members: SimulatedMember[],
  present: number[],
  t: number,
  o: ClubSimulationOptions
): SimulatedBout[] {
  if (present.length < 2) return [];
  const target = Math.max(
    1,
    Math.round((present.length * o.boutsPerMember * (0.7 + r() * 0.6)) / 2)
  );
  const form = new Map(present.map(i => [i, levelAt(r, members[i], t)]));
  const count = new Map(present.map(i => [i, 0]));
  const met = new Set<string>();
  const bouts: SimulatedBout[] = [];
  const strips = clamp(o.stripCount, 1, CLUB_SIMULATION_LIMITS.maxStrips);
  for (let k = 0; k < target; k++) {
    // Le moins sollicité, puis un adversaire pas encore rencontré si possible
    const byLoad = shuffle(r, [...present]).sort((x, y) => count.get(x)! - count.get(y)!);
    const a = byLoad[0];
    const others = byLoad.slice(1);
    const fresh = others.filter(b => !met.has(a < b ? `${a}-${b}` : `${b}-${a}`));
    const b = (fresh.length ? fresh : others)[0];
    met.add(a < b ? `${a}-${b}` : `${b}-${a}`);
    count.set(a, count.get(a)! + 1);
    count.set(b, count.get(b)! + 1);
    const result = fight(r, form.get(a)!, form.get(b)!, o.weapon);
    const entryMode =
      o.weapon === 'L' ? 'referee' : pick(r, ['master', 'referee', 'self', 'self'] as const);
    bouts.push({
      a,
      b,
      ...result,
      winner: winnerByScore(result.scoreA, result.scoreB),
      strip: (k % strips) + 1,
      startMinute: 20 + Math.floor(k / strips) * 5,
      entryMode,
    });
  }
  return bouts;
}

// ─── Bilans de séance ────────────────────────────────────────────────────────

const WENT_WELL = [
  'Bonne ambiance, groupe concentré.',
  'Échauffement bien suivi, tout le monde a tiré.',
  'Les assauts se sont enchaînés sans temps mort.',
  'Beaucoup de progrès sur les marches-fentes.',
  'Les plus jeunes ont osé attaquer.',
  'Bon travail de la parade-riposte.',
  'Arbitrage entre tireurs bien respecté.',
  'Exercices de distance très appréciés.',
];
const TO_IMPROVE = [
  'Trop d’attente entre les combats.',
  'Garde à retravailler chez plusieurs tireurs.',
  'Matériel à vérifier : fils de corps défaillants.',
  'Prévoir plus de temps pour le retour au calme.',
  'Groupe trop nombreux sur les pistes.',
  'Revoir les règles de priorité avec les débutants.',
  'Échauffement trop court.',
  'Penser à faire tourner les adversaires.',
];
const REMARK_GOOD = [
  'Très bonne séance, attaques franches.',
  'Belle progression sur la distance.',
  'Bonne lecture des intentions adverses.',
  'Parades solides, à continuer.',
  'Excellent état d’esprit.',
];
const REMARK_WORK = [
  'Bras qui recule avant l’attaque : à corriger.',
  'Trop d’attaques précipitées, travailler la préparation.',
  'Garde trop haute, revoir la position.',
  'Manque de mobilité sur la piste.',
  'Penser à respirer entre les touches.',
];

/**
 * Bilan d'une séance (souvent rempli, pas toujours) : note selon l'affluence, un point fort,
 * un point à améliorer ; remarques pour quelques présents selon leurs combats du jour.
 */
function makeFeedback(
  r: Rng,
  present: number[],
  bouts: SimulatedBout[],
  expected: number
): Pick<SimulatedSession, 'feedback' | 'memberFeedback'> {
  const memberFeedback: Array<[number, string]> = [];
  if (r() < 0.15) return { memberFeedback };
  const crowd = expected > 0 ? present.length / expected : 1;
  const rating = clamp(Math.round(3 + (crowd - 1) * 2 + gauss(r) * 0.8), 1, 5);
  const feedback: ClubSessionFeedback = {
    rating,
    ...(r() < 0.9 ? { wentWell: pick(r, WENT_WELL) } : {}),
    ...(r() < 0.75 ? { toImprove: pick(r, TO_IMPROVE) } : {}),
  };
  const wins = new Map<number, number>();
  const played = new Map<number, number>();
  for (const b of bouts) {
    played.set(b.a, (played.get(b.a) ?? 0) + 1);
    played.set(b.b, (played.get(b.b) ?? 0) + 1);
    const w = b.winner === 'A' ? b.a : b.winner === 'B' ? b.b : null;
    if (w !== null) wins.set(w, (wins.get(w) ?? 0) + 1);
  }
  for (const m of present) {
    if (r() >= 0.2) continue;
    const ratio = (wins.get(m) ?? 0) / Math.max(1, played.get(m) ?? 0);
    memberFeedback.push([m, pick(r, ratio >= 0.5 ? REMARK_GOOD : REMARK_WORK)]);
  }
  return { feedback, memberFeedback };
}

// ─── Inventaire et prêts ─────────────────────────────────────────────────────

const BRANDS = ['Allstar', 'Uhlmann', 'PBT', 'Leon Paul', 'Prieur', 'Absolute', 'Blaise'];
const SIZES = ['XS', 'S', 'M', 'L', 'XL'];
const LOCATIONS = ['Armoire 1', 'Armoire 2', 'Sac du club', 'Bac des masques', 'Réserve'];

interface ItemModel {
  name: string;
  category: ClubItemCategoryStandard;
  price: [number, number];
  sized?: boolean;
  armed?: boolean;
  qty: [number, number];
}

const MODELS: readonly ItemModel[] = [
  { name: 'Masque', category: 'mask', price: [60, 180], sized: true, qty: [1, 4] },
  { name: 'Veste 350 N', category: 'jacket', price: [70, 160], sized: true, qty: [1, 4] },
  { name: 'Sous-cuirasse', category: 'plastron', price: [25, 60], sized: true, qty: [1, 4] },
  { name: 'Gant', category: 'glove', price: [15, 45], sized: true, qty: [2, 6] },
  { name: 'Culotte', category: 'breeches', price: [40, 110], sized: true, qty: [1, 3] },
  { name: 'Arme électrique', category: 'weapon', price: [60, 140], armed: true, qty: [1, 5] },
  { name: 'Lame', category: 'blade', price: [25, 70], armed: true, qty: [2, 8] },
  { name: 'Fil de corps', category: 'cable', price: [12, 30], qty: [2, 8] },
  { name: 'Enrouleur', category: 'electric', price: [250, 600], qty: [1, 1] },
  { name: 'Sac de transport', category: 'bag', price: [40, 120], qty: [1, 2] },
];

const CONDITIONS: readonly ClubItemCondition[] = [
  'new',
  'good',
  'good',
  'good',
  'worn',
  'worn',
  'damaged',
];
const WEAR: Record<ClubItemCondition, ClubItemCondition> = {
  new: 'good',
  good: 'worn',
  worn: 'damaged',
  damaged: 'damaged',
  out_of_service: 'out_of_service',
};

function makeItems(r: Rng, o: ClubSimulationOptions, memberCount: number): SimulatedItem[] {
  const items: SimulatedItem[] = [];
  const startYear = +o.from.slice(0, 4);
  const lines = clamp(Math.round(memberCount * 0.8), 10, 60);
  for (let i = 0; i < lines; i++) {
    const m = MODELS[i % MODELS.length];
    const brand = pick(r, BRANDS);
    const size = m.sized ? pick(r, SIZES) : undefined;
    items.push({
      name: `${m.name} ${brand}${size ? ` ${size}` : ''}`,
      category: m.category,
      brand,
      ...(m.armed ? { weapon: o.weapon } : {}),
      ...(size ? { size } : {}),
      quantity: int(r, m.qty[0], m.qty[1]),
      purchaseDate: `${startYear - int(r, 0, 6)}-${String(int(r, 1, 12)).padStart(2, '0')}-${String(int(r, 1, 28)).padStart(2, '0')}`,
      purchasePrice: int(r, m.price[0], m.price[1]),
      condition: pick(r, CONDITIONS),
      location: pick(r, LOCATIONS),
    });
  }
  return items;
}

/**
 * Prêts au fil des séances (souvent en début de saison) : un membre emprunte un matériel
 * disponible ; la plupart rendent, parfois en retard ; quelques prêts restent en cours.
 */
function makeLoans(
  r: Rng,
  items: SimulatedItem[],
  sessions: SimulatedSession[],
  o: ClubSimulationOptions
): SimulatedLoan[] {
  const loans: SimulatedLoan[] = [];
  const lent = items.map(() => 0);
  const memberHas = new Set<string>();
  const openUntil: Array<{ loan: SimulatedLoan; back: string | null }> = [];
  sessions.forEach((s, si) => {
    // Retours prévus avant cette séance
    for (const e of openUntil) {
      if (e.back && e.back <= s.date && !e.loan.returnedOn) {
        e.loan.returnedOn = e.back;
        const it = items[e.loan.item];
        e.loan.conditionIn = r() < 0.25 ? WEAR[e.loan.conditionOut] : e.loan.conditionOut;
        it.condition = e.loan.conditionIn;
        lent[e.loan.item] -= e.loan.quantity;
        memberHas.delete(`${e.loan.member}:${it.category}`);
      }
    }
    const early = si < sessions.length * 0.15;
    const tries = early ? Math.ceil(s.attendees.length * 0.3) : r() < 0.35 ? 1 : 0;
    for (let k = 0; k < tries; k++) {
      const member = pick(r, s.attendees);
      const free = items
        .map((it, i) => ({ it, i }))
        .filter(
          ({ it, i }) =>
            it.quantity - lent[i] > 0 &&
            it.condition !== 'damaged' &&
            !memberHas.has(`${member}:${it.category}`)
        );
      if (!free.length) continue;
      const { it, i } = pick(r, free);
      // Prêt à la saison (tenue) ou court (matériel électrique)
      const long = ['mask', 'jacket', 'plastron', 'breeches', 'glove'].includes(it.category);
      const dueDate = addDaysIso(s.date, long ? int(r, 90, 300) : int(r, 7, 28));
      const loan: SimulatedLoan = {
        item: i,
        member,
        quantity: 1,
        lentOn: s.date,
        dueDate,
        conditionOut: it.condition,
      };
      loans.push(loan);
      lent[i] += 1;
      memberHas.add(`${member}:${it.category}`);
      // Retour : à l'échéance ± quelques jours, parfois jamais (prêt encore en cours)
      const back = r() < 0.15 ? null : addDaysIso(dueDate, int(r, -10, 20));
      openUntil.push({ loan, back: back && back <= o.to ? back : null });
    }
  });
  return loans;
}

// ─── Plan complet ────────────────────────────────────────────────────────────

/** Normalise les options (bornes du contrat) */
export function normalizeSimulationOptions(o: ClubSimulationOptions): ClubSimulationOptions {
  const L = CLUB_SIMULATION_LIMITS;
  return {
    ...o,
    weekdays: [...new Set(o.weekdays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))],
    memberCount: clamp(Math.round(o.memberCount), L.minMembers, L.maxMembers),
    attendanceRate: clamp(o.attendanceRate, 0.05, 1),
    boutsPerMember: clamp(o.boutsPerMember, 1, L.maxBoutsPerMember),
    stripCount: clamp(Math.round(o.stripCount), 1, L.maxStrips),
  };
}

/** Tire tout le club de démonstration ; `random` injecté (même graine, même résultat) */
export function planClubSimulation(
  options: ClubSimulationOptions,
  random: Rng
): ClubSimulationPlan {
  const o = normalizeSimulationOptions(options);
  const dates = simulationDates(o);
  const members = makeMembers(random, o, dates.length);
  const attendance = makeAttendance(random, members, dates.length);
  // Affluence attendue : note du bilan au-dessus de 3 quand la salle est pleine
  const expectedAttendance =
    attendance.reduce((n, a) => n + a.length, 0) / Math.max(1, attendance.length);
  const sessions: SimulatedSession[] = dates.map((date, s) => {
    const t = dates.length > 1 ? s / (dates.length - 1) : 0;
    const bouts = makeBouts(random, members, attendance[s], t, o);
    // Pointage dans le premier quart d'heure ; clôture 15 min après le dernier combat (1 h au moins)
    const lastBout = bouts.reduce(
      (x, b) => Math.max(x, b.startMinute + Math.ceil(b.duration / 60)),
      60
    );
    return {
      date,
      startTime: new Date(toUtc(date)).getUTCDay() === 6 ? '10:00' : '18:30',
      attendees: attendance[s],
      arrivalMinutes: attendance[s].map(() => int(random, 0, 14)),
      endMinute: lastBout + 15,
      bouts,
      ...makeFeedback(random, attendance[s], bouts, expectedAttendance),
    };
  });
  const items = o.inventory ? makeItems(random, o, members.length) : [];
  const loans = o.inventory ? makeLoans(random, items, sessions, o) : [];
  return { members, sessions, items, loans };
}
