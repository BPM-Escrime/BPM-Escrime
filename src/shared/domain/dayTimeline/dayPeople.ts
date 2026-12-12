/**
 * BPM - Escrime - Tireur inscrit dans deux épreuves du jour, arbitre qui tire (#2701,
 * docs/adr/0071 §2-4) : créneaux d'un tireur lus dans le plan de la journée, alertes de
 * chevauchement, fenêtres d'indisponibilité de l'arbitre qui tire.
 * Pur : blocs du plan et heure courante fournis par l'appelant.
 * Licensed under GPL-3.0
 */
import type { PlannedBlock } from '../planning/dayPlanner';
import { isTableauEligible, isWithdrawn } from '../fencers/fencerStatus';
import { samePerson, samePersonPairs, shortName, type PersonLike } from '../fencers/personIdentity';

/** Échauffement de l'arbitre qui tire avant sa poule (RG-A08) */
export const FENCING_MARGIN_MS = 20 * 60_000;

/** Inscription d'un tireur non retiré dans une épreuve individuelle de la journée */
export interface DayEntry extends PersonLike {
  competitionId: string;
  fencerId: string;
  /** Numéro de sa poule si les poules sont tirées ; null : pas encore tirées */
  pool: number | null;
  /** Peut encore entrer ou rester au tableau (ni retiré, ni éliminé) */
  inContention: boolean;
}

/** Arbitre de la journée vu comme personne (licence et nom ; pas de date de naissance en base) */
export interface DayRefereePerson extends PersonLike {
  id: string;
  weapons: ReadonlyArray<unknown>;
}

/** Créneau d'un tireur dans une épreuve */
export interface FencerSlot {
  competitionId: string;
  blockId: string;
  kind: 'pool' | 'tableau';
  start: number;
  end: number;
  /** Poule : certain ; tableau : selon sa qualification */
  certain: boolean;
}

/** Deux créneaux d'une même personne qui se chevauchent, repos compris */
export interface FencerOverlap {
  name: string;
  eventIds: [string, string];
  blockIds: [string, string];
  certain: boolean;
  at: number;
}

/** Arbitre qui tire : créneau de tireur (poule : avancé de l'échauffement) */
export interface RefereeFencing {
  refereeId: string;
  name: string;
  eventId: string;
  blockId: string;
  certain: boolean;
  /** Début de l'indisponibilité (poule : 20 min avant) */
  start: number;
  end: number;
  /** Début du créneau de tireur */
  fencesAt: number;
}

const span = (list: PlannedBlock[]) => ({
  start: Math.min(...list.map(b => b.start)),
  end: Math.max(...list.map(b => b.end)),
});

/**
 * Créneaux d'un tireur (docs/adr/0071 §2) : sa poule si tirée, sinon tout le tour de poules
 * (certain) ; le tableau de l'épreuve tant qu'il peut y être (conditionnel). Finis : ignorés.
 */
export function slotsOf(
  blocks: ReadonlyArray<PlannedBlock>,
  entry: DayEntry,
  now: number
): FencerSlot[] {
  const own = blocks.filter(b => b.eventId === entry.competitionId && b.end > b.start);
  const out: FencerSlot[] = [];
  const pools = own.filter(b => b.kind === 'pool');
  const mine =
    entry.pool !== null
      ? pools.filter(b => b.id === `${entry.competitionId}:pool:${entry.pool}`)
      : pools;
  if (mine.length > 0)
    out.push({
      competitionId: entry.competitionId,
      blockId: mine[0].id,
      kind: 'pool',
      ...span(mine),
      certain: true,
    });
  const tableau = own.filter(b => b.kind === 'tableau');
  if (entry.inContention && tableau.length > 0) {
    const first = tableau.reduce((a, b) => (b.start < a.start ? b : a));
    out.push({
      competitionId: entry.competitionId,
      blockId: first.id,
      kind: 'tableau',
      ...span(tableau),
      certain: false,
    });
  }
  return out.filter(s => s.end > now);
}

/** Premier chevauchement de deux listes de créneaux, repos compris ; certain d'abord */
function firstClash(a: FencerSlot[], b: FencerSlot[], restMs: number) {
  let best: { sa: FencerSlot; sb: FencerSlot; certain: boolean; at: number } | null = null;
  for (const sa of a)
    for (const sb of b) {
      if (!(sa.start < sb.end + restMs && sb.start < sa.end + restMs)) continue;
      const certain = sa.certain && sb.certain;
      const at = Math.max(sa.start, sb.start);
      if (!best || (certain && !best.certain) || (certain === best.certain && at < best.at))
        best = { sa, sb, certain, at };
    }
  return best;
}

/**
 * Tireurs communs à deux épreuves dont les créneaux se chevauchent (docs/adr/0071 §3) : une
 * alerte par personne et par paire d'épreuves, le chevauchement certain d'abord, puis le plus tôt.
 */
export function fencerOverlaps(
  blocks: ReadonlyArray<PlannedBlock>,
  entries: ReadonlyArray<DayEntry>,
  restMs: number,
  now: number
): FencerOverlap[] {
  const out: FencerOverlap[] = [];
  for (const [i, j] of samePersonPairs(entries)) {
    const a = entries[i];
    const b = entries[j];
    if (a.competitionId === b.competitionId) continue;
    const clash = firstClash(slotsOf(blocks, a, now), slotsOf(blocks, b, now), restMs);
    if (!clash) continue;
    out.push({
      name: shortName(a),
      eventIds: [a.competitionId, b.competitionId],
      blockIds: [clash.sa.blockId, clash.sb.blockId],
      certain: clash.certain,
      at: clash.at,
    });
  }
  return out.sort((x, y) => x.at - y.at || x.name.localeCompare(y.name));
}

/**
 * Arbitres qui tirent (docs/adr/0071 §4) : chaque créneau de tireur d'un arbitre de la journée.
 * Poule : certain, avancé de l'échauffement (20 min) ; tableau : conditionnel, sans avance.
 */
export function refereeFencing(
  blocks: ReadonlyArray<PlannedBlock>,
  referees: ReadonlyArray<DayRefereePerson>,
  entries: ReadonlyArray<DayEntry>,
  now: number
): RefereeFencing[] {
  const out: RefereeFencing[] = [];
  for (const r of referees) {
    for (const e of entries) {
      if (!samePerson(r, e)) continue;
      for (const s of slotsOf(blocks, e, now)) {
        out.push({
          refereeId: r.id,
          name: shortName(r),
          eventId: s.competitionId,
          blockId: s.blockId,
          certain: s.certain,
          start: s.kind === 'pool' ? s.start - FENCING_MARGIN_MS : s.start,
          end: s.end,
          fencesAt: s.start,
        });
      }
    }
  }
  return out.sort((x, y) => x.start - y.start || x.name.localeCompare(y.name));
}

/** Créneaux qui retirent l'arbitre (poule, certains) ; le tableau reste une alerte (docs/adr/0071 §4) */
export const poolFencing = (list: ReadonlyArray<RefereeFencing>): RefereeFencing[] =>
  list.filter(f => f.certain);

/** Prochain créneau de poule non fini d'un arbitre qui tire ; null s'il n'y en a pas */
export const nextPoolFencing = (
  list: ReadonlyArray<RefereeFencing>,
  now: number
): RefereeFencing | null => poolFencing(list).find(f => f.end > now) ?? null;

/** Match du tableau vu par la règle : tireurs, vainqueur, exempt */
export interface TableauResultLike {
  fencerA?: { id: string } | null;
  fencerB?: { id: string } | null;
  winner?: { id: string } | null;
  isBye?: boolean;
}

/** Tireurs battus dans un match du tableau déjà décidé (avant même la clôture du tour) */
export function tableauLosers(matches: ReadonlyArray<TableauResultLike>): Set<string> {
  const out = new Set<string>();
  for (const m of matches) {
    if (m.isBye || !m.winner || !m.fencerA || !m.fencerB) continue;
    out.add(m.winner.id === m.fencerA.id ? m.fencerB.id : m.fencerA.id);
  }
  return out;
}

/**
 * Peut encore entrer ou rester au tableau (docs/adr/0071 §2) : ni retiré, ni éliminé en poules,
 * ni battu au tableau
 */
export const inTableauContention = (
  fencer: { id: string; status?: string | null },
  losers: ReadonlySet<string>
): boolean => isTableauEligible(fencer) && !losers.has(fencer.id);

/** Tireur d'une épreuve vu par la règle : identité (date de naissance AAAA-MM-JJ) et statut */
export interface DayFencerLike extends PersonLike {
  id: string;
  status?: string | null;
}

/**
 * Inscriptions d'une épreuve dans la journée (docs/adr/0071 §1) : épreuve individuelle seulement
 * (les équipes sont hors du planificateur), tireurs non retirés ; sa poule si tirée ; au tableau
 * tant qu'il n'est ni éliminé ni battu (§2).
 */
export function dayEntriesOf(
  event: { competitionId: string; team: boolean },
  fencers: ReadonlyArray<DayFencerLike>,
  poolOf: Readonly<Record<string, number>>,
  losers: ReadonlySet<string>
): DayEntry[] {
  if (event.team) return [];
  return fencers
    .filter(f => !isWithdrawn(f))
    .map(f => ({
      competitionId: event.competitionId,
      fencerId: f.id,
      license: f.license,
      lastName: f.lastName,
      firstName: f.firstName,
      birthDate: f.birthDate,
      pool: poolOf[f.id] ?? null,
      inContention: inTableauContention(f, losers),
    }));
}
