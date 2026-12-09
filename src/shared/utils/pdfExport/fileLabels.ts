/**
 * BPM - Escrime - Libellés des documents dans les noms de fichiers (#2635)
 * Premier morceau de `<Document>_<Précision>_<Épreuve>.<ext>` (shared/utils/fileNames),
 * dans la langue de l'interface ; repli français hors interface.
 * Licensed under GPL-3.0
 */
import { pdfT } from './core';

export const fileLabel = {
  fencers: () => pdfT('file_fencers', 'Tireurs'),
  referees: () => pdfT('file_referees', 'Arbitres'),
  ranking: () => pdfT('file_ranking', 'Classement'),
  generalRanking: () => pdfT('file_general_ranking', 'Classement général'),
  results: () => pdfT('file_results', 'Résultats'),
  finalResults: () => pdfT('file_final_results', 'Résultats finaux'),
  rollCall: () => pdfT('file_roll_call', 'Appel'),
  fullExport: () => pdfT('file_full_export', 'Export complet'),
  fullExportUnsigned: () => pdfT('file_full_export_unsigned', 'Export sans signatures'),
  teamPools: () => pdfT('file_team_pools', 'Poules équipes'),
  teamTableau: () => pdfT('file_team_tableau', 'Tableau équipes'),
  teamRanking: () => pdfT('file_team_ranking', 'Classement équipes'),
  teamBook: () => pdfT('file_team_book', 'Dossier équipes'),
  stripQr: () => pdfT('file_strip_qr', 'QR des pistes'),
  scoreHistory: () => pdfT('file_score_history', 'Historique des scores'),
  stats: () => pdfT('file_stats', 'Statistiques'),
  qrCode: () => pdfT('file_qr_code', 'QR code'),
  matchLog: () => pdfT('file_match_log', 'Journal'),
  report: () => pdfT('file_report', 'Rapport'),
  refereeComments: () => pdfT('file_referee_comments', 'Commentaires des arbitres'),
  blackCardReport: () => pdfT('file_black_card_report', 'Rapport carton noir'),
} as const;
