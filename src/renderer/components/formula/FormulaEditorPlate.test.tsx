// @vitest-environment jsdom
/**
 * Éditeur de formule : réglage « Consolante » de la phase tableau (docs/adr/0078) : entrants
 * (aucune, poules, premier tour, les deux) et petite finale, visibles pour un tableau individuel,
 * masqués pour un tableau arrêté (`stopAt`) et pour un relais d'équipes.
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
import { Category, CompetitionSettings, Weapon } from '../../../shared/types';
import {
  formulaOf,
  type FormulaV2,
  type TableauPhase,
} from '../../../shared/domain/formula/formulaV2';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';

const settings = (weapon: Weapon) =>
  buildDefaultCompetitionSettings({ weapon, category: Category.SENIOR }) as CompetitionSettings;
const base = (weapon = Weapon.EPEE): FormulaV2 =>
  formulaOf({ weapon, category: Category.SENIOR, settings: settings(weapon) });

let last: FormulaV2 | null = null;
const Harness: React.FC<{
  initial: FormulaV2;
  weapon?: Weapon;
  team?: boolean;
}> = ({ initial, weapon = Weapon.EPEE, team }) => {
  const [formula, setFormula] = useState(initial);
  last = formula;
  return (
    <FormulaEditor
      weapon={weapon}
      category={Category.SENIOR}
      formula={formula}
      onChange={setFormula}
      {...(team ? { isTeamEvent: true, teamFormat: 'fie-relay' as const } : {})}
    />
  );
};

beforeEach(() => {
  station.expert = false;
  station.saved = [];
});

beforeEach(() => {
  station.expert = false;
  station.saved = [];
});

const tableauOf = (f: FormulaV2) => f.phases.find((p): p is TableauPhase => p.kind === 'tableau')!;
const plateSelect = () => document.getElementById('tableau-plate') as HTMLSelectElement | null;
const thirdPlace = () => screen.queryByText('formulaEditor.plate_third_place');
const withTableau = (f: FormulaV2, patch: Partial<TableauPhase>): FormulaV2 => ({
  ...f,
  phases: f.phases.map(p => (p.kind === 'tableau' ? { ...p, ...patch } : p)),
});

describe('consolante : réglage de la phase tableau (ADR-0078)', () => {
  it('individuel : choix « aucune / poules / premier tour / les deux » et petite finale', () => {
    render(<Harness initial={base()} />);
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    const select = plateSelect()!;
    expect([...select.options].map(o => o.value)).toEqual(['', 'pool', 'firstRound', 'both']);
    expect(select.value).toBe('');
    expect(tableauOf(last!).plate).toBeUndefined();
    // Petite finale : seulement une fois la consolante choisie
    expect(thirdPlace()).toBeNull();

    fireEvent.change(select, { target: { value: 'pool' } });
    expect(tableauOf(last!).plate).toEqual({ entrants: 'pool', thirdPlace: false });
    fireEvent.click(thirdPlace()!);
    expect(tableauOf(last!).plate).toEqual({ entrants: 'pool', thirdPlace: true });

    // Changer les entrants garde la petite finale
    fireEvent.change(plateSelect()!, { target: { value: 'both' } });
    expect(tableauOf(last!).plate).toEqual({ entrants: 'both', thirdPlace: true });
    fireEvent.change(plateSelect()!, { target: { value: 'firstRound' } });
    expect(tableauOf(last!).plate).toEqual({ entrants: 'firstRound', thirdPlace: true });

    // « Aucune » : le réglage disparaît, la petite finale aussi
    fireEvent.change(plateSelect()!, { target: { value: '' } });
    expect(tableauOf(last!).plate).toBeUndefined();
    expect(thirdPlace()).toBeNull();
  });

  it('tableau arrêté (stopAt) : réglage masqué', () => {
    render(<Harness initial={withTableau(base(), { stopAt: 8 })} />);
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    expect(plateSelect()).toBeNull();
    expect(screen.queryByText('formulaEditor.plate')).toBeNull();
    expect(thirdPlace()).toBeNull();
  });

  it('relais d’équipes : réglage masqué', () => {
    const f: FormulaV2 = {
      ...base(),
      general: { teamMatch: { starters: 3, reserves: 1, relayStep: 5, relayOrder: 'fie' } },
    };
    render(<Harness initial={f} team />);
    fireEvent.click(screen.getByTestId('formula-step-tableau'));
    expect(plateSelect()).toBeNull();
    expect(screen.queryByText('formulaEditor.plate')).toBeNull();
  });
});
