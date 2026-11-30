/**
 * Annonce mDNS du poste serveur (docs/adr/0029, lot 6) : un service `_bpm-escrime._tcp` par
 * serveur distant d'épreuve, retiré à l'arrêt ; découverte par le poste client ; annonce sans
 * donnée de l'épreuve ; panne du multicast sans effet sur le reste.
 */
import { describe, it, expect, vi } from 'vitest';
import { Bonjour } from 'bonjour-service';
import {
  announcedEndpoints,
  createLanAnnouncer,
  LAN_SERVICE_TYPE,
  type MdnsBackend,
} from './lanAnnouncer';
import { TRAINING_ID } from '../trainingServer';

function fakeBackend() {
  const published: Array<{ config: any; stop: ReturnType<typeof vi.fn> }> = [];
  let onUp: ((s: any) => void) | null = null;
  const backend: MdnsBackend = {
    publish: config => {
      const entry = { config, stop: vi.fn() };
      published.push(entry);
      return { stop: entry.stop } as never;
    },
    find: (_config, up) => {
      onUp = up as never;
      return { stop: vi.fn() };
    },
    destroy: vi.fn(),
  };
  return { backend, published, announce: (s: any) => onUp?.(s) };
}

describe('annonce mDNS du poste serveur (docs/adr/0029, lot 6)', () => {
  it('un service par serveur en marche, retiré à l’arrêt ; machine, port, protocole seulement', () => {
    const fake = fakeBackend();
    const lan = createLanAnnouncer({ backend: () => fake.backend, hostname: () => 'pc-dt' });
    lan.sync([{ port: 8066, secure: true }]);
    lan.sync([
      { port: 8066, secure: true },
      { port: 8067, secure: false },
    ]);
    expect(fake.published.map(p => p.config)).toEqual([
      {
        name: 'BPM - Escrime · pc-dt · 8066',
        type: LAN_SERVICE_TYPE,
        port: 8066,
        txt: { proto: 'https', v: '1' },
      },
      {
        name: 'BPM - Escrime · pc-dt · 8067',
        type: LAN_SERVICE_TYPE,
        port: 8067,
        txt: { proto: 'http', v: '1' },
      },
    ]);
    lan.sync([{ port: 8067, secure: false }]);
    expect(fake.published[0].stop).toHaveBeenCalled();
    expect(fake.published[1].stop).not.toHaveBeenCalled();
    lan.destroy();
    expect(fake.published[1].stop).toHaveBeenCalled();
    expect(fake.backend.destroy).toHaveBeenCalled();
  });

  it('découverte : adresse IPv4, protocole annoncé, doublons fusionnés', async () => {
    vi.useFakeTimers();
    try {
      const fake = fakeBackend();
      const lan = createLanAnnouncer({ backend: () => fake.backend });
      const found = lan.discover(1000);
      fake.announce({
        name: 'BPM - Escrime · pc-dt · 8066',
        port: 8066,
        addresses: ['fe80::1', '169.254.3.4', '192.168.1.10'],
        txt: { proto: 'https' },
      });
      fake.announce({
        name: 'BPM - Escrime · pc-dt · 8066',
        port: 8066,
        addresses: ['192.168.1.10'],
        txt: { proto: 'https' },
      });
      fake.announce({
        name: 'BPM - Escrime · portable · 8070',
        port: 8070,
        referer: { address: '192.168.1.22' },
        txt: { proto: 'http' },
      });
      fake.announce({ name: 'sans adresse', port: 9000, addresses: ['fe80::2'] });
      await vi.advanceTimersByTimeAsync(1000);
      expect(await found).toEqual([
        { name: 'BPM - Escrime · pc-dt · 8066', url: 'https://192.168.1.10:8066', secure: true },
        { name: 'BPM - Escrime · portable · 8070', url: 'http://192.168.1.22:8070', secure: false },
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('multicast indisponible : ni annonce ni découverte, sans exception', async () => {
    const lan = createLanAnnouncer({
      backend: () => {
        throw new Error('EADDRINUSE 5353');
      },
    });
    expect(() => lan.sync([{ port: 8066, secure: true }])).not.toThrow();
    expect(await lan.discover(10)).toEqual([]);
    expect(() => lan.destroy()).not.toThrow();
  });

  // Multicast souvent filtré sur les runners de CI : vérifié sur un poste
  it.skipIf(!!process.env.CI)(
    'vrai mDNS sur cette machine : un poste annoncé est trouvé',
    async () => {
      let lan: ReturnType<typeof createLanAnnouncer> | null = null;
      try {
        lan = createLanAnnouncer({
          backend: () => new Bonjour() as unknown as MdnsBackend,
          hostname: () => `essai-${process.pid}`,
        });
        lan.sync([{ port: 47321, secure: true }]);
        const found = await lan.discover(3000);
        expect(found.map(s => s.name)).toContain(`BPM - Escrime · essai-${process.pid} · 47321`);
        expect(found.find(s => s.name.includes(`essai-${process.pid}`))?.url).toMatch(
          /^https:\/\/[\d.]+:47321$/
        );
      } finally {
        lan?.destroy();
      }
    },
    15_000
  );
});

describe('registre des serveurs distants : changements annoncés', () => {
  it('arrêt d’un serveur : les auditeurs (annonce mDNS) sont prévenus', async () => {
    const { onRemoteServersChanged, remoteServers, stopRemoteServer } =
      await import('../remoteRegistry');
    const changed = vi.fn();
    const off = onRemoteServersChanged(changed);
    remoteServers.set('c1', {
      server: { stop: vi.fn() } as never,
      port: 8099,
      host: '0.0.0.0',
      useHttps: true,
    });
    expect(stopRemoteServer('c1')).toBe(true);
    expect(changed).toHaveBeenCalledTimes(1);
    off();
    expect(stopRemoteServer('c1')).toBe(false);
    expect(changed).toHaveBeenCalledTimes(1);
  });
});

describe('serveurs annoncés (docs/adr/0029, lot 6)', () => {
  it('épreuves en marche seulement : le serveur d’entraînement n’est pas annoncé', () => {
    const servers = new Map([
      ['c1', { port: 8066, useHttps: true }],
      [TRAINING_ID, { port: 8070, useHttps: false }],
      ['c2', { port: 8067, useHttps: false }],
    ]);
    expect(announcedEndpoints(servers, TRAINING_ID)).toEqual([
      { port: 8066, secure: true },
      { port: 8067, secure: false },
    ]);
  });
});

describe('écran du poste client : CSP fermée au réseau (docs/adr/0029, lot 4)', () => {
  it('index.html : ni connexion ni ressource hors de l’application', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const html = fs.readFileSync(
      path.join(__dirname, '..', '..', 'renderer', 'index.html'),
      'utf8'
    );
    const csp = /Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1] ?? '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).not.toMatch(/connect-src/);
    expect(csp).not.toMatch(/https?:|wss?:|\*/);
  });
});
