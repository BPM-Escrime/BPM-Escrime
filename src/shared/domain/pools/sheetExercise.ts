/**
 * BPM - Escrime - Exercice de feuille de poule de l'arbitre en formation (#2500, docs/adr/0115)
 * Correction pure des réponses à partir des matchs officiels : ne rend que les cases fausses,
 * jamais la réponse.
 * Licensed under GPL-3.0
 */
import { type Fencer, type Match, MatchStatus, type Pool, type Score } from '../../types';
import { computePoolRankingFor } from './poolOrchestration';
import { isForfeitStatus } from './poolForfeit';

export const EXERCISE_STATS = ['v', 'td', 'tr', 'ind', 'rank'] as const;
export type ExerciseStat = (typeof EXERCISE_STATS)[number];

export interface SheetAnswers {
  /** Clé `ligne:colonne` (identifiants des tireurs) */
  cells?: Record<string, string>;
  /** Par tireur */
  stats?: Record<string, Partial<Record<ExerciseStat, string>>>;
}

const played = (s?: Score | null): s is Score =>
  !!s && !s.isAbstention && !s.isExclusion && !s.isForfait && s.value !== null;

const clean = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/\s+/g, '').replace('−', '-').toUpperCase() : '';

/** Victoire au score maximal « V » (ou « V5 »), sous le maximum « W3 », défaite : le score seul */
function cellMatches(answer: string, score: Score, maxScore: number): boolean {
  const n = score.value!;
  if (!score.isVictory) return answer === String(n);
  if (n >= maxScore) return answer === 'V' || answer === `V${n}`;
  return answer === `W${n}`;
}

const numberMatches = (answer: string, expected: number): boolean =>
  /^[+-]?\d+$/.test(answer) && Number(answer) === expected;

/** Cases fausses ou vides : `c:ligne:colonne` (confrontation), `s:tireur:champ` (bilan) */
export function checkSheetExercise(
  fencers: Fencer[],
  matches: Match[],
  isLaserSabre: boolean,
  answers: SheetAnswers
): string[] {
  const wrong: string[] = [];
  const retired = new Set(fencers.filter(f => isForfeitStatus(f.status)).map(f => f.id));
  for (const m of matches) {
    const { fencerA: a, fencerB: b, scoreA, scoreB } = m;
    if (!a || !b || m.status !== MatchStatus.FINISHED || !played(scoreA) || !played(scoreB))
      continue;
    for (const [row, col, score] of [
      [a.id, b.id, scoreA],
      [b.id, a.id, scoreB],
    ] as const) {
      if (retired.has(row)) continue;
      if (!cellMatches(clean(answers.cells?.[`${row}:${col}`]), score, m.maxScore))
        wrong.push(`c:${row}:${col}`);
    }
  }
  const ranking = computePoolRankingFor({ fencers, matches } as Pool, isLaserSabre);
  for (const r of ranking) {
    const id = r.fencer.id;
    if (retired.has(id)) continue;
    const expected: Record<ExerciseStat, number> = {
      v: r.victories,
      td: r.touchesScored,
      tr: r.touchesReceived,
      ind: r.index,
      rank: r.rank,
    };
    for (const field of EXERCISE_STATS)
      if (!numberMatches(clean(answers.stats?.[id]?.[field]), expected[field]))
        wrong.push(`s:${id}:${field}`);
  }
  return wrong;
}
