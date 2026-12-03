// @vitest-environment jsdom
/**
 * Modale d'impression du tableau : tours des tableaux de classement (#2492)
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
  }),
}));

import TableauPdfModal from './TableauPdfModal';
import type { PlacementPrintGroup } from './tableauPrintSelection';

const group: PlacementPrintGroup = {
  key: 'cons-8:4',
  bracketId: 'cons-8',
  round: 4,
  fromPlace: 5,
  toPlace: 8,
  count: 2,
};

const base = {
  pdfMode: 'print' as const,
  matches: [],
  pdfMatchesPerPage: 4,
  setPdfMatchesPerPage: () => {},
  selectedRounds: new Set<number>(),
  setSelectedRounds: () => {},
  onExport: () => {},
  onClose: () => {},
};

describe('TableauPdfModal — classement (#2492)', () => {
  it('sans tableau de classement : pas de section, bouton désactivé sans tour coché', () => {
    render(<TableauPdfModal {...base} />);
    expect(screen.queryByText('tableauPdf.placement_phases')).not.toBeInTheDocument();
    expect(screen.getByText('tableauPdf.do_print').closest('button')).toBeDisabled();
  });

  it('tours de classement cochables ; un tour coché suffit à imprimer', () => {
    const setSel = vi.fn();
    render(
      <TableauPdfModal
        {...base}
        placementGroups={[group]}
        selectedPlacementRounds={new Set([group.key])}
        setSelectedPlacementRounds={setSel}
      />
    );
    expect(screen.getByText('tableauPdf.placement_phases')).toBeInTheDocument();
    expect(screen.getByText(/tableauPdf\.placement_label .*"from":5,"to":8/)).toBeInTheDocument();
    expect(screen.getByText('tableauPdf.do_print').closest('button')).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(setSel).toHaveBeenCalledWith(new Set());
  });
});
