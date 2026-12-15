// @vitest-environment jsdom
/**
 * Éditeur de formule : entrées directes et effectif cible sur la carte de la phase (mode expert),
 * flèches des entrées dans la frise, tableau qui suit un tableau arrêté (docs/adr/0048).
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { useState } from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
  }),
}));
vi.mock('../../hooks/useFormulaPreview', () => ({ useFormulaPreview: () => true }));
// Préférence du poste (mode expert, ADR-0041) : allumée par défaut, éteinte dans le test du mode normal
const prefs = vi.hoisted(() => ({ expert: true }));
vi.mock('../../hooks/useFormulaExpert', () => ({
  useFormulaExpert: () => ({ expert: prefs.expert, setExpert: vi.fn() }),
}));

import { FormulaEditor } from './FormulaEditor';
import { Category, Weapon } from '../../../shared/types';
import type { FormulaV2, TableauPhase } from '../../../shared/domain/formula/formulaV2';
import { formulaNeedsExpert } from '../../../shared/domain/formula/formulaExpert';
import { operationsBetweenV2 } from '../../../shared/domain/formula/formulaV2Diff';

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

/** Entrées que porte l'opération envoyée au moteur pour passer de `from` à `to` */
const sentEntries = (from: FormulaV2, to: FormulaV2, phase: string) =>
  operationsBetweenV2(from, to).flatMap(op =>
    op.op === 'setPhase' && op.phase === phase && 'entries' in op.settings
      ? [op.settings.entries]
      : []
  );

describe('éditeur : numéros de série et complément de l’effectif (ADR-0082)', () => {
  it('« numéros de série » : de, à, au plus ; l’opération envoyée porte serials et count', () => {
    render(<Harness initial={fie()} />);
    fireEvent.click(screen.getByTestId('formula-step-tableau-1'));
    fireEvent.click(screen.getByTestId('tableau-1-entries-add'));
    const row = () => screen.getByTestId('tableau-1-entry-0');
    // Plage de places par défaut : ni champs de numéros ni « au plus »
    expect(within(row()).getByLabelText('formulaEditor.entries_to')).toBeInTheDocument();
    expect(screen.queryByTestId('tableau-1-entry-0-serials-from')).toBeNull();
    fireEvent.change(screen.getByTestId('tableau-1-entry-0-kind'), {
      target: { value: 'serials' },
    });
    // Top 64 FIE, au plus 16 : numéros jusqu'à 1000
    expect(main().entries).toEqual([{ from: 'initial', serials: { to: 1000 }, count: 16 }]);
    expect(within(row()).queryByLabelText('formulaEditor.entries_to')).toBeNull();
    expect(screen.getByTestId('tableau-1-entry-0-serials-to')).toHaveValue(1000);
    expect(screen.getByTestId('tableau-1-entry-0-count')).toHaveValue(16);
    // « de » saisi, « à » vidé, « au plus » changé
    fireEvent.change(screen.getByTestId('tableau-1-entry-0-serials-from'), {
      target: { value: '1001' },
    });
    fireEvent.change(screen.getByTestId('tableau-1-entry-0-serials-to'), {
      target: { value: '' },
    });
    fireEvent.change(screen.getByTestId('tableau-1-entry-0-count'), { target: { value: '8' } });
    expect(main().entries).toEqual([{ from: 'initial', serials: { from: 1001 }, count: 8 }]);
    expect(sentEntries(fie(), last!, 'tableau-1')).toEqual([
      [{ from: 'initial', serials: { from: 1001 }, count: 8 }],
    ]);
    // « au plus » vidé : tout l'intervalle
    fireEvent.change(screen.getByTestId('tableau-1-entry-0-count'), { target: { value: '' } });
    expect(main().entries).toEqual([{ from: 'initial', serials: { from: 1001 } }]);
    // « de » vidé aussi : intervalle sans borne
    fireEvent.change(screen.getByTestId('tableau-1-entry-0-serials-from'), {
      target: { value: '' },
    });
    expect(main().entries).toEqual([{ from: 'initial', serials: {} }]);
    // Retour aux places : plage par défaut, plus de numéros
    fireEvent.change(screen.getByTestId('tableau-1-entry-0-kind'), { target: { value: 'places' } });
    expect(main().entries).toEqual([{ from: 'initial', ranks: { from: 1, to: 16 } }]);
    expect(screen.queryByTestId('tableau-1-entry-0-serials-from')).toBeNull();
  });

  it('« complète l’effectif » sur une source phase : champ « au rang » masqué, fill envoyé', () => {
    render(<Harness initial={fie()} />);
    fireEvent.click(screen.getByTestId('formula-step-tableau-1'));
    fireEvent.click(screen.getByTestId('tableau-1-entries-add'));
    const row = () => screen.getByTestId('tableau-1-entry-0');
    // Rang d'entrée : ni case, ni complément
    expect(screen.queryByTestId('tableau-1-entry-0-fill')).toBeNull();
    fireEvent.change(within(row()).getByLabelText('formulaEditor.entries_source'), {
      target: { value: 'poules' },
    });
    // Source phase : pas de choix places / numéros, une case à cocher
    expect(screen.queryByTestId('tableau-1-entry-0-kind')).toBeNull();
    expect(screen.getByTestId('tableau-1-entry-0-fill')).not.toBeChecked();
    expect(within(row()).getByLabelText('formulaEditor.entries_to')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('tableau-1-entry-0-fill'));
    expect(main().entries).toEqual([{ from: 'poules', ranks: { from: 1, fill: true } }]);
    expect(within(row()).queryByLabelText('formulaEditor.entries_to')).toBeNull();
    expect(screen.getByTestId('tableau-1-entry-0-fill')).toBeChecked();
    expect(sentEntries(fie(), last!, 'tableau-1')).toEqual([
      [{ from: 'poules', ranks: { from: 1, fill: true } }],
    ]);
    // « du rang » reste réglable avec fill
    fireEvent.change(within(row()).getByLabelText('formulaEditor.entries_from'), {
      target: { value: '3' },
    });
    expect(main().entries).toEqual([{ from: 'poules', ranks: { from: 3, fill: true } }]);
    // Décochée : plage bornée par défaut, champ « au rang » de retour
    fireEvent.click(screen.getByTestId('tableau-1-entry-0-fill'));
    expect(main().entries).toEqual([{ from: 'poules', ranks: { from: 3, to: 16 } }]);
    expect(within(row()).getByLabelText('formulaEditor.entries_to')).toBeInTheDocument();
  });

  it('changement de source : numéros de série et fill n’y survivent pas', () => {
    render(<Harness initial={fie()} />);
    fireEvent.click(screen.getByTestId('formula-step-tableau-1'));
    fireEvent.click(screen.getByTestId('tableau-1-entries-add'));
    fireEvent.change(screen.getByTestId('tableau-1-entry-0-kind'), {
      target: { value: 'serials' },
    });
    const source = () =>
      within(screen.getByTestId('tableau-1-entry-0')).getByLabelText(
        'formulaEditor.entries_source'
      );
    // Numéros de série propres au rang d'entrée : une phase redonne une plage de places
    fireEvent.change(source(), { target: { value: 'prelim' } });
    expect(main().entries).toEqual([{ from: 'prelim', ranks: { from: 1, to: 16 } }]);
    fireEvent.click(screen.getByTestId('tableau-1-entry-0-fill'));
    // fill propre à une source phase : le rang d'entrée redonne une plage de places
    fireEvent.change(source(), { target: { value: 'initial' } });
    expect(main().entries).toEqual([{ from: 'initial', ranks: { from: 1, to: 16 } }]);
    expect(screen.queryByTestId('tableau-1-entry-0-fill')).toBeNull();
  });

  it('flèche de la frise : numéros de série avec « au plus », complément de l’effectif', () => {
    const f = fie();
    (f.phases[2] as TableauPhase).entries = [
      { from: 'initial', serials: { to: 1000 }, count: 16 },
      { from: 'initial', serials: { from: 1001 } },
      { from: 'poules', ranks: { from: 1, fill: true } },
    ];
    render(<Harness initial={f} />);
    const arrows = screen.getByTestId('formula-entries-tableau-1');
    const [serials, noCount, fill] = (arrows.getAttribute('title') ?? '').split('\n');
    expect(serials).toContain('formulaEditor.entries_arrow_serials');
    expect(serials).toContain('"to":1000');
    expect(serials).toContain('formulaEditor.entries_arrow_count {"count":16}');
    expect(noCount).toContain('formulaEditor.entries_arrow_serials');
    expect(noCount).toContain('"from":1001');
    expect(noCount).not.toContain('entries_arrow_count');
    expect(fill).toContain('formulaEditor.entries_arrow_fill');
    expect(fill).toContain('"from":1');
    expect(arrows.querySelectorAll('svg')).toHaveLength(3);
  });
});

describe('éditeur : entrées directes réservées au mode expert (ADR-0048, Écran)', () => {
  afterEach(() => {
    prefs.expert = true;
  });

  it('mode normal : ni entrées directes ni effectif cible sur la carte', () => {
    prefs.expert = false;
    expect(formulaNeedsExpert(fie())).toBe(true);
    // Formule simple (sans entries ni target) : le mode normal reste
    const simple: FormulaV2 = {
      ...fie(),
      phases: fie().phases.map(p => (p.kind === 'tableau' ? { ...p, stopAt: undefined } : p)),
    };
    expect(formulaNeedsExpert(simple)).toBe(false);
    render(<Harness initial={simple} />);
    expect(screen.getByTestId('formula-expert-toggle')).not.toBeChecked();
    fireEvent.click(screen.getByTestId('formula-step-tableau-1'));
    expect(screen.queryByTestId('tableau-1-entries-add')).toBeNull();
    expect(screen.queryByLabelText('formulaEditor.target')).toBeNull();
    fireEvent.click(screen.getByTestId('formula-step-pool-0'));
    expect(screen.queryByTestId('pool-0-entries')).toBeNull();
  });

  it('formule qui porte entries ou target : mode expert rallumé, champs affichés', () => {
    prefs.expert = false;
    const withEntries = fie();
    (withEntries.phases[2] as TableauPhase).entries = [
      { from: 'initial', ranks: { from: 1, to: 16 } },
    ];
    const withTarget = fie();
    (withTarget.phases[2] as TableauPhase).target = 64;
    for (const f of [withEntries, withTarget]) {
      const simple = { ...f, phases: f.phases.map(p => ({ ...p })) } as FormulaV2;
      (simple.phases[1] as TableauPhase).stopAt = undefined;
      expect(formulaNeedsExpert(simple)).toBe(true);
      const { unmount } = render(<Harness initial={simple} />);
      expect(screen.getByTestId('formula-expert-toggle')).toBeChecked();
      expect(screen.getByTestId('formula-expert-toggle')).toBeDisabled();
      fireEvent.click(screen.getByTestId('formula-step-tableau-1'));
      expect(screen.getByTestId('tableau-1-entries-add')).toBeInTheDocument();
      expect(screen.getByLabelText('formulaEditor.target')).toBeInTheDocument();
      unmount();
    }
  });
});
