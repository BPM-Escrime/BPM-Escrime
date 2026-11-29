// @vitest-environment jsdom
/**
 * Éditeur de formule : entrées directes et effectif cible sur la carte de la phase (mode expert),
 * flèches des entrées dans la frise, tableau qui suit un tableau arrêté (docs/adr/0048).
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React, { useState } from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
  }),
}));
vi.mock('../../hooks/useFormulaPreview', () => ({ useFormulaPreview: () => true }));
vi.mock('../../hooks/useFormulaExpert', () => ({
  useFormulaExpert: () => ({ expert: true, setExpert: vi.fn() }),
}));

import { FormulaEditor } from './FormulaEditor';
import { Category, Weapon } from '../../../shared/types';
import type { FormulaV2, TableauPhase } from '../../../shared/domain/formula/formulaV2';

const fie = (): FormulaV2 => ({
  version: 2,
  general: {},
  phases: [
    {
      kind: 'pool',
      id: 'poules',
      sizeMin: 6,
      sizeMax: 7,
      maxScore: 5,
      timerSeconds: 180,
      qualification: { mode: 'percentage', percentage: 70 },
      seeding: 'previous_round',
      boutOrder: 'fie',
    },
    {
      kind: 'tableau',
      id: 'prelim',
      maxScore: 15,
      timerSeconds: 540,
      thirdPlace: false,
      allPlaces: false,
      stopAt: 32,
    },
    {
      kind: 'tableau',
      id: 'main',
      maxScore: 15,
      timerSeconds: 540,
      thirdPlace: false,
      allPlaces: false,
    },
  ],
});

let last: FormulaV2 | null = null;
const Harness: React.FC<{ initial: FormulaV2; team?: boolean }> = ({ initial, team }) => {
  const [formula, setFormula] = useState(initial);
  last = formula;
  return (
    <FormulaEditor
      weapon={Weapon.FOIL}
      category={Category.SENIOR}
      formula={formula}
      onChange={setFormula}
      {...(team ? { isTeamEvent: true, teamFormat: 'fie-relay' as const } : {})}
    />
  );
};
const main = () => last!.phases[2] as TableauPhase;

describe('éditeur : entrées directes et effectif cible (ADR-0048)', () => {
  it('tableau qui suit un tableau arrêté : sa carte, ses réglages', () => {
    render(<Harness initial={fie()} />);
    expect(screen.getByTestId('formula-step-tableau-1')).toHaveTextContent(
      'formulaEditor.tableau_next'
    );
    fireEvent.click(screen.getByTestId('formula-step-tableau-1'));
    fireEvent.change(screen.getByLabelText('properties.table_max_score'), {
      target: { value: '10' },
    });
    expect(main().maxScore).toBe(10);
    expect((last!.phases[1] as TableauPhase).maxScore).toBe(15);
  });

  it('entrée directe ajoutée, source et plage réglées, puis flèche dans la frise', () => {
    render(<Harness initial={fie()} />);
    fireEvent.click(screen.getByTestId('formula-step-tableau-1'));
    fireEvent.click(screen.getByTestId('tableau-1-entries-add'));
    expect(main().entries).toEqual([{ from: 'initial', ranks: { from: 1, to: 16 } }]);
    fireEvent.click(screen.getByTestId('tableau-1-entries-add'));
    const second = screen.getByTestId('tableau-1-entry-1');
    fireEvent.change(within(second).getByLabelText('formulaEditor.entries_source'), {
      target: { value: 'poules' },
    });
    fireEvent.change(within(second).getByLabelText('formulaEditor.entries_to'), {
      target: { value: '' },
    });
    expect(main().entries?.[1]).toEqual({ from: 'poules', ranks: { from: 1 } });
    // Sources proposées : rang d'entrée et phases antérieures seulement
    const options = within(second)
      .getAllByRole('option')
      .map(o => (o as HTMLOptionElement).value);
    expect(options).toEqual(['initial', 'poules', 'prelim']);
    // Deux flèches vers le tableau principal
    const arrows = screen.getByTestId('formula-entries-tableau-1');
    expect(arrows.querySelectorAll('svg')).toHaveLength(2);
    expect(arrows).toHaveAttribute('title', expect.stringContaining('formulaEditor.entries_arrow'));
    // Retrait
    fireEvent.click(within(second).getByLabelText('formulaEditor.entries_remove'));
    expect(main().entries).toHaveLength(1);
  });

  it('effectif cible saisi puis vidé', () => {
    render(<Harness initial={fie()} />);
    fireEvent.click(screen.getByTestId('formula-step-tableau-1'));
    fireEvent.change(screen.getByLabelText('formulaEditor.target'), { target: { value: '64' } });
    expect(main().target).toBe(64);
    fireEvent.change(screen.getByLabelText('formulaEditor.target'), { target: { value: '' } });
    expect(main().target).toBeUndefined();
  });

  it('première phase et épreuve par équipes : pas d’entrées directes', () => {
    const { unmount } = render(<Harness initial={fie()} />);
    expect(screen.queryByTestId('pool-0-entries')).toBeNull();
    unmount();
    const team: FormulaV2 = { ...fie(), phases: [fie().phases[0], fie().phases[2]] };
    render(<Harness initial={team} team />);
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    expect(screen.queryByTestId('tableau-entries')).toBeNull();
  });
});
