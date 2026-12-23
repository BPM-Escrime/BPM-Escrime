import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { parseSubnet } from '../../shared/domain/stations/networkGuard';
import {
  createSetupPort,
  onStationSetupChanged,
  readStationSetup,
  setupSubnet,
  writeStationSetup,
} from './stationSetup';

const dirs: string[] = [];
const tmp = (): string => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-setup-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('port du poste : plages proposées par les interfaces privées', () => {
  it('une plage par sous-réseau actif, lue et écrite dans le dossier du poste', () => {
    const d = tmp();
    const port = createSetupPort(
      () => d,
      () => [
        { address: '192.168.1.5', subnet: parseSubnet('192.168.1.0/24')! },
        { address: '10.0.0.5', subnet: parseSubnet('10.0.0.0/8')! },
      ]
    );
    expect(port.proposals()).toEqual(['192.168.1.0/24', '10.0.0.0/8']);
    port.write({ allowedSubnet: '192.168.1.0/24' });
    expect(port.read().allowedSubnet).toBe('192.168.1.0/24');
  });
});

describe('station-setup.json', () => {
  it('absent : assistant à faire, repli', () => {
    const d = tmp();
    expect(readStationSetup(d)).toEqual({});
    expect(setupSubnet(d)).toBeNull();
  });
  it('illisible ou plage invalide : repli, jamais « tout »', () => {
    const d = tmp();
    fs.writeFileSync(path.join(d, 'station-setup.json'), '{pas du json');
    expect(readStationSetup(d)).toEqual({});
    fs.writeFileSync(
      path.join(d, 'station-setup.json'),
      JSON.stringify({ allowedSubnet: '0.0.0.0/0', completedAt: '2026-12-18T10:00:00Z' })
    );
    expect(setupSubnet(d)).toBeNull();
    // Plage publique écrite à la main : refusée aussi, repli
    fs.writeFileSync(
      path.join(d, 'station-setup.json'),
      JSON.stringify({ allowedSubnet: '8.8.8.0/24' })
    );
    expect(setupSubnet(d)).toBeNull();
    fs.writeFileSync(
      path.join(d, 'station-setup.json'),
      JSON.stringify({ allowedSubnet: '0.0.0.0/0', completedAt: '2026-12-18T10:00:00Z' })
    );
    expect(readStationSetup(d).completedAt).toBe('2026-12-18T10:00:00Z');
  });
  it("écriture relue sans redémarrage et avis d'écriture", () => {
    const d = tmp();
    expect(setupSubnet(d)).toBeNull();
    const seen = vi.fn();
    const off = onStationSetupChanged(seen);
    writeStationSetup(d, { allowedSubnet: '192.168.1.0/24', completedAt: '2026-12-18T10:00:00Z' });
    expect(seen).toHaveBeenCalledOnce();
    expect(setupSubnet(d)?.bits).toBe(24);
    expect(fs.existsSync(path.join(d, 'station-setup.json.tmp'))).toBe(false);
    off();
    writeStationSetup(d, { allowedSubnet: '10.0.0.0/8' });
    expect(seen).toHaveBeenCalledOnce();
    expect(setupSubnet(d)?.bits).toBe(8);
  });
});
