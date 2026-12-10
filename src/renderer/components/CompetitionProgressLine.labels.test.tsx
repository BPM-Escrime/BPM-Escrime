// @vitest-environment jsdom
/**
 * Libellés de la carte d'accueil (#2533, docs/adr/0062) : chaque phase affiche son texte, et les
 * six clés existent dans les dix langues.
 */
import '@testing-library/jest-dom';
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import { CompetitionProgressLine } from './CompetitionProgressLine';

vi.mock('../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${Object.values(opts).join(' ')}` : key,
  }),
}));

afterEach(cleanup);

const row = (phase: object) =>
  ({
    competitionId: 'c',
    phase,
    matchesEntered: null,
    matchesTotal: null,
  }) as never;

describe('libellés par phase', () => {
  it.each([
    [{ kind: 'not_started' }, 'competitionList.progress_not_started'],
    [{ kind: 'check_in' }, 'phases.checkin'],
    [{ kind: 'pools', round: 2 }, 'competitionList.progress_pools_round 2'],
    [{ kind: 'tableau', tableauSize: 16 }, 'competitionList.progress_tableau_size 16'],
    [{ kind: 'placement' }, 'phases.ranking'],
    [{ kind: 'finished' }, 'competitionList.progress_finished'],
  ])('%j affiche son libellé', (phase, label) => {
    render(<CompetitionProgressLine progress={row(phase)} />);
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});

describe('clés des dix langues', () => {
  const dir = path.resolve(__dirname, '../locales');
  const keys = [
    'progress_not_started',
    'progress_finished',
    'progress_pools_round',
    'progress_tableau_size',
    'progress_count',
    'progress_bar_aria',
  ];
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
    it(`${file} : six clés d'avancement`, () => {
      const json = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
      for (const k of keys) expect(json.competitionList[k], k).toBeTruthy();
    });
  }
});
