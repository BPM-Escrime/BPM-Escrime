/**
 * BPM - Escrime - Registre des serveurs distants actifs (extrait de main.ts, #1155) :
 * un serveur par compétition (+ mode entraînement), ports réservés.
 * Licensed under GPL-3.0
 */
import type { RemoteScoreServer } from './remoteScoreServer';
import { getSharedMainWindow } from './mainWindowRef';
import { onDtCallChangeEvent, publishRemoteClients } from './engine/api/events';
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
    /** Affichage public HTTP (9066) demandé pour ce serveur (ADR-0065) */
    publicDisplay?: boolean;
  }
>();
export const usedPorts = new Set<number>();

// Port libre à partir de 8066 : sondage du poste dans remote/portProbe.ts (#2423)

export function stopRemoteServer(competitionId: string): boolean {
  const entry = remoteServers.get(competitionId);
  if (!entry) return false;
  entry.server.stop();
  usedPorts.delete(entry.port);
  remoteServers.delete(competitionId);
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

/**
 * Appel du DT acquitté depuis n'importe quel poste (écran, poste client, agent) : la tablette de
 * la piste est prévenue (`dt_call_ack`) par le serveur de l'épreuve, s'il tourne (docs/adr/0059
 * §2). Un seul abonnement pour le processus, posé au chargement du registre.
 */
export const stopDtCallAckForwarding = onDtCallChangeEvent(({ change, call }) => {
  if (change === 'acknowledged') {
    remoteServers.get(call.competitionId)?.server.acknowledgeDTCall(call.arenaId);
  }
});
