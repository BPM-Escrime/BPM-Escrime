/**
 * Simulation de formule et consolante (docs/adr/0078) : ses matchs comptent dans le décompte et la
 * durée estimée, d'après ses entrants (éliminés des poules, perdants du premier tour, ou les deux)
 */
import { describe, expect, it } from 'vitest';
import { simulateFormula } from './customRankingCalculator';
import { simulationFormulaOf } from '../domain/formula/formulaV2Operations';
import { plateMatchCount } from '../domain/tableau/tableauMatchCount';
import { formulaV2, poolRound, tableau } from '../domain/formula/presets/presetBuilders';
import type { PlateSettings } from '../domain/tableau/plateSettings';

const withPlate = (plate?: PlateSettings) =>
  formulaV2([
    poolRound({
      sizeMin: 6,
      sizeMax: 6,
      maxScore: 5,
      qualification: { mode: 'fixed_count', count: 24 },
    }),
    { ...tableau({ maxScore: 15 }), ...(plate ? { plate } : {}) },
  ]);
const simulate = (plate?: PlateSettings) =>
  simulateFormula(30, simulationFormulaOf(withPlate(plate)), 'E');

describe('plateMatchCount (docs/adr/0078)', () => {
  it('perdants du premier tour effectif : tireurs − moitié du tableau', () => {
    // 12 tireurs en tableau de 16 : 4 matchs au premier tour, 4 perdants → 3 matchs
    expect(plateMatchCount({ entrants: 'firstRound', thirdPlace: false }, 12, 16, 0)).toBe(3);
    // Petite finale : 4 entrants, deux demi-finales jouées
    expect(plateMatchCount({ entrants: 'firstRound', thirdPlace: true }, 12, 16, 0)).toBe(4);
  });

  it('éliminés des poules, ou les deux ; moins de 2 entrants : aucun match', () => {
    expect(plateMatchCount({ entrants: 'pool', thirdPlace: false }, 24, 32, 6)).toBe(5);
    expect(plateMatchCount({ entrants: 'both', thirdPlace: false }, 24, 32, 6)).toBe(13);
    expect(plateMatchCount({ entrants: 'pool', thirdPlace: true }, 24, 32, 1)).toBe(0);
    expect(plateMatchCount({ entrants: 'firstRound', thirdPlace: false }, 9, 16, 0)).toBe(0);
  });
});

describe('simulation : la consolante compte (docs/adr/0078)', () => {
  it('décompte et durée du tableau augmentés des matchs de la consolante', () => {
    const plain = simulate();
    const pool = simulate({ entrants: 'pool', thirdPlace: false });
    const both = simulate({ entrants: 'both', thirdPlace: true });
    // 30 tireurs, 24 qualifiés : 6 éliminés des poules ; tableau de 32, 8 perdants au premier tour
    expect(pool.phases[1].matchCount).toBe(plain.phases[1].matchCount! + 5);
    expect(both.phases[1].matchCount).toBe(plain.phases[1].matchCount! + 14);
    expect(pool.totalMatches).toBe(plain.totalMatches + 5);
    expect(pool.estimatedDurationMinutes).toBeGreaterThan(plain.estimatedDurationMinutes);
  });
});
