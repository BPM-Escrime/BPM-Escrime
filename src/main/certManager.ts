/**
 * BPM - Escrime - TLS Certificate Manager
 * Generates and persists a self-signed certificate for the HTTPS remote score server.
 * Licensed under GPL-3.0
 */

import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import * as os from 'os';
import { generate } from 'selfsigned';

export interface CertBundle {
  cert: string;
  key: string;
  /** SHA-256 fingerprint in XX:XX:... format */
  fingerprint: string;
}

function computeFingerprint(certPem: string): string {
  const der = crypto
    .createHash('sha256')
    .update(
      Buffer.from(
        certPem.replace(/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\n|\r/g, ''),
        'base64'
      )
    )
    .digest('hex')
    .toUpperCase();
  return der.match(/.{2}/g)!.join(':');
}

/** SAN : localhost + adresses IPv4 de la machine au moment de la génération. */
export function buildAltNames(
  interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()
): Array<{ type: 2; value: string } | { type: 7; ip: string }> {
  const ips = new Set<string>(['127.0.0.1']);
  for (const list of Object.values(interfaces)) {
    for (const iface of list ?? []) {
      if (iface.family === 'IPv4' && !iface.internal) ips.add(iface.address);
    }
  }
  return [{ type: 2, value: 'localhost' }, ...Array.from(ips, ip => ({ type: 7 as const, ip }))];
}

/**
 * Génération en cours par dossier : deux appels simultanés au premier démarrage (serveur
 * distant et affichage de l'empreinte) produisaient deux certificats, l'un servi, l'autre
 * enregistré ; l'empreinte montrée au poste client ne correspondait plus (#1982).
 */
const pending = new Map<string, Promise<CertBundle>>();

export function ensureCert(userDataPath: string): Promise<CertBundle> {
  const running = pending.get(userDataPath);
  if (running) return running;
  const job = loadOrCreateCert(userDataPath).finally(() => pending.delete(userDataPath));
  pending.set(userDataPath, job);
  return job;
}

async function loadOrCreateCert(userDataPath: string): Promise<CertBundle> {
  const certsDir = path.join(userDataPath, 'certs');
  const certPath = path.join(certsDir, 'server.pem');
  const keyPath = path.join(certsDir, 'server.key');

  // Lecture directe (pas d'existsSync puis read/write : CodeQL js/file-system-race)
  try {
    const cert = fs.readFileSync(certPath, 'utf-8');
    const key = fs.readFileSync(keyPath, 'utf-8');
    return { cert, key, fingerprint: computeFingerprint(cert) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }

  fs.mkdirSync(certsDir, { recursive: true });

  const attrs = [{ name: 'commonName', value: 'BPM-Escrime-LAN' }];
  const notAfterDate = new Date();
  notAfterDate.setDate(notAfterDate.getDate() + 3650);
  const generated = await generate(attrs, {
    notAfterDate,
    keySize: 2048,
    algorithm: 'sha256',
    extensions: [{ name: 'subjectAltName', altNames: buildAltNames() }],
  });

  fs.writeFileSync(certPath, generated.cert, { mode: 0o600 });
  fs.writeFileSync(keyPath, generated.private, { mode: 0o600 });

  return {
    cert: generated.cert,
    key: generated.private,
    fingerprint: computeFingerprint(generated.cert),
  };
}
