/**
 * BPM - Escrime - Événements et états d'une prestation artistique (docs/adr/0088, 0127). Sans
 * aucun import : l'écran s'en sert sans embarquer le moteur de notation.
 * Licensed under GPL-3.0
 */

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
  voteOpened: 'ArtisticVoteOpened',
  voteCast: 'ArtisticVoteCast',
  performanceReopened: 'ArtisticPerformanceReopened',
  statusChanged: 'ArtisticPerformanceStatusChanged',
  passageStatusChanged: 'ArtisticPassageStatusChanged',
  elementsDeclared: 'ArtisticElementsDeclared',
  tieDecided: 'ArtisticTieDecided',
  runningOrderSet: 'ArtisticRunningOrderSet',
  choreographyDeclared: 'ArtisticChoreographyDeclared',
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

/** États d'un passage, règlement à deux programmes (docs/adr/0127 § 6). */
export const PASSAGE_STATUSES = ['called', 'running', 'interrupted', 'finished'] as const;
export type PassageStatus = (typeof PASSAGE_STATUSES)[number];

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

export type ResultsScope = 'validated' | 'published';

/** Statuts admis par portée : « validée » = clôturée en interne, « publiée » = montrée au public. */
export const SCOPE_STATUSES: Readonly<Record<ResultsScope, readonly string[]>> = {
  validated: ['validated', 'published'],
  published: ['published'],
};

/** Prestation sortie (forfait, exclusion, erreur d'inscription) : ni note, ni rang, ni tireur retenu. */
export const hasLeft = (status: PerformanceStatus): boolean => ENDED.includes(status);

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

/** Départ d'une prestation ou d'un passage : en cours, hors reprise (docs/adr/0128 § 10). */
export const isDeparture = (from: PerformanceStatus, to: PerformanceStatus): boolean =>
  to === 'running' && from !== 'interrupted';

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
