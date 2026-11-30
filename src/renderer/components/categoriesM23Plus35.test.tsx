// @vitest-environment jsdom
/**
 * Catégories M23 et +35 à l'écran (docs/adr/0050, #2371) : sélecteurs de la création et des
 * propriétés (M23 entre M20 et Senior, +35 avant V1), éditeur de scission sans ces catégories.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('../hooks/useFormulaPreview', () => ({ useFormulaPreview: () => false }));

import NewCompetitionModal from './NewCompetitionModal';
import CompetitionPropertiesModal from './CompetitionPropertiesModal';
import { SplitPhaseEditor } from './formula/SplitPhaseEditor';
import { Category, Gender, Weapon, type Competition } from '../../shared/types';
import type { SplitPhase } from '../../shared/domain/formula/formulaV2';

const ORDER = [
  'U9',
  'U11',
  'U13',
  'U15',
  'U17',
  'U20',
  'U23',
  'SEN',
  'V35',
  'V1',
  'V2',
  'V3',
  'V4',
];
const optionValues = (sel: string) =>
  [...(document.querySelector(sel) as HTMLSelectElement).options].map(o => o.value);

describe('catégories M23 et +35 à l’écran (docs/adr/0050)', () => {
  it('création : M23 et +35 proposés dans l’ordre, M23 choisi puis créé', () => {
    const onCreate = vi.fn();
    const { container } = render(<NewCompetitionModal onCreate={onCreate} onClose={vi.fn()} />);
    expect(optionValues('#new-competition-category')).toEqual(ORDER);
    fireEvent.change(container.querySelector('#new-competition-category')!, {
      target: { value: Category.U23 },
    });
    fireEvent.submit(container.querySelector('form')!);
    expect(onCreate.mock.calls[0][0].category).toBe(Category.U23);
  });

  it('propriétés : M23 et +35 proposés dans le même ordre', () => {
    const competition = {
      id: 'c1',
      title: 'CdF',
      date: new Date('2027-06-20'),
      weapon: Weapon.FOIL,
      gender: Gender.FEMALE,
      category: Category.V35,
      settings: { hasDirectElimination: true },
    } as unknown as Competition;
    render(
      <CompetitionPropertiesModal competition={competition} onSave={vi.fn()} onClose={vi.fn()} />
    );
    expect(optionValues('#category')).toEqual(ORDER);
    expect(document.querySelector('#category')).toHaveValue(Category.V35);
  });

  it('éditeur de scission par catégorie : ni M23 ni +35', () => {
    const split: SplitPhase = {
      kind: 'split',
      id: 's',
      criterion: 'category',
      branches: [
        { label: 'A', phases: [] },
        { label: 'B', phases: [] },
      ],
    };
    render(
      <SplitPhaseEditor
        split={split}
        weapon={Weapon.EPEE}
        category={Category.SENIOR}
        onChange={vi.fn()}
        newId={() => 'x'}
      />
    );
    expect(screen.getByTestId('split-category-0-V1')).toBeInTheDocument();
    expect(screen.queryByTestId('split-category-0-U23')).toBeNull();
    expect(screen.queryByTestId('split-category-0-V35')).toBeNull();
  });
});
