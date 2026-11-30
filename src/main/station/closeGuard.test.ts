/**
 * Fermeture du poste serveur avec des postes clients connectés (#2483, docs/adr/0029) :
 * confirmation listant les sessions, « Annuler » par défaut, « Fermer quand même » déconnecte
 * puis quitte ; rien sans session, sans fenêtre, sur macOS à la croix, ni à l'installation
 * d'une mise à jour.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  allowQuit,
  CLOSE_ANYWAY,
  closeConfirmation,
  createCloseGuard,
  registerCloseGuard,
  type ClientSessionInfo,
} from './closeGuard';

const LABELS = {
  title: 'Postes clients connectés',
  message: '{count} poste(s) client(s) connecté(s) au mode serveur. Fermer BPM - Escrime ?',
  session: '{login} — {address} — connecté à {time}',
  detail: 'Fermer déconnecte ces postes clients.',
  cancel: 'Annuler',
  closeAnyway: 'Fermer quand même',
};
const time = (ms: number) => `t${ms}`;
const S1: ClientSessionInfo = { login: 'assistant-2', address: '192.168.1.21', connectedAt: 20 };
const S2: ClientSessionInfo = { login: 'assistant-1', address: '192.168.1.20', connectedAt: 10 };

function guard(
  over: {
    sessions?: ClientSessionInfo[];
    answer?: number;
    platform?: NodeJS.Platform;
    hasWindow?: boolean;
  } = {}
) {
  const ask = vi.fn(async () => over.answer ?? 0);
  const disconnectClients = vi.fn(async () => undefined);
  const quit = vi.fn();
  const g = createCloseGuard({
    sessions: () => over.sessions ?? [S1, S2],
    labels: () => LABELS,
    formatTime: time,
    hasWindow: () => over.hasWindow ?? true,
    ask,
    disconnectClients,
    quit,
    platform: over.platform ?? 'linux',
  });
  return { g, ask, disconnectClients, quit };
}
const event = () => ({ preventDefault: vi.fn() });
const flush = () => new Promise(r => setTimeout(r, 0));

describe('confirmation de fermeture du poste serveur (#2483)', () => {
  it('sessions listées par heure de connexion ; Annuler par défaut et à Échap', () => {
    expect(closeConfirmation([S1, S2], LABELS, time)).toEqual({
      type: 'warning',
      title: 'Postes clients connectés',
      message: '2 poste(s) client(s) connecté(s) au mode serveur. Fermer BPM - Escrime ?',
      detail: [
        '• assistant-1 — 192.168.1.20 — connecté à t10',
        '• assistant-2 — 192.168.1.21 — connecté à t20',
        '',
        'Fermer déconnecte ces postes clients.',
      ].join('\n'),
      buttons: ['Annuler', 'Fermer quand même'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    expect(closeConfirmation([], LABELS, time)).toBeNull();
  });

  it('croix : Annuler garde l’application, aucun poste client déconnecté', async () => {
    const { g, ask, disconnectClients, quit } = guard({ answer: 0 });
    const e = event();
    g.onWindowClose(e);
    expect(e.preventDefault).toHaveBeenCalled();
    await flush();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(disconnectClients).not.toHaveBeenCalled();
    expect(quit).not.toHaveBeenCalled();
  });

  it('Fermer quand même : postes clients déconnectés, puis arrêt sans nouvelle question', async () => {
    const { g, ask, disconnectClients, quit } = guard({ answer: CLOSE_ANYWAY });
    const e = event();
    expect(g.onBeforeQuit(e)).toBe(true);
    expect(e.preventDefault).toHaveBeenCalled();
    await flush();
    expect(disconnectClients).toHaveBeenCalled();
    expect(quit).toHaveBeenCalledTimes(1);
    // Arrêt relancé par quit() : passe, fenêtre comprise
    const again = event();
    expect(g.onBeforeQuit(again)).toBe(false);
    g.onWindowClose(again);
    expect(again.preventDefault).not.toHaveBeenCalled();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('Quitter (menu, raccourci) pendant une question en cours : une seule question', async () => {
    const { g, ask } = guard();
    g.onWindowClose(event());
    const e = event();
    expect(g.onBeforeQuit(e)).toBe(true);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(ask).toHaveBeenCalledTimes(1);
    await flush();
  });

  it('sans session, sans fenêtre (--headless), macOS à la croix : pas de confirmation', () => {
    for (const g of [guard({ sessions: [] }).g, guard({ hasWindow: false }).g]) {
      const e = event();
      expect(g.onBeforeQuit(e)).toBe(false);
      g.onWindowClose(e);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    const mac = guard({ platform: 'darwin' });
    const e = event();
    mac.g.onWindowClose(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
    // Quitter sur macOS : confirmation
    expect(mac.g.onBeforeQuit(event())).toBe(true);
  });

  it('installation d’une mise à jour : arrêt sans confirmation (allowQuit)', () => {
    const { g, ask } = guard();
    registerCloseGuard(g);
    try {
      allowQuit();
      const e = event();
      expect(g.onBeforeQuit(e)).toBe(false);
      expect(ask).not.toHaveBeenCalled();
    } finally {
      registerCloseGuard(null);
    }
  });
});
