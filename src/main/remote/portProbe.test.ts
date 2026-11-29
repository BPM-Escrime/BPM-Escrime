/**
 * Sondage des ports du serveur distant (#2423) : un programme tiers sur 127.0.0.1 ou ::1
 * rend le port inutilisable, même quand BPM écoute sur 0.0.0.0.
 */
import { describe, it, expect, afterEach } from 'vitest';
import * as net from 'net';
import { findFreePort, isPortFree, PORT_SCAN_LIMIT } from './portProbe';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

/** Occupe host (port au choix du système) ; renvoie le port tenu, null si l'adresse manque. */
async function occupy(host: string): Promise<number | null> {
  const srv = net.createServer();
  const ok = await new Promise<boolean>(resolve => {
    srv.once('error', () => resolve(false));
    srv.listen(0, host, () => resolve(true));
  });
  if (!ok) return null;
  cleanups.push(() => new Promise<void>(r => srv.close(() => r())));
  return (srv.address() as net.AddressInfo).port;
}

describe('isPortFree', () => {
  it('port libre : vrai', async () => {
    expect(await isPortFree(41700, '0.0.0.0')).toBe(true);
  });

  it('tenu sur 127.0.0.1 alors qu’on écoute sur 0.0.0.0 : faux', async () => {
    const port = (await occupy('127.0.0.1'))!;
    expect(await isPortFree(port, '0.0.0.0')).toBe(false);
  });

  it('tenu sur 127.0.0.1 alors qu’on écoute sur une autre interface : faux', async () => {
    const port = (await occupy('127.0.0.1'))!;
    expect(await isPortFree(port, '127.0.0.2')).toBe(false);
  });

  it('tenu sur ::1 : faux (si IPv6 disponible)', async () => {
    const port = await occupy('::1');
    if (port === null) return;
    expect(await isPortFree(port, '0.0.0.0')).toBe(false);
  });
});

describe('findFreePort', () => {
  it('prend le port demandé s’il est libre', async () => {
    expect(await findFreePort(41710, '0.0.0.0', () => false)).toBe(41710);
  });

  it('saute un port tenu par un programme tiers sur 127.0.0.1', async () => {
    const busy = (await occupy('127.0.0.1'))!;
    const found = await findFreePort(busy, '0.0.0.0', () => false);
    expect(found).toBeGreaterThan(busy);
    expect(await isPortFree(found!, '0.0.0.0')).toBe(true);
  });

  it('saute les ports réservés par BPM', async () => {
    const start = 41800;
    const found = await findFreePort(start, '0.0.0.0', p => p === start || p === start + 1);
    expect(found).toBeGreaterThanOrEqual(start + 2);
  });

  it('aucun port libre dans la plage : undefined', async () => {
    expect(await findFreePort(41900, '0.0.0.0', () => true)).toBeUndefined();
    expect(PORT_SCAN_LIMIT).toBeGreaterThan(1);
  });

  it('port demandé invalide : repart du port par défaut', async () => {
    const found = await findFreePort(0, '0.0.0.0', () => false);
    expect(found).toBeGreaterThanOrEqual(8066);
  });
});
