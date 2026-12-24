/**
 * BPM - Escrime - Contrôles réglementaires d'une chorégraphie (docs/adr/0027 § 7), saison
 * 2026-2027. Ils rendent des avertissements et n'empêchent jamais d'enregistrer.
 * Licensed under GPL-3.0
 */
import { timingRulesOf } from '../../artistic/timing';
import { parseChoreDuration, choreCategoryOf } from '../choreFile';
import type { Choreography, ChoreographySequence, TechniqueLevel } from '../choreography.types';

/** Partition technique sabre laser : salut, 6 cellules, salut */
export const TECHNICAL_CELLS = 6;
/** Nombre d'actions d'un niveau à partir duquel la phrase prend ce niveau */
export const DIFFICULTY_ACTIONS = 3;

export type ChoreographyWarning =
  | { code: 'duration_short' | 'duration_long'; limitSeconds: number }
  | { code: 'opposition_low'; percent: number }
  | { code: 'cells_count'; count: number; expected: number }
  | { code: 'salute_start' | 'salute_end' };

/** Difficulté d'une phrase d'après les niveaux saisis sur ses actions */
export function phraseDifficulty(sequence: ChoreographySequence): TechniqueLevel {
  const count = (level: TechniqueLevel) =>
    sequence.actions.filter(a => a.moves.some(m => m.level === level)).length;
  if (count('advanced') >= DIFFICULTY_ACTIONS) return 'advanced';
  if (count('compound') >= DIFFICULTY_ACTIONS) return 'compound';
  return 'simple';
}

/** Durées déclarées du combat chorégraphié (mêmes bornes que le chronométrage, ADR-0087) */
function checkTiming(doc: Choreography): ChoreographyWarning[] {
  const category = choreCategoryOf(doc.fighters.length, doc.ensemble);
  if (category !== 'duel' && category !== 'battle' && category !== 'ensemble') return [];
  const rules = timingRulesOf('laser-asl-ffe-2026-2027')?.categories[category];
  const duration = parseChoreDuration(doc.duration);
  if (!rules || duration === null) return [];
  const out: ChoreographyWarning[] = [];
  if (duration < rules.minMs)
    out.push({ code: 'duration_short', limitSeconds: rules.minMs / 1000 });
  if (duration > rules.maxMs) out.push({ code: 'duration_long', limitSeconds: rules.maxMs / 1000 });
  const opposition = parseChoreDuration(doc.opposition);
  const ratio = rules.oppositionRatio;
  if (ratio !== null && opposition !== null && opposition < ratio * duration) {
    out.push({ code: 'opposition_low', percent: Math.round(ratio * 100) });
  }
  return out;
}

function checkTechnical(doc: Choreography): ChoreographyWarning[] {
  if (doc.sequences.length === 0) return [];
  const out: ChoreographyWarning[] = [];
  const count = doc.sequences.filter(s => s.type === 'cell').length;
  if (count !== TECHNICAL_CELLS) {
    out.push({ code: 'cells_count', count, expected: TECHNICAL_CELLS });
  }
  if (doc.sequences[0].type !== 'salute') out.push({ code: 'salute_start' });
  if (doc.sequences[doc.sequences.length - 1].type !== 'salute') out.push({ code: 'salute_end' });
  return out;
}

export function checkChoreography(doc: Choreography): ChoreographyWarning[] {
  if (doc.discipline === 'laserChoreography') return checkTiming(doc);
  if (doc.discipline === 'laserTechnical') return checkTechnical(doc);
  return [];
}
