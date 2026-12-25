/** Lectures des pistes et des écrans par l'agent (docs/adr/0117) */
import { describe, it, expect } from 'vitest';
import { CONTRACT_MCP_TOOLS } from '../engine/api/mcpAdapter';
import type { McpDeps } from './mcpTools';

const arena = {
  id: 'a1',
  number: 1,
  password: 'secret-arene',
  interruption: { motif: 'blessure' },
  currentMatch: {
    fencerA: { lastName: 'Dupont', license: '123456', birthDate: '2012-03-04', photo: 'x.jpg' },
  },
};
const client = { socketId: 's', clientType: 'arena', ip: '10.0.0.7', userAgent: 'Tablette' };
const deps = {
  db: {},
  ports: () => ({
    remote: {
      admin: {
        server: () => ({ getAllArenas: () => [arena], clients: { list: () => [client] } }),
      },
    },
  }),
} as unknown as McpDeps;
const run = (name: string) =>
  CONTRACT_MCP_TOOLS.read.find(t => t.name === name)!.run(deps, { competitionId: 'c1' });

describe('pistes et écrans lus par l’agent', () => {
  it('arènes : ni mot de passe, ni motif, ni licence, ni naissance, ni photo', async () => {
    const out = JSON.stringify(await run('list_remote_arenas'));
    expect(out).toContain('Dupont');
    expect(out).not.toMatch(/secret-arene|blessure|123456|2012-03-04|x\.jpg/);
  });

  it('écrans connectés : ni adresse IP ni navigateur', async () => {
    const out = JSON.stringify(await run('list_remote_clients'));
    expect(out).toContain('arena');
    expect(out).not.toMatch(/10\.0\.0\.7|Tablette/);
  });

  it('aucune écriture sur le serveur distant ni sur les appareils', () => {
    const writes = CONTRACT_MCP_TOOLS.write.map(t => t.name);
    for (const n of ['set_strip_device', 'start_remote_session', 'send_client_command']) {
      expect(writes).not.toContain(n);
    }
  });
});
