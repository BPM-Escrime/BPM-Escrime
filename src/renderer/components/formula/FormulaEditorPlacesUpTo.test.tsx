// @vitest-environment jsdom
/**
 * Éditeur de formule : liste « Places tirées jusqu'à » sous « toutes les places » (docs/adr/0046),
 * « toutes » par défaut, en individuel et en équipes ; verrou S6 de la borne d'un tableau tiré à
 * l'écran (ADR-0041 amendée le 2026-11-28). Aperçu de simulation : matchs de la petite finale
 * et des tableaux de classement comptés.
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React, { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('../../hooks/useFormulaPreview', () => ({ useFormulaPreview: () => true }));
// Préférence du poste : lue et écrite par le contrat (réglages du poste), jamais window.electronAPI
const station = vi.hoisted(() => ({ expert: false, saved: [] as boolean[] }));
vi.mock('../../hooks/useFormulaExpert', async () => {
  const { useState } = await import('react');
  return {
    useFormulaExpert: () => {
      const [expert, setLocal] = useState(station.expert);
      return {
        expert,
        setExpert: (v: boolean) => {
          station.saved.push(v);
          setLocal(v);
        },
      };
    },
  };
});

vi.mock('../../hooks/useFormulaTemplates', () => ({
  useFormulaTemplates: () => ({
    templates: [],
    all: [],
    available: false,
    save: vi.fn(),
    reload: vi.fn(),
  }),
}));
vi.mock('../../api/BpmClientContext', () => ({
  useBpmClient: () => ({ call: vi.fn(), query: vi.fn() }),
}));
vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

import { FormulaEditor } from './FormulaEditor';
import { CompetitionFormulaModal } from './CompetitionFormulaModal';
import { Category, Competition, CompetitionSettings, Gender, Weapon } from '../../../shared/types';
import {
  formulaOf,
  type FormulaV2,
  type TableauPhase,
} from '../../../shared/domain/formula/formulaV2';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { startedProgress } from '../../../shared/domain/formula/formulaRemarks';

const settings = (weapon: Weapon) =>
  buildDefaultCompetitionSettings({ weapon, category: Category.SENIOR }) as CompetitionSettings;
const base = (weapon = Weapon.EPEE): FormulaV2 =>
  formulaOf({ weapon, category: Category.SENIOR, settings: settings(weapon) });

let last: FormulaV2 | null = null;
const Harness: React.FC<{
  initial: FormulaV2;
  weapon?: Weapon;
  progress?: ('pool' | 'quest' | 'tableau' | 'split')[];
  team?: boolean;
}> = ({ initial, weapon = Weapon.EPEE, progress, team }) => {
  const [formula, setFormula] = useState(initial);
  last = formula;
  return (
    <FormulaEditor
      weapon={weapon}
      category={Category.SENIOR}
      formula={formula}
      onChange={setFormula}
      progress={progress && startedProgress(progress)}
      {...(team ? { isTeamEvent: true, teamFormat: 'fie-relay' as const } : {})}
    />
  );
};

beforeEach(() => {
  station.expert = false;
  station.saved = [];
});

const tableauOf = (f: FormulaV2) => f.phases.find((p): p is TableauPhase => p.kind === 'tableau')!;
const placesSelect = () =>
  document.getElementById('tableau-places-up-to') as HTMLSelectElement | null;

describe('liste « Places tirées jusqu’à » (ADR-0046)', () => {
  it('individuel : visible sous « toutes les places », « toutes » par défaut, 4 à 256', () => {
    render(<Harness initial={base()} />);
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    expect(placesSelect()).toBeNull();
    fireEvent.click(screen.getByText('properties.all_places'));
    expect(tableauOf(last!).allPlaces).toBe(true);
    const select = placesSelect()!;
    expect([...select.options].map(o => o.value)).toEqual([
      '0',
      '4',
      '8',
      '16',
      '32',
      '64',
      '128',
      '256',
    ]);
    expect(select.value).toBe('0');
    expect(screen.getByText('formulaEditor.places_up_to')).toBeInTheDocument();
    fireEvent.change(select, { target: { value: '16' } });
    expect(tableauOf(last!).placesUpTo).toBe(16);
    fireEvent.change(select, { target: { value: '0' } });
    expect(tableauOf(last!).placesUpTo).toBeUndefined();
    // « Toutes les places » retiré : la borne aussi
    fireEvent.change(placesSelect()!, { target: { value: '8' } });
    fireEvent.click(screen.getByText('properties.all_places'));
    expect(tableauOf(last!)).toMatchObject({ allPlaces: false });
    expect(tableauOf(last!).placesUpTo).toBeUndefined();
    expect(placesSelect()).toBeNull();
  });

  it('équipes : « toutes les places » et sa borne proposés (ADR-0044 amendée)', () => {
    const f: FormulaV2 = {
      ...base(),
      general: { teamMatch: { starters: 3, reserves: 1, relayStep: 5, relayOrder: 'fie' } },
    };
    render(<Harness initial={f} team />);
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    fireEvent.click(screen.getByText('properties.all_places'));
    fireEvent.change(placesSelect()!, { target: { value: '8' } });
    expect(tableauOf(last!)).toMatchObject({ allPlaces: true, placesUpTo: 8 });
  });
});

describe('aperçu de simulation : petite finale et tableaux de classement comptés (ADR-0046)', () => {
  const totalMatches = () =>
    Number(
      screen.getByTestId('formula-simulation').querySelector('.simulation-totals strong')!
        .textContent
    );

  it('tableau seul de 16 : 15 (+ 3e place), toutes les places 32, jusqu’à 8 : 20', () => {
    const f: FormulaV2 = { ...base(), phases: base().phases.filter(p => p.kind === 'tableau') };
    render(<Harness initial={f} />);
    const count = screen
      .getByTestId('formula-simulation')
      .querySelector('input[type="number"]') as HTMLInputElement;
    fireEvent.change(count, { target: { value: '16' } });
    expect(totalMatches()).toBe(15 + (tableauOf(f).thirdPlace ? 1 : 0));
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    fireEvent.click(screen.getByText('properties.all_places'));
    expect(totalMatches()).toBe(32);
    fireEvent.change(placesSelect()!, { target: { value: '8' } });
    expect(totalMatches()).toBe(15 + 1 + 4);
  });
});

describe('S6 à l’écran : borne d’un tableau tiré verrouillée (ADR-0041 amendée le 2026-11-28)', () => {
  const competition = (formula?: FormulaV2): Competition =>
    ({
      id: 'c1',
      title: 'Coupe',
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
      gender: Gender.MALE,
      fencerCount: 0,
      settings: { ...settings(Weapon.EPEE), ...(formula ? { formula } : {}) },
    }) as unknown as Competition;
  const allPlaces = (): FormulaV2 => ({
    ...base(),
    phases: base().phases.map(p => (p.kind === 'tableau' ? { ...p, allPlaces: true } : p)),
  });

  it('tableau tiré : changer la borne grise Enregistrer ; pas tiré : modifiable', () => {
    const { unmount } = render(
      <CompetitionFormulaModal
        competition={competition(allPlaces())}
        progress={startedProgress(['pool', 'tableau'])}
        onApplied={vi.fn()}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    fireEvent.change(placesSelect()!, { target: { value: '8' } });
    expect(screen.getByTestId('formula-modal-save')).toBeDisabled();
    expect(screen.getByTestId('phase-remarks')).toHaveTextContent('sa borne');
    unmount();
    render(
      <CompetitionFormulaModal
        competition={competition(allPlaces())}
        progress={startedProgress(['pool'])}
        onApplied={vi.fn()}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    fireEvent.change(placesSelect()!, { target: { value: '8' } });
    expect(screen.getByTestId('formula-modal-save')).not.toBeDisabled();
  });
});
