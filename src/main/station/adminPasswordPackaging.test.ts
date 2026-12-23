/**
 * Paquet Raspberry Pi : mot de passe `admin` généré à l'installation, affiché une fois sur la console,
 * réinitialisé par root seulement (docs/adr/0075 § 2 à 5). Preuves sur les unités et le wrapper.
 */
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../../..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const WRAPPER = path.join(root, 'packaging/pi/bin/bpm-escrime-server');

describe('unité d’initialisation (ADR-0075 § 2 et 3)', () => {
  const unit = read('packaging/pi/systemd/bpm-escrime-init.service');

  it('lancée avant le service, sous bpm, sans rien figé dans l’image', () => {
    expect(unit).toContain('Before=bpm-escrime-server.service');
    expect(unit).toContain('Type=oneshot');
    expect(unit).toContain('User=bpm');
    expect(unit).toContain('--init-admin-password');
    expect(unit).not.toMatch(/PASSWORD=|BPM_ADMIN_PASSWORD|echo |printf /);
  });

  it('mot de passe sur la console locale seulement : sortie standard sur tty, jamais au journal', () => {
    expect(unit).toMatch(/^StandardOutput=tty$/m);
    expect(unit).toMatch(/^TTYPath=\/dev\/tty1$/m);
    expect(unit).not.toMatch(/^StandardOutput=(journal|syslog|kmsg|file|append)/m);
    expect(unit).not.toMatch(/^StandardError=(tty|inherit)/m);
    expect(unit).toMatch(/^StandardError=journal$/m);
  });

  it('l’unité s’exécute après getty (écran non effacé) et marque l’image', () => {
    expect(unit).toMatch(/^After=getty@tty1\.service$/m);
    expect(unit).toContain('Environment=BPM_ESCRIME_IMAGE=1');
  });

  it('le service exige l’initialisation et marque l’image (avertissement sans mot de passe par défaut)', () => {
    const server = read('packaging/pi/systemd/bpm-escrime-server.service');
    expect(server).toContain('Requires=bpm-escrime-init.service');
    expect(server).toMatch(/After=.*bpm-escrime-init\.service/);
    expect(server).toContain('Environment=BPM_ESCRIME_IMAGE=1');
    const main = read('src/main/main.ts');
    expect(main).toContain("process.env.BPM_ESCRIME_IMAGE === '1' ? IMAGE_PASSWORD_WARNING");
  });

  it('le .deb embarque l’unité et la commande de réinitialisation', () => {
    const fpm: string[] = JSON.parse(read('package.json')).build.deb.fpm;
    expect(fpm).toContain(
      'packaging/pi/systemd/bpm-escrime-init.service=/lib/systemd/system/bpm-escrime-init.service'
    );
    expect(fpm).toContain('packaging/pi/bin/bpm-escrime-server=/usr/bin/bpm-escrime-server');
  });
});

describe('bpm-escrime-server --reset-admin-password (ADR-0075 § 4)', () => {
  let dir: string;
  let log: string;
  const fake = (name: string, body: string) => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, `#!/bin/bash\n${body}\n`, { mode: 0o755 });
    return f;
  };
  const run = (args: string[], opts: { app?: string; uid?: number } = {}) => {
    return spawnSync('bash', [WRAPPER, ...args], {
      env: {
        PATH: process.env.PATH,
        BPM_SYSTEMCTL: fake('systemctl.sh', `echo "systemctl $*" >> "${log}"`),
        BPM_RUNUSER: fake('runuser.sh', `echo "runuser $*" >> "${log}"; shift 2; shift; exec "$@"`),
        BPM_APP: opts.app ?? fake('app.sh', `echo "app $*" >> "${log}"; echo MOT-DE-PASSE`),
        BPM_ID: fake('id.sh', `echo ${opts.uid ?? 0}`),
      },
      encoding: 'utf8',
    });
  };
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-reset-'));
    log = path.join(dir, 'calls.log');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('autre argument : refusé (code 2), rien lancé', () => {
    const r = run(['--autre']);
    expect(r.status).toBe(2);
    expect(fs.existsSync(log)).toBe(false);
  });

  it('pas root : refusé (pas de réinitialisation sans accès root), rien lancé', () => {
    const r = run(['--reset-admin-password'], { uid: 1000 });
    expect(r.status).toBe(1);
    expect(fs.existsSync(log)).toBe(false);
  });

  it('root : service arrêté, commande lancée sous bpm, mot de passe sur la sortie du terminal, service relancé', () => {
    const r = run(['--reset-admin-password']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('MOT-DE-PASSE');
    const calls = fs.readFileSync(log, 'utf8').trim().split('\n');
    expect(calls[0]).toBe('systemctl stop bpm-escrime-server');
    expect(calls[1]).toContain(
      'runuser -u bpm -- env HOME=/var/lib/bpm-escrime BPM_ESCRIME_IMAGE=1'
    );
    expect(calls[2]).toBe('app --reset-admin-password --ozone-platform=headless');
    expect(calls[3]).toBe('systemctl start bpm-escrime-server');
  });

  it('refus de la commande : code 1 conservé, service quand même relancé', () => {
    const app = fake('app-refus.sh', `echo "app $*" >> "${log}"; exit 1`);
    const r = run(['--reset-admin-password'], { app });
    expect(r.status).toBe(1);
    expect(fs.readFileSync(log, 'utf8')).toContain('systemctl start bpm-escrime-server');
  });

  it('aucune redirection du mot de passe vers un fichier ou un journal', () => {
    const src = read('packaging/pi/bin/bpm-escrime-server');
    expect(src).not.toMatch(/logger|journalctl|>>|> *\/|tee /);
  });
});
