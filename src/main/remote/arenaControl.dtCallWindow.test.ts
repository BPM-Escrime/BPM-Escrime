/**
 * Avec une fenêtre principale (docs/adr/0059 §2, ADR-0022 amendée) : l'appel du DT et son
 * annulation ne passent plus par `onRemoteActivity` (plus de `dt_call` ni `dt_call_cancelled`),
 * seulement par `onDtCalls`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Socket } from 'socket.io';
import { handleArenaControl, type ArenaControlContext } from './arenaControl';
import { proposeAbandonToDT, type MatchFinishContext } from './matchFinish';
import { resetDtCalls } from '../engine/commands/dtCalls';
import { invoke, subscribe } from '../engine/api/engine';
import type { CommandContext } from '../engine/commands/context';
import type { RemoteActivity } from '../../shared/types/remote';
import type { DtCallChange } from '../../shared/domain/dtCalls/dtCalls';

vi.mock('../mainWindowRef', () => ({ getSharedMainWindow: () => ({ webContents: {} }) }));

const ctx = {
  getArena: () => ({ id: 'arena3', number: 3, currentMatch: null }),
  session: { competitionId: 'c1' },
  arenas: new Map([['arena3', { id: 'arena3', number: 3 }]]),
  logDiag: () => {},
} as unknown as ArenaControlContext & MatchFinishContext;
const socket = { id: 's1', emit: vi.fn() } as unknown as Socket;
const engineCtx = { db: {} } as unknown as CommandContext;

afterEach(() => resetDtCalls());

describe('appel du DT hors de onRemoteActivity (ADR-0059 §2)', () => {
  it('levé, annulé, abandon de l’appareil, acquitté : onDtCalls seul', async () => {
    const activity: RemoteActivity[] = [];
    const changes: DtCallChange[] = [];
    const offA = subscribe(engineCtx, 'onRemoteActivity', {}, e =>
      activity.push(e as RemoteActivity)
    );
    const offD = subscribe(engineCtx, 'onDtCalls', {}, e => changes.push(e as DtCallChange));
    handleArenaControl(ctx, socket, { arenaId: 'arena3', action: 'dt_call' });
    handleArenaControl(ctx, socket, { arenaId: 'arena3', action: 'dt_cancel' });
    proposeAbandonToDT(ctx, 'arena3', { id: 'm1', fencerA: { id: 'fa' } } as never, 'A');
    await invoke(engineCtx, 'acknowledgeDtCall', { competitionId: 'c1', arenaId: 'arena3' });
    offA();
    offD();
    expect(changes.map(c => c.change)).toEqual(['raised', 'cancelled', 'raised', 'acknowledged']);
    expect(activity.map(a => a.kind)).toEqual([]);
  });
});
