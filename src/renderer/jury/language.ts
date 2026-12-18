/**
 * BPM - Escrime - Langue de la page du juré (docs/adr/0098 § 6) : celle du navigateur, à chaque
 * ouverture de la page (elle n'a pas de sélecteur de langue).
 * Licensed under GPL-3.0
 */
import { browserLanguage } from '../dt/dtFormat';

export function applyBrowserLanguage(
  storage: Pick<Storage, 'setItem'>,
  languages: readonly string[] | undefined
): void {
  try {
    storage.setItem('bellepoule-language', browserLanguage(languages));
  } catch {
    // Stockage indisponible (navigation privée) : français par défaut
  }
}
