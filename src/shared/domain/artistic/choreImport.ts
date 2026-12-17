/**
 * BPM - Escrime - Plan d'import d'un .chore dans une prestation artistique (docs/adr/0089) :
 * pur, projet lu → champs de la prestation. Aucun nom de personne ne sort d'ici : les
 * combattants ne servent qu'à retrouver les tireurs de l'épreuve par licence.
 * Licensed under GPL-3.0
 */
import type { ChoreProject } from '../choreography';
import type { PerformanceCategory } from './artistic.types';

export type ChoreImportWarning =
  | 'title_missing'
  | 'category_unknown'
  | 'kata_unsupported'
  | 'duration_missing'
  | 'fighters_unmatched'
  | 'fighters_truncated';

/** Valeurs déclarées par la chorégraphie, comparées aux relevés des chronométreurs */
export interface DeclaredChoreography {
  readonly durationMs: number | null;
  readonly oppositionMs: number | null;
  readonly phrases: number;
  readonly fighters: number;
}

export interface ChoreImportPlan {
  readonly title: string;
  readonly category: PerformanceCategory | null;
  readonly declared: DeclaredChoreography;
  readonly fencerIds: readonly string[];
  readonly unmatched: number;
  readonly warnings: readonly ChoreImportWarning[];
}

export const MAX_PERFORMANCE_FENCERS = 50;
export const UNTITLED_PERFORMANCE = 'Sans titre';

/** Licence comparable : sans espaces, majuscules */
export const normalizeLicense = (raw: string | undefined): string =>
  (raw ?? '').replace(/\s+/g, '').toUpperCase();

export function planChoreImport(
  project: ChoreProject,
  fencers: ReadonlyArray<{ id: string; license?: string }>,
  titleOverride?: string
): ChoreImportPlan {
  const warnings: ChoreImportWarning[] = [];
  const title = (titleOverride ?? '').trim() || project.title.trim();
  if (!title) warnings.push('title_missing');

  let category: PerformanceCategory | null = null;
  if (
    project.category === 'duel' ||
    project.category === 'battle' ||
    project.category === 'ensemble'
  ) {
    category = project.category;
  } else if (project.category === 'kata') warnings.push('kata_unsupported');
  else warnings.push('category_unknown');

  if (project.declaredDurationMs == null && project.declaredOppositionMs == null) {
    warnings.push('duration_missing');
  }

  const byLicense = new Map<string, string>();
  for (const f of fencers) {
    const key = normalizeLicense(f.license);
    if (key && !byLicense.has(key)) byLicense.set(key, f.id);
  }
  const ids: string[] = [];
  let unmatched = 0;
  for (const c of project.fighters) {
    const id = byLicense.get(normalizeLicense(c.license));
    if (id === undefined) unmatched++;
    else if (!ids.includes(id)) ids.push(id);
  }
  if (unmatched > 0) warnings.push('fighters_unmatched');
  if (ids.length > MAX_PERFORMANCE_FENCERS) {
    ids.length = MAX_PERFORMANCE_FENCERS;
    warnings.push('fighters_truncated');
  }

  return {
    title: title || UNTITLED_PERFORMANCE,
    category,
    declared: {
      durationMs: project.declaredDurationMs,
      oppositionMs: project.declaredOppositionMs,
      phrases: project.phrases.length,
      fighters: project.fighters.length,
    },
    fencerIds: ids,
    unmatched,
    warnings,
  };
}
