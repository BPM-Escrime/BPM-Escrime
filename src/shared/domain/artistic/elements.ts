/**
 * BPM - Escrime - Éléments techniques annoncés et note d'un juge /20 (docs/adr/0124).
 * Pur : la note d'un élément est le niveau d'exécution (%), portée par la phrase de même
 * identifiant dans le bulletin ; absente, le bulletin est incomplet, jamais zéro.
 * Licensed under GPL-3.0
 */
import type {
  ArtisticFormat,
  ArtisticProfile,
  DeclaredElement,
  ElementType,
  JudgeScore,
  Mark,
  PhraseMark,
} from './artistic.types';
import { assertProfileFormula } from './profiles';

/** Niveaux d'exécution : non validé, faible, correct, bon, excellent. */
export const ELEMENT_LEVELS = [0, 40, 70, 90, 100] as const;

/** Valeur de base permise par type d'élément (bornes incluses, pas de 0,5). */
export const ELEMENT_BASE_RANGES: Readonly<Record<ElementType, readonly [number, number]>> =
  Object.freeze({
    isolated_move: [0.5, 0.5],
    partial_block: [1, 1.5],
    full_cell: [2, 2],
    enriched_cell: [2.5, 2.5],
    chained_cells: [2, 3],
  });

/** Repères de la proposition : durée, temps martial et nombre de phrases conseillés. */
export const FORMAT_GUIDES: Readonly<
  Record<
    ArtisticFormat,
    {
      readonly durationS: readonly [number, number];
      readonly martialS: readonly [number, number];
      readonly phrases: readonly [number, number];
    }
  >
> = Object.freeze({
  solo_short: { durationS: [60, 60], martialS: [15, 15], phrases: [2, 2] },
  solo_long: { durationS: [120, 120], martialS: [30, 30], phrases: [3, 4] },
  duo: { durationS: [120, 240], martialS: [30, 60], phrases: [4, 6] },
  group: { durationS: [120, 240], martialS: [30, 60], phrases: [4, 7] },
});

const isStep = (value: number, step: number) =>
  Number.isInteger(Math.round((value / step) * 1e6) / 1e6);

/**
 * « Avant la prestation » (ADR-0124, ADR-0127 § 4) : plus de déclaration, d'éléments ou de
 * chorégraphie, une fois commencée, sortie ou notée.
 */
export function canDeclareElements(performance: {
  readonly status: string;
  readonly ballots: readonly unknown[];
}): boolean {
  return (
    ['planned', 'called', 'ready'].includes(performance.status) && performance.ballots.length === 0
  );
}

/** Première raison de refus d'une déclaration ; null : acceptée. Un total au-delà de 5 est permis. */
export function checkElements(elements: readonly DeclaredElement[]): string | null {
  const ids = new Set<string>();
  for (const el of elements) {
    if (ids.has(el.elementId)) return `duplicate:${el.elementId}`;
    ids.add(el.elementId);
    const [min, max] = ELEMENT_BASE_RANGES[el.type];
    if (!(el.baseValue >= min && el.baseValue <= max && isStep(el.baseValue, 0.5))) {
      return `base_value:${el.elementId}`;
    }
    if (el.cells.some(c => !Number.isInteger(c) || c < 1 || c > 6)) return `cell:${el.elementId}`;
  }
  return null;
}

/** Note d'un juge : technique (base × niveau, plafonnée) + somme des critères ; `n1`, `n2`. */
export function scoreElementsJudge(
  profile: ArtisticProfile,
  ballot: {
    readonly judgeId: string;
    readonly phrases: readonly PhraseMark[];
    readonly criteria?: Readonly<Record<string, Mark>>;
  },
  elements: readonly DeclaredElement[]
): JudgeScore {
  assertProfileFormula(profile, 'laser_elements_art20');
  const missing: string[] = [];
  if (elements.length === 0) missing.push('elements');
  let technical = 0;
  for (const el of elements) {
    const label = `phrase:${el.elementId}`;
    const mark = ballot.phrases.find(p => p.phraseId === el.elementId)?.mark ?? null;
    if (mark === null) missing.push(label);
    else if (!(ELEMENT_LEVELS as readonly number[]).includes(mark)) {
      missing.push(`invalid:${label}`);
    } else technical += (el.baseValue * mark) / 100;
  }
  for (const p of ballot.phrases) {
    if (!elements.some(el => el.elementId === p.phraseId)) {
      missing.push(`invalid:phrase:${p.phraseId}`);
    }
  }
  let artistic = 0;
  for (const key of profile.artisticCriteria) {
    const mark = ballot.criteria?.[key] ?? null;
    if (mark === null) missing.push(`criterion:${key}`);
    else if (
      !(mark >= 0 && mark <= profile.artisticCriterionMax) ||
      (profile.criterionStep && !isStep(mark, profile.criterionStep))
    ) {
      missing.push(`invalid:criterion:${key}`);
    } else artistic += mark;
  }
  const { judgeId } = ballot;
  if (missing.length > 0) {
    return { judgeId, status: 'incomplete', missing, n1: null, n2: null, total: null };
  }
  const n1 = Math.min(technical, profile.technicalMax ?? technical);
  return { judgeId, status: 'complete', missing: [], n1, n2: artistic, total: n1 + artistic };
}
