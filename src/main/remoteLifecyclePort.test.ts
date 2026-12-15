/**
 * Démarrage du serveur distant avec un port tenu par un autre programme (#2423) : repli sur le
 * port libre suivant, aucun serveur « fantôme » au registre, erreur du catalogue (port_in_use).
 * Le serveur est simulé par une vraie écoute TCP sur l'interface demandée.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as net from 'net';

const h = vi.hoisted(() => ({
  created: [] as Array<{ stopped: boolean }>,
  failures: [] as NodeJS.ErrnoException[],
}));

vi.mock('electron', () => ({ app: { getPath: () => '/nonexistent-bpm-test' } }));
vi.mock('./certManager', () => ({ ensureCert: vi.fn() }));
vi.mock('./remote/activeWave', () => ({ applyActiveWave: vi.fn() }));
vi.mock('./remote/stripPlan', () => ({ pushStripPlan: vi.fn() }));
vi.mock('./mainWindowRef', () => ({ setSharedMainWindow: vi.fn() }));
vi.mock('./remoteScoreServer', async () => {
  const netMod = await import('net');
  class FakeServer {
    listener: import('net').Server | null = null;
    stopped = false;
    constructor(
      _db: unknown,
      public port: number,
      public host: string
    ) {
      h.created.push(this);
    }
    start(): Promise<void> {
      return new Promise((resolve, reject) => {
        const injected = h.failures.shift();
        if (injected) return reject(injected);
        const l = netMod.createServer();
        l.once('error', reject);
        l.listen(this.port, this.host, () => {
          this.listener = l;
          resolve();
        });
      });
    }
    publicDisplay = {
      status: () => ({ enabled: false }),
      start: async () => undefined,
      stop: async () => undefined,
    };
    stop(): void {
      this.stopped = true;
      this.listener?.close();
    }
    getServerUrl = () => `http://10.0.0.1:${this.port}`;
    getLocalIPAddress = () => '10.0.0.1';
    setTtsConfig = vi.fn();
  }
  return { RemoteScoreServer: FakeServer };
});

import { startRemoteServer, reloadRemoteServer } from './remoteLifecycle';
import { remoteServers, usedPorts } from './remoteRegistry';
import { ApiError } from '../shared/api/client';
import { createRemoteAdminPort } from './remotePort';

const lifecycle = { db: {} as never, getMainWindow: () => null };
const blockers: net.Server[] = [];

async function occupy(host: string): Promise<number> {
  const srv = net.createServer();
  await new Promise<void>((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(0, host, () => resolve());
  });
  blockers.push(srv);
  return (srv.address() as net.AddressInfo).port;
}

const addrInUse = () => Object.assign(new Error('listen EADDRINUSE'), { code: 'EADDRINUSE' });

beforeEach(() => {
  h.created.length = 0;
  h.failures.length = 0;
  remoteServers.clear();
  usedPorts.clear();
});

afterEach(async () => {
  for (const entry of remoteServers.values()) entry.server.stop();
  await Promise.all(blockers.splice(0).map(b => new Promise<void>(r => b.close(() => r()))));
});

describe('startRemoteServer : port tenu par un autre programme', () => {
  it('webpack serve sur 127.0.0.1:P, écoute demandée sur 0.0.0.0:P : repli sur le port suivant', async () => {
    const busy = await occupy('127.0.0.1');
    const res = await startRemoteServer(lifecycle, 'c1', busy, '0.0.0.0');

    expect(res.success).toBe(true);
    if (!res.success) return;
    expect(res.serverInfo.port).toBeGreaterThan(busy);
    expect(remoteServers.get('c1')?.port).toBe(res.serverInfo.port);
    expect(usedPorts.has(res.serverInfo.port)).toBe(true);
    expect(usedPorts.has(busy)).toBe(false);
    // le serveur répond vraiment sur 127.0.0.1 au port annoncé
    const reached = await new Promise<boolean>(resolve => {
      const c = net.connect(res.serverInfo.port, '127.0.0.1');
      c.once('connect', () => {
        c.destroy();
        resolve(true);
      });
      c.once('error', () => resolve(false));
    });
    expect(reached).toBe(true);
  });

  it('port pris entre le sondage et l’écoute : nouvelle tentative sur le port suivant, serveur raté nettoyé', async () => {
    h.failures.push(addrInUse());
    const res = await startRemoteServer(lifecycle, 'c1', 43100, '127.0.0.1');

    expect(res.success).toBe(true);
    expect(h.created).toHaveLength(2);
    expect(h.created[0].stopped).toBe(true);
    expect(h.created[1].stopped).toBe(false);
    expect(remoteServers.get('c1')?.server).toBe(h.created[1]);
    expect(remoteServers.size).toBe(1);
    expect(usedPorts.size).toBe(1);
  });

  it('échec persistant : port_in_use, rien au registre, serveurs nettoyés', async () => {
    for (let i = 0; i < 10; i++) h.failures.push(addrInUse());
    const res = await startRemoteServer(lifecycle, 'c1', 43200, '127.0.0.1');

    expect(res).toMatchObject({ success: false, error: 'port_in_use' });
    expect(remoteServers.size).toBe(0);
    expect(usedPorts.size).toBe(0);
    expect(h.created.every(s => s.stopped)).toBe(true);
  });

  it('autre erreur d’écoute : message conservé, serveur nettoyé, registre vide', async () => {
    h.failures.push(Object.assign(new Error('listen EACCES'), { code: 'EACCES' }));
    const res = await startRemoteServer(lifecycle, 'c1', 43300, '127.0.0.1');

    expect(res).toEqual({ success: false, error: 'listen EACCES' });
    expect(h.created[0].stopped).toBe(true);
    expect(remoteServers.size).toBe(0);
  });

  it('après un échec, un nouveau démarrage est possible (pas d’état résiduel)', async () => {
    h.failures.push(Object.assign(new Error('listen EACCES'), { code: 'EACCES' }));
    await startRemoteServer(lifecycle, 'c1', 43400, '127.0.0.1');
    const res = await startRemoteServer(lifecycle, 'c1', 43400, '127.0.0.1');
    expect(res.success).toBe(true);
  });

  it('refus rendu au contrat par le code port_in_use avec le port', async () => {
    for (let i = 0; i < 10; i++) h.failures.push(addrInUse());
    const port = createRemoteAdminPort({ lifecycle, userDataDir: () => '/tmp' });
    const err = await port.start('c1', { port: 43500, host: '127.0.0.1' }).catch(e => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ code: 'port_in_use' });
    expect((err as ApiError).data).toEqual({ port: expect.any(Number) });
  });
});

describe('reloadRemoteServer : port tenu par un autre programme', () => {
  it('refusé port_in_use sans toucher à l’écoute courante', async () => {
    const busy = await occupy('127.0.0.1');
    const restart = vi.fn();
    remoteServers.set('c1', {
      server: { restart, stop: vi.fn() } as never,
      port: 43600,
      host: '0.0.0.0',
      useHttps: false,
    });
    usedPorts.add(43600);

    const res = await reloadRemoteServer('c1', { port: busy });

    expect(res).toMatchObject({ success: false, error: 'port_in_use', port: busy });
    expect(restart).not.toHaveBeenCalled();
    expect(remoteServers.get('c1')?.port).toBe(43600);
  });
});

describe('port du serveur distant : announcedScheduleChanged (docs/adr/0079 §9)', () => {
  it('prévient le serveur de chaque épreuve du plan, ignore celles sans serveur', () => {
    const changed = vi.fn();
    const other = vi.fn();
    remoteServers.set('c1', {
      server: { announced: { changed } } as never,
      port: 43700,
      host: '0.0.0.0',
      useHttps: false,
    });
    remoteServers.set('c3', {
      server: { announced: { changed: other } } as never,
      port: 43701,
      host: '0.0.0.0',
      useHttps: false,
    });
    const port = createRemoteAdminPort({ lifecycle, userDataDir: () => '/tmp' });
    port.announcedScheduleChanged(['c1', 'c2']);
    expect(changed).toHaveBeenCalledOnce();
    expect(other).not.toHaveBeenCalled();
    remoteServers.delete('c1');
    remoteServers.delete('c3');
  });
});
