/**
 * BPM - Escrime - Rapport de résultats artistiques (docs/adr/0091, 0087).
 * Pur : un état rejoué du journal et une portée donnent des lignes déjà classées, sans calcul
 * dans l'écran ni dans un export. La portée « publiée » ne contient que des prestations publiées,
 * reclassées entre elles : aucune note ni aucun rang d'une prestation non publiée n'y figure.
 * Licensed under GPL-3.0
 */

import {
  incidentsOf,
  standingsOf,
  type ArtisticProgram,
  type ArtisticState,
  type StoredBallot,
} from './artisticState';
import { incidentColorOf, penaltyReasonsOf, type CardColor } from './incidents';
import { inPassageOrder } from './passages';
import { hasLeft } from './performanceStatus';
import { getArtisticProfile } from './profiles';
import { rulesOf, rulesReasonsOf } from './rules/rulesScoring';

export type ResultsScope = 'validated' | 'published';
/** « order » : ordre de passage, jamais un fichier de résultats (docs/adr/0092 § 1, 0128 § 6) */
export type ReportScope = ResultsScope | 'order';

/** Statuts admis par portée : « validée » = clôturée en interne, « publiée » = montrée au public. */
export const SCOPE_STATUSES: Readonly<Record<ResultsScope, readonly string[]>> = {
  validated: ['validated', 'published'],
  published: ['published'],
};

/** Bulletin d'un juge (docs/adr/0092 § 1) : ses notes seules, ni carton signalé ni voix */
export type ReportBallot = Pick<StoredBallot, 'phrases' | 'criteria' | 'cells'>;

export interface ReportJudge {
  readonly judgeId: string;
  readonly status: 'complete' | 'incomplete';
  readonly n1: number | null;
  readonly n2: number | null;
  readonly total: number | null;
  readonly ballot: ReportBallot;
}

export interface ReportProgram {
  readonly program: ArtisticProgram;
  readonly score: number | null;
  readonly judges: readonly ReportJudge[];
  readonly dropped: readonly string[];
}

/** Incident tranché (décision du jury) : identifiants et catalogue seulement, jamais de texte libre. */
export interface ReportIncident {
  readonly incidentId: string;
  readonly program: ArtisticProgram;
  readonly phraseId: string | null;
  readonly reason: string;
  readonly color: string;
  readonly elapsedMs: number | null;
  /** Juges distincts ayant signalé */
  readonly reporters: number;
  readonly outcome: 'accepted' | 'rejected';
  readonly points: number;
  readonly eliminated: boolean;
}

export interface ReportPenalty {
  readonly id: string;
  readonly points: number;
  readonly eliminated: boolean;
  /** Pénalité à formule (durée, opposition) d'un règlement générique : motif et couleur. */
  readonly reason?: string;
  readonly color?: CardColor;
}

export interface ReportRow {
  /** Rang dans la portée ; null : non classée (incomplète ou éliminée) */
  readonly rank: number | null;
  readonly performanceId: string;
  /** Portée « order », règlement à deux programmes : passage de la ligne (numéro et état) */
  readonly program?: ArtisticProgram;
  readonly order: number;
  readonly title: string;
  readonly fencerIds: readonly string[];
  readonly status: string;
  readonly scoreStatus: 'complete' | 'incomplete' | 'eliminated' | 'none';
  readonly provisional: boolean;
  readonly meanN1: number | null;
  readonly meanN2: number | null;
  readonly meanTotal: number | null;
  /** Pénalités effectivement validées (décisions), jamais des propositions */
  readonly penalties: readonly ReportPenalty[];
  /** null : portée « order », sans pénalité */
  readonly penaltyTotal: number | null;
  readonly final: number | null;
  readonly tieReason: string | null;
  readonly juryRequired: boolean;
  readonly programs: readonly ReportProgram[];
  /** Incidents tranchés seulement : une proposition non décidée ne sort jamais d'un rapport */
  readonly incidents: readonly ReportIncident[];
}

export interface ResultsReport {
  readonly profileId: string | null;
  readonly scope: ReportScope;
  readonly provisional: boolean;
  readonly rows: readonly ReportRow[];
}

/** Ordre de passage : prestations non sorties, ou leurs passages programme par programme ; ni note, ni rang, ni pénalité, ni incident */
const orderRowsOf = (state: ArtisticState): ReportRow[] =>
  inPassageOrder(state.performances.filter(p => !hasLeft(p.status))).map(p => ({
    rank: null,
    performanceId: p.performanceId,
    ...(p.program ? { program: p.program } : {}),
    order: p.order,
    title: p.title,
    fencerIds: [...p.fencerIds],
    status: p.status,
    scoreStatus: 'none',
    provisional: false,
    meanN1: null,
    meanN2: null,
    meanTotal: null,
    penalties: [],
    penaltyTotal: null,
    final: null,
    tieReason: null,
    juryRequired: false,
    programs: [],
    incidents: [],
  }));

/** Rapport d'une portée : prestations admises par la portée, classées entre elles. */
export function resultsReportOf(state: ArtisticState, scope: ReportScope): ResultsReport {
  const profileId = state.profile?.profileId ?? null;
  if (scope === 'order') return { profileId, scope, provisional: false, rows: orderRowsOf(state) };
  const admitted = SCOPE_STATUSES[scope];
  const scoped: ArtisticState = {
    ...state,
    performances: state.performances.filter(p => admitted.includes(p.status)),
  };
  const standings = standingsOf(scoped);
  const rules = state.profile ? rulesOf(state.profile) : undefined;
  const colorOf = (reason: string | undefined) =>
    rules?.formulaPenalties.find(f => f.id === reason)?.color;
  const published = state.profile && getArtisticProfile(state.profile.profileId);
  const reasons = rules
    ? rulesReasonsOf(rules)
    : published
      ? penaltyReasonsOf(published.scoreFormulaId)
      : [];
  const rows: ReportRow[] = scoped.performances.map(p => {
    const s = standings.performances.find(x => x.performanceId === p.performanceId);
    const r = standings.ranking.find(x => x.id === p.performanceId);
    const programs: ReportProgram[] = [];
    const ballotOf = (program: ArtisticProgram, judgeId: string): ReportBallot => {
      // Chaque note du calcul vient d'un bulletin de ce juge dans ce programme
      const b = p.ballots.find(x => x.program === program && x.judgeId === judgeId)!;
      return { phrases: b.phrases, criteria: b.criteria, ...(b.cells ? { cells: b.cells } : {}) };
    };
    const add = (
      program: ArtisticProgram,
      src: {
        judges: ReadonlyArray<Omit<ReportJudge, 'ballot'>>;
        score: number | null;
        dropped?: readonly string[];
      }
    ) =>
      programs.push({
        program,
        score: src.score,
        dropped: [...(src.dropped ?? [])],
        judges: src.judges.map(j => ({
          judgeId: j.judgeId,
          status: j.status,
          n1: j.n1,
          n2: j.n2,
          total: j.total,
          ballot: ballotOf(program, j.judgeId),
        })),
      });
    if (s?.technique || s?.free) {
      if (s.technique) add('technique', s.technique);
      if (s.free) add('free', s.free);
    } else if (s?.run1 && s.run2) {
      add('run1', s.run1);
      add('run2', s.run2);
    } else if (s) {
      add('single', { judges: s.score.judges, score: s.score.meanTotal, dropped: s.score.dropped });
    }
    return {
      rank: r?.rank ?? null,
      performanceId: p.performanceId,
      order: p.order,
      title: p.title,
      fencerIds: [...p.fencerIds],
      status: p.status,
      scoreStatus: s?.score.status ?? 'none',
      provisional: s?.score.provisional ?? false,
      meanN1: s?.score.meanN1 ?? null,
      meanN2: s?.score.meanN2 ?? null,
      meanTotal: s?.score.meanTotal ?? null,
      penalties: p.penalties.map(d => ({
        id: d.id,
        points: s?.deducted?.[d.id] ?? d.points,
        eliminated: d.eliminated === true,
        ...(colorOf(d.reason) ? { reason: d.reason, color: colorOf(d.reason) } : {}),
      })),
      penaltyTotal: s?.score.penalty ?? 0,
      final: s?.score.final ?? null,
      tieReason: r?.tieReason ?? null,
      juryRequired: r?.juryRequired ?? false,
      programs,
      incidents: incidentsOf(p).flatMap(i =>
        i.ruling
          ? [
              {
                incidentId: i.incidentId,
                program: i.program,
                phraseId: i.phraseId,
                reason: i.reason,
                color: incidentColorOf(reasons, i),
                elapsedMs: i.elapsedMs,
                reporters: i.authors.length,
                outcome: i.ruling.outcome,
                // Kata : 0 au-delà du nombre d'occurrences permis (docs/adr/0090 § 4)
                points: s?.deducted?.[i.incidentId] ?? i.ruling.points,
                eliminated: i.ruling.eliminated,
              },
            ]
          : []
      ),
    };
  });
  rows.sort((a, b) => {
    if (a.rank !== null && b.rank !== null) return a.rank - b.rank || a.order - b.order;
    if (a.rank !== null) return -1;
    if (b.rank !== null) return 1;
    return a.order - b.order;
  });
  return {
    profileId,
    scope,
    provisional: rows.some(r => r.provisional),
    rows,
  };
}

/** Cellule CSV : guillemets doublés, et formule neutralisée (=, +, -, @, tabulation) */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'number' ? String(value) : value;
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[";\n\r]/.test(text) ? `"${text.split('"').join('""')}"` : text;
}

/** Valeur exacte du calcul, sans arrondi (docs/adr/0087 : l'arrondi d'affichage est celui du tableur) ; absente : cellule vide */
const num = (n: number | null): number | null => n;

/** Classement : une ligne par prestation ; participants nommés par l'appelant (jamais le domaine) */
export function resultsCsvOf(
  report: ResultsReport,
  participants: (fencerIds: readonly string[]) => string
): string {
  const head = [
    'rang',
    'passage',
    'titre',
    'participants',
    'statut',
    'N1',
    'N2',
    'penalites',
    'note_finale',
    'departage',
    'provisoire',
  ];
  const lines = report.rows.map(r =>
    [
      r.rank,
      r.order,
      r.title,
      participants(r.fencerIds),
      r.status,
      num(r.meanN1),
      num(r.meanN2),
      num(r.penaltyTotal),
      num(r.final),
      r.tieReason ?? (r.juryRequired ? 'jury' : ''),
      r.provisional ? 'oui' : 'non',
    ]
      .map(csvCell)
      .join(';')
  );
  return [head.join(';'), ...lines].join('\r\n') + '\r\n';
}

/** Détail : une ligne par juge et programme, pour reconstruire chaque note finale */
export function resultsDetailCsvOf(report: ResultsReport): string {
  const head = ['passage', 'titre', 'programme', 'juge', 'etat', 'N1', 'N2', 'total', 'ecarte'];
  const lines: string[] = [];
  for (const r of report.rows)
    for (const p of r.programs)
      for (const j of p.judges)
        lines.push(
          [
            r.order,
            r.title,
            p.program,
            j.judgeId,
            j.status,
            num(j.n1),
            num(j.n2),
            num(j.total),
            p.dropped.includes(j.judgeId) ? 'oui' : 'non',
          ]
            .map(csvCell)
            .join(';')
        );
  return [head.join(';'), ...lines].join('\r\n') + '\r\n';
}
