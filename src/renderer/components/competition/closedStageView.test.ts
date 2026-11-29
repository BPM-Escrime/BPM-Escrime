/**
 * Tableau préliminaire clos suivi d'un tableau (ADR-0037 amendée le 2026-11-29, ADR-0048) :
 * onglet « Tableau (clos) » en lecture seule à côté du tableau en cours, matchs du préliminaire
 * repris par les résultats et le livret.
 */
import { describe, expect, it } from 'vitest';
import type { Fencer } from '../../../shared/types';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import type { TableauStageRecord } from '../../../shared/domain/tableau/tableauStage';
import { closedStageView } from './closedStageView';

const f = (id: string) => ({ id }) as Fencer;
const m = (id: string, round: number): TableauMatch => ({
  id,
  round,
  position: 1,
  fencerA: f(`${id}a`),
  fencerB: f(`${id}b`),
  scoreA: null,
  scoreB: null,
  winner: null,
  isBye: false,
});
const prelim: TableauStageRecord = {
  kind: 'tableau',
  stopAt: 32,
  matches: [m('p1', 64), m('p2', 64)],
  eliminated: [],
};
const main = [m('t1', 64), m('t2', 64)];
const view = (currentPhase: 'tableau' | 'stagetableau', tableauMatches = main) =>
  closedStageView({
    currentPhase,
    hasDirectElimination: true,
    stageHistory: [prelim],
    tableauMatches,
    label: 'phases.tableau_closed',
  });

describe('tableau préliminaire clos suivi d’un tableau (ADR-0037 amendée)', () => {
  it('onglet « Tableau (clos) » : le préliminaire, en lecture seule', () => {
    expect(view('stagetableau').shownStage).toBe(prelim);
    // Onglet « Tableau » : le tableau en cours, pas le préliminaire
    expect(view('tableau').shownStage).toBeUndefined();
    expect(view('tableau').closedStage).toBeUndefined();
  });

  it('résultats et livret : tableau en cours et matchs du préliminaire', () => {
    const v = view('tableau');
    expect(v.resultsMatches).toBe(main);
    expect(v.resultsClosedTableaux).toEqual([
      { id: 'stage-1', name: 'phases.tableau_closed', matches: prelim.matches },
    ]);
  });

  it('second tableau pas encore tiré : le préliminaire tient lieu de tableau des résultats', () => {
    const v = view('tableau', []);
    expect(v.resultsMatches).toBe(prelim.matches);
    expect(v.resultsClosedTableaux).toEqual([]);
  });

  it('tableau arrêté suivi de poules : onglet « Tableau » en consultation, comme avant', () => {
    const v = closedStageView({
      currentPhase: 'tableau',
      hasDirectElimination: false,
      stageHistory: [prelim],
      tableauMatches: [],
      label: 'x',
    });
    expect(v.closedStage).toBe(prelim);
    expect(v.shownStage).toBe(prelim);
    expect(v.resultsMatches).toBe(prelim.matches);
  });
});
