/**
 * BPM - Escrime - Feuille de juge : navigation de la saisie phrase par phrase (docs/adr/0088, #2312).
 * Fonctions pures : seule la somme des critères d'une phrase est faite ici (`phraseTotalOf`) ;
 * N1, N2 et le total viennent du moteur.
 * Une phrase non notée (`mark: null`) n'est jamais un zéro ; « manquante » = zéro décidé et annoté.
 * Licensed under GPL-3.0
 */
import type { Mark, PhraseDifficulty, PhraseMark } from './artistic.types';
import type { DeclaredChoreography } from './choreImport';
import { inPassageOrder, type InProgram, type Passage } from './passages';
import type { ArtisticProgram } from './performanceStatus';

export const phraseIdOf = (index: number): string => `p${index + 1}`;

/** Rang (0, 1…) de la prochaine phrase à noter : la première non notée, sinon une nouvelle. */
export function nextPhraseToMark(phrases: readonly PhraseMark[]): number {
  const i = phrases.findIndex(p => p.mark === null);
  return i === -1 ? phrases.length : i;
}

/**
 * Difficulté déclarée par la chorégraphie pour la phrase `index` d'un programme : affichée au juge,
 * jamais posée à sa place (docs/adr/0089 § 3). Une phrase sans programme vaut pour les deux.
 */
export function declaredDifficultyOf(
  declared: DeclaredChoreography | null | undefined,
  program: string,
  index: number
): PhraseDifficulty | null {
  const list = declared?.phraseList?.filter(
    p => program === 'single' || !p.program || p.program === program
  );
  return list?.[index]?.difficulty ?? null;
}

export interface PhrasePatch {
  readonly difficulty?: PhraseDifficulty;
  readonly mark?: Mark;
  readonly missing?: boolean;
}

/**
 * Pose la note et/ou la difficulté d'une phrase sans toucher aux autres ; `index === length`
 * ajoute la phrase suivante. Un rang plus loin est refusé (pas de trou dans la feuille).
 */
export function patchPhrase(
  phrases: readonly PhraseMark[],
  index: number,
  patch: PhrasePatch,
  defaultDifficulty: PhraseDifficulty = 'simple'
): PhraseMark[] {
  if (!Number.isInteger(index) || index < 0 || index > phrases.length) {
    throw new RangeError(`Phrase hors feuille : ${index}`);
  }
  const base: PhraseMark = phrases[index] ?? {
    phraseId: phraseIdOf(index),
    difficulty: defaultDifficulty,
    mark: null,
  };
  const { missing: wasMissing, marks, ...plain } = base;
  // Une nouvelle note remplace l'annotation « manquante » ; un changement de difficulté la garde.
  const missing = patch.missing ? true : patch.mark !== undefined ? false : !!wasMissing;
  const next: PhraseMark = {
    ...plain,
    ...(patch.difficulty ? { difficulty: patch.difficulty } : {}),
    ...(patch.mark !== undefined ? { mark: patch.mark } : {}),
    // Une note remplacée (manquante, annulée) efface le détail par critère
    ...(marks && patch.mark === undefined ? { marks } : {}),
    ...(missing ? { missing: true } : {}),
  };
  const out = [...phrases];
  out[index] = next;
  return out;
}

/** Phrase manquante : zéro explicite annoté `missing`. */
export const markMissing = (phrases: readonly PhraseMark[], index: number): PhraseMark[] =>
  patchPhrase(phrases, index, { mark: 0, missing: true });

/** Annulation : la phrase redevient « pas encore notée » (ni zéro, ni manquante). */
export const clearPhrase = (phrases: readonly PhraseMark[], index: number): PhraseMark[] =>
  patchPhrase(phrases, index, { mark: null });

/** Somme des critères d'une phrase ; un critère non noté : phrase non notée, jamais zéro. */
export function phraseTotalOf(
  criterionIds: readonly string[],
  marks: Readonly<Record<string, Mark>> | undefined
): Mark {
  let total = 0;
  for (const id of criterionIds) {
    const mark = marks?.[id] ?? null;
    if (mark === null) return null;
    total += mark;
  }
  return total;
}

/** Pose les notes par critère d'une phrase (règlement à grille de phrase, docs/adr/0125). */
export function patchPhraseMarks(
  phrases: readonly PhraseMark[],
  index: number,
  criterionIds: readonly string[],
  marks: Readonly<Record<string, Mark>>,
  difficulty?: PhraseDifficulty
): PhraseMark[] {
  const out = patchPhrase(phrases, index, {
    mark: phraseTotalOf(criterionIds, marks),
    ...(difficulty ? { difficulty } : {}),
  });
  out[index] = { ...out[index], marks: { ...marks } };
  return out;
}

const sameMarks = (
  a: Readonly<Record<string, Mark>> = {},
  b: Readonly<Record<string, Mark>> = {}
): boolean =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every(
    k => (a[k] ?? null) === (b[k] ?? null)
  );

/** Mêmes phrases, mêmes notes : renvoyer la feuille serait un doublon. */
export function sameSheet(
  a: readonly PhraseMark[],
  b: readonly PhraseMark[],
  ca: Readonly<Record<string, Mark>> = {},
  cb: Readonly<Record<string, Mark>> = {}
): boolean {
  if (a.length !== b.length) return false;
  const same = a.every((p, i) => {
    const q = b[i];
    return (
      p.phraseId === q.phraseId &&
      p.difficulty === q.difficulty &&
      p.mark === q.mark &&
      sameMarks(p.marks, q.marks) &&
      !!p.missing === !!q.missing
    );
  });
  return same && sameMarks(ca, cb);
}

/** Étapes où un juge note, de la plus prioritaire à la moins (vue du juge sur tablette, ADR-0097 § 7). */
const NOTABLE_ORDER = [
  'running',
  'interrupted',
  'deliberating',
  'finished',
  'ready',
  'called',
] as const;

/**
 * Prestation à noter par défaut : celle en cours, sinon l'interrompue, sinon celle en délibération
 * (président, ou juge attendu à un vote, `awaitedProgram`), sinon la première terminée, sinon
 * la prochaine prête puis appelée ; à égalité de priorité, le plus petit ordre de passage.
 * Rend `null` quand aucune prestation n'attend de note. À deux programmes, c'est le passage qui est
 * en cours, terminé ou appelé (`program`, docs/adr/0127 § 6) ; un passage terminé reste là jusqu'à la
 * fin de l'autre programme : celui dont ce juge n'a pas clos le bulletin passe devant.
 */
export function performanceToJudge<
  T extends {
    performanceId: string;
    order: number;
    status: string;
    passages?: readonly Passage[];
    awaitedProgram?: ArtisticProgram | 'single' | null;
    ballots?: ReadonlyArray<{ program: string; judgeId: string; closed: boolean }>;
  },
>(performances: readonly T[], judgeId?: string, president = false): InProgram<T> | null {
  const rows = inPassageOrder(performances);
  // Un seul programme : pas de `program`, donc jamais « clos » ici
  const closed = (p: InProgram<T>) =>
    p.ballots?.some(b => b.program === p.program && b.judgeId === judgeId && b.closed);
  for (const status of NOTABLE_ORDER) {
    if (status === 'deliberating') {
      // État de la prestation, pas celui de ses passages
      const p = [...performances]
        .sort((a, b) => a.order - b.order)
        .find(x => x.status === status && (president || x.awaitedProgram));
      if (p)
        return (rows.find(
          r => r.performanceId === p.performanceId && r.program === (p.awaitedProgram ?? r.program)
        ) ?? p) as InProgram<T>;
      continue;
    }
    const found = rows.filter(p => p.status === status);
    if (found.length > 0) return (status === 'finished' && found.find(p => !closed(p))) || found[0];
  }
  return null;
}
