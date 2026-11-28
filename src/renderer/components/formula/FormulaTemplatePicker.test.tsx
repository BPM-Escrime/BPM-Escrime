// @vitest-environment jsdom
/**
 * Sélecteur de modèle (docs/adr/0047, « Écran ») : badge « À valider » d'un modèle fédéral, qui
 * reste utilisable ; raison de la proposition ; badge Standard / Adaptée / Libre inchangé.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, string>) => (p?.value ? `${k}(${p.value})` : k),
  }),
}));

import { FormulaTemplatePicker, reasonsText } from './FormulaTemplatePicker';
import { providedTemplates } from '../../../shared/domain/formula/presets/bpmTemplates';
import { Category, Gender, Weapon } from '../../../shared/types';
import type { TemplateReason } from '../../../shared/domain/formula/templateSelection';

const all = providedTemplates();
const fie = all.find(t => t.id === 'fie-2026-2027/ind-mixte-b-zone')!;
const std = all.find(t => t.id === 'bpm/E/SEN/ind/standard')!;
const reasons: TemplateReason[] = [
  { criterion: 'championship', value: 'Championnats de zone' },
  { criterion: 'domain', value: 'I' },
  { criterion: 'gender', value: Gender.FEMALE },
  { criterion: 'team', value: false },
  { criterion: 'category', value: Category.SENIOR },
  { criterion: 'weapon', value: Weapon.EPEE },
];

const renderPicker = (selectedId: string, onSelect = vi.fn()) =>
  render(
    <FormulaTemplatePicker
      templates={[std, fie]}
      selectedId={selectedId}
      onSelect={onSelect}
      state="standard"
      deviations={[]}
      reasons={{ [fie.id]: reasons }}
    />
  );

describe('FormulaTemplatePicker : modèle fédéral (docs/adr/0047)', () => {
  it('modèle « à valider » : badge, raison et référence ; le badge Standard reste', () => {
    renderPicker(fie.id);
    expect(screen.getByTestId('formula-to-validate')).toHaveTextContent(
      'formulaTemplates.to_validate'
    );
    expect(screen.getByTestId('formula-state')).toHaveTextContent('formulaEditor.state_standard');
    const reason = screen.getByTestId('formula-reason');
    expect(reason).toHaveTextContent('formulaTemplates.reason_label');
    expect(reason).toHaveTextContent(
      'formulaTemplates.reason_championship(Championnats de zone) · formulaTemplates.reason_domain_I · formulaTemplates.reason_gender_F'
    );
    expect(reason).toHaveTextContent('o.89-o.94');
  });

  it('option du sélecteur marquée « à valider », modèle utilisable', () => {
    const onSelect = vi.fn();
    renderPicker(std.id, onSelect);
    expect(screen.queryByTestId('formula-to-validate')).toBeNull();
    const option = screen.getByRole('option', { name: /mixte b/i });
    expect(option.textContent).toContain('formulaTemplates.to_validate');
    fireEvent.change(screen.getByTestId('formula-template-select'), {
      target: { value: fie.id },
    });
    expect(onSelect).toHaveBeenCalledWith(fie);
  });

  it('modèle « bpm » : ni badge « à valider » ni raison', () => {
    renderPicker(std.id);
    expect(screen.queryByTestId('formula-to-validate')).toBeNull();
    expect(screen.queryByTestId('formula-reason')).toBeNull();
  });

  it('raison en clair : catégorie, arme, type, validé, saison', () => {
    const t = (k: string, p?: Record<string, string | number>) =>
      p?.value ? `${k}(${p.value})` : k;
    expect(
      reasonsText(
        [
          { criterion: 'team', value: true },
          { criterion: 'category', value: Category.U17 },
          { criterion: 'weapon', value: Weapon.FOIL },
          { criterion: 'entries', min: 6 },
          { criterion: 'validated' },
          { criterion: 'season', value: '2026-2027' },
        ],
        t
      )
    ).toBe(
      'formulaTemplates.reason_team · categories.U17 · weapons.foil · formulaTemplates.reason_entries · formulaTemplates.reason_validated · formulaTemplates.reason_season(2026-2027)'
    );
  });
});
