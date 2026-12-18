/**
 * BPM - Escrime - Langue de la page du juré (docs/adr/0098 § 6) : celle du navigateur au premier
 * passage, sans écraser un choix déjà fait.
 * Licensed under GPL-3.0
 */
import { browserLanguage } from '../dt/dtFormat';

export function applyBrowserLanguage(
  storage: Pick<Storage, 'getItem' | 'setItem'>,
  languages: readonly string[] | undefined
): void {
  try {
    if (!storage.getItem('bellepoule-language')) {
      storage.setItem('bellepoule-language', browserLanguage(languages));
    }
  } catch {
    // Stockage indisponible (navigation privée) : français par défaut
  }
}
