/**
 * BPM - Escrime - Envoi HTTP des gros fichiers de données de la console web (docs/adr/0110)
 * Constantes communes au serveur (station/stationUpload.ts) et au client web (WsClient).
 * Licensed under GPL-3.0
 */

/** Liste fermée des opérations servies par la route d'envoi, par noms (ADR-0110 § 3) */
export const UPLOAD_OPERATIONS: ReadonlySet<string> = new Set([
  'openCompetitionFile',
  'importFencersArchive',
  'importFencerPhotos',
  'importClubPhotos',
  'getClubCompetitionImportPreview',
  'importClubCompetition',
  'importClubBackup',
]);

/**
 * Taille maximale d'un fichier de données du contrat (100 Mio). Recopiée ici : importer
 * `contractFiles` embarquerait tout le contrat zod dans les bundles web (budget de taille) ;
 * un test garde l'égalité avec `MAX_DATA_FILE_BYTES`.
 */
export const MAX_UPLOAD_FILE_BYTES = 100 * 1024 * 1024;

/** Au-delà de cette taille de fichier (octets avant base64), le client envoie par HTTP (§ 9) */
export const UPLOAD_THRESHOLD_BYTES = 512 * 1024;

/** Délai de l'appel entier côté client : envoi (4 min au plus) et exécution (§ 9) */
export const UPLOAD_CLIENT_TIMEOUT_MS = 5 * 60_000;

/** Route d'envoi, sans l'opération */
export const UPLOAD_PATH_PREFIX = '/api/upload/';

/** Taille décodée d'un contenu base64 (sans le décoder) */
export const base64Bytes = (content: string): number => {
  const pad = content.endsWith('==') ? 2 : content.endsWith('=') ? 1 : 0;
  return Math.floor((content.length * 3) / 4) - pad;
};

/** Cette opération part-elle par la route d'envoi (liste fermée, fichier au-dessus du seuil) ? */
export const goesByUpload = (name: string, input: unknown): boolean => {
  if (!UPLOAD_OPERATIONS.has(name)) return false;
  const content =
    input && typeof input === 'object' ? (input as { content?: unknown }).content : undefined;
  return typeof content === 'string' && base64Bytes(content) > UPLOAD_THRESHOLD_BYTES;
};

/** Fichier trop gros pour le contrat : refusé avant l'envoi */
export const isTooLargeForUpload = (content: string): boolean =>
  base64Bytes(content) > MAX_UPLOAD_FILE_BYTES;

/** Opérations dont le fichier est un ZIP ou un classeur : 50 Mio au plus, `invalid_file` au-delà (§ 6) */
export const ARCHIVE_OPERATIONS: ReadonlySet<string> = new Set([
  'importFencersArchive',
  'importFencerPhotos',
  'importClubPhotos',
  // .bpclub est un ZIP
  'importClubBackup',
]);
export const MAX_ARCHIVE_BYTES = 50 * 1024 * 1024;
