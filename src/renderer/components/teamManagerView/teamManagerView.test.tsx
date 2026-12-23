// @vitest-environment jsdom
/** Rendu des blocs extraits de TeamManagerView (#2200) */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import type { Competition } from '../../../shared/types';
import type { TeamRow } from '../../../shared/domain/teams/team.types';
import { FieTeamRanking } from './FieTeamRanking';
import { FinalRankingSection } from './FinalRankingSection';
import { LaserArenaRanking } from './LaserArenaRanking';
import { TeamCard } from './TeamCard';
import { TeamCreateForm } from './TeamCreateForm';
import { TeamListPanel } from './TeamListPanel';
import { TeamManagerToolbar } from './TeamManagerToolbar';
import { TeamTableauDrawPanel } from './TeamTableauDrawPanel';
import { WithdrawnTeamsList } from './WithdrawnTeamsList';
import type { TeamRankingRow } from './teamManagerTypes';
import type { TeamRoster } from './useTeamRoster';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('../tableau/TableauDrawPanel', () => ({
  TableauDrawPanel: ({ size, byEntryRank }: { size: number; byEntryRank: boolean }) => (
    <div data-testid="draw-panel">
      {size}/{String(byEntryRank)}
    </div>
  ),
}));

const competition = { id: 'c1', title: 'Coupe', weapon: 'E' } as never as Competition;
const team = {
  id: 'tA',
  name: 'Lyon',
  club: 'ASL',
  ranking: 2,
  fencers: [],
} as never as TeamRow;
const row = {
  teamId: 'tA',
  team,
  victories: 2,
  defeats: 1,
  relaysWon: 10,
  relaysLost: 8,
  pointsFor: 90,
  pointsAgainst: 60,
  tied: false,
} as never as TeamRankingRow;
const roster = (over: Partial<TeamRoster> = {}) =>
  ({
    newTeamName: '',
    newTeamClub: '',
    newTeamRanking: '',
    rankDraft: '',
    creating: false,
    editTeamId: null,
    selectedFencerId: '',
    selectedOrder: 1,
    selectedIsReserve: false,
    setNewTeamName: vi.fn(),
    setEditTeamId: vi.fn(),
    setRankDraft: vi.fn(),
    handleCreateTeam: vi.fn(),
    handleDeleteTeam: vi.fn(),
    ...over,
  }) as never as TeamRoster;

describe('TeamManagerToolbar', () => {
  it('propose le tirage des poules et le livre', () => {
    const onGeneratePool = vi.fn();
    render(
      <TeamManagerToolbar
        view="teams"
        teamCount={2}
        teamPools
        showDrawChoice={false}
        canExportPdf={false}
        canExportBook
        onGeneratePool={onGeneratePool}
        onGenerateTableau={vi.fn()}
        onExportPdf={vi.fn()}
        onOpenBook={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'teamManager.generate_pool' }));
    expect(onGeneratePool).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /teams\.pdfBook/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /teams\.pdfExport/ })).toBeNull();
  });
});

describe('TeamCreateForm', () => {
  it('saisit le nom ; création désactivée sans nom', () => {
    const setNewTeamName = vi.fn();
    render(<TeamCreateForm roster={roster({ setNewTeamName })} />);
    fireEvent.change(screen.getByLabelText('teamManager.team_name'), {
      target: { value: 'Gand' },
    });
    expect(setNewTeamName).toHaveBeenCalledWith('Gand');
    expect(screen.getByRole('button', { name: 'teamManager.create' })).toBeDisabled();
  });
});

describe('TeamCard', () => {
  it('ouvre la gestion et supprime', () => {
    const r = roster();
    render(
      <TeamCard
        team={team}
        fencers={[]}
        allTeamFencerIds={new Set()}
        teamSize={3}
        reserveCount={1}
        withdrawn={{}}
        roster={r}
      />
    );
    expect(screen.getByText('teamManager.no_fencer')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Gérer' }));
    expect(r.setEditTeamId).toHaveBeenCalledWith('tA');
    expect(r.setRankDraft).toHaveBeenCalledWith('2');
    fireEvent.click(screen.getByRole('button', { name: 'actions.delete' }));
    expect(r.handleDeleteTeam).toHaveBeenCalledWith('tA');
  });
});

describe('TeamListPanel', () => {
  it('liste vide', () => {
    render(
      <TeamListPanel
        teams={[]}
        fencers={[]}
        teamSize={3}
        reserveCount={1}
        withdrawn={{}}
        roster={roster()}
      />
    );
    expect(screen.getByText('teamManager.no_team')).toBeInTheDocument();
  });
});

describe('TeamTableauDrawPanel', () => {
  it('passe taille du tableau et tirage au rang au panneau', () => {
    render(
      <TeamTableauDrawPanel
        competition={competition}
        teams={[]}
        teamSize={3}
        teamById={new Map()}
        fencerRanking={() => null}
        bracketSize={5}
        tableauPlacement={[]}
        byEntryRank
        tableauMatches={[]}
        classificationTables={[]}
        withdrawn={{}}
        run={vi.fn() as never}
      />
    );
    expect(screen.getByTestId('draw-panel')).toHaveTextContent('8/true');
  });
});

describe('classements', () => {
  it('LaserArenaRanking : lignes et export CSV', () => {
    render(<LaserArenaRanking competition={competition} rankings={[row]} />);
    expect(screen.getByRole('button', { name: 'teamManager.export_csv' })).toBeInTheDocument();
    expect(screen.getByText('1.50')).toBeInTheDocument();
  });

  it('FieTeamRanking : indice et export fédéral', () => {
    const onExportFederal = vi.fn();
    render(
      <FieTeamRanking
        competition={competition}
        rankings={[row]}
        finalRows={[{ rank: 1, team }]}
        withdrawn={{}}
        onExportFederal={onExportFederal}
      />
    );
    expect(screen.getByText('+2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'results.export_fff' }));
    expect(onExportFederal).toHaveBeenCalledWith('fff');
  });

  it('FinalRankingSection : rang et mention provisoire', () => {
    render(<FinalRankingSection finalRows={[{ rank: 3, team }]} provisional />);
    expect(screen.getByTestId('team-final-ranking')).toHaveTextContent('3Lyon');
    expect(screen.getByText('teamManager.final_ranking_provisional')).toBeInTheDocument();
  });

  it('WithdrawnTeamsList : exclues seulement', () => {
    render(
      <WithdrawnTeamsList
        withdrawn={
          {
            tA: { teamId: 'tA', reason: 'exclusion' },
            tB: { teamId: 'tB', reason: 'abandon' },
          } as never
        }
        teamName={id => id}
      />
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('teams.statusExcluded')).toBeInTheDocument();
  });
});
