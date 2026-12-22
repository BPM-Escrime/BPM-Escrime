/**
 * Inversion rouge/vert d'une piste : bouton ⇄ de la tablette (`toggle_swap`) et commande
 * `toggleArenaSwap` du poste (#2908) passent par la même fonction et diffusent l'état.
 */
import { describe, it, expect, vi } from 'vitest';
import type { Socket } from 'socket.io';
import { handleArenaControl, toggleArenaSwap, type ArenaControlContext } from './arenaControl';

function setup(swapped?: boolean) {
  const arena: { swapped?: boolean; status: string; currentMatch?: undefined } = {
    status: 'ready',
    swapped,
  };
  const broadcastArenaUpdate = vi.fn();
  const ctx = {
    getArena: (id: string) => (id === '1' ? arena : undefined),
    arenaCards: new Map(),
    arenaSuddenDeath: new Map(),
    broadcastArenaUpdate,
    logDiag: () => {},
  } as unknown as ArenaControlContext;
  return { arena, ctx, broadcastArenaUpdate };
}

describe('inversion rouge/vert d’une piste (#2908)', () => {
  it('bascule l’inversion et diffuse aux afficheurs', () => {
    const { arena, ctx, broadcastArenaUpdate } = setup();
    expect(toggleArenaSwap(ctx, '1')).toBe(true);
    expect(arena.swapped).toBe(true);
    expect(broadcastArenaUpdate).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ arenaId: '1' })
    );
    toggleArenaSwap(ctx, '1');
    expect(arena.swapped).toBe(false);
  });

  it('piste inconnue : faux, rien diffusé', () => {
    const { ctx, broadcastArenaUpdate } = setup();
    expect(toggleArenaSwap(ctx, '9')).toBe(false);
    expect(broadcastArenaUpdate).not.toHaveBeenCalled();
  });

  it('l’action toggle_swap de la tablette inverse aussi', () => {
    const { arena, ctx } = setup(true);
    handleArenaControl(ctx, { id: 's1', emit: vi.fn() } as unknown as Socket, {
      arenaId: '1',
      action: 'toggle_swap',
    });
    expect(arena.swapped).toBe(false);
  });
});
