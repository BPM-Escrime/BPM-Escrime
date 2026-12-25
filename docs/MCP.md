# Agent IA — serveur MCP intégré (#1880)

> Guide pour les organisateurs (activer, jeton, brancher Claude Code) : [AGENT_IA.md](AGENT_IA.md). Cette page est la référence technique.

BPM - Escrime (Base de Poules et Management) expose un serveur [MCP](https://modelcontextprotocol.io) dans le process main,
**en lecture** et, sur autorisation, en **écriture** (administrative et sportive) : un agent (Claude Code avec le plugin `plugins/bpm-escrime`, ou tout client MCP)
interroge la salle en langage naturel, prépare une journée, tire les poules, saisit des scores, construit le tableau et exporte les résultats.

## Activation et sécurité

- **Désactivé par défaut.** Paramètres → Système → **Agent IA (MCP)** : activer, choisir le port
  (8067 par défaut), copier la configuration `.mcp.json`.
- Écoute sur `127.0.0.1` uniquement ; `Host` et `Origin` limités à la boucle locale (DNS rebinding).
- Jeton `Authorization: Bearer …` obligatoire (256 bits), stocké dans `<userData>/mcp-token.bin`,
  chiffré par `safeStorage` ; « Nouveau jeton » invalide l'ancien.
- Réglages : `<userData>/mcp-settings.json`. Fonctionne aussi en `--headless`.
- Un jeton enregistré mais illisible (autre trousseau : service, SSH, session sans bureau) n'est
  jamais remplacé en silence : le serveur ne démarre pas (erreur `token_unreadable`), l'opérateur
  crée un nouveau jeton (Paramètres, ou `--mcp-new-token`).
- **Dossiers accessibles à l'agent** (Paramètres → Système → Agent IA ; par défaut Documents,
  Téléchargements et Bureau) : les fichiers d'import ne sont lus, et les exports écrits, que dans
  ces dossiers (chemin réel contrôlé). L'agent ne peut pas modifier cette liste.
- Rendu PDF (`export_results`) dans une session isolée : ni fichier local ni réseau ; données échappées.
- Journal des derniers appels (outil, durée, succès) : Paramètres → Système → Agent IA (MCP), opération `listMcpLog` du contrat (ADR-0022).
- Lots JSON-RPC : 20 messages au plus, traités l'un après l'autre.
- Données personnelles minimales : ni date de naissance, ni licence, ni photo (RGPD, `docs/RGPD.md`).

## Plugin Claude Code

Dans Claude Code : `/plugin install bpm-escrime --marketplace BPM-Escrime/BPM-Escrime`
(depuis un clone : `claude --plugin-dir plugins/bpm-escrime`), puis `/plugin configure bpm-escrime`
et `/reload-plugins`. Options (`userConfig`, #1947) :

| Option      | Rangement                    | Repli si non renseignée            |
| ----------- | ---------------------------- | ---------------------------------- |
| `mcp_token` | Stockage sécurisé du système | `BPM_ESCRIME_MCP_TOKEN`            |
| `mcp_port`  | `settings.json`              | `BPM_ESCRIME_MCP_PORT`, sinon 8067 |

Le repli passe par la valeur par défaut des options (`${BPM_ESCRIME_MCP_TOKEN:-}`), développée
par Claude Code après `${user_config.…}`. Une variable exportée dans `~/.zshrc` ou `~/.bashrc`
n'atteint pas un Claude Code lancé depuis VS Code ou un lanceur graphique : préférer
`/plugin configure`. Après « Nouveau jeton », le reconfigurer. Un jeton absent ou périmé donne
HTTP 401 (`Jeton invalide`), affiché par Claude Code comme `AUTH_HEADER_REJECTED`.

Commandes : `/bp-etat` (état de la salle, lecture seule), `/bp-journee <dossier>` (préparer une journée), `/bp-epreuve <épreuve>`
(conduire une épreuve). Le test `src/main/mcp/plugin.test.ts` vérifie que chaque outil cité par
la skill et les commandes existe.

## Sans écran (ligne de commande)

```bash
bpm-escrime --headless --mcp                # MCP activé pour cette exécution (réglages enregistrés inchangés)
bpm-escrime --headless --mcp --mcp-write    # idem, outils d'écriture autorisés
bpm-escrime --headless --mcp-port=18067     # idem, sur un autre port
bpm-escrime --mcp-print-config              # affiche le bloc .mcp.json (URL, jeton) puis s'arrête
bpm-escrime --mcp-new-token                 # crée un nouveau jeton, puis l'affiche de la même façon
bpm-escrime --batch-import journee.json [--dry-run]   # import d'une journée, rapport JSON, code 0 / 1
```

`--batch-import` prend un manifeste de la forme des arguments d'`import_day` (ci-dessous) ; ses
chemins `fencersFile` / `refereesFile` peuvent être relatifs au manifeste. Lancé par l'opérateur,
il n'est pas limité aux dossiers de l'agent.

## Transport

« Streamable HTTP », réponses JSON : `POST http://127.0.0.1:<port>/mcp`. Méthodes : `initialize`,
`ping`, `tools/list`, `tools/call` ; notifications acceptées (202). Versions du protocole :
2025-06-18, 2025-03-26, 2024-11-05.

## Outils (lecture)

| Outil               | Arguments                                                               | Rend                                                                                                            |
| ------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `list_competitions` | —                                                                       | Épreuves : titre, date, arme, sexe, catégorie, journée, phase en cours                                          |
| `get_competition`   | `competitionId`                                                         | Détail, réglages, phases, nombre de tireurs et de poules                                                        |
| `list_fencers`      | `competitionId`                                                         | Tireurs : nom, club, statut de pointage, classement                                                             |
| `get_pool_ranking`  | `competitionId`, `poolId?`                                              | Classement de chaque poule, matchs joués / total                                                                |
| `get_bracket`       | `competitionId`, `group?`                                               | Matchs du tableau : tour, tireurs, score, vainqueur ; tableaux séparés : groupe de chaque match, filtre `group` |
| `list_referees`     | `competitionId`                                                         | Arbitres : nom, club, catégorie, statut                                                                         |
| `day_overview`      | `dayId?`                                                                | Journées ; avec `dayId` : arbitres partagés, conflits                                                           |
| `strip_occupation`  | `dayId`                                                                 | Pistes de la journée : occupée, libre, réservée                                                                 |
| `server_status`     | —                                                                       | Serveurs distants : URL, séance, arènes, écrans connectés                                                       |
| `cyrano_status`     | —                                                                       | Appareils de piste Cyrano : port, pistes, statut, alertes                                                       |
| `list_matches`      | `competitionId`, `poolNumber?`, `state?` (`pending` / `ready` / `done`) | Matchs de poule et de tableau : `matchId`, tireurs, score, état, piste                                          |
| `get_settings`      | —                                                                       | Paramètres du poste (langue, thème, HTTPS et interface du serveur distant), pistes de la salle par défaut       |
| `list_venues`       | —                                                                       | Salles déclarées et leurs pistes                                                                                |

## Outils d'écriture (lot 2)

Proposés seulement si **« Autoriser l'écriture »** est coché (désactivé par défaut) ; sinon refusés.
Chaque outil accepte `dryRun: true` (rapport sans écriture). Toute écriture prévient l'écran
(`onCompetitionEvents` : `competitions:changed`, `fencers:changed`), qui se recharge.

| Outil                 | Arguments                                                                                                                               | Effet                                                                                                                                                                |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `import_day`          | `name`, `date`, `stripCount?`, `location?`, `competitions[]` (`title`, `weapon`, `gender`, `category`, `fencersFile?`), `refereesFile?` | Journée multi-épreuves complète ; **idempotent** : journée retrouvée par nom + date, épreuve par titre, tireurs et arbitres dédoublonnés                             |
| `create_competition`  | `title`, `date`, `weapon` (E/F/S/L/C), `gender` (M/F/X), `category`, `location?`, `templateId?`                                         | Épreuve créée avec les réglages par défaut de la fenêtre « Nouvelle compétition » (`buildDefaultCompetitionSettings`), ou ceux d'un modèle de formule (`templateId`) |
| `import_fencers`      | `competitionId`, `path` (absolu ; `.xml` `.cotcot` `.txt` `.csv` `.fff` `.xlsx`, 5 Mo max)                                              | Format détecté (XML FFE / cotcot, FFF, CSV, classeur Excel, TXT) ; doublons ignorés (même licence, ou même nom et prénom)                                            |
| `check_in`            | `competitionId`, `fencers` (ids ou dossards), `present`                                                                                 | Pointage ; abandons, exclusions, forfaits laissés tels quels                                                                                                         |
| `import_referees`     | `path`, et `competitionId` ou `dayId` (+ `weapons[]`)                                                                                   | Arbitres (Engarde, ou XML `<Arbitres>`) d'une épreuve, ou du groupe d'une journée puis reportés dans ses épreuves ; doublons ignorés                                 |
| `start_remote_server` | `competitionId`, `port?`                                                                                                                | Serveur des tablettes et écrans (HTTPS et interface : paramètres du poste)                                                                                           |
| `stop_remote_server`  | `competitionId`                                                                                                                         | ⚠️ Arrêt : tablettes et écrans déconnectés                                                                                                                           |
| `delete_competition`  | `competitionId`, `confirmTitle`                                                                                                         | ⚠️ Suppression définitive ; titre exact exigé                                                                                                                        |

## Orchestration sportive (lot 3)

Mêmes fonctions que l'écran (`src/shared/domain/pools/poolOrchestration.ts`, calcul du tableau), exécutées
dans le main (`src/main/engine/commands/sport.ts`). Chaque écriture met à jour les tables **et** l'état de
session, puis prévient l'écran (`onCompetitionEvents` : `session:changed`), qui le relit. L'état de
session porte une révision : une sauvegarde de l'écran faite sur un état périmé est refusée, puis relue.

| Outil             | Arguments                                                                                                              | Effet                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `generate_pools`  | `competitionId`, `poolCount?`, `minPerPool?`, `maxPerPool?`, `separation?`, `composition?`, `replace?`, `dryRun?`      | Tirage sur les tireurs pointés (serpentin, clubs et régions séparés), ou composition préparée (`composition`) ; poules lancées, poule n sur la piste n ; `PoolsGenerated` au journal. ⚠️ `replace` efface des poules jouées ou un tableau                                                                                                                                                                                 |
| `assign_referees` | `competitionId`, `replace?`, `includeUnchecked?`                                                                       | Un arbitre principal par poule, pointé, hors club des tireurs, charge équilibrée                                                                                                                                                                                                                                                                                                                                          |
| `record_score`    | `competitionId`, `matchId`, `scoreA`, `scoreB`, `winner?`, `specialStatus?`, `priority?`, `dryRun?`                    | Score de poule ou de tableau, contrôles de l'écran (score max, égalité, abandon / forfait / exclusion propagés) ; `dryRun` contrôle sans écrire                                                                                                                                                                                                                                                                           |
| `build_bracket`   | `competitionId`, `thirdPlaceMatch?`, `composition?`, `group?`, `ties?`, `seed?`, `manualOrder?`, `replace?`, `dryRun?` | Tableau depuis le classement après poules (ou le rang d'entrée sans poule), placé selon le mode de tirage de la formule ; graine tirée par le moteur sauf `seed`, rendue dans `draw` ; `manualOrder` : tirage saisi par le DT, contrôlé bloc par bloc (`draw.blocks` de l'aperçu `dryRun`) ; `composition` seulement en mode strict après les poules ; `TableauGenerated` au journal. ⚠️ `replace` efface un tableau joué |
| `export_results`  | `competitionId`, `format` (`xml` / `fff` / `csv` / `html` / `pdf`), `path`, `overwrite?`                               | Fichier de résultats dans un dossier accessible à l'agent                                                                                                                                                                                                                                                                                                                                                                 |

Formats pilotables : épreuve individuelle, tous les tours de poules d'une formule, tableau simple avec ou sans petite
finale, tableau arrêté à N tireurs ([ADR-0037](adr/0037-deroule-genere-par-la-formule.md)). Après
`close_pool_round` (ou `close_tableau_stage`), `generate_pools` tire le tour suivant sans `composition`, comme
l'écran : tireurs pointés répartis sur le classement du tour précédent (ou le cumul des tours, réglage `cumulative` du tour ;
rang d'entrée au tableau après un tableau arrêté), tailles et score maximum du tour lus dans la formule (`minPerPool` / `maxPerPool` priment) ;
`build_bracket` prend le classement de tous les tours ; `assign_referees` suit le tour courant
([ADR-0042](adr/0042-moteur-formules-multi-tours.md)). Une fois le tableau arrêté clos, `build_bracket` tire le tableau
suivant si la formule le prévoit (tableau préliminaire, restants à leur rang d'entrée), sinon refuse (`no_direct_elimination`).
Entrées directes et effectif cible (`entries`, `target` d'un tour ou d'un tableau, `update_competition_formula`) : tirage
en blocs, entrées en tête ([ADR-0048](adr/0048-entrees-directes-tableau-preliminaire.md)). « Tirer toutes les places » se tire sans `composition`, comme l'écran
(barrages, petite finale imposée, tableaux de classement créés au fil de `record_score`). Les épreuves par équipes (relais)
restent à l'écran (erreur `unsupported_format`) pour `generate_pools` et `build_bracket` sans `composition`, et pour `assign_referees` ;
le Tournoi des rapières, formule en briques (tour en vagues par niveau, binômes, [ADR-0043](adr/0043-rapieres-briques-generiques.md)),
est piloté comme toute formule, vagues comprises (`launch_pool_wave`, `end_pool_waves`).
`record_score` accepte aussi les tours multiples (tour courant ; tour terminé figé : `round_closed`),
les rapières et « toutes les places » (barrages, tableaux de classement listés par `list_matches`
avec leur nom dans `bracket`) et les tableaux séparés après les poules (un tableau par groupe, identifiants préfixés `F:32-0`). Refusées : épreuves par équipes, qui ont leurs outils
([ADR-0024](adr/0024-tableaux-separes-equipes-moteur.md)) : `generate_team_pools`,
`generate_team_tableau`, `record_relay_score` (score de chaque relais, dans l'ordre ; vainqueur
de la rencontre et rencontre suivante du tableau calculés), `reopen_relay` (dernier relais
terminé), `substitute_team_fencer` (remplaçant), même droit d'écriture sportive.

### Formules

Un agent règle la formule d'une épreuve comme l'écran, par les mêmes opérations du contrat
([FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md)) :

1. **Choisir un modèle** : `list_formula_templates` avec l'arme, la catégorie, le type et, s'il existe, l'en-tête
   fédéral (`federal`) et le titre de l'épreuve (`title`). Les modèles compatibles arrivent classés, chacun avec
   `score` et `reasons` ; les modèles fédéraux portent `validation` (« à valider » : utilisables, à relire par un DT).
   Le motif de championnat d'un modèle est cherché dans `Championnat`, puis dans le titre : l'extranet écrit
   `Championnat="FFE"` ([ADR-0047](adr/0047-modeles-federaux-selection.md)).
2. **Appliquer** : `create_competition` avec `templateId`, ou `apply_formula_template` sur une épreuve existante.
3. **Lire, ajuster** : `get_competition_formula` (phases, briques possibles, écarts au modèle, relevé de cohérence),
   puis `update_competition_formula` (opérations `insertPhase`, `removePhase`, `setPhase`, `setGeneral`, tout ou
   rien). Réglages de tableau : mode de tirage `draw` (`strict`, `pairs`, `groups`, `random`), `drawHeads`,
   `drawUpTo`, `allPlaces` et `placesUpTo` ; entrées directes `entries` et effectif cible `target` ; équipes :
   `teamMatch`, `teamEntryRanking`. Une phase commencée ne change plus de structure (refus `invalid_settings`).
4. **Dérouler** : `generate_pools`, `close_pool_round`, `build_bracket` (ou `skip_pools` pour un tableau sans
   poule), `close_tableau_stage` pour un tableau arrêté, puis `build_bracket` pour le tableau qui suit ; en
   équipes, `generate_team_pools` puis `generate_team_tableau` (qui accepte aussi `seed` et `manualOrder`).

## Paramétrage du poste et salles

Table `app_settings` (langue, thème, logo, HTTPS et interface du serveur distant, dossiers de
l'agent) et salles (`venues`, `venue_strips`) : lisibles en `--headless`. Les réglages de l'écran
(`localStorage`) y sont recopiés ; une modification par l'agent (`update_settings`) est appliquée à
l'écran ouvert (langue, thème). Au premier démarrage, les pistes déjà déclarées (journées, clubs)
deviennent la salle par défaut.

La salle par défaut fournit ses pistes aux nouvelles journées, aux nouveaux clubs et au nombre
d'arènes proposé par le serveur distant ; chaque piste peut porter un libellé et un appareil Cyrano
(IP, port, mode), repris par Cyrano tant que l'épreuve ou sa journée n'a pas sa propre table
(Paramètres → Salles et pistes).

| Outil               | Arguments                                                 | Effet                                                               |
| ------------------- | --------------------------------------------------------- | ------------------------------------------------------------------- |
| `update_settings`   | `language?`, `theme?`, `remoteHttps?`, `remoteInterface?` | Paramètres du poste (liste fermée : ni MCP, ni dossiers de l'agent) |
| `upsert_venue`      | `name`, `id?`, `stripCount?`, `isDefault?`                | Salle et ses pistes ; la première devient la salle par défaut       |
| `set_default_venue` | `venueId`                                                 | Salle par défaut                                                    |

## Épreuve, inscriptions et statistiques (#2689)

Opérations du contrat exposées telles quelles (`mcp:`, même validation et mêmes erreurs que
l'écran). Écriture, sur autorisation : `update_competition_details`, `include_in_season`,
`exclude_from_season`, `update_fencer_details`, `set_fencer_rankings`, `unregister_fencers`,
`register_team`, `unregister_team`, `assign_team_fencer`, `unassign_team_fencer`,
`update_referee_details`, `set_referee_availability`, `unregister_referee`, `add_referee_comment`.
Lecture : `get_competition_state`, `get_competition_stats`, `get_competition_timeline`,
`get_match_timeline`, `get_match_history`, `list_score_audit`, `list_match_timings`,
`list_remote_events`, `get_season_ranking`, `list_fencer_stats`, `get_fencer_stats`,
`get_fencer_history`, `list_referee_stats`, `list_referee_matches`, `list_referee_comments`,
`get_match_cards`, `get_cards_by_match_ids`.

Sans outil :

- réglages et plan de salle de l'épreuve (`updateCompetitionSettings` : ADR-0033 ;
  `saveArenaPlan`, `getArenaPlan` : ADR-0025) ;
- espace « Vue DT » (`configureDtView` porte un mot de passe, ADR-0022 ; `getDtViewStatus` lit
  le serveur distant, absent du contexte de l'agent) ;
- signatures (`signPoolSheet`, `signMatchSheet` : elles engagent l'arbitre ou le tireur ;
  `getPoolSignatures`, `getTableauSignatures` : images) ;
- `resetSeason` (efface le classement de saison), `recordMatchEvents` et
  `replaceSimulatedMatchEvents` (relevés de l'arène, simulation) ;
- `registerFencers`, `registerReferees` : déjà couverts par `import_fencers` et `import_referees`.

Couverture : `src/main/mcp/mcpCoverage.test.ts` échoue pour toute opération du contrat sans outil
qui n'est ni exclue avec son motif, ni dans la liste restant à traiter.

## Exercices et matériel du club (#2689, lot 2)

Opérations du contrat exposées telles quelles. Lecture : `list_club_exercises`,
`list_club_items`, `list_club_loans`, `list_club_categories`, `list_club_brands`. Écriture, sur
autorisation : `create_club_exercise`, `update_club_exercise_details`, `delete_club_exercise`,
`add_club_item`, `add_club_item_series`, `update_club_item_details`, `remove_club_item`,
`lend_club_item`, `return_club_loan`, `delete_club_loan`, `create_club_category`,
`rename_club_category`, `delete_club_category`, `create_club_brand`, `rename_club_brand`,
`delete_club_brand`.

Les fichiers intégrés (images, facture PDF) sont retirés des réponses. L'inventaire verrouillé
refuse aussi les écritures de l'agent.

Sans outil : `setClubInventoryLock` (le verrou protège contre les modifications),
`getClubInventoryLock`, imports de fichiers (`importClubExercises`, `importClubItems`). Membres,
entraîneurs, combats, synchronisation et sauvegardes : lots suivants.

## Séances du club (Mode Club, #1872)

Mêmes dépôts que l'onglet Séances (`db.club`). Lecture : `list_clubs`, `list_club_sessions`,
`get_club_session` (présents et encadrement par nom, plan, notes, bilan). Écriture, sur autorisation :

| Outil                   | Effet                                                                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `create_club_session`   | Séance du club : date, intitulé, arme, pistes, maîtres d'armes, objectifs, tranche d'âge ; `planned: true` la prépare sans l'ouvrir |
| `start_club_session`    | Ouvre une séance préparée                                                                                                           |
| `close_club_session`    | Ferme une séance ouverte : combats non terminés annulés, séance déliée du serveur d'entraînement                                    |
| `reopen_club_session`   | Rouvre une séance fermée                                                                                                            |
| `update_club_session`   | Modifie les champs fournis, dont le bilan (`feedback` : `rating` 1 à 5, `wentWell`, `toImprove`) et les notes                       |
| `check_in_club_members` | Pointe (`present: true`) ou dépointe des membres (200 au plus par appel)                                                            |

Pas de suppression de séance par l'agent, ni de saisie de combats : à l'écran. Pas de données
personnelles au-delà des noms (ni licence, ni date de naissance). Aucune notification n'est
encore envoyée à l'écran du club après une écriture de l'agent.

| Fichier                                          | Rôle                                                                                                                                                                                                      |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main/mcp/mcpTools.ts`                       | Outils en lecture                                                                                                                                                                                         |
| `src/main/mcp/mcpWriteTools.ts`                  | Outils d'écriture (lot 2)                                                                                                                                                                                 |
| `src/main/mcp/mcpAdminTools.ts`                  | Paramétrage, salles, arbitres, serveur distant, suppression                                                                                                                                               |
| `src/main/mcp/mcpSportTools.ts`                  | Orchestration sportive (lot 3)                                                                                                                                                                            |
| `src/main/mcp/mcpClubTools.ts`                   | Séances du Mode Club                                                                                                                                                                                      |
| `src/main/engine/commands/`                      | Commandes du moteur (ADR-0003, ex-`src/main/domain`) : `sport.ts` (poules, scores, tableau), `exportResults.ts`, `settings.ts`, `files.ts`                                                                |
| `src/main/batchImport.ts`, `src/main/cliArgs.ts` | `--batch-import`, `--mcp*`                                                                                                                                                                                |
| `src/main/mcp/mcpServer.ts`                      | Serveur HTTP JSON-RPC, jeton, contrôle Host / Origin                                                                                                                                                      |
| `src/main/mcp/mcpSettings.ts`                    | Réglages et jeton chiffré                                                                                                                                                                                 |
| `src/main/mcp/mcpController.ts`                  | Contrôleur du serveur (réglages, jeton, journal), démarrage à l'ouverture de la base ; opérations `getMcpStatus`, `updateMcpSettings`, `regenerateMcpToken`, `listMcpLog` par le port du poste (ADR-0022) |
| `src/renderer/components/McpSettingsSection.tsx` | Section des Paramètres                                                                                                                                                                                    |
| `plugins/bpm-escrime/`                           | Plugin Claude Code : `.mcp.json`, skill, commandes `/bp-etat`, `/bp-journee`, `/bp-epreuve` ; marketplace `.claude-plugin/marketplace.json`                                                               |

## Suite (épique #1880)

L'écran garde son propre état : la source de vérité unique dans le main (tablettes et Cyrano
compris) reste à faire, de même que le calcul du tableau déplacé de `src/renderer` vers
`src/shared`, les cartons dans `record_score` et l'affectation des arbitres par `refereeManager`.

<!-- outils-mcp:début (généré par npm run docs:mcp, ne pas éditer) -->

## Référence des outils (173)

Générée depuis les schémas des outils (`src/main/mcp/*Tools.ts`).

### En lecture (63)

### `list_competitions` — Lister les épreuves

_lecture._ Épreuves enregistrées : titre, date, arme, sexe, catégorie, journée, phase en cours.

Aucun argument.

### `get_competition` — Détail d’une épreuve

_lecture._ Détail d’une épreuve : réglages, phases, nombre de tireurs et de poules.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `list_fencers` — Tireurs d’une épreuve

_lecture._ Tireurs d’une épreuve : nom, club, statut de pointage, classement.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_pool_ranking` — Classement des poules

_lecture._ Classement de chaque poule (ou d’une poule) : victoires, indice, rang ; avancement des matchs.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |
| `poolId`        | string |        | Restreint à une poule (facultatif)                |

### `get_bracket` — Tableau d’élimination directe

_lecture._ Matchs du tableau : tour, tireurs, score, vainqueur (exempts inclus). Tableaux séparés après les poules : tous les tableaux, chaque match avec son groupe, ou celui de « group ».

| Argument        | Type   | Requis | Description                                                                       |
| --------------- | ------ | ------ | --------------------------------------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions)                                 |
| `group`         | string |        | Tableaux séparés après les poules : groupe du tableau (« F », « M ») ; facultatif |

### `list_referees` — Arbitres d’une épreuve

_lecture._ Arbitres d’une épreuve : nom, club, catégorie, statut.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `day_overview` — Journée multi-épreuves

_lecture._ Sans dayId : journées enregistrées. Avec dayId : épreuves, statut des arbitres partagés et conflits.

| Argument | Type   | Requis | Description               |
| -------- | ------ | ------ | ------------------------- |
| `dayId`  | string |        | Identifiant de la journée |

### `strip_occupation` — Occupation des pistes

_lecture._ Pistes de la journée : épreuve et match en cours, piste libre ou réservée.

| Argument | Type   | Requis | Description               |
| -------- | ------ | ------ | ------------------------- |
| `dayId`  | string | oui    | Identifiant de la journée |

### `server_status` — Serveur de saisie distante

_lecture._ Serveurs distants actifs : URL, séance ouverte, arènes (match, score, statut), écrans connectés, fin estimée de la phase en cours (durées de référence ajustées en direct).

Aucun argument.

### `cyrano_status` — Appareils de piste Cyrano

_lecture._ Serveur Cyrano : en marche, port, pistes déclarées et dernier statut reçu.

Aucun argument.

### `list_matches` — Lister les matchs

_lecture._ Matchs de poule et de tableau d’une épreuve avec leur identifiant (matchId pour record_score), tireurs, score, état (ready : à tirer, done : joué, pending : tireur attendu) et piste.

| Argument        | Type                       | Requis | Description                                       |
| --------------- | -------------------------- | ------ | ------------------------------------------------- |
| `competitionId` | string                     | oui    | Identifiant de la compétition (list_competitions) |
| `poolNumber`    | number                     |        | Matchs d’une poule seulement                      |
| `state`         | `pending`, `ready`, `done` |        |                                                   |

### `get_settings` — Paramètres du poste

_lecture._ Paramètres globaux du poste (langue, thème, HTTPS et interface du serveur distant) et nombre de pistes de la salle par défaut. Aucun secret.

Aucun argument.

### `list_venues` — Lister les salles

_lecture._ Salles déclarées et leurs pistes ; la salle par défaut fournit ses pistes aux journées.

Aucun argument.

### `list_clubs` — Lister les clubs

_lecture._ Clubs du Mode Club : identifiant, nom, nombre de pistes, arme par défaut.

Aucun argument.

### `list_club_sessions` — Lister les séances d’un club

_lecture._ Séances d’un club, les plus récentes d’abord : identifiant, date, intitulé, statut (planned : préparée ; open : ouverte ; closed : fermée), nombre de présents. Filtres facultatifs par période et par statut.

| Argument | Type                                    | Requis | Description                      |
| -------- | --------------------------------------- | ------ | -------------------------------- |
| `clubId` | string                                  | oui    | Identifiant du club (list_clubs) |
| `from`   | string                                  |        | Date minimale AAAA-MM-JJ         |
| `to`     | string                                  |        | Date maximale AAAA-MM-JJ         |
| `status` | `planned`, `open`, `closed`, `archived` |        |                                  |

### `get_club_session` — Détail d’une séance

_lecture._ Séance d’un club : date, intitulé, arme, statut, maîtres d’armes et présents (noms), plan de cours (titres et durées), objectifs, notes et bilan.

| Argument    | Type   | Requis | Description                                   |
| ----------- | ------ | ------ | --------------------------------------------- |
| `sessionId` | string | oui    | Identifiant de la séance (list_club_sessions) |

### `list_check_in_candidates` — Tireurs à pointer, par nom

_lecture._ Tireurs de l’épreuve dont le nom (et le prénom, s’il est donné) correspondent, sans accents ni casse. N’écrit rien : le pointage se confirme ensuite par check_in.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |
| `lastName`      | string | oui    |                                                   |
| `firstName`     | string |        |                                                   |

### `get_season_ranking` — Classement de saison

_lecture._ Classement de saison : cumul par tireur (victoires, points Quest, touches) et épreuves versées.

Aucun argument.

### `list_referee_matches` — Matchs de poule et leurs arbitres

_lecture._ Matchs de poule d’une épreuve avec leur arbitre : historique des arbitrages (numéro, poule, tireurs, score, statut). « referees » : arbitres du match avec leur rôle (P, A, V ; match de poule sans arbitre propre : ceux de sa poule), docs/adr/0084.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_match_timeline` — Journal d’un match

_lecture._ Journal d’un match en ordre chronologique : changements de score (auteur, motif), touches, cartons, sorties d’arène.

| Argument  | Type   | Requis | Description |
| --------- | ------ | ------ | ----------- |
| `matchId` | string | oui    |             |

### `get_competition_timeline` — Journal des matchs d’une épreuve

_lecture._ Journal de tous les matchs d’une épreuve, en ordre chronologique.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `list_fencer_stats` — Statistiques des tireurs

_lecture._ Statistiques de chaque tireur d’une épreuve : touches par zone, touches reçues, cartons, sorties d’arène, durée des matchs. Écran : onglet Statistiques, rapport de fin de tournoi.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_fencer_stats` — Statistiques d’un tireur

_lecture._ Statistiques d’un tireur (null si le tireur n’existe pas).

| Argument   | Type   | Requis | Description |
| ---------- | ------ | ------ | ----------- |
| `fencerId` | string | oui    |             |

### `get_fencer_history` — Historique d’un tireur

_lecture._ Historique d’un tireur : ses matchs (adversaire, scores, durée), avec touches et cartons de chacun.

| Argument   | Type   | Requis | Description |
| ---------- | ------ | ------ | ----------- |
| `fencerId` | string | oui    |             |

### `list_referee_stats` — Statistiques des arbitres

_lecture._ Statistiques des arbitres d’une épreuve : matchs arbitrés, durée moyenne, cartons, appels au DT, repos moyen entre deux matchs.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `list_match_timings` — Horodatage des matchs

_lecture._ Horodatage des matchs d’une épreuve (début, fin, durée, piste, arbitre) pour les indicateurs d’organisation.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `list_remote_events` — Événements des saisies distantes

_lecture._ Événements des saisies distantes d’une épreuve : appels au DT, déconnexions, synchronisations hors ligne, erreurs de synchronisation.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_match_cards` — Cartons d’un match

_lecture._ Cartons d’un match, en ordre chronologique.

| Argument  | Type   | Requis | Description |
| --------- | ------ | ------ | ----------- |
| `matchId` | string | oui    |             |

### `get_cards_by_match_ids` — Cartons de plusieurs matchs

_lecture._ Cartons de plusieurs matchs (feuilles imprimées), en ordre chronologique.

| Argument   | Type     | Requis | Description |
| ---------- | -------- | ------ | ----------- |
| `matchIds` | string[] | oui    |             |

### `get_competition_events` — Journal d’une épreuve

_lecture._ Journal d’une épreuve (#1980) : événements postérieurs à la révision « since » (resynchronisation, audit), auteur, source et heure. Identifiants seulement, pas de noms.

| Argument        | Type    | Requis | Description                                       |
| --------------- | ------- | ------ | ------------------------------------------------- |
| `competitionId` | string  | oui    | Identifiant de la compétition (list_competitions) |
| `since`         | integer |        | Dernière révision connue (0 : tout)               |
| `limit`         | integer |        | Nombre maximum (1000)                             |

### `get_competition_state` — État de l’épreuve (moteur)

_lecture._ État de l’épreuve tenu par le moteur (docs/adr/0017) : poules, tours, tableau, tableaux de classement, classements, phase. « revision » : révision du journal, à comparer au signal journal:appended pour savoir s’il faut relire. « preparedPools » : poules écrites en base par une version précédente (lecture seule), pour le tour 1 seulement ; vide si l’état a des poules ou un tour clos. Arbitres (docs/adr/0084) : chaque poule, match de poule et match de tableau porte « refereeRoles » ([{ referee, role, strip }], rôle P, A ou V ; match de poule sans arbitre propre : ceux de sa poule) ; « referee » (principal) et « referees » (principaux, puis assistants) restent.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_match_history` — Historique des scores d’un match

_lecture._ Historique d’un match dans le journal de l’épreuve : auteur, source, heure de chaque score passé par recordScore (écran, tablettes, appareils de piste, agent). Retraits et réintégrations de tireurs (abandon, forfait, exclusion, carton noir) compris. Corrections de poule après tirage du tableau comprises. Pas encore journalisés (ADR-0005) : épreuves par équipes, tableaux séparés.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |
| `matchId`       | string | oui    |                                                   |

### `list_competition_progress` — Avancement des épreuves

_lecture._ Avancement de chaque épreuve du poste (docs/adr/0062, #2533) : phase en cours (la première non terminée : poules, barrages, tableau…) et matchs saisis / total de cette phase, pour la carte d’accueil. Une ligne par épreuve, une seule requête.

Aucun argument.

### `list_score_audit` — Historique des scores d’une épreuve

_lecture._ Historique des scores d’une épreuve : ancien et nouveau score, auteur, arbitre, motif de correction, adresse de la tablette (retirée sur le réseau).

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `list_score_authors` — Auteurs des scores d’une épreuve

_lecture._ Auteur de la dernière saisie du score de chaque match (docs/adr/0109) : origine et, pour un poste client, identifiant de connexion du compte. Lu du journal.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `list_referee_comments` — Commentaires des formateurs sur les arbitres

_lecture._ Commentaires des formateurs sur les arbitres d’une épreuve (espace formateurs), du plus ancien au plus récent.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |
| `refereeId`     | string |        |                                                   |

### `get_competition_stats` — Chiffres de l’épreuve

_lecture._ Chiffres de l’épreuve : tireurs, matchs de poule joués et à jouer, durée moyenne, dix meilleurs tireurs (victoires puis touches données).

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `list_club_exercises` — Lister les exercices d’un club

_lecture._ Bibliothèque d’exercices d’un club (propre à chaque club, ADR-0085).

| Argument | Type   | Requis | Description                     |
| -------- | ------ | ------ | ------------------------------- |
| `clubId` | string | oui    | Identifiant du club (listClubs) |

### `list_club_items` — Lister le matériel d’un club

_lecture._ Matériel du club ; réformés inclus sauf includeRetired false.

| Argument         | Type    | Requis | Description                     |
| ---------------- | ------- | ------ | ------------------------------- |
| `clubId`         | string  | oui    | Identifiant du club (listClubs) |
| `includeRetired` | boolean |        |                                 |

### `list_club_loans` — Lister les prêts de matériel

_lecture._ Prêts de matériel du club, les plus récents d’abord ; open : en cours ou rendus.

| Argument   | Type    | Requis | Description                             |
| ---------- | ------- | ------ | --------------------------------------- |
| `clubId`   | string  | oui    | Identifiant du club (listClubs)         |
| `memberId` | string  |        | Identifiant du membre (listClubMembers) |
| `itemId`   | string  |        | Identifiant du matériel (listClubItems) |
| `open`     | boolean |        |                                         |

### `list_club_categories` — Lister les catégories de matériel

_lecture._ Catégories de matériel créées par le club, triées par nom.

| Argument | Type   | Requis | Description                     |
| -------- | ------ | ------ | ------------------------------- |
| `clubId` | string | oui    | Identifiant du club (listClubs) |

### `list_club_brands` — Lister les marques de matériel

_lecture._ Marques du catalogue du club, triées par nom.

| Argument | Type   | Requis | Description                     |
| -------- | ------ | ------ | ------------------------------- |
| `clubId` | string | oui    | Identifiant du club (listClubs) |

### `get_competition_formula` — Lire la formule d’une épreuve

_lecture._ Formule d’une épreuve : phases de la frise (clés pool-0, pool-1…, quest, tableau ; tableau qui suit un tableau arrêté : tableau-1…, docs/adr/0048), réglages, briques autorisées à chaque position (insertOptions[i] : avant la phase i ; dernier : en fin), origine, état standard / adapted / free et écarts au modèle, relevé de cohérence avec la catégorie.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_match_durations` — Durées de match de référence

_lecture._ Durées de match de référence du poste par arme, phase, score, sexe et catégorie : référence effective, historique mesuré, réglage du DT, changement de piste.

Aucun argument.

### `list_formula_templates` — Lister les modèles de formule

_lecture._ Modèles de formule : fournis par l’application (lecture seule ; modèles fédéraux FIE, FFE, ASL par saison, « validation » : à valider ou validé) puis personnels du poste. Filtres facultatifs : arme, catégorie, épreuve par équipes, texte. « federal » (facultatif) : en-tête fédéral de l’épreuve (championnat, domaine, sexe) ; « title » (facultatif) : titre de l’épreuve, où le motif de championnat est aussi cherché. Arme donnée : modèles compatibles classés du mieux au moins bien adapté, chacun avec « score » et « reasons » (critères satisfaits : championnat, domaine, sexe, effectif, type, catégorie, arme, validé, saison) ; sans en-tête fédéral, le standard en tête. « standardId » : modèle standard du contexte (arme donnée ; sans catégorie, celui de la catégorie Senior).

| Argument      | Type                                                                                 | Requis | Description                                                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `weapon`      | `E`, `F`, `S`, `L`, `C`                                                              |        |                                                                                                                                                                                                           |
| `category`    | `U9`, `U11`, `U13`, `U15`, `U17`, `U20`, `U23`, `SEN`, `V35`, `V1`, `V2`, `V3`, `V4` |        |                                                                                                                                                                                                           |
| `isTeamEvent` | boolean                                                                              |        |                                                                                                                                                                                                           |
| `text`        | string                                                                               |        |                                                                                                                                                                                                           |
| `federal`     | object                                                                               |        | En-tête fédéral de l’épreuve (import XML de l’extranet) : sert au classement des modèles                                                                                                                  |
| `title`       | string                                                                               |        | Titre de l’épreuve (TitreLong) : le motif de championnat d’un modèle y est cherché après le champ « Championnat », qui vaut « FFE » dans les fichiers de l’extranet ; absent : titre de l’en-tête fédéral |

### `get_day_timeline` — Salle : état temporel de la journée

_lecture._ Onglet Salle (docs/adr/0067) : par épreuve de la journée, phase, matchs saisis / total, horaire annoncé, fin estimée par le planificateur de journée recalé, pastille (terminée, rouge « blocage » avec ses motifs, grise « sans horaire »). Champ « plan » (docs/adr/0069) : pistes de la journée et leurs fenêtres d’indisponibilité, blocs par piste (poules, tours de tableau, commencés ou à venir), heures prévues des phases par épreuve, alertes (arbitres insuffisants, aucune piste), charge des arbitres par arme, repos entre deux tours. Champ « resources » (docs/adr/0111) : arbitres de la journée (nom court, club, état libre / en match / en pause / absent / tireur, matchs arbitrés, dernier passage) et pistes (libre, occupée, hors service, rencontre en cours ; sans principal : arbitres proposés pour assign_referee).

| Argument | Type   | Requis | Description                               |
| -------- | ------ | ------ | ----------------------------------------- |
| `dayId`  | string | oui    | Identifiant de la journée (listEventDays) |

### `list_day_unavailabilities` — Indisponibilités datées de la journée

_lecture._ Indisponibilités datées de la journée (docs/adr/0068) : fenêtres [début, fin[ des arbitres du groupe (arrivée, départ, pause) et des pistes de la salle (échauffement, cérémonie, réservation). Début null : depuis l’ouverture ; fin null : jusqu’à nouvel ordre.

| Argument | Type   | Requis | Description                               |
| -------- | ------ | ------ | ----------------------------------------- |
| `dayId`  | string | oui    | Identifiant de la journée (listEventDays) |

### `get_published_day_plan` — Plan publié de la journée

_lecture._ Plan publié de la journée (docs/adr/0079) : version demandée, sinon la dernière ; null si aucune. Par bloc (poule, tour de tableau) : pistes, début et fin annoncés ; par épreuve : début, fin des poules, début du tableau, finale, fin. Une version ne change jamais.

| Argument  | Type    | Requis | Description                               |
| --------- | ------- | ------ | ----------------------------------------- |
| `dayId`   | string  | oui    | Identifiant de la journée (listEventDays) |
| `version` | integer |        | Version ; absente : la dernière           |

### `list_day_plan_versions` — Versions du plan de la journée

_lecture._ Versions publiées du plan de la journée, la première en tête : numéro, instant, auteur, convocations déplacées par rapport à la version précédente.

| Argument | Type   | Requis | Description                               |
| -------- | ------ | ------ | ----------------------------------------- |
| `dayId`  | string | oui    | Identifiant de la journée (listEventDays) |

### `get_announced_schedule` — Horaire annoncé d’une épreuve

_lecture._ Horaire annoncé d’une épreuve par la dernière version publiée du plan de sa journée (docs/adr/0079 §3, §9) : version et instant de publication ; par bloc (poule, tour de tableau) : pistes, début et fin annoncés ; épreuve : début, fin des poules, début du tableau, finale, fin. Ni auteur ni nom. null sans version publiée ou hors journée. Lisible au poste client et aux comptes : c’est l’heure imprimée sur les feuilles et montrée sur le réseau.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `list_dt_calls` — Appels du DT en cours

_lecture._ Appels du DT en cours dans l’épreuve (carton noir, abandon, interruption signalés par la tablette ou l’appareil de piste), du plus ancien au plus récent : arène, numéro de piste et de match, motif, tireur (identifiant), heure. Identifiants seulement.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_strip_plan` — Plan des pistes

_lecture._ Plan des pistes de l’épreuve : première piste et pistes indisponibles (plan par défaut : piste 1, aucune indisponible ; updatedAt null).

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `list_prints` — Impressions de l’épreuve

_lecture._ Impressions enregistrées d’une épreuve (docs/adr/0064) : pour chaque document (feuille de poule, feuille de match, arbre) et chaque empreinte, la dernière impression et le dernier export PDF, avec heure, auteur et source. Une empreinte différente de celle du document courant signale un document modifié depuis l’impression.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_artistic_report` — Rapport artistique

_lecture._ Rapport artistique typé pour les feuilles imprimées et PDF (ordre de passage, classement, note détaillée par juge, décisions de cartons) : lignes classées de la portée « validated » (défaut) ou « published », participants nommés, incidents tranchés seulement. Calcul du domaine, jamais de l’écran.

| Argument        | Type                     | Requis | Description                                       |
| --------------- | ------------------------ | ------ | ------------------------------------------------- |
| `competitionId` | string                   | oui    | Identifiant de la compétition (list_competitions) |
| `scope`         | `validated`, `published` |        |                                                   |

### `get_artistic_results_file` — Fichier de résultats artistiques

_lecture._ Fichier de résultats artistiques (CSV du classement, CSV du détail par juge, JSON) : nom proposé et contenu base64. Portée « validated » (validées et publiées, défaut) ou « published » (publiées seulement, reclassées entre elles). Pénalités = décisions appliquées ; classement distinct par épreuve ; aucun XML sportif.

| Argument        | Type                        | Requis | Description                                       |
| --------------- | --------------------------- | ------ | ------------------------------------------------- |
| `competitionId` | string                      | oui    | Identifiant de la compétition (list_competitions) |
| `format`        | `csv`, `csv_detail`, `json` | oui    |                                                   |
| `scope`         | `validated`, `published`    |        |                                                   |

### `list_artistic_profiles` — Profils de notation artistique

_lecture._ Profils de notation artistique disponibles (classique FFE v4.1, laser ASL-FFE 2026-2027) : formule, programmes, critères, N3 permis, règles non confirmées (résultat provisoire).

Aucun argument.

### `get_artistic_state` — État artistique de l’épreuve

_lecture._ État artistique de l’épreuve rejoué du journal : profil, jury, prestations (états, bulletins reçus, pénalités décidées), notes explicables par juge (N1, N2, total), note finale et classement. Calcul du domaine, jamais de l’écran.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `list_artistic_judge_accounts` — Comptes liables à un juge artistique

_lecture._ Comptes du poste qu’on peut lier à un juge du jury : identifiant et nom de connexion des comptes qui voient cette épreuve (ni rôle, ni mot de passe). Poste sans comptes : liste vide. Sert à composer le jury avec « accounts » (ADR-0097).

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_artistic_timing` — Chronométrage d’une prestation artistique

_lecture._ Chronométrage d’une prestation laser, par chronométreur : durée de performance, temps d’opposition (respiration de 5 s comprise), contrôles du règlement (durée, 60 % duel / 50 % bataille) et propositions de pénalité, avec l’heure du moteur pour afficher un chrono qui survit à un rafraîchissement. Une proposition n’est pas une décision : aucun point n’est déduit.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |
| `performanceId` | string | oui    |                                                   |

### `get_artistic_ballot` — Bulletin d’un juge artistique

_lecture._ Bulletin courant d’un juge pour une prestation et un programme : phrases (difficulté, note, annotation « manquante ») et critères artistiques, avec sa version. Vide (version 0) tant que rien n’est envoyé. Une note à null n’est pas encore saisie.

| Argument        | Type                          | Requis | Description                                       |
| --------------- | ----------------------------- | ------ | ------------------------------------------------- |
| `competitionId` | string                        | oui    | Identifiant de la compétition (list_competitions) |
| `performanceId` | string                        | oui    |                                                   |
| `program`       | `single`, `technique`, `free` | oui    |                                                   |
| `judgeId`       | string                        | oui    |                                                   |

### `get_artistic_jury_access_status` — État de l’accès des juges par code

_lecture._ État de l’espace « Jury » de la saisie distante : serveur démarré, espace ouvert, juges dont le code est actif et jurés connectés (ADR-0098). Aucun code.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_artistic_seat` — Place dans le jury artistique

_lecture._ Place de l’appelant dans le jury d’une épreuve artistique : poste local (« station »), Direction technique (« directorate »), compte lié à un juge (« judge ») ou compte sans lien (« none »). Rend le juge lié (absent pour le poste local) et si ce juge préside. Sert à ouvrir la vue du juge sur tablette (ADR-0097 § 7) ; aucune note.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `get_artistic_deliberation` — Délibération d’une prestation artistique

_lecture._ Fenêtre de délibération d’une prestation : par juge, état des bulletins et notes (NFJ, N1, N2), incidents regroupés (sources distinctes, seuil, sanction proposée, décision) et compteurs séparés : signalements, pénalités validées, note finale. Avec « viewerJudgeId » : un juge qui n’a pas clôturé tous ses bulletins ne voit pas les notes de ses pairs (indépendance du président-juge) ; sans : vue du DT.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |
| `performanceId` | string | oui    |                                                   |
| `viewerJudgeId` | string |        |                                                   |

### En écriture, sur autorisation (110)

### `create_competition` — Créer une épreuve

_écriture._ Crée une épreuve avec les réglages par défaut de l’application (identiques à la fenêtre « Nouvelle compétition »), ou ceux d’un modèle de formule (« templateId », voir list_formula_templates). Armes : E épée, F fleuret, S sabre, L Sabre Laser, C autre.

| Argument     | Type                                                                                 | Requis | Description                                |
| ------------ | ------------------------------------------------------------------------------------ | ------ | ------------------------------------------ |
| `title`      | string                                                                               | oui    |                                            |
| `date`       | string                                                                               | oui    | AAAA-MM-JJ                                 |
| `weapon`     | `E`, `F`, `S`, `L`, `C`                                                              | oui    |                                            |
| `gender`     | `M`, `F`, `X`                                                                        | oui    |                                            |
| `category`   | `U9`, `U11`, `U13`, `U15`, `U17`, `U20`, `U23`, `SEN`, `V35`, `V1`, `V2`, `V3`, `V4` | oui    |                                            |
| `location`   | string                                                                               |        |                                            |
| `templateId` | string                                                                               |        | Modèle de formule (list_formula_templates) |
| `dryRun`     | boolean                                                                              |        | Décrit le résultat sans rien écrire        |

### `import_fencers` — Importer des tireurs

_écriture, idempotent._ Importe un fichier de tireurs (XML FFE / cotcot, FFF, CSV, TXT) dans une épreuve. Doublons (même licence, ou même nom et prénom) ignorés.

| Argument        | Type    | Requis | Description                              |
| --------------- | ------- | ------ | ---------------------------------------- |
| `competitionId` | string  | oui    |                                          |
| `path`          | string  | oui    | Chemin absolu du fichier sur le poste DT |
| `dryRun`        | boolean |        | Décrit le résultat sans rien écrire      |

### `import_day` — Préparer une journée

_écriture, idempotent._ Crée (ou complète) une journée multi-épreuves à partir d’un manifeste : épreuves, fichiers de tireurs, fichier d’arbitres (Engarde). Relancer le même manifeste ne crée aucun doublon (journée par nom + date, épreuve par titre, tireurs et arbitres dédoublonnés).

| Argument       | Type     | Requis | Description                              |
| -------------- | -------- | ------ | ---------------------------------------- |
| `name`         | string   | oui    |                                          |
| `date`         | string   | oui    | AAAA-MM-JJ                               |
| `stripCount`   | number   |        |                                          |
| `location`     | string   |        |                                          |
| `competitions` | object[] | oui    |                                          |
| `refereesFile` | string   |        | Fichier d’arbitres Engarde (.txt / .csv) |
| `dryRun`       | boolean  |        | Décrit le résultat sans rien écrire      |

### `update_settings` — Modifier les paramètres du poste

_écriture, idempotent._ Modifie des paramètres globaux validés par schéma. Les réglages du serveur MCP et les dossiers accessibles à l’agent ne se changent que dans l’application.

| Argument          | Type                                                          | Requis | Description                                              |
| ----------------- | ------------------------------------------------------------- | ------ | -------------------------------------------------------- |
| `language`        | `fr`, `en`, `br`, `ca`, `de`, `es`, `pt`, `it`, `ru`, `zh-HK` |        |                                                          |
| `theme`           | string                                                        |        |                                                          |
| `remoteHttps`     | boolean                                                       |        | Serveur distant en HTTPS                                 |
| `remoteInterface` | string                                                        |        | Interface d’écoute du serveur distant (0.0.0.0 = toutes) |
| `dryRun`          | boolean                                                       |        | Décrit le résultat sans rien écrire                      |

### `upsert_venue` — Déclarer une salle

_écriture, idempotent._ Crée ou remplace une salle et ses pistes. La première salle devient la salle par défaut ; ses pistes sont reprises par les nouvelles journées.

| Argument     | Type    | Requis | Description                                     |
| ------------ | ------- | ------ | ----------------------------------------------- |
| `id`         | string  |        | Salle existante à remplacer (absent = création) |
| `name`       | string  | oui    |                                                 |
| `stripCount` | number  |        | Nombre de pistes numérotées 1…n                 |
| `isDefault`  | boolean |        | Salle par défaut                                |
| `dryRun`     | boolean |        | Décrit le résultat sans rien écrire             |

### `set_default_venue` — Salle par défaut

_écriture, idempotent._ Choisit la salle utilisée par défaut (list_venues).

| Argument  | Type   | Requis | Description |
| --------- | ------ | ------ | ----------- |
| `venueId` | string | oui    |             |

### `import_referees` — Importer des arbitres

_écriture, idempotent._ Importe un fichier d’arbitres (Engarde .txt / .csv, ou XML avec <Arbitres>) dans une épreuve (« competitionId »), ou dans le groupe d’une journée (« dayId », avec leurs armes d’arbitrage) puis les reporte dans ses épreuves. Doublons ignorés.

| Argument        | Type            | Requis | Description                                       |
| --------------- | --------------- | ------ | ------------------------------------------------- |
| `competitionId` | string          |        | Identifiant de la compétition (list_competitions) |
| `dayId`         | string          |        | Journée (day_overview) : arbitres partagés        |
| `path`          | string          | oui    | Chemin absolu du fichier sur le poste DT          |
| `weapons`       | `E`, `F`, `S`[] |        | Armes d’arbitrage (journée) ; vide = toutes       |
| `dryRun`        | boolean         |        | Décrit le résultat sans rien écrire               |

### `start_remote_server` — Démarrer le serveur distant

_écriture._ Démarre le serveur des tablettes d’arbitre et écrans d’arène d’une épreuve (HTTPS et interface : paramètres du poste ; une arène par poule, sinon par piste de la journée ou de la salle). Il écoute sur le réseau local : accord du DT indispensable.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |
| `port`          | number |        | Port (défaut 8066)                                |

### `stop_remote_server` — Arrêter le serveur distant

_⚠️ écriture, destructif, idempotent._ Arrête le serveur distant d’une épreuve : tablettes et écrans déconnectés. Accord du DT indispensable.

| Argument        | Type   | Requis | Description                                       |
| --------------- | ------ | ------ | ------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions) |

### `delete_competition` — Supprimer une épreuve

_⚠️ écriture, destructif._ Supprime définitivement une épreuve et toutes ses données. Exige son titre exact (« confirmTitle ») et l’accord du DT.

| Argument        | Type    | Requis | Description                                       |
| --------------- | ------- | ------ | ------------------------------------------------- |
| `competitionId` | string  | oui    | Identifiant de la compétition (list_competitions) |
| `confirmTitle`  | string  | oui    |                                                   |
| `dryRun`        | boolean |        | Décrit le résultat sans rien écrire               |

### `export_results` — Exporter les résultats

_écriture, idempotent._ Écrit les résultats dans un fichier d’un dossier accessible à l’agent : xml (BPM - Escrime / FFE), xml-fie (XML FIE 3.3, valide contre le schéma de la FIE), fff (classement FFE), csv (classement après poules), html ou pdf (classement final), book (dossier complet en PDF, comme « PDF complet avec signatures » de l’écran : page de garde, sommaire, feuilles d’appel, poules de chaque tour avec signatures, classement provisoire, tableaux, classement final s’il est acquis ; toujours complet, sans filtre ; épreuve individuelle). Classement final : tableau terminé, ou, formule sans tableau, dernier tour de poules entièrement saisi. « overwrite: true » pour remplacer un fichier existant.

| Argument        | Type                                                  | Requis | Description                                                                                                                                                                                  |
| --------------- | ----------------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `competitionId` | string                                                | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                            |
| `format`        | `xml`, `xml-fie`, `fff`, `csv`, `html`, `pdf`, `book` | oui    |                                                                                                                                                                                              |
| `path`          | string                                                | oui    | Chemin absolu du fichier à écrire                                                                                                                                                            |
| `overwrite`     | boolean                                               |        | Remplacer un fichier existant                                                                                                                                                                |
| `rankingFilter` | object                                                |        | Classement dérivé filtré (html, pdf, fff), renuméroté depuis 1 : critères de rankingFilters de la formule, plus le sexe d’une épreuve mixte. FFF : sexe et catégorie retenus dans l’en-tête. |

### `create_club_session` — Créer une séance

_écriture._ Crée une séance d’un club : date, intitulé, arme, pistes, maîtres d’armes, objectifs, tranche d’âge du cours. « planned: true » la prépare sans l’ouvrir (start_club_session l’ouvre ensuite) ; sinon elle est ouverte tout de suite.

| Argument     | Type               | Requis | Description                                      |
| ------------ | ------------------ | ------ | ------------------------------------------------ |
| `clubId`     | string             | oui    | Identifiant du club (list_clubs)                 |
| `date`       | string             | oui    | Date AAAA-MM-JJ                                  |
| `label`      | string             |        | Intitulé de la séance                            |
| `weapon`     | `E`, `F`, `S`, `L` |        | Arme (règles de la saisie distante)              |
| `stripCount` | number             |        | Nombre de pistes                                 |
| `coachIds`   | string[]           |        | Maîtres d’armes encadrant (identifiants du club) |
| `objectives` | string             |        |                                                  |
| `planned`    | boolean            |        | Séance préparée, non ouverte                     |
| `ageFrom`    | string             |        | Catégorie d’âge de début du cours (U9 … V4)      |
| `ageTo`      | string             |        | Catégorie d’âge de fin du cours (U9 … V4)        |
| `dryRun`     | boolean            |        | Décrit le résultat sans rien écrire              |

### `start_club_session` — Ouvrir une séance préparée

_écriture._ Ouvre une séance préparée (statut planned). Les autres séances ouvertes restent ouvertes.

| Argument    | Type    | Requis | Description                                   |
| ----------- | ------- | ------ | --------------------------------------------- |
| `sessionId` | string  | oui    | Identifiant de la séance (list_club_sessions) |
| `dryRun`    | boolean |        | Décrit le résultat sans rien écrire           |

### `close_club_session` — Fermer une séance

_écriture._ Ferme une séance ouverte. Les combats non terminés sont annulés et la séance est déliée du serveur d’entraînement. Réouverture possible (reopen_club_session).

| Argument    | Type    | Requis | Description                                   |
| ----------- | ------- | ------ | --------------------------------------------- |
| `sessionId` | string  | oui    | Identifiant de la séance (list_club_sessions) |
| `dryRun`    | boolean |        | Décrit le résultat sans rien écrire           |

### `reopen_club_session` — Rouvrir une séance

_écriture._ Rouvre une séance fermée.

| Argument    | Type    | Requis | Description                                   |
| ----------- | ------- | ------ | --------------------------------------------- |
| `sessionId` | string  | oui    | Identifiant de la séance (list_club_sessions) |
| `dryRun`    | boolean |        | Décrit le résultat sans rien écrire           |

### `update_club_session` — Modifier une séance

_écriture, idempotent._ Modifie une séance : date, intitulé, arme, pistes, maîtres d’armes, objectifs, notes, tranche d’âge, bilan (note 1 à 5, points forts, à améliorer). Seuls les champs fournis changent.

| Argument     | Type               | Requis | Description                                   |
| ------------ | ------------------ | ------ | --------------------------------------------- |
| `sessionId`  | string             | oui    | Identifiant de la séance (list_club_sessions) |
| `date`       | string             |        | Date AAAA-MM-JJ                               |
| `label`      | string             |        |                                               |
| `weapon`     | `E`, `F`, `S`, `L` |        |                                               |
| `stripCount` | number             |        |                                               |
| `coachIds`   | string[]           |        |                                               |
| `objectives` | string             |        |                                               |
| `notes`      | string             |        | Compte rendu du maître d’armes                |
| `feedback`   | object             |        | Bilan : rating (1 à 5), wentWell, toImprove   |
| `dryRun`     | boolean            |        | Décrit le résultat sans rien écrire           |

### `check_in_club_members` — Pointer les membres d’une séance

_écriture, idempotent._ Pointe (present: true) ou dépointe (present: false) des membres du club pour une séance. Les identifiants viennent de list_members côté écran ; get_club_session donne les présents.

| Argument    | Type     | Requis | Description                                   |
| ----------- | -------- | ------ | --------------------------------------------- |
| `sessionId` | string   | oui    | Identifiant de la séance (list_club_sessions) |
| `memberIds` | string[] | oui    | Identifiants des membres (200 au plus)        |
| `present`   | boolean  | oui    | true : pointer ; false : dépointer            |
| `dryRun`    | boolean  |        | Décrit le résultat sans rien écrire           |

### `check_in` — Pointer des tireurs

_écriture, idempotent._ Pointe (présent) ou dépointe des tireurs d’une épreuve, par identifiant ou numéro de dossard (ref).

| Argument           | Type               | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string             | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `fencers`          | string / integer[] | oui    | Identifiants ou numéros (ref)                                                                                                                                                                                                  |
| `present`          | boolean            | oui    | true : présent ; false : absent                                                                                                                                                                                                |
| `dryRun`           | boolean            |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer            |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string             |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `check_in_by_member_card` — Pointer un tireur par sa carte de membre

_écriture, idempotent._ Pointe présent le tireur dont la licence est celle du membre du club porteur de la carte (QR « BPC1:M:<code> » ou code seul). Refus : carte inconnue, membre sans licence, licence absente de l’épreuve ou portée par plusieurs tireurs, statut spécial. Repli : list_check_in_candidates puis check_in.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `card`             | string  | oui    | QR lu (BPC1:M:<code>) ou code carte                                                                                                                                                                                            |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `record_score` — Saisir un score

_écriture, idempotent._ Score d’un match de poule (tour courant) ou de tableau, tableaux de classement compris (matchId : list_matches), mêmes contrôles que l’écran : score maximum, égalité tranchée par « winner » (ou « priority » en poule), statut spécial du perdant. Classements recalculés ; au tableau, le vainqueur passe au tour suivant. Ne saisir que des scores donnés par le DT ; « dryRun: true » contrôle le score sans l’écrire.

| Argument           | Type                              | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | --------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                            | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `matchId`          | string                            | oui    | Identifiant du match (list_matches)                                                                                                                                                                                            |
| `scoreA`           | integer                           | oui    | Touches du tireur A                                                                                                                                                                                                            |
| `scoreB`           | integer                           | oui    | Touches du tireur B                                                                                                                                                                                                            |
| `winner`           | `A`, `B`                          |        | Vainqueur imposé                                                                                                                                                                                                               |
| `specialStatus`    | `abandon`, `forfait`, `exclusion` |        | Statut du perdant                                                                                                                                                                                                              |
| `blackCard`        | boolean                           |        | Exclusion sur carton noir (motif du rapport fédéral)                                                                                                                                                                           |
| `correction`       | object                            |        | Correction d’un score de poule après le tirage du tableau (#1996)                                                                                                                                                              |
| `priority`         | `A`, `B`                          |        | Égalité en poule : prioritaire                                                                                                                                                                                                 |
| `dryRun`           | boolean                           |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                           |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                            |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `generate_pools` — Générer les poules

_⚠️ écriture, destructif._ Poules du tour courant, lancées (phase Poules). Sans « composition » : tirage sur les tireurs pointés par la même fonction que l’écran (serpentin sur le classement, puis clubs et régions séparés, ou les critères de « separation »), poule n sur la piste n ; épreuve individuelle. Tour suivant (après « closePoolRound » ou « closeTableauStage ») : tireurs pointés répartis sur le classement du tour précédent (ou le cumul des tours si le tour est réglé « cumulative »), ou sur le rang d’entrée au tableau après un tableau arrêté, tailles et score maximum du tour lus dans la formule (« minPerPool » et « maxPerPool » priment), comme l’écran (docs/adr/0042). Avec « composition » : poules et ordre des matchs retenus par le DT à la préparation, tels quels (tous formats individuels, tours multiples compris). « replace: true » efface des poules déjà jouées ou un tableau : accord du DT indispensable.

| Argument           | Type                                            | Requis | Description                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------ | ----------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `competitionId`    | string                                          | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                                                                                                                                                                                                 |
| `poolCount`        | integer                                         |        | Nombre de poules (défaut : optimal)                                                                                                                                                                                                                                                                                                                                                               |
| `minPerPool`       | integer                                         |        | Tireurs par poule, minimum (défaut 5)                                                                                                                                                                                                                                                                                                                                                             |
| `maxPerPool`       | integer                                         |        | Tireurs par poule, maximum (défaut 7)                                                                                                                                                                                                                                                                                                                                                             |
| `separation`       | `byRanking`, `byClub`, `byRegion`, `byNation`[] |        | Critères actifs, par priorité (comme l’écran) : serpentin, puis échanges avec les rangs voisins (FIE o.68.2), têtes de poule fixes, le moins de tireurs déplacés ; un critère ne cède jamais à un critère moins prioritaire. Défaut : ["byRanking", "byClub", "byRegion"]                                                                                                                         |
| `composition`      | object[]                                        |        | Poules préparées par le DT (écran) : pas de tirage ; « refereeIds » écrits avec les poules (docs/adr/0053)                                                                                                                                                                                                                                                                                        |
| `entryOrder`       | string[]                                        |        | Ordre d’entrée de l’épreuve sur lequel l’écran a préparé le tour : chaque tireur présent une fois, rang d’entrée croissant, non classés à la fin (ex aequo et non classés tirés au sort, FIE o.68.1). Premier tour sans ordre figé : figé à la place du tirage du moteur ; ordre déjà figé : doit lui être identique (sinon invalid_composition). Absent : le moteur tire et fige (docs/adr/0048) |
| `preparation`      | object                                          |        | Réglages de la préparation qui ont produit « composition » (nombre de poules, tailles, critères de séparation dans l’ordre du DT) : enregistrés tels quels avec les poules. Sans « composition » : ignoré, le moteur enregistre les réglages de son tirage (docs/adr/0066)                                                                                                                        |
| `replace`          | boolean                                         |        | Remplacer des poules ou un tableau existants                                                                                                                                                                                                                                                                                                                                                      |
| `dryRun`           | boolean                                         |        | Décrit le résultat sans rien écrire                                                                                                                                                                                                                                                                                                                                                               |
| `expectedRevision` | integer                                         |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées.                                                                                                                                                                    |
| `commandId`        | string                                          |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                                                                                                                                                                                            |

### `add_pool_fencer` — Ajouter un tireur à une poule

_écriture._ Ajoute un tireur à une poule lancée (tireur arrivé en retard) : un match contre chaque tireur de la poule, à la suite des matchs existants. Refus si le tableau est tiré ou si le tireur est déjà placé.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `poolId`           | string  | oui    | Identifiant de la poule                                                                                                                                                                                                        |
| `fencerId`         | string  | oui    | Identifiant du tireur                                                                                                                                                                                                          |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `build_bracket` — Construire le tableau

_⚠️ écriture, destructif._ Tableau d’élimination directe. Sans « composition » : construit depuis le classement après poules (tireurs éliminés, abandons, forfaits et exclus écartés), avec ou sans petite finale (épreuve individuelle, tableau simple), ou « tirer toutes les places » (barrages, petite finale imposée, tableaux de classement créés au fil des scores, même planification que l’écran) : après plusieurs tours de poules, classement de tous les tours (docs/adr/0042) ; après la clôture d’un tableau arrêté (closeTableauStage), tire le tableau suivant si la formule le prévoit (tableau préliminaire, restants à leur rang d’entrée, docs/adr/0048), sinon refus « no_direct_elimination » (les tours de poules qui suivent terminent l’épreuve, docs/adr/0037). Entrées directes du tableau (« entries » de la formule) : ordre d’entrée en blocs, entrées dans l’ordre de la liste puis qualifiés, chaque bloc à son classement ; effectif cible (« target ») : qualifiés = cible − entrées présentes ; le tirage et seedA / seedB suivent cet ordre (docs/adr/0048). Avec « composition » : placement calculé par l’écran (barrages, exemptions, rangs de sortie de poules), tel quel. « replace: true » efface un tableau déjà joué : accord du DT indispensable. Tableaux séparés après les poules : un tableau par groupe (« group » exigé), identifiants de match préfixés par le groupe (« F:32-0 »). Sans « composition » : « tiedAtBar » liste les ex aequo à la barre de qualification au-delà du quota, « ties » choisit leur sort pour ce tableau (docs/adr/0040). Tirage (docs/adr/0045) : mode de la phase tableau de la formule (« draw » : strict, pairs, groups, random ; strict sans formule) ; tableau au rang d’entrée (sans poule) : ex aequo et non classés tirés au sort, quel que soit le mode. Le moteur tire la graine (0 à 2³² − 1) sauf « seed » ; « draw » rend { mode, seed, blocks }, aperçu compris : rejouer avec la graine de l’aperçu donne le même tableau. Tirage manuel (amendée le 2026-11-29) : « manualOrder », qualifiés par emplacement, contrôlé sur les blocs de l’aperçu (« draw.blocks ») ; exclut « seed » ; refus invalid_draw ; « draw » rend alors { mode, manual: true, blocks }, sans graine. « composition » refusée (invalid_composition) pour un mode autre que strict ou un tableau au rang d’entrée. Le rang d’entrée (seedA, seedB) reste celui du classement.

| Argument           | Type                                        | Requis | Description                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------ | ------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `competitionId`    | string                                      | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                                                                                                                                                                                                                    |
| `thirdPlaceMatch`  | boolean                                     |        | Match pour la 3e place                                                                                                                                                                                                                                                                                                                                                                                               |
| `composition`      | object[]                                    |        | Placement calculé par l’écran : pas de planification                                                                                                                                                                                                                                                                                                                                                                 |
| `group`            | string                                      |        | Tableaux séparés après les poules : groupe du tableau (« F », « M »), exigé pour ce format                                                                                                                                                                                                                                                                                                                           |
| `replace`          | boolean                                     |        | Remplacer un tableau existant                                                                                                                                                                                                                                                                                                                                                                                        |
| `ties`             | `all`, `initial_ranking`, `draw`, `barrage` |        | Ex aequo à la barre, pour cette coupe seulement (prime sur la formule) : all = tous qualifiés, initial_ranking = départagés par le rang d’entrée du tour, draw = tirage au sort (par analogie avec FIE o.73.2.f ; la règle FIE de la barre est o.73.3, tous qualifiés), barrage = poule de barrage en 5 touches avant la coupe (refus barrage_pending tant qu’elle n’est pas jouée, generate_barrage, docs/adr/0049) |
| `seed`             | integer                                     |        | Graine du tirage (0 à 2³² − 1) ; absente : tirée par le moteur                                                                                                                                                                                                                                                                                                                                                       |
| `manualOrder`      | string[]                                    |        | Tirage manuel saisi par le DT : identifiants de tous les qualifiés dans l’ordre tiré, emplacement 1 d’abord (manualOrder[k − 1] occupe l’emplacement k). Chacun reste dans son bloc (« draw.blocks » de l’aperçu) : paire ou groupe du mode, rangs placés et au-delà de drawUpTo fixes, ex aequo et non classés d’entrée dans leur bloc. Exclut « seed ». Refus : invalid_draw                                       |
| `dryRun`           | boolean                                     |        | Décrit le résultat sans rien écrire                                                                                                                                                                                                                                                                                                                                                                                  |
| `expectedRevision` | integer                                     |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées.                                                                                                                                                                                       |
| `commandId`        | string                                      |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                                                                                                                                                                                                               |

### `clear_score` — Annuler un score

_⚠️ écriture, destructif._ Annule le score d’un match : match de poule remis à jouer (classements recalculés), ou match de tableau rouvert (vainqueur retiré du tour suivant). Refus si le tour suivant est joué, ou pour une poule une fois le tableau tiré.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `matchId`          | string  | oui    | Identifiant du match (list_matches)                                                                                                                                                                                            |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `assign_matches` — Arbitres et pistes des poules et des matchs

_écriture, idempotent._ Arbitres et pistes : d’une poule (« pools » : piste, arbitres principal en tête, l’arbitre principal passant sur les matchs de la poule ; poule dédoublée : « strips », même nombre de pistes, et, sur chaque piste, son P puis ses A, chacun sur les matchs de sa piste) ou d’un match (« matches » : arbitre principal ; piste pour un match de tableau). Seuls les champs fournis changent. Rôles (docs/adr/0084) : « referees » donne la liste complète de la rencontre avec le rôle de chacun (P principal, A assistant, V vidéo ; poule : P et A ; poule dédoublée : sur chaque piste (« strip » = rang de la piste) son P puis ses A, un arbitre sur une seule piste ; match de poule : P et A ; match de tableau : P, A, V) et remplace la précédente. « refereeIds » (poule : premier P, suivants A ; poule dédoublée : un P par piste) et « refereeId » (match : principal, les autres restent) restent acceptés. Un match de poule sans arbitre propre reprend ceux de sa poule ; « refereeId: null » l’y ramène. Un arbitre a un seul rôle par rencontre, un seul P par piste, un seul V : sinon referee_already_assigned.

| Argument           | Type     | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `pools`            | object[] |        |                                                                                                                                                                                                                                |
| `matches`          | object[] |        |                                                                                                                                                                                                                                |
| `dryRun`           | boolean  |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer  |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `adjust_ranking` — Ajuster le classement après poules

_⚠️ écriture, destructif._ Classement après poules ajusté par le DT : rang (et points Quest) de chaque tireur, répercutés dans les classements de poule. Le classement complet est fourni, dans l’ordre.

| Argument           | Type     | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `ranking`          | object[] | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean  |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer  |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `skip_pools` — Passer les poules

_⚠️ écriture, destructif._ Épreuve sans poules : classement initial sur les tireurs pointés (« fencerIds » : tireurs choisis, sinon tous les pointés), rangés par classement d’entrée puis par nom ; les ex aequo et les non classés sont tirés au sort au tirage du tableau (docs/adr/0045), puis tableau.

| Argument           | Type     | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `fencerIds`        | string[] |        | Tireurs du classement initial (l’ordre ne compte pas)                                                                                                                                                                          |
| `dryRun`           | boolean  |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer  |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `clear_tableau` — Retirer le tableau

_⚠️ écriture, destructif._ Retire le tableau (et les tableaux de classement) : il est refait sur le classement courant à l’ouverture de l’onglet Tableau. Accord du DT indispensable si des matchs sont joués. Tableaux séparés : tableau du groupe « group ».

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `group`            | string  |        | Tableaux séparés après les poules : groupe du tableau (« F », « M »), exigé pour ce format                                                                                                                                     |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `rebuild_competition_state` — Vérifier et réparer l’état d’une épreuve

_⚠️ écriture, destructif._ Maintenance (docs/adr/0017) : rejoue le journal de l’épreuve et le compare à son état. « dryRun: true » (conseillé d’abord) rend les écarts sans rien écrire. Sinon l’état est aligné sur le journal pour les faits rejouables : statuts des tireurs, scores de poule du tour courant, décisions du tableau, des tableaux de classement et de la consolante, consolante absente recréée, vagues d’un tour en vagues ; classements et classement final recalculés. Les écarts de structure (poules, tours, placement du tableau) et les abandons sans touches restent dans « remaining ». Journal incomplet (épreuve antérieure) : statuts seuls.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `update_competition_details` — Modifier les détails d’une épreuve

_écriture, idempotent._ Titre, date, lieu, organisateur et couleur (#RRGGBB : cartes de l’accueil, bandeau) d’une épreuve : données sans règle.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `details`          | object  | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `include_in_season` — Verser une épreuve au classement de saison

_écriture, idempotent._ Verse une épreuve au classement de saison (ou la reverse) : classement Quest calculé par le moteur sur les poules du tour courant. Refus (« no_pools ») sans poules.

| Argument        | Type    | Requis | Description                                                                                                                                                                                            |
| --------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId` | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `dryRun`        | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `commandId`     | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `exclude_from_season` — Retirer une épreuve du classement de saison

_écriture._ Retire une épreuve du classement de saison (même supprimée depuis). Refus (« not_in_season ») si elle n’y est pas.

| Argument        | Type    | Requis | Description                                                                                                                                                                                            |
| --------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId` | string  | oui    |                                                                                                                                                                                                        |
| `dryRun`        | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `commandId`     | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `update_fencer_details` — Modifier l’identité d’un tireur

_écriture, idempotent._ Identité d’un tireur : nom, prénom, naissance, sexe, nation, ligue, club, licence, latéralité, photo. Jamais le statut, le classement ni un score (docs/adr/0018).

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `fencerId`         | string  | oui    |                                                                                                                                                                                                                                |
| `details`          | object  | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `set_fencer_rankings` — Classement d’entrée des tireurs

_écriture, idempotent._ Classement d’entrée des tireurs (null : sans classement). Refusé (« draw_done ») une fois les poules tirées ou le tableau généré.

| Argument           | Type     | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `rankings`         | object[] | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean  |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer  |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `unregister_fencers` — Désinscrire des tireurs

_⚠️ écriture, destructif._ Désinscrit des tireurs (« fencerIds ») ou tous (« all »). Avant le tirage seulement ; après, retirer le tireur (withdrawFencer).

| Argument           | Type     | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `fencerIds`        | string[] |        |                                                                                                                                                                                                                                |
| `all`              | boolean  |        |                                                                                                                                                                                                                                |
| `dryRun`           | boolean  |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer  |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `update_referee_details` — Modifier l’identité d’un arbitre

_écriture, idempotent._ Identité d’un arbitre : nom, prénom, sexe, nation, club, licence, niveau. Jamais sa disponibilité (setRefereeAvailability).

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `refereeId`        | string  | oui    |                                                                                                                                                                                                                                |
| `details`          | object  | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `set_referee_availability` — Pointer des arbitres

_écriture, idempotent._ Pointage des arbitres : disponibles (« available: true ») ou non pointés. Comme l’appel distant ; sur le poste, le pointage d’un arbitre pointé par la journée remonte aussi à la journée (docs/adr/0112).

| Argument           | Type     | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `refereeIds`       | string[] | oui    |                                                                                                                                                                                                                                |
| `available`        | boolean  | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean  |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer  |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `unregister_referee` — Désinscrire un arbitre

_⚠️ écriture, destructif._ Désinscrit un arbitre. Refusé (« referee_busy ») s’il arbitre un match en cours.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `refereeId`        | string  | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `withdraw_fencer` — Retirer un tireur

_⚠️ écriture, destructif._ Retire un tireur de l’épreuve : abandon (médical), forfait ou exclusion (« blackCard » : carton noir). À l’appel : statut seul. En poules : ses matchs non disputés sont perdus (DNS s’il n’a commencé aucun match). Au tableau : son match en cours est perdu, l’adversaire passe. Refus si le tableau est terminé ou si l’adversaire n’est pas encore connu. Épreuve par équipes : statut et motif seuls, rencontres inchangées (remplaçant : substitute_team_fencer). « dryRun: true » donne les matchs perdus sans rien écrire. Annulation : reinstate_fencer.

| Argument           | Type                              | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | --------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                            | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `fencerId`         | string                            | oui    | Identifiant du tireur                                                                                                                                                                                                          |
| `reason`           | `abandon`, `forfait`, `exclusion` | oui    | Motif du retrait                                                                                                                                                                                                               |
| `blackCard`        | boolean                           |        | Exclusion sur carton noir (rapport fédéral)                                                                                                                                                                                    |
| `matchId`          | string                            |        | Match où le retrait a lieu (carton, abandon sur la piste)                                                                                                                                                                      |
| `dryRun`           | boolean                           |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                           |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                            |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `reinstate_fencer` — Réintégrer un tireur

_écriture._ Annule le retrait d’un tireur (abandon, forfait, exclusion) : statut et matchs d’avant le retrait. Refus si un match qui suit a été joué depuis, ou si le tableau a été tiré après un retrait en poules.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `fencerId`         | string  | oui    | Identifiant du tireur                                                                                                                                                                                                          |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `set_refereeing_settings` — Réglages d’affectation des arbitres

_écriture, idempotent._ Réglages d’affectation des arbitres de l’épreuve (neutralité club / nation / ligue, équilibrage de la charge, rotation, rôles posés par l’affectation automatique). Seuls les champs fournis changent ; les autres réglages de l’épreuve sont conservés. « roles » (docs/adr/0084 §4) : assistant en poules et dans le tableau à partir d’un tour, arbitre vidéo à partir d’un tour ; absent : ni assistant ni vidéo ; « assistant.fromRound » absent : maxRefereesPerMatch relu en compatibilité (2 ou plus : assistant dans tout le tableau, rendu « all »). maxRefereesPerPool n’est plus lu. L’affectation automatique pose au plus un assistant par poule (par piste d’une poule dédoublée) ; au-delà, à la main.

| Argument                | Type     | Requis | Description                                                                                                                                                                                                                    |
| ----------------------- | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`         | string   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `neutrality`            | object   |        |                                                                                                                                                                                                                                |
| `balance`               | boolean  |        | Équilibrer la charge entre arbitres                                                                                                                                                                                            |
| `maxConsecutiveMatches` | integer  |        |                                                                                                                                                                                                                                |
| `minRestTimeMinutes`    | integer  |        |                                                                                                                                                                                                                                |
| `roles`                 | object   |        | Rôles posés par assign_referees en plus du principal (docs/adr/0084 §4)                                                                                                                                                        |
| `trainees`              | string[] |        | Arbitres en formation (liste complète, [] : personne) : exercice de feuille de poule sur la tablette (docs/adr/0115)                                                                                                           |
| `dryRun`                | boolean  |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision`      | integer  |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`             | string   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `assign_referees` — Arbitres des poules ou d’un tour de tableau

_écriture, idempotent._ Un arbitre principal par poule sans arbitre, parmi les arbitres pointés, par le même moteur que l’écran (affectation optimale, neutralité selon les réglages de l’épreuve ; un arbitre peut enchaîner plusieurs poules). Une poule sans arbitre neutre reste sans arbitre : « unassigned » donne les arbitres écartés et leurs raisons, « warnings » le résumé. « replace: true » réaffecte les poules ayant un match à jouer. « lockedMatchIds » : matchs qui gardent leurs arbitres. Arbitres occupés sur une autre épreuve de la journée écartés. « composition » : poules provisoires de la préparation (aperçu, dryRun: true obligatoire ; poules à « refereeIds » gardées sauf replace), docs/adr/0053. Rôles (docs/adr/0084) : après les principaux, un assistant par poule si le réglage « roles » le demande (poule dédoublée : un par piste), pris parmi les arbitres restants. « scope: tableauRound » et « round » (taille du tour : 64, 32… ; 8 = quarts) : un principal par match à arbitrer du tour (tableau unique ou tableaux des groupes, consolations et consolante), puis assistant et vidéo selon le réglage ; « matchAssignments » et « unassignedMatches » en rendent compte. Un arbitre n’est jamais posé sur deux rencontres simultanées.

| Argument           | Type                    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ----------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `scope`            | `pools`, `tableauRound` |        | Poules (défaut) ou un tour de tableau (« round »)                                                                                                                                                                              |
| `round`            | integer                 |        | scope tableauRound : taille du tour (64, 32… ; 8 = quarts, 3 = petite finale, 2 = finale)                                                                                                                                      |
| `replace`          | boolean                 |        | Réaffecter les poules ayant un match à jouer, ou les matchs du tour                                                                                                                                                            |
| `includeUnchecked` | boolean                 |        | Accepter les arbitres non pointés                                                                                                                                                                                              |
| `lockedMatchIds`   | string[]                |        | Matchs verrouillés : ils gardent leurs arbitres (docs/adr/0084 §5). Poule : leur principal devient celui de la poule                                                                                                           |
| `composition`      | object[]                |        | Poules provisoires de la préparation, à la place des poules lancées : aperçu seulement (dryRun: true), docs/adr/0053                                                                                                           |
| `dryRun`           | boolean                 |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                 |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `assign_referee` — Arbitre à la main (poule ou match)

_écriture, idempotent._ Arbitre choisi à la main (docs/adr/0014), pour une poule (« poolNumber » : il remplace l’arbitre principal et passe sur les matchs de la poule) ou pour un match (« matchId » : poule, tableau ou consolante, ce match seulement). Un arbitre non neutre est accepté et signalé (« conflicts »). « refereeId: null » retire l’arbitre. « role » (docs/adr/0084) : P par défaut (remplace le principal) ; A ou V ajoute l’arbitre dans ce rôle ou l’y déplace (A avec null : retire les assistants, de la piste en poule dédoublée ; V avec null : l’arbitre vidéo). Poule : jamais V ; poule dédoublée : « strip » désigne la piste, qui a son P et ses A (un arbitre sur une seule piste). Match de poule sans arbitre propre : il reprend ceux de sa poule (null l’y ramène). Rôle déjà pris (second V, arbitre déjà sur une autre piste) : referee_already_assigned.

| Argument           | Type          | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string        | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `poolNumber`       | integer       |        | Numéro de la poule                                                                                                                                                                                                             |
| `strip`            | integer       |        | Poule dédoublée : piste de l’arbitre (ADR-0074)                                                                                                                                                                                |
| `matchId`          | string        |        | Match de poule ou de tableau (list_matches)                                                                                                                                                                                    |
| `refereeId`        | string / null | oui    | Identifiant de l’arbitre (list_referees), ou null                                                                                                                                                                              |
| `role`             | `P`, `A`, `V` |        | Rôle de l’arbitre : P principal (défaut), A assistant, V vidéo (docs/adr/0084)                                                                                                                                                 |
| `dryRun`           | boolean       |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer       |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string        |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `add_referee_comment` — Commenter un arbitre (formateur)

_écriture._ Commentaire d’un formateur sur un arbitre de l’épreuve (espace formateurs) : texte, auteur, match en cours. Arbitre inconnu : referee_not_found.

| Argument        | Type          | Requis | Description                                       |
| --------------- | ------------- | ------ | ------------------------------------------------- |
| `competitionId` | string        | oui    | Identifiant de la compétition (list_competitions) |
| `refereeId`     | string        | oui    |                                                   |
| `comment`       | string        | oui    |                                                   |
| `author`        | string / null |        |                                                   |
| `matchLabel`    | string / null |        |                                                   |

### `create_club_exercise` — Ajouter un exercice

_écriture._ Ajoute un exercice à la bibliothèque du club.

| Argument  | Type   | Requis | Description                     |
| --------- | ------ | ------ | ------------------------------- |
| `clubId`  | string | oui    | Identifiant du club (listClubs) |
| `details` | object | oui    |                                 |

### `update_club_exercise_details` — Modifier un exercice

_écriture, idempotent._ Modifie un exercice de la bibliothèque.

| Argument     | Type   | Requis | Description                                   |
| ------------ | ------ | ------ | --------------------------------------------- |
| `exerciseId` | string | oui    | Identifiant de l’exercice (listClubExercises) |
| `details`    | object | oui    |                                               |

### `delete_club_exercise` — Supprimer un exercice

_⚠️ écriture, destructif._ Supprime un exercice de la bibliothèque.

| Argument     | Type   | Requis | Description                                   |
| ------------ | ------ | ------ | --------------------------------------------- |
| `exerciseId` | string | oui    | Identifiant de l’exercice (listClubExercises) |

### `add_club_item` — Ajouter un matériel

_écriture._ Ajoute une fiche de matériel (un modèle, en plusieurs exemplaires possibles).

| Argument  | Type   | Requis | Description                     |
| --------- | ------ | ------ | ------------------------------- |
| `clubId`  | string | oui    | Identifiant du club (listClubs) |
| `details` | object | oui    |                                 |

### `add_club_item_series` — Ajouter une série de matériels

_écriture._ Ajoute count fiches « Nom-01 … » d’un exemplaire chacune, sans doublon de nom.

| Argument  | Type    | Requis | Description                     |
| --------- | ------- | ------ | ------------------------------- |
| `clubId`  | string  | oui    | Identifiant du club (listClubs) |
| `details` | object  | oui    |                                 |
| `count`   | integer | oui    |                                 |

### `update_club_item_details` — Modifier un matériel

_écriture, idempotent._ Modifie une fiche de matériel ; la quantité ne passe pas sous les exemplaires prêtés.

| Argument  | Type   | Requis | Description                             |
| --------- | ------ | ------ | --------------------------------------- |
| `itemId`  | string | oui    | Identifiant du matériel (listClubItems) |
| `details` | object | oui    |                                         |

### `remove_club_item` — Supprimer un matériel

_⚠️ écriture, destructif._ Supprime un matériel (refusé s’il est prêté) et l’historique de ses prêts rendus.

| Argument | Type   | Requis | Description                             |
| -------- | ------ | ------ | --------------------------------------- |
| `itemId` | string | oui    | Identifiant du matériel (listClubItems) |

### `lend_club_item` — Prêter un matériel

_écriture._ Prête des exemplaires d’un matériel à un membre, dans la limite des disponibles.

| Argument       | Type                                               | Requis | Description                             |
| -------------- | -------------------------------------------------- | ------ | --------------------------------------- |
| `itemId`       | string                                             | oui    | Identifiant du matériel (listClubItems) |
| `memberId`     | string                                             | oui    | Identifiant du membre (listClubMembers) |
| `quantity`     | integer                                            |        |                                         |
| `dueDate`      | string                                             |        |                                         |
| `conditionOut` | `new`, `good`, `worn`, `damaged`, `out_of_service` |        |                                         |
| `notes`        | string                                             |        |                                         |

### `return_club_loan` — Enregistrer le retour d’un prêt

_écriture._ Enregistre le retour d’un prêt ; conditionIn devient l’état du matériel.

| Argument      | Type                                               | Requis | Description                         |
| ------------- | -------------------------------------------------- | ------ | ----------------------------------- |
| `loanId`      | string                                             | oui    | Identifiant du prêt (listClubLoans) |
| `returnedAt`  | string                                             |        |                                     |
| `conditionIn` | `new`, `good`, `worn`, `damaged`, `out_of_service` |        |                                     |
| `notes`       | string                                             |        |                                     |

### `delete_club_loan` — Supprimer un prêt

_⚠️ écriture, destructif._ Supprime un prêt rendu (correction de saisie) ; un prêt en cours se rend d’abord.

| Argument | Type   | Requis | Description                         |
| -------- | ------ | ------ | ----------------------------------- |
| `loanId` | string | oui    | Identifiant du prêt (listClubLoans) |

### `create_club_category` — Créer une catégorie de matériel

_écriture._ Crée une catégorie de matériel (nom unique dans le club, casse ignorée).

| Argument | Type   | Requis | Description                     |
| -------- | ------ | ------ | ------------------------------- |
| `clubId` | string | oui    | Identifiant du club (listClubs) |
| `name`   | string | oui    |                                 |

### `rename_club_category` — Renommer une catégorie de matériel

_écriture, idempotent._ Renomme une catégorie de matériel.

| Argument     | Type   | Requis | Description                                                  |
| ------------ | ------ | ------ | ------------------------------------------------------------ |
| `categoryId` | string | oui    | Identifiant de la catégorie de matériel (listClubCategories) |
| `name`       | string | oui    |                                                              |

### `delete_club_category` — Supprimer une catégorie de matériel

_⚠️ écriture, destructif._ Supprime une catégorie de matériel (refusé si des fiches l’utilisent).

| Argument     | Type   | Requis | Description                                                  |
| ------------ | ------ | ------ | ------------------------------------------------------------ |
| `categoryId` | string | oui    | Identifiant de la catégorie de matériel (listClubCategories) |

### `create_club_brand` — Créer une marque de matériel

_écriture._ Crée une marque du catalogue (nom unique dans le club).

| Argument | Type   | Requis | Description                     |
| -------- | ------ | ------ | ------------------------------- |
| `clubId` | string | oui    | Identifiant du club (listClubs) |
| `name`   | string | oui    |                                 |

### `rename_club_brand` — Renommer une marque de matériel

_écriture, idempotent._ Renomme une marque : les fiches qui la portent prennent le nouveau nom.

| Argument  | Type   | Requis | Description                               |
| --------- | ------ | ------ | ----------------------------------------- |
| `brandId` | string | oui    | Identifiant de la marque (listClubBrands) |
| `name`    | string | oui    |                                           |

### `delete_club_brand` — Supprimer une marque de matériel

_⚠️ écriture, destructif._ Supprime une marque du catalogue (refusé si des fiches la portent).

| Argument  | Type   | Requis | Description                               |
| --------- | ------ | ------ | ----------------------------------------- |
| `brandId` | string | oui    | Identifiant de la marque (listClubBrands) |

### `apply_formula_template` — Appliquer un modèle de formule

_écriture._ Applique un modèle de formule (list_formula_templates) compatible avec l’arme, la catégorie et le type de l’épreuve ; l’origine est enregistrée. Formule de l’arme « Autre » figée après le tirage (draw_done).

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `templateId`       | string  | oui    | Modèle de formule (list_formula_templates)                                                                                                                                                                                     |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `update_competition_formula` — Modifier la formule d’une épreuve

_écriture._ Modifie la formule d’une épreuve par une liste d’opérations appliquées dans l’ordre, tout ou rien : insertPhase (brique pool | quest | tableau | split, position « at » comme insertOptions ; split : scission, toujours en dernier, après un tour de poules ou un tableau arrêté, docs/adr/0039 ; tableau : en dernier, ou après un tableau arrêté, clé tableau-1…, tableau préliminaire, docs/adr/0048), removePhase (clé de phase), setPhase (clé, réglages de cette phase seule : tour de poules sizeMin, sizeMax, maxScore, timerSeconds, qualification { mode all | percentage | fixed_count | fixed_bracket | pool_winner | pool_heads, count, percentage } ou qualifiers ; pool_heads, têtes de poule puis suivants jusqu’à count (premiers de chaque poule, puis deuxièmes… ; ordre d’entrée au tableau : au moins deux rangs de poule pris en entier, rang par rang, chacun dans l’ordre des poules (A1, B1, A2, B2), sinon tous les qualifiés dans l’ordre du classement général ; réglage avancé, avant un tableau ; plus de poules que de qualifiés refusé ; ex aequo à la barre sur le dernier rang pris ; docs/adr/0043), seeding previous_round | cumulative, ranking round | cumulative (classement de clôture du tour, réglage avancé : tour seul ou cumul des tours joués ; il fait la coupe, le classement général des poules, l’entrée au tableau et le classement final des éliminés des poules ; null : round ; figé une fois le tour clos ou la phase suivante commencée, docs/adr/0036 amendée le 2026-12-12), boutOrder fie | free | waves | waves_classic (réglage avancé ; vagues : poules de 2 à 10, vagues classiques de 2 à 15, docs/adr/0043), stripsPerPool 1 à 4 (poule dédoublée : chaque poule sur N pistes à la fois, créneaux de N matchs sans tireur commun ; 2 × N ≤ sizeMin, refusé avec les vagues ; figé une fois le tour tiré ; absent : 1, docs/adr/0074), distribution serpentine | byLevel | byRank (expert ; byLevel : équipes de même niveau regroupées, du plus faible au plus fort, docs/adr/0043 ; byRank : poules de niveau, une poule par bloc de rangs consécutifs de l’ordre du tour, meilleurs en poule 1, sans séparation club, région ni nation, refusé au premier tour de la formule (admis au premier tour d’une branche de scission et de l’épreuve fille, réparti sur le rang hérité de la mère) et en relais (team_brick_unsupported), docs/adr/0081 ; null : serpentin), abandonLast true (expert : un tireur issu d’une phase antérieure, qui l’a jouée, retiré pour abandon pendant ce tour, hors motif DNS, est classé au classement final à la dernière place des tireurs de la phase, devant les éliminés des phases d’avant, plusieurs dans l’ordre d’entrée du tour ; règlement FFE, épreuve nationale précédée d’une qualificative ; refusé sur un tour sans phase de combat avant lui (invalid_settings) et en relais (team_brick_unsupported) ; false ou null : retiré, docs/adr/0083), scoring, teamMatch ; tour de poules et tableau : entries [{ from: initial | identifiant ou clé d’une phase antérieure (pool-0, tableau…), ranks: { from, to?, fill? }, serials: { from?, to? }, count, ties: initial_ranking | barrage }] (entrées directes : initial, ranks, plage de places dans l’ordre d’entrée de l’épreuve (rang d’entrée, puis tirage des ex aequo et non classés, figé au premier tirage ; places 1, 2…, pas les numéros de série), ou serials à la place de ranks, intervalle de numéros de série (ranking : top 64 FIE ≤ 1000, classement FFE 1001…, non classés exclus) avec count facultatif, au plus count tireurs, les premiers de l’ordre d’entrée, docs/adr/0082 ; phase, plage du classement de la phase désignée, ties départage à la borne de fin (docs/adr/0049), ou ranks { from, fill: true } sans to : complète l’effectif cible (target − entrées initial présentes − stopAt du tableau arrêté qui précède la phase ; une seule par phase, target et tableau arrêté juste avant exigés, docs/adr/0082) ; ces tireurs sautent les phases d’avant, ni répartis ni qualifiés par elles ; ordre d’entrée en blocs, entrées dans l’ordre de la liste puis qualifiés ; plages sans chevauchement ; null : aucune) et target (effectif cible ≥ 2 : qualifiés pris dans la phase précédente = target − entrées présentes, qualification de la phase précédente « all » exigée ; avec une entrée fill, la phase précédente donne son stopAt ; null : selon la règle), expert, refusés en équipes (team_brick_unsupported), figés une fois la phase commencée, docs/adr/0048 ; tableau maxScore, timerSeconds, thirdPlace, allPlaces, placesUpTo 4 | 8 | 16 | 32 | 64 | 128 | 256 (dernière place tirée en « toutes les places », avec allPlaces seulement ; null : toutes ; figé une fois le tableau tiré, docs/adr/0046), scoring, draw strict | pairs | groups | random (mode de tirage : strict au rang, par paires 1-2, 3-4…, par groupes 3-4, 5-8, 9-16…, intégral ; null : strict ; figé une fois le tableau tiré, docs/adr/0045), drawHeads et drawUpTo (tirage par paires seulement, entiers ≥ 0 : rangs placés avant les paires, 0 par défaut, et dernier rang tiré par paires, placement strict au-delà ; null : retiré, jusqu’au dernier qualifié ; figés une fois le tableau tiré, docs/adr/0045), plate { entrants pool | firstRound | both, thirdPlace } (consolante : tableau à part des éliminés du tour de poules qui précède, des perdants du premier tour du tableau, ou des deux, avec ou sans petite finale ; son classement ne change pas le classement officiel ; pool et both exigent un tour de poules juste avant, firstRound et both refusés avec allPlaces, refusée sur un tableau arrêté ou celui qui le suit et en équipes (team_brick_unsupported) ; null : aucune ; figée une fois le tableau tiré, docs/adr/0078), teamMatch ; Tour Quest qualifiersCount, fightsPerFencer, availableTimeMinutes, numberOfArenas, opponentConstraint none | club | region | nation (réglages du Tour Quest, écrits dans sa brique ; le Tour Quest se lance par elle, docs/adr/0036) ; scission criterion gender | category | rank | manual, branches [{ label, phases, gender, categories, take, stayInCompetition }] ; stayInCompetition : scission par sexe, toutes les branches réduites à un tableau ou aucune (compétition couplée, tableaux séparés dans l’épreuve) ; « tableau » règle alors le tableau des branches restées), setGeneral (restTimeSeconds, ruleSet, entry { kind individual } ou { kind team, size 2, levels [du plus faible, niveau 1, au plus fort] } (binômes, expert ; null : individuelle, docs/adr/0043) ; rankingFilters [category | gender | level | handicap] (expert, sauf gender seul : filtres proposés pour le classement final affiché, les PDF et le CSV, et admis par export_results (html, pdf, fff : sexe et catégorie retenus dans l’en-tête FFF ; sexe aussi admis sans ce réglage sur une épreuve mixte) ; renumérote depuis 1, un affichage sans compétition fille ni publication distincte ; null ou liste vide : aucun filtre, docs/adr/0043) ; tieBreakByVictory (arme « Autre » : une égalité en fin de temps se tranche par un vainqueur désigné, tirage au sort puis minute supplémentaire, comme l’épée, le fleuret, le sabre et le Sabre Laser ; true ou null : selon l’arme, docs/adr/0043) ; teamMatch { starters 2-4, reserves 0-2, relayStep, relayOrder fie | rotation, relayCount 1-16 } (épreuve par équipes en relais FIE : règle de rencontre de la formule, surchargée champ par champ par le teamMatch d’un tour de poules ou du tableau ; fie à 3 titulaires seulement, imposé à 3 titulaires en épée, fleuret et sabre (rotation refusée, o.99.3) ; relayCount, nombre de relais (« matchs à suivre » : 2 relais à 2 titulaires, A1–B1 puis A2–B2), absent : titulaires², ordre de la règle pris depuis le premier relais et recommencé au-delà, cible = relayStep × relayCount, 9 relais exactement avec l’ordre FIE (autre nombre refusé, invalid_settings), docs/adr/0044 amendée le 2026-12-11 ; null : réglages d’épreuve ; briques admises : un tour de poules puis un tableau, ou un tableau seul, « toutes les places » compris, tableau arrêté refusé, sinon team_brick_unsupported, docs/adr/0044 et 0046) ; teamEntryRanking bpm | ffe | entered (rang calculé d’une équipe sans rang saisi : bpm, somme des classements des titulaires ; ffe, RS FFE 9.2.1, total des trois meilleurs numéros de série pris tels quels (attribut Classement de l’extranet), non classé au plus grand numéro des engagés + 1, remplaçants compris, égalité au meilleur numéro puis tirage au sort ; entered, FIE, pas de rang calculé, équipe non classée tirée au sort ; null : bpm, docs/adr/0044); postPoolSplitCriteria : gender pose la compétition couplée, scission par sexe dont les deux branches restent, null la retire). Les anciens noms poolMaxScore, poolTimerSeconds, poolSizeMin, poolSizeMax, poolBoutOrder s’appliquent à tous les tours. Bornes jugées tour par tour, structure contrôlée (au moins une phase de combat, nombre de qualifiés suffisant et réparti en poules, branche terminée par une phase qui classe, phases déjà commencées de l’épreuve conservées, avec la règle de qualification qui y mène ou qui sort d’un tour de poules clos, docs/adr/0041) ; refus : invalid_settings, une remarque par ligne avec la clé de la phase en cause ([pool-0], [tableau], [split], [formule] pour la formule entière), draw_done.

| Argument           | Type     | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `operations`       | valeur[] | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean  |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer  |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `close_tableau_stage` — Clore le tableau arrêté

_⚠️ écriture, destructif._ Clôt un tableau arrêté à N tireurs (formule enregistrée, docs/adr/0037) : quand tous les matchs avant l’arrêt sont joués, les N restants passent à la phase suivante (classement = rang d’entrée ; tableau qui suit : tiré ensuite par build_bracket, docs/adr/0048), les éliminés sortent (classés par tour atteint puis rang d’entrée). Refus : invalid_settings (formule sans tableau arrêté suivi d’une phase), tableau_stage_not_complete.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `set_day_referee_presence` — Arrivée et départ d’un arbitre

_écriture, idempotent._ Arrivée et départ d’un arbitre de la journée (instants ISO ; null : dès l’ouverture, jusqu’à la fin). Remplace les précédents. L’arbitre n’est ni planifié ni affecté hors de sa présence.

| Argument       | Type          | Requis | Description                                                   |
| -------------- | ------------- | ------ | ------------------------------------------------------------- |
| `dayId`        | string        | oui    | Identifiant de la journée (listEventDays)                     |
| `dayRefereeId` | string        | oui    | Identifiant de l’arbitre de la journée (listEventDayReferees) |
| `arrival`      | string / null | oui    |                                                               |
| `departure`    | string / null | oui    |                                                               |

### `add_day_unavailability` — Ajouter une indisponibilité datée

_écriture._ Ajoute une fenêtre d’indisponibilité : arbitre du groupe (motif break, other) ou piste de la salle (warmup, ceremony, reserved, other). Instants ISO ; start null : depuis l’ouverture, end null : jusqu’à nouvel ordre (pas les deux). Arrivée et départ : setDayRefereePresence. Une panne en cours se dit par setStripAvailability.

| Argument       | Type                                               | Requis | Description                                                   |
| -------------- | -------------------------------------------------- | ------ | ------------------------------------------------------------- |
| `dayId`        | string                                             | oui    | Identifiant de la journée (listEventDays)                     |
| `resource`     | `referee`, `strip`                                 | oui    |                                                               |
| `dayRefereeId` | string                                             |        | Identifiant de l’arbitre de la journée (listEventDayReferees) |
| `strip`        | integer                                            |        |                                                               |
| `start`        | string / null                                      | oui    |                                                               |
| `end`          | string / null                                      | oui    |                                                               |
| `reason`       | `break`, `warmup`, `ceremony`, `reserved`, `other` | oui    |                                                               |

### `remove_day_unavailability` — Retirer une indisponibilité datée

_⚠️ écriture, destructif, idempotent._ Retire une fenêtre d’indisponibilité de la journée ; false si elle n’existe pas.

| Argument | Type   | Requis | Description                               |
| -------- | ------ | ------ | ----------------------------------------- |
| `dayId`  | string | oui    | Identifiant de la journée (listEventDays) |
| `id`     | string | oui    | Fenêtre (listDayUnavailabilities)         |

### `pin_day_plan_block` — Déplacer un bloc du plan

_écriture, idempotent._ Déplace un bloc à venir du brouillon (identifiant du plan de getDayTimeline : <épreuve>:pool:<n> ou <épreuve>:T<taille>) sur des pistes et un début au plus tôt (docs/adr/0079 §4). Poule : autant de pistes qu’elle en a. Une piste prise ne fait jamais échouer : le bloc est décalé, « shifted » dit pourquoi (strip_busy, strip_closed, rest, past). L’heure annoncée ne change qu’à la publication. Refus : bloc commencé (day_plan_block_started), pistes invalides (invalid_input).

| Argument  | Type      | Requis | Description                                      |
| --------- | --------- | ------ | ------------------------------------------------ |
| `dayId`   | string    | oui    | Identifiant de la journée (listEventDays)        |
| `blockId` | string    | oui    |                                                  |
| `strips`  | integer[] | oui    |                                                  |
| `start`   | string    | oui    | Instant ISO 8601 (AAAA-MM-JJTHH:MM, avec fuseau) |

### `unpin_day_plan_block` — Rendre un bloc au planificateur

_écriture, idempotent._ Rend un bloc déplacé au planificateur (docs/adr/0079 §4) ; false s’il n’était pas déplacé.

| Argument  | Type   | Requis | Description                               |
| --------- | ------ | ------ | ----------------------------------------- |
| `dayId`   | string | oui    | Identifiant de la journée (listEventDays) |
| `blockId` | string | oui    |                                           |

### `publish_day_plan` — Publier le plan de la journée

_écriture._ Publie le brouillon du plan en version suivante (docs/adr/0079 §5) : heures annoncées aux tireurs et aux arbitres. expectedVersion : dernière version lue (0 sans version), sinon day_plan_stale. Convocations déplacées (début ou pistes d’un bloc déjà publié) : confirmMoves exigé, sinon day_plan_moves_unconfirmed avec la liste ; aucune limite en minutes. Les poules tirées et pas commencées reçoivent leurs pistes publiées. Un bloc commencé garde son heure annoncée.

| Argument          | Type    | Requis | Description                               |
| ----------------- | ------- | ------ | ----------------------------------------- |
| `dayId`           | string  | oui    | Identifiant de la journée (listEventDays) |
| `expectedVersion` | integer | oui    |                                           |
| `confirmMoves`    | boolean |        |                                           |

### `acknowledge_dt_call` — Acquitter un appel du DT

_écriture, idempotent._ Acquitte l’appel du DT d’une arène : retiré des appels en cours sur tous les postes, la tablette de la piste est prévenue. Aucun appel en cours sur l’arène : rien ne change.

| Argument        | Type   | Requis | Description                                           |
| --------------- | ------ | ------ | ----------------------------------------------------- |
| `competitionId` | string | oui    | Identifiant de la compétition (list_competitions)     |
| `arenaId`       | string | oui    | Identifiant de l’arène (« arena1 », listRemoteArenas) |

### `give_match_card` — Donner un carton dans un match

_écriture._ Épreuve individuelle : carton au tireur du côté A ou B d’un match. Exactement un de « reason » (type par l’escalade sur le match) ou « type » (appareil de piste, carton P). Aucun effet sur le score. Noir : tireur retiré (FencerWithdrawn). Carton P : élimination directe, escrime olympique. Refus : invalid_input, unsupported_format, match_not_found, match_not_ready, already_withdrawn. Journal : MatchCardGiven.

| Argument           | Type                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Requis | Description                                                                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | oui    | Identifiant du match en base (composite pour le tableau)                                                                                                                                               |
| `dryRun`           | boolean                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |        | Révision attendue du journal (revision_conflict sinon)                                                                                                                                                 |
| `commandId`        | string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |
| `side`             | `A`, `B`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | oui    | Côté du tireur sanctionné                                                                                                                                                                              |
| `reason`           | `early_start`, `late_stop`, `body_contact`, `counter_attack`, `target_substitution`, `voluntary_drop`, `time_wasting`, `non_compliant_gear`, `estoc`, `unarmed_hand`, `voluntary_exit`, `heavy_hit`, `brutality`, `dangerous`, `refusal`, `unsportsmanlike`, `cheating`, `fie_leaving_piste`, `fie_body_contact`, `fie_turning_back`, `fie_covering_target`, `fie_touching_equipment`, `fie_lateral_exit`, `fie_unjustified_stop`, `fie_non_compliant_equipment`, `fie_straightening_blade`, `fie_point_on_piste`, `fie_sabre_forward_cross`, `fie_disobedience`, `fie_non_compliant_hair`, `fie_jostling`, `fie_abnormal_movement`, `fie_unjustified_appeal`, `fie_unarmed_arm`, `fie_medical_pretext`, `fie_missing_control_mark`, `fie_dropping_weapon`, `fie_hit_off_target`, `fie_violent_act`, `fie_disorder`, `fie_unfair_fight`, `fie_advertising`, `fie_unsporting`, `fie_electronic_device`, `fie_fraud`, `fie_tampered_equipment`, `fie_refusal_to_fence`, `fie_sporting_spirit`, `fie_refusal_to_salute`, `fie_collusion`, `fie_violence` |        | Motif (tablette, MCP)                                                                                                                                                                                  |
| `type`             | `white`, `yellow`, `red`, `black`, `p-red`, `p-black`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |        | Type imposé (appareil de piste, carton P)                                                                                                                                                              |
| `score`            | object                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |        | Carton noir en fin de match : score du moment, écrit avec l’exclusion                                                                                                                                  |

### `cancel_match_card` — Annuler un carton de match

_⚠️ écriture, destructif._ Directoire technique (écran, MCP) : annule un carton d’un match individuel. Le noir ne s’annule pas ainsi (reinstateFencer). Refus : permission_denied (tablette, appareil), match_not_found, card_not_found, already_withdrawn (noir). Journal : MatchCardCancelled.

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string  | oui    | Identifiant du match en base (composite pour le tableau)                                                                                                                                               |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal (revision_conflict sinon)                                                                                                                                                 |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |
| `cardId`           | string  | oui    | Carton (getMatchCards)                                                                                                                                                                                 |

### `close_pool_round` — Clore le tour de poules

_⚠️ écriture, destructif._ Clôt le tour de poules courant (toutes les poules terminées) : qualifiés selon le classement du tour (formule, puis réglage du nombre de qualifiés, ou « qualifierCount »), non-qualifiés éliminés, tour archivé ; le tour suivant se pointe puis se tire. « dryRun: true » donne le nombre de qualifiés et d’éliminés, et les ex aequo à la barre au-delà du quota (« tiedAtBar »), sans rien écrire. « ties » choisit le sort de ces ex aequo pour cette coupe (docs/adr/0040). Refus sous 4 qualifiés.

| Argument           | Type                                        | Requis | Description                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------ | ------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `competitionId`    | string                                      | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                                                                                                                                                                                                                    |
| `qualifierCount`   | integer                                     |        | Nombre de qualifiés imposé                                                                                                                                                                                                                                                                                                                                                                                           |
| `ties`             | `all`, `initial_ranking`, `draw`, `barrage` |        | Ex aequo à la barre, pour cette coupe seulement (prime sur la formule) : all = tous qualifiés, initial_ranking = départagés par le rang d’entrée du tour, draw = tirage au sort (par analogie avec FIE o.73.2.f ; la règle FIE de la barre est o.73.3, tous qualifiés), barrage = poule de barrage en 5 touches avant la coupe (refus barrage_pending tant qu’elle n’est pas jouée, generate_barrage, docs/adr/0049) |
| `dryRun`           | boolean                                     |        | Décrit le résultat sans rien écrire                                                                                                                                                                                                                                                                                                                                                                                  |
| `expectedRevision` | integer                                     |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées.                                                                                                                                                                                       |
| `commandId`        | string                                      |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                                                                                                                                                                                                               |

### `generate_barrage` — Lancer le barrage

_⚠️ écriture, destructif._ Barrage des ex aequo à une barre (docs/adr/0049) : poule de barrage en 5 touches des ex aequo d’une coupe en attente, désignée par « at » (phase coupée et rang de la barre, champ « barrage » de la simulation de close_pool_round, generate_tableau ou split_competition, refus barrage_pending). Deux ex aequo : un match ; trois ou plus : tous contre tous, ordre FIE. Scores par record_score et clear_score (list_matches, kind « barrage ») ; le dernier score clôt le barrage (classement V/M, TD-TR, TD, égalité absolue tirée au sort) ; relancer ensuite la coupe. Tireur retiré pendant le barrage : « replace » relance le barrage ouvert sur les ex aequo restants (barrage_pending sans lui). Ses matchs ne comptent pas dans les poules. Refusé en épreuve par équipes.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `at`               | object  | oui    |                                                                                                                                                                                                                                |
| `replace`          | boolean |        | Relance : annule le barrage ouvert (non clos) de la même coupe et le recrée sur les ex aequo restants (tireur retiré par withdraw_fencer avant) ; barrage clos : refus round_closed                                            |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `launch_pool_wave` — Lancer une vague

_écriture._ Tour en vagues (ordre des matchs « waves » ou « waves_classic » de la formule) : lance la vague « wave » (ses matchs deviennent ceux à tirer ; 0 = aucune vague lancée ; les tablettes suivent la vague tant que l’écran de l’épreuve est ouvert). Refus : unsupported_format hors tour en vagues, invalid_wave si la vague n’a aucun match.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `wave`             | integer | oui    | Vague à lancer (0 : aucune)                                                                                                                                                                                                    |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `end_pool_waves` — Arrêter ou reprendre les vagues

_écriture._ Tour en vagues : arrête les vagues avant leur terme (« ended: true », passage au classement sur les matchs joués) ou les reprend (« ended: false »).

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `ended`            | boolean | oui    | true : vagues arrêtées ; false : reprises                                                                                                                                                                                      |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `split_off_group` — Extraire un groupe en épreuve séparée

_écriture._ Tableaux séparés après les poules : extrait un groupe (« F », « M ») dans une épreuve séparée. Dans une seule transaction : crée l’épreuve (mêmes réglages, sans le mode couplé), y copie les tireurs du groupe (pointés, rang après poules), y écrit le classement après poules du groupe (phase Classement), puis note l’épreuve séparée sur l’épreuve d’origine (le groupe n’y a plus de tableau). Refus : épreuve sans tableaux séparés (invalid_input), groupe absent du classement ou déjà extrait (split_group_not_found), tableau du groupe déjà tiré (bracket_exists).

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `group`            | string  | oui    | Groupe à extraire (« F », « M »)                                                                                                                                                                       |
| `title`            | string  | oui    | Titre de l’épreuve séparée                                                                                                                                                                             |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve d’origine : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `split_competition` — Scinder l’épreuve en compétitions filles

_écriture._ Scission de la formule (dernière phase, docs/adr/0039) : quand la phase qui la précède est close (tour de poules terminé, tableau arrêté clos), répartit son classement entre les branches (sexe ou catégorie du tireur ; rang : nombre ou pourcentage de l’effectif entrant, ex aequo à la borne selon « take.ties » de la branche ou « ties » (tous gardés par défaut, docs/adr/0040), la dernière branche prend le reste ; manuelle : « assignments »). Dans une seule transaction, chaque branche devient une compétition fille (titre « titre d’origine – libellé », formule de la branche, tireurs copiés avec leur rang dans la branche) ; l’épreuve d’origine garde les autres tireurs. « dryRun: true » rend la répartition, les tireurs sans valeur pour le critère, les ex aequo à une borne au-delà du nombre (« tiedAtBar ») et le classement d’entrée (« entrants »), sans refus. Toutes les branches partent en compétitions filles (« stayInCompetition » vaut false) ; scission par sexe dont toutes les branches restent dans l’épreuve (compétition couplée, tableaux séparés) : refus invalid_settings. Refus : invalid_settings (pas de scission en dernière phase), pools_not_complete, tableau_stage_not_complete, split_value_missing (tireur sans sexe, sans catégorie ou non affecté), split_group_not_found (épreuve déjà scindée), not_enough_fencers (branche vide).

| Argument           | Type                                        | Requis | Description                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------ | ------------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `competitionId`    | string                                      | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                                                                                                                                                                                                                    |
| `assignments`      | object[]                                    |        | Scission manuelle : branche de chaque tireur (libellé)                                                                                                                                                                                                                                                                                                                                                               |
| `ties`             | `all`, `initial_ranking`, `draw`, `barrage` |        | Ex aequo à la barre, pour cette coupe seulement (prime sur la formule) : all = tous qualifiés, initial_ranking = départagés par le rang d’entrée du tour, draw = tirage au sort (par analogie avec FIE o.73.2.f ; la règle FIE de la barre est o.73.3, tous qualifiés), barrage = poule de barrage en 5 touches avant la coupe (refus barrage_pending tant qu’elle n’est pas jouée, generate_barrage, docs/adr/0049) |
| `dryRun`           | boolean                                     |        | Décrit le résultat sans rien écrire                                                                                                                                                                                                                                                                                                                                                                                  |
| `expectedRevision` | integer                                     |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées.                                                                                                                                                                                       |
| `commandId`        | string                                      |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                                                                                                                                                                                                               |

### `set_strip_start` — Piste de départ de l’épreuve

_écriture, idempotent._ Plan des pistes : première piste de l’épreuve (les pistes inférieures, d’autres épreuves de la journée, sont masquées aux écrans ; une poule sans piste attend dans l’intervalle). Journal : StripStartChanged.

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `start`            | integer | oui    | Première piste, de 1 à 999                                                                                                                                                                             |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal (revision_conflict sinon)                                                                                                                                                 |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `set_strip_availability` — Piste disponible ou non

_écriture, idempotent._ Plan des pistes : marque une piste indisponible (panne) ou la remet en service. Exactement un de « competitionId » (une épreuve) ou « eventDayId » (toutes les épreuves de la journée, tout ou rien : panne de la salle ; « commandId » commun, « expectedRevision » refusé). La répartition des poules et du tableau, les tablettes et l’affectation des pistes de la journée l’évitent. Refus : competition_not_found, event_day_not_found, invalid_input, revision_conflict, command_already_applied. Journal : StripAvailabilityChanged (une épreuve déjà dans l’état demandé n’en reçoit pas).

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  |        | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `eventDayId`       | string  |        | Identifiant de la journée (listEventDays)                                                                                                                                                              |
| `strip`            | integer | oui    | Numéro de piste, de 1 à 999                                                                                                                                                                            |
| `available`        | boolean | oui    | false : piste indisponible ; true : remise en service                                                                                                                                                  |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve (revision_conflict sinon) ; refusée avec « eventDayId » (une révision par épreuve)                                                                           |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `set_artistic_profile` — Poser le profil de notation artistique

_écriture._ Pose le profil de notation de l’épreuve artistique (figé dès la première prestation). N3 refusé si le profil ne le permet pas ; « dropExtremes » retire la meilleure et la plus mauvaise note du jury (résultat provisoire tant que la règle n’est pas confirmée).

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `profileId`        | string  | oui    |                                                                                                                                                                                                                                |
| `n3Enabled`        | boolean |        |                                                                                                                                                                                                                                |
| `dropExtremes`     | boolean |        |                                                                                                                                                                                                                                |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `register_artistic_performance` — Inscrire une prestation artistique

_écriture._ Inscrit une prestation (titre, numéro de passage attribué à la suite si absent, participants par identifiant). Profil posé requis. État initial « planned ».

| Argument           | Type                         | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ---------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                       | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `title`            | string                       | oui    |                                                                                                                                                                                                                                |
| `order`            | integer                      |        | Absent : à la suite des prestations inscrites                                                                                                                                                                                  |
| `fencerIds`        | string[]                     | oui    |                                                                                                                                                                                                                                |
| `category`         | `duel`, `battle`, `ensemble` |        | Laser : duel, bataille ou ensemble ; absent : aucun contrôle de chronométrage                                                                                                                                                  |
| `dryRun`           | boolean                      |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                      |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                       |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `compose_artistic_jury` — Composer le jury artistique

_écriture._ Compose le jury (identifiants des juges, président facultatif qui peut aussi être juge). Remplace la composition précédente. « accounts » lie un juge à un compte du poste (un compte par juge, un juge par compte) : un compte du réseau n’écrit alors que le bulletin du juge qui lui est lié et ne voit que sa propre note (ADR-0097) ; sans lien, seul le poste local saisit pour ce juge.

| Argument           | Type          | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string        | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `judgeIds`         | string[]      | oui    |                                                                                                                                                                                                                                |
| `presidentId`      | string / null |        |                                                                                                                                                                                                                                |
| `accounts`         | object[]      |        | Liens juge → compte du poste ; absent : aucun lien                                                                                                                                                                             |
| `dryRun`           | boolean       |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer       |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string        |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `submit_artistic_ballot` — Enregistrer un bulletin artistique

_écriture._ Enregistre le bulletin d’un juge pour une prestation et un programme (single : laser ; technique, free : classique). Remplace le bulletin précédent (version incrémentée). Une note à null reste un brouillon, jamais un zéro.

| Argument           | Type                          | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ----------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                        | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `performanceId`    | string                        | oui    |                                                                                                                                                                                                                                |
| `program`          | `single`, `technique`, `free` | oui    |                                                                                                                                                                                                                                |
| `judgeId`          | string                        | oui    |                                                                                                                                                                                                                                |
| `phrases`          | object[]                      | oui    |                                                                                                                                                                                                                                |
| `criteria`         | object                        |        |                                                                                                                                                                                                                                |
| `dryRun`           | boolean                       |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                       |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                        |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `import_artistic_choreography` — Importer une chorégraphie .chore

_écriture._ Inscrit une prestation depuis un fichier .chore (Éditeur Chorégraphique ASL-FFE, XML) : titre, catégorie déduite du nombre de combattants, durées et nombre de phrases déclarés, tireurs retrouvés par numéro de licence parmi ceux de l’épreuve (aucun nom, club ni licence conservé, jamais deviné). Profil posé requis. Fichier illisible : invalid_file. Les valeurs déclarées n’entrent dans aucun calcul : elles sont seulement affichées à côté des relevés des chronométreurs.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `content`          | string  | oui    | Contenu du fichier .chore en base64                                                                                                                                                                                            |
| `title`            | string  |        | Absent : titre du fichier                                                                                                                                                                                                      |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `mark_artistic_time` — Relever un temps de prestation artistique

_écriture._ Relève un temps pour une prestation laser, sur l’horloge du moteur : début ou fin de performance (ding), début ou fin d’une action d’opposition (combattants engagés pour une bataille). Un relevé par chronométreur, plusieurs chronométreurs possibles, relevés conservés sans écrasement. Refusé hors séquence (début deux fois, fin avant début…), sans catégorie de prestation, ou si le profil n’a pas de chronométrage.

| Argument           | Type                                                                          | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ----------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                                                                        | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `performanceId`    | string                                                                        | oui    |                                                                                                                                                                                                                                |
| `timekeeperId`     | string                                                                        | oui    |                                                                                                                                                                                                                                |
| `kind`             | `performance_start`, `performance_end`, `opposition_start`, `opposition_stop` | oui    |                                                                                                                                                                                                                                |
| `fighters`         | integer                                                                       |        |                                                                                                                                                                                                                                |
| `dryRun`           | boolean                                                                       |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                                                                       |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                                                                        |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `close_artistic_ballot` — Clôturer un bulletin artistique

_écriture._ Clôture le bulletin d’un juge : il le déclare terminé et le transmet. Refusé si le bulletin est inconnu ou incomplet (une phrase ou un critère non noté). Une correction ultérieure (nouvelle version) rouvre le bulletin, qui doit être clôturé de nouveau ; le bulletin reste corrigeable jusqu’à la validation de la prestation. Même version déjà clôturée : sans effet.

| Argument           | Type                          | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ----------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                        | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `performanceId`    | string                        | oui    |                                                                                                                                                                                                                                |
| `program`          | `single`, `technique`, `free` | oui    |                                                                                                                                                                                                                                |
| `judgeId`          | string                        | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean                       |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                       |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                        |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `configure_artistic_jury_access` — Accès des juges par code (saisie distante)

_écriture._ Ouvre ou ferme l’espace « Jury » de la saisie distante de l’épreuve artistique et tire les codes d’accès des juges : un code par juge du jury, rendu une seule fois (le serveur n’en garde que l’empreinte, en mémoire, jamais au journal). « regenerate » remplace tous les codes. Fermer, recomposer le jury, régénérer ou arrêter le serveur invalide codes et sessions (ADR-0098).

| Argument        | Type    | Requis | Description                                                                                                                                                                                            |
| --------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId` | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `enabled`       | boolean |        |                                                                                                                                                                                                        |
| `regenerate`    | boolean |        |                                                                                                                                                                                                        |
| `dryRun`        | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `commandId`     | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `report_artistic_penalty` — Signaler une pénalité artistique

_écriture._ Signale une faute (carton) vue par un juge du jury : programme, phrase concernée (absente : incident hors phrase), temps de prestation, couleur, motif du tableau du profil (« other » : montant fixé à la décision), auteur. Un signalement n’est jamais une pénalité : 0 déduit tant qu’aucune décision acceptée (decideArtisticIncident). Les signalements du même programme, de la même phrase et du même motif forment un incident ; la proximité de temps seule n’agrège pas. Refusé sur une prestation validée, publiée ou sortie.

| Argument           | Type                          | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ----------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                        | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `performanceId`    | string                        | oui    |                                                                                                                                                                                                                                |
| `program`          | `single`, `technique`, `free` | oui    |                                                                                                                                                                                                                                |
| `phraseId`         | string / null                 |        |                                                                                                                                                                                                                                |
| `elapsedMs`        | integer                       |        |                                                                                                                                                                                                                                |
| `color`            | `yellow`, `red`, `black`      | oui    |                                                                                                                                                                                                                                |
| `reason`           | string                        | oui    |                                                                                                                                                                                                                                |
| `authorId`         | string                        | oui    | Juge du jury qui signale                                                                                                                                                                                                       |
| `dryRun`           | boolean                       |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                       |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                        |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `correct_artistic_penalty_report` — Rectifier un signalement artistique

_écriture._ Rectifie ou retire son propre signalement (phrase, temps, couleur, motif, retrait). Le signalement reste dans le journal ; un changement de couleur ne crée pas un second incident ni une seconde pénalité. Refusé pour un autre auteur et sur une prestation validée, publiée ou sortie.

| Argument           | Type                     | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `performanceId`    | string                   | oui    |                                                                                                                                                                                                                                |
| `reportId`         | string                   | oui    |                                                                                                                                                                                                                                |
| `authorId`         | string                   | oui    |                                                                                                                                                                                                                                |
| `phraseId`         | string / null            |        |                                                                                                                                                                                                                                |
| `elapsedMs`        | integer / null           |        |                                                                                                                                                                                                                                |
| `color`            | `yellow`, `red`, `black` |        |                                                                                                                                                                                                                                |
| `reason`           | string                   |        |                                                                                                                                                                                                                                |
| `withdrawn`        | boolean                  |        |                                                                                                                                                                                                                                |
| `dryRun`           | boolean                  |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                  |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `decide_artistic_incident` — Décider d’un incident artistique

_écriture._ Décide d’un incident (autorité : DT / président). Accepté : seuil de juges atteint requis (classique : au moins 50 % du jury ; laser : majorité), montant du tableau du profil, sinon « points » obligatoire ; la pénalité entre alors dans le calcul. Rejeté : aucune déduction. Une nouvelle décision sur le même incident remplace la précédente (jamais deux pénalités). Refusé sur une prestation validée, publiée ou sortie.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `performanceId`    | string  | oui    |                                                                                                                                                                                                                                |
| `incidentId`       | string  | oui    |                                                                                                                                                                                                                                |
| `accepted`         | boolean | oui    |                                                                                                                                                                                                                                |
| `points`           | number  |        |                                                                                                                                                                                                                                |
| `eliminated`       | boolean |        |                                                                                                                                                                                                                                |
| `authorityId`      | string  | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `reopen_artistic_performance` — Rouvrir une prestation artistique

_écriture._ Rouvre une prestation validée (retour à « deliberating ») sur motif justifié : erreur d’un juge, erreur de saisie, réclamation ou autre. Refusé si la prestation n’est pas validée (publiée : refusé). La clôture de la délibération est le passage à « validated ».

| Argument           | Type                                             | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------------------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                                           | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `performanceId`    | string                                           | oui    |                                                                                                                                                                                                                                |
| `reasonCode`       | `judge_error`, `entry_error`, `protest`, `other` | oui    |                                                                                                                                                                                                                                |
| `authorityId`      | string                                           | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean                                          |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                                          |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                                           |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `decide_artistic_penalty` — Décider une pénalité artistique

_écriture._ Enregistre une pénalité décidée par le jury (points, ou élimination). Seules les décisions modifient la note finale ; un signalement n’en est pas une. Même « decisionId » : remplace la décision.

| Argument           | Type    | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `performanceId`    | string  | oui    |                                                                                                                                                                                                                                |
| `decisionId`       | string  |        |                                                                                                                                                                                                                                |
| `points`           | number  | oui    |                                                                                                                                                                                                                                |
| `eliminated`       | boolean |        |                                                                                                                                                                                                                                |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `change_artistic_performance_status` — Changer l’état d’une prestation artistique

_écriture._ Change l’état d’une prestation : planned, called, ready, running (interrupted puis reprise), finished, deliberating, validated, published ; withdrawn, excluded, cancelled depuis tout état non publié. Une étape à la fois.

| Argument           | Type                                                                                                                                               | Requis | Description                                                                                                                                                                                                                    |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                                                                                                                                             | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                              |
| `performanceId`    | string                                                                                                                                             | oui    |                                                                                                                                                                                                                                |
| `status`           | `planned`, `called`, `ready`, `running`, `interrupted`, `finished`, `deliberating`, `validated`, `published`, `withdrawn`, `excluded`, `cancelled` | oui    |                                                                                                                                                                                                                                |
| `dryRun`           | boolean                                                                                                                                            |        | Décrit le résultat sans rien écrire                                                                                                                                                                                            |
| `expectedRevision` | integer                                                                                                                                            |        | Révision attendue du journal de l’épreuve : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps. Les écritures qui ne passent pas encore par le contrat (écran, tablettes) ne sont pas détectées. |
| `commandId`        | string                                                                                                                                             |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                         |

### `register_team` — Inscrire une équipe

_écriture._ Épreuve par équipes : inscrit une équipe (nom, club ; club = nom par défaut ; rang d’entrée facultatif, docs/adr/0044). Inscription (docs/adr/0018), sans journal. Refus : épreuve individuelle (unsupported_format).

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `name`             | string  | oui    | Nom de l’équipe                                                                                                                                                                                        |
| `club`             | string  |        | Club (défaut : le nom)                                                                                                                                                                                 |
| `ranking`          | integer |        | Rang d’entrée de l’équipe (1 = la meilleure, docs/adr/0044)                                                                                                                                            |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                                       |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `update_team` — Modifier une équipe

_écriture._ Épreuve par équipes : modifie le nom, le club ou le rang d’entrée d’une équipe (ranking null : rang retiré, rang calculé sur les classements des titulaires puis le nom, docs/adr/0044). Sans journal (docs/adr/0018). Refus : épreuve individuelle (unsupported_format), équipe inconnue (team_not_found), après le tirage (draw_done).

| Argument           | Type           | Requis | Description                                                                                                                                                                                            |
| ------------------ | -------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string         | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `teamId`           | string         | oui    | Identifiant de l’équipe                                                                                                                                                                                |
| `name`             | string         |        | Nouveau nom                                                                                                                                                                                            |
| `club`             | string         |        | Nouveau club                                                                                                                                                                                           |
| `ranking`          | integer / null |        |                                                                                                                                                                                                        |
| `dryRun`           | boolean        |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer        |        | Révision attendue du journal : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                                       |
| `commandId`        | string         |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `unregister_team` — Supprimer une équipe

_⚠️ écriture, destructif._ Épreuve par équipes : supprime une équipe et sa composition. Refus après le tirage (draw_done), équipe inconnue (team_not_found).

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `teamId`           | string  | oui    | Identifiant de l’équipe                                                                                                                                                                                |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                                       |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `assign_team_fencer` — Placer un tireur dans une équipe

_écriture, idempotent._ Épreuve par équipes : place un tireur de l’épreuve dans une équipe, titulaire ou remplaçant, à un ordre (déplacement dans la même équipe admis). Refus après le tirage (draw_done : seul le remplacement change alors la composition), équipe inconnue (team_not_found), tireur absent de l’épreuve (fencer_not_found) ou déjà dans une autre équipe (invalid_composition).

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `teamId`           | string  | oui    | Identifiant de l’équipe                                                                                                                                                                                |
| `fencerId`         | string  | oui    | Identifiant du tireur                                                                                                                                                                                  |
| `teamOrder`        | integer | oui    | Ordre dans l’équipe (dès 1)                                                                                                                                                                            |
| `isReserve`        | boolean |        | Remplaçant (défaut : titulaire)                                                                                                                                                                        |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                                       |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `unassign_team_fencer` — Retirer un tireur d’une équipe

_écriture._ Épreuve par équipes : retire un tireur d’une équipe. Refus après le tirage (draw_done), équipe inconnue (team_not_found), tireur absent de l’équipe (fencer_not_found).

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `teamId`           | string  | oui    | Identifiant de l’équipe                                                                                                                                                                                |
| `fencerId`         | string  | oui    | Identifiant du tireur                                                                                                                                                                                  |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                                       |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `generate_team_pools` — Tirer les poules d’équipes

_⚠️ écriture, destructif._ Épreuve par équipes : tire les poules d’équipes et crée leurs rencontres, chacune avec ses relais fixés (titulaires par ordre, ordre et nombre des relais de la règle de rencontre du tour : FIE o.99.3 à 3 titulaires ou rotation, relayCount relais, titulaires² par défaut, docs/adr/0044). Relais FIE avec une formule d’équipe (general.teamMatch, docs/adr/0044) : poules du tour de la formule comme en individuel (taille de poule, nombre optimal ou « poolCount », serpentin au rang d’entrée effectif des équipes, clubs séparés, ordre officiel des rencontres, positions tirées au sort), relais et palier de la règle du tour ; sans formule d’équipe : poule unique tous contre tous dans l’ordre des noms (« poolCount » refusé, invalid_pool_count). Arène Sabre Laser : calendrier figé du règlement, 8 ou 12 équipes seulement. Refus : épreuve individuelle (unsupported_format), moins de 2 équipes ou arène hors 8/12 (invalid_composition), titulaires manquants (team_incomplete), formule sans tour de poules (no_pools), plus de poules que la moitié des équipes (invalid_pool_count), poules déjà tirées sans « replace » (draw_done), relais déjà joués (pools_have_scores), tableau d’équipes créé (bracket_exists). Journal : TeamPoolsGenerated, puis un TeamMatchScheduled par rencontre.

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `poolCount`        | integer |        | Nombre de poules (formule d’équipe seulement ; défaut : nombre optimal ; docs/adr/0044)                                                                                                                |
| `replace`          | boolean |        | Remplacer des poules déjà tirées dont aucun relais n’est joué                                                                                                                                          |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                                       |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `generate_team_tableau` — Tirer le tableau d’équipes

_⚠️ écriture, destructif._ Épreuve par équipes : tire le tableau d’équipes sur le classement de poule (arène Sabre Laser : évitement de revanche au premier tour, 5↔6 et 7↔8) et crée les rencontres dont les deux équipes sont connues, avec leurs relais (ordre et nombre des relais de la règle de rencontre du tableau, relayCount, docs/adr/0044). Tour = nombre de rencontres du tour (taille / 2 au premier, 1 en finale) ; identifiants `${competitionId}-t${tour}-${position}`. Refus : épreuve individuelle (unsupported_format), moins de 2 équipes (invalid_composition), titulaires manquants (team_incomplete), rencontres de poule non terminées (pools_not_complete), tableau déjà créé sans « replace » (bracket_exists ; relais du tableau déjà joués : bracket_has_scores). « replace » refait le tableau, relais joués compris : rencontres de tableau (petite finale, tableaux de classement), relais, cartons et remplacements effacés, poules intactes. Tirage (docs/adr/0045) : mode de la phase tableau de la formule (« draw » : strict, pairs, groups, random ; arène Sabre Laser : strict) ; tableau sans poule : équipes à rang effectif égal et sans rang tirées au sort (ADR-0044). Le moteur tire la graine (0 à 2³² − 1) sauf « seed » ; « draw » rend { mode, seed, blocks }, aperçu compris : rejouer avec la graine de l’aperçu donne le même tableau. Tirage manuel (amendée le 2026-11-29) : « manualOrder », qualifiés par emplacement, contrôlé sur les blocs de l’aperçu (« draw.blocks ») ; exclut « seed » ; refus invalid_draw ; « draw » rend alors { mode, manual: true, blocks }, sans graine. Journal : TeamTableauGenerated (tirage compris), puis un TeamMatchScheduled par rencontre.

| Argument           | Type     | Requis | Description                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                                                                                                                                                                                              |
| `replace`          | boolean  |        | Remplacer le tableau d’équipes, relais joués compris (rencontres, relais et cartons du tableau effacés)                                                                                                                                                                                                                                                                        |
| `seed`             | integer  |        | Graine du tirage (0 à 2³² − 1) ; absente : tirée par le moteur                                                                                                                                                                                                                                                                                                                 |
| `manualOrder`      | string[] |        | Tirage manuel saisi par le DT : identifiants de tous les qualifiés dans l’ordre tiré, emplacement 1 d’abord (manualOrder[k − 1] occupe l’emplacement k). Chacun reste dans son bloc (« draw.blocks » de l’aperçu) : paire ou groupe du mode, rangs placés et au-delà de drawUpTo fixes, ex aequo et non classés d’entrée dans leur bloc. Exclut « seed ». Refus : invalid_draw |
| `dryRun`           | boolean  |        | Décrit le résultat sans rien écrire                                                                                                                                                                                                                                                                                                                                            |
| `expectedRevision` | integer  |        | Révision attendue du journal : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                                                                                                                                                                                                               |
| `commandId`        | string   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau)                                                                                                                                                                         |

### `record_relay_score` — Saisir le score d’un relais

_écriture._ Épreuve par équipes : enregistre le score d’un relais (le score du relais, pas le cumul) et le termine. Le cumul, le vainqueur du relais et celui de la rencontre se calculent. Dernier relais : rencontre terminée ; égalité au tableau → « winner » requis (minute avec priorité), en poule → égalité. Au tableau, la rencontre suivante est créée dès que ses deux équipes sont connues. Refus : rencontre inconnue (match_not_found), relais déjà terminé ou précédents non terminés (relay_out_of_order), cumul au-delà du palier du relais FIE (palier du relais × son ordre, au plus la cible = palier × nombre de relais de la rencontre ; armes olympiques : d’autant de touches que de cartons rouges adverses du relais, t.41.1 ; Sabre Laser en points : de 4 points) ou assaut au-delà du plafond en arène (score_above_max), égalité sans vainqueur au tableau (draw_needs_winner), vainqueur contraire au score (winner_contradicts_score), équipe retirée ou exclue (team_withdrawn). Journal : RelayScoreRecorded, puis TeamMatchDecided et TeamMatchScheduled selon le cas.

| Argument           | Type     | Requis | Description                                                                                                                                                                                            |
| ------------------ | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string   | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string   | oui    | Identifiant de la rencontre (getCompetitionState, bloc « teams »)                                                                                                                                      |
| `relay`            | integer  | oui    | Ordre du relais dans la rencontre (dès 1)                                                                                                                                                              |
| `scoreA`           | integer  | oui    | Touches de l’équipe A dans ce relais                                                                                                                                                                   |
| `scoreB`           | integer  | oui    | Touches de l’équipe B dans ce relais                                                                                                                                                                   |
| `winner`           | `A`, `B` |        | Vainqueur de la rencontre en cas d’égalité au dernier relais (minute avec priorité)                                                                                                                    |
| `dryRun`           | boolean  |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer  |        | Révision attendue du journal : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                                       |
| `commandId`        | string   |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `reopen_relay` — Rouvrir le dernier relais

_⚠️ écriture, destructif._ Épreuve par équipes : rouvre le dernier relais terminé d’une rencontre pour correction (son score est gardé comme score en cours). La rencontre repasse en cours ; au tableau, la rencontre suivante pas encore commencée est retirée. Refus : rencontre inconnue (match_not_found), aucun relais terminé (relay_out_of_order), rencontre suivante du tableau commencée (next_match_played), équipe retirée ou exclue (team_withdrawn). Journal : RelayReopened.

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string  | oui    | Identifiant de la rencontre (getCompetitionState, bloc « teams »)                                                                                                                                      |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                                       |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `substitute_team_fencer` — Faire entrer le remplaçant

_écriture._ Épreuve par équipes : le remplaçant de l’équipe prend la place du tireur sortant dans les relais non terminés de la rencontre (o.99.5, o.99.6). Un seul remplaçant par équipe et par rencontre. Retour du tireur remplacé (o.99.5.a) : « outFencerId » = le remplaçant entré ; le tireur qu’il a remplacé revient à sa place, une fois dans la rencontre, sauf après un remplacement définitif (« final », facultatif, faux par défaut, o.99.6.b ; docs/adr/0044). Remplaçant choisi par « inFencerId » (facultatif ; absent : le premier remplaçant ; remplaçants admis par la règle de rencontre de la phase, docs/adr/0044). Refus : rencontre inconnue (match_not_found), équipe absente de la rencontre (team_not_found), tireur absent de la rencontre (fencer_not_found), pas de remplaçant (no_reserve), « inFencerId » qui n’est pas un remplaçant de l’équipe (invalid_composition), remplaçant déjà entré (reserve_used), plus aucun relais à tirer pour ce tireur (no_later_relay), retour après un remplacement définitif (substitution_final), tireur remplacé déjà revenu (return_used), retour d’un autre tireur que le remplacé (invalid_composition). Journal : TeamFencerSubstituted.

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string  | oui    | Identifiant de la rencontre (getCompetitionState, bloc « teams »)                                                                                                                                      |
| `teamId`           | string  | oui    | Équipe du tireur sortant                                                                                                                                                                               |
| `outFencerId`      | string  | oui    | Tireur sortant                                                                                                                                                                                         |
| `inFencerId`       | string  |        | Remplaçant qui entre (défaut : le premier remplaçant de l’équipe, docs/adr/0044) ; retour : le tireur remplacé                                                                                         |
| `final`            | boolean |        | Remplacement définitif : le tireur remplacé ne revient pas (o.99.6.b ; défaut : faux)                                                                                                                  |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal : refus « revision_conflict » si une autre commande du contrat a écrit entre-temps.                                                                                       |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |

### `give_team_card` — Donner un carton E

_écriture._ Arène Sabre Laser : carton E à une équipe de la rencontre ; sans « type », blanc puis jaune, motif late_designation (désignation tardive) ; « type » choisi : motif null. Noir toujours accepté. Refus : unsupported_format, match_not_found, team_not_in_match, team_withdrawn, match_finished (rencontre suivante commencée). Journal : TeamCardGiven.

| Argument           | Type                              | Requis | Description                                                                                                                                                                                            |
| ------------------ | --------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                            | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string                            | oui    | Identifiant de la rencontre (getCompetitionState, bloc « teams »)                                                                                                                                      |
| `dryRun`           | boolean                           |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer                           |        | Révision attendue du journal (revision_conflict sinon)                                                                                                                                                 |
| `commandId`        | string                            |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |
| `teamId`           | string                            | oui    | Équipe sanctionnée                                                                                                                                                                                     |
| `type`             | `white`, `yellow`, `red`, `black` |        | Type choisi ; absent : escalade                                                                                                                                                                        |

### `give_relay_card` — Donner un carton dans un relais

_écriture._ Épreuve par équipes : carton au tireur du côté A ou B dans un relais, en cours ou dernier terminé (rencontre suivante pas commencée). Exactement un de « reason » (type par l’escalade sur la rencontre) ou « type » (appareil de piste). Noir : tireur exclu (FencerWithdrawn) ; armes olympiques : rencontre perdue et équipe exclue (TeamMatchDecided, TeamWithdrawn, o.99.7.b). Sabre Laser : tireur seul. Refus : invalid_input, match_not_found, relay_not_found, relay_out_of_order, match_finished, team_withdrawn, already_withdrawn. Journal : RelayCardGiven.

| Argument           | Type                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Requis | Description                                                                                                                                                                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | oui    | Identifiant de la rencontre (getCompetitionState, bloc « teams »)                                                                                                                                      |
| `dryRun`           | boolean                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |        | Révision attendue du journal (revision_conflict sinon)                                                                                                                                                 |
| `commandId`        | string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |
| `relayId`          | string                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | oui    | Relais (bouts[].id)                                                                                                                                                                                    |
| `side`             | `A`, `B`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | oui    | Côté du tireur sanctionné                                                                                                                                                                              |
| `reason`           | `early_start`, `late_stop`, `body_contact`, `counter_attack`, `target_substitution`, `voluntary_drop`, `time_wasting`, `non_compliant_gear`, `estoc`, `unarmed_hand`, `voluntary_exit`, `heavy_hit`, `brutality`, `dangerous`, `refusal`, `unsportsmanlike`, `cheating`, `fie_leaving_piste`, `fie_body_contact`, `fie_turning_back`, `fie_covering_target`, `fie_touching_equipment`, `fie_lateral_exit`, `fie_unjustified_stop`, `fie_non_compliant_equipment`, `fie_straightening_blade`, `fie_point_on_piste`, `fie_sabre_forward_cross`, `fie_disobedience`, `fie_non_compliant_hair`, `fie_jostling`, `fie_abnormal_movement`, `fie_unjustified_appeal`, `fie_unarmed_arm`, `fie_medical_pretext`, `fie_missing_control_mark`, `fie_dropping_weapon`, `fie_hit_off_target`, `fie_violent_act`, `fie_disorder`, `fie_unfair_fight`, `fie_advertising`, `fie_unsporting`, `fie_electronic_device`, `fie_fraud`, `fie_tampered_equipment`, `fie_refusal_to_fence`, `fie_sporting_spirit`, `fie_refusal_to_salute`, `fie_collusion`, `fie_violence` |        | Motif (écran, tablette, MCP)                                                                                                                                                                           |
| `type`             | `WHITE`, `YELLOW`, `RED`, `BLACK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |        | Type imposé (appareil de piste)                                                                                                                                                                        |

### `give_passivity_card` — Donner un carton P (non-combativité)

_écriture._ Relais FIE (épée, fleuret, sabre) : carton P (non-combativité, t.124 d’août 2026) donné aux deux équipes, escalade sur la rencontre : rouge P, puis noir P (un jaune P d’avant le 2026-12-09 ne compte pas). Le rouge P n’écrit pas de touche (elle est dans le score du relais). Noir P : la rencontre est décidée pour l’équipe au score supérieur des relais terminés (enregistrer d’abord le relais en cours), à égalité au meilleur classement (tableau : rang du tableau ; poule : classement de poule) — TeamMatchDecided. Aucun carton P à une touche de la cible finale des deux côtés (44:44, t.124.3) : score cumulé des relais enregistrés, ou liveScore (relais en cours compris). Refus : unsupported_format (Sabre Laser, arme à la carte, épreuve individuelle), match_not_found, team_withdrawn, match_finished (noir P déjà donné, rencontre décidée ou suivante commencée, noir P contraire au résultat), passivity_at_last_touch, draw_needs_winner. Journal : PassivityCardGiven.

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string  | oui    | Identifiant de la rencontre (getCompetitionState, bloc « teams »)                                                                                                                                      |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal (revision_conflict sinon)                                                                                                                                                 |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |
| `liveScore`        | object  |        | Score cumulé affiché (relais en cours compris), lu par la tablette ou l’appareil ; sans lui, cumul des relais enregistrés                                                                              |

### `cancel_team_card` — Annuler un carton E

_⚠️ écriture, destructif._ Directoire technique (écran, MCP) : annule un carton E, ou un carton P autre que le noir (le noir P a décidé la rencontre). Refus : permission_denied (tablette, appareil), match_not_found, card_not_found, match_finished (noir P). Journal : TeamCardCancelled.

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string  | oui    | Identifiant de la rencontre (getCompetitionState, bloc « teams »)                                                                                                                                      |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal (revision_conflict sinon)                                                                                                                                                 |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |
| `cardId`           | string  | oui    | Carton E ou carton P (teamCards[].id, passivityCards[].id)                                                                                                                                             |

### `cancel_relay_card` — Annuler un carton de relais

_⚠️ écriture, destructif._ Directoire technique (écran, MCP) : annule un carton individuel d’un relais. Le noir ne s’annule pas ainsi (reinstateFencer). Refus : permission_denied (tablette, appareil), match_not_found, card_not_found, already_withdrawn (noir). Journal : RelayCardCancelled.

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string  | oui    | Identifiant de la rencontre (getCompetitionState, bloc « teams »)                                                                                                                                      |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal (revision_conflict sinon)                                                                                                                                                 |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |
| `cardId`           | string  | oui    | Carton (bouts[].cards[].id)                                                                                                                                                                            |

### `withdraw_team` — Retirer une équipe

_⚠️ écriture, destructif._ Relais par équipes : équipe incomplète qui abandonne (o.99.7.a). Rencontre perdue, l’équipe se retire et garde sa place (« N’a pas terminé ») ; ses rencontres de poule ne comptent plus (o.99.8). Refus : unsupported_format (arène), match_not_found, team_not_in_match, match_finished, team_withdrawn. Journal : TeamMatchDecided, TeamWithdrawn.

| Argument           | Type    | Requis | Description                                                                                                                                                                                            |
| ------------------ | ------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `competitionId`    | string  | oui    | Identifiant de la compétition (list_competitions)                                                                                                                                                      |
| `matchId`          | string  | oui    | Identifiant de la rencontre (getCompetitionState, bloc « teams »)                                                                                                                                      |
| `dryRun`           | boolean |        | Décrit le résultat sans rien écrire                                                                                                                                                                    |
| `expectedRevision` | integer |        | Révision attendue du journal (revision_conflict sinon)                                                                                                                                                 |
| `commandId`        | string  |        | Identifiant de la commande, choisi par l’appelant (UUID) : une commande rejouée avec le même identifiant n’écrit rien et est refusée par « command_already_applied » (renvoi après une coupure réseau) |
| `teamId`           | string  | oui    | Équipe qui abandonne                                                                                                                                                                                   |
| `reason`           | string  | oui    |                                                                                                                                                                                                        |

<!-- outils-mcp:fin -->
