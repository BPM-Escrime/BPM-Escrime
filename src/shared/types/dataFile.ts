/**
 * BPM - Escrime - Fichier échangé par le contrat (docs/adr/0021)
 * Licensed under GPL-3.0
 */

/** Fichier rendu par le contrat : nom proposé et contenu base64 */
export interface DataFile {
  fileName: string;
  content: string;
}
