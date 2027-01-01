/**
 * BPM - Escrime - Passages d'un règlement à deux programmes (docs/adr/0127 § 6) : un passage est le
 * couple (prestation, programme), avec son état et son numéro. Règles pures, sans le moteur de
 * notation : l'écran s'en sert aussi.
 * Licensed under GPL-3.0
 */

import {
  canChangeStatus,
  nextStatusOf,
  type ArtisticProgram,
  type PassageStatus,
  type PerformanceStatus,
} from './performanceStatus';
import { applyRunningOrder } from './runningOrder';

export interface Passage {
  readonly program: ArtisticProgram;
  /** Numéro dans l'ordre de ce programme ; sans ordre propre, celui de la prestation */
  readonly order: number;
  /** Départage deux numéros égaux : rang dans la dernière liste posée, sinon ordre d'inscription */
  readonly rank: number;
  /** `planned` : pas encore appelé ; sans passage conduit, l'état de la prestation */
  readonly status: PerformanceStatus;
}

interface Conducted {
  readonly status: PerformanceStatus;
  /** Un `ArtisticPassageStatusChanged` existe : les passages mènent la prestation */
  readonly byPassage: boolean;
  readonly passages: readonly Passage[];
}

/** Forme lue de l'état du domaine comme de `getArtisticState` ; un seul programme : sans passage */
interface Listed {
  readonly performanceId: string;
  readonly order: number;
  readonly status: string;
  readonly passages?: readonly Passage[];
}
export type InProgram<T> = T & { readonly program?: ArtisticProgram; readonly rank?: number };

/** « En cours » au sens de l'ADR-0093 : appelée, prête, en cours ou interrompue. */
const ON_FLOOR: readonly string[] = ['called', 'ready', 'running', 'interrupted'];

/**
 * Changement d'état d'une prestation : dès le premier passage appelé, il ne reste que la suite de
 * `finished` et les sorties.
 */
export const canChangePerformance = (
  p: Pick<Conducted, 'status' | 'byPassage'>,
  to: PerformanceStatus
): boolean =>
  canChangeStatus(p.status, to) && !(p.byPassage && (to === 'finished' || ON_FLOOR.includes(to)));

/** Étape suivante par la commande de prestation ; null quand les passages la donnent. */
export function nextPerformanceStatusOf(
  p: Pick<Conducted, 'status' | 'byPassage'>
): PerformanceStatus | null {
  const next = nextStatusOf(p.status);
  return next && canChangePerformance(p, next) ? next : null;
}

/**
 * Changement d'état d'un passage : appelé, en cours, interrompu puis repris, fini. Un seul passage à
 * la fois par prestation ; une prestation déjà menée en entier (sans passage) le reste.
 */
export function canChangePassage(
  p: Conducted,
  program: ArtisticProgram,
  to: PassageStatus
): boolean {
  const from = p.passages.find(x => x.program === program)?.status;
  if (from === 'planned') {
    return to === 'called' && !p.passages.some(x => ON_FLOOR.includes(x.status));
  }
  if (!p.byPassage || !from || !ON_FLOOR.includes(from)) return false;
  // Un passage n'a pas d'étape « prête » (ADR-0127 § 6)
  return from === 'called' ? to === 'running' : canChangeStatus(from, to);
}

/** Étape suivante d'un passage ; null : aucune. */
export function nextPassageStatusOf(p: Conducted, program: ArtisticProgram): PassageStatus | null {
  const steps = ['called', 'running', 'finished'] as const;
  return steps.find(to => canChangePassage(p, program, to)) ?? null;
}

/** L'état de la prestation vaut pour ses deux programmes. */
export const withPerformanceStatus = <T extends Conducted>(p: T, status: PerformanceStatus): T => ({
  ...p,
  status,
  passages: p.passages.map(x => ({ ...x, status })),
});

/** État de la prestation déduit de ses passages, dès le premier appelé. */
function deducedStatusOf(passages: readonly Passage[]): PerformanceStatus {
  if (passages.every(x => x.status === 'finished')) return 'finished';
  const started = passages.filter(x => x.status !== 'planned');
  return started.length === 1 && started[0].status === 'called' ? 'called' : 'running';
}

/** Rejeu : état d'un passage, et de la prestation qui s'en déduit. */
export function withPassageStatus<T extends Conducted>(
  p: T,
  program: ArtisticProgram,
  status: PassageStatus
): T {
  if (!p.passages.some(x => x.program === program)) return p;
  const passages = p.passages.map(x => (x.program === program ? { ...x, status } : x));
  return { ...p, passages, byPassage: true, status: deducedStatusOf(passages) };
}

/** Prestations vues dans un programme : numéro et état du passage, dans l'ordre de ce programme. */
export const inProgram = <T extends Listed>(
  performances: readonly T[],
  program: ArtisticProgram
): InProgram<T>[] =>
  performances
    .flatMap(p => {
      const x = p.passages?.find(y => y.program === program);
      return x ? [{ ...p, program, order: x.order, rank: x.rank, status: x.status }] : [];
    })
    .sort((a, b) => a.order - b.order || a.rank - b.rank);

/**
 * Passages de l'épreuve dans leur ordre : tout le premier programme, puis tout le second ; à un
 * seul programme, les prestations.
 */
export function inPassageOrder<T extends Listed>(performances: readonly T[]): InProgram<T>[] {
  const programs = performances[0]?.passages?.map(x => x.program) ?? [];
  return programs.length > 0
    ? programs.flatMap(program => inProgram(performances, program))
    : [...performances].sort((a, b) => a.order - b.order);
}

/** Prestation sur la piste, ou à deux programmes celle dont un passage y est ; null sinon. */
export const currentPerformanceOf = <T extends Listed>(
  performances: readonly T[]
): InProgram<T> | null =>
  inPassageOrder(performances).find(p => ON_FLOOR.includes(p.status)) ?? null;

/**
 * Rejeu d'un ordre de passage : d'un programme, ou des deux quand la liste est celle des
 * prestations ; les passages listés se partagent les numéros qu'ils occupaient dans ce programme.
 */
export function applyPassageOrder<T extends Listed & { readonly passages: readonly Passage[] }>(
  performances: readonly T[],
  performanceIds: readonly string[],
  program?: ArtisticProgram
): T[] {
  const places = new Map(
    (performances[0]?.passages ?? [])
      .filter(x => !program || x.program === program)
      .flatMap(x =>
        applyRunningOrder(inProgram(performances, x.program), performanceIds).map(
          ({ performanceId, order }, rank) =>
            [`${x.program}:${performanceId}`, { order, rank }] as const
        )
      )
  );
  return performances.map(p => ({
    ...p,
    passages: p.passages.map(x => ({ ...x, ...places.get(`${x.program}:${p.performanceId}`) })),
  }));
}
