// @vitest-environment jsdom
/**
 * Fenêtre d'aide des modèles (#1948) : ouverte par le sélecteur, montre le modèle de l'épreuve,
 * son déroulé, sa saison et son règlement ; un clic dans la liste montre un autre modèle ; la
 * recherche filtre ; rien n'est appliqué.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, string | number>) =>
      p ? `${k}(${Object.values(p).join(',')})` : k,
  }),
}));

import { FormulaTemplatePicker } from './FormulaTemplatePicker';
import { providedTemplates } from '../../../shared/domain/formula/presets/bpmTemplates';
import { Weapon } from '../../../shared/types';

const all = providedTemplates();
const mixteA = all.find(t => t.id === 'fie-2026-2027/ind-mixte-a-seniors')!;
const std = all.find(t => t.id === 'bpm/E/SEN/ind/standard')!;

describe('FormulaTemplateHelpModal', () => {
  it('ouverte par « Comprendre les formules » : modèle de l’épreuve, déroulé, règlement ; autre modèle au clic ; recherche', () => {
    const onSelect = vi.fn();
    render(
      <FormulaTemplatePicker
        templates={[std, mixteA]}
        selectedId={mixteA.id}
        onSelect={onSelect}
        state="standard"
        deviations={[]}
        weapon={Weapon.EPEE}
      />
    );
    fireEvent.click(screen.getByTestId('formula-catalog-open'));
    const detail = screen.getByTestId('formula-catalog-detail');
    expect(detail).toHaveTextContent('formulaTemplates.to_validate');
    const steps = within(screen.getByTestId('formula-catalog-steps')).getAllByRole('listitem');
    expect(steps.length).toBeGreaterThan(4);
    expect(screen.getByTestId('formula-catalog-steps')).toHaveTextContent(
      'formulaCatalog.tableau_stopped(15,32)'
    );
    expect(screen.getByTestId('formula-catalog-reference')).toHaveTextContent('o.83-o.88');
    // Autre modèle
    const list = screen.getByTestId('formula-catalog-list');
    fireEvent.click(
      within(list).getByText(std.code ? `formulaTemplates.name_${std.code}` : std.name)
    );
    expect(screen.getByTestId('formula-catalog-steps')).not.toHaveTextContent(
      'formulaCatalog.tableau_stopped'
    );
    // Recherche
    fireEvent.change(screen.getByTestId('formula-catalog-search'), { target: { value: 'mixte' } });
    expect(within(list).getAllByRole('button')).toHaveLength(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('sans modèle : pas de bouton', () => {
    render(
      <FormulaTemplatePicker
        templates={[]}
        selectedId={null}
        onSelect={vi.fn()}
        state="free"
        deviations={[]}
      />
    );
    expect(screen.queryByTestId('formula-catalog-open')).toBeNull();
  });
});
