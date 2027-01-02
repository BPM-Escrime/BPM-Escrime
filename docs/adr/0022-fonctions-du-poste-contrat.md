# ADR-0022 — Les fonctions du poste entrent dans le contrat, sans journal et hors réseau (sauf la gestion des comptes, le Mode Club et le mode serveur)

_(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace le titre « Les fonctions du poste entrent dans le contrat, sans journal et hors réseau (sauf la gestion des comptes) ».)_ _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code (choix « Club accordable, granulaire ») : remplace « (sauf la gestion des comptes et le mode serveur) » par « (sauf la gestion des comptes, le Mode Club et le mode serveur) ».)_

_(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace le titre « Les fonctions du poste entrent dans le contrat, sans journal et jamais sur le réseau ».)_

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-07 ; amendée le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) (Mode Club accordable, servi sur `/api` au compte qui détient `club:*` ; validé par le mainteneur le même jour, avant le code (choix « Club accordable, granulaire »)) ; déjà acceptée selon l'index `docs/adr/README.md`, le fichier disait « Proposée ») ; amendée le 2026-12-15 par l'[ADR-0059](0059-appels-dt-multi-poste.md) (l'appel du DT quitte `onRemoteActivity` pour `listDtCalls` / `onDtCalls`, donnée de l'épreuve ; ADR-0059 validée par le mainteneur le 2026-12-15, amendement écrit avec le lot de #2534) ; amendée le 2026-12-07 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) (la gestion des comptes, `station:manage_accounts`, est servie sur `/api` au compte qui la détient ; titre amendé ; validé par le mainteneur le 2026-12-07) ; amendée le 2026-12-08 par l'[ADR-0060](0060-mode-serveur-application-web.md) (fonctions du poste servies au rôle `admin` d'un poste en `--server`, sauf les opérations de dossier ; titre amendé ; principe validé par le mainteneur le 2026-12-08, accepté au merge de la PR de l'ADR-0060 ; prend effet avec le lot de l'ADR-0060 qui le livre) ; amendée le 2026-12-13 (« Poules préparées » : `preparedPools` au tour 1 seulement, vide après un tour clos ; validé par le mainteneur) ; amendée le 2026-12-16 par l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md) (Conséquences : le réglage de mise à jour automatique au démarrage entre dans le contrat ; validé par le mainteneur le 2026-12-16) (énumération des refus d'ADR-0060 : mise à jour automatique au démarrage, même amendement) ; amendée le 2026-12-17 par l'[ADR-0095](0095-image-raspberry-pi-paquet-deb-mises-a-jour.md) (mise à jour du poste serveur par le contrat en `--server`, rôle `admin` ; validé par le mainteneur le 2026-12-17 (amendement de ADR-0021 et ADR-0022 confirmé par sa réponse « Oui », #2776), formulation relue en revue de la PR ; prend effet avec le lot de code de l'ADR-0095) ; amendée le 2027-01-02 (§ Publication des résultats : refus `unsupported_format` d'une épreuve artistique, [ADR-0128](0128-exports-ecran-public-artistique.md) § 1 ; validée par l'utilisateur : « Valide les quatre »)
- **Date** : 2026-11-22
- **Tickets** : #1981 (lot 2, suite), épique #1978

## Contexte

Après #2110, 107 fichiers de l'écran appellent encore `window.electronAPI`. Le contrat couvre
les faits de l'épreuve (ADR-0005, 0017), l'inscription (ADR-0018), les relevés et la vue DT
(ADR-0020). Les fonctions du poste (ADR-0021) couvrent fichiers, impression et liens. Restent les
fonctions qui pilotent le poste lui-même. Relevé sur `dev` :

| Groupe                                                       | Appels | Fichiers | Nature                                                                                                           |
| ------------------------------------------------------------ | -----: | -------: | ---------------------------------------------------------------------------------------------------------------- |
| `remote.*`                                                   |     87 |       32 | Serveur distant de l'épreuve : démarrage, mots de passe, thèmes, kiosque, clients, note d'organisation, webhooks |
| `club.*`                                                     |     20 |       15 | Mode Club : membres, séances, pointage, combats libres (données en base)                                         |
| `cyrano.*`                                                   |     18 |        2 | Appareils de piste : pistes, démarrage UDP, statuts, journal                                                     |
| `training.*`                                                 |     15 |        4 | Serveur d'entraînement                                                                                           |
| `settings.*`, `themes.*`, `eventDay.*`, `privacy.*`, `mcp.*` |     22 |       15 | Réglages du poste, thèmes, journée multi-épreuves, RGPD, agent                                                   |
| `on…` (préload)                                              |     26 |      ~20 | Avis du main : match fini sur une tablette, appel du DT, arène mise à jour, clients connectés                    |

Ces appels passent par environ 345 canaux `ipcMain.handle` écrits à la main, avec leur propre
validation et leurs propres formes d'erreur. Le CLAUDE.md interdit déjà d'en ajouter.

## Décision

**Périmètre**

- Ces fonctions deviennent des opérations du contrat, déclarées par groupe dans un fichier à
  part, comme `contractDtView.ts` et `contractReports.ts` : `contractRemote.ts`,
  `contractClub.ts`, `contractDevices.ts` (Cyrano, OPP2), `contractStation.ts` (réglages, thèmes,
  journée, RGPD, agent, entraînement).
- Le nommage suit l'[ADR-0008](0008-nommage-contrat.md) : verbe et objet, `get…` / `list…`,
  `on…`. Pas de recopie des noms de canaux (`remote:setCheckinPassword` devient
  `configureCheckin`).

**Droits**

- On ajoute des droits au type `Permission` :
  - `remote:admin` : pilotage du serveur distant et des appareils de piste ;
  - `club:read` et `club:write` : Mode Club ;
  - `station:admin` : réglages du poste, thèmes, RGPD, agent, entraînement.
- Aucun de ces droits n'entre dans `WS_READ_PERMISSIONS` : ces opérations ne sont jamais
  servies à la vue DT, ni sur le réseau, sauf `club:*` au compte qui le détient (hors fichiers de données et dossiers du poste) et le rôle `admin` d'un poste en `--server`, hors opérations refusées par l'ADR-0060 (dossiers, réglage du serveur du poste, poste client, mise à jour automatique au démarrage) _(Amendé le 2026-12-16 par l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md) : ajoute « , mise à jour automatique au démarrage » à l'énumération.)_ ([ADR-0060](0060-mode-serveur-application-web.md)). Un test le vérifie pour chaque
  opération. _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « ces opérations ne sont **jamais** servies sur le réseau, ni à la vue
  DT. Un test le vérifie pour chaque opération. ».)_ _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code (choix « Club accordable, granulaire ») : remplace « ni sur le réseau, sauf au rôle `admin` d'un poste en `--server` » par « ni sur le réseau, sauf `club:*` au compte qui le détient (hors fichiers de données et dossiers du poste) et le rôle `admin` d'un poste en `--server` ».)_
- Une permission du poste s'y ajoute, `station:manage_accounts` (comptes, rôles et attributions
  du mode Client-Serveur) : hors `WS_READ_PERMISSIONS`, jamais servie à la vue DT, mais servie
  sur `/api` au seul compte qui la détient, à partir du lot 4 de l'ADR-0054 ; d'ici là, les
  comptes restent en `station:admin`. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : ajout.)_
- Hors `--server`, les droits ci-dessus, `club:*` excepté, ne sont jamais servis sur le réseau ; `club:read` et `club:write` sont servis sur `/api` au compte qui les détient, hors fichiers de données et dossiers du poste. En `--server`, les autres le sont au seul rôle `admin`, hors opérations refusées par l'ADR-0060 (dossiers, réglage du serveur du poste, poste client, mise à jour automatique au démarrage) _(Amendé le 2026-12-16 par l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md) : ajoute « , mise à jour automatique au démarrage » à l'énumération.)_. _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « les droits ci-dessus restent jamais servis sur le
  réseau », phrase de la marque du 2026-12-07 (ADR-0054).)_ _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code (choix « Club accordable, granulaire ») : remplace « Hors `--server`, les droits ci-dessus ne sont jamais servis sur le réseau ; en `--server`, ils le sont au seul rôle `admin` » par « Hors `--server`, les droits ci-dessus, `club:*` excepté, ne sont jamais servis sur le réseau ; `club:read` et `club:write` sont servis sur `/api` au compte qui les détient, hors fichiers de données et dossiers du poste. En `--server`, les autres le sont au seul rôle `admin` ».)_
- Exposition MCP au cas par cas (`mcp:` sur l'opération), jamais pour un mot de passe ou un
  secret. Les outils MCP d'administration existants passent par la même opération.

**Pas de journal**

- Ce ne sont pas des faits de l'épreuve : aucune de ces commandes n'écrit au journal
  ([ADR-0005](0005-journal-un-fait-un-chemin.md)). Une opération qui touche aussi l'épreuve
  appelle la commande de l'épreuve, qui journalise.

**Accès aux services du main**

- Les handlers ne touchent pas Electron. Ils reçoivent des **ports** par le `CommandContext`, comme
  `remote.dtView` aujourd'hui :
  - `ctx.remote` : serveurs distants par épreuve ;
  - `ctx.devices` : Cyrano, OPP2 ;
  - `ctx.training` ;
  - `ctx.station` : réglages, thèmes, agent.
- `main.ts` branche ces ports. La logique des fichiers `ipc/*Handlers.ts` migre dans
  `src/main/engine/commands/station/`, et chaque canal `ipcMain.handle` disparaît quand plus
  rien ne l'appelle. Le cliquet `ipcChannels` le suit.

**Avis du main**

- Les avis `on…` du préload deviennent des abonnements du contrat, selon l'[ADR-0010](0010-bus-evenements.md) :
  - `onRemoteActivity({ competitionId })` : match fini, tireur exclu ou réintégré, arbitre
    changé, pointage, signatures ; l'appel du DT est une donnée de l'épreuve, lue par
    `listDtCalls` / `onDtCalls` ([ADR-0059](0059-appels-dt-multi-poste.md)) _(Amendé le
    2026-12-15, ADR-0059 validée par le mainteneur, lot de #2534 : remplace « signatures, appel du
    DT ; »)_ ;
  - `onRemoteClients({ competitionId })` : clients connectés ;
  - `onTrainingActivity()`.
- Chaque avis est une union typée par `kind`. Il porte des identifiants et l'état strictement
  nécessaire à l'affichage, comme les messages Socket.IO actuels.
- Quand l'avis signale un changement de données, l'écran relit par une requête : le contenu ne
  fait pas foi.

**Ordre**

1. `club.*` : données en base, commandes et requêtes simples.
2. Réglages, thèmes, journée, RGPD.
3. `remote.*`, puis ses avis.
4. Appareils de piste et entraînement.

Une PR par groupe, chacune avec la baisse des cliquets `electronApiCalls` et `ipcChannels`.

## Conséquences

- À la fin, l'écran n'appelle plus `window.electronAPI` qu'à travers `IpcClient` et
  `ElectronPlatform`. Le critère « compteur à 0 » de #1981 devient atteignable, en plus de
  #2100 pour les épreuves par équipes.
- Le serveur headless (#1982) peut piloter un poste par le même contrat.
- Les validations de `ipc/validation.ts` passent dans les schémas zod.
- `docs/API_CONTRACT.md` liste les opérations du poste dans une section à part.
- Coût : plusieurs PR moyennes. La mise à jour automatique (téléchargement, installation et
  préférences, sauf le réglage « mise à jour automatique au démarrage », qui entre dans le contrat :
  `getUpdateAutoOnStart`, `setUpdateAutoOnStart`) et la boîte d'impression intégrée restent propres
  à Electron, sauf la mise à jour du poste serveur en `--server`, que le rôle `admin` pilote par les commandes du contrat de l'ADR-0095 (ADR-0021). _(Amendé le 2026-12-17 par l'[ADR-0095](0095-image-raspberry-pi-paquet-deb-mises-a-jour.md), validé par le mainteneur le 2026-12-17 (amendement de ADR-0021 et ADR-0022 confirmé par sa réponse « Oui », #2776), formulation relue en revue de la PR : remplace « et la boîte d'impression intégrée restent propres à Electron (ADR-0021). ».)_ _(Amendé le 2026-12-16 par l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md),
  validé par le mainteneur le même jour : remplace « La mise à jour automatique et la boîte
  d'impression intégrée restent propres à Electron ».)_

## Alternatives écartées

- **Laisser ces canaux hors contrat** : le compteur ne descendrait jamais à 0, et les deux mondes
  (contrat et canaux faits main) coexisteraient avec deux validations.
- **Les servir sur le réseau derrière le mot de passe DT** : piloter le poste à distance
  (arrêter le serveur, changer un mot de passe) sans compte ni journal est trop risqué. Cela
  attend #1982.
- **Un seul fichier de contrat** : `contract.ts` est déjà au plafond de 1 500 lignes.
- **Journaliser les réglages** : le journal de l'épreuve resterait mélangé à l'administration du
  poste, et le rejeu devrait les ignorer.

## Amendement (#1981 lot 4)

Décisions du mainteneur à la mise en œuvre du lot 4 de #1981.

### Publication des résultats vers GREG et FTP

- La publication des résultats (GREG, escrime-info.com ; dépôt FTP, FTPS ou HTTP PUT) est une
  fonction du poste, par la commande `publishResults { competitionId, target }` du contrat
  (`contractPublication.ts`), avec `target` = `'greg'` ou `{ ftp: { url, user, password } }`.
  Nom : verbe et objet ([ADR-0008](0008-nommage-contrat.md)), une seule commande pour les deux
  destinations, comme l'unique bouton de l'écran.
- Le **moteur construit le XML** depuis l'état en base (même XML que l'export FFE, racine native
  des épreuves par équipes) : l'écran n'envoie plus de fichier. Une adresse escrime-info.com
  part toujours vers GREG.
- L'envoi passe par le port `ctx.station.publication`, branché par `main.ts` ; absent (tests,
  MCP), la commande répond `unavailable`.
- Droit `station:admin` : jamais servie à la vue DT, ni sur le réseau sauf au rôle `admin` d'un
  poste en `--server` ([ADR-0060](0060-mode-serveur-application-web.md)), **pas d'outil MCP**, pas de journal (effet externe, pas un fait de
  l'épreuve). _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « jamais servie sur le réseau ni à la vue DT ».)_
- Le mot de passe du dépôt n'est jamais journalisé, logué ni renvoyé : il est masqué dans tout
  message d'échec.
- Refus : `unsupported_format` (épreuve artistique, avant tout envoi,
  [ADR-0128](0128-exports-ecran-public-artistique.md) § 1) _(Amendé le 2027-01-02 : ajout)_, `invalid_url` (adresse de dépôt), `not_publishable` (arme, catégorie ou lieu refusés
  par GREG), `publication_failed` (serveur ou réseau, message pour l'opérateur).
- Les canaux `greg:publish` et `ftp:publish` disparaissent.

### Poules préparées

- `getCompetitionState` rend aussi `preparedPools` : poules écrites en base par une version
  précédente (lecture seule), pour le tour 1 seulement : vide si l'état a ses poules ou un tour
  clos (tour suivant non tiré : ces poules sont celles du tour 1 ; règle pure
  `preparedPoolsApply`, `shared/domain/pools/preparedPools.ts`). Les canaux `db:*` disparaissent.
  _(Amendé le 2026-12-13, validé par le mainteneur avant le push : SM11 de la journée CD44 n°2,
  tour 2 non tiré affiché avec la poule et les scores du tour 1 ; remplace « (lecture seule),
  vide si l'état a ses poules ».)_
