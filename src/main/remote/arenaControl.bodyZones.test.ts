/**
 * Zones du corps reçues de la tablette (docs/adr/0055) : alphabet fermé B A M J C P T R, lettre
 * inconnue écartée, au plus 200 par côté ; recopiées sur le combat sans toucher au score.
 */
import { describe, it, expect, vi } from 'vitest';
import type { Socket } from 'socket.io';
import { handleArenaControl, type ArenaControlContext } from './arenaControl';

function setup() {
  const match: Record<string, unknown> = { id: 'm1', scoreA: 2, scoreB: 1 };
  const arena = { id: '1', status: 'in_progress', currentMatch: match };
  const arenaTouches = new Map();
  const broadcastArenaUpdate = vi.fn();
  const updateArenaScore = vi.fn();
  const ctx = {
    getArena: () => arena,
    isTrainingMode: true,
    scoreUpdateDebounce: new Map(),
    SCORE_UPDATE_DEBOUNCE_MS: 0,
    arenaSuddenDeath: new Map(),
    arenaOvertimeType: new Map(),
    arenaWaitingOvertime: new Map(),
    arenaCards: new Map(),
    arenaTouches,
    stampArenaEvents: () => {},
    updateArenaScore,
    broadcastArenaUpdate,
    persistArenaState: () => {},
    logDiag: () => {},
  } as unknown as ArenaControlContext;
  const send = (data: Record<string, unknown>) =>
    handleArenaControl(
      ctx,
      { id: 's', emit: vi.fn() } as unknown as Socket,
      {
        arenaId: '1',
        action: 'update_score',
        cardsA: [],
        cardsB: [],
        ...data,
      } as never
    );
  return { match, arenaTouches, broadcastArenaUpdate, updateArenaScore, send };
}

describe('arena_control : zones du corps (docs/adr/0055)', () => {
  it('écarte les lettres hors alphabet et garde l’ordre', () => {
    const { match, arenaTouches, broadcastArenaUpdate, send } = setup();
    send({ corpsA: ['B', 'x', 'J', 'ZZ', 'A'], corpsB: ['T', 7, null, 'R'] });
    expect(arenaTouches.get('1').corpsA).toEqual(['B', 'J', 'A']);
    expect(arenaTouches.get('1').corpsB).toEqual(['T', 'R']);
    expect(match.corpsA).toEqual(['B', 'J', 'A']);
    expect(broadcastArenaUpdate).toHaveBeenLastCalledWith(
      '1',
      expect.objectContaining({ corpsA: ['B', 'J', 'A'], corpsB: ['T', 'R'] })
    );
  });

  it('plafonne à 200 lettres par côté, valeur non tableau → liste vide', () => {
    const { arenaTouches, send } = setup();
    send({ corpsA: Array(250).fill('M'), corpsB: 'BJ' });
    expect(arenaTouches.get('1').corpsA).toHaveLength(200);
    expect(arenaTouches.get('1').corpsB).toEqual([]);
  });

  it('ne modifie pas le score', () => {
    const { match, updateArenaScore, send } = setup();
    send({ corpsA: ['B', 'B', 'B'] });
    expect(updateArenaScore).not.toHaveBeenCalled();
    expect(match.scoreA).toBe(2);
    expect(match.scoreB).toBe(1);
  });
});
