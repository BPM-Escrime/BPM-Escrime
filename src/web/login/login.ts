/**
 * Page /login du poste en --server (ADR-0060 lot 5). Aucun script en ligne (CSP) : ce fichier
 * est l'entrée `login` de webpack.web.config.js. Le jeton renvoyé par la route est ignoré : le
 * navigateur garde le cookie HttpOnly posé par la réponse (ADR-0029, ADR-0060).
 * Licensed under GPL-3.0
 */
import { FIRST_SETUP_LATER_KEY } from '../../shared/domain/stations/firstSetup';
import { loginMessages } from './messages';

const MSG = loginMessages(navigator.language);
const LOGIN_PATH = '/api/station/login';
const PASSWORD_PATH = '/api/station/password';
const HOME = '/';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const loginForm = $<HTMLFormElement>('login-form');
const changeForm = $<HTMLFormElement>('change-form');
const status = $<HTMLParagraphElement>('login-status');

function say(text: string): void {
  status.textContent = text;
}

function applyTexts(): void {
  document.title = `BPM - Escrime · ${MSG.title}`;
  $('login-title').textContent = MSG.title;
  $('change-hint').textContent = MSG.changeHint;
  $('login-submit').textContent = MSG.submit;
}

interface Reply {
  status: number;
  body: { success?: boolean; error?: string; message?: string } | null;
}

async function post(path: string, payload: unknown): Promise<Reply> {
  const res = await fetch(path, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = (await res.json().catch(() => null)) as Reply['body'];
  return { status: res.status, body };
}

/** Message affiché pour une réponse d'échec (le texte du serveur n'est jamais affiché tel quel) */
function failureText(reply: Reply): string {
  if (reply.status === 429) return MSG.limited;
  if (reply.status === 403) return MSG.closed;
  if (reply.status === 401) return MSG.invalid;
  if (reply.status === 400 && reply.body?.message) return reply.body.message;
  return MSG.unreachable;
}

function field(form: HTMLFormElement, name: string): string {
  return (form.elements.namedItem(name) as HTMLInputElement | null)?.value ?? '';
}

let pending: { login: string; password: string } | null = null;

async function signIn(login: string, password: string): Promise<Reply> {
  return post(LOGIN_PATH, { login, password });
}

loginForm.addEventListener('submit', async event => {
  event.preventDefault();
  const login = field(loginForm, 'login').trim();
  const password = field(loginForm, 'password');
  const reply = await signIn(login, password).catch(() => null);
  if (!reply) return say(MSG.unreachable);
  if (reply.status === 200 && reply.body?.success) {
    sessionStorage.removeItem(FIRST_SETUP_LATER_KEY);
    window.location.replace(HOME);
    return;
  }
  if (reply.status === 403 && reply.body?.error === 'password_change_required') {
    // Compte initial : changement du mot de passe avant toute session (ADR-0060)
    pending = { login, password };
    loginForm.hidden = true;
    changeForm.hidden = false;
    say('');
    return;
  }
  say(failureText(reply));
});

changeForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!pending) return;
  const newPassword = field(changeForm, 'newPassword');
  if (newPassword !== field(changeForm, 'confirm')) {
    return say(MSG.mismatch);
  }
  const changed = await post(PASSWORD_PATH, {
    login: pending.login,
    password: pending.password,
    newPassword,
  }).catch(() => null);
  if (!changed) return say(MSG.unreachable);
  if (changed.status !== 200 || !changed.body?.success) return say(failureText(changed));
  say(MSG.changed);
  const reply = await signIn(pending.login, newPassword).catch(() => null);
  pending = null;
  if (reply?.status === 200 && reply.body?.success) {
    sessionStorage.removeItem(FIRST_SETUP_LATER_KEY);
    window.location.replace(HOME);
    return;
  }
  say(reply ? failureText(reply) : MSG.unreachable);
});

applyTexts();
