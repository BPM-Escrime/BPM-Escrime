/**
 * BPM - Escrime - Démarrage et arrêt du serveur distant par l'agent : mêmes opérations du
 * contrat que l'écran (docs/adr/0022)
 * Licensed under GPL-3.0
 */

import { invoke, invokeSync } from '../engine/api/engine';
import type { CommandContext } from '../engine/commands/context';
import { ApiError } from '../../shared/api/client';
import type { McpWriteDeps } from './mcpWriteTools';

export function createMcpRemoteControl(
  db: McpWriteDeps['db'],
  remote: NonNullable<CommandContext['remote']>
): {
  startRemote: NonNullable<McpWriteDeps['startRemote']>;
  stopRemote: NonNullable<McpWriteDeps['stopRemote']>;
} {
  return {
    // HTTPS et interface : paramètres du poste (app_settings), comme l'écran
    startRemote: async (competitionId, port) => {
      const { remoteInterface, remoteHttps } = db.settings.getSettings();
      try {
        const serverInfo = await invoke({ db, remote }, 'startRemoteServer', {
          competitionId,
          port,
          host: remoteInterface,
          useHttps: remoteHttps,
        });
        return { success: true, serverInfo };
      } catch (e) {
        return { success: false, error: e instanceof Error ? e.message : String(e) };
      }
    },
    stopRemote: competitionId => {
      try {
        invokeSync({ db, remote }, 'stopRemoteServer', { competitionId });
        return true;
      } catch (e) {
        // Seul « non démarré » veut dire « rien à arrêter » : une panne remonte à l'agent
        if (e instanceof ApiError && e.code === 'remote_not_running') return false;
        throw e;
      }
    },
  };
}
