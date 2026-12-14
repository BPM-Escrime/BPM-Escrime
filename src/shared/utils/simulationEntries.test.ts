/**
 * Simulation de formule (#2677) : entrées directes bornées aux présents (docs/adr/0048), tour de
 * poules après le premier impossible à répartir (docs/adr/0041, amendée le 2026-12-14)
 */
import { describe, expect, it } from 'vitest';
import { simulateFormula } from './customRankingCalculator';
import { simulationFormulaOf } from '../domain/formula/formulaV2Operations';
import { formulaV2, poolRound, tableau } from '../domain/formula/presets/presetBuilders';
import type { DirectEntry, FormulaV2 } from '../domain/formula/formulaV2';

const ALL = { mode: 'all' } as const;
const pools = (
  id: string,
  qualification: Parameters<typeof poolRound>[0]['qualification'],
  entries?: DirectEntry[]
) => ({
  ...poolRound({ sizeMin: 6, sizeMax: 7, maxScore: 5, qualification }),
  id,
  ...(entries ? { entries } : {}),
});
const simulate = (count: number, f: FormulaV2) =>
  simulateFormula(count, simulationFormulaOf(f), 'E');
const impossible = (w: string) => w.includes('tour impossible à tirer');

describe('tour de poules impossible à répartir (docs/adr/0041, amendée le 2026-12-14)', () => {
  const twoRounds = formulaV2([
    pools('t1', { mode: 'fixed_count', count: 5 }),
    pools('t2', ALL),
    tableau({ maxScore: 15 }),
  ]);

  it('tour 2 sous sizeMin : avertissement, poule unique approchée', () => {
    const sim = simulate(20, twoRounds);
    expect(sim.phases[1]).toMatchObject({ inputFencers: 5, poolSizes: [5], matchCount: 10 });
    expect(sim.warnings).toContain(
      'Tour 2 : 5 tireurs ne se répartissent pas en poules de 6 à 7 — tour impossible à tirer (poules approchées)'
    );
  });

  it('matchs et durée plausibles : la durée suit le nombre de matchs approché', () => {
    const sim = simulate(20, twoRounds);
    const one = simulate(20, formulaV2([pools('t1', ALL)]));
    const perMatch = one.estimatedDurationMinutes / one.totalMatches;
    const poolMatches = sim.phases[0].matchCount! + sim.phases[1].matchCount!;
    const tableauMinutes = sim.estimatedDurationMinutes - poolMatches * perMatch;
    expect(sim.estimatedDurationMinutes).toBeGreaterThan(one.estimatedDurationMinutes);
    expect(tableauMinutes).toBeGreaterThan(0);
  });

  it('la formule n’est pas changée', () => {
    const custom = simulationFormulaOf(twoRounds);
    const before = structuredClone(custom);
    simulateFormula(20, custom, 'E');
    expect(custom).toEqual(before);
  });

  it('premier tour sous sizeMin : poule unique, sans avertissement', () => {
    const sim = simulate(4, twoRounds);
    expect(sim.phases[0]).toMatchObject({ inputFencers: 4, poolSizes: [4] });
    expect(sim.warnings.some(w => w.startsWith('Tour 1 ') && impossible(w))).toBe(false);
    // Le tour 2 (4 tireurs) reste signalé
    expect(sim.warnings.some(w => w.startsWith('Tour 2 ') && impossible(w))).toBe(true);
  });

  it('tour 2 sans tireur (tous entrés directement plus loin) : non joué, avertissement', () => {
    // Entrée sans `to` : tout le classement du tour 1
    const f = formulaV2([
      pools('t1', ALL),
      pools('t2', ALL),
      tableau({ maxScore: 15, entries: [{ from: 't1', ranks: { from: 1 } }] }),
    ]);
    const sim = simulate(20, f);
    expect(sim.phases[0]).toMatchObject({ inputFencers: 20, advancingFencers: 20 });
    expect(sim.phases[1]).toMatchObject({ inputFencers: 0, matchCount: 0, skipped: true });
    expect(sim.phases[2]).toMatchObject({ inputFencers: 20, bracketSize: 32 });
    expect(sim.warnings).toContain(
      'Tour 2 : 0 tireurs ne se répartissent pas en poules de 6 à 7 — tour impossible à tirer (poules approchées)'
    );
  });
});

describe('entrées directes bornées aux présents (docs/adr/0048)', () => {
  it('rang d’entrée au-delà de l’effectif : 1 à 16 avec 10 tireurs donnent 10', () => {
    const f = formulaV2([
      pools('t1', ALL),
      tableau({ maxScore: 15, entries: [{ from: 'initial', ranks: { from: 1, to: 16 } }] }),
    ]);
    const sim = simulate(10, f);
    expect(sim.phases[0].inputFencers).toBe(0);
    expect(sim.phases[1]).toMatchObject({ inputFencers: 10, bracketSize: 16 });
  });

  it("entrée `from: 'initial'` sans `to` : jusqu’au dernier inscrit", () => {
    const f = formulaV2([
      pools('t1', ALL),
      tableau({ maxScore: 15, entries: [{ from: 'initial', ranks: { from: 5 } }] }),
    ]);
    // 12 tireurs : rangs 5 à 12 (8) entrent au tableau ; les 4 premiers jouent la poule
    const sim = simulate(12, f);
    expect(sim.phases[0].inputFencers).toBe(4);
    expect(sim.phases[1]).toMatchObject({ inputFencers: 12, bracketSize: 16 });
  });

  it('entrée `from: <phase>` sans `to` : jusqu’au dernier classé de la phase', () => {
    const f = formulaV2([
      pools('t1', { mode: 'percentage', percentage: 50 }),
      tableau({ maxScore: 15, id: 'prelim', stopAt: 8 }),
      tableau({ maxScore: 15, id: 'final', entries: [{ from: 't1', ranks: { from: 5 } }] }),
    ]);
    // 30 tireurs : 15 qualifiés (50 %) ; rangs 5 à 30 rejoignent le tableau final, jamais
    // éliminés ; préliminaire : rangs 1 à 4 ; final : 26 directs + 4 restants
    const sim = simulate(30, f);
    expect(sim.phases[0]).toMatchObject({ inputFencers: 30, advancingFencers: 30 });
    expect(sim.phases[1]).toMatchObject({ inputFencers: 4 });
    expect(sim.phases[2]).toMatchObject({ inputFencers: 30 });
  });
});
