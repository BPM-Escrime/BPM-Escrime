/**
 * BPM - Escrime - Signalements de pénalité, incidents et délibération (EA-11 #2314,
 * docs/adr/0090) : pur. Un signalement n'est jamais une pénalité : seule une décision acceptée
 * (docs/adr/0087) entre dans le calcul. Heure et hasard n'interviennent pas.
 * Licensed under GPL-3.0
 */
import type { ArtisticProgram } from './artisticState';
import type { ScoreFormulaId } from './artistic.types';

/** Gravité croissante : la sanction la plus faible est la première. */
export const CARD_COLORS = ['yellow', 'red', 'black'] as const;
export type CardColor = (typeof CARD_COLORS)[number];

export interface PenaltyReason {
  readonly code: string;
  readonly color: CardColor;
  /** Points proposés ; null : élimination (noir) ou montant fixé par l'autorité ('other'). */
  readonly points: number | null;
  readonly eliminates: boolean;
}

/** Motif libre : le montant est fixé par l'autorité qui décide. */
export const OTHER_REASON = 'other';

const r = (code: string, color: CardColor, points: number | null, eliminates = false) =>
  Object.freeze({ code, color, points, eliminates });

/**
 * Tableau des pénalités du Livret 4 laser (§ 6). Durée et temps d'opposition n'y figurent pas :
 * ils viennent du chronométrage (propositions `time:…`, docs/adr/0088).
 */
export const LASER_PENALTY_REASONS: readonly PenaltyReason[] = Object.freeze([
  r('involuntary_contact', 'yellow', 0.5),
  r('setup_time_exceeded', 'yellow', 0.5),
  r('late_call', 'yellow', 0.5),
  r('involuntary_stage_exit', 'yellow', 0.5),
  r('lit_blade_grabbed', 'yellow', 0.5),
  r('uncontrolled_stage_exit', 'red', 1),
  r('extra_touching_weapon', 'red', 1),
  r('dangerous_execution', 'red', 1),
  r('outfit_non_compliant', 'red', 1),
  r('claim_invalidated', 'red', 1),
  r('injury', 'black', null, true),
  r('assistant_intervention', 'black', null, true),
  r('unsporting_conduct', 'black', null, true),
  r('stage_abandoned', 'black', null, true),
  r(OTHER_REASON, 'yellow', null),
]);

/**
 * Classique FFE : le tableau des sanctions n'est pas confirmé, seul le motif libre est ouvert ;
 * l'autorité fixe le montant.
 */
export const CLASSICAL_PENALTY_REASONS: readonly PenaltyReason[] = Object.freeze([
  r(OTHER_REASON, 'yellow', null),
]);

/** Sabre laser artistique /20 (docs/adr/0124) : gravité = motif distinct, montant du tableau. */
export const LASER_ART_PENALTY_REASONS: readonly PenaltyReason[] = Object.freeze([
  r('fall_light', 'yellow', 0.5),
  r('fall', 'red', 1),
  r('fall_serious', 'red', 2),
  r('weapon_control_light', 'yellow', 0.5),
  r('weapon_control', 'red', 1),
  r('weapon_control_serious', 'red', 2),
  r('involuntary_stage_exit', 'yellow', 0.5),
  r('uncontrolled_stage_exit', 'red', 1),
  r('duration_off_light', 'yellow', 0.5),
  r('duration_off', 'red', 1),
  r('dangerous_execution', 'red', 1),
  r('serious_danger', 'red', 2),
  r('safety_disqualification', 'black', null, true),
  r(OTHER_REASON, 'yellow', null),
]);

export function penaltyReasonsOf(formula: ScoreFormulaId): readonly PenaltyReason[] {
  if (formula === 'laser_nfj_2n1_n2') return LASER_PENALTY_REASONS;
  return formula === 'laser_elements_art20' ? LASER_ART_PENALTY_REASONS : CLASSICAL_PENALTY_REASONS;
}

export interface PenaltyReport {
  readonly reportId: string;
  readonly program: ArtisticProgram;
  /** Phrase concernée ; null : incident hors phrase (appel, tenue, durée…). */
  readonly phraseId: string | null;
  /** Temps de prestation du signalement (ms) ; null si non relevé. */
  readonly elapsedMs: number | null;
  readonly color: CardColor;
  readonly reason: string;
  readonly authorId: string;
  /** Retiré par rectification : conservé dans le journal, ignoré ici. */
  readonly withdrawn: boolean;
}

export interface IncidentRuling {
  readonly outcome: 'accepted' | 'rejected';
  readonly points: number;
  readonly eliminated: boolean;
  readonly authorityId: string;
}

/** Avis d'un juge sur un incident soumis au vote (docs/adr/0127 § 11). */
export const VOTE_CHOICES = ['for', 'against', 'abstain'] as const;
export type VoteChoice = (typeof VOTE_CHOICES)[number];

/** Vote ouvert sur un incident, même sans signalement ; au plus une voix par juge, la dernière. */
export interface IncidentVote extends Pick<PenaltyReport, 'program' | 'phraseId' | 'reason'> {
  readonly voices: ReadonlyArray<{ readonly judgeId: string; readonly choice: VoteChoice }>;
}

export type IncidentStatus = 'proposed' | 'accepted' | 'rejected';

export interface Incident {
  readonly incidentId: string;
  readonly program: ArtisticProgram;
  readonly phraseId: string | null;
  readonly reason: string;
  readonly reports: readonly PenaltyReport[];
  /** Juges distincts ayant signalé (un juge qui signale deux fois compte une fois). */
  readonly authors: readonly string[];
  /** Juges comptés au seuil : ont signalé ou voté pour, la voix primant sur le signalement. */
  readonly supporters: readonly string[];
  /** Vote de l'incident, ouvert jusqu'à la décision ; null : aucun. */
  readonly vote: (IncidentVote & { readonly open: boolean }) | null;
  /** Sanction la plus faible parmi les signalements ; null : incident né d'un vote, sans signalement. */
  readonly color: CardColor | null;
  readonly elapsedMs: number | null;
  readonly status: IncidentStatus;
  readonly ruling: IncidentRuling | null;
}

/** Même programme, même phrase (ou hors phrase), même motif : une proximité de temps seule n'agrège pas. */
export const incidentIdOf = (
  report: Pick<PenaltyReport, 'program' | 'phraseId' | 'reason'>
): string => `inc:${report.program}:${report.phraseId ?? '-'}:${report.reason}`;

const severity = (c: CardColor) => CARD_COLORS.indexOf(c);

export function groupIncidents(
  reports: readonly PenaltyReport[],
  rulings: ReadonlyMap<string, IncidentRuling>,
  votes: readonly IncidentVote[] = []
): Incident[] {
  const ballots = new Map(votes.map(v => [incidentIdOf(v), v]));
  const groups = new Map<string, PenaltyReport[]>([...ballots.keys()].map(id => [id, []]));
  for (const rep of reports) {
    if (rep.withdrawn) continue;
    const id = incidentIdOf(rep);
    groups.set(id, [...(groups.get(id) ?? []), rep]);
  }
  const out: Incident[] = [];
  for (const [incidentId, list] of groups) {
    const vote = ballots.get(incidentId) ?? null;
    const voices = vote?.voices ?? [];
    const inFavour = voices.filter(v => v.choice === 'for').map(v => v.judgeId);
    const { program, phraseId, reason } = vote ?? list[0];
    const times = list.map(x => x.elapsedMs).filter((t): t is number => t !== null);
    const ruling = rulings.get(incidentId) ?? null;
    // Ni signalement actif ni voix pour : une décision acceptée ne déduit rien (docs/adr/0090 § 2)
    if (ruling?.outcome === 'accepted' && list.length + inFavour.length === 0) continue;
    const authors = [...new Set(list.map(x => x.authorId))];
    const silent = authors.filter(a => !voices.some(v => v.judgeId === a));
    out.push({
      incidentId,
      program,
      phraseId,
      reason,
      reports: list,
      authors,
      supporters: [...silent, ...inFavour],
      vote: vote && { ...vote, open: ruling === null },
      color: list.reduce<CardColor | null>(
        (c, x) => (c === null || severity(x.color) < severity(c) ? x.color : c),
        null
      ),
      elapsedMs: times.length > 0 ? Math.min(...times) : null,
      status: ruling ? ruling.outcome : 'proposed',
      ruling,
    });
  }
  return out.sort((a, b) => (a.elapsedMs ?? Infinity) - (b.elapsedMs ?? Infinity));
}

/**
 * Nombre de juges distincts requis. Classique : au moins 50 % des juges ; laser : majorité
 * (Livret 4 : « une pénalité ne peut être mise que si la majorité des juges l'emporte »).
 */
export function thresholdOf(formula: ScoreFormulaId, judgeCount: number): number {
  if (judgeCount <= 0) return 1;
  return formula === 'classical_two_programs'
    ? Math.ceil(judgeCount / 2)
    : Math.floor(judgeCount / 2) + 1;
}

/** Seuls les juges du jury comptent : un auteur hors jury ne fait pas nombre. */
export function thresholdMet(
  incident: Pick<Incident, 'supporters'>,
  juryIds: readonly string[],
  formula: ScoreFormulaId
): boolean {
  const n = incident.supporters.filter(a => juryIds.includes(a)).length;
  return n >= thresholdOf(formula, juryIds.length);
}

/** Couleur d'un incident : celle de ses signalements, sinon celle du motif au catalogue. */
export const incidentColorOf = (
  reasons: readonly PenaltyReason[],
  incident: Pick<Incident, 'color' | 'reason'>
): CardColor =>
  incident.color ?? reasons.find(x => x.code === incident.reason)?.color ?? CARD_COLORS[0];

export interface IncidentPenalty {
  readonly points: number;
  readonly eliminated: boolean;
}

/**
 * Sanction proposée pour un incident : montant du tableau pour le motif, sinon à fixer par
 * l'autorité (null). Le noir élimine, sans points.
 */
export function proposedPenaltyOf(
  reasons: readonly PenaltyReason[],
  incident: Pick<Incident, 'reason'>
): IncidentPenalty | null {
  const reason = reasons.find(x => x.code === incident.reason);
  if (!reason) return null;
  if (reason.eliminates) return { points: 0, eliminated: true };
  return reason.points === null ? null : { points: reason.points, eliminated: false };
}

/** Pénalité entrant dans le calcul : seulement un incident accepté ; sinon rien (0 déduit). */
export function validatedPenaltiesOf(
  incidents: readonly Incident[]
): Array<{ id: string; points: number; eliminated: boolean }> {
  return incidents
    .filter(i => i.ruling?.outcome === 'accepted')
    .map(i => ({
      id: i.incidentId,
      points: i.ruling!.points,
      eliminated: i.ruling!.eliminated,
    }));
}

/**
 * Points et élimination d'une décision acceptée (docs/adr/0090 § 4) : le catalogue prime, l'entrée
 * n'est lue que pour un motif libre. `null` : motif libre sans points fournis.
 */
export function rulingPenaltyOf(
  proposed: { points: number; eliminated: boolean } | null,
  input: { points?: number; eliminated?: boolean }
): { points: number; eliminated: boolean } | null {
  if (proposed) return { points: proposed.points, eliminated: proposed.eliminated };
  if (input.points === undefined) return null;
  return { points: input.points, eliminated: input.eliminated === true };
}

/**
 * Indépendance des juges (docs/adr/0090 § 8) : un juge du jury qui n'a pas clos tous ses bulletins
 * ne voit ni les notes de ses pairs ni la note finale. Sans juge, ou hors jury : vue du DT.
 */
export function viewerRestrictedOf(
  viewerJudgeId: string | undefined,
  juryIds: readonly string[],
  programs: readonly string[],
  ballots: ReadonlyArray<{ program: string; judgeId: string; closed: boolean }>
): boolean {
  if (viewerJudgeId === undefined || !juryIds.includes(viewerJudgeId)) return false;
  return !programs.every(pr =>
    ballots.some(b => b.program === pr && b.judgeId === viewerJudgeId && b.closed)
  );
}

/** Total des points des pénalités validées d'une prestation et présence d'une élimination. */
export function penaltyTotalsOf(
  penalties: ReadonlyArray<{ points: number; eliminated?: boolean }>
): {
  points: number;
  eliminated: boolean;
} {
  return {
    points: penalties.reduce((n, d) => n + d.points, 0),
    eliminated: penalties.some(d => d.eliminated === true),
  };
}
