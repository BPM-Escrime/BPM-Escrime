/**
 * BPM - Escrime - Outils MCP générés depuis le contrat d'API (#1981)
 * Toute opération du contrat marquée `mcp` devient un outil : commande → écriture (proposée
 * seulement si « Autoriser l'écriture » est coché), requête → lecture. Schéma JSON tiré du
 * schéma zod ; mêmes validation et erreurs que l'IPC.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { contract, type OperationDef, type OperationName } from '../../../shared/api/contract';
import { McpToolError, type McpTool } from '../../mcp/mcpTools';
import type { McpWriteTool } from '../../mcp/mcpWriteTools';
import { readDomain, stationDomain, writeDomain } from '../../mcp/mcpDomain';
import { invoke, toApiError } from './engine';

type InputSchema = McpTool['inputSchema'];

/** Schéma JSON d'entrée d'une opération (forme attendue par MCP) */
export function mcpInputSchema(def: OperationDef): InputSchema {
  const json = z.toJSONSchema(def.input, { io: 'input', unrepresentable: 'any' }) as Record<
    string,
    unknown
  >;
  delete json.$schema;
  return {
    ...json,
    type: 'object',
    properties: (json.properties as Record<string, unknown>) ?? {},
    ...(Array.isArray(json.required) && json.required.length
      ? { required: json.required as string[] }
      : {}),
  };
}

/**
 * Résultat sans fichiers intégrés (photos, images d'exercice, facture PDF en `data:`) : ni
 * donnée personnelle ni contenu lourd vers l'agent (docs/MCP.md). Le champ disparaît, il n'est
 * pas remplacé : un agent ne peut pas renvoyer un texte de substitution à l'écriture.
 */
export function withoutDataUrls(
  value: unknown,
  omit: readonly string[] = [],
  keep: Readonly<Record<string, readonly string[]>> = {}
): unknown {
  const isData = (v: unknown) => typeof v === 'string' && v.startsWith('data:');
  if (Array.isArray(value))
    return value.filter(v => !isData(v)).map(v => withoutDataUrls(v, omit, keep));
  if (value === null || typeof value !== 'object') return value;
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value)
      // Liste faite de seuls fichiers : retirée aussi, une liste vide renvoyée les effacerait
      .filter(
        ([k, v]) =>
          !omit.includes(k) && !isData(v) && !(Array.isArray(v) && v.length > 0 && v.every(isData))
      )
      .map(([k, v]) => [k, withoutDataUrls(keep[k] && v ? pick(v, keep[k]) : v, omit, keep)])
  );
}

const pick = (v: unknown, keys: readonly string[]) =>
  Object.fromEntries(Object.entries(v as object).filter(([k]) => keys.includes(k)));

/** Erreur du moteur → résultat `isError` de l'outil, « message (code) » comme le domaine */
const asToolError = (e: unknown) => {
  const err = toApiError(e);
  return new McpToolError(`${err.message} (${err.code})`);
};

function buildTools() {
  const read: McpTool[] = [];
  const write: McpWriteTool[] = [];
  for (const name of Object.keys(contract) as OperationName[]) {
    const def = contract[name] as OperationDef;
    if (!def.mcp || def.kind === 'subscription') continue;
    const base = {
      name: def.mcp.name,
      title: def.mcp.title,
      description: def.description,
      inputSchema: mcpInputSchema(def),
    };
    if (def.kind === 'query') {
      read.push({
        ...base,
        annotations: { readOnlyHint: true },
        run: async (deps, args) => {
          try {
            const { station, omit, keep } = def.mcp!;
            const ctx = station ? stationDomain(deps, args) : readDomain(deps);
            return withoutDataUrls(await invoke(ctx, name, args), omit, keep);
          } catch (e) {
            throw asToolError(e);
          }
        },
      });
    } else {
      write.push({
        ...base,
        annotations: {
          readOnlyHint: false,
          destructiveHint: !!def.mcp.destructive,
          idempotentHint: !!def.mcp.idempotent,
        },
        run: async (deps, args) => {
          try {
            return withoutDataUrls(await invoke(writeDomain(deps), name, args), def.mcp!.omit);
          } catch (e) {
            throw asToolError(e);
          }
        },
      });
    }
  }
  return { read, write };
}

export const CONTRACT_MCP_TOOLS = buildTools();
