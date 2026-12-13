// @vitest-environment jsdom
/**
 * Tests de composant - PoolRankingView : rang affiché des exclus (#1440)
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PoolRankingView from './PoolRankingView';
import { TranslationProvider } from '../contexts/TranslationContext';
import { FencerStatus, Pool, PoolRanking, Weapon } from '../../shared/types';
import type { RankingOriginLine } from '../../shared/domain/ranking/rankingOrigin';

const printRankingHTML = vi.fn().mockResolvedValue(undefined);
vi.mock('../../shared/utils/pdfExport', () => ({
  printRankingHTML: (...args: unknown[]) => printRankingHTML(...args),
}));

const row = (
  id: string,
  rank: number,
  status: FencerStatus,
  exclusionReason?: 'black_card'
): PoolRanking =>
  ({
    fencer: {
      id,
      lastName: `NOM${id}`,
      firstName: 'Prénom',
      status,
      exclusionReason,
    },
    rank,
    victories: 0,
    defeats: 0,
    ratio: 0,
    touchesScored: 0,
    touchesReceived: 0,
    index: 0,
  }) as unknown as PoolRanking;

describe('PoolRankingView – exclusions (#1440)', () => {
  it('carton noir → rang « - » + icône ; exclusion simple → DNF', () => {
    const ranking = [
      row('1', 1, FencerStatus.QUALIFIED),
      row('2', 2, FencerStatus.EXCLUDED, 'black_card'),
      row('3', 3, FencerStatus.EXCLUDED),
    ];
    const { container } = render(
      <TranslationProvider>
        <PoolRankingView pools={[]} weapon={Weapon.EPEE} ranking={ranking} />
      </TranslationProvider>
    );
    const rows = [...container.querySelectorAll('tbody tr')];
    const rowOf = (name: string) => rows.find(r => r.textContent?.includes(name))!;
    expect(rowOf('NOM2').querySelector('td')?.textContent?.trim()).toBe('-');
    expect(rowOf('NOM2').querySelector('.card-icon-black')).not.toBeNull();
    expect(rowOf('NOM3').querySelector('td')?.textContent?.trim()).toBe('DNF');
    expect(rowOf('NOM3').querySelector('.card-icon-black')).toBeNull();
    expect(screen.getByText('NOM1').closest('tr')?.querySelector('td')?.textContent?.trim()).toBe(
      '1'
    );
  });
});

describe('PoolRankingView – indice', () => {
  it('un seul signe : +18, +0, -21 (rejeu des Titans, « ++18 » affiché)', () => {
    const ranking = [
      { ...row('1', 1, FencerStatus.QUALIFIED), index: 18 },
      { ...row('2', 2, FencerStatus.QUALIFIED), index: 0 },
      { ...row('3', 3, FencerStatus.QUALIFIED), index: -21 },
    ] as PoolRanking[];
    const { container } = render(
      <TranslationProvider>
        <PoolRankingView pools={[]} weapon={Weapon.FOIL} ranking={ranking} />
      </TranslationProvider>
    );
    const cells = [
      ...container.querySelectorAll('td.ranking-index--positive, td.ranking-index--negative'),
    ].map(td => td.textContent?.trim());
    expect(cells).toEqual(['+18', '+0', '-21']);
  });
});

describe('PoolRankingView – « Recalculer » sur tous les tours (#2735)', () => {
  it('classement général fourni par computeRanking (cumul, éliminés des tours précédents)', () => {
    const overall = [row('9', 1, FencerStatus.QUALIFIED), row('8', 2, FencerStatus.ELIMINATED)];
    const computeRanking = vi.fn(() => overall);
    const onRankingChange = vi.fn();
    const pools = [{ id: 'p', fencers: [], matches: [] } as unknown as Pool];
    const { container } = render(
      <TranslationProvider>
        <PoolRankingView
          pools={pools}
          weapon={Weapon.EPEE}
          computeRanking={computeRanking}
          onRankingChange={onRankingChange}
        />
      </TranslationProvider>
    );
    // Sans classement fourni : le calcul de l'épreuve, pas les poules affichées seules
    expect(screen.getByText('NOM8')).toBeInTheDocument();
    fireEvent.click(container.querySelector('.is-22b62c')!);
    expect(onRankingChange).toHaveBeenCalledWith(overall);
  });
});

describe('PoolRankingView – origine du classement (#2746)', () => {
  const origin: RankingOriginLine[] = [
    { kind: 'pools', round: 2, rounds: 2, cumulative: true, places: true, criteria: 'standard' },
  ];

  it('encadré sous le tableau et origine transmise à l’impression', async () => {
    render(
      <TranslationProvider>
        <PoolRankingView
          pools={[]}
          weapon={Weapon.EPEE}
          ranking={[row('1', 1, FencerStatus.QUALIFIED)]}
          origin={origin}
        />
      </TranslationProvider>
    );
    expect(screen.getByTestId('ranking-origin').textContent).toContain(
      'Classement sur le cumul des tours 1 à 2 de poules'
    );
    fireEvent.click(screen.getByLabelText('Imprimer'));
    await waitFor(() => expect(printRankingHTML).toHaveBeenCalled());
    expect(printRankingHTML.mock.calls[0][7]).toBe(origin);
  });

  it('classement initial (sans poules) : ni encadré ni origine imprimée', async () => {
    printRankingHTML.mockClear();
    render(
      <TranslationProvider>
        <PoolRankingView
          pools={[]}
          weapon={Weapon.EPEE}
          ranking={[row('1', 1, FencerStatus.QUALIFIED)]}
          origin={origin}
          isInitialRanking
        />
      </TranslationProvider>
    );
    expect(screen.queryByTestId('ranking-origin')).toBeNull();
    fireEvent.click(screen.getByLabelText('Imprimer'));
    await waitFor(() => expect(printRankingHTML).toHaveBeenCalled());
    expect(printRankingHTML.mock.calls[0][7]).toBeUndefined();
  });
});
