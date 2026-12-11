/**
 * Piste d'une poule lancée (docs/adr/0066 §2) : écrite par le moteur (assignMatches), même depuis
 * la vue figée de la préparation ; l'écran ne la pose lui-même que hors moteur (« local »).
 */
import { describe, it, expect, vi } from 'vitest';
import type { Pool } from '../../shared/types';
import { usePoolStripChange } from './usePoolStripChange';

const pools = [{ id: 'p1', number: 1, strip: 1 } as unknown as Pool];

describe('usePoolStripChange', () => {
  it('piste envoyée à assignMatches ; écran non modifié par anticipation', async () => {
    const assign = vi.fn().mockResolvedValue('recorded');
    const setPools = vi.fn();
    await usePoolStripChange(pools, setPools, assign)('p1', 4);
    expect(assign).toHaveBeenCalledWith({ pools: [{ poolId: 'p1', strip: 4 }] });
    expect(setPools).not.toHaveBeenCalled();
  });

  it('piste retirée : null au moteur', async () => {
    const assign = vi.fn().mockResolvedValue('recorded');
    await usePoolStripChange(pools, vi.fn(), assign)('p1', undefined);
    expect(assign).toHaveBeenCalledWith({ pools: [{ poolId: 'p1', strip: null }] });
  });

  it('refus du moteur : rien à l’écran', async () => {
    const setPools = vi.fn();
    await usePoolStripChange(pools, setPools, vi.fn().mockResolvedValue('refused'))('p1', 4);
    expect(setPools).not.toHaveBeenCalled();
  });

  it('hors moteur (« local ») : écran seul', async () => {
    const setPools = vi.fn();
    await usePoolStripChange(pools, setPools, vi.fn().mockResolvedValue('local'))('p1', 4);
    expect(setPools).toHaveBeenCalledTimes(1);
  });
});
