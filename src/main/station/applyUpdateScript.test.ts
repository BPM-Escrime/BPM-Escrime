/**
 * Assistant root de mise à jour du serveur Pi (docs/adr/0095 § 5 et § 6) : SHA-256 revérifié,
 * paquet précédent conservé, retour arrière si le service n'annonce pas « prêt ». Les commandes
 * système sont remplacées par des faux via l'environnement du script.
 */
import { execFileSync, spawnSync } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = path.resolve(__dirname, '../../../packaging/pi/bin/bpm-escrime-apply-update');
const hasBash = (() => {
  try {
    execFileSync('bash', ['-c', 'true']);
    return true;
  } catch {
    return false;
  }
})();

let base: string;
const sha = (b: string) => crypto.createHash('sha256').update(b).digest('hex');

function put(name: string, content: string) {
  fs.writeFileSync(path.join(base, name), content);
}

function run(opts: { ready: boolean; installFailsFor?: string; timeout?: number }) {
  const log = path.join(base, 'calls.log');
  // Faux : installation (échoue pour un contenu donné), systemctl, journalctl (annonce ou non)
  fs.writeFileSync(
    path.join(base, 'install.sh'),
    `#!/bin/bash\necho "install $(cat "$1")" >> "${log}"\n` +
      (opts.installFailsFor ? `[ "$(cat "$1")" = "${opts.installFailsFor}" ] && exit 1\n` : '') +
      'exit 0\n',
    { mode: 0o755 }
  );
  fs.writeFileSync(
    path.join(base, 'systemctl.sh'),
    `#!/bin/bash\necho "systemctl $*" >> "${log}"\n`,
    {
      mode: 0o755,
    }
  );
  fs.writeFileSync(
    path.join(base, 'journalctl.sh'),
    opts.ready ? '#!/bin/bash\necho "[Headless] Prêt, sans fenêtre"\n' : '#!/bin/bash\nexit 0\n',
    { mode: 0o755 }
  );
  return spawnSync('bash', [SCRIPT], {
    env: {
      PATH: process.env.PATH,
      BPM_UPDATE_BASE: base,
      BPM_INSTALL_CMD: path.join(base, 'install.sh'),
      BPM_SYSTEMCTL: path.join(base, 'systemctl.sh'),
      BPM_JOURNALCTL: path.join(base, 'journalctl.sh'),
      BPM_SLEEP: 'true',
      BPM_READY_TIMEOUT: String(opts.timeout ?? 4),
    },
    encoding: 'utf8',
  });
}

const calls = () => {
  const f = path.join(base, 'calls.log');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n') : [];
};

describe.skipIf(!hasBash)('bpm-escrime-apply-update', () => {
  beforeEach(() => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-upd-'));
    fs.mkdirSync(path.join(base, 'update'));
    fs.mkdirSync(path.join(base, 'rollback'));
    put('rollback/current.deb', 'v1');
  });
  afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

  it('rien à faire sans fichier déposé', () => {
    expect(run({ ready: true }).status).toBe(0);
    expect(calls()).toEqual([]);
  });

  it('SHA-256 incorrect : refusé, rien installé, fichier écarté', () => {
    put('update/pending.deb', 'v2');
    put('update/pending.deb.sha256', `${sha('autre')}  pending.deb\n`);
    expect(run({ ready: true }).status).toBe(1);
    expect(calls()).toEqual([]);
    expect(fs.existsSync(path.join(base, 'update/pending.deb'))).toBe(false);
  });

  it('sans paquet précédent conservé : refusé (pas de mise à jour sans retour arrière)', () => {
    fs.rmSync(path.join(base, 'rollback/current.deb'));
    put('update/pending.deb', 'v2');
    put('update/pending.deb.sha256', `${sha('v2')}  pending.deb\n`);
    expect(run({ ready: true }).status).toBe(1);
    expect(calls()).toEqual([]);
  });

  it('mise à jour réussie : installée, redémarrée, devient le paquet courant, précédent gardé', () => {
    put('update/pending.deb', 'v2');
    put('update/pending.deb.sha256', `${sha('v2')}  pending.deb\n`);
    expect(run({ ready: true }).status).toBe(0);
    expect(calls()).toEqual(['install v2', 'systemctl restart bpm-escrime-server']);
    expect(fs.readFileSync(path.join(base, 'rollback/current.deb'), 'utf8')).toBe('v2');
    expect(fs.readFileSync(path.join(base, 'rollback/previous.deb'), 'utf8')).toBe('v1');
    expect(fs.existsSync(path.join(base, 'update/pending.deb'))).toBe(false);
  });

  it('service jamais « prêt » : retour arrière, le paquet précédent redevient courant', () => {
    put('update/pending.deb', 'v2');
    put('update/pending.deb.sha256', `${sha('v2')}  pending.deb\n`);
    expect(run({ ready: false }).status).toBe(1);
    expect(calls()).toEqual([
      'install v2',
      'systemctl restart bpm-escrime-server',
      'install v1',
      'systemctl restart bpm-escrime-server',
    ]);
    expect(fs.readFileSync(path.join(base, 'rollback/current.deb'), 'utf8')).toBe('v1');
    expect(fs.existsSync(path.join(base, 'update/pending.deb'))).toBe(false);
  });

  it('installation échouée : retour au paquet précédent', () => {
    put('update/pending.deb', 'v2');
    put('update/pending.deb.sha256', `${sha('v2')}  pending.deb\n`);
    expect(run({ ready: true, installFailsFor: 'v2' }).status).toBe(1);
    expect(calls()).toEqual(['install v2', 'install v1', 'systemctl restart bpm-escrime-server']);
  });
});
