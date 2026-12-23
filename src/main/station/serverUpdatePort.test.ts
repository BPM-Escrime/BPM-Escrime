/**
 * Branchement réel de la mise à jour du serveur Pi (docs/adr/0095 § 5) : image seulement, dépôt
 * `update/` de la base, sauvegarde datée faite avant le dépôt.
 */
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRE_UPDATE_BACKUP_DIR } from '../autosaveBackup';
import { resolveBackupDir } from '../backupSettings';
import { createServerUpdatePort, SERVER_UPDATE_BASE, updatePending } from './serverUpdatePort';

const CONTENT = Buffer.from('paquet');
const SHA = crypto.createHash('sha256').update(CONTENT).digest('hex');
const URL =
  'https://github.com/BPM-Escrime/BPM-Escrime/releases/download/v3.2.0/BPM-Escrime-3.2.0-linux-arm64.deb';
const releases = [
  {
    tag_name: 'v3.2.0',
    name: 'v3.2.0 Build #2500',
    prerelease: false,
    assets: [
      {
        name: 'BPM-Escrime-3.2.0-linux-arm64.deb',
        browser_download_url: URL,
        digest: `sha256:${SHA}`,
      },
    ],
  },
];

const dirs: string[] = [];
const tmp = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-updport-'));
  dirs.push(d);
  return d;
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function make(env: Record<string, string | undefined>) {
  const base = tmp();
  const userData = tmp();
  const order: string[] = [];
  const db = {
    saveAsync: vi.fn(async () => {
      order.push('save');
    }),
    exportToFile: vi.fn(async (p: string) => {
      order.push('export');
      fs.writeFileSync(p, 'BASE');
    }),
    exportCompetitionToFile: vi.fn(),
    getAllCompetitions: () => [],
  };
  const getReleases = vi.fn(async (_url: string) => releases);
  const port = createServerUpdatePort({
    env: {
      ...env,
      BPM_UPDATE_BASE: env.BPM_UPDATE_BASE === undefined ? base : env.BPM_UPDATE_BASE,
    },
    db,
    userDataDir: () => userData,
    documentsDir: () => path.join(userData, 'Documents'),
    version: () => ({ version: '3.1.0', build: 2475 }),
    getReleases,
    download: async (_u, dest) => {
      order.push('download');
      fs.writeFileSync(dest, CONTENT);
    },
  });
  return { port, base, userData, order, getReleases };
}

describe('mise à jour du serveur : branchement réel', () => {
  it('image : dépôt dans <base>/update et sauvegarde datée faite avant, pending.deb en dernier', async () => {
    const { port, base, userData, order } = make({ BPM_ESCRIME_IMAGE: '1' });
    await port.install('compte-1');
    expect(order).toEqual(['download', 'save', 'export']);
    expect(fs.readFileSync(path.join(base, 'update', 'pending.deb'))).toEqual(CONTENT);
    expect(fs.existsSync(path.join(base, 'update', 'pending.backup'))).toBe(true);
    const { dir } = resolveBackupDir(userData, path.join(userData, 'Documents'));
    expect(fs.readdirSync(path.join(dir, PRE_UPDATE_BACKUP_DIR))).toHaveLength(1);
  });

  it('sans BPM_ESCRIME_IMAGE : non pris en charge, aucune requête, aucun dépôt', async () => {
    const { port, base, getReleases } = make({});
    expect(await port.info(true)).toMatchObject({ supported: false, available: null });
    expect(getReleases).not.toHaveBeenCalled();
    await expect(port.install()).rejects.toMatchObject({ code: 'unavailable' });
    expect(fs.existsSync(path.join(base, 'update'))).toBe(false);
  });

  it('base par défaut : /var/lib/bpm-escrime, relue par l’assistant root', () => {
    expect(SERVER_UPDATE_BASE).toBe('/var/lib/bpm-escrime');
    const script = fs.readFileSync(
      path.resolve(__dirname, '../../../packaging/pi/bin/bpm-escrime-apply-update'),
      'utf8'
    );
    expect(script).toContain(`BASE="\${BPM_UPDATE_BASE:-${SERVER_UPDATE_BASE}}"`);
    expect(script).toContain('UPDATE_DIR="$BASE/update"');
  });

  it('liste des releases lue en pages de 30 (pas seulement la première page par défaut)', async () => {
    const { port, getReleases } = make({ BPM_ESCRIME_IMAGE: '1' });
    await port.info(true);
    expect(getReleases).toHaveBeenCalledWith(expect.stringContaining('per_page=30'));
  });
});

describe('mise à jour en attente (docs/adr/0106 § 3)', () => {
  it('dépôt update/ non vide = en attente ; absent ou vide = non', () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-pending-'));
    try {
      const env = { BPM_UPDATE_BASE: base };
      expect(updatePending(env)).toBe(false);
      fs.mkdirSync(path.join(base, 'update'));
      expect(updatePending(env)).toBe(false);
      fs.writeFileSync(path.join(base, 'update', 'bpm.deb'), 'x');
      expect(updatePending(env)).toBe(true);
    } finally {
      fs.rmSync(base, { recursive: true, force: true });
    }
  });
});
