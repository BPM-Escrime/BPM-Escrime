// @vitest-environment jsdom
/** Rendu des blocs extraits de RefereeManager (#2200) */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { Gender, type Competition, type Match, type Referee } from '../../../shared/types';
import { RefereeForm } from './RefereeForm';
import { RefereeImportBar } from './RefereeImportBar';
import { RefereeTable } from './RefereeTable';
import { RefereeStatsTab } from './RefereeStatsTab';
import { RefereeHistoryTab } from './RefereeHistoryTab';
import { RotationConfigPanel } from './RotationConfigPanel';
import { ShortageReport } from './ShortageReport';
import { RotationReport } from './RotationReport';
import { AvailableReferees } from './AvailableReferees';
import { MatchAssignmentList } from './MatchAssignmentList';

vi.mock('../../hooks/useTranslation', () => import('../../testUtils/i18nMock'));
vi.mock('../MatchRefereeRoles', () => ({ default: () => null }));

const referee = {
  id: 'r1',
  ref: 1,
  firstName: 'Jean',
  lastName: 'Arbitre',
  gender: Gender.MALE,
  nationality: 'FRA',
  status: 'available',
} as Referee;
const match = {
  id: 'm1',
  fencerA: { firstName: 'Ana', lastName: 'DUPONT' },
  fencerB: { firstName: 'Léo', lastName: 'MARTIN' },
} as unknown as Match;

describe('blocs de RefereeManager (#2200)', () => {
  it('RefereeForm : saisie et validation', () => {
    const setNewReferee = vi.fn();
    const submit = vi.fn();
    const value = { name: '', club: '', license: '', category: '', nationality: 'FRA' };
    const { container } = render(
      <RefereeForm
        newReferee={value}
        setNewReferee={setNewReferee}
        editingId={null}
        addError="erreur"
        submitReferee={submit}
        cancelEdit={vi.fn()}
      />
    );
    const input = container.querySelector('input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Paul' } });
    expect(setNewReferee).toHaveBeenCalledWith({ ...value, name: 'Paul' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(submit).toHaveBeenCalled();
    expect(screen.getByText('erreur')).toBeInTheDocument();
  });

  it('RefereeImportBar : pointage global', () => {
    const checkAll = vi.fn();
    render(
      <RefereeImportBar
        referees={[referee]}
        fileInputRef={React.createRef<HTMLInputElement>()}
        handleImportFile={vi.fn()}
        handleExportFile={vi.fn()}
        uncheckedReferees={[referee]}
        checkInAllReferees={checkAll}
        importStatus={null}
      />
    );
    fireEvent.click(screen.getByText(/check_in_all|pointer/i));
    expect(checkAll).toHaveBeenCalled();
  });

  it('RefereeTable : une ligne par arbitre, suppression transmise', () => {
    const remove = vi.fn();
    const { container } = render(
      <RefereeTable
        referees={[referee]}
        matches={[]}
        absences={{}}
        busyElsewhere={{}}
        toggleRefereeCheckin={vi.fn()}
        startEdit={vi.fn()}
        deleteReferee={remove}
      />
    );
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1);
    const buttons = container.querySelectorAll('button');
    fireEvent.click(buttons[buttons.length - 1]);
    expect(remove).toHaveBeenCalledWith(referee);
  });

  it('RefereeStatsTab : ligne et total', () => {
    const { container } = render(
      <RefereeStatsTab
        matchStats={[
          {
            refereeId: 'r1',
            refereeName: 'Jean Arbitre',
            poolMatches: 2,
            tableauMatches: 1,
            totalMatches: 3,
            pendingMatches: 0,
          },
        ]}
      />
    );
    expect(screen.getByText('Jean Arbitre')).toBeInTheDocument();
    expect(container.querySelector('tfoot .referee-stats-total, tfoot tr')).toHaveTextContent('3');
  });

  it('RefereeHistoryTab : actualisation', () => {
    const load = vi.fn();
    const { container } = render(<RefereeHistoryTab historyRows={[]} loadHistory={load} />);
    fireEvent.click(container.querySelector('button') as HTMLButtonElement);
    expect(load).toHaveBeenCalled();
  });

  it('RotationConfigPanel : réglage enregistré', () => {
    const save = vi.fn();
    render(
      <RotationConfigPanel
        config={{
          maxConsecutiveMatches: 3,
          minRestTimeMinutes: 15,
          avoidSameClub: true,
          balanceAssignment: true,
        }}
        setConfig={vi.fn()}
        neutrality={{ club: true, nationality: false, region: false }}
        setNeutrality={vi.fn()}
        saveRefereeing={save}
      />
    );
    fireEvent.click(screen.getAllByRole('checkbox')[1]);
    expect(save).toHaveBeenCalledWith({ neutrality: { nationality: true } });
  });

  it('ShortageReport : alerte par manque, rien sans calcul', () => {
    const { container, rerender } = render(
      <ShortageReport shortages={null} pendingMatches={[match]} />
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <ShortageReport
        shortages={[
          { slots: [{ kind: 'pool', number: 1 }], missing: 1, compatible: [], conflicts: [] },
        ]}
        pendingMatches={[match]}
      />
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('RotationReport : ligne par arbitre', () => {
    render(
      <RotationReport
        rotationReport={[
          {
            refereeName: 'Jean Arbitre',
            refereeId: 'r1',
            matchesAssigned: 2,
            consecutiveMatches: 1,
            fatigueScore: 85,
            restViolations: 0,
            conflicts: 0,
            needsRest: true,
          },
        ]}
      />
    );
    expect(screen.getByText('85%')).toBeInTheDocument();
  });

  it('AvailableReferees : carte et compteurs', () => {
    const stats = vi.fn(() => ({ todayMatches: 1, totalMatches: 2 }));
    render(
      <AvailableReferees
        referees={[referee]}
        matches={[]}
        absences={{}}
        busyElsewhere={{}}
        getRefereeStats={stats as never}
      />
    );
    expect(screen.getByText('Jean Arbitre')).toBeInTheDocument();
    expect(stats).toHaveBeenCalledWith('r1');
  });

  it('MatchAssignmentList : choix et déverrouillage', () => {
    const assign = vi.fn();
    const unlock = vi.fn();
    render(
      <MatchAssignmentList
        competition={{ id: 'c1' } as Competition}
        pools={[]}
        referees={[referee]}
        pendingMatches={[match]}
        assignments={new Map()}
        getConflictWarning={() => null}
        lockedMatchIds={new Set(['m1'])}
        unlockMatch={unlock}
        handleManualAssign={assign}
      />
    );
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'r1' } });
    expect(assign).toHaveBeenCalledWith('m1', 'r1');
    fireEvent.click(screen.getByRole('button'));
    expect(unlock).toHaveBeenCalledWith('m1');
  });
});
