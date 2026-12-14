// @vitest-environment jsdom
/**
 * Aperçu de la simulation (#2677) : numéro du tour de poules (pas l'index de la phase), phase
 * sans tireur affichée comme non jouée (entrées directes, docs/adr/0048)
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p?.n !== undefined ? `${k}(${p.n})` : k),
  }),
}));

import { FormulaSimulationPreview } from './FormulaSimulationPreview';
import type { FormulaSimulation } from '../../../shared/types';

const simulation: FormulaSimulation = {
  phases: [
    {
      phaseIndex: 0,
      type: 'pool_round',
      inputFencers: 32,
      poolCount: 5,
      poolSizes: [7, 7, 6, 6, 6],
      matchCount: 87,
      advancingFencers: 32,
    },
    { phaseIndex: 1, type: 'direct_elimination', inputFencers: 0, matchCount: 0, skipped: true },
    {
      phaseIndex: 2,
      type: 'pool_round',
      inputFencers: 32,
      poolCount: 5,
      poolSizes: [7, 7, 6, 6, 6],
      matchCount: 87,
      advancingFencers: 32,
    },
  ],
  totalMatches: 174,
  estimatedDurationMinutes: 300,
  warnings: [],
};

describe('FormulaSimulationPreview (#2677)', () => {
  it('numéro du tour de poules : « tour 2 » après un tableau, pas « tour 3 »', () => {
    render(<FormulaSimulationPreview simulation={simulation} fencerCount={32} />);
    expect(screen.getByText('formula.pool_round_n(1)')).toBeInTheDocument();
    expect(screen.getByText('formula.pool_round_n(2)')).toBeInTheDocument();
    expect(screen.queryByText('formula.pool_round_n(3)')).toBeNull();
  });

  it('phase sans tireur : « non jouée », ni taille de tableau ni matchs', () => {
    render(<FormulaSimulationPreview simulation={simulation} fencerCount={32} />);
    expect(screen.getByTestId('sim-phase-skipped')).toHaveTextContent('formulaSim.skipped');
    expect(screen.queryByText(/formulaPhase\.bracket_of/)).toBeNull();
    expect(screen.getAllByText('formulaSim.matches(87)')).toHaveLength(2);
    expect(screen.queryByText('formulaSim.matches(0)')).toBeNull();
  });

  it('avertissements de la simulation affichés dans l’aperçu (docs/adr/0041)', () => {
    const warning =
      'Tour 2 : 32 tireurs ne se répartissent pas en poules de 7 à 7 — tour impossible à tirer (poules approchées)';
    render(
      <FormulaSimulationPreview
        simulation={{ ...simulation, warnings: [warning] }}
        fencerCount={32}
      />
    );
    expect(screen.getByText(warning)).toBeInTheDocument();
  });
});
