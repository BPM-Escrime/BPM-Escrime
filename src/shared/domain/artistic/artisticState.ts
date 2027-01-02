/**
 * BPM - Escrime - État artistique d'une épreuve : rejeu pur du journal, états de prestation,
 * notes explicables et classement (docs/adr/0088, 0087). Aucune entrée-sortie ni heure.
 * Licensed under GPL-3.0
 */

import {
  ARTISTIC_EVENT,
  hasLeft,
  isDeparture,
  type ArtisticProgram,
  type PassageStatus,
  type PerformanceStatus,
} from './performanceStatus';
export * from './performanceStatus';
import type { TimeEntry, TimeMark } from './timing';
import type { DeclaredChoreography } from './choreImport';
import {
  groupIncidents,
  validatedPenaltiesOf,
  incidentIdOf,
  type CardColor,
  type Incident,
  type IncidentRuling,
  type IncidentVote,
  type PenaltyReport,
  type VoteChoice,
} from './incidents';
import type {
  ArtisticConfig,
  CellMark,
  ArtisticFormat,
  DeclaredElement,
  ScoreFormulaId,
  PerformanceCategory,
  Mark,
  PenaltyDecision,
  PhraseMark,
  RankedPerformance,
} from './artistic.types';
import { getArtisticProfile } from './profiles';
import {
  scoreClassicalPerformance,
  scoreElementsPerformance,
  scoreLaserPerformance,
  type ClassicalPerformanceScore,
  type JudgeBallot,
} from './performanceScore';
import { rankPerformances } from './ranking';
import {
  applyPassageOrder,
  withPassageStatus,
  withPerformanceStatus,
  type Passage,
} from './passages';
import { applyRunningOrder } from './runningOrder';
import { applyTieDecisions, withTieDecision, type TieDecision } from './tieDecision';
import { rulesOf, rulesScaleOf, rulesStandingsOf } from './rules/rulesScoring';
import type { RulesProfile } from './rules/rulesProfile.types';
import type { PerformanceScore } from './artistic.types';

/** Programmes valides selon la formule du profil. */
export function programsOf(formula: ScoreFormulaId): ArtisticProgram[] {
  if (formula === 'kata_two_runs') return ['run1', 'run2'];
  return formula === 'classical_two_programs' ? ['technique', 'free'] : ['single'];
}

/** Les deux programmes d'un règlement à passages (docs/adr/0127 § 6) ; vide : un seul programme. */
function passageProgramsOf(config: ArtisticConfig | null): ArtisticProgram[] {
  const rules = config ? rulesOf(config) : undefined;
  const scale = rules
    ? rulesScaleOf(rules)
    : config && !config.rules
      ? getArtisticProfile(config.profileId)
      : undefined;
  const programs = scale ? programsOf(scale.scoreFormulaId) : [];
  return programs.length > 1 ? programs : [];
}

export interface StoredBallot {
  readonly program: ArtisticProgram;
  readonly judgeId: string;
  readonly phrases: readonly PhraseMark[];
  readonly criteria: Readonly<Record<string, Mark>>;
  /** Cellules d'un Kata ; absent : autre discipline. */
  readonly cells?: readonly CellMark[];
  readonly ballotVersion: number;
  /** Clôturé par le juge : vrai pour cette version seulement, une correction le remet à faux. */
  readonly closed: boolean;
}

export interface PerformanceState {
  readonly performanceId: string;
  readonly title: string;
  readonly order: number;
  readonly fencerIds: readonly string[];
  readonly status: PerformanceStatus;
  /** Règlement à deux programmes : ses deux passages (docs/adr/0127 § 6) ; vide : un seul programme */
  readonly passages: readonly Passage[];
  /** Conduite par passage : `status` en est déduit, de `called` à `finished` */
  readonly byPassage: boolean;
  /** Catégorie laser (duel, bataille, ensemble) ; absente : aucun contrôle de chronométrage. */
  readonly category: PerformanceCategory | null;
  /** Valeurs déclarées, par un .chore ou à la main (docs/adr/0127 § 4) ; null : aucune. */
  readonly declared: DeclaredChoreography | null;
  /** Éléments techniques annoncés (docs/adr/0124) ; vide pour les autres formules. */
  readonly elements: readonly DeclaredElement[];
  readonly format: ArtisticFormat | null;
  /** Relevés des chronométreurs, dans l'ordre du journal (faits, jamais écrasés). */
  readonly timeMarks: readonly TimeMark[];
  /** Temps saisis à la main encore actifs (au plus un par chronométreur). */
  readonly timeEntries: readonly TimeEntry[];
  readonly ballots: readonly StoredBallot[];
  /** Décisions entrant dans le calcul : manuelles (`decideArtisticPenalty`) et incidents acceptés. */
  readonly penalties: readonly PenaltyDecision[];
  /** Signalements des juges, rectifications appliquées (jamais une pénalité). */
  readonly penaltyReports: readonly PenaltyReport[];
  /** Décisions sur les incidents, dernière décision par incident. */
  readonly incidentRulings: ReadonlyArray<IncidentRuling & { readonly incidentId: string }>;
  /** Votes ouverts sur des incidents, dernière ouverture par incident (docs/adr/0127 § 11). */
  readonly votes: readonly IncidentVote[];
}

export interface ArtisticState {
  readonly profile: ArtisticConfig | null;
  readonly jury: {
    readonly judgeIds: readonly string[];
    readonly presidentId: string | null;
    /** Compte du poste lié à chaque juge (identifiants seulement, ADR-0097) ; absent : aucun lien */
    readonly accounts: Readonly<Record<string, string>>;
    /** Arbitre de l'épreuve tenant chaque place de juge (identifiants, ADR-0127 § 8) ; absent : sans nom */
    readonly referees: Readonly<Record<string, string>>;
  } | null;
  readonly performances: readonly PerformanceState[];
  /** Ordres décidés par le jury entre ex aequo (docs/adr/0127 § 12), sans prestation commune. */
  readonly tieDecisions: readonly TieDecision[];
  /** Dernière prestation publiée, jusqu'au prochain départ (docs/adr/0128 § 10) ; null : aucune. */
  readonly revealedId: string | null;
}

/** Événement rejouable : type et charge (la forme est validée par le contrat). */
export interface ArtisticReplayEvent {
  readonly type: string;
  readonly payload: Record<string, unknown>;
}

/** Union des champs des charges (forme validée par le contrat, docs/adr/0088). */
interface EventPayload {
  profileId: string;
  n3Enabled?: boolean;
  dropExtremes?: boolean;
  /** Règlement personnalisé figé et sa révision (docs/adr/0125 § 5) */
  rules?: RulesProfile;
  rulesRevision?: number;
  judgeIds: string[];
  presidentId: string | null;
  /** Liens juge → compte (ADR-0097), facultatif en `schemaVersion` 1 */
  accountIds?: Record<string, string>;
  /** Juge → arbitre inscrit (ADR-0127 § 8), facultatif en `schemaVersion` 1 */
  refereeIds?: Record<string, string>;
  performanceId: string;
  performanceIds: string[];
  title: string;
  order: number;
  fencerIds: string[];
  program: ArtisticProgram;
  judgeId: string;
  phrases: PhraseMark[];
  criteria: Record<string, Mark>;
  cells?: CellMark[];
  ballotVersion: number;
  decisionId: string;
  points: number;
  eliminated?: boolean;
  measure?: number;
  status: PerformanceStatus;
  category?: PerformanceCategory;
  declared?: DeclaredChoreography;
  elements: DeclaredElement[];
  format?: ArtisticFormat;
  timekeeperId: string;
  kind: TimeMark['kind'];
  at: number;
  durationMs: number;
  oppositionMs: number;
  scope: 'last' | 'all';
  fighters?: number;
  reportId: string;
  phraseId?: string | null;
  elapsedMs?: number | null;
  color?: CardColor;
  reason?: string;
  authorId: string;
  withdrawn?: boolean;
  incidentId: string;
  outcome: 'accepted' | 'rejected';
  choice: VoteChoice;
  authorityId: string;
}

const EMPTY: ArtisticState = {
  profile: null,
  jury: null,
  performances: [],
  tieDecisions: [],
  revealedId: null,
};

export function projectArtistic(events: readonly ArtisticReplayEvent[]): ArtisticState {
  let profile: ArtisticConfig | null = null;
  let programs: ArtisticProgram[] = [];
  let jury: ArtisticState['jury'] = null;
  let tieDecisions: TieDecision[] = [];
  let revealedId: string | null = null;
  let perfs = new Map<string, PerformanceState>();
  const patch = (id: string, f: (p: PerformanceState) => PerformanceState) => {
    const p = perfs.get(id);
    if (p) perfs.set(id, f(p));
  };
  for (const e of events) {
    const p = e.payload as unknown as EventPayload;
    switch (e.type) {
      case ARTISTIC_EVENT.profileSet:
        profile = {
          profileId: p.profileId,
          n3Enabled: p.n3Enabled,
          dropExtremes: p.dropExtremes,
          ...(p.rules ? { rules: p.rules, rulesRevision: p.rulesRevision } : {}),
        };
        programs = passageProgramsOf(profile);
        break;
      case ARTISTIC_EVENT.juryComposed:
        jury = {
          judgeIds: p.judgeIds,
          presidentId: p.presidentId ?? null,
          accounts: p.accountIds ?? {},
          referees: p.refereeIds ?? {},
        };
        break;
      case ARTISTIC_EVENT.performanceRegistered:
        perfs.set(p.performanceId, {
          performanceId: p.performanceId,
          title: p.title,
          order: p.order,
          fencerIds: p.fencerIds,
          status: 'planned',
          passages: programs.map(program => ({
            program,
            order: p.order,
            rank: perfs.size,
            status: 'planned',
          })),
          byPassage: false,
          category: p.category ?? null,
          declared: p.declared ?? null,
          elements: [],
          format: null,
          timeMarks: [],
          timeEntries: [],
          ballots: [],
          penalties: [],
          penaltyReports: [],
          incidentRulings: [],
          votes: [],
        });
        break;
      case ARTISTIC_EVENT.choreographyDeclared:
        // Valeurs remplacées en entier ; sans `fencerIds`, participants inchangés
        patch(p.performanceId, x => ({
          ...x,
          declared: p.declared ?? null,
          fencerIds: (p.fencerIds as string[] | undefined) ?? x.fencerIds,
        }));
        break;
      case ARTISTIC_EVENT.elementsDeclared:
        patch(p.performanceId, x => ({ ...x, elements: p.elements, format: p.format ?? null }));
        break;
      case ARTISTIC_EVENT.ballotSubmitted:
        patch(p.performanceId, x => ({
          ...x,
          ballots: [
            ...x.ballots.filter(b => !(b.program === p.program && b.judgeId === p.judgeId)),
            {
              program: p.program,
              judgeId: p.judgeId,
              phrases: p.phrases,
              criteria: p.criteria,
              ...(p.cells ? { cells: p.cells } : {}),
              ballotVersion: p.ballotVersion,
              closed: false,
            },
          ],
        }));
        break;
      case ARTISTIC_EVENT.ballotClosed:
        patch(p.performanceId, x => ({
          ...x,
          ballots: x.ballots.map(b =>
            b.program === p.program &&
            b.judgeId === p.judgeId &&
            b.ballotVersion === p.ballotVersion
              ? { ...b, closed: true }
              : b
          ),
        }));
        break;
      case ARTISTIC_EVENT.timeMarked:
        patch(p.performanceId, x => ({
          ...x,
          timeMarks: [
            ...x.timeMarks,
            {
              timekeeperId: p.timekeeperId,
              kind: p.kind,
              at: p.at,
              ...(p.fighters === undefined ? {} : { fighters: p.fighters }),
            },
          ],
        }));
        break;
      case ARTISTIC_EVENT.timeEntered:
        patch(p.performanceId, x => ({
          ...x,
          timeEntries: [
            ...x.timeEntries,
            {
              timekeeperId: p.timekeeperId,
              durationMs: p.durationMs,
              oppositionMs: p.oppositionMs,
            },
          ],
        }));
        break;
      case ARTISTIC_EVENT.timeMarksVoided:
        patch(p.performanceId, x => {
          const mine = (f: { timekeeperId: string }) => f.timekeeperId === p.timekeeperId;
          if (p.scope === 'all') {
            return {
              ...x,
              timeMarks: x.timeMarks.filter(m => !mine(m)),
              timeEntries: x.timeEntries.filter(e => !mine(e)),
            };
          }
          // Une saisie à la main n'existe que sans relevé actif : elle est alors le dernier fait.
          if (x.timeEntries.some(mine)) {
            return { ...x, timeEntries: x.timeEntries.filter(e => !mine(e)) };
          }
          const last = x.timeMarks.map(mine).lastIndexOf(true);
          return { ...x, timeMarks: x.timeMarks.filter((_, i) => i !== last) };
        });
        break;
      case ARTISTIC_EVENT.penaltyDecided:
        patch(p.performanceId, x => ({
          ...x,
          penalties: [
            ...x.penalties.filter(d => d.id !== p.decisionId),
            {
              id: p.decisionId,
              points: p.points,
              eliminated: p.eliminated === true,
              ...(p.measure === undefined ? {} : { reason: p.reason, measure: p.measure }),
            },
          ],
        }));
        break;
      case ARTISTIC_EVENT.penaltyReported:
        patch(p.performanceId, x => ({
          ...x,
          penaltyReports: [
            ...x.penaltyReports,
            {
              reportId: p.reportId,
              program: p.program,
              phraseId: p.phraseId ?? null,
              elapsedMs: p.elapsedMs ?? null,
              color: p.color as CardColor,
              reason: p.reason as string,
              authorId: p.authorId,
              withdrawn: false,
            },
          ],
        }));
        break;
      case ARTISTIC_EVENT.penaltyReportRevised:
        patch(p.performanceId, x => ({
          ...x,
          penaltyReports: x.penaltyReports.map(r =>
            r.reportId === p.reportId
              ? {
                  ...r,
                  ...(p.phraseId === undefined ? {} : { phraseId: p.phraseId }),
                  ...(p.elapsedMs === undefined ? {} : { elapsedMs: p.elapsedMs }),
                  ...(p.color === undefined ? {} : { color: p.color }),
                  ...(p.reason === undefined ? {} : { reason: p.reason }),
                  ...(p.withdrawn === undefined ? {} : { withdrawn: p.withdrawn }),
                }
              : r
          ),
        }));
        break;
      case ARTISTIC_EVENT.incidentDecided:
        patch(p.performanceId, x => ({
          ...x,
          incidentRulings: [
            ...x.incidentRulings.filter(d => d.incidentId !== p.incidentId),
            {
              incidentId: p.incidentId,
              outcome: p.outcome,
              points: p.points,
              eliminated: p.eliminated === true,
              authorityId: p.authorityId,
            },
          ],
          // Rejet : le vote est annulé, l'incident reste
          votes:
            p.outcome === 'accepted'
              ? x.votes
              : x.votes.map(v => (incidentIdOf(v) === p.incidentId ? { ...v, voices: [] } : v)),
        }));
        break;
      case ARTISTIC_EVENT.voteOpened:
        patch(p.performanceId, x => {
          const vote = {
            program: p.program,
            phraseId: p.phraseId ?? null,
            reason: p.reason as string,
            voices: [],
          };
          const id = incidentIdOf(vote);
          return {
            ...x,
            votes: [...x.votes.filter(v => incidentIdOf(v) !== id), vote],
            // L'incident est de nouveau à décider : un rejet passé ne déduisait rien
            incidentRulings: x.incidentRulings.filter(d => d.incidentId !== id),
          };
        });
        break;
      case ARTISTIC_EVENT.voteCast:
        patch(p.performanceId, x => ({
          ...x,
          votes: x.votes.map(v =>
            incidentIdOf(v) === p.incidentId
              ? {
                  ...v,
                  voices: [
                    ...v.voices.filter(y => y.judgeId !== p.judgeId),
                    { judgeId: p.judgeId, choice: p.choice },
                  ],
                }
              : v
          ),
        }));
        break;
      case ARTISTIC_EVENT.runningOrderSet:
        // L'ordre du journal, tirage compris, est relu tel quel : aucun hasard au rejeu
        perfs = new Map(
          applyPassageOrder(
            // Ordre d'un programme : celui de la prestation ne bouge pas (docs/adr/0127 § 6)
            e.payload.program
              ? [...perfs.values()]
              : applyRunningOrder([...perfs.values()], p.performanceIds),
            p.performanceIds,
            e.payload.program as ArtisticProgram | undefined
          ).map(x => [x.performanceId, x])
        );
        break;
      case ARTISTIC_EVENT.tieDecided:
        tieDecisions = withTieDecision(tieDecisions, p.performanceIds);
        break;
      case ARTISTIC_EVENT.performanceReopened:
        patch(p.performanceId, x =>
          x.status === 'validated' ? withPerformanceStatus(x, 'deliberating') : x
        );
        break;
      case ARTISTIC_EVENT.statusChanged:
        patch(p.performanceId, x => {
          if (p.status === 'published') revealedId = x.performanceId;
          else if (isDeparture(x.status, p.status)) revealedId = null;
          return withPerformanceStatus(x, p.status);
        });
        break;
      case ARTISTIC_EVENT.passageStatusChanged:
        patch(p.performanceId, x => {
          const from = x.passages.find(y => y.program === p.program)?.status;
          if (from && isDeparture(from, p.status)) revealedId = null;
          return withPassageStatus(x, p.program, p.status as PassageStatus);
        });
        break;
      default:
        break;
    }
  }
  if (!profile && perfs.size === 0 && !jury) return EMPTY;
  return {
    profile,
    jury,
    performances: [...perfs.values()].map(withIncidentPenalties).sort((a, b) => a.order - b.order),
    tieDecisions,
    revealedId,
  };
}

/** Incidents d'une prestation : signalements et votes regroupés, décisions comprises (docs/adr/0090). */
export const incidentsOf = (
  p: Pick<PerformanceState, 'penaltyReports' | 'incidentRulings' | 'votes'>
): Incident[] =>
  groupIncidents(p.penaltyReports, new Map(p.incidentRulings.map(r => [r.incidentId, r])), p.votes);

/**
 * Incidents acceptés ajoutés aux décisions manuelles : un incident sans signalement actif ni voix
 * pour ne déduit rien, un incident rejeté ou en attente non plus.
 */
function withIncidentPenalties(p: PerformanceState): PerformanceState {
  if (p.penaltyReports.length === 0 && p.incidentRulings.length === 0) return p;
  return { ...p, penalties: [...p.penalties, ...validatedPenaltiesOf(incidentsOf(p))] };
}

export interface PerformanceStanding {
  readonly performanceId: string;
  readonly score: PerformanceScore;
  readonly technique?: ClassicalPerformanceScore['technique'];
  readonly free?: ClassicalPerformanceScore['free'];
  /** Kata : passages 1 et 2. */
  readonly run1?: ClassicalPerformanceScore['technique'];
  readonly run2?: ClassicalPerformanceScore['technique'];
  /** Kata : points réellement déduits par décision, sur l'échelle de la note finale. */
  readonly deducted?: Readonly<Record<string, number>>;
}

export interface ArtisticStandings {
  readonly performances: readonly PerformanceStanding[];
  readonly ranking: readonly RankedPerformance[];
}

const toJudgeBallot = (b: StoredBallot): JudgeBallot => ({
  judgeId: b.judgeId,
  phrases: b.phrases,
  criteria: b.criteria,
});

/**
 * Notes et classement de toutes les prestations ; vide tant que le profil n'est pas posé. Les
 * décisions du jury s'appliquent après la cascade du règlement (docs/adr/0127 § 12).
 */
export function standingsOf(state: ArtisticState): ArtisticStandings {
  const standings = cascadeStandingsOf(state);
  return { ...standings, ranking: applyTieDecisions(standings.ranking, state.tieDecisions) };
}

function cascadeStandingsOf(state: ArtisticState): ArtisticStandings {
  const config = state.profile;
  const active = state.performances.filter(p => !hasLeft(p.status));
  const rules = config ? rulesOf(config) : undefined;
  if (config && rules) return rulesStandingsOf(rules, config, active);
  const profile = config && !config.rules ? getArtisticProfile(config.profileId) : undefined;
  if (!config || !profile) return { performances: [], ranking: [] };
  const out: PerformanceStanding[] = [];
  const items: Parameters<typeof rankPerformances>[1][number][] = [];
  for (const perf of active) {
    const of = (program: ArtisticProgram) =>
      perf.ballots.filter(b => b.program === program).map(toJudgeBallot);
    let standing: PerformanceStanding;
    if (profile.scoreFormulaId === 'laser_nfj_2n1_n2') {
      standing = {
        performanceId: perf.performanceId,
        score: scoreLaserPerformance(profile, config, of('single'), perf.penalties),
      };
    } else if (profile.scoreFormulaId === 'laser_elements_art20') {
      standing = {
        performanceId: perf.performanceId,
        score: scoreElementsPerformance(
          profile,
          config,
          of('single'),
          perf.penalties,
          perf.elements
        ),
      };
    } else {
      const s = scoreClassicalPerformance(
        profile,
        config,
        { technique: of('technique'), free: of('free') },
        perf.penalties
      );
      standing = {
        performanceId: perf.performanceId,
        score: s,
        technique: s.technique,
        free: s.free,
      };
    }
    out.push(standing);
    items.push({
      id: perf.performanceId,
      final: standing.score.final,
      penalty: standing.score.penalty,
      n1: standing.score.meanN1,
      n2: standing.score.meanN2,
    });
  }
  return { performances: out, ranking: rankPerformances(profile, items) };
}

/** Note d'un juge pour un programme, telle que le calcul la rend ; absente si rien n'est calculé. */
export function judgeScoreOf(
  standing: PerformanceStanding | undefined,
  program: ArtisticProgram,
  judgeId: string
) {
  const judges = program === 'single' ? standing?.score.judges : standing?.[program]?.judges;
  return judges?.find(j => j.judgeId === judgeId);
}
