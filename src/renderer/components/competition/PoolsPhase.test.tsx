// @vitest-environment jsdom
/**
 * Phase Poules : barre des vagues d'un tour en vagues (docs/adr/0043, lot F4a), y compris hors
 * du mode spécial rapières ; absente d'un tour ordinaire. Champ « Poule (P3…) » : raccourci,
 * poule affichée, saisie du prochain match demandée, messages.
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Weapon } from '../../../shared/types';
import type { Pool } from '../../../shared/types';
import { waveMatchOrder } from '../../../shared/domain/pools/waves';
import { parsePoolCode } from './usePoolCodeSearch';
import type { PoolOpenNext } from '../pool/poolViewTypes';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, o?: Record<string, unknown>) => (o ? `${k}:${Object.values(o).join(',')}` : k),
  }),
}));

import PoolsPhase from './PoolsPhase';

const fencers = ['a', 'b', 'c', 'd'].map(id => ({ id, lastName: id, status: 'checked_in' }));
const pool = {
  id: 'p1',
  number: 1,
  fencers,
  matches: waveMatchOrder(fencers as never).map(([a, b], i) => ({
    id: `m${i}`,
    number: i + 1,
    fencerA: fencers[a - 1],
    fencerB: fencers[b - 1],
    status: 'not_started',
  })),
} as unknown as Pool;

const props = (over: Record<string, unknown> = {}) =>
  ({
    poolRoundSelector: null,
    historyPools: null,
    pools: [pool],
    weapon: Weapon.EPEE,
    competitionId: 'c1',
    competitionTitle: 'Vagues',
    tieBreakByVictory: false,
    poolMaxScore: 5,
    isLaserSabre: false,
    onBackToCheckin: vi.fn(),
    renderPoolCard: () => <div data-testid="pool-card" />,
    isTeamEntry: false,
    isWaves: true,
    launchedWave: 0,
    wavesEnded: false,
    onLaunchWave: vi.fn(),
    onEndWaves: vi.fn(),
    onResumeWaves: vi.fn(),
    onPrintWaveSheets: vi.fn(),
    onPrintWaveRange: vi.fn(),
    poolCardSize: 'Normal',
    onPoolCardSizeChange: vi.fn(),
    poolsViewMode: 'grid',
    onPoolsViewModeChange: vi.fn(),
    singlePoolIndex: 0,
    setSinglePoolIndex: vi.fn(),
    onPrint: vi.fn(),
    ...over,
  }) as React.ComponentProps<typeof PoolsPhase>;

describe('barre des vagues d’un tour en vagues (docs/adr/0043)', () => {
  it('tour en vagues hors mode rapières : barre affichée, vague lancée au clic', () => {
    const onLaunchWave = vi.fn();
    render(<PoolsPhase {...props({ onLaunchWave })} />);
    expect(screen.getByRole('region', { name: 'poolWaves.waves' })).toBeInTheDocument();
    fireEvent.click(screen.getByText('poolWaves.launch_wave:1'));
    expect(onLaunchWave).toHaveBeenCalledWith(1);
  });

  it('vague lancée : suivante bloquée tant que la vague n’est pas saisie ; arrêt proposé', () => {
    const onEndWaves = vi.fn();
    render(<PoolsPhase {...props({ launchedWave: 1, onEndWaves })} />);
    expect(screen.getByText('poolWaves.launch_wave:2')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByText('poolWaves.end_waves'));
    expect(onEndWaves).toHaveBeenCalled();
  });

  it('vagues arrêtées : reprise proposée', () => {
    const onResumeWaves = vi.fn();
    render(<PoolsPhase {...props({ launchedWave: 1, wavesEnded: true, onResumeWaves })} />);
    expect(screen.getByText('poolWaves.waves_ended')).toBeInTheDocument();
    fireEvent.click(screen.getByText('poolWaves.resume_waves'));
    expect(onResumeWaves).toHaveBeenCalled();
  });

  it('tour ordinaire : pas de barre des vagues', () => {
    render(<PoolsPhase {...props({ isWaves: false })} />);
    expect(screen.queryByRole('region', { name: 'poolWaves.waves' })).toBeNull();
  });
});

describe('champ « Poule (P3…) »', () => {
  const pool2 = { ...pool, id: 'p2', number: 2 } as Pool;
  const done = {
    ...pool,
    id: 'p3',
    number: 3,
    matches: pool.matches.map(m => ({ ...m, status: 'finished' })),
  } as unknown as Pool;
  const field = () =>
    screen.getByRole('textbox', { name: 'competitionView.pool_search_label' }) as HTMLInputElement;
  const search = (value: string) => {
    fireEvent.change(field(), { target: { value } });
    fireEvent.submit(field().closest('form')!);
  };

  it('numéro saisi : « 3 », « P3 », « p 3 », « poule 3 » ; autre chose : null', () => {
    expect(['3', 'P3', 'p 3', ' poule 3 '].map(parsePoolCode)).toEqual([3, 3, 3, 3]);
    expect(['', 'Q3', 'P', '3a', 'P1234'].map(parsePoolCode)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it('Ctrl+F : focus ; grille : demande d’ouverture à la seule poule visée, puis champ rendu', () => {
    const asked: Record<string, PoolOpenNext | undefined> = {};
    const renderPoolCard = (p: Pool, _i: number, openNext?: PoolOpenNext) => {
      asked[p.id] = openNext;
      return <div key={p.id} data-testid="pool-card" />;
    };
    render(<PoolsPhase {...props({ isWaves: false, pools: [pool, pool2], renderPoolCard })} />);
    fireEvent.keyDown(document.body, { key: 'f', ctrlKey: true });
    expect(field()).toHaveFocus();
    search('p2');
    expect(asked.p2?.token).toBe(1);
    expect(asked.p1).toBeUndefined();
    field().blur();
    act(() => asked.p2!.onDone());
    expect(asked.p2).toBeUndefined();
    expect(field().value).toBe('');
    expect(field()).toHaveFocus();
  });

  it('vue « une poule » : la poule visée est affichée', () => {
    const setSinglePoolIndex = vi.fn();
    render(
      <PoolsPhase
        {...props({
          isWaves: false,
          pools: [pool, pool2],
          poolsViewMode: 'single',
          setSinglePoolIndex,
        })}
      />
    );
    search('2');
    expect(setSinglePoolIndex).toHaveBeenCalledWith(1);
  });

  it('poule inconnue, terminée ou saisie invalide : message sous le champ', () => {
    const renderPoolCard = vi.fn(() => <div data-testid="pool-card" />);
    render(<PoolsPhase {...props({ isWaves: false, pools: [pool, done], renderPoolCard })} />);
    search('P9');
    expect(screen.getByRole('status')).toHaveTextContent('competitionView.pool_code_unknown:9');
    search('P3');
    expect(screen.getByRole('status')).toHaveTextContent('competitionView.pool_code_complete:3');
    search('Q1');
    expect(screen.getByRole('status')).toHaveTextContent('competitionView.pool_code_malformed:Q1');
    expect(renderPoolCard.mock.calls.every(c => (c as unknown[])[2] === undefined)).toBe(true);
  });
});

describe('impression des feuilles de poule (docs/adr/0064)', () => {
  it('une seule boîte : barre sans argument, bouton de la carte avec sa poule ; pas d’entrée PDF', () => {
    const onPrint = vi.fn();
    const renderPoolCard = (p: Pool, _i: number, _o?: PoolOpenNext, onPrintPool?: () => void) => (
      <button key={p.id} data-testid={`card-print-${p.number}`} onClick={onPrintPool} />
    );
    const pool2 = { ...pool, id: 'p2', number: 2 } as Pool;
    render(
      <PoolsPhase {...props({ isWaves: false, pools: [pool, pool2], renderPoolCard, onPrint })} />
    );
    fireEvent.click(screen.getByTestId('pools-print'));
    expect(onPrint).toHaveBeenLastCalledWith();
    fireEvent.click(screen.getByTestId('card-print-2'));
    expect(onPrint).toHaveBeenLastCalledWith([2]);
    expect(screen.queryByRole('button', { name: /pdf/i })).toBeNull();
  });
});
