// @vitest-environment jsdom
/**
 * Écran du tableau d'équipes (docs/adr/0046) : petite finale et tableaux de classement
 * affichés après le tableau principal, titrés par leurs places, avec leurs exempts, cases en
 * attente et rencontres saisissables.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../contexts/TranslationContext', async () => {
  const m = await import('../testUtils/i18nMock');
  return { useTranslation: m.useTranslation, translateStatic: m.frT };
});
// Saisie d'une rencontre : la vue des rencontres, remplacée ici par son identifiant
vi.mock('./TeamPoolView', () => ({
  default: ({ matches }: { matches: Array<{ id: string }> }) => (
    <div data-testid="team-match">{matches.map(m => m.id).join(',')}</div>
  ),
}));

import TeamTableauView from './TeamTableauView';
import type { TeamMatchRow, TeamRow } from '../../shared/domain/teams/team.types';

const team = (id: string): TeamRow => ({ id, name: `Équipe ${id}`, club: '', fencers: [] });
const teams = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(team);
const match = (
  id: string,
  round: number,
  position: number,
  a: string,
  b: string
): TeamMatchRow => ({
  id,
  round,
  position,
  teamAId: a,
  teamBId: b,
  scoreBoutsA: 45,
  scoreBoutsB: 30,
  status: 'finished',
  winnerId: a,
  currentBoutIndex: 9,
  bouts: [],
});

const noop = () => {};
const props = {
  teams,
  rankedTeams: teams,
  weapon: 'E',
  targetRule: {} as never,
  isEpee: true,
  isLaserPoints: false,
  fencerName: (id: string) => id,
  scoringMatchId: null,
  onToggleScoring: noop,
  onScoreBout: noop,
  relay: {} as never,
  boutCards: {},
  cardTarget: null,
  onSetCardTarget: noop,
  selectedReason: '' as const,
  onSelectReason: noop,
  onAddCard: noop,
  onGenerate: noop,
};

/** Passe à la vue « Liste des rencontres » (vue d'origine, #2381) */
const showList = () => fireEvent.click(screen.getByTestId('team-tableau-view-toggle'));

describe('TeamTableauView : petite finale et tableaux de classement (ADR-0046)', () => {
  it('petite finale, puis tableaux de classement titrés par leurs places', () => {
    render(
      <TeamTableauView
        {...props}
        tableauMatches={[match('E-t4-0', 4, 0, 'A', 'H'), match('E-t1-1', 1, 1, 'C', 'D')]}
        classificationTables={[
          {
            id: 'E-c5',
            firstPlace: 5,
            size: 4,
            placement: ['E', 'H', 'G', null],
            matches: [match('E-c5-t2-0', 2, 0, 'E', 'H')],
          },
          { id: 'E-c7', firstPlace: 7, size: 2, placement: ['H', null], matches: [] },
        ]}
      />
    );
    showList();
    expect(
      within(screen.getByTestId('team-third-place')).getByTestId('team-match')
    ).toHaveTextContent('E-t1-1');
    const tables = screen.getAllByTestId('team-classification-table');
    expect(tables).toHaveLength(2);
    expect(within(tables[0]).getAllByText('Places 5 à 8').length).toBeGreaterThan(0);
    expect(within(tables[0]).getByText('E-c5-t2-0')).toBeInTheDocument();
    // Exempt du tableau de classement (une seule équipe dans sa demi)
    expect(within(tables[0]).getByText(/Équipe G/)).toBeInTheDocument();
    expect(within(tables[1]).getAllByText('Places 7 à 8').length).toBeGreaterThan(0);
  });

  it('sans « toutes les places » : aucun tableau de classement', () => {
    render(<TeamTableauView {...props} tableauMatches={[match('E-t4-0', 4, 0, 'A', 'H')]} />);
    expect(screen.queryByTestId('team-classification-table')).toBeNull();
    showList();
    expect(screen.queryByTestId('team-classification-table')).toBeNull();
  });
});

describe('TeamTableauView : raccourci vers la recherche par code (#2476)', () => {
  it('Ctrl+F depuis un autre champ : focus sur le code ; Q1 + Entrée ouvre la saisie', () => {
    const onToggleScoring = vi.fn();
    const pending = (id: string, position: number, a: string, b: string): TeamMatchRow => ({
      ...match(id, 4, position, a, b),
      scoreBoutsA: 0,
      scoreBoutsB: 0,
      status: 'not_started',
      winnerId: null,
      currentBoutIndex: 0,
    });
    render(
      <>
        <input aria-label="autre" />
        <TeamTableauView
          {...props}
          competitionId="E"
          onToggleScoring={onToggleScoring}
          tableauMatches={[
            pending('E-t4-0', 0, 'A', 'H'),
            pending('E-t4-1', 1, 'D', 'E'),
            pending('E-t4-2', 2, 'C', 'F'),
            pending('E-t4-3', 3, 'B', 'G'),
          ]}
        />
      </>
    );
    const other = screen.getByLabelText('autre');
    other.focus();
    fireEvent.keyDown(other, { key: 'f', ctrlKey: true });
    const field = screen.getByRole('textbox', { name: 'Rechercher un match par son code' });
    expect(field).toHaveFocus();
    fireEvent.change(field, { target: { value: 'q1' } });
    fireEvent.submit(field.closest('form')!);
    expect(onToggleScoring).toHaveBeenCalledWith('E-t4-0');
  });
});
