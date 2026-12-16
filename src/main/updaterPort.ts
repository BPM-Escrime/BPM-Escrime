/**
 * BPM - Escrime - Port « mise à jour automatique au démarrage » (docs/adr/0077)
 * Réglage du poste dans <userData>/updater-settings.json, lu à chaque contrôle de
 * démarrage par l'updater : aucun état en mémoire, aucun canal IPC.
 * Licensed under GPL-3.0
 */
import type { StationPort } from './engine/commands/context';
import {
  isAutoUpdateOnStartSupported,
  readUpdaterSettings,
  writeUpdaterSettings,
} from './updaterSettings';

export function createUpdaterPort(
  userDataDir: () => string,
  platform: string = process.platform
): StationPort['updater'] {
  const supported = isAutoUpdateOnStartSupported(platform);
  return {
    getAutoOnStart: () => ({
      supported,
      enabled: supported && readUpdaterSettings(userDataDir()).autoUpdateOnStart === true,
    }),
    setAutoOnStart: enabled => {
      if (!supported) {
        throw new Error('Mise à jour automatique au démarrage disponible sous Windows seulement');
      }
      const dir = userDataDir();
      const { autoUpdateOnStart: _old, ...rest } = readUpdaterSettings(dir);
      writeUpdaterSettings(dir, enabled ? { ...rest, autoUpdateOnStart: true } : rest);
      return { enabled };
    },
  };
}
