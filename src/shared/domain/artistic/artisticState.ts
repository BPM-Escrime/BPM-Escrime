/**
 * BPM - Escrime - État artistique d'une épreuve : rejeu pur du journal, états de prestation,
 * notes explicables et classement (docs/adr/0088, 0087). Aucune entrée-sortie ni heure.
 * Licensed under GPL-3.0
 */

import type { TimeEntry, TimeMark } from './timing';
import type { DeclaredChoreography } from './choreImport';
import {
  groupIncidents,
  validatedPenaltiesOf,
  type CardColor,
  type IncidentRuling,
  type PenaltyReport,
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
import { rulesOf, rulesStandingsOf } from './rules/rulesScoring';
import type { RulesProfile } from './rules/rulesProfile.types';
import type { PerformanceScore } from './artistic.types';

export const ARTISTIC_EVENT = {
  profileSet: 'ArtisticProfileSet',
  performanceRegistered: 'ArtisticPerformanceRegistered',
  juryComposed: 'ArtisticJuryComposed',
  ballotSubmitted: 'ArtisticBallotSubmitted',
  ballotClosed: 'ArtisticBallotClosed',
  timeMarked: 'ArtisticTimeMarked',
  timeMarksVoided: 'ArtisticTimeMarksVoided',
  timeEntered: 'ArtisticTimeEntered',
  penaltyDecided: 'ArtisticPenaltyDecided',
  penaltyReported: 'ArtisticPenaltyReported',
  penaltyReportRevised: 'ArtisticPenaltyReportRevised',
  incidentDecided: 'ArtisticIncidentDecided',
  performanceReopened: 'ArtisticPerformanceReopened',
  statusChanged: 'ArtisticPerformanceStatusChanged',
  elementsDeclared: 'ArtisticElementsDeclared',
} as const;

/** Laser : `single` ; classique : `technique`, `free` ; Kata : `run1`, `run2` (docs/adr/0088). */
export const ARTISTIC_PROGRAMS = ['single', 'technique', 'free', 'run1', 'run2'] as const;
export type ArtisticProgram = (typeof ARTISTIC_PROGRAMS)[number];

export const PERFORMANCE_STATUSES = [
  'planned',
  'called',
  'ready',
  'running',
  'interrupted',
  'finished',
  'deliberating',
  'validated',
  'published',
  'withdrawn',
  'excluded',
  'cancelled',
] as const;
export type PerformanceStatus = (typeof PERFORMANCE_STATUSES)[number];

const FORWARD: readonly PerformanceStatus[] = [
  'planned',
  'called',
  'ready',
  'running',
  'finished',
  'deliberating',
  'validated',
  'published',
];
const ENDED: readonly PerformanceStatus[] = ['withdrawn', 'excluded', 'cancelled'];

const NOT_OPEN: readonly PerformanceStatus[] = ['validated', 'published', ...ENDED];

/** Prestation ouverte à la saisie (bulletins, temps, décisions). */
export const isPerformanceOpen = (status: PerformanceStatus): boolean => !NOT_OPEN.includes(status);

/** Réouverture motivée (docs/adr/0090 § 7) : une prestation validée seulement. */
export const canReopenPerformance = (status: PerformanceStatus): boolean => status === 'validated';

/** Correction possible (ADR-0127 § 13) : ouverte, ou rouvrable. */
export const canCorrectPerformance = (status: PerformanceStatus): boolean =>
  isPerformanceOpen(status) || canReopenPerformance(status);

/** Transitions permises : une étape en avant, interruption et reprise, sortie hors `published`. */
export function canChangeStatus(from: PerformanceStatus, to: PerformanceStatus): boolean {
  if (from === to || from === 'published' || ENDED.includes(from)) return false;
  if (ENDED.includes(to)) return true;
  if (from === 'running' && to === 'interrupted') return true;
  if (from === 'interrupted') return to === 'running';
  const i = FORWARD.indexOf(from);
  return i >= 0 && FORWARD[i + 1] === to;
}

/** Étape suivante de la chaîne d'états (reprise à `running` après une interruption) ; null au bout, hors chaîne ou pour une prestation sortie. */
export function nextStatusOf(from: PerformanceStatus): PerformanceStatus | null {
  if (from === 'interrupted') return 'running';
  const i = FORWARD.indexOf(from);
  return i >= 0 && i + 1 < FORWARD.length ? FORWARD[i + 1] : null;
}

/** Numéro de passage suivant : à la suite du plus grand déjà attribué. */
export function nextOrderOf(orders: readonly number[]): number {
  return Math.max(0, ...orders) + 1;
}

/** Programmes valides selon la formule du profil. */
export function programsOf(formula: ScoreFormulaId): ArtisticProgram[] {
  if (formula === 'kata_two_runs') return ['run1', 'run2'];
  return formula === 'classical_two_programs' ? ['technique', 'free'] : ['single'];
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
  /** Catégorie laser (duel, bataille, ensemble) ; absente : aucun contrôle de chronométrage. */
  readonly category: PerformanceCategory | null;
  /** Valeurs déclarées par une chorégraphie importée (.chore) ; null : prestation saisie à la main. */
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
}

export interface ArtisticState {
  readonly profile: ArtisticConfig | null;
  readonly jury: {
    readonly judgeIds: readonly string[];
    readonly presidentId: string | null;
    /** Compte du poste lié à chaque juge (identifiants seulement, ADR-0097) ; absent : aucun lien */
    readonly accounts: Readonly<Record<string, string>>;
  } | null;
  readonly performances: readonly PerformanceState[];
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
  performanceId: string;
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
  authorityId: string;
}

const EMPTY: ArtisticState = { profile: null, jury: null, performances: [] };

export function projectArtistic(events: readonly ArtisticReplayEvent[]): ArtisticState {
  let profile: ArtisticConfig | null = null;
  let jury: ArtisticState['jury'] = null;
  const perfs = new Map<string, PerformanceState>();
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
        break;
      case ARTISTIC_EVENT.juryComposed:
        jury = {
          judgeIds: p.judgeIds,
          presidentId: p.presidentId ?? null,
          accounts: p.accountIds ?? {},
        };
        break;
      case ARTISTIC_EVENT.performanceRegistered:
        perfs.set(p.performanceId, {
          performanceId: p.performanceId,
          title: p.title,
          order: p.order,
          fencerIds: p.fencerIds,
          status: 'planned',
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
        });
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
        }));
        break;
      case ARTISTIC_EVENT.performanceReopened:
        patch(p.performanceId, x =>
          x.status === 'validated' ? { ...x, status: 'deliberating' } : x
        );
        break;
      case ARTISTIC_EVENT.statusChanged:
        patch(p.performanceId, x => ({ ...x, status: p.status }));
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
  };
}

/** Rulings par incident, pour regrouper les signalements (docs/adr/0090). */
export const rulingsMapOf = (p: Pick<PerformanceState, 'incidentRulings'>) =>
  new Map(p.incidentRulings.map(r => [r.incidentId, r]));

/**
 * Incidents acceptés ajoutés aux décisions manuelles : un incident sans signalement actif ne
 * déduit rien, un incident rejeté ou en attente non plus.
 */
function withIncidentPenalties(p: PerformanceState): PerformanceState {
  if (p.penaltyReports.length === 0 && p.incidentRulings.length === 0) return p;
  const incidents = groupIncidents(p.penaltyReports, rulingsMapOf(p));
  return { ...p, penalties: [...p.penalties, ...validatedPenaltiesOf(incidents)] };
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

/** Prestations sorties : ni note, ni rang. */
const LEFT = new Set<PerformanceStatus>(['withdrawn', 'excluded', 'cancelled']);

/** Notes et classement de toutes les prestations ; vide tant que le profil n'est pas posé. */
export function standingsOf(state: ArtisticState): ArtisticStandings {
  const config = state.profile;
  const active = state.performances.filter(p => !LEFT.has(p.status));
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
