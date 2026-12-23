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

function run(opts: {
  ready: boolean;
  installFailsFor?: string;
  timeout?: number;
  rootUid?: number;
  killOnRestart?: boolean;
  corruptCopy?: boolean;
  tearCurrent?: boolean;
}) {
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
    `#!/bin/bash\necho "systemctl $*" >> "${log}"\n${opts.killOnRestart ? 'kill -KILL $PPID\n' : ''}`,
    {
      mode: 0o755,
    }
  );
  fs.writeFileSync(
    path.join(base, 'journalctl.sh'),
    opts.ready ? '#!/bin/bash\necho "[Headless] Prêt, sans fenêtre"\n' : '#!/bin/bash\nexit 0\n',
    { mode: 0o755 }
  );
  fs.mkdirSync(path.join(base, 'bin'), { recursive: true });
  // Faux cp : altère la copie dans staging/ (le dépôt, lui, reste intact)
  if (opts.corruptCopy) {
    fs.writeFileSync(
      path.join(base, 'bin/cp'),
      '#!/bin/bash\n/bin/cp "$@" || exit $?\nfor last; do :; done\n' +
        'case "$last" in */staging/pending.deb) echo altéré >> "$last";; esac\n',
      { mode: 0o755 }
    );
  }
  // Faux cp : une copie directe sur current.deb est tronquée puis l'assistant est tué (coupure)
  if (opts.tearCurrent) {
    fs.writeFileSync(
      path.join(base, 'bin/cp'),
      '#!/bin/bash\nfor last; do :; done\n' +
        'case "$last" in */rollback/current.deb) : > "$last"; kill -KILL $PPID; exit 137;; esac\n' +
        '/bin/cp "$@"\n',
      { mode: 0o755 }
    );
  }
  // Faux logger : journal ordinaire du système, lu par les tests
  fs.mkdirSync(path.join(base, 'bin'), { recursive: true });
  fs.writeFileSync(
    path.join(base, 'bin/logger'),
    `#!/bin/bash\necho "$*" >> "${path.join(base, 'journal.log')}"\n`,
    { mode: 0o755 }
  );
  return spawnSync('bash', [SCRIPT], {
    env: {
      PATH: `${path.join(base, 'bin')}:${process.env.PATH}`,
      BPM_UPDATE_BASE: base,
      // En test, « root » est l'utilisateur courant ; un autre uid simule un dossier détourné
      BPM_ROOT_UID: String(opts.rootUid ?? process.getuid?.() ?? 0),
      BPM_INSTALL_CMD: path.join(base, 'install.sh'),
      BPM_SYSTEMCTL: path.join(base, 'systemctl.sh'),
      BPM_JOURNALCTL: path.join(base, 'journalctl.sh'),
      BPM_SLEEP: 'true',
      BPM_READY_TIMEOUT: String(opts.timeout ?? 4),
    },
    encoding: 'utf8',
  });
}

/** Dépose une mise à jour comme le ferait le serveur : fichier, SHA-256 et marqueur de sauvegarde */
function drop(content: string, opts: { backup?: boolean; sha?: string; marker?: string } = {}) {
  put('update/pending.deb', content);
  put('update/pending.deb.sha256', `${opts.sha ?? sha(content)}  pending.deb\n`);
  if (opts.backup !== false) put('update/pending.backup', opts.marker ?? 'ok');
}

const journal = () => {
  const f = path.join(base, 'journal.log');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
};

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
    drop('v2', { sha: sha('autre') });
    expect(run({ ready: true }).status).toBe(1);
    expect(calls()).toEqual([]);
    expect(fs.existsSync(path.join(base, 'update/pending.deb'))).toBe(false);
  });

  it('sans paquet précédent conservé : refusé (pas de mise à jour sans retour arrière)', () => {
    fs.rmSync(path.join(base, 'rollback/current.deb'));
    drop('v2');
    expect(run({ ready: true }).status).toBe(1);
    expect(calls()).toEqual([]);
  });

  it('mise à jour réussie : installée, redémarrée, devient le paquet courant, précédent gardé', () => {
    drop('v2');
    expect(run({ ready: true }).status).toBe(0);
    expect(calls()).toEqual([
      'install v2',
      'systemctl daemon-reload',
      'systemctl restart bpm-escrime-server',
    ]);
    expect(fs.readFileSync(path.join(base, 'rollback/current.deb'), 'utf8')).toBe('v2');
    expect(fs.readFileSync(path.join(base, 'rollback/previous.deb'), 'utf8')).toBe('v1');
    expect(fs.existsSync(path.join(base, 'update/pending.deb'))).toBe(false);
  });

  it('service jamais « prêt » : retour arrière, le paquet précédent redevient courant', () => {
    drop('v2');
    expect(run({ ready: false }).status).toBe(1);
    expect(calls()).toEqual([
      'install v2',
      'systemctl daemon-reload',
      'systemctl restart bpm-escrime-server',
      'install v1',
      'systemctl daemon-reload',
      'systemctl restart bpm-escrime-server',
    ]);
    expect(fs.readFileSync(path.join(base, 'rollback/current.deb'), 'utf8')).toBe('v1');
    expect(fs.existsSync(path.join(base, 'update/pending.deb'))).toBe(false);
  });

  it('installation échouée : retour au paquet précédent', () => {
    drop('v2');
    expect(run({ ready: true, installFailsFor: 'v2' }).status).toBe(1);
    expect(calls()).toEqual([
      'install v2',
      'install v1',
      'systemctl daemon-reload',
      'systemctl restart bpm-escrime-server',
    ]);
  });

  it('sans marqueur de sauvegarde : refusé (jamais d’installation sans sauvegarde préalable)', () => {
    drop('v2', { backup: false });
    expect(run({ ready: true }).status).toBe(1);
    expect(calls()).toEqual([]);
  });

  it('staging/rollback ou leur parent détournés (autre propriétaire) : refusé, rien installé', () => {
    drop('v2');
    expect(run({ ready: true, rootUid: 987654 }).status).toBe(1);
    expect(calls()).toEqual([]);
  });

  it('parent root, dossiers du service seulement pour bpm (image)', () => {
    const run00 = fs.readFileSync(
      path.resolve(__dirname, '../../../packaging/pi/pi-gen/stage-bpm/00-install/00-run.sh'),
      'utf8'
    );
    expect(run00).toMatch(/-o root -g root -m 755 \/var\/lib\/bpm-escrime\n/);
    expect(run00).not.toMatch(/-o bpm -g bpm \/var\/lib\/bpm-escrime( |\n)/);
    const unit = fs.readFileSync(
      path.resolve(__dirname, '../../../packaging/pi/systemd/bpm-escrime-server.service'),
      'utf8'
    );
    expect(unit).not.toContain('StateDirectory');
  });

  it('interrompu après l’installation : le dépôt reste, le relancer termine la mise à jour', () => {
    drop('v2');
    run({ ready: true, killOnRestart: true });
    expect(fs.existsSync(path.join(base, 'update/pending.deb'))).toBe(true);
    expect(fs.readFileSync(path.join(base, 'rollback/current.deb'), 'utf8')).toBe('v1');
    expect(run({ ready: true }).status).toBe(0);
    expect(fs.readFileSync(path.join(base, 'rollback/current.deb'), 'utf8')).toBe('v2');
    expect(fs.existsSync(path.join(base, 'update/pending.deb'))).toBe(false);
  });

  it('coupure entre le mv et le nettoyage : la relance ne perd pas le paquet précédent', () => {
    // current.deb déjà v2 (mv fait), dépôt encore présent, previous.deb = v1
    put('rollback/current.deb', 'v2');
    put('rollback/previous.deb', 'v1');
    drop('v2');
    expect(run({ ready: true }).status).toBe(0);
    expect(fs.readFileSync(path.join(base, 'rollback/previous.deb'), 'utf8')).toBe('v1');
  });

  it('la marque attendue est bien celle que le moteur écrit au démarrage', () => {
    const main = fs.readFileSync(path.resolve(__dirname, '../main.ts'), 'utf8');
    expect(main).toContain('[Headless] Prêt, sans fenêtre');
    expect(fs.readFileSync(SCRIPT, 'utf8')).toContain('${BPM_READY_MARK:-[Headless] Prêt}');
  });

  it('la cause est écrite au journal ordinaire : refus, installation, retour arrière', () => {
    drop('v2', { sha: sha('autre') });
    run({ ready: true });
    expect(journal()).toContain('SHA-256 du fichier déposé incorrect');
    drop('v2');
    run({ ready: false });
    expect(journal()).toContain("n'a pas annoncé « prêt »");
    expect(journal()).toContain('retour arrière effectué');
  });

  it('compte auteur au journal ordinaire : installée, annulée, identifiants seulement (ADR-0096 § 5)', () => {
    drop('v2', { marker: '2026-12-23T12:00:00.000Z compte-12\n' });
    run({ ready: true });
    expect(journal()).toContain('mise à jour installée (compte compte-12)');
    drop('v3', { marker: '2026-12-23T12:00:00.000Z compte-12\n' });
    run({ ready: false });
    expect(journal()).toContain('mise à jour annulée (compte compte-12)');
    expect(journal()).toContain('retour arrière effectué (compte compte-12)');
  });

  it('marqueur sans compte ou piégé : « inconnu », jamais de caractère exotique au journal', () => {
    drop('v2', { marker: '2026-12-23T12:00:00.000Z $(rm -rf /) ;évil\n' });
    run({ ready: true });
    expect(journal()).toContain('mise à jour installée (compte rm)');
    expect(
      journal()
        .match(/\(compte ([^)]*)\)/g)
        ?.every(m => /^\(compte [A-Za-z0-9-]+\)$/.test(m))
    ).toBe(true);
    drop('v3', { marker: 'ok' });
    run({ ready: true });
    expect(journal()).toContain('(compte inconnu)');
  });

  it('FIFO à la place du dépôt : refusé sans bloquer l’assistant', () => {
    execFileSync('mkfifo', [path.join(base, 'update/pending.deb')]);
    put('update/pending.deb.sha256', `${sha('v2')}  pending.deb\n`);
    put('update/pending.backup', 'ok');
    const r = run({ ready: true });
    expect(r.status).toBe(1);
    expect(calls()).toEqual([]);
  });

  it('copie du paquet précédent impossible : refusé, rien installé', () => {
    drop('v2');
    // previous.deb est un dossier : la copie échoue
    fs.mkdirSync(path.join(base, 'rollback/previous.deb'));
    fs.writeFileSync(path.join(base, 'rollback/previous.deb/x'), 'x');
    expect(run({ ready: true }).status).toBe(1);
    expect(calls()).toEqual([]);
    expect(journal()).toContain('paquet précédent non conservé');
  });

  it('relance après coupure puis service muet : le paquet courant redevient celui qui tourne', () => {
    put('rollback/current.deb', 'v2');
    put('rollback/previous.deb', 'v1');
    drop('v2');
    expect(run({ ready: false }).status).toBe(1);
    expect(fs.readFileSync(path.join(base, 'rollback/current.deb'), 'utf8')).toBe('v1');
  });

  it('retour arrière : les données du poste ne sont pas touchées', () => {
    fs.mkdirSync(path.join(base, 'Documents'));
    fs.writeFileSync(path.join(base, 'Documents/base.bpm'), 'données');
    drop('v2');
    run({ ready: false });
    expect(fs.readFileSync(path.join(base, 'Documents/base.bpm'), 'utf8')).toBe('données');
    const entries = fs.readdirSync(base).filter(n => !/\.(sh|log)$/.test(n) && n !== 'bin');
    expect(entries.sort()).toEqual(['Documents', 'rollback', 'staging', 'update']);
  });

  it('même version redéposée sans previous.deb : refusé (aucun retour arrière possible)', () => {
    put('rollback/current.deb', 'v2');
    drop('v2');
    expect(run({ ready: true }).status).toBe(1);
    expect(calls()).toEqual([]);
    expect(journal()).toContain('previous.deb absent');
  });

  it('le SHA-256 est vérifié sur la copie réservée à root, pas sur le dépôt', () => {
    drop('v2'); // le dépôt correspond à son SHA-256, la copie est altérée en route
    expect(run({ ready: true, corruptCopy: true }).status).toBe(1);
    expect(calls()).toEqual([]);
    expect(journal()).toContain('SHA-256 du fichier déposé incorrect');
  });

  it('retour arrière coupé pendant la copie : jamais de paquet tronqué (copie atomique)', () => {
    drop('v2');
    run({ ready: false, tearCurrent: true });
    // Le retour arrière est terminé malgré le faux cp piégé : current.deb n'est jamais écrit en place
    expect(fs.readFileSync(path.join(base, 'rollback/current.deb'), 'utf8')).toBe('v1');
    expect(fs.readFileSync(path.join(base, 'rollback/previous.deb'), 'utf8')).toBe('v1');
    expect(fs.existsSync(path.join(base, 'rollback/current.deb.new'))).toBe(false);
  });

  it('« prêt » attendu après le redémarrage demandé, pas avant l’installation', () => {
    const src = fs.readFileSync(SCRIPT, 'utf8');
    expect(src.indexOf('$INSTALL_CMD "$PENDING"')).toBeLessThan(src.indexOf('since="$(date'));
    expect(src.indexOf('since="$(date')).toBeLessThan(src.indexOf('wait_ready "$since"'));
  });

  it('dépôt remplacé par un lien symbolique : refusé, rien installé', () => {
    const cible = path.join(base, 'ailleurs.deb');
    fs.writeFileSync(cible, 'v2');
    fs.symlinkSync(cible, path.join(base, 'update/pending.deb'));
    put('update/pending.deb.sha256', `${sha('v2')}  pending.deb\n`);
    put('update/pending.backup', 'ok');
    expect(run({ ready: true }).status).toBe(1);
    expect(calls()).toEqual([]);
  });

  it('paquet précédent remplacé par un lien symbolique : refusé', () => {
    fs.rmSync(path.join(base, 'rollback/current.deb'));
    fs.symlinkSync('/etc/passwd', path.join(base, 'rollback/current.deb'));
    drop('v2');
    expect(run({ ready: true }).status).toBe(1);
    expect(calls()).toEqual([]);
  });

  it('installe la copie réservée à root, pas le fichier du dépôt', () => {
    const src = fs.readFileSync(SCRIPT, 'utf8');
    expect(src).toContain('STAGE_DIR="$BASE/staging"');
    expect(src).toMatch(/\$INSTALL_CMD "\$PENDING"/);
    expect(src).toContain('PENDING="$STAGE_DIR/pending.deb"');
  });

  it('délai par défaut de 120 s et journal ordinaire (logger), pas de journal de sécurité', () => {
    const src = fs.readFileSync(SCRIPT, 'utf8');
    expect(src).toContain('READY_TIMEOUT="${BPM_READY_TIMEOUT:-120}"');
    expect(src).toContain('READY_MARK="${BPM_READY_MARK:-[Headless] Prêt}"');
    expect(src).toMatch(/logger -t "\$LOG_TAG"/);
    expect(src).not.toMatch(/station-audit/);
  });
});

describe('packaging du serveur Pi (docs/adr/0095 § 1, § 2, § 3, § 8)', () => {
  const root = path.resolve(__dirname, '../../..');
  const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');

  it('le .deb embarque l’assistant et les unités ; l’étage pi-gen ne copie aucun code', () => {
    const fpm: string[] = JSON.parse(read('package.json')).build.deb.fpm;
    for (const f of [
      'packaging/pi/bin/bpm-escrime-apply-update',
      'packaging/pi/systemd/bpm-escrime-server.service',
      'packaging/pi/systemd/bpm-escrime-update.path',
      'packaging/pi/systemd/bpm-escrime-update.service',
      'packaging/pi/systemd/bpm-escrime-init.service',
      'packaging/pi/bin/bpm-escrime-server',
    ]) {
      expect(fpm.some(e => e.startsWith(`${f}=`))).toBe(true);
    }
    const run = read('packaging/pi/pi-gen/stage-bpm/00-install/00-run.sh');
    expect(run).not.toMatch(/bpm-escrime-apply-update|packaging|install -m 644 files\/bpm/);
  });

  it('service : --server, utilisateur bpm, redémarrage sur échec, sans xvfb', () => {
    const unit = read('packaging/pi/systemd/bpm-escrime-server.service');
    expect(unit).toContain('--server');
    expect(unit).toContain('--ozone-platform=headless');
    expect(unit).not.toMatch(/xvfb/i);
    expect(unit).toContain('User=bpm');
    expect(unit).toContain('Restart=on-failure');
    expect(unit).toContain('/var/lib/bpm-escrime');
  });

  it('image : SSH désactivé, aucun mot de passe ni clé, staging et rollback réservés à root', () => {
    const run = read('packaging/pi/pi-gen/stage-bpm/00-install/00-run.sh');
    expect(run).toContain('systemctl disable ssh');
    expect(run).toContain('--shell /usr/sbin/nologin');
    expect(run).not.toMatch(/chpasswd|authorized_keys|ssh-keygen|enable ssh/);
    expect(run).toMatch(
      /-o root -g root -m 700 \/var\/lib\/bpm-escrime\/staging \/var\/lib\/bpm-escrime\/rollback/
    );
  });

  it('unattended-upgrades : correctifs de sécurité Debian seulement', () => {
    const conf = read(
      'packaging/pi/pi-gen/stage-bpm/00-install/files/52bpm-unattended-security-only'
    );
    expect(conf).toContain('#clear Unattended-Upgrade::Origins-Pattern');
    expect(conf).toContain('-security,label=Debian-Security');
    expect(conf).not.toMatch(/codename=\$\{distro_codename\},label=Debian"/);
  });

  it('activation : initialisation, service, unité path et unattended-upgrades', () => {
    const run00 = read('packaging/pi/pi-gen/stage-bpm/00-install/00-run.sh');
    expect(run00).toMatch(
      /systemctl enable bpm-escrime-init\.service bpm-escrime-server\.service bpm-escrime-update\.path unattended-upgrades/
    );
    // Le mot de passe aléatoire est livré : plus de garde de construction
    expect(run00).not.toContain('BPM_ACCEPT_DEFAULT_ADMIN');
    const conf = read(
      'packaging/pi/pi-gen/stage-bpm/00-install/files/52bpm-unattended-security-only'
    );
    expect(conf).toContain('APT::Periodic::Unattended-Upgrade "1"');
    const path_ = read('packaging/pi/systemd/bpm-escrime-update.path');
    expect(path_).toContain('PathExists=/var/lib/bpm-escrime/update/pending.deb');
    expect(path_).toContain('Unit=bpm-escrime-update.service');
    expect(read('packaging/pi/systemd/bpm-escrime-update.service')).toContain(
      'ExecStart=/usr/lib/bpm-escrime/bpm-escrime-apply-update'
    );
  });

  it('base Raspberry Pi OS Lite arm64, sans bureau ni dépendance d’affichage en plus', () => {
    const cfg = read('packaging/pi/pi-gen/config');
    expect(cfg).toContain('STAGE_LIST="stage0 stage1 stage2 stage-bpm"');
    expect(cfg).not.toMatch(/stage[345]/);
    expect(cfg).toContain('ENABLE_SSH=0');
    // Aucun mot de passe ni clé figés dans la configuration de l'image
    expect(cfg).not.toMatch(/FIRST_USER_PASS|PUBKEY_SSH|PUBKEY_ONLY_SSH|WPA_PASSWORD/);
    const run00 = read('packaging/pi/pi-gen/stage-bpm/00-install/00-run.sh');
    // Seuls paquets installés : le .deb et unattended-upgrades (ses dépendances sont celles du .deb)
    const installs = run00.match(/apt-get install .*/g) ?? [];
    expect(installs).toEqual(['apt-get install -y /tmp/bpm-escrime.deb unattended-upgrades']);
    expect(run00).not.toMatch(/xorg|xserver|xvfb|wayland|lxde|raspberrypi-ui|desktop/i);
  });

  it('journal du service dans journalctl : aucune redirection de sortie', () => {
    const unit = read('packaging/pi/systemd/bpm-escrime-server.service');
    expect(unit).not.toMatch(/^StandardOutput=|^StandardError=/m);
  });

  it('image arm64 exportée : .deb arm64 exigé, étage BPM exporté', () => {
    const run00 = read('packaging/pi/pi-gen/stage-bpm/00-install/00-run.sh');
    expect(run00).toContain('dpkg-deb -f "$BPM_DEB" Architecture)" = "arm64"');
    expect(read('packaging/pi/pi-gen/stage-bpm/EXPORT_IMAGE')).toContain('IMG_SUFFIX=');
  });
});
