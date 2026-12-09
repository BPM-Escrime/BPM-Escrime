// @vitest-environment jsdom
/**
 * BPM - Escrime - Tour Quest : la feuille de poule du Tour Quest est suivie comme les autres
 * feuilles de poule (docs/adr/0064, docs/adr/0005 « partout ou nulle part ») : le suivi des
 * impressions de l'épreuve est transmis à la poule affichée.
 * Licensed under GPL-3.0
 */
import '@testing-library/jest-dom';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Weapon } from '../../shared/types';
import type { Fencer } from '../../shared/types';
import type { PrintTracking } from '../hooks/usePrintTracking';

vi.mock('../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

const { seen } = vi.hoisted(() => ({ seen: [] as unknown[] }));
vi.mock('./PoolView', () => ({
  default: (props: { printTracking?: unknown }) => {
    seen.push(props.printTracking);
    return <div data-testid="pool-view" />;
  },
}));

import QuestPhaseView from './QuestPhaseView';

const fencer = (id: string): Fencer =>
  ({ id, firstName: id, lastName: id.toUpperCase(), ref: 0 }) as unknown as Fencer;

describe('Tour Quest : suivi des impressions (docs/adr/0064)', () => {
  it('la poule du Tour Quest reçoit le suivi des impressions de l’épreuve', () => {
    const tracking = { index: new Map(), record: vi.fn() } as unknown as PrintTracking;
    render(
      <QuestPhaseView
        fencers={['a', 'b', 'c', 'd'].map(fencer)}
        questConfig={{ fightsPerFencer: 2 } as never}
        competitionWeapon={Weapon.LASER}
        maxScore={25}
        onQuestComplete={vi.fn()}
        printTracking={tracking}
      />
    );
    fireEvent.click(screen.getByText('questPhase.generate'));
    fireEvent.click(screen.getByText('questPhase.launch'));
    expect(screen.getByTestId('pool-view')).toBeInTheDocument();
    expect(seen[seen.length - 1]).toBe(tracking);
  });
});
