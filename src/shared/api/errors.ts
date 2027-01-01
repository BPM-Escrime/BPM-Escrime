/**
 * Catalogue unique des codes d'erreur du contrat (docs/adr/0009-codes-erreur.md).
 *
 * Un code absent d'ici ne compile pas (`CommandError`, `ApiError`). Codes en snake_case,
 * stables, en anglais ; le message reste en français. Retirer ou renommer un code est un
 * changement cassant : le noter dans les notes de version et docs/API_CONTRACT.md.
 */
import type { DayPlanMove } from '../types/eventDay';

/** Sens d'un code pour le client (écran, agent MCP) */
export type ErrorCategory =
  /** Appel mal formé : corriger l'appel */
  | 'transport'
  /** Objet absent : relire les identifiants */
  | 'not_found'
  /** État changé : relire puis renvoyer */
  | 'conflict'
  /** Règle métier refusée : corriger la demande */
  | 'rule'
  /** Droit manquant */
  | 'permission'
  /** Panne, journalisée */
  | 'internal';

interface ErrorSpec {
  category: ErrorCategory;
  description: string;
}

const e = (category: ErrorCategory, description: string): ErrorSpec => ({ category, description });

export const ERRORS = {
  // ── transport ──
  invalid_input: e('transport', 'Entrée refusée par le schéma de l’opération'),
  unknown_operation: e('transport', 'Opération absente du contrat'),

  // ── not_found ──
  competition_not_found: e('not_found', 'Épreuve introuvable'),
  // Escrime artistique (docs/adr/0088)
  artistic_profile_unknown: e('not_found', 'Profil de notation artistique inconnu'),
  artistic_profile_not_set: e('rule', 'Profil de notation artistique non posé dans l’épreuve'),
  artistic_profile_locked: e(
    'conflict',
    'Profil de notation figé : une prestation est déjà inscrite'
  ),
  artistic_config_refused: e(
    'rule',
    'Configuration refusée par le profil (N3, option ou catégorie non permis)'
  ),
  artistic_rules_unsupported: e(
    'rule',
    'Règlement non notable de bout en bout par BPM (copie qui dépasse la saisie…)'
  ),
  artistic_performance_not_found: e('not_found', 'Prestation artistique introuvable'),
  artistic_program_invalid: e('rule', 'Programme non prévu par la formule du profil'),
  artistic_judge_not_in_jury: e('rule', 'Juge absent du jury composé'),
  artistic_jury_not_composed: e('rule', 'Jury non composé : aucun juge à qui remettre un code'),
  artistic_jury_link_invalid: e('rule', 'Lien en double : un compte et un arbitre par juge'),
  artistic_performance_closed: e(
    'rule',
    'Prestation validée, publiée ou sortie : plus de bulletin ni de pénalité'
  ),
  artistic_ballot_not_found: e('not_found', 'Aucun bulletin du juge pour ce programme'),
  artistic_ballot_incomplete: e(
    'rule',
    'Bulletin incomplet : une phrase ou un critère n’est pas noté, il ne peut pas être clôturé'
  ),
  artistic_penalty_reason_invalid: e('rule', 'Motif de pénalité absent du tableau du profil'),
  artistic_report_not_found: e('not_found', 'Signalement de pénalité introuvable'),
  artistic_report_forbidden: e('rule', 'Seul l’auteur d’un signalement peut le rectifier'),
  artistic_incident_not_found: e(
    'not_found',
    'Incident introuvable : ni signalement actif, ni vote'
  ),
  artistic_incident_threshold_not_met: e(
    'rule',
    'Seuil de juges non atteint : l’incident ne peut pas être accepté'
  ),
  artistic_incident_points_required: e(
    'rule',
    'Motif libre : les points de la pénalité doivent être fixés par l’autorité'
  ),
  artistic_vote_refused: e(
    'rule',
    'Vote refusé : incident déjà accepté (le rejeter d’abord), aucun vote ouvert, ou propre voix à donner avant d’accepter'
  ),
  artistic_reopen_refused: e('rule', 'Seule une prestation validée peut être rouverte'),
  artistic_tie_invalid: e(
    'rule',
    'Départage refusé : la liste doit être exactement un groupe d’ex aequo, toutes validées, aucune publiée'
  ),
  artistic_order_invalid: e(
    'rule',
    'Ordre de passage refusé : la liste doit nommer chaque prestation prévue, une fois et elle seule'
  ),
  artistic_time_mark_invalid: e(
    'rule',
    'Relevé de temps hors séquence (début deux fois, fin avant début, opposition non ouverte…)'
  ),
  artistic_timing_unavailable: e(
    'rule',
    'Chronométrage indisponible : prestation sans catégorie ou profil sans chronométrage'
  ),
  artistic_elements_unavailable: e(
    'rule',
    'Le profil de l’épreuve ne note pas des éléments annoncés'
  ),
  artistic_elements_locked: e(
    'conflict',
    'Déclaration figée : prestation commencée, sortie ou bulletin déjà enregistré'
  ),
  artistic_elements_invalid: e(
    'rule',
    'Déclaration refusée : valeur de base, cellule ou identifiant non permis'
  ),
  artistic_status_refused: e('rule', 'Changement d’état de prestation refusé'),
  fencer_not_found: e('not_found', 'Tireur introuvable dans l’épreuve'),
  referee_not_found: e('not_found', 'Arbitre introuvable'),
  pool_not_found: e('not_found', 'Poule introuvable'),
  match_not_found: e('not_found', 'Match introuvable'),
  member_card_unknown: e('not_found', 'Carte de membre inconnue ou membre archivé'),
  fencer_not_in_pool: e('not_found', 'Tireur absent de cette poule'),
  split_group_not_found: e('not_found', 'Groupe de tableaux séparés inconnu ou extrait'),
  team_not_found: e('not_found', 'Équipe introuvable dans l’épreuve'),
  team_not_in_match: e('not_found', 'Équipe étrangère à cette rencontre'),
  relay_not_found: e('not_found', 'Relais inconnu dans cette rencontre'),
  card_not_found: e('not_found', 'Carton inconnu dans cette rencontre'),
  withdrawal_not_found: e('not_found', 'Aucun retrait à annuler pour ce tireur'),
  dir_not_found: e('not_found', 'Dossier introuvable'),
  venue_not_found: e('not_found', 'Salle introuvable'),
  formula_template_not_found: e('not_found', 'Modèle de formule introuvable'),
  rules_profile_not_found: e('not_found', 'Règlement artistique introuvable'),
  event_day_not_found: e('not_found', 'Journée multi-épreuves introuvable'),
  account_not_found: e('not_found', 'Compte du multi-poste introuvable'),
  role_not_found: e('not_found', 'Rôle du multi-poste introuvable'),

  // ── conflict ──
  revision_conflict: e('conflict', 'Révision attendue périmée : relire le journal puis renvoyer'),
  // Envoi HTTP des gros fichiers de la console web (docs/adr/0110)
  upload_busy: e('conflict', 'Un autre envoi de fichier est en cours : réessayer à sa fin'),
  command_already_applied: e('conflict', 'Commande déjà appliquée (même commandId)'),
  login_taken: e('conflict', 'Identifiant de compte déjà pris'),
  role_name_taken: e('conflict', 'Nom de rôle déjà pris'),
  role_in_use: e('conflict', 'Rôle encore porté par au moins un compte'),
  last_admin_required: e('conflict', 'Au moins un compte administrateur doit rester actif'),
  lease_required: e(
    'conflict',
    'Bail de l’épreuve requis : seul le poste qui le tient orchestre (docs/adr/0029)'
  ),
  bracket_exists: e('conflict', 'Tableau déjà construit'),
  bracket_has_scores: e('conflict', 'Tableau déjà commencé : scores saisis'),
  pools_have_scores: e('conflict', 'Poules déjà commencées : scores saisis'),
  next_match_played: e('conflict', 'Un match qui suit a déjà été joué'),
  round_closed: e('conflict', 'Tour de poules déjà clos'),
  draw_done: e('conflict', 'Tirage déjà fait'),
  already_withdrawn: e('conflict', 'Tireur déjà retiré'),
  referee_busy: e('conflict', 'Arbitre déjà occupé sur ce créneau'),
  referee_already_assigned: e(
    'conflict',
    'Arbitre déjà posé sur cette rencontre, ou rôle déjà pris (principal de la piste, vidéo)'
  ),
  file_exists: e('conflict', 'Fichier déjà présent'),
  club_exists: e('conflict', 'Club de la sauvegarde déjà présent sur le poste'),
  day_plan_stale: e('conflict', 'Plan de la journée publié entre-temps : relire puis publier'),
  day_plan_block_started: e('conflict', 'Bloc du plan déjà commencé : il ne se déplace plus'),
  day_split_locked: e('conflict', 'Épreuve répartie sur cette journée : retirer la répartition'),
  day_split_round_started: e('conflict', 'Tour déjà commencé : il ne change pas de journée'),
  day_split_round_unknown: e('rule', 'Tour de tableau inconnu dans la formule'),
  license_ambiguous: e('conflict', 'Plusieurs tireurs de l’épreuve portent cette licence'),
  fencer_in_performance: e(
    'conflict',
    'Tireur d’une prestation artistique non sortie : désinscription refusée'
  ),
  fencer_status_locked: e(
    'conflict',
    'Tireur retiré, exclu ou forfait : se réintègre, ne se pointe pas'
  ),
  signatures_locked: e('conflict', 'Feuille déjà signée par tous les tireurs'),
  pool_not_signed: e('conflict', 'Aucune signature sur cette feuille de poule'),
  competition_open: e(
    'conflict',
    'Épreuve ouverte ou servie aux tablettes : à fermer avant l’anonymisation ou l’effacement'
  ),

  // ── rule ──
  day_plan_moves_unconfirmed: e(
    'rule',
    'Publication du plan : convocations déplacées, à confirmer (confirmMoves)'
  ),
  score_invalid: e('rule', 'Score non entier ou négatif'),
  score_above_max: e('rule', 'Score au-delà du score maximal'),
  tie_at_max: e('rule', 'Égalité au score maximal (t.38.1, t.40)'),
  fencer_matches_pending: e('rule', 'Matchs du tireur pas tous terminés : signature refusée'),
  signature_tableau_only: e('rule', 'Signature de match réservée au tableau'),
  draw_needs_winner: e('rule', 'Égalité : vainqueur ou priorité requis'),
  draw_not_allowed: e('rule', 'Égalité interdite (Sabre Laser)'),
  priority_not_allowed: e('rule', 'Priorité non prévue pour cette arme'),
  winner_required: e('rule', 'Vainqueur requis'),
  winner_contradicts_score: e('rule', 'Vainqueur contraire au score'),
  winner_unresolved: e('rule', 'Vainqueur impossible à déterminer'),
  correction_special_refused: e('rule', 'Correction après tirage : pas de statut spécial'),
  match_not_ready: e('rule', 'Match pas encore formé'),
  pools_not_complete: e('rule', 'Poules non terminées'),
  barrage_pending: e('rule', 'Barrage des ex aequo à jouer avant la coupe (docs/adr/0049)'),
  no_pools: e('rule', 'Aucune poule'),
  no_ranking: e('rule', 'Aucun classement'),
  no_direct_elimination: e('rule', 'Pas de tableau dans la formule'),
  no_final_results: e('rule', 'Résultats finals pas encore disponibles'),
  ranking_filter_unavailable: e(
    'rule',
    'Filtre du classement non proposé pour cette épreuve ou ce format (docs/adr/0043, F4d)'
  ),
  no_referees: e('rule', 'Aucun arbitre disponible'),
  not_enough_fencers: e('rule', 'Pas assez de tireurs'),
  not_enough_qualifiers: e('rule', 'Pas assez de qualifiés'),
  license_duplicate: e('conflict', 'Licence déjà portée par un autre membre actif du club'),
  member_license_missing: e(
    'rule',
    'Membre du club sans licence : carte inutilisable en compétition'
  ),
  fencer_already_in_pool: e('rule', 'Tireur déjà dans une poule'),
  tableau_complete: e('rule', 'Tableau terminé'),
  tableau_stage_not_complete: e('rule', 'Tableau : matchs avant l’arrêt à N tireurs non terminés'),
  tableau_round_after_stop: e('rule', 'Tableau arrêté à N tireurs : ce tour ne se tire pas'),
  split_value_missing: e('rule', 'Scission : tireur sans valeur pour le critère (sexe, catégorie)'),
  invalid_composition: e('rule', 'Composition invalide'),
  invalid_draw: e(
    'rule',
    'Tirage manuel refusé : qualifié hors de son bloc, oublié ou répété, ou graine avec un tirage manuel'
  ),
  team_incomplete: e('rule', 'Équipe sans tous ses titulaires au tirage'),
  relay_out_of_order: e('rule', 'Relais hors ordre : précédents non terminés ou déjà terminé'),
  match_finished: e('rule', 'Rencontre terminée : carton refusé'),
  passivity_at_last_touch: e(
    'rule',
    'Carton P refusé à une touche du score final des deux côtés (14:14, 44:44 ; t.124.3)'
  ),
  team_withdrawn: e('rule', 'Équipe retirée ou exclue : plus de relais ni de carton'),
  no_reserve: e('rule', 'Équipe sans remplaçant'),
  reserve_used: e('rule', 'Remplaçant déjà entré dans la rencontre'),
  no_later_relay: e('rule', 'Plus aucun relais à tirer pour ce tireur dans la rencontre'),
  substitution_final: e(
    'rule',
    'Remplacement définitif : le tireur remplacé ne revient pas (o.99.6.b)'
  ),
  return_used: e('rule', 'Tireur remplacé déjà revenu dans la rencontre (o.99.5.a)'),
  invalid_pool_count: e('rule', 'Nombre de poules invalide'),
  invalid_pool_size: e('rule', 'Taille de poule invalide'),
  invalid_wave: e('rule', 'Vague invalide'),
  invalid_title: e('rule', 'Titre invalide'),
  invalid_date: e('rule', 'Date invalide'),
  invalid_color: e('rule', 'Couleur invalide (attendu : #RRGGBB)'),
  invalid_name: e('rule', 'Nom invalide'),
  not_in_season: e('rule', 'Épreuve hors saison'),
  unknown_setting: e('rule', 'Réglage inconnu'),
  invalid_settings: e('rule', 'Réglages de formule hors bornes ou incohérents'),
  unsupported_format: e('rule', 'Format d’épreuve non pris en charge'),
  invalid_path: e('rule', 'Chemin invalide'),
  invalid_extension: e('rule', 'Extension de fichier refusée'),
  path_not_allowed: e('rule', 'Chemin hors des dossiers autorisés'),
  pdf_unavailable: e('rule', 'Export PDF indisponible dans ce mode'),
  unavailable: e('rule', 'Fonction indisponible dans ce mode'),
  update_none: e('rule', 'Aucune mise à jour du canal stable pour ce serveur'),
  update_refused: e(
    'rule',
    'Mise à jour refusée (paquet, intégrité ou sauvegarde) : message pour l’opérateur'
  ),
  update_unreachable: e('internal', 'Mise à jour : dépôt des versions injoignable'),
  restore_refused: e(
    'rule',
    'Restauration refusée : copie inconnue ou inutilisable (message pour l’opérateur)'
  ),
  restore_busy: e(
    'conflict',
    'Restauration impossible : le serveur est utilisé (épreuve, tablettes ou autre session)'
  ),
  backup_no_space: e(
    'conflict',
    'Sauvegarde impossible : espace disque insuffisant sur le dossier de sauvegarde (ou mesure indisponible)'
  ),
  remote_not_running: e('rule', 'Saisie distante de l’épreuve non démarrée'),
  remote_already_running: e('rule', 'Saisie distante de l’épreuve déjà démarrée'),
  port_in_use: e('rule', 'Port d’écoute déjà utilisé'),
  tls_cert_failed: e('rule', 'Certificat TLS impossible à générer'),
  training_not_started: e('rule', 'Serveur d’entraînement non démarré'),
  training_already_started: e('rule', 'Serveur d’entraînement déjà démarré'),
  invalid_theme: e('rule', 'Thème d’entraînement inconnu ou personnalisé'),
  strip_not_found: e('not_found', 'Piste introuvable sur le serveur distant'),
  invalid_url: e(
    'rule',
    'URL refusée (webhook : https vers un hôte public ; dépôt des résultats : ftp, ftps, http ou https sans identifiants)'
  ),
  remote_refused: e('rule', 'Serveur distant : demande refusée (message pour l’opérateur)'),
  weak_password: e('rule', 'Mot de passe trop court'),
  insecure_not_accepted: e(
    'rule',
    'Poste client : connexion HTTP hors boucle locale non acceptée (données en clair)'
  ),
  certificate_not_confirmed: e(
    'rule',
    'Poste client : empreinte du certificat du serveur à confirmer (première connexion)'
  ),
  password_required: e('rule', 'Archive chiffrée : mot de passe requis'),
  wrong_password: e('rule', 'Mot de passe faux ou archive altérée'),
  invalid_file: e('rule', 'Fichier illisible ou au format inattendu'),
  club_refused: e('rule', 'Mode Club : demande refusée (message pour l’opérateur)'),
  device_refused: e(
    'rule',
    'Appareils de piste (Cyrano, OPP2) : demande refusée (message pour l’opérateur)'
  ),
  not_publishable: e('rule', 'Épreuve non publiable sur GREG (arme, catégorie ou lieu)'),
  publication_failed: e(
    'rule',
    'Publication des résultats impossible : serveur ou réseau (message pour l’opérateur)'
  ),
  station_refused: e(
    'rule',
    'Réglages du poste, salles, journée, RGPD ou agent : demande refusée (message pour l’opérateur)'
  ),

  // ── permission ──
  permission_denied: e('permission', 'Droit manquant pour cette opération'),
  artistic_judge_forbidden: e(
    'permission',
    'Escrime artistique : le compte n’est pas lié au juge du bulletin demandé'
  ),
  scope_denied: e(
    'permission',
    'Droit accordé sur une autre épreuve, piste ou arène : opération refusée'
  ),
  certificate_mismatch: e(
    'permission',
    'Poste client : certificat du serveur différent de l’empreinte retenue, connexion refusée'
  ),
  invalid_credentials: e(
    'permission',
    'Identifiant ou mot de passe incorrect (connexion d’un compte du multi-poste)'
  ),
  password_change_required: e(
    'permission',
    'Mot de passe par défaut : il faut le changer avant la première connexion (mode serveur)'
  ),

  // ── internal ──
  internal: e('internal', 'Panne interne, journalisée'),
  write_failed: e('internal', 'Écriture impossible'),
} as const satisfies Record<string, ErrorSpec>;

export type ApiErrorCode = keyof typeof ERRORS;

/** Données jointes à certains codes (`ApiError.data`) */
export interface ApiErrorDataByCode {
  revision_conflict: { revision: number; missing: unknown[] };
  command_already_applied: { revision: number; commandId: string };
  port_in_use: { port: number };
  certificate_not_confirmed: { fingerprint: string };
  day_plan_stale: { version: number };
  day_plan_moves_unconfirmed: { moves: DayPlanMove[] };
}

export const isApiErrorCode = (code: unknown): code is ApiErrorCode =>
  typeof code === 'string' && Object.prototype.hasOwnProperty.call(ERRORS, code);

export const errorCategory = (code: ApiErrorCode): ErrorCategory => ERRORS[code].category;
