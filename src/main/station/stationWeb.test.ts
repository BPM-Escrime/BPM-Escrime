/**
 * Application web du poste en --server (#2578, ADR-0060 lot 5) : `/` protégée par le cookie,
 * `/login` sans script en ligne, CSP de page, fichiers statiques du build.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import type { AddressInfo } from 'net';
import type { Server } from 'http';
import { createStationAccounts, type StationAccounts } from '../stationAccounts';
import { STATION_COOKIE } from './stationApi';
import { registerStationWeb, stationWebDir } from './stationWeb';

let dir: string;
let webDir: string;
let accounts: StationAccounts;
let server: Server;
let base: string;

beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bpm-web-'));
  webDir = path.join(dir, 'web');
  fs.mkdirSync(webDir);
  fs.writeFileSync(path.join(webDir, 'index.html'), '<!DOCTYPE html><div id="root"></div>');
  fs.writeFileSync(
    path.join(webDir, 'login.html'),
    '<!DOCTYPE html><form id="login-form"></form><script defer src="/login.js"></script>'
  );
  fs.writeFileSync(path.join(webDir, 'web.js'), 'console.log("web");');
  accounts = createStationAccounts(() => dir, undefined, { serverMode: true });
  const app = express();
  registerStationWeb(app, { dir: webDir, accounts: () => accounts });
  server = await new Promise<Server>(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(dir, { recursive: true, force: true });
});

const get = (p: string, cookie?: string) =>
  fetch(`${base}${p}`, { redirect: 'manual', headers: cookie ? { cookie } : {} });

function sessionCookie(): string {
  const account = accounts.create({
    login: 'w1',
    password: 'mot-de-passe-solide-1',
    role: 'assistant',
  });
  const session = accounts.openSession(account.id);
  return `${STATION_COOKIE}=${session.token}`;
}

describe('application web du poste (--server, ADR-0060 lot 5)', () => {
  it('/ sans session : redirigée vers /login, index non servi', async () => {
    for (const p of ['/', '/index.html']) {
      const res = await get(p);
      expect(res.status).toBe(302);
      expect(res.headers.get('location')).toBe('/login');
    }
  });

  it('/ avec une session valide : coquille servie, sans cache', async () => {
    const res = await get('/', sessionCookie());
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('id="root"');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('content-security-policy')).toContain("script-src 'self'");
  });

  it('cookie inconnu : refusé comme une absence de cookie', async () => {
    const res = await get('/', `${STATION_COOKIE}=jeton-inconnu`);
    expect(res.status).toBe(302);
  });

  it('/login : page sans script en ligne, CSP stricte', async () => {
    const res = await get('/login');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('id="login-form"');
    // Aucun <script> sans src (CSP sans unsafe-inline pour les scripts)
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    const csp = res.headers.get('content-security-policy') ?? '';
    const scriptSrc = csp.split('; ').find(d => d.startsWith('script-src')) ?? '';
    expect(scriptSrc).toBe("script-src 'self'");
    expect(csp).toContain("object-src 'none'");
  });

  it('fichiers du build servis, index.html jamais par la voie statique', async () => {
    const js = await get('/web.js');
    expect(js.status).toBe(200);
    expect(js.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect((await get('/login.html')).status).toBe(200);
    // Pas de fichier inconnu : 404
    expect((await get('/absent.js')).status).toBe(404);
  });
});

describe('stationWebDir', () => {
  it('dossier retenu : le premier qui contient index.html ; aucun : undefined', () => {
    expect(stationWebDir([path.join(dir, 'nope'), webDir])).toBe(webDir);
    expect(stationWebDir([path.join(dir, 'nope')])).toBeUndefined();
  });
});

describe('point d’appel unique (ADR-0060 lot 5)', () => {
  it('registerStationWeb n’est appelé que par le serveur du poste', () => {
    const root = path.join(__dirname, '..');
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const f = path.join(d, e.name);
        if (e.isDirectory()) walk(f);
        else if (f.endsWith('.ts') && !f.endsWith('.test.ts')) files.push(f);
      }
    };
    walk(root);
    const callers = files
      .filter(f => fs.readFileSync(f, 'utf8').includes('registerStationWeb('))
      .map(f => path.relative(root, f));
    expect(callers.sort()).toEqual(['station/stationServer.ts', 'station/stationWeb.ts']);
  });
});

describe('configuration Webpack de l’application web (ADR-0060 lot 5)', () => {
  it('entrées web et login, cible web, sortie dist/web servie sous /', () => {
    const require = createRequire(__filename);
    const config = require('../../../webpack.web.config.js');
    expect(config.target).toBe('web');
    expect(Object.keys(config.entry).sort()).toEqual(['login', 'web']);
    expect(config.entry.web).toMatch(/src\/renderer\/web\/index\.tsx$/);
    expect(config.entry.login).toMatch(/src\/web\/login\/login\.ts$/);
    expect(config.output.path).toMatch(/dist[\\/]web$/);
    expect(config.output.publicPath).toBe('/');
  });
});
