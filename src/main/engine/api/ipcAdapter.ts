/**
 * BPM - Escrime - Adaptateur IPC du contrat d'API (#1981)
 * Trois canaux pour toutes les opérations : api:invoke (commande, requête), api:subscribe /
 * api:unsubscribe (abonnements, événements sur api:event). Réponse en enveloppe ApiEnvelope.
 * Poste client (docs/adr/0029, lot 4) : connecté à un poste serveur, les opérations d'épreuve
 * sont relayées à son `/api` ; les fonctions du poste (STATION_PERMISSIONS) restent locales.
 * Une fonction du poste qui désigne une épreuve du serveur, absente de la base locale, est
 * refusée avec sa raison (`unavailable`, #2725) plutôt que par « Épreuve introuvable ».
 * Licensed under GPL-3.0
 */
import { ipcMain, type WebContents } from 'electron';
import type { ApiEnvelope } from '../../../shared/api/client';
import type { CommandContext } from '../commands/context';
import { contract } from '../../../shared/api/contract';
import { STATION_PERMISSIONS } from '../../../shared/api/contractDef';
import { ApiError } from '../../../shared/api/client';
import { invoke, isOperation, subscribe, toApiError } from './engine';
import type { ClientRelay } from '../../client/clientConnection';

export const API_CHANNELS = {
  invoke: 'api:invoke',
  subscribe: 'api:subscribe',
  unsubscribe: 'api:unsubscribe',
  event: 'api:event',
} as const;

/** Exécute une opération et rend une enveloppe sérialisable (sans exception) */
export async function invokeEnvelope(
  ctx: CommandContext,
  name: unknown,
  input: unknown
): Promise<ApiEnvelope> {
  try {
    return { ok: true, data: await invoke(ctx, name, input) };
  } catch (e) {
    return { ok: false, error: toApiError(e).toJSON() };
  }
}

/** Fonction du poste demandée sur un poste client pour une épreuve du poste serveur (#2725) */
export const SERVER_ONLY_MESSAGE =
  'Fonction réservée au poste serveur : à faire depuis le poste qui héberge l’épreuve';

/**
 * Exécution locale. Poste client connecté : une fonction du poste (ADR-0029 : jamais relayée)
 * dont l'épreuve manque en local, mais que le poste serveur connaît (lecture `getCompetition`,
 * relayée) → `unavailable` avec sa raison. Identifiant inconnu du serveur aussi :
 * `competition_not_found` inchangé (ADR-0030, refus de `setCompetitionBackupDir`).
 */
export async function invokeLocal(
  ctx: CommandContext,
  name: unknown,
  input: unknown
): Promise<ApiEnvelope> {
  const out = await invokeEnvelope(ctx, name, input);
  if (out.ok || out.error.code !== 'competition_not_found') return out;
  const relay = ctx.client?.relay() ?? null;
  const competitionId = (input as { competitionId?: unknown } | null)?.competitionId;
  if (!relay || typeof competitionId !== 'string') return out;
  const onServer = await relay.invoke('getCompetition', { competitionId }).catch(() => null);
  return onServer?.ok
    ? { ok: false, error: new ApiError('unavailable', SERVER_ONLY_MESSAGE).toJSON() }
    : out;
}

/** Opération à relayer au poste serveur : toute opération du contrat hors fonctions du poste */
export function relayed(name: unknown): name is string {
  return isOperation(name) && !STATION_PERMISSIONS.has(contract[name].permission);
}

/** Relais actif pour cette opération, sinon null (exécution locale) */
const relayFor = (ctx: CommandContext, name: unknown): ClientRelay | null =>
  relayed(name) ? (ctx.client?.relay() ?? null) : null;

export function registerApiHandlers(ctx: CommandContext): void {
  /** Abonnements actifs par fenêtre : id fourni par le renderer → désabonnement */
  const subs = new Map<WebContents, Map<string, { off: () => void; station: boolean }>>();
  const release = (sender: WebContents, id?: string, competitionOnly = false) => {
    const own = subs.get(sender);
    if (!own) return;
    for (const [key, sub] of own) {
      if (id !== undefined && key !== id) continue;
      if (competitionOnly && sub.station) continue;
      sub.off();
      own.delete(key);
    }
    if (own.size === 0) subs.delete(sender);
  };

  // Connexion ou déconnexion d'un poste serveur : les abonnements d'épreuve changent de source
  // (l'écran se recharge et les rouvre) ; ceux du poste restent
  let wasRelayed = false;
  ctx.client?.onChange(state => {
    const now = state.status !== 'disconnected';
    if (now === wasRelayed) return;
    wasRelayed = now;
    for (const sender of [...subs.keys()]) release(sender, undefined, true);
  });

  ipcMain.handle(API_CHANNELS.invoke, (_e, name: unknown, input: unknown) => {
    const relay = relayFor(ctx, name);
    return relay ? relay.invoke(name as string, input) : invokeLocal(ctx, name, input);
  });

  ipcMain.handle(
    API_CHANNELS.subscribe,
    async (e, id: unknown, name: unknown, input: unknown): Promise<ApiEnvelope<null>> => {
      const sender = e.sender;
      try {
        if (typeof id !== 'string' || !id || id.length > 100) {
          throw toApiError(new Error('identifiant d’abonnement invalide'));
        }
        const send = (event: unknown) => {
          if (!sender.isDestroyed()) sender.send(API_CHANNELS.event, id, event);
        };
        const relay = relayFor(ctx, name);
        let own = subs.get(sender);
        if (!own) {
          own = new Map();
          subs.set(sender, own);
          sender.once('destroyed', () => release(sender));
        }
        // Place réservée avant l'attente du relais : un désabonnement arrivé pendant l'ouverture
        // au poste serveur la ferme dès sa réponse, au lieu de la laisser ouverte (#2727)
        let dropped = false;
        const station = !relayed(name);
        const pending = { off: () => void (dropped = true), station };
        own.get(id)?.off();
        own.set(id, pending);
        let off: () => void;
        try {
          off = relay
            ? await relay.subscribe(name as string, input, send)
            : subscribe(ctx, name, input, send);
        } catch (err) {
          if (own.get(id) === pending) own.delete(id);
          throw err;
        }
        if (dropped || own.get(id) !== pending) off();
        else own.set(id, { off, station });
        return { ok: true, data: null };
      } catch (err) {
        return { ok: false, error: toApiError(err).toJSON() };
      }
    }
  );

  ipcMain.on(API_CHANNELS.unsubscribe, (e, id: unknown) => {
    if (typeof id === 'string') release(e.sender, id);
  });
}
