/**
 * Adaptateur IPC du contrat : abonnements relayés au poste serveur (docs/adr/0029, #2727).
 * Un désabonnement de l'écran arrivé pendant l'ouverture d'un abonnement relayé le ferme dès la
 * réponse du serveur : il ne reste pas ouvert sur le socket du poste client.
 */
import { describe, it, expect, vi } from 'vitest';
import type { CommandContext } from '../commands/context';
import type { ClientConnection, ClientRelay } from '../../client/clientConnection';
import { registerApiHandlers, API_CHANNELS } from './ipcAdapter';

type Handler = (...args: unknown[]) => unknown;
const handlers = vi.hoisted(() => new Map<string, Handler>());
vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: Handler) => handlers.set(channel, fn),
    on: (channel: string, fn: Handler) => handlers.set(channel, fn),
  },
}));

function setup() {
  handlers.clear();
  const opened: Array<{ resolve: (off: () => void) => void }> = [];
  const relay: ClientRelay = {
    invoke: vi.fn(),
    subscribe: vi.fn(() => new Promise<() => void>(resolve => opened.push({ resolve }))),
  };
  const client = {
    onChange: () => () => undefined,
    relay: () => relay,
  } as unknown as ClientConnection;
  registerApiHandlers({ db: {} as never, emitChange: () => undefined, client } as CommandContext);
  const sender = { isDestroyed: () => false, send: vi.fn(), once: vi.fn() };
  const subscribe = (id: string) =>
    handlers.get(API_CHANNELS.subscribe)!({ sender }, id, 'onCompetitionEvents', {
      competitionId: 'c1',
    });
  const unsubscribe = (id: string) => handlers.get(API_CHANNELS.unsubscribe)!({ sender }, id);
  return { opened, subscribe, unsubscribe };
}

describe('adaptateur IPC : abonnements relayés (#2727)', () => {
  it('désabonnement pendant l’ouverture : abonnement fermé dès la réponse du serveur', async () => {
    const { opened, subscribe, unsubscribe } = setup();
    const reply = subscribe('s1');
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    unsubscribe('s1');
    const off = vi.fn();
    opened[0].resolve(off);
    expect(await reply).toEqual({ ok: true, data: null });
    expect(off).toHaveBeenCalledTimes(1);
  });

  it('abonnement ouvert : fermé au désabonnement, une seule fois', async () => {
    const { opened, subscribe, unsubscribe } = setup();
    const reply = subscribe('s1');
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    const off = vi.fn();
    opened[0].resolve(off);
    await reply;
    expect(off).not.toHaveBeenCalled();
    unsubscribe('s1');
    unsubscribe('s1');
    expect(off).toHaveBeenCalledTimes(1);
  });
});
