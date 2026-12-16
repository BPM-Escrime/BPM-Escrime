import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createUpdaterPort } from './updaterPort';
import { readUpdaterSettings, writeUpdaterSettings } from './updaterSettings';

describe('updaterPort (ADR-0077)', () => {
  let dir: string;
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const tmp = () => (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-updport-')));

  it('Windows : désactivé par défaut, activé puis désactivé, autres réglages gardés', () => {
    const d = tmp();
    writeUpdaterSettings(d, { autoCheck: false, channel: 'dev' });
    const port = createUpdaterPort(() => d, 'win32');
    expect(port.getAutoOnStart()).toEqual({ enabled: false, supported: true });
    expect(port.setAutoOnStart(true)).toEqual({ enabled: true });
    expect(port.getAutoOnStart()).toEqual({ enabled: true, supported: true });
    expect(readUpdaterSettings(d)).toEqual({
      autoCheck: false,
      channel: 'dev',
      autoUpdateOnStart: true,
    });
    expect(port.setAutoOnStart(false)).toEqual({ enabled: false });
    expect(readUpdaterSettings(d)).toEqual({ autoCheck: false, channel: 'dev' });
  });

  it('hors Windows : non pris en charge, écriture refusée, fichier intact', () => {
    const d = tmp();
    writeUpdaterSettings(d, { autoCheck: true, autoUpdateOnStart: true });
    const port = createUpdaterPort(() => d, 'linux');
    expect(port.getAutoOnStart()).toEqual({ enabled: false, supported: false });
    expect(() => port.setAutoOnStart(false)).toThrow(/Windows/);
    expect(readUpdaterSettings(d).autoUpdateOnStart).toBe(true);
  });
});
