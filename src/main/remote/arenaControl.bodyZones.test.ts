/**
 * Zones du corps (ADR-0055) : la tablette envoie le score (addScore) puis les zones dans la même
 * milliseconde. Le filtre anti-rebond ne doit pas jeter le message qui porte les zones.
 * Licensed under GPL-3.0
 */
import { describe, it, expect, vi } from 'vitest';
import type { Socket } from 'socket.io';

vi.mock('../mainWindowRef', () => ({ getSharedMainWindow: () => null }));

import { handleArenaControl, type ArenaControlContext } from './arenaControl';

function setup() {
  const arena = {
    id: '1',
    status: 'in_progress',
    currentMatch: { id: 'm1', scoreA: 0, scoreB: 0 },
  };
  const arenaTouches = new Map();
  const ctx = {
    db: {},
    isTrainingMode: true,
    session: null,
    getArena: () => arena,
    arenas: new Map([['1', arena]]),
    arenaCards: new Map(),
    arenaTouches,
    arenaSuddenDeath: new Map(),
    arenaOvertimeType: new Map(),
    arenaWaitingOvertime: new Map(),
    arenaExits: new Map(),
    arenaEventTimes: new Map(),
    scoreUpdateDebounce: new Map(),
    SCORE_UPDATE_DEBOUNCE_MS: 200,
    stampArenaEvents: vi.fn(),
    broadcastArenaUpdate: vi.fn(),
    logDiag: () => {},
    checkSocketArenaAuth: () => true,
    updateArenaScore: vi.fn(),
    persistArenaState: vi.fn(),
  } as unknown as ArenaControlContext;
  const socket = { id: 's', emit: vi.fn() } as unknown as Socket;
  const send = (data: Record<string, unknown>) =>
    handleArenaControl(ctx, socket, { arenaId: '1', action: 'update_score', ...data } as never);
  return { arenaTouches, send };
}

describe('arena_control update_score : zones du corps', () => {
  it('garde les zones envoyées juste après le score (même milliseconde)', () => {
    const { arenaTouches, send } = setup();
    // Message du score (addScore), puis message des zones dans la foulée
    send({ scoreA: 1, scoreB: 0, cardsA: [], cardsB: [], touchesA: ['A'], touchesB: [] });
    send({
      scoreA: 1,
      scoreB: 0,
      cardsA: [],
      cardsB: [],
      touchesA: ['A'],
      touchesB: [],
      corpsA: ['M'],
      corpsB: [],
    });
    expect(arenaTouches.get('1')).toMatchObject({ corpsA: ['M'], corpsB: [] });
  });
});
