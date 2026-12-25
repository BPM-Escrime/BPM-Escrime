/** Serveur distant piloté par l'agent : opérations du contrat (docs/adr/0022) */
import { describe, it, expect, vi } from 'vitest';
import { createMcpRemoteControl } from './mcpRemoteControl';
import type { McpWriteDeps } from './mcpWriteTools';

const db = {
  settings: { getSettings: () => ({ remoteInterface: '127.0.0.1', remoteHttps: true }) },
} as unknown as McpWriteDeps['db'];

const setup = (running: boolean, stop = vi.fn()) => {
  const start = vi.fn(async () => ({ url: 'https://x' }));
  const remote = {
    stop,
    settingsChanged: vi.fn(),
    admin: { start, info: () => (running ? {} : undefined) },
  } as never;
  return { start, stop, control: createMcpRemoteControl(db, remote) };
};

describe('serveur distant par le contrat', () => {
  it('démarre avec l’interface et le HTTPS du poste', async () => {
    const { start, control } = setup(false);
    expect(await control.startRemote('c1', 8070)).toMatchObject({ success: true });
    expect(start).toHaveBeenCalledWith('c1', { port: 8070, host: '127.0.0.1', useHttps: true });
  });

  it('arrête ; non démarré : false ; panne : remonte', () => {
    const on = setup(true);
    expect(on.control.stopRemote('c1')).toBe(true);
    expect(on.stop).toHaveBeenCalledWith('c1');
    expect(setup(false).control.stopRemote('c1')).toBe(false);
    const broken = setup(
      true,
      vi.fn(() => {
        throw new Error('panne');
      })
    );
    expect(() => broken.control.stopRemote('c1')).toThrow();
  });
});
