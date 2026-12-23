/**
 * Mode serveur --server (docs/adr/0060) : réglages de l'exécution, ligne de démarrage sur la
 * sortie standard, code de sortie. Fonctions pures, sans base ni réseau.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  INITIAL_PASSWORD_WARNING,
  serverRunOverride,
  IMAGE_PASSWORD_WARNING,
  startStationForRun,
  stationStartupReport,
} from './stationServer';
import type { StationServerStatus } from '../../shared/types/stationServer';

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn(), on: vi.fn() },
  app: { getPath: vi.fn() },
}));

const running: StationServerStatus = {
  enabled: true,
  port: 8065,
  useHttps: true,
  startAtLaunch: false,
  running: true,
  actualPort: 8066,
  url: 'https://192.168.1.2:8066',
  fingerprint: 'AA:BB',
};
const failed: StationServerStatus = {
  enabled: true,
  port: 8065,
  useHttps: false,
  startAtLaunch: false,
  running: false,
  error: 'port_in_use',
};

describe('serverRunOverride', () => {
  it('rien sans --server ; port par défaut et HTTPS sinon', () => {
    expect(
      serverRunOverride({ server: false, serverPort: 8070, serverHttp: true })
    ).toBeUndefined();
    expect(serverRunOverride({ server: true, serverPort: null, serverHttp: false })).toEqual({
      enabled: true,
      port: 8065,
      useHttps: true,
    });
    expect(serverRunOverride({ server: true, serverPort: 8070, serverHttp: true })).toEqual({
      enabled: true,
      port: 8070,
      useHttps: false,
    });
  });
});

describe('stationStartupReport', () => {
  it('adresse et empreinte ; code 1 si le démarrage échoue', () => {
    expect(stationStartupReport(running)).toEqual({
      code: 0,
      line: JSON.stringify({ url: 'https://192.168.1.2:8066', fingerprint: 'AA:BB' }),
    });
    expect(stationStartupReport(failed)).toEqual({ code: 1, line: 'port_in_use' });
  });
});

describe('startStationForRun', () => {
  it('démarrage réussi : ligne sur la sortie standard, code 0', async () => {
    const out = vi.fn();
    const err = vi.fn();
    const code = await startStationForRun(async () => running, out, err);
    expect(code).toBe(0);
    expect(out).toHaveBeenCalledWith(
      `${JSON.stringify({ url: 'https://192.168.1.2:8066', fingerprint: 'AA:BB' })}\n`
    );
    expect(err).not.toHaveBeenCalled();
  });

  it('échec : erreur sur la sortie d’erreur, rien sur la sortie standard, code 1', async () => {
    const out = vi.fn();
    const err = vi.fn();
    const code = await startStationForRun(async () => failed, out, err);
    expect(code).toBe(1);
    expect(out).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalledWith('port_in_use');
  });
});

describe('startStationForRun : compte initial à changer', () => {
  it('avertissement sur la sortie standard après la ligne de démarrage, seulement si en attente', async () => {
    const pending = vi.fn(() => true);
    const out = vi.fn();
    await startStationForRun(async () => running, out, vi.fn(), pending);
    expect(out).toHaveBeenNthCalledWith(2, `${INITIAL_PASSWORD_WARNING}\n`);
    const quiet = vi.fn();
    await startStationForRun(
      async () => running,
      quiet,
      vi.fn(),
      () => false
    );
    expect(quiet).toHaveBeenCalledTimes(1);
  });

  it('image Raspberry Pi : « mot de passe à changer », sans mot de passe par défaut (ADR-0075 § 5)', async () => {
    const out = vi.fn();
    await startStationForRun(
      async () => running,
      out,
      vi.fn(),
      () => true,
      IMAGE_PASSWORD_WARNING
    );
    expect(out).toHaveBeenNthCalledWith(2, 'Compte admin : mot de passe à changer.\n');
    expect(IMAGE_PASSWORD_WARNING).not.toMatch(/défaut|admin\s*\/\s*admin/i);
  });

  it('démarrage en échec : pas d’avertissement sur la sortie standard', async () => {
    const out = vi.fn();
    await startStationForRun(
      async () => failed,
      out,
      vi.fn(),
      () => true
    );
    expect(out).not.toHaveBeenCalled();
  });
});

describe('garde réseau et verrou de --server (ADR-0080)', () => {
  it('requête hors du réseau autorisé : 403 permission_denied, la suite n’est pas appelée', async () => {
    const { networkGate } = await import('./stationServer');
    const { parseSubnet } = await import('../../shared/domain/stations/networkGuard');
    const call = (
      ip: string | undefined,
      subnets = [] as NonNullable<ReturnType<typeof parseSubnet>>[]
    ) => {
      let status = 0;
      let body: unknown;
      let nexted = false;
      networkGate(subnets)(
        { socket: { remoteAddress: ip } },
        {
          status: code => {
            status = code;
            return { json: b => (body = b) };
          },
        },
        () => (nexted = true)
      );
      return { status, body, nexted };
    };
    expect(call('8.8.8.8')).toEqual({
      status: 403,
      body: { success: false, error: 'permission_denied' },
      nexted: false,
    });
    expect(call('192.168.1.9').nexted).toBe(false);
    expect(call('192.168.1.9', [parseSubnet('192.168.1.0/24')!]).nexted).toBe(true);
    expect(call('::ffff:127.0.0.1').nexted).toBe(true);
    expect(call('192.168.1.9', [parseSubnet('10.0.0.0/24')!]).status).toBe(403);
    expect(call(undefined).status).toBe(403);
  });

  it('interfaces privées actives : adresse publique, boucle locale et IPv6 écartées', async () => {
    const os = (await import('os')).default;
    const { activeLanInterfaces } = await import('../remote/network');
    const iface = (address: string, netmask: string, internal = false, family = 'IPv4') =>
      ({ address, netmask, internal, family, mac: '', cidr: null }) as never;
    const spy = vi.spyOn(os, 'networkInterfaces').mockReturnValue({
      lo: [iface('127.0.0.1', '255.0.0.0', true)],
      eth0: [iface('192.168.10.5', '255.255.255.0'), iface('fe80::1', 'ffff::', false, 'IPv6')],
      wlan0: [iface('10.1.2.3', '255.255.0.0')],
      ppp0: [iface('203.0.113.9', '255.255.255.0')],
    } as never);
    try {
      expect(activeLanInterfaces().map(i => i.address)).toEqual(['192.168.10.5', '10.1.2.3']);
    } finally {
      spy.mockRestore();
    }
  });
});
