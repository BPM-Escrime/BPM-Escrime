/**
 * BPM - Escrime - Mode Club (docs/adr/0100) : plan d'import d'une épreuve du `.bpm` dans le club.
 * Règle pure (docs/adr/0002) : rapproche les tireurs des membres, convertit les matchs en combats,
 * établit le palmarès. Aucune lecture de fichier ni de base : les données arrivent déjà lues.
 * Licensed under GPL-3.0
 */
import {
  convertMatches,
  type ConvertedBout,
  type ImportMatch,
  type ImportScore,
  type SkipReason,
} from './competitionBouts';
import {
  matchFencers,
  type FencerMatch,
  type ImportFencer,
  type ImportMember,
  type SavedMappings,
} from './competitionImport';

/** Tireur lu dans le `.bpm`, avec son rang final */
export interface SourceFencer extends ImportFencer {
  /** Rang final de l'épreuve ; absent : non classé */
  finalRank?: number;
}

/** Match lu dans le `.bpm` : tireurs par identifiant (résolus par le plan) */
export interface SourceMatch {
  id: string;
  phase: string;
  round?: number;
  status: string;
  maxScore: number;
  scoreA: ImportScore | null;
  scoreB: ImportScore | null;
  duration?: number;
  /** Salves comptées sur le match (docs/adr/0056) ; absent : non comptées */
  salvesA?: number;
  salvesB?: number;
  fencerAId: string | null;
  fencerBId: string | null;
  touches?: readonly { fencerId: string; zone: string }[];
  cards?: readonly { fencerId: string; type: string }[];
}

/** Épreuve lue dans le `.bpm` */
export interface SourceCompetition {
  id: string;
  title: string;
  /** Date ISO AAAA-MM-JJ */
  date: string;
  /** Code d'arme de l'épreuve (E, F, S, L, C) */
  weapon: string;
  /** Catégorie de l'épreuve (SENIOR, U17…) */
  category?: string;
  isTeamEvent: boolean;
  fencers: SourceFencer[];
  matches: SourceMatch[];
}

/** Tireur de l'épreuve et son rapprochement avec un membre */
export interface PlanFencer {
  fencerId: string;
  key: string;
  firstName: string;
  lastName: string;
  license?: string;
  club?: string;
  match: FencerMatch;
}

export interface PlanResult {
  memberId: string;
  rank?: number;
  participants: number;
}

export interface CompetitionPlan {
  ref: string;
  title: string;
  date: string;
  weapon?: string;
  category?: string;
  /** Épreuve par équipes : aucun combat individuel retenu */
  isTeamEvent: boolean;
  fencers: PlanFencer[];
  bouts: ConvertedBout[];
  skipped: Record<SkipReason, number>;
  results: PlanResult[];
  /** Membres rencontrés dans les combats retenus et le palmarès */
  memberIds: string[];
}

const EMPTY_SKIPPED: Record<SkipReason, number> = {
  not_finished: 0,
  no_score: 0,
  forfeit: 0,
  bye: 0,
  no_member: 0,
};

/** Plan d'une épreuve : rapprochements, combats retenus, palmarès */
export function planCompetition(
  comp: SourceCompetition,
  members: readonly ImportMember[],
  mappings: SavedMappings = {}
): CompetitionPlan {
  const matches = matchFencers(comp.fencers, members, mappings);
  const byFencer = new Map(matches.map(m => [m.fencerId, m]));
  const planFencers: PlanFencer[] = comp.fencers.map(f => ({
    fencerId: f.id,
    key: byFencer.get(f.id)!.key,
    firstName: f.firstName,
    lastName: f.lastName,
    license: f.license,
    club: f.club,
    match: byFencer.get(f.id)!,
  }));
  const info = new Map(comp.fencers.map(f => [f.id, f]));
  const sideOf = (fencerId: string | null) => {
    if (!fencerId) return null;
    const f = info.get(fencerId);
    if (!f) return null;
    const m = byFencer.get(fencerId);
    return {
      fencerId,
      memberId: m?.status === 'matched' ? m.memberId : undefined,
      opponent: {
        name: `${f.lastName} ${f.firstName}`.trim(),
        club: f.club || undefined,
        license: f.license || undefined,
      },
    };
  };
  // Une épreuve par équipes n'a pas de combat individuel de tireur : rien à retenir
  const importMatches: ImportMatch[] = comp.isTeamEvent
    ? []
    : comp.matches.map(m => ({
        id: m.id,
        phase: m.phase,
        round: m.round,
        status: m.status,
        maxScore: m.maxScore,
        scoreA: m.scoreA,
        scoreB: m.scoreB,
        duration: m.duration,
        salvesA: m.salvesA,
        salvesB: m.salvesB,
        sideA: sideOf(m.fencerAId),
        sideB: sideOf(m.fencerBId),
        touches: m.touches,
        cards: m.cards,
      }));
  const { bouts, skipped } = comp.isTeamEvent
    ? { bouts: [], skipped: { ...EMPTY_SKIPPED } }
    : convertMatches(importMatches);
  const participants = comp.fencers.length;
  const results: PlanResult[] = [];
  const memberIds = new Set<string>();
  for (const f of comp.fencers) {
    const m = byFencer.get(f.id);
    if (m?.status === 'matched' && m.memberId && !results.some(r => r.memberId === m.memberId)) {
      results.push({ memberId: m.memberId, rank: f.finalRank, participants });
      memberIds.add(m.memberId);
    }
  }
  for (const b of bouts) {
    if (b.memberAId) memberIds.add(b.memberAId);
    if (b.memberBId) memberIds.add(b.memberBId);
  }
  return {
    ref: comp.id,
    title: comp.title,
    date: comp.date,
    weapon: comp.weapon,
    category: comp.category,
    isTeamEvent: comp.isTeamEvent,
    fencers: planFencers,
    bouts,
    skipped,
    results,
    memberIds: [...memberIds],
  };
}
