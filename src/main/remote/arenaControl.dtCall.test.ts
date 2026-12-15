/**
 * arena_control dt_call / dt_cancel (docs/adr/0059 §1) : la tablette lève ou annule l'appel dans
 * le registre du moteur, avec ou sans fenêtre principale (poste en --server, postes clients).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io';
import { handleArenaControl, type ArenaControlContext } from './arenaControl';
import { dtCallHandlers, resetDtCalls } from '../engine/commands/dtCalls';
import type { CommandContext } from '../engine/commands/context';

vi.mock('../mainWindowRef', () => ({ getSharedMainWindow: () => null }));

const ctx = {
  getArena: () => ({ id: 'arena3', number: 3, currentMatch: null }),
  session: { competitionId: 'c1' },
  logDiag: () => {},
} as unknown as ArenaControlContext;
const socket = { id: 's1', emit: vi.fn() } as unknown as Socket;
const list = () => dtCallHandlers.listDtCalls({} as CommandContext, { competitionId: 'c1' });

afterEach(() => resetDtCalls());

describe('arena_control : appel du DT (ADR-0059 §1)', () => {
  it('dt_call lève l’appel sans fenêtre principale ; dt_cancel le retire', () => {
    handleArenaControl(ctx, socket, { arenaId: 'arena3', action: 'dt_call', incident: 'medical' });
    expect(list()).toEqual([
      expect.objectContaining({
        competitionId: 'c1',
        arenaId: 'arena3',
        arenaNumber: 3,
        reason: null,
        fencerId: null,
      }),
    ]);
    handleArenaControl(ctx, socket, { arenaId: 'arena3', action: 'dt_cancel' });
    expect(list()).toEqual([]);
  });
});
