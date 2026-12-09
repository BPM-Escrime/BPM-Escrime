// @vitest-environment jsdom
/**
 * Choix des feuilles de match dans la boîte d'impression : matchs déjà saisis exclus, aucune
 * feuille vide (#2493) ; tours des tableaux de classement (#2492) ; suivi des impressions (#2603)
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { Fencer } from '../../../shared/types';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { printableTableauMatches } from '../../../shared/domain/tableau/printableMatches';
import TableauSheetsOptions, { countSelectedSheets } from './TableauSheetsOptions';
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
  const proposed = printableTableauMatches(matches, { excludeRecorded: true });
  render(
    <TableauSheetsOptions
      matches={proposed}
      pendingOnly
      matchesPerPage={2}
      setMatchesPerPage={() => undefined}
      selectedRounds={new Set([4])}
      setSelectedRounds={() => undefined}
    />
  );
  return countSelectedSheets({ matches: proposed, selectedRounds: new Set([4]) });
};

describe('TableauSheetsOptions (#2493)', () => {
  it('deux demi-finales dont une terminée : une seule proposée', () => {
    const done = semi('s1', 1, f('s1a'));
    expect(renderModal([done, semi('s2', 2, null)])).toBe(1);
    expect(screen.getByTestId('tableau-pdf-pending-only')).toHaveTextContent(
      'tableauPdf.pending_only'
    );
    expect(screen.getByText(/tableauPdf\.matches \{"count":1\} →/)).toBeInTheDocument();
  });

  it('aucun match éligible : message explicite, impression impossible', () => {
    expect(renderModal([semi('s1', 1, f('s1a')), semi('s2', 2, f('s2b'))])).toBe(0);
    expect(screen.getByTestId('tableau-pdf-pending-only')).toHaveTextContent(
      'tableauPdf.none_pending'
    );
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
  matches: [],
  matchesPerPage: 4,
  setMatchesPerPage: () => {},
  selectedRounds: new Set<number>(),
  setSelectedRounds: () => {},
};

describe('TableauSheetsOptions — classement (#2492)', () => {
  it('sans tableau de classement : pas de section, bouton désactivé sans tour coché', () => {
    render(<TableauSheetsOptions {...base} />);
    expect(screen.queryByText('tableauPdf.placement_phases')).not.toBeInTheDocument();
    expect(countSelectedSheets(base)).toBe(0);
  });

  it('tours de classement cochables ; un tour coché suffit à imprimer', () => {
    const setSel = vi.fn();
    render(
      <TableauSheetsOptions
        {...base}
        placementGroups={[group]}
        selectedPlacementRounds={new Set([group.key])}
        setSelectedPlacementRounds={setSel}
      />
    );
    expect(screen.getByText('tableauPdf.placement_phases')).toBeInTheDocument();
    expect(screen.getByText(/tableauPdf\.placement_label .*"from":5,"to":8/)).toBeInTheDocument();
    expect(
      countSelectedSheets({
        ...base,
        placementGroups: [group],
        selectedPlacementRounds: new Set([group.key]),
      })
    ).toBe(2);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(setSel).toHaveBeenCalledWith(new Set());
  });

  it('principal entièrement saisi, classement restant : pas de message « aucun match »', () => {
    render(
      <TableauSheetsOptions
        {...base}
        pendingOnly
        placementGroups={[group]}
        selectedPlacementRounds={new Set([group.key])}
      />
    );
    expect(screen.getByTestId('tableau-pdf-pending-only')).toHaveTextContent(
      'tableauPdf.pending_only'
    );
  });
});

describe('TableauSheetsOptions — suivi des impressions (#2603, docs/adr/0064)', () => {
  const s1 = semi('s1', 1, null);
  const s2 = semi('s2', 2, null);
  const printState = (onlyUnprinted: boolean) => ({
    onlyUnprinted,
    setOnlyUnprinted: vi.fn(),
    isPrinted: (m: TableauMatch) => m.id === 's1',
    roundStatus: () => null,
    placementStatus: () => null,
    placementPrintedCount: () => 1,
  });

  it('seulement les nouvelles : feuilles imprimées à jour retirées du compte', () => {
    const sel = { matches: [s1, s2], selectedRounds: new Set([4]) };
    expect(countSelectedSheets({ ...sel, printState: printState(false) })).toBe(2);
    expect(countSelectedSheets({ ...sel, printState: printState(true) })).toBe(1);
    expect(
      countSelectedSheets({
        ...sel,
        placementGroups: [group],
        selectedPlacementRounds: new Set([group.key]),
        printState: printState(true),
      })
    ).toBe(2);
  });

  it('case « seulement les nouvelles » transmise', () => {
    const state = printState(true);
    render(<TableauSheetsOptions {...base} matches={[s1, s2]} printState={state} />);
    const box = screen.getByTestId('tableau-pdf-only-unprinted');
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(state.setOnlyUnprinted).toHaveBeenCalledWith(false);
  });
});

describe('TableauSheetsOptions — saut de page au changement de piste (#2494)', () => {
  it('coché par défaut ; décocher le transmet', () => {
    const set = vi.fn();
    render(<TableauSheetsOptions {...base} setStripPageBreak={set} />);
    const box = screen.getByTestId('tableau-pdf-strip-page-break');
    expect(box).toBeChecked();
    fireEvent.click(box);
    expect(set).toHaveBeenCalledWith(false);
  });

  it('valeur décochée reflétée', () => {
    render(<TableauSheetsOptions {...base} stripPageBreak={false} setStripPageBreak={() => {}} />);
    expect(screen.getByTestId('tableau-pdf-strip-page-break')).not.toBeChecked();
  });
});
