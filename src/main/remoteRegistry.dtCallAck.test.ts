/**
 * Appel du DT acquitté depuis un poste (docs/adr/0059 §2) : la tablette de la piste est prévenue
 * par le serveur distant de l'épreuve (`acknowledgeDTCall` → `dt_call_ack`), pour cette épreuve
 * seulement ; un appel levé ou annulé ne lui envoie rien.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./mainWindowRef', () => ({ getSharedMainWindow: () => null }));

import { remoteServers } from './remoteRegistry';
import { publishDtCallChange } from './engine/api/events';
import type { RemoteScoreServer } from './remoteScoreServer';

const call = (competitionId: string) => ({
  id: 'dt-1-1',
  competitionId,
  arenaId: 'arena2',
  arenaNumber: 2,
  matchNumber: null,
  reason: null,
  fencerId: null,
  timestamp: 1,
});

afterEach(() => remoteServers.clear());

describe('appel du DT acquitté : tablette prévenue (ADR-0059 §2)', () => {
  it('serveur de l’épreuve seulement, à l’acquittement seulement', () => {
    const acknowledgeDTCall = vi.fn();
    remoteServers.set('c1', {
      server: { acknowledgeDTCall } as unknown as RemoteScoreServer,
      port: 8066,
      host: '0.0.0.0',
      useHttps: false,
    });
    publishDtCallChange({ change: 'raised', call: call('c1') });
    publishDtCallChange({ change: 'cancelled', call: call('c1') });
    publishDtCallChange({ change: 'acknowledged', call: call('c2') });
    publishDtCallChange({ change: 'acknowledged', call: call('c1') });
    expect(acknowledgeDTCall.mock.calls).toEqual([['arena2']]);
  });
});
