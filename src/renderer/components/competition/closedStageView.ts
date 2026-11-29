/**
 * BPM - Escrime - Tableau arrêté clos consulté par l'écran (ADR-0037 amendée le 2026-11-29,
 * ADR-0048) : onglet « Tableau (clos) » seul (phase suivante : poules ou scission) ou à côté du
 * tableau qui le suit, en lecture seule ; tableaux clos repris par les résultats et le livret.
 * Licensed under GPL-3.0
 */
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import {
  closedTableauxBeside,
  resultsTableauMatches,
  type TableauStageRecord,
} from '../../../shared/domain/tableau/tableauStage';
import type { Phase } from '../../hooks/useCompetitionSession';

export interface ClosedStageView {
  /** Étape close sans tableau qui suit : onglet « Tableau » en consultation */
  closedStage?: TableauStageRecord;
  /** Étape affichée par l'onglet courant, en lecture seule ; undefined : tableau en cours */
  shownStage?: TableauStageRecord;
  /** Tableau des résultats et de leurs exports */
  resultsMatches: TableauMatch[];
  /** Tableaux clos montrés à côté du tableau des résultats (livret, PDF des tableaux) */
  resultsClosedTableaux: Array<{ id: string; name: string; matches: TableauMatch[] }>;
}

export function closedStageView(input: {
  currentPhase: Phase;
  hasDirectElimination: boolean;
  stageHistory: TableauStageRecord[];
  tableauMatches: TableauMatch[];
  /** Libellé de l'onglet « Tableau (clos) » */
  label: string;
}): ClosedStageView {
  const { stageHistory, tableauMatches, label } = input;
  const lastStage = stageHistory[stageHistory.length - 1];
  const closedStage = input.hasDirectElimination ? undefined : lastStage;
  const shownStage = input.currentPhase === 'stagetableau' ? lastStage : closedStage;
  const beside = closedTableauxBeside(tableauMatches, stageHistory);
  return {
    closedStage,
    shownStage,
    resultsMatches: resultsTableauMatches(tableauMatches, lastStage),
    resultsClosedTableaux: beside.map((s, i) => ({
      id: `stage-${i + 1}`,
      name: beside.length > 1 ? `${label} ${i + 1}` : label,
      matches: s.matches,
    })),
  };
}
