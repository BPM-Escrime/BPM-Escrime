// @vitest-environment jsdom
/**
 * Carte d'une poule (docs/adr/0079 §9, docs/adr/0064) : le début annoncé reçu de l'épreuve va à
 * la feuille de la poule, qui l'imprime et le compte dans son empreinte (pastille « à réimprimer »).
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import CompetitionPoolCard, { type CompetitionPoolCardProps } from './CompetitionPoolCard';

const seen = vi.hoisted(() => ({ props: [] as Array<Record<string, unknown>> }));
vi.mock('../PoolView', () => ({
  default: (props: Record<string, unknown>) => {
    seen.props.push(props);
    return <div data-testid="pool-view" />;
  },
}));
vi.mock('../../api/remoteApi', () => ({ useRemoteApi: () => ({}) }));

describe('CompetitionPoolCard', () => {
  it('passe le début annoncé et le suivi d’impression à la feuille de la poule', async () => {
    const printTracking = { schedule: null };
    const at = new Date(Date.UTC(2026, 11, 12, 9, 30)).toISOString();
    const props = {
      pool: { id: 'p1', number: 1, fencers: [], matches: [] },
      poolIndex: 0,
      poolCardSize: 'medium',
      printTracking,
      announcedStart: at,
    } as unknown as CompetitionPoolCardProps;
    render(<CompetitionPoolCard {...props} />);
    await screen.findByTestId('pool-view');
    expect(seen.props[seen.props.length - 1]).toMatchObject({ announcedStart: at, printTracking });
  });
});
