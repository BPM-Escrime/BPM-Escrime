// @vitest-environment jsdom
/**
 * Feuilles de match du tableau : matchs déjà saisis exclus, aucune feuille vide (#2493)
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { Fencer } from '../../../shared/types';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { printableTableauMatches } from '../../../shared/domain/tableau/printableMatches';
import TableauPdfModal from './TableauPdfModal';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
  }),
}));

const f = (id: string) => ({ id, lastName: id, firstName: 'X' }) as Fencer;
const semi = (id: string, position: number, winner: Fencer | null): TableauMatch => ({
  id,
  round: 4,
  position,
  fencerA: f(`${id}a`),
  fencerB: f(`${id}b`),
  scoreA: winner ? 15 : null,
  scoreB: winner ? 10 : null,
  winner,
  isBye: false,
});

const renderModal = (matches: TableauMatch[]) => {
  const onExport = vi.fn();
  render(
    <TableauPdfModal
      pdfMode="print"
      matches={printableTableauMatches(matches, { excludeRecorded: true })}
      pendingOnly
      pdfMatchesPerPage={2}
      setPdfMatchesPerPage={() => undefined}
      selectedRounds={new Set([4])}
      setSelectedRounds={() => undefined}
      onExport={onExport}
      onClose={() => undefined}
    />
  );
  return onExport;
};

describe('TableauPdfModal (#2493)', () => {
  it('deux demi-finales dont une terminée : une seule proposée', () => {
    const done = semi('s1', 1, f('s1a'));
    renderModal([done, semi('s2', 2, null)]);
    expect(screen.getByTestId('tableau-pdf-pending-only')).toHaveTextContent(
      'tableauPdf.pending_only'
    );
    expect(screen.getByText(/tableauPdf\.matches \{"count":1\} →/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'tableauPdf.do_print' })).toBeEnabled();
  });

  it('aucun match éligible : message explicite, impression impossible', () => {
    renderModal([semi('s1', 1, f('s1a')), semi('s2', 2, f('s2b'))]);
    expect(screen.getByTestId('tableau-pdf-pending-only')).toHaveTextContent(
      'tableauPdf.none_pending'
    );
    expect(screen.getByRole('button', { name: 'tableauPdf.do_print' })).toBeDisabled();
  });
});
