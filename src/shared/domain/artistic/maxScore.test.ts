/**
 * Note maximale d'un règlement (docs/adr/0128 § 11), sur l'échelle de la note finale.
 */
import { describe, expect, it } from 'vitest';
import { maxScoreOf } from './maxScore';
import { listArtisticProfiles } from './profiles';
import {
  scoreClassicalPerformance,
  scoreElementsPerformance,
  scoreLaserPerformance,
} from './performanceScore';
import { OFFICIAL_RULES_PROFILES } from './rules/officialRules';
import { isScorableRules } from './rules/rulesScoring';
import type { ArtisticProfile } from './artistic.types';

/** Bulletin parfait : chaque note au maximum du barème. */
function perfectFinal(p: ArtisticProfile): number | null {
  const ballots = [
    {
      judgeId: 'j1',
      phrases: [{ phraseId: 'e1', difficulty: 'advanced' as const, mark: p.phraseMax }],
      criteria: Object.fromEntries(p.artisticCriteria.map(c => [c, p.artisticCriterionMax])),
    },
  ];
  const config = { profileId: p.id };
  if (p.scoreFormulaId === 'laser_nfj_2n1_n2')
    return scoreLaserPerformance(p, config, ballots, []).final;
  if (p.scoreFormulaId === 'classical_two_programs')
    return scoreClassicalPerformance(p, config, { technique: ballots, free: ballots }, []).final;
  const elements = ['e1', 'e2', 'e3'].map(elementId => ({
    elementId,
    type: 'full_cell' as const,
    baseValue: 2,
    cells: [1],
  }));
  const all = [
    {
      ...ballots[0],
      phrases: elements.map(e => ({ ...ballots[0].phrases[0], phraseId: e.elementId })),
    },
  ];
  return scoreElementsPerformance(p, config, all, [], elements as never).final;
}

describe('maxScoreOf', () => {
  it.each(listArtisticProfiles())('profil publié $id : la note d’un bulletin parfait', p => {
    expect(maxScoreOf({ profileId: p.id })).toBeCloseTo(perfectFinal(p)!, 10);
  });
  it.each([
    ['kata', 20],
    ['choreo', 30],
    ['classical', 10],
  ])('règlement officiel %s : sur %i', (mode, max) => {
    const rules = OFFICIAL_RULES_PROFILES.find(r => r.mode === mode && isScorableRules(r))!;
    expect(maxScoreOf({ profileId: rules.id })).toBe(max);
  });
  it('règlement personnalisé figé : son échelle, diviseur compris', () => {
    const kata = OFFICIAL_RULES_PROFILES.find(r => r.mode === 'kata')!;
    const rules = {
      ...kata,
      id: 'own',
      builtin: false,
      combination: { ...kata.combination, finalDivisor: 10 },
    };
    expect(maxScoreOf({ profileId: 'own', rules })).toBe(10);
  });
  it('sans règlement connu : null', () => {
    expect(maxScoreOf(null)).toBeNull();
    expect(maxScoreOf({ profileId: 'inconnu' })).toBeNull();
  });
});
