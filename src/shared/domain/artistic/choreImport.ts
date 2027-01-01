/**
 * BPM - Escrime - Plan d'import d'un .chore dans une prestation artistique (docs/adr/0089) :
 * pur, projet lu → champs de la prestation. Aucun nom de personne ne sort d'ici : les
 * combattants ne servent qu'à retrouver les tireurs de l'épreuve par licence.
 * Licensed under GPL-3.0
 */
import type { Choreography, ChoreProject, KataForm, SequenceProgram } from '../choreography';
import { kataOrderOf } from './kataSheet';
import type { ArtisticDiscipline, PerformanceCategory, PhraseDifficulty } from './artistic.types';

export type ChoreImportWarning =
  | 'title_missing'
  | 'category_unknown'
  | 'kata_not_scored'
  | 'forms_unusable'
  | 'duration_missing'
  | 'fighters_unmatched'
  | 'fighters_truncated';

/** Phrase d'armes déclarée ; null : non déclarée, jamais déduite à l'import */
export interface DeclaredPhrase {
  readonly difficulty: PhraseDifficulty | null;
  readonly program: SequenceProgram | null;
}

/** Cellule de Kata déclarée ; `connected` : connexion déclarée avant la cellule suivante */
export interface DeclaredCell {
  readonly form: KataForm | null;
  readonly connected: boolean;
}

/** Valeurs déclarées par la chorégraphie, comparées aux relevés des chronométreurs */
export interface DeclaredChoreography {
  readonly durationMs: number | null;
  readonly oppositionMs: number | null;
  readonly phrases: number;
  readonly fighters: number;
  /** Phrases dans l'ordre ; absent : ni difficulté ni programme dans le fichier */
  readonly phraseList?: DeclaredPhrase[];
  /** Cellules dans l'ordre des formes ; absent : aucune cellule dans le fichier */
  readonly cells?: DeclaredCell[];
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
/** Phrases et cellules gardées au journal (borne du document, ChoreographySchema) */
export const MAX_DECLARED_SEQUENCES = 200;

const DIFFICULTY_OF = { simple: 'simple', compound: 'complex', advanced: 'advanced' } as const;

function declaredSequences(
  sequences: Choreography['sequences']
): Pick<DeclaredChoreography, 'phraseList' | 'cells'> {
  const phraseList = sequences
    .filter(s => s.type === 'phrase')
    .slice(0, MAX_DECLARED_SEQUENCES)
    .map(s => ({
      difficulty: s.difficulty ? DIFFICULTY_OF[s.difficulty] : null,
      program: s.program ?? null,
    }));
  const cells: DeclaredCell[] = [];
  let connection = false;
  for (const s of sequences) {
    if (s.type === 'connection') connection = true;
    if (s.type !== 'cell') continue;
    if (cells.length === MAX_DECLARED_SEQUENCES) break;
    // Une connexion ne compte qu'entre deux cellules
    const last = cells.pop();
    if (last) cells.push({ ...last, connected: connection });
    cells.push({ form: s.form ?? null, connected: false });
    connection = false;
  }
  return {
    ...(phraseList.some(p => p.difficulty || p.program) ? { phraseList } : {}),
    ...(cells.length > 0 ? { cells } : {}),
  };
}

/** Licence comparable : sans espaces, majuscules */
export const normalizeLicense = (raw: string | undefined): string =>
  (raw ?? '').replace(/\s+/g, '').toUpperCase();

export function planChoreImport(
  project: ChoreProject,
  fencers: ReadonlyArray<{ id: string; license?: string }>,
  titleOverride?: string,
  /** Document du même fichier et discipline de l'épreuve */
  context: {
    readonly document?: Pick<Choreography, 'discipline' | 'sequences'>;
    readonly discipline?: ArtisticDiscipline;
    /** Cellules du règlement d'un Kata */
    readonly cellIds?: readonly string[];
    /** Catégories du règlement de l'épreuve ; absent : toutes */
    readonly categories?: readonly PerformanceCategory[];
    /** Prestation déjà inscrite : garde son titre et sa catégorie (docs/adr/0127 § 4) */
    readonly target?: { readonly title: string; readonly category: PerformanceCategory | null };
  } = {}
): ChoreImportPlan {
  const warnings: ChoreImportWarning[] = [];
  const title = (titleOverride ?? '').trim() || project.title.trim();
  if (!title) warnings.push('title_missing');

  // Un seul combattant : solo admis en classique et en sabre laser artistique, sinon un Kata
  const scored = context.discipline === 'laser_kata';
  const kata =
    scored ||
    context.document?.discipline === 'laserTechnical' ||
    (project.category === 'kata' &&
      (context.discipline ?? 'laser_choreography') === 'laser_choreography');
  let category: PerformanceCategory | null = null;
  const sequences = declaredSequences(context.document?.sequences ?? []);
  if (scored) {
    if (!kataOrderOf(context.cellIds ?? [], sequences.cells).declared)
      warnings.push('forms_unusable');
  } else if (kata) warnings.push('kata_not_scored');
  else if (
    project.category === 'duel' ||
    project.category === 'battle' ||
    project.category === 'ensemble'
  ) {
    if (context.categories?.includes(project.category) === false) warnings.push('category_unknown');
    else category = project.category;
  } else if (project.category === 'none') warnings.push('category_unknown');

  if (project.declaredDurationMs == null) {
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

  const { target } = context;
  return {
    title: target?.title ?? (title || UNTITLED_PERFORMANCE),
    category: target ? target.category : category,
    declared: {
      durationMs: project.declaredDurationMs,
      oppositionMs: project.declaredOppositionMs,
      phrases: project.phrases.length,
      fighters: project.fighters.length,
      ...sequences,
    },
    fencerIds: ids,
    unmatched,
    warnings: target
      ? warnings.filter(w => w !== 'title_missing' && w !== 'category_unknown')
      : warnings,
  };
}
