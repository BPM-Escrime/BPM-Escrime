// @vitest-environment jsdom
/**
 * Tests de rendu des blocs de la préparation des poules (#2200)
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { Fencer, Pool } from '../../../shared/types';
import { PrepBoutBadge } from './PrepBoutBadge';
import { PrepConflictSummary } from './PrepConflictSummary';
import { PrepFencerRow } from './PrepFencerRow';
import { PrepFooter } from './PrepFooter';
import { PrepFrozenBanner } from './PrepFrozenBanner';
import { PrepPoolCard } from './PrepPoolCard';
import { PrepPoolCountControls } from './PrepPoolCountControls';
import { PrepPoolReferees } from './PrepPoolReferees';
import { PrepSeparationCriteria } from './PrepSeparationCriteria';

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const fencer = {
  id: 'f1',
  firstName: 'Jean',
  lastName: 'Dupont',
  club: 'Club Lyon',
  ranking: 3,
} as Fencer;
const other = { id: 'f2', firstName: 'Anne', lastName: 'Martin', club: 'Paris' } as Fencer;
const pool = { id: 'p1', number: 1, fencers: [fencer, other], referees: [] } as unknown as Pool;

const rowProps = {
  fencer,
  fencerIndex: 0,
  fencerCount: 1,
  poolIndex: 0,
  locked: false,
  namesSwapped: false,
  clubConflicts: new Map<string, number>(),
  primaryKey: 'byClub' as const,
  primaryConflicts: new Map<string, number>(),
  draggedFencer: null,
  dropTarget: null,
  setDropTarget: vi.fn(),
  onDragStart: vi.fn(),
  onDragEnd: vi.fn(),
  onDrop: vi.fn(),
  fencerDisplay: undefined,
  positionOf: undefined,
};

describe('blocs de la préparation des poules (#2200)', () => {
  it('PrepFrozenBanner : bouton « Repréparer » si modifiable', () => {
    const onReprepare = vi.fn();
    render(
      <PrepFrozenBanner
        frozen={{ editable: true, onReprepare }}
        count={2}
        launchedSizes={[5, 6]}
        minFencersPerPool={5}
        maxFencersPerPool={7}
        settingsUnknown
      />
    );
    expect(screen.getByText('pools.prep_settings_unknown')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('pool-prep-reprepare'));
    expect(onReprepare).toHaveBeenCalled();
  });

  it('PrepPoolCountControls : nombre de poules et bornes', () => {
    const onPoolCountChange = vi.fn();
    render(
      <PrepPoolCountControls
        fencerCount={12}
        poolCount={2}
        suggestedPoolCount={2}
        minFencersPerPool={5}
        maxFencersPerPool={7}
        sizeBounds={{ min: 3, max: 64 }}
        onPoolCountChange={onPoolCountChange}
        onMinChange={vi.fn()}
        onMaxChange={vi.fn()}
      />
    );
    fireEvent.click(screen.getByLabelText('actions.increase'));
    expect(onPoolCountChange).toHaveBeenCalledWith(3);
    expect(screen.getByLabelText('pools.prep_min')).toHaveValue(5);
    expect(screen.getByLabelText('pools.prep_max')).toHaveValue(7);
  });

  it('PrepSeparationCriteria : activation d’un critère', () => {
    const onChange = vi.fn();
    render(
      <PrepSeparationCriteria
        separationCriteria={[{ key: 'byClub', label: 'Club', enabled: true }]}
        locked={false}
        byRank={false}
        onChange={onChange}
      />
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onChange).toHaveBeenCalledWith([{ key: 'byClub', label: 'Club', enabled: false }]);
  });

  it('PrepConflictSummary : échange proposé', () => {
    const onOptimize = vi.fn();
    render(
      <PrepConflictSummary
        conflictSummary={[{ key: 'byClub', current: 2, min: 0 }]}
        locked={false}
        canOptimize
        onOptimize={onOptimize}
      />
    );
    fireEvent.click(screen.getByText('pools.prep_optimize'));
    expect(onOptimize).toHaveBeenCalled();
  });

  it('PrepBoutBadge : table retenue pour des coéquipiers', () => {
    const fencers = [1, 2, 3, 4, 5, 6, 7].map(
      n => ({ id: `f${n}`, club: n <= 3 ? 'A' : `C${n}` }) as Fencer
    );
    render(<PrepBoutBadge pool={{ ...pool, fencers }} criteria={['byClub']} boutOrderMode="fie" />);
    expect(screen.getByTestId('pool-bout-table')).toBeInTheDocument();
  });

  it('PrepPoolReferees : ouverture du choix', () => {
    const onOpen = vi.fn();
    render(
      <PrepPoolReferees
        pool={pool}
        stripCount={1}
        canAssign
        onOpen={onOpen}
        refereeWarning={() => undefined}
      />
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onOpen).toHaveBeenCalled();
  });

  it('PrepFencerRow : position, nom, rang et club raccourci', () => {
    const { container } = render(<PrepFencerRow {...rowProps} />);
    expect(screen.getByText('Jean D.')).toBeInTheDocument();
    expect(screen.getByText('#3')).toBeInTheDocument();
    expect(screen.getByText('Lyon')).toBeInTheDocument();
    expect(container.querySelector('.pool-prep-position')).toHaveTextContent('1');
  });

  it('PrepPoolCard : titre, effectif et tireurs', () => {
    const { container } = render(
      <PrepPoolCard
        pool={pool}
        poolIndex={0}
        pools={[pool]}
        separationCriteria={[]}
        minFencersPerPool={5}
        maxFencersPerPool={7}
        locked={false}
        frozen={false}
        expertMode={false}
        stripRefereeEditable
        competitionId={undefined}
        prepStrips={{
          prepared: [],
          changeStrip: vi.fn(),
          changeCount: vi.fn(),
          duplicated: () => false,
          options: [],
          launched: () => [pool],
        }}
        refereeWarning={() => undefined}
        onOpenReferees={vi.fn()}
        customMatchOrder={undefined}
        boutOrderMode="fie"
        namesSwapped={false}
        draggedFencer={null}
        setDraggedFencer={vi.fn()}
        dropTarget={null}
        setDropTarget={vi.fn()}
        onDragStartFencer={vi.fn()}
        onDragOver={vi.fn()}
        onDrop={vi.fn()}
        fencerDisplay={undefined}
        positionOf={undefined}
      />
    );
    expect(screen.getByText('pools.prep_pool_n')).toBeInTheDocument();
    expect(screen.getByText('pools.prep_unique')).toBeInTheDocument();
    expect(container.querySelector('.pool-prep-count-badge')).toHaveTextContent('2');
    expect(screen.getByText('Jean D.')).toBeInTheDocument();
  });

  it('PrepFooter : lancement et annulation de la repréparation', () => {
    const onLaunch = vi.fn();
    const onCancel = vi.fn();
    render(
      <PrepFooter
        locked={false}
        canRestore={false}
        timeSinceLastChange={0}
        onRestore={vi.fn()}
        onCancelReprepare={onCancel}
        showLaunch
        onLaunch={onLaunch}
        launchDisabled={false}
        launchDisabledReason=""
        launchLabel="Lancer"
      />
    );
    fireEvent.click(screen.getByText('Lancer →'));
    fireEvent.click(screen.getByTestId('pool-prep-reprepare-cancel'));
    expect(onLaunch).toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();
  });
});
