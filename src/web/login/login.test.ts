// @vitest-environment jsdom
/**
 * Page /login du poste en --server (#2578, ADR-0060 lot 5) : parcours réel de login.ts dans jsdom,
 * fetch simulé. Le jeton renvoyé n'est jamais lu ni stocké par la page.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { loginMessages } from './messages';

const MSG = loginMessages('en-US');
const TEMPLATE = fs.readFileSync(path.join(__dirname, 'login.html'), 'utf8');
const BODY = TEMPLATE.match(/<body>([\s\S]*)<\/body>/)![1];

type Call = { url: string; body: Record<string, unknown> };
let calls: Call[];
let replace: ReturnType<typeof vi.fn>;

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function mockFetch(...replies: Response[]) {
  const queue = [...replies];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      const next = queue.shift();
      if (!next) throw new Error(`réponse non prévue pour ${url}`);
      return next;
    })
  );
}

async function loadPage() {
  vi.resetModules();
  await import('./login');
}

const $ = (id: string) => document.getElementById(id) as HTMLElement;
const input = (id: string, value: string) => {
  (document.getElementById(id) as HTMLInputElement).value = value;
};
const submit = (id: string) =>
  $(id).dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));

beforeEach(async () => {
  calls = [];
  replace = vi.fn();
  Object.defineProperty(window, 'location', {
    value: { ...window.location, replace },
    writable: true,
    configurable: true,
  });
  document.body.innerHTML = BODY;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('page /login du poste (--server)', () => {
  it('connexion : la marque « Plus tard » de l’assistant est effacée (docs/adr/0099 § 2)', async () => {
    sessionStorage.setItem('bpm-first-setup-later', '1');
    mockFetch(reply(200, { success: true, token: 'x' }));
    await loadPage();
    input('login-id', 'admin');
    input('login-pwd', 'secret-1');
    submit('login-form');
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(sessionStorage.getItem('bpm-first-setup-later')).toBeNull();
  });

  it('identifiants justes : connexion puis retour à l’accueil', async () => {
    mockFetch(reply(200, { success: true, token: 'x' }));
    await loadPage();
    input('login-id', 'admin');
    input('login-pwd', 'secret-1');
    submit('login-form');
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(calls[0]).toEqual({
      url: '/api/station/login',
      body: { login: 'admin', password: 'secret-1' },
    });
  });

  it('compte initial : formulaire de changement, pas de session tant que le mot de passe n’est pas changé', async () => {
    mockFetch(reply(403, { success: false, error: 'password_change_required' }));
    await loadPage();
    input('login-id', 'admin');
    input('login-pwd', 'admin');
    submit('login-form');
    await vi.waitFor(() => expect(($('change-form') as HTMLFormElement).hidden).toBe(false));
    expect(($('login-form') as HTMLFormElement).hidden).toBe(true);
    expect(replace).not.toHaveBeenCalled();
    expect($('change-hint').textContent).toBe(MSG.changeHint);
  });

  it('changement : nouveau mot de passe envoyé, puis connexion avec lui, puis accueil', async () => {
    sessionStorage.setItem('bpm-first-setup-later', '1');
    mockFetch(
      reply(403, { success: false, error: 'password_change_required' }),
      reply(200, { success: true }),
      reply(200, { success: true, token: 'x' })
    );
    await loadPage();
    input('login-id', 'admin');
    input('login-pwd', 'admin');
    submit('login-form');
    await vi.waitFor(() => expect(($('change-form') as HTMLFormElement).hidden).toBe(false));
    input('change-new', 'Nouveau-mot-2026');
    input('change-confirm', 'Nouveau-mot-2026');
    submit('change-form');
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(sessionStorage.getItem('bpm-first-setup-later')).toBeNull();
    expect(calls[1]).toEqual({
      url: '/api/station/password',
      body: { login: 'admin', password: 'admin', newPassword: 'Nouveau-mot-2026' },
    });
    expect(calls[2].body).toEqual({ login: 'admin', password: 'Nouveau-mot-2026' });
  });

  it('confirmation différente : refusé sans appel au serveur', async () => {
    mockFetch(reply(403, { success: false, error: 'password_change_required' }));
    await loadPage();
    input('login-id', 'admin');
    input('login-pwd', 'admin');
    submit('login-form');
    await vi.waitFor(() => expect(($('change-form') as HTMLFormElement).hidden).toBe(false));
    input('change-new', 'Nouveau-mot-2026');
    input('change-confirm', 'autre');
    submit('change-form');
    await vi.waitFor(() => expect($('login-status').textContent).toBe(MSG.mismatch));
    expect(calls.length).toBe(1);
  });

  it('échecs : identifiants faux, trop de tentatives, poste sans compte', async () => {
    mockFetch(
      reply(401, { success: false, error: 'invalid_credentials' }),
      reply(429, { success: false }),
      reply(403, { success: false, closed: true })
    );
    await loadPage();
    input('login-id', 'x');
    input('login-pwd', 'y');
    submit('login-form');
    await vi.waitFor(() => expect($('login-status').textContent).toBe(MSG.invalid));
    submit('login-form');
    await vi.waitFor(() => expect($('login-status').textContent).toBe(MSG.limited));
    submit('login-form');
    await vi.waitFor(() => expect($('login-status').textContent).toBe(MSG.closed));
    expect(replace).not.toHaveBeenCalled();
  });

  it('le jeton de la réponse n’est ni lu, ni stocké, ni affiché par la page', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    mockFetch(reply(200, { success: true, token: 'JETON-SECRET-123' }));
    await loadPage();
    input('login-id', 'admin');
    input('login-pwd', 'secret-1');
    submit('login-form');
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/'));
    expect(setItem).not.toHaveBeenCalled();
    expect(document.body.innerHTML).not.toContain('JETON-SECRET-123');
  });
});
