/**
 * BPM - Escrime - Registre des serveurs distants actifs (extrait de main.ts, #1155) :
 * un serveur par compétition (+ mode entraînement), ports réservés.
 * Licensed under GPL-3.0
 */
import type { RemoteScoreServer } from './remoteScoreServer';
import { getSharedMainWindow } from './mainWindowRef';
import { publishRemoteClients } from './engine/api/events';
import type { ConnectedClient } from '../shared/types/preload';

// Remote score servers — one per competition (key = competitionId)
export const remoteServers = new Map<
  string,
  {
    server: RemoteScoreServer;
    port: number;
    host: string;
    useHttps: boolean;
    certFingerprint?: string;
  }
>();
export const usedPorts = new Set<number>();

/** Auditeurs d'un changement des serveurs en marche (annonce mDNS, docs/adr/0029) */
const changeListeners = new Set<() => void>();

export function onRemoteServersChanged(listener: () => void): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

/** Serveur démarré, arrêté ou déplacé : prévient les auditeurs */
export function notifyRemoteServersChanged(): void {
  for (const l of changeListeners) l();
}

// Port libre à partir de 8066 : sondage du poste dans remote/portProbe.ts (#2423)

export function stopRemoteServer(competitionId: string): boolean {
  const entry = remoteServers.get(competitionId);
  if (!entry) return false;
  entry.server.stop();
  usedPorts.delete(entry.port);
  remoteServers.delete(competitionId);
  notifyRemoteServersChanged();
  return true;
}

/**
 * Publie la liste des clients (abonnement onRemoteClients), avec l'id de compétition du serveur
 * émetteur (#1292). Sans fenêtre principale, rien n'est émis, comme l'ancien envoi IPC.
 */
export function sendClientListToWindow(
  server: RemoteScoreServer,
  clients: ConnectedClient[]
): void {
  if (!getSharedMainWindow()) return;
  const owner = [...remoteServers].find(([, e]) => e.server === server)?.[0] ?? null;
  publishRemoteClients({ competitionId: owner, clients });
}
