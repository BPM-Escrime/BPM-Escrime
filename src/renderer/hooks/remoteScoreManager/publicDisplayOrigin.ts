/**
 * BPM - Escrime - Origine HTTP du port d'affichage public (ADR-0065, #2642)
 * Licensed under GPL-3.0
 */

import type { RemoteServerInfo } from '../../../shared/types/preload';

/**
 * Origine `http://<hôte du poste>:<port d'affichage>` à donner à OBS, ou null si le port est désactivé.
 * L'hôte vient de l'adresse de la saisie distante ; le port, de l'état réel du serveur (repli éventuel inclus).
 */
export function publicDisplayOrigin(
  info: Pick<RemoteServerInfo, 'url' | 'publicDisplay'>
): string | null {
  const display = info.publicDisplay;
  if (!display?.enabled || !display.port) return null;
  try {
    return `http://${new URL(info.url).hostname}:${display.port}`;
  } catch {
    return null;
  }
}
