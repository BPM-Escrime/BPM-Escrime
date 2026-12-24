/**
 * BPM - Escrime - Contrôles réglementaires d'une chorégraphie (docs/adr/0027 § 7), datés :
 * `RULES_SEASON`. Ils rendent des avertissements et n'empêchent jamais d'enregistrer.
 * Licensed under GPL-3.0
 */
import { timingRulesOf } from '../../artistic/timing';
import { parseChoreDuration, choreCategoryOf } from '../choreFile';
import type { Choreography, ChoreographySequence, TechniqueLevel } from '../choreography.types';

/** Saison des règlements contrôlés ; rendue avec chaque avertissement */
export const RULES_SEASON = '2026-2027';
/** Partition technique sabre laser : salut, 6 cellules, salut */
export const TECHNICAL_CELLS = 6;
/** Nombre d'actions d'un niveau à partir duquel la phrase prend ce niveau */
export const DIFFICULTY_ACTIONS = 3;

type Finding =
  | { code: 'duration_short' | 'duration_long'; limitSeconds: number }
  | { code: 'opposition_low'; percent: number }
  | { code: 'cells_count'; count: number; expected: number }
  | { code: 'salute_start' | 'salute_end' };

export type ChoreographyWarning = Finding & { season: string };

/**
 * Difficulté d'une phrase d'après les niveaux saisis sur ses actions (règlement FFE M17 cité par
 * #2164 : « ≥ 3 actions composées / avancées »). Information, pas un avertissement.
 */
export function phraseDifficulty(sequence: ChoreographySequence): TechniqueLevel {
  const count = (level: TechniqueLevel) =>
    sequence.actions.filter(a => a.moves.some(m => m.level === level)).length;
  if (count('advanced') >= DIFFICULTY_ACTIONS) return 'advanced';
  if (count('compound') >= DIFFICULTY_ACTIONS) return 'compound';
  return 'simple';
}

/** Durées déclarées du combat chorégraphié (mêmes bornes que le chronométrage, ADR-0087) */
function checkTiming(doc: Choreography): Finding[] {
  const category = choreCategoryOf(doc.fighters.length, doc.ensemble);
  if (category !== 'duel' && category !== 'battle' && category !== 'ensemble') return [];
  const rules = timingRulesOf('laser-asl-ffe-2026-2027')?.categories[category];
  const duration = parseChoreDuration(doc.duration);
  if (!rules || duration === null) return [];
  const out: Finding[] = [];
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

function checkTechnical(doc: Choreography): Finding[] {
  if (doc.sequences.length === 0) return [];
  const out: Finding[] = [];
  const count = doc.sequences.filter(s => s.type === 'cell').length;
  if (count !== TECHNICAL_CELLS) {
    out.push({ code: 'cells_count', count, expected: TECHNICAL_CELLS });
  }
  if (doc.sequences[0].type !== 'salute') out.push({ code: 'salute_start' });
  if (doc.sequences[doc.sequences.length - 1].type !== 'salute') out.push({ code: 'salute_end' });
  return out;
}

const findings = (doc: Choreography): Finding[] => {
  if (doc.discipline === 'laserChoreography') return checkTiming(doc);
  if (doc.discipline === 'laserTechnical') return checkTechnical(doc);
  // Escrime artistique classique : aucun contrôle pour l'instant
  return [];
};

export const checkChoreography = (doc: Choreography): ChoreographyWarning[] =>
  findings(doc).map(f => ({ ...f, season: RULES_SEASON }));
