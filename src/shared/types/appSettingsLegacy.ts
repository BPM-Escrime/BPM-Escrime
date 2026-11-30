/**
 * BPM - Escrime - Constantes légères des paramètres du poste (#2405)
 * Séparées de appSettings.ts, qui importe le domaine des formules : le renderer lit ces
 * constantes au démarrage sans embarquer ce domaine dans le chargement initial.
 * Licensed under GPL-3.0
 */

import type { AppSettingKey } from './appSettings';

/** Clés localStorage historiques du renderer → paramètre en base (reprise douce) */
export const LEGACY_LOCAL_STORAGE_KEYS: Readonly<Record<string, AppSettingKey>> = Object.freeze({
  'bellepoule-language': 'language',
  'bellepoule-theme': 'theme',
  'bellepoule-logo': 'logo',
  'bellepoule-remote-https': 'remoteHttps',
  'bellepoule-remote-interface': 'remoteInterface',
});

/** Logos de la bibliothèque du poste (<userData>/logos.json), le logo actif compris */
export const MAX_LOGO_LIBRARY = 20;
/** Nom d'un logo de la bibliothèque (caractères) */
export const MAX_LOGO_NAME = 80;
