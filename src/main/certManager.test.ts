import { describe, it, expect } from 'vitest';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { generate } from 'selfsigned';
import { buildAltNames, CERT_VALIDITY_DAYS, ensureCert } from './certManager';

describe('certManager', () => {
  it('ensureCert : un certificat trop long (ancien 10 ans) est régénéré (iOS, #polling HTTPS)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-cert-'));
    try {
      const notAfterDate = new Date();
      notAfterDate.setDate(notAfterDate.getDate() + 3650);
      const old = await generate([{ name: 'commonName', value: 'old' }], {
        notAfterDate,
        keySize: 2048,
        algorithm: 'sha256',
      });
      fs.mkdirSync(path.join(dir, 'certs'));
      fs.writeFileSync(path.join(dir, 'certs', 'server.pem'), old.cert);
      fs.writeFileSync(path.join(dir, 'certs', 'server.key'), old.private);

      const fresh = await ensureCert(dir);
      expect(fresh.cert).not.toBe(old.cert);
      const days =
        (Date.parse(new crypto.X509Certificate(fresh.cert).validTo) - Date.now()) / 86_400_000;
      expect(days).toBeLessThanOrEqual(CERT_VALIDITY_DAYS + 1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it('buildAltNames : localhost, loopback et IPv4 externes uniquement', () => {
    const names = buildAltNames({
      lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true } as os.NetworkInterfaceInfo],
      eth0: [
        { family: 'IPv4', address: '192.168.1.20', internal: false } as os.NetworkInterfaceInfo,
        { family: 'IPv6', address: 'fe80::1', internal: false } as os.NetworkInterfaceInfo,
      ],
    });
    expect(names).toEqual([
      { type: 2, value: 'localhost' },
      { type: 7, ip: '127.0.0.1' },
      { type: 7, ip: '192.168.1.20' },
    ]);
  });

  it('ensureCert génère un certificat avec SAN réels, puis le réutilise', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-cert-'));
    try {
      const first = await ensureCert(dir);
      const x509 = new crypto.X509Certificate(first.cert);
      expect(x509.subjectAltName).toContain('DNS:localhost');
      expect(x509.subjectAltName).toContain('IP Address:127.0.0.1');
      expect(x509.subjectAltName).not.toContain('0.0.0.0');
      expect(first.fingerprint).toBe(x509.fingerprint256);

      const second = await ensureCert(dir);
      expect(second.fingerprint).toBe(first.fingerprint);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it('ensureCert : deux appels simultanés au premier démarrage, un seul certificat (#1982)', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-cert-'));
    try {
      const [served, shown] = await Promise.all([ensureCert(dir), ensureCert(dir)]);
      expect(shown.fingerprint).toBe(served.fingerprint);
      expect((await ensureCert(dir)).fingerprint).toBe(served.fingerprint);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
