// @vitest-environment jsdom
/**
 * Panneau du tableau provisoire (#1966, docs/adr/0126) : demande, rangs, exempts, alerte,
 * impression vierge.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { estimateFromRounds, skeletonView } from '../../../shared/domain/tableau/tableauSkeleton';
import TableauSkeletonPanel from './TableauSkeletonPanel';

const call = vi.fn(async () => ({}));
const query = vi.fn();
const print = vi.fn(async () => undefined);
vi.mock('../../api/BpmClientContext', () => ({
  useBpmClient: () => ({ call, query, subscribe: () => () => undefined }),
}));
vi.mock('../../platform/PlatformContext', () => ({ usePlatform: () => ({ print }) }));
vi.mock('../Toast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (k: string, p?: Record<string, unknown>) => (p?.n ? `${k} ${p.n}` : k),
  }),
}));

const view = (checkedIn: number, size: number) =>
  skeletonView(
    estimateFromRounds({
      checkedIn,
      withdrawn: 0,
      rules: [{ mode: 'percentage', percentage: 80 }],
    }),
    size
  );
const mount = () => render(<TableauSkeletonPanel competitionId="c1" competitionTitle="Open" />);

beforeEach(() => vi.clearAllMocks());

describe('TableauSkeletonPanel', () => {
  it('sans demande : un seul bouton, qui crée le squelette', async () => {
    query.mockResolvedValue({ state: null });
    mount();
    fireEvent.click(await screen.findByText('tableauSkeleton.prepare'));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('createTableauSkeleton', { competitionId: 'c1' })
    );
    expect(screen.queryByTestId('tableau-skeleton')).toBeNull();
  });

  it('rangs sans noms, exempts, impression vierge, suppression', async () => {
    query.mockResolvedValue({ state: { tableauSkeleton: view(34, 32) } });
    mount();
    const panel = await screen.findByTestId('tableau-skeleton');
    // Replié : les poules restent à l'écran
    expect(panel.querySelector('details')?.open).toBe(false);
    expect(screen.getAllByRole('listitem')).toHaveLength(16);
    expect(screen.getAllByRole('listitem')[0].textContent).toContain('tableauSkeleton.rank 1');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getByText('tableauSkeleton.print'));
    const html = (print.mock.calls[0] as unknown as string[])[0];
    expect(html).toContain('tableauSkeleton.rank 16');
    expect(html).toContain('tableauSkeleton.bye');
    fireEvent.click(screen.getByText('tableauSkeleton.delete'));
    expect(call).toHaveBeenCalledWith('deleteTableauSkeleton', { competitionId: 'c1' });
  });

  it('exempts possibles, taille incertaine, recalcul sur demande', async () => {
    query.mockResolvedValue({ state: { tableauSkeleton: view(21, 32) } });
    mount();
    await screen.findByTestId('tableau-skeleton');
    expect(screen.getByRole('status').textContent).toBe('tableauSkeleton.uncertain');
    const rows = screen.getAllByRole('listitem').map(li => li.textContent ?? '');
    expect(rows.some(r => /tableauSkeleton\.bye_possible/.test(r))).toBe(true);
    expect(rows.some(r => /tableauSkeleton\.bye(?!_)/.test(r))).toBe(true);
    expect(screen.queryByText('tableauSkeleton.update')).toBeNull();
  });

  it('bouton de recalcul quand la taille attendue diffère', async () => {
    query.mockResolvedValue({ state: { tableauSkeleton: view(16, 32) } });
    mount();
    fireEvent.click(await screen.findByText('tableauSkeleton.update'));
    expect(call).toHaveBeenCalledWith('createTableauSkeleton', { competitionId: 'c1' });
  });

  it('effectif qui ne tient plus dans la taille figée : alerte, rien n’est recalculé seul', async () => {
    query.mockResolvedValue({ state: { tableauSkeleton: view(16, 32) } });
    mount();
    expect((await screen.findByRole('alert')).textContent).toBe('tableauSkeleton.mismatch');
    expect(screen.getAllByRole('listitem')).toHaveLength(16);
    expect(call).not.toHaveBeenCalled();
  });
});
