/**
 * BPM - Escrime - Fermeture du poste serveur avec des postes clients connectés (#2483,
 * docs/adr/0029)
 * Mode Client-Serveur actif et postes clients connectés : la fermeture (croix de la fenêtre,
 * Quitter, raccourci) demande confirmation et liste les sessions (compte, adresse, heure de
 * connexion). « Annuler » est le choix par défaut. « Fermer quand même » déconnecte d'abord les
 * postes clients (retour annoncé au poste seul), puis quitte. Sans session, rien ne change.
 * Pas de confirmation : macOS quand on ferme la fenêtre (l'application reste dans le Dock, le
 * serveur continue), sans fenêtre (`--headless`), installation d'une mise à jour, signal système.
 * Licensed under GPL-3.0
 */

/** Session d'un poste client connecté au serveur du mode Client-Serveur */
export interface ClientSessionInfo {
  login: string;
  address: string;
  /** Heure de connexion (ms) */
  connectedAt: number;
  /** Identifiant de la session (exclure la session appelante d'un contrôle, docs/adr/0106 § 3) */
  sessionId?: string;
}

export interface CloseConfirmLabels {
  title: string;
  /** `{count}` : nombre de sessions */
  message: string;
  /** `{login}`, `{address}`, `{time}` */
  session: string;
  detail: string;
  cancel: string;
  closeAnyway: string;
}

export interface CloseConfirmDialog {
  type: 'warning';
  title: string;
  message: string;
  detail: string;
  buttons: string[];
  defaultId: number;
  cancelId: number;
  noLink: true;
}

/** Bouton « Fermer quand même » ; tout autre choix (Annuler, Échap) garde l'application */
export const CLOSE_ANYWAY = 1;

const fill = (text: string, values: Record<string, string | number>): string =>
  text.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? String(values[key]) : all));

/** Confirmation à montrer, ou null : aucune session connectée */
export function closeConfirmation(
  sessions: ClientSessionInfo[],
  labels: CloseConfirmLabels,
  formatTime: (ms: number) => string
): CloseConfirmDialog | null {
  if (sessions.length === 0) return null;
  const lines = [...sessions]
    .sort((a, b) => a.connectedAt - b.connectedAt)
    .map(s =>
      fill(labels.session, { login: s.login, address: s.address, time: formatTime(s.connectedAt) })
    );
  return {
    type: 'warning',
    title: labels.title,
    message: fill(labels.message, { count: sessions.length }),
    detail: [...lines.map(l => `• ${l}`), '', labels.detail].join('\n'),
    buttons: [labels.cancel, labels.closeAnyway],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
}

/** Événement annulable (Electron : before-quit, close de la fenêtre) */
interface Preventable {
  preventDefault(): void;
}

export interface CloseGuardOptions {
  /** Sessions des postes clients connectés (vide : mode serveur arrêté) */
  sessions: () => ClientSessionInfo[];
  labels: () => CloseConfirmLabels;
  formatTime: (ms: number) => string;
  /** Fenêtre principale ouverte ; sinon (`--headless`) pas de confirmation */
  hasWindow: () => boolean;
  /** Boîte de dialogue native : index du bouton choisi */
  ask: (dialog: CloseConfirmDialog) => Promise<number>;
  /** Déconnecte les postes clients (arrêt du serveur du mode Client-Serveur) */
  disconnectClients: () => Promise<void>;
  quit: () => void;
  platform: NodeJS.Platform;
}

export interface CloseGuard {
  /** before-quit : true si l'arrêt est suspendu (confirmation en cours ou refusée) */
  onBeforeQuit(event: Preventable): boolean;
  /** Croix de la fenêtre principale */
  onWindowClose(event: Preventable): void;
  /** Arrêt sans confirmation (mise à jour, signal système) */
  allowQuit(): void;
}

export function createCloseGuard(opts: CloseGuardOptions): CloseGuard {
  let allowed = false;
  let pending = false;

  /** Demande en cours ou montrée : true si la fermeture est suspendue */
  const confirm = (event: Preventable): boolean => {
    if (allowed || !opts.hasWindow()) return false;
    const dialog = closeConfirmation(opts.sessions(), opts.labels(), opts.formatTime);
    if (!dialog) return false;
    event.preventDefault();
    if (pending) return true;
    pending = true;
    void opts
      .ask(dialog)
      .then(async response => {
        if (response !== CLOSE_ANYWAY) return;
        try {
          await opts.disconnectClients();
        } finally {
          allowed = true;
          opts.quit();
        }
      })
      .catch(() => undefined)
      .finally(() => {
        pending = false;
      });
    return true;
  };

  return {
    onBeforeQuit: event => confirm(event),
    onWindowClose: event => {
      // macOS : la fenêtre se ferme, l'application et le serveur restent (Dock)
      if (opts.platform === 'darwin') return;
      confirm(event);
    },
    allowQuit: () => {
      allowed = true;
    },
  };
}

let current: CloseGuard | null = null;

/** Garde du poste (main.ts) ; lue par les chemins d'arrêt sans confirmation */
export function registerCloseGuard(guard: CloseGuard | null): void {
  current = guard;
}

/** Arrêt voulu sans confirmation : installation d'une mise à jour, signal système */
export function allowQuit(): void {
  current?.allowQuit();
}
