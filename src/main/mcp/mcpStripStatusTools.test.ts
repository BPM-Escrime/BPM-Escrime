/** Lectures des pistes et des écrans par l'agent (docs/adr/0118) */
import { describe, it, expect } from 'vitest';
import { CONTRACT_MCP_TOOLS } from '../engine/api/mcpAdapter';
import type { McpDeps } from './mcpTools';

const arena = {
  id: 'a1',
  number: 1,
  password: 'secret-arene',
  interruption: { motif: 'blessure' },
  currentMatch: {
    fencerA: {
      lastName: 'Dupont',
      license: '123456',
      birthDate: '2012-03-04',
      photo: 'x.jpg',
      handicap: 'B',
      members: [{ lastName: 'Coéquipier' }],
    },
  },
};
const client = { socketId: 's', clientType: 'arena', ip: '10.0.0.7', userAgent: 'Tablette' };
const deps = {
  db: {
    settings: {
      getVenue: () => ({
        strips: [{ number: 1, deviceConfig: { protocol: 'cyrano', ip: '10.1.1.1' } }],
      }),
    },
  },
  ports: () => ({
    devices: {
      opp2: { status: () => ({ running: true, pistes: [] }) },
      routes: () => ({ '1': null }),
    },
    remote: {
      admin: {
        server: () => ({ getAllArenas: () => [arena], clients: { list: () => [client] } }),
      },
    },
  }),
} as unknown as McpDeps;
const run = async (name: string, args: Record<string, unknown> = { competitionId: 'c1' }) =>
  CONTRACT_MCP_TOOLS.read.find(t => t.name === name)!.run(deps, args);

describe('pistes et écrans lus par l’agent', () => {
  it('arènes : ni mot de passe, ni motif, ni licence, ni naissance, ni photo', async () => {
    const out = JSON.stringify(await run('list_remote_arenas'));
    expect(out).toContain('Dupont');
    expect(out).not.toMatch(/secret-arene|blessure|123456|2012-03-04|x\.jpg|handicap|Coéquipier/);
  });

  it('écrans connectés : ni adresse IP ni navigateur', async () => {
    const out = JSON.stringify(await run('list_remote_clients'));
    expect(out).toContain('arena');
    expect(out).not.toMatch(/10\.0\.0\.7|Tablette/);
  });

  it('appareils : état lu, adresses des appareils lisibles', async () => {
    expect(await run('get_opp2_status', {})).toMatchObject({ running: true });
    expect(await run('list_strip_device_routes', {})).toEqual({ '1': null });
    expect(JSON.stringify(await run('list_strip_devices', { venueId: 'v1' }))).toContain(
      '10.1.1.1'
    );
  });

  it('serveur d’entraînement : refusé', async () => {
    for (const name of ['list_remote_arenas', 'list_remote_clients']) {
      for (const competitionId of ['__training__', ' __training__ ']) {
        await expect(run(name, { competitionId })).rejects.toThrow(/entraînement/);
      }
    }
  });

  it('aucune écriture sur le serveur distant ni sur les appareils', () => {
    const writes = CONTRACT_MCP_TOOLS.write.map(t => t.name);
    for (const n of ['set_strip_device', 'start_remote_session', 'send_client_command']) {
      expect(writes).not.toContain(n);
    }
  });
});
