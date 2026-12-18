/**
 * Mode serveur --server (docs/adr/0060) : réglages de l'exécution, ligne de démarrage sur la
 * sortie standard, code de sortie. Fonctions pures, sans base ni réseau.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  INITIAL_PASSWORD_WARNING,
  serverRunOverride,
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

  it('sous-réseau lu dans station-server.json ; valeur invalide : plages privées', async () => {
    const { readAllowedSubnet } = await import('./stationServer');
    const fs = await import('fs');
    const os = await import('os');
    const path = await import('path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-subnet-'));
    expect(readAllowedSubnet(dir)).toBeNull();
    fs.writeFileSync(path.join(dir, 'station-server.json'), '{"allowedSubnet":"10.4.0.0/16"}');
    expect(readAllowedSubnet(dir)?.bits).toBe(16);
    fs.writeFileSync(path.join(dir, 'station-server.json'), '{"allowedSubnet":"n’importe quoi"}');
    expect(readAllowedSubnet(dir)).toBeNull();
  });
});
