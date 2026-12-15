/**
 * Contexte de domaine des outils MCP en écriture : l'agent publie le plan de la journée aux
 * mêmes conditions que l'écran, kiosque et arènes des serveurs actifs rediffusés
 * (docs/adr/0079 §3, §9).
 */
import { describe, it, expect, vi } from 'vitest';
import { writeDomain } from './mcpDomain';
import type { McpWriteDeps } from './mcpWriteTools';

describe('writeDomain : horaire annoncé republié (docs/adr/0079 §9)', () => {
  it('prévient le serveur actif de chaque épreuve du plan, ignore les autres', () => {
    const c1 = vi.fn();
    const c3 = vi.fn();
    const deps = {
      db: {} as never,
      notify: () => {},
      cyranoStatus: () => null,
      remoteServers: () => [
        ['c1', { server: { announced: { changed: c1 } } }],
        ['c3', { server: { announced: { changed: c3 } } }],
      ],
    } as unknown as McpWriteDeps;
    const ctx = writeDomain(deps);
    ctx.announced?.changed(['c1', 'c2']);
    expect(c1).toHaveBeenCalledOnce();
    expect(c3).not.toHaveBeenCalled();
  });
});
