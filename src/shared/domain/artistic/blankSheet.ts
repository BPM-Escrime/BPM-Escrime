/**
 * BPM - Escrime - Feuille papier du juge (docs/adr/0128 § 8) : ce qu'un juge note à chaque programme,
 * avec le maximum de chaque note, tiré du règlement de l'épreuve. Fonction pure, sans import du
 * moteur de notation : l'écran s'en sert. Aucune note n'entre ni ne sort d'ici.
 * Licensed under GPL-3.0
 */
import type { ArtisticProgram } from './performanceStatus';

/** Note à donner : identifiant du règlement et maximum */
export interface BlankMark {
  readonly id: string;
  readonly max: number;
}

export interface BlankProgram {
  readonly program: ArtisticProgram;
  /** Phrases, sans nombre fixé par le règlement ; `criteria` vide : une seule note, sur `max` */
  readonly phrases?: {
    readonly kind: 'phrase' | 'element';
    readonly criteria: readonly BlankMark[];
    readonly max: number;
  };
  /** Critères de la prestation entière */
  readonly criteria: readonly BlankMark[];
  /** Kata, passage 1 : chaque passe de chaque cellule, fautes du règlement */
  readonly passes?: {
    readonly cells: readonly (BlankMark & { readonly passCount: number })[];
    readonly faults: readonly { readonly id: string; readonly points: number }[];
  };
  /** Kata, passage 2 : critères de chaque cellule ; connexion absente si le règlement n'en note pas */
  readonly cells?: {
    readonly ids: readonly string[];
    readonly criteria: readonly BlankMark[];
    readonly connectionMax: number | null;
  };
}

/** Barème rendu par le contrat (`listArtisticProfiles`, règlement de l'épreuve) */
interface Scale {
  readonly scoreFormulaId: string;
  readonly programs: readonly ArtisticProgram[];
  readonly artisticCriteria: readonly string[];
  readonly phraseMax: number;
  readonly artisticCriterionMax: number;
  readonly phraseMarks?: Readonly<Record<'technique' | 'free', { readonly max: number }>>;
  readonly phraseCriteria?: readonly BlankMark[];
  readonly criteria?: readonly BlankMark[];
  readonly kata?: {
    readonly cells: readonly {
      readonly id: string;
      readonly passCount: number;
      readonly points: number;
    }[];
    readonly deductions: readonly { readonly id: string; readonly points: number }[];
    readonly criteria: readonly BlankMark[];
    readonly connection: { readonly choices: readonly { readonly points: number }[] } | null;
  };
}

const markOf = ({ id, max }: BlankMark): BlankMark => ({ id, max });

/** Un bloc par programme du règlement, dans son ordre. */
export function blankProgramsOf(scale: Scale): BlankProgram[] {
  const { kata } = scale;
  return scale.programs.map((program): BlankProgram => {
    if (kata && program === 'run1')
      return {
        program,
        criteria: [],
        passes: {
          cells: kata.cells.map(c => ({ id: c.id, max: c.points, passCount: c.passCount })),
          faults: kata.deductions.map(({ id, points }) => ({ id, points })),
        },
      };
    if (kata && program === 'run2')
      return {
        program,
        criteria: [],
        cells: {
          ids: kata.cells.map(c => c.id),
          criteria: kata.criteria.map(markOf),
          connectionMax: kata.connection && Math.max(...kata.connection.choices.map(c => c.points)),
        },
      };
    const own =
      program === 'technique' || program === 'free' ? scale.phraseMarks?.[program] : undefined;
    return {
      program,
      phrases: {
        kind: scale.scoreFormulaId === 'laser_elements_art20' ? 'element' : 'phrase',
        criteria: (scale.phraseCriteria ?? []).map(markOf),
        max: own?.max ?? scale.phraseMax,
      },
      // Programme technique : phrases seules, aucun critère artistique
      criteria:
        program === 'technique'
          ? []
          : (scale.criteria?.map(markOf) ??
            scale.artisticCriteria.map(id => ({ id, max: scale.artisticCriterionMax }))),
    };
  });
}
