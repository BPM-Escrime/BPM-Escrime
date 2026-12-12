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

describe('usePoolStripChange – poule dédoublée (docs/adr/0072 §4)', () => {
  const split = [
    {
      id: 'p1',
      number: 1,
      strip: 4,
      strips: [4, 5],
      matches: [
        { id: 'm1', number: 1, strip: 4 },
        { id: 'm2', number: 2, strip: 5 },
      ],
    } as unknown as Pool,
  ];

  it('même nombre de pistes, consécutives à partir de la piste choisie ; pas de retrait', async () => {
    const assign = vi.fn().mockResolvedValue('recorded');
    await usePoolStripChange(split, vi.fn(), assign)('p1', 7);
    expect(assign).toHaveBeenCalledWith({ pools: [{ poolId: 'p1', strips: [7, 8] }] });
    assign.mockClear();
    await usePoolStripChange(split, vi.fn(), assign)('p1', undefined);
    expect(assign).not.toHaveBeenCalled();
  });

  it('hors moteur : les matchs suivent leur série', async () => {
    let next: Pool[] = [];
    const setPools = vi.fn((f: (p: Pool[]) => Pool[]) => (next = f(split)));
    await usePoolStripChange(split, setPools as never, vi.fn().mockResolvedValue('local'))('p1', 7);
    expect(next[0].strips).toEqual([7, 8]);
    expect(next[0].matches.map(m => m.strip)).toEqual([7, 8]);
  });
});
