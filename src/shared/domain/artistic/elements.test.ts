import { describe, it, expect } from 'vitest';
import { checkElements, scoreElementsJudge } from './elements';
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

  it('pénalités : tableau propre et majorité du jury', () => {
    const codes = penaltyReasonsOf(profile.scoreFormulaId).map(r => r.code);
    expect(codes).toContain('fall_serious');
    expect(thresholdOf(profile.scoreFormulaId, 4)).toBe(3);
  });
});
