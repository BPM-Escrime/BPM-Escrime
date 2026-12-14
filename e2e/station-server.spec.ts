/**
 * BPM - Escrime - E2E de l'application web du poste en --server (#2578, ADR-0060 lot 6).
 * Lance l'application Electron réelle en --server (sans fenêtre, profil vierge), puis un
 * navigateur parcourt /login : connexion du compte initial admin / admin, changement forcé,
 * arrivée sur l'application. Prérequis : npm run build (pretest:e2e).
 */
import { test, expect, chromium } from '@playwright/test';
import { spawn, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..');
// Binaire Electron installé par npm (même résolution que le paquet `electron`)
const ELECTRON = require('electron') as unknown as string;
const INITIAL = { login: 'admin', password: 'admin' };
const NEW_PASSWORD = 'Poste-e2e-2026';

/** Bac à sable désactivé en CI et sous root (même règle que e2e/electron/app.ts) */
const sandboxArgs = (): string[] =>
  process.env.CI || process.getuid?.() === 0 ? ['--no-sandbox'] : [];

/** Port au hasard dans une plage haute : plusieurs runs ou runners ne se gênent pas */
const randomPort = () => 20000 + Math.floor(Math.random() * 20000);

/** Lance l'application en --server et attend la ligne JSON `{url}` sur la sortie standard */
async function startServer(): Promise<{ url: string; child: ChildProcess; userData: string }> {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-e2e-server-'));
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const port = randomPort();
  const args = [
    ROOT,
    '--server',
    `--server-port=${port}`,
    '--server-http',
    `--user-data-dir=${userData}`,
    // Linux sans écran : backend headless (ligne de commande, avant l'initialisation d'Electron)
    ...(process.platform === 'linux' ? ['--ozone-platform=headless'] : []),
    ...sandboxArgs(),
  ];
  const child = spawn(ELECTRON, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
  const url = await new Promise<string>((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => reject(new Error('serveur --server muet (60 s)')), 60_000);
    child.stdout!.on('data', (chunk: Buffer) => {
      buffer += chunk.toString();
      for (const line of buffer.split('\n')) {
        try {
          const parsed = JSON.parse(line) as { url?: string };
          if (parsed.url) {
            clearTimeout(timer);
            resolve(parsed.url);
            return;
          }
        } catch {
          // ligne de journal, pas du JSON : ignorée
        }
      }
    });
    child.on('exit', code => {
      clearTimeout(timer);
      reject(new Error(`application arrêtée avant le démarrage (code ${code})`));
    });
  });
  return { url, child, userData };
}

test('--server : compte initial, changement forcé, arrivée sur l’application', async () => {
  const { url, child, userData } = await startServer();
  // PW_CHROMIUM : binaire de navigateur déjà installé (sinon celui de Playwright)
  const browser = await chromium.launch({
    args: sandboxArgs(),
    executablePath: process.env.PW_CHROMIUM || undefined,
  });
  try {
    const page = await browser.newPage();
    const consoleErrors: string[] = [];
    page.on('pageerror', err => consoleErrors.push(err.message));

    // Pas de session : la racine renvoie vers /login
    await page.goto(`${url}/`);
    await expect(page).toHaveURL(/\/login$/);

    // Compte initial : le changement est exigé avant toute session
    await page.fill('#login-id', INITIAL.login);
    await page.fill('#login-pwd', INITIAL.password);
    await page.click('#login-submit');
    await expect(page.locator('#change-form')).toBeVisible();
    await expect(page.locator('#login-form')).toBeHidden();

    await page.fill('#change-new', NEW_PASSWORD);
    await page.fill('#change-confirm', NEW_PASSWORD);
    await page.click('#change-submit');

    // Connexion réussie : retour à l'application, cookie HttpOnly posé par le serveur
    await expect(page).toHaveURL(`${url}/`);
    await expect(page.locator('#root')).not.toBeEmpty();
    const cookies = await page.context().cookies();
    const session = cookies.find(c => c.name === 'bp_station_token');
    expect(session?.httpOnly).toBe(true);

    // Le mot de passe par défaut ne redonne plus de session
    const again = await browser.newPage();
    await again.goto(`${url}/login`);
    await again.fill('#login-id', INITIAL.login);
    await again.fill('#login-pwd', INITIAL.password);
    await again.click('#login-submit');
    await expect(again.locator('#login-status')).toHaveText(/incorrect|Wrong/);

    expect(consoleErrors).toEqual([]);
  } finally {
    await browser.close();
    // Attendre la fin du processus avant d'effacer son profil (écritures en cours)
    await new Promise<void>(resolve => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      child.once('exit', () => resolve());
      child.kill();
    });
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 5 });
  }
});

/**
 * Rendu PDF en --server (ADR-0060, « fenêtre cachée du rendu PDF ») : une fenêtre cachée,
 * GPU coupé, sous le même backend headless que le lanceur, produit un PDF valide.
 */
test('rendu PDF : fenêtre cachée, GPU coupé, backend headless (ADR-0060)', async () => {
  test.setTimeout(120_000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-e2e-pdf-'));
  const script = path.join(dir, 'pdf.js');
  const out = path.join(dir, 'rendu.pdf');
  fs.writeFileSync(
    script,
    `const { app, BrowserWindow } = require('electron');
const fs = require('fs');
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('data:text/html,<h1>Poules</h1>');
  fs.writeFileSync(${JSON.stringify(out)}, await win.webContents.printToPDF({ printBackground: true }));
  app.exit(0);
});`
  );
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(
    ELECTRON,
    [
      ...sandboxArgs(),
      ...(process.platform === 'linux' ? ['--ozone-platform=headless'] : []),
      script,
    ],
    { env, stdio: 'ignore' }
  );
  const code = await new Promise<number | null>(resolve => child.on('exit', resolve));
  expect(code).toBe(0);
  expect(fs.readFileSync(out).subarray(0, 5).toString()).toBe('%PDF-');
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
