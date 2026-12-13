// @vitest-environment jsdom
/**
 * Avancement de l'accueil (docs/adr/0062 §3, #2533) : une seule requête
 * `listCompetitionProgress` pour toutes les cartes, pas une par carte.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, cleanup } from '@testing-library/react';
import CompetitionList from './CompetitionList';
import { BpmClientProvider } from '../api/BpmClientContext';
import type { BpmClient } from '../../shared/api/client';
import { Category, Competition, Gender, Weapon } from '../../shared/types';

vi.mock('../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));
vi.mock('./ConfirmDialog', () => ({ useConfirm: () => ({ confirm: vi.fn(async () => true) }) }));

afterEach(cleanup);

const comp = (id: string, title: string) =>
  ({
    id,
    title,
    date: '2026-01-01',
    weapon: Weapon.EPEE,
    category: Category.SENIOR,
    gender: Gender.MALE,
    status: 'draft',
    fencers: [],
    color: '#3B5BDB',
  }) as unknown as Competition;

describe('CompetitionList (avancement, ADR-0062 §3)', () => {
  it('une seule requête listCompetitionProgress pour trois cartes', async () => {
    const query = vi.fn(async (name: string) =>
      name === 'listCompetitionProgress'
        ? ['c1', 'c2', 'c3'].map(competitionId => ({
            competitionId,
            phase: { kind: 'pools', round: 1 },
            matchesEntered: 1,
            matchesTotal: 4,
          }))
        : []
    );
    const client = {
      query,
      call: vi.fn(async () => undefined),
      subscribe: vi.fn(() => () => {}),
    } as unknown as BpmClient;

    render(
      <BpmClientProvider client={client}>
        <CompetitionList
          competitions={[comp('c1', 'Alpha'), comp('c2', 'Bravo'), comp('c3', 'Charlie')]}
          isLoading={false}
          onSelect={() => {}}
          onDelete={() => {}}
          onNewCompetition={() => {}}
        />
      </BpmClientProvider>
    );
    await act(async () => {});

    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(3);
    const progressCalls = query.mock.calls.filter(([name]) => name === 'listCompetitionProgress');
    expect(progressCalls).toEqual([['listCompetitionProgress', {}]]);
    expect(screen.getAllByRole('progressbar')).toHaveLength(3);
  });
});
