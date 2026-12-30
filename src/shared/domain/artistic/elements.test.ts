import { describe, it, expect } from 'vitest';
import { canDeclareElements, checkElements, FORMAT_GUIDES, scoreElementsJudge } from './elements';
import { rankPerformances } from './ranking';
import { timingRulesOf } from './timing';
import { LASER_ART_PROPOSAL_2026 as profile } from './profiles';
import { scoreElementsPerformance } from './performanceScore';
import { penaltyReasonsOf, thresholdOf } from './incidents';
import type { DeclaredElement } from './artistic.types';

// Exemple de la proposition : bloc cellule 5 (Bon), cellule 4 (Correct), bloc cellule 1 (Excellent)
const elements: DeclaredElement[] = [
  { elementId: 'e1', type: 'partial_block', cells: [5], baseValue: 1.5 },
  { elementId: 'e2', type: 'full_cell', cells: [4], baseValue: 2 },
  { elementId: 'e3', type: 'partial_block', cells: [1], baseValue: 1.5 },
];
const phrases = (marks: (number | null)[]) =>
  marks.map((mark, i) => ({ phraseId: `e${i + 1}`, difficulty: 'simple' as const, mark }));
const criteria = {
  composition: 2.5,
  musicality: 3,
  interpretation: 3,
  flow: 2.5,
  visualSpace: 2.5,
};
const ballot = (marks: (number | null)[] = [90, 70, 100]) => ({
  judgeId: 'J1',
  phrases: phrases(marks),
  criteria,
});
const config = { profileId: profile.id };

describe('sabre laser artistique /20 (ADR-0124)', () => {
  it('exemple chiffré : technique 4,25 + artistique 13,5', () => {
    const s = scoreElementsJudge(profile, ballot(), elements);
    expect(s.n1).toBeCloseTo(4.25);
    expect(s.n2).toBe(13.5);
    expect(s.total).toBeCloseTo(17.75);
  });

  it('technique plafonnée à 5, déclaration au-delà permise', () => {
    const many = [
      ...elements,
      { elementId: 'e4', type: 'full_cell' as const, cells: [2], baseValue: 2 },
    ];
    expect(checkElements(many)).toBeNull();
    expect(scoreElementsJudge(profile, ballot([100, 100, 100, 100]), many).n1).toBe(5);
  });

  it('élément ou critère absent : incomplet, jamais zéro', () => {
    const s = scoreElementsJudge(profile, ballot([90, null, 100]), elements);
    expect(s.status).toBe('incomplete');
    expect(s.missing).toEqual(['phrase:e2']);
    expect(scoreElementsJudge(profile, ballot(), []).missing).toContain('elements');
  });

  it('refuse un niveau hors échelle et un pas de critère hors 0,5', () => {
    expect(scoreElementsJudge(profile, ballot([80, 70, 100]), elements).missing).toEqual([
      'invalid:phrase:e1',
    ]);
    const bad = { ...ballot(), criteria: { ...criteria, flow: 2.25 } };
    expect(scoreElementsJudge(profile, bad, elements).missing).toEqual(['invalid:criterion:flow']);
  });

  it('refuse une valeur de base hors du type', () => {
    expect(checkElements([{ ...elements[1], baseValue: 3 }])).toBe('base_value:e2');
    expect(checkElements([{ ...elements[0], baseValue: 1.2 }])).toBe('base_value:e1');
  });

  it('moyenne du jury − pénalités, jamais sous 0, toujours provisoire', () => {
    const s = scoreElementsPerformance(
      profile,
      config,
      [ballot(), { ...ballot([100, 100, 100]), judgeId: 'J2' }],
      [{ id: 'p', points: 1 }],
      elements
    );
    expect(s.final).toBeCloseTo((17.75 + 18.5) / 2 - 1);
    expect(s.provisional).toBe(true);
    const floor = scoreElementsPerformance(
      profile,
      config,
      [ballot()],
      [{ id: 'p', points: 50 }],
      elements
    );
    expect(floor.final).toBe(0);
  });

  it('valeurs de base : bornes de chaque type', () => {
    const ok = (type: DeclaredElement['type'], baseValue: number) =>
      checkElements([{ elementId: 'e1', type, cells: [], baseValue }]) === null;
    expect([ok('isolated_move', 0.5), ok('isolated_move', 1)]).toEqual([true, false]);
    expect([ok('enriched_cell', 2.5), ok('enriched_cell', 2)]).toEqual([true, false]);
    expect([ok('chained_cells', 2), ok('chained_cells', 3), ok('chained_cells', 3.5)]).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('phrase ou critère omis : incomplet, jamais zéro ; pas de chronométrage', () => {
    const { flow: _flow, ...partial } = criteria;
    const s = scoreElementsJudge(
      profile,
      { judgeId: 'J1', phrases: phrases([90, 70]), criteria: partial },
      elements
    );
    expect(s.status).toBe('incomplete');
    expect(s.missing).toEqual(['phrase:e3', 'criterion:flow']);
    expect(timingRulesOf(profile.id)).toBeNull();
  });

  it('cellules 1 à 6, entières', () => {
    const check = (cells: number[]) => checkElements([{ ...elements[1], cells }]);
    expect([check([1]), check([6])]).toEqual([null, null]);
    expect([check([0]), check([7]), check([1.5])]).toEqual(Array(3).fill('cell:e2'));
  });

  it('couleurs : jaune 0,5, rouge 1 ou 2, noir éliminatoire', () => {
    for (const r of penaltyReasonsOf(profile.scoreFormulaId)) {
      if (r.code === 'other') continue;
      expect(r.color).toBe(r.eliminates ? 'black' : r.points === 0.5 ? 'yellow' : 'red');
    }
  });

  it('bloc partiel 1 à 1,5 ; critère de 0 à 3', () => {
    const block = (baseValue: number) => checkElements([{ ...elements[0], baseValue }]);
    expect([block(1), block(1.5)]).toEqual([null, null]);
    expect([block(0.5), block(2)]).toEqual(['base_value:e1', 'base_value:e1']);
    for (const flow of [3.5, -0.5]) {
      const bad = { ...ballot(), criteria: { ...criteria, flow } };
      expect(scoreElementsJudge(profile, bad, elements).missing).toEqual([
        'invalid:criterion:flow',
      ]);
    }
  });

  it('discipline propre ; déclaration avant la prestation et sans bulletin', () => {
    expect(profile.discipline).toBe('laser_artistic');
    expect(canDeclareElements({ status: 'ready', ballots: [] })).toBe(true);
    expect(canDeclareElements({ status: 'running', ballots: [] })).toBe(false);
    expect(canDeclareElements({ status: 'planned', ballots: [{}] })).toBe(false);
  });

  it('élimination : prestation sans note finale', () => {
    const s = scoreElementsPerformance(
      profile,
      config,
      [ballot()],
      [{ id: 'p', points: 0, eliminated: true }],
      elements
    );
    expect(s.status).toBe('eliminated');
    expect(s.final).toBeNull();
  });

  it('niveaux 0 et 40 ; critère nul incomplet', () => {
    expect(scoreElementsJudge(profile, ballot([0, 40, 100]), elements).n1).toBeCloseTo(2.3);
    const empty = { ...ballot(), criteria: { ...criteria, flow: null } };
    expect(scoreElementsJudge(profile, empty, elements).missing).toEqual(['criterion:flow']);
  });

  it('extrêmes retirés à 5 juges quand l’épreuve le demande', () => {
    const marks = [0, 70, 90, 90, 100];
    const s = scoreElementsPerformance(
      profile,
      { ...config, dropExtremes: true },
      marks.map((m, i) => ({ ...ballot([m, m, m]), judgeId: `J${i + 1}` })),
      [],
      elements
    );
    expect(s.dropped).toEqual(['J1', 'J5']);
  });

  it('départage : sans pénalité, puis artistique, puis technique', () => {
    const item = (id: string, n1: number, n2: number, penalty = 0) => ({
      id,
      final: 17,
      n1,
      n2,
      penalty,
    });
    const order = rankPerformances(profile, [
      item('tech', 5, 12),
      item('penalised', 5, 15, 1),
      item('art', 4, 13),
      item('tech2', 4, 12),
    ]).map(r => r.id);
    expect(order).toEqual(['art', 'tech', 'tech2', 'penalised']);
    expect(FORMAT_GUIDES.solo_long.phrases).toEqual([3, 4]);
  });

  it('pénalités : montants du tableau et élimination', () => {
    const table = Object.fromEntries(
      penaltyReasonsOf(profile.scoreFormulaId).map(r => [r.code, [r.points, r.eliminates]])
    );
    expect(table).toEqual({
      fall_light: [0.5, false],
      fall: [1, false],
      fall_serious: [2, false],
      weapon_control_light: [0.5, false],
      weapon_control: [1, false],
      weapon_control_serious: [2, false],
      involuntary_stage_exit: [0.5, false],
      uncontrolled_stage_exit: [1, false],
      duration_off_light: [0.5, false],
      duration_off: [1, false],
      dangerous_execution: [1, false],
      serious_danger: [2, false],
      safety_disqualification: [null, true],
      other: [null, false],
    });
  });

  it('pénalités : tableau propre et majorité du jury', () => {
    const codes = penaltyReasonsOf(profile.scoreFormulaId).map(r => r.code);
    expect(codes).toContain('fall_serious');
    expect(thresholdOf(profile.scoreFormulaId, 4)).toBe(3);
  });
});
