// @vitest-environment jsdom
/**
 * Tests de composant - Éditeur de modèle PDF : largeur des colonnes (#2475)
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
vi.mock('../hooks/useTranslation', () => import('../testUtils/i18nMock'));
import PdfTemplateEditor from './PdfTemplateEditor';
import { buildDefaultTemplate, type PdfTemplate } from '../../shared/types/pdfTemplate.types';

const setup = (template: PdfTemplate) => {
  const onChange = vi.fn();
  render(<PdfTemplateEditor template={template} onChange={onChange} onReset={vi.fn()} />);
  return onChange;
};

const lastColumns = (onChange: ReturnType<typeof vi.fn>) =>
  (onChange.mock.calls[onChange.mock.calls.length - 1][0] as PdfTemplate).columns!;

describe('PdfTemplateEditor : largeur des colonnes', () => {
  it('une saisie par colonne ; largeur enregistrée sur la colonne', () => {
    const onChange = setup(buildDefaultTemplate('ranking'));
    const inputs = screen.getAllByRole('spinbutton');
    expect(inputs.length).toBeGreaterThan(5);
    fireEvent.change(inputs[3], { target: { value: '35' } });
    const cols = lastColumns(onChange);
    expect(cols.filter(c => c.width === 35)).toHaveLength(1);
  });

  it('vide ou hors bornes : largeur retirée (automatique)', () => {
    const t = buildDefaultTemplate('ranking');
    const withWidth: PdfTemplate = {
      ...t,
      columns: [{ id: 'club', visible: true, order: 0, width: 30 }],
    };
    const onChange = setup(withWidth);
    const input = screen.getByDisplayValue('30');
    fireEvent.change(input, { target: { value: '' } });
    expect(lastColumns(onChange).find(c => c.id === 'club')).not.toHaveProperty('width');
    fireEvent.change(input, { target: { value: '500' } });
    expect(lastColumns(onChange).find(c => c.id === 'club')).not.toHaveProperty('width');
  });

  it('pas de largeur pour les sections', () => {
    setup(buildDefaultTemplate('ranking'));
    // 4 sections (sans saisie) + 16 colonnes du classement (avec saisie)
    expect(screen.getAllByRole('spinbutton')).toHaveLength(16);
  });
});
