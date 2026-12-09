// @vitest-environment jsdom
/**
 * Garde-fou de rendus de la préparation des poules (#1302) : sans changement de données,
 * aucun rendu superflu sur 10 s (jeu de 200 tireurs généré à la main).
 * BPM - Escrime
 */

import '@testing-library/jest-dom';
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { Profiler } from 'react';
import { render, act } from '@testing-library/react';

vi.mock('../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('../hooks/useFocusTrap', () => ({ useFocusTrap: () => ({ current: null }) }));

import PoolPrepView from './PoolPrepView';

const NB_FENCERS = 200;

function makeFencers(): any[] {
  return Array.from({ length: NB_FENCERS }, (_, i) => ({
    id: `f${i}`,
    firstName: `Prenom${i}`,
    lastName: `Nom${i}`,
    club: `Club${i % 20}`,
    ranking: i + 1,
    status: 'CHECKED_IN',
    createdAt: new Date(0),
    updatedAt: new Date(0),
  }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function countCommits(ui: React.ReactElement) {
  let commits = 0;
  const utils = render(
    <Profiler id="guard" onRender={() => commits++}>
      {ui}
    </Profiler>
  );
  commits = 0; // on ignore le montage initial
  return { commits: () => commits, ...utils };
}

describe('garde-fou de rendus — préparation des poules (#1302)', () => {
  it('PoolPrepView : 0 rendu en 10 s', () => {
    vi.useFakeTimers();
    const r = countCommits(
      <PoolPrepView fencers={makeFencers()} maxScore={5} onPoolsConfirm={() => {}} />
    );
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(r.commits()).toBe(0);
  });
});
