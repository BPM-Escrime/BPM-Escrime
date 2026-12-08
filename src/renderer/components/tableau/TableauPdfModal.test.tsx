// @vitest-environment jsdom
/**
 * Feuilles de match du tableau : matchs déjà saisis exclus, aucune feuille vide (#2493) ;
 * tours des tableaux de classement (#2492)
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { Fencer } from '../../../shared/types';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { printableTableauMatches } from '../../../shared/domain/tableau/printableMatches';
import TableauPdfModal from './TableauPdfModal';
import type { PlacementPrintGroup } from './tableauPrintSelection';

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
    expect(screen.getByRole('button', { name: 'tableauPdf.do_print' })).toBeDisabled();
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
    expect(screen.getByRole('button', { name: 'tableauPdf.do_print' })).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(setSel).toHaveBeenCalledWith(new Set());
  });

  it('principal entièrement saisi, classement restant : pas de message « aucun match »', () => {
    render(
      <TableauPdfModal
        {...base}
        pendingOnly
        placementGroups={[group]}
        selectedPlacementRounds={new Set([group.key])}
      />
    );
    expect(screen.getByTestId('tableau-pdf-pending-only')).toHaveTextContent(
      'tableauPdf.pending_only'
    );
    expect(screen.getByRole('button', { name: 'tableauPdf.do_print' })).toBeEnabled();
  });
});

describe('TableauPdfModal — saut de page au changement de piste (#2494)', () => {
  it('coché par défaut ; décocher le transmet', () => {
    const set = vi.fn();
    render(<TableauPdfModal {...base} setStripPageBreak={set} />);
    const box = screen.getByTestId('tableau-pdf-strip-page-break');
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(set).toHaveBeenCalledWith(false);
  });

  it('valeur décochée reflétée', () => {
    render(<TableauPdfModal {...base} stripPageBreak={false} setStripPageBreak={() => {}} />);
    expect(screen.getByTestId('tableau-pdf-strip-page-break')).not.toBeChecked();
  });
});
