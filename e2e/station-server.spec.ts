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

/** Arguments communs : application réelle, profil dédié, backend headless sous Linux */
const electronArgs = (userData: string, extra: string[]): string[] => [
  ROOT,
  `--user-data-dir=${userData}`,
  ...(process.platform === 'linux' ? ['--ozone-platform=headless'] : []),
  ...sandboxArgs(),
  ...extra,
];

/** Jeton MCP du profil : `--mcp-print-config --mcp-new-token`, sortie standard, puis fin */
async function readMcpToken(userData: string): Promise<string> {
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(
    ELECTRON,
    electronArgs(userData, ['--headless', '--mcp-print-config', '--mcp-new-token']),
    {
      env,
      stdio: ['ignore', 'pipe', 'inherit'],
    }
  );
  let out = '';
  child.stdout!.on('data', (d: Buffer) => (out += d.toString()));
  const code = await new Promise<number | null>(resolve => child.on('exit', resolve));
  expect(code).toBe(0);
  const config = JSON.parse(out) as {
    mcpServers: Record<string, { headers: { Authorization: string } }>;
  };
  return config.mcpServers['bpm-escrime'].headers.Authorization.replace(/^Bearer /, '');
}

test('rendu PDF réel : export_results depuis le serveur --server (ADR-0060, chemin printToPDF)', async () => {
  test.setTimeout(300_000);
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-e2e-pdf-'));
  // Dossiers accessibles à l'agent par défaut : Documents, Téléchargements, Bureau
  const documents = path.join(os.homedir(), 'Documents');
  fs.mkdirSync(documents, { recursive: true });
  const work = fs.mkdtempSync(path.join(documents, 'bp-e2e-pdf-'));
  const mcpPort = randomPort();
  const token = await readMcpToken(userData);
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const { child } = await new Promise<{ child: ChildProcess }>((resolve, reject) => {
    const c = spawn(
      ELECTRON,
      electronArgs(userData, [
        '--server',
        `--server-port=${randomPort()}`,
        '--server-http',
        '--mcp',
        `--mcp-port=${mcpPort}`,
        '--mcp-write',
      ]),
      { env, stdio: ['ignore', 'pipe', 'inherit'] }
    );
    const timer = setTimeout(() => reject(new Error('serveur non démarré')), 120_000);
    let buf = '';
    c.stdout!.on('data', (d: Buffer) => {
      buf += d.toString();
      const m = buf.match(/\{"url":\s*"([^"]+)"\}/);
      if (m) {
        clearTimeout(timer);
        resolve({ child: c });
      }
    });
    c.on('exit', () => reject(new Error('application arrêtée avant le démarrage')));
  });
  let rpcId = 1;
  const mcp = async (method: string, params: Record<string, unknown> = {}) => {
    const res = await fetch(`http://127.0.0.1:${mcpPort}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: rpcId++, method, params }),
    });
    return (await res.json()) as {
      result?: { isError?: boolean; content: Array<{ text: string }> };
      error?: { message: string };
    };
  };
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await mcp('tools/call', { name, arguments: args });
    if (r.error || r.result?.isError)
      throw new Error(`${name} : ${r.error?.message ?? r.result?.content[0].text}`);
    return JSON.parse(r.result!.content[0].text);
  };
  try {
    // Le serveur MCP met quelques secondes à écouter : on garde la dernière réponse pour le diagnostic
    const deadline = Date.now() + 60_000;
    let last: unknown = null;
    for (;;) {
      try {
        const r = await mcp('ping');
        last = r;
        if (r.result !== undefined) break;
      } catch (e) {
        last = String(e);
      }
      if (Date.now() > deadline)
        throw new Error(`MCP sans réponse au ping : ${JSON.stringify(last)}`);
      await new Promise(resolve => setTimeout(resolve, 500));
    }
    const { created } = await tool('create_competition', {
      title: 'E2E PDF',
      date: '2026-12-06',
      weapon: 'E',
      gender: 'M',
      category: 'SEN',
      // Poules seules : le classement final est celui des poules (pas de tableau à jouer)
      templateId: 'bpm/E/SEN/ind/pools_only',
    });
    const competitionId = created.id as string;
    const file = path.join(work, 'tireurs.txt');
    fs.writeFileSync(
      file,
      ['DUPONT;Jean', 'MARTIN;Paul', 'DURAND;Luc', 'PETIT;Marc', 'ROUX;Eric', 'BLANC;Hugo'].join(
        '\n'
      )
    );
    await tool('import_fencers', { competitionId, path: file });
    const fencers = (await tool('list_fencers', { competitionId })).map(
      (f: { id: unknown }) => f.id
    );
    await tool('check_in', { competitionId, fencers, present: true });
    await tool('generate_pools', { competitionId });
    for (let guard = 0; guard < 50; guard++) {
      const ready = (await tool('list_matches', { competitionId, state: 'ready' })).filter(
        (m: { kind: string }) => m.kind === 'pool'
      );
      if (ready.length === 0) break;
      for (const m of ready)
        await tool('record_score', {
          competitionId,
          matchId: m.matchId,
          scoreA: 5,
          scoreB: 2,
        });
    }
    const pdfPath = path.join(work, 'resultats.pdf');
    await tool('export_results', { competitionId, format: 'pdf', path: pdfPath });
    expect(fs.readFileSync(pdfPath).subarray(0, 5).toString()).toBe('%PDF-');
  } finally {
    child.kill();
    await new Promise(resolve => child.on('exit', resolve));
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 });
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 5 });
  }
});
