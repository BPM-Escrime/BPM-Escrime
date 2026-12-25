/**
 * BPM - Escrime - Outils MCP : passerelle vers la couche domaine (#1880)
 * Contexte de domaine construit depuis les dépendances des outils, erreurs métier
 * renvoyées à l'agent, lecture des arguments.
 * Licensed under GPL-3.0
 */

import { CommandError, type CommandContext } from '../engine/commands/context';
import { invokeSync, toApiError } from '../engine/api/engine';
import type { Input, OperationName, Output } from '../../shared/api/contract';
import { McpToolError, type McpDeps } from './mcpTools';
import type { McpWriteDeps } from './mcpWriteTools';
import { TRAINING_ID } from '../trainingServer';

type Args = Record<string, unknown>;

/** Contexte de domaine en lecture */
export const readDomain = (deps: McpDeps): CommandContext => ({ db: deps.db });

/**
 * Lecture de l'état du poste (docs/adr/0118). Le serveur d'entraînement (tablettes du Mode Club,
 * membres en combat) n'est pas une épreuve : refusé (docs/adr/0116).
 */
export function stationDomain(deps: McpDeps, args: Args): CommandContext {
  // Espaces retirés comme par le contrat (`Id` : z.string().trim())
  if (typeof args.competitionId === 'string' && args.competitionId.trim() === TRAINING_ID) {
    throw new CommandError('unavailable', 'Serveur d’entraînement : hors de portée de l’agent');
  }
  return { ...readDomain(deps), ...deps.ports?.() };
}

/** Écriture hors écran → événement competition:event de l'écran (MCP, IPC du contrat) */
export function emitChangeVia(notify: McpWriteDeps['notify']): CommandContext['emitChange'] {
  return ({ scope, competitionIds }) => {
    if (scope === 'referees') return;
    const type =
      scope === 'settings'
        ? 'settings:changed'
        : scope === 'session'
          ? 'session:changed'
          : scope === 'strips'
            ? 'strips:changed'
            : scope === 'fencers'
              ? 'fencers:changed'
              : 'competitions:changed';
    if (competitionIds.length === 0) notify(type);
    for (const id of competitionIds) notify(type, id);
  };
}

/**
 * Ports donnés aux écritures de l'agent : tablettes rafraîchies, serveur arrêté, codes des juges
 * révoqués (ADR-0098 § 2), pilotes des appareils relus. L'accès du jury ne s'ouvre pas : ses
 * codes sont des secrets (ADR-0022).
 */
function writePorts(deps: McpDeps): Pick<CommandContext, 'remote' | 'devices'> {
  const { remote, devices } = deps.ports?.() ?? {};
  const closed = (): never => {
    throw new CommandError('unavailable', 'Accès du jury hors de portée de l’agent');
  };
  return {
    devices,
    remote: remote && {
      stop: id => remote.stop(id),
      settingsChanged: (id, patch) => remote.settingsChanged(id, patch),
      juryAccess: id => {
        const jury = remote.juryAccess?.(id);
        return (
          jury && {
            revokeCodes: () => jury.revokeCodes(),
            status: closed,
            open: closed,
            close: closed,
          }
        );
      },
    },
  };
}

/** Contexte de domaine en écriture : l'écran ouvert est prévenu (competition:event) */
export function writeDomain(deps: McpWriteDeps): CommandContext {
  return {
    db: deps.db,
    // Services de poste nécessaires aux effets d'une écriture, rien de plus (ADR-0022)
    ...writePorts(deps),
    allowedRoots: deps.allowedRoots,
    emitChange: emitChangeVia(deps.notify),
    actor: { source: 'mcp', author: 'agent' },
    // L'agent publie le plan aux mêmes conditions que l'écran : kiosque et arènes des serveurs
    // actifs rediffusés (docs/adr/0079 §3, §9)
    announced: {
      changed: ids => {
        for (const [id, { server }] of deps.remoteServers())
          if (ids.includes(id)) server.announced.changed();
      },
    },
  };
}

/**
 * Commande du contrat exécutée pour un outil MCP composé (import de journée, de tireurs,
 * d'arbitres…) : même validation, même handler et même journal que l'écran (ADR-0005,
 * #2134). Synchrone, donc utilisable dans une transaction englobante (tout ou rien).
 */
export function runContractCommand<N extends OperationName>(
  deps: McpWriteDeps,
  name: N,
  input: Input<N>
): Output<N> {
  try {
    return invokeSync(writeDomain(deps), name, input);
  } catch (e) {
    const err = toApiError(e);
    throw new McpToolError(`${err.message} (${err.code})`);
  }
}

const asToolError = (e: unknown): unknown =>
  e instanceof CommandError ? new McpToolError(`${e.message} (${e.code})`) : e;

/** Erreur métier du domaine → résultat `isError` lisible par l'agent */
export function guard<T>(fn: () => T): T {
  try {
    return fn();
  } catch (e) {
    throw asToolError(e);
  }
}

export async function guardAsync<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw asToolError(e);
  }
}

export function reqStr(args: Args, key: string, max = 1024): string {
  const v = args[key];
  if (typeof v !== 'string' || !v.trim() || v.length > max) {
    throw new McpToolError(`Argument « ${key} » requis`);
  }
  return v;
}

export function optStr(args: Args, key: string, max = 1024): string | undefined {
  return args[key] === undefined ? undefined : reqStr(args, key, max);
}

export function optInt(args: Args, key: string, min: number, max: number): number | undefined {
  const v = args[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw new McpToolError(`« ${key} » : entier entre ${min} et ${max}`);
  }
  return v;
}

export function reqInt(args: Args, key: string, min: number, max: number): number {
  const v = optInt(args, key, min, max);
  if (v === undefined) throw new McpToolError(`Argument « ${key} » requis`);
  return v;
}

export function optBool(args: Args, key: string): boolean | undefined {
  const v = args[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'boolean') throw new McpToolError(`« ${key} » : booléen attendu`);
  return v;
}

export function reqPick<T extends string>(args: Args, key: string, allowed: readonly T[]): T {
  const v = optPick(args, key, allowed);
  if (v === undefined) throw new McpToolError(`Argument « ${key} » requis`);
  return v;
}

export function optPick<T extends string>(
  args: Args,
  key: string,
  allowed: readonly T[]
): T | undefined {
  const v = args[key];
  if (v === undefined) return undefined;
  if (typeof v === 'string' && (allowed as readonly string[]).includes(v)) return v as T;
  throw new McpToolError(`« ${key} » doit valoir : ${allowed.join(', ')}`);
}
