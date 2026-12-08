// @vitest-environment jsdom
/**
 * Tableau d'équipes en arbre (#2381) : vue par défaut, cartes compactes, exempts, cases en
 * attente, petite finale sous la finale, tableaux de classement repliables, saisie des relais
 * dans une modale, bascule vers la liste des rencontres.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('../contexts/TranslationContext', async () => {
  const m = await import('../testUtils/i18nMock');
  return { useTranslation: m.useTranslation, translateStatic: m.frT };
});
vi.mock('../hooks/useTranslation', async () => {
  const m = await import('../testUtils/i18nMock');
  return { useTranslation: m.useTranslation };
});
vi.mock('./TeamPoolView', () => ({
  default: ({ matches }: { matches: Array<{ id: string }> }) => (
    <div data-testid="team-match">{matches.map(m => m.id).join(',')}</div>
  ),
}));

import TeamTableauView from './TeamTableauView';
import type { TeamBoutRow, TeamMatchRow, TeamRow } from '../../shared/domain/teams/team.types';

const team = (id: string): TeamRow => ({ id, name: `Équipe ${id}`, club: '', fencers: [] });
const teams = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(team);
const bout = (order: number, status: string): TeamBoutRow => ({
  id: `b${order}`,
  boutOrder: order,
  fencerAId: 'x',
  fencerBId: 'y',
  scoreA: 0,
  scoreB: 0,
  maxScore: 5 * order,
  status,
  winnerId: null,
});
const match = (
  id: string,
  round: number,
  position: number,
  a: string,
  b: string,
  over: Partial<TeamMatchRow> = {}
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
  ...over,
});

const noop = () => {};
const props = {
  teams,
  weapon: 'E',
  targetRule: {} as never,
  isEpee: true,
  isLaserPoints: false,
  fencerName: (id: string) => id,
  scoringMatchId: null as string | null,
  onToggleScoring: noop as (id: string) => void,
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

/** Tableau de 4 : A–D finie (A), B–C en cours au relais 4 */
const four = teams.slice(0, 4);
const semis = [
  match('E-t2-0', 2, 0, 'A', 'D'),
  match('E-t2-1', 2, 1, 'B', 'C', {
    status: 'in_progress',
    winnerId: null,
    scoreBoutsA: 17,
    scoreBoutsB: 20,
    bouts: [1, 2, 3, 4, 5, 6, 7, 8, 9].map(o => bout(o, o < 4 ? 'finished' : 'not_started')),
  }),
];

describe('TeamTableauView : vue en arbre (#2381)', () => {
  it('arbre par défaut : tours titrés, avancement, score cumulé et relais en cours', () => {
    render(<TeamTableauView {...props} rankedTeams={four} tableauMatches={semis} />);
    const tree = screen.getByTestId('team-tree-main');
    expect(within(tree).getByText('Demi-finales')).toBeInTheDocument();
    expect(within(tree).getByText(/· 1\/2/)).toBeInTheDocument();
    expect(within(tree).getByText('Relais 4/9')).toBeInTheDocument();
    expect(within(tree).getByText('17')).toBeInTheDocument();
    // Têtes de série du placement
    expect(within(tree).getAllByText('#1').length).toBeGreaterThan(0);
    // Pas de saisie en ligne dans l'arbre
    expect(screen.queryByTestId('team-match')).toBeNull();
  });

  it('case en attente : l’équipe qualifiée est déjà affichée en finale', () => {
    render(<TeamTableauView {...props} rankedTeams={four} tableauMatches={semis} />);
    const finalCard = document.querySelectorAll('.team-tree-slot')[2] as HTMLElement;
    expect(finalCard).toHaveTextContent('Équipe A');
    expect(finalCard.querySelector('.match-status-dot--waiting')).not.toBeNull();
    // Branche décidée : trait plein ; branche en cours : pointillé
    expect(document.querySelectorAll('.team-tree-line.is-decided')).toHaveLength(1);
    expect(document.querySelectorAll('.team-tree-line')).toHaveLength(2);
  });

  it('exempts : carte « Exempt », branche vide non dessinée', () => {
    // 5 équipes → tableau de 8 : têtes 1 à 3 exemptes
    render(
      <TeamTableauView
        {...props}
        rankedTeams={teams.slice(0, 5)}
        tableauMatches={[
          match('E-t4-0', 4, 0, 'D', 'E', { status: 'not_started', winnerId: null }),
        ]}
      />
    );
    const byes = screen.getAllByTestId('team-tree-bye');
    expect(byes).toHaveLength(3);
    expect(byes[0]).toHaveTextContent('Exempt');
  });

  it('clic sur une carte : saisie des relais dans une modale, fermée proprement', () => {
    const onToggleScoring = vi.fn();
    const { rerender } = render(
      <TeamTableauView
        {...props}
        onToggleScoring={onToggleScoring}
        rankedTeams={four}
        tableauMatches={semis}
      />
    );
    const card = document.querySelector('[data-match-id="E-t2-1"] button') as HTMLElement;
    fireEvent.click(card);
    expect(onToggleScoring).toHaveBeenCalledWith('E-t2-1');
    rerender(
      <TeamTableauView
        {...props}
        scoringMatchId="E-t2-1"
        onToggleScoring={onToggleScoring}
        rankedTeams={four}
        tableauMatches={semis}
      />
    );
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByTestId('team-match')).toHaveTextContent('E-t2-1');
    expect(within(dialog).getByText('Équipe B – Équipe C')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fermer' }));
    expect(onToggleScoring).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('équipe retirée : rencontre non jouée non saisissable, mention sur l’équipe', () => {
    render(
      <TeamTableauView
        {...props}
        rankedTeams={four}
        tableauMatches={semis}
        withdrawn={{ C: { reason: 'abandonment' } as never }}
      />
    );
    const slot = document.querySelector('[data-match-id="E-t2-1"]') as HTMLElement;
    expect(slot.querySelector('button')).toBeNull();
    expect(slot).toHaveTextContent("N'a pas terminé");
  });

  it('petite finale sous la finale, tableaux de classement repliables, ancres', () => {
    render(
      <TeamTableauView
        {...props}
        rankedTeams={teams}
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
    const third = screen.getByTestId('team-third-place');
    expect(third).toHaveTextContent('Équipe C');
    expect(third).toHaveTextContent('Équipe D');
    expect(screen.getByText('Petite finale')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Aller au tableau' });
    expect(within(nav).getByText('Places 5 à 8')).toHaveAttribute('href', '#team-tree-E-c5');
    const tables = screen.getAllByTestId('team-classification-table');
    expect(tables).toHaveLength(2);
    // Finale du tableau 5-8 : places 5 et 6 ; exempt G
    expect(within(tables[0]).getByText('Places 5 à 6')).toBeInTheDocument();
    expect(within(tables[0]).getByTestId('team-tree-bye')).toHaveTextContent('Équipe G');
    fireEvent.click(within(tables[0]).getByRole('button', { expanded: true }));
    expect(within(tables[0]).queryByTestId('team-tree-bye')).toBeNull();
  });

  it('bascule « Liste des rencontres » ⇄ « Tableau »', () => {
    render(<TeamTableauView {...props} rankedTeams={four} tableauMatches={semis} />);
    const toggle = screen.getByTestId('team-tableau-view-toggle');
    expect(toggle).toHaveTextContent('Liste des rencontres');
    fireEvent.click(toggle);
    expect(screen.getAllByTestId('team-match')).toHaveLength(2);
    expect(screen.queryByTestId('team-tree-main')).toBeNull();
    expect(toggle).toHaveTextContent('Tableau');
    fireEvent.click(toggle);
    expect(screen.getByTestId('team-tree-main')).toBeInTheDocument();
  });
});
