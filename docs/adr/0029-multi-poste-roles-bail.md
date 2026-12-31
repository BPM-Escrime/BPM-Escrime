# ADR-0029 — Multi-poste : poste client, comptes à mot de passe, droits fins, bail par épreuve

- **Statut** : Acceptée (2026-11-30, par le mainteneur) ; amendée le 2026-12-31 par l'[ADR-0126](0126-squelette-tableau.md) (deux commandes de structure, squelette du tableau ; validé par le mainteneur avant le code) ; amendée le 2026-12-16 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 3 (portée `weapon`, Mode Club séparé par arme ; validé par le mainteneur le 2026-12-16, avant le code (choix « Nouvelle portée arme » et « Arme du compte + sans arme »)) ; amendée le 2026-12-15 par l'[ADR-0059](0059-appels-dt-multi-poste.md) § 2 (appels du DT en droits de saisie, plus fonction du poste ; ADR validée par le mainteneur le 2026-12-15, amendement écrit avec le lot de #2534) ; amendée le 2026-12-15 par l'[ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md) (HTTP hors `--server` seulement ; validée par le mainteneur le même jour, option A) ; amendée le 2026-12-14 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 5 (groupe OU dans une liste de permissions ; validé par le mainteneur le 2026-12-15) ; amendée le 2026-12-14 par l'[ADR-0075](0075-image-raspberry-pi-mot-de-passe-admin.md) (compte `admin` de l'image Raspberry Pi : mot de passe généré par appareil par un script du paquet, avant le service, et non par le moteur ; validé par le mainteneur le 2026-12-14) ; amendée le 2026-11-30 (mode Client-Serveur : un serveur et un port par poste, réglés dans les paramètres de l'application, aussi sur un poste avec fenêtre, `--headless` restant le seul mode sans fenêtre ; validé par le mainteneur le 2026-11-30) ; amendée le 2026-12-07 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) (permissions granulaires du catalogue, rôles système et personnalisés, portées, attributions directes, journal de sécurité du poste ; validé par le mainteneur le 2026-12-07). **Mise en œuvre par lots** : chaque phrase marquée « Amendé le 2026-12-07 » décrit la cible et prend effet avec le lot de l'ADR-0054 qui la livre : lot 2, catalogue `permissions.ts`, rôles système, portées et `decideAccess` ; lot 3, contrat en listes de permissions, nouveaux noms (`score:write_*`, `pools:*`, `tableau:*`…), `scope_denied` ; lot 4, comptes version 2 (plusieurs rôles, portées, attributions, tous les rôles à la création), gestion des comptes sur `/api`, journal de sécurité. Jusqu'au lot qui la livre, le code garde la phrase remplacée : droits `AccessRight`, un rôle et `competitionIds` par compte, comptes en `station:admin`, refus `permission_denied` ; amendée le 2026-12-08 par l'[ADR-0060](0060-mode-serveur-application-web.md) (mode serveur `--server` : compte `admin` / `admin` initial à changer, application web servie par le serveur du poste, fonctions du poste au rôle `admin` du réseau en `--server` ; principe validé par le mainteneur le 2026-12-08, accepté au merge de la PR de l'ADR-0060 ; prend effet avec le lot de l'ADR-0060 qui le livre). Amendée le 2026-12-14, validée par le mainteneur le même jour : image Docker (`--ozone-platform=headless` à la place de `xvfb-run`, nom `bpm-escrime-server`), lot 7 de l'ADR-0060 ; amendée le 2026-12-15 (lecture limitée aux portées du compte, Mode Club accordable : choix « Lecture limitée aux portées » et « Club accordable, granulaire » validé par le mainteneur le même jour, avant le code) ; amendée le 2026-12-15 (inscription des tireurs hors bail, co-gestion de l'inscription par plusieurs postes ; choix « Inscription hors bail » validé par le mainteneur le même jour, avant le code) ; amendée le 2026-12-16 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) (rôle système `clubManager`, Gestionnaire de club : Mode Club seul ; validé par le mainteneur le 2026-12-16, avant le code (rôle « Gestionnaire de club », droits « Club seul », portée station)) ; amendée le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) lot 5 (sélecteur de portée de l'écran « Comptes » ; validée par le mainteneur le 2026-12-15, après la rédaction du code du lot et avant son push ; texte final validé par lui le même jour) ; amendée le 2026-12-16 par l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md) (énumération des refus d'ADR-0060 : mise à jour automatique au démarrage ; validé par le mainteneur le 2026-12-16) ; amendée le 2026-12-18 par l'[ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md) (verrou de connexion de `--server`, réponse 4 d'ADR-0080 acceptée au merge de la PR #2867 ; amendement de cette phrase validé par le mainteneur le 2026-12-18, après la rédaction du code du lot et avant son push) ; **Amendée le 2026-12-24** par l'[ADR-0110](0110-envoi-http-gros-fichiers-console-web.md) (route d'envoi des gros fichiers) : approche choisie par le mainteneur, texte validé par le mainteneur le 2026-12-24 (réponse « Valider et pousser en draft ») ; prend effet avec le lot de code d'ADR-0110. ; amendée le 2026-12-24 par l'[ADR-0113](0113-compagnon-mobile-arbitre.md) (route d'appariement et téléphones d'arbitre sans compte ; approche choisie par le mainteneur le 2026-12-24 (réponse « Amender 0020/0029/0060 »), texte validé par le mainteneur le 2026-12-24, avant le code (réponse « Je valide, continue », PR #3001) ; prend effet avec le lot (a) de l'ADR-0113)
  _(Amendé le 2026-12-24, validé par le mainteneur avant le code : QR « Rejoindre la salle »,
  qui vaut confirmation de l'empreinte — #2460.)_ ; amendée le 2026-12-25 par l'[ADR-0120](0120-bail-postes-connectes.md) (« Droits », « Comptes », « Sécurité du lien », « Bail », « Opérations », « Journal » : bail par épreuve et postes connectés ; choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») ; à effet avec le lot qui le livre)
- **Date** : 2026-11-24
- **Tickets** : #1982, épique #1978. Remplace la section « Lecture seule tant que #1982 n'est pas
  livré » de l'[ADR-0020](0020-transport-websocket-contrat.md)

## Contexte

#1982 demande de piloter chaque épreuve d'une journée depuis un poste différent, avec des rôles
(DT général, DT d'épreuve, assistant, pointage, arbitre, public) et un bail par épreuve.

Besoin précisé par le mainteneur le 2026-11-30 : **plusieurs postes saisissent en même temps les
retours de poules d'une même épreuve** (feuilles réparties sur deux PC). La lecture seule ne vise
que l'orchestration de l'épreuve, jamais la saisie.

Précisions du mainteneur le 2026-11-30, qui fixent la première livraison :

- Le poste client est **le même logiciel** (Electron), connecté au poste serveur par une URL,
  HTTPS de préférence. Il donne accès à **toute l'épreuve** dans l'interface habituelle, pas à des
  pages distantes séparées (`pool.html`, `/arene{N}`…).
- Le mode client se voit : bandeau de l'application d'une autre couleur, avec l'identifiant du
  client.
- Un seul rôle distant d'abord : `assistant`. Comptes créés avec un identifiant et un mot de
  passe.
- L'accès au poste serveur est sécurisé.

Faits :

- Le contrat déclare un droit (`Permission`, `contractDef.ts`) sur chaque opération. Aucun
  transport ne le contrôle. Les droits sont trop gros pour les rôles de #1982 :
  - `score:write` couvre à la fois `recordScore` (saisie) et `generatePools`, `closePoolRound`,
    `generateTableau`, `clearTableau`, `adjustRanking` (structure de l'épreuve) ;
  - `checkIn` est en `fencers:write`, comme `registerFencers` et `withdrawFencer`.
- `/api` (Socket.IO, [ADR-0020](0020-transport-websocket-contrat.md)) est en lecture seule et ne
  sert que l'épreuve du serveur distant. Son seul accès est le mot de passe « Vue DT ».
- Le journal a déjà les colonnes `author` et `source` ([ADR-0007](0007-format-evenement.md)).
- Les tablettes d'arbitre ont un mot de passe par arène et un jeton `bp_token_arena{N}`.
- Les commandes portent `expectedRevision` ([ADR-0006](0006-expected-revision.md)), et l'écran
  relit l'état de l'épreuve à chaque signal du moteur (`onCompetitionEvents`,
  `useCompetitionSession.ts`) : un poste voit les scores saisis par un autre.
- `--headless` existe (`cliArgs.ts`) : moteur, serveur distant et MCP sans fenêtre.
- Les réglages du poste vivent dans des fichiers de `<userData>` (`privacy-settings.json`), pas
  dans la base de l'épreuve.

## Décision

### Droits : on découpe `score:write` et `fencers:write`

- On ajoute deux droits au contrat :
  - `checkin:write` : `checkIn`, `checkInByMemberCard` ;
  - `structure:write`, les commandes qui changent la structure de l'épreuve : `generatePools`,
    `addPoolFencer`, `closePoolRound`, `skipPools`, `generateBarrage`, `generateTableau`,
    `clearTableau`, `closeTableauStage`, `adjustRanking`, `rebuildCompetitionState`,
    `launchPoolWave`, `endPoolWaves` (vagues de rapières), `generateTeamPools`,
    `generateTeamTableau`, `createTableauSkeleton`, `deleteTableauSkeleton`. _(Amendé le
    2026-12-31, [ADR-0126](0126-squelette-tableau.md) : remplace « `generateTeamPools`,
    `generateTeamTableau`. » ; validé par le mainteneur avant le code ; à effet avec le lot 2 de
    #1966.)_ Au lot 3 de l'ADR-0054, ce droit est découpé en `pools:*` (poules et
    vagues), `tableau:*` (tableaux, barrage) et `ranking:adjust` (`adjustRanking`,
    `rebuildCompetitionState`), sans changer la liste des commandes. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : ajout du découpage.)_
- Les permissions `score:write_*` (`score:write_pool`, `score:write_tableau`, `score:write_team`,
  `score:write_sabre_laser`, `score:dry_run`) ne couvrent que la saisie de la piste : `recordScore`,
  `clearScore`, les cartons ([ADR-0028](0028-cartons-equipe-moteur.md), `withdrawTeam` compris :
  abandon constaté sur la piste), les relais (`recordRelayScore`, `reopenRelay`,
  `substituteTeamFencer`), les signatures (`signPoolSheet`, `signMatchSheet`), les événements de
  combat (`recordMatchEvents`, `replaceSimulatedMatchEvents`) et les appels du DT (`listDtCalls`,
  `onDtCalls`, `acknowledgeDtCall`, en groupe OU `score:write_pool` | `score:write_tableau` |
  `score:write_sabre_laser`, [ADR-0059](0059-appels-dt-multi-poste.md) §2). _(Amendé le 2026-12-15,
  [ADR-0059](0059-appels-dt-multi-poste.md), lot de #2534 : remplace « et les événements de combat
  (`recordMatchEvents`, `replaceSimulatedMatchEvents`). » ; `acknowledgeDtCall` était en
  `remote:admin`.)_ _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « `score:write` ne garde que la saisie de la piste : `recordScore`, `clearScore`, les
  cartons ([ADR-0028](0028-cartons-equipe-moteur.md), `withdrawTeam` compris : abandon constaté sur
  la piste), les relais (`recordRelayScore`, `reopenRelay`, `substituteTeamFencer`), les signatures
  (`signPoolSheet`, `signMatchSheet`) et les événements de combat (`recordMatchEvents`,
  `replaceSimulatedMatchEvents`). » ; même périmètre, découpé.)_
- Les permissions du contrat sont celles du catalogue `src/shared/domain/stations/permissions.ts`
  (identifiant `domaine:action`, catégorie de risque, types de portée acceptés), et chaque
  opération déclare une **liste de permissions requises**, combinées par ET ; un élément peut être un groupe OU, dont une seule permission suffit. Une seule liste,
  pas de copie. _(Amendé le 2026-12-14, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 5 : remplace « combinées par ET. » par « combinées par ET ; un élément peut être un groupe OU, dont une seule permission suffit. ». Validation : validé par le mainteneur le 2026-12-15.)_ Jusqu'au lot 3 de l'ADR-0054 (contrat), `Permission = AccessRight` et
  `STATION_PERMISSIONS` restent en place. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « Le type `Permission` du contrat devient le type `AccessRight`
  de `src/shared/domain/stations/roles.ts`, et `STATION_PERMISSIONS` la liste des droits du poste
  de ce module. Une seule liste, pas de copie. »)_
- `contractNaming.test.ts` vérifie :
  - que chaque commande en `score:write_*`, `checkin:write`, `pools:*`, `tableau:*` ou
    `ranking:adjust` porte `competitionId` ; _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « chaque commande en `score:write`,
    `checkin:write` ou `structure:write` » ; jusqu'au lot 3 de l'ADR-0054, le test garde ces anciens
    noms.)_
  - qu'une opération d'un droit d'épreuve sans `competitionId` est une lecture, ou une commande
    de la journée (`createCompetition`, `resetSeason`), réservée au DT général par
    `decideAccess` ; _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : ajoute à ces commandes `disconnectStation`, en `competition:read`, réservée par `decideAccess` aux gestionnaires de baux de portée `station`.)_
  - la liste des commandes `checkin:write` et de structure ci-dessus (`structure:write`, puis
    `pools:*`, `tableau:*` et `ranking:adjust`) :
    une nouvelle commande de structure se classe consciemment. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « la liste des
    commandes `checkin:write` et `structure:write` ci-dessus » ; anciens noms jusqu'au lot 3.)_
- Les fonctions du poste ([ADR-0022](0022-fonctions-du-poste-contrat.md)) gardent leurs droits
  (`station:admin`, `remote:admin`), même quand elles portent `competitionId` (serveur distant
  d'une épreuve, sauvegarde, publication) : elles ne sont jamais servies sur le réseau, sauf la
  gestion des comptes, rôles et attributions (`station:manage_accounts`), servie sur `/api` au
  compte qui la détient à partir du lot 4 de l'ADR-0054, et sauf au rôle `admin` d'un poste en
  `--server`, hors opérations refusées par l'ADR-0060 (dossiers, réglage du serveur du poste, poste client, mise à jour automatique au démarrage) _(Amendé le 2026-12-16 par l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md) : ajoute « , mise à jour automatique au démarrage » à l'énumération.)_ ([ADR-0060](0060-mode-serveur-application-web.md)). _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace
  « à partir du lot 4 de l'ADR-0054. »)_ _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : ajout de l'exception ; remplace
  « elles ne sont jamais servies sur le réseau ».)_

### Rôles : une matrice pure, dans le domaine

- La matrice rôle → droits est une règle pure : `src/shared/domain/stations/roles.ts`.
- Les 8 rôles ci-dessous sont des **rôles système**, non modifiables, exprimés en permissions du
  catalogue ; parmi les rôles système, seuls `admin` et `dayDirector` portent `score:correct_finished`. _(Amendé le 2026-12-16 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le 2026-12-16, avant le code (rôle « Gestionnaire de club », droits « Club seul », portée station) : remplace « Les 7 rôles ci-dessous » par « Les 8 rôles ci-dessous ».)_ Un compte porte
  une liste de rôles, système ou personnalisés ; ses permissions sont leur union, plus ses
  attributions directes, moins ses retraits explicites. La portée d'un compte est une liste de
  portées (`station`, `competition`, `phase`, `pool`, `tableau_round`, `piste`, `arena`, `match`, `weapon`). _(Amendé le 2026-12-16 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 3, validé par le mainteneur le 2026-12-16, avant le code (choix « Nouvelle portée arme » et « Arme du compte + sans arme ») : remplace « `arena`, `match`). » par « `arena`, `match`, `weapon`). ».)_
  _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : ajout ; la matrice était un rôle par compte.)_

| Rôle système          | Permissions du catalogue ([ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 1)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Portée                                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin`               | toutes, dont `score:correct_finished` et `station:manage_accounts` ; les fonctions du poste (`station:admin`, `remote:admin`) au seul poste local, jamais à un compte du réseau, sauf en `--server` hors opérations refusées par l'ADR-0060 (dossiers, réglage du serveur du poste, poste client, mise à jour automatique au démarrage) _(Amendé le 2026-12-16 par l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md) : ajoute « , mise à jour automatique au démarrage » à l'énumération.)_ (refus de l'adaptateur `/api` avant `decideAccess`, `wsAccountRefusal` de `wsAdapter.ts` ; décisions de `decideAccess` inchangées) _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « au seul poste local, jamais à un compte du réseau (refus »)_ | `station`                                                                                                                                                                 |
| `dayDirector`         | toutes sauf les fonctions du poste (`station:admin`, `remote:admin`) et `station:manage_accounts` ; `score:correct_finished` comprise ; gère les baux                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `station`                                                                                                                                                                 |
| `competitionDirector` | lecture, `competition:create`, `competition:rename`, `competition:delete`, `formula:edit`, `fencers:*`, `referees:write`, `referees:assign`, `pools:*`, `tableau:*`, `ranking:adjust`, `score:write_*`, `score:dry_run`, `checkin:write`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | orchestration : portées du compte dont le poste tient le bail ; saisie : portées du compte ; lecture : portées du compte (toutes les épreuves si aucune portée d'épreuve) |
| `assistant`           | lecture, `score:write_*`, `score:dry_run`, `checkin:write`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | écriture : portées du compte ; lecture : portées du compte (toutes les épreuves si aucune portée d'épreuve)                                                               |
| `checkIn`             | lecture, `checkin:write`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | écriture : portées du compte ; lecture : portées du compte (toutes les épreuves si aucune portée d'épreuve)                                                               |
| `clubManager`         | lecture, `club:read`, `club:write` (Mode Club)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `station` ou `weapon` (Mode Club) ; lecture : toutes les épreuves, comme `public`                                                                                         |
| `referee`             | lecture, `score:write_*`, `score:dry_run`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `arena` (son arène)                                                                                                                                                       |
| `public`              | `competition:read`, `cards:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `station`, filtré par `publicDto`                                                                                                                                         |

_(Ajouté le 2026-12-16 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le 2026-12-16, avant le code (rôle « Gestionnaire de club », droits « Club seul », portée station) : ligne `clubManager` du tableau, rôle système en plus des sept précédents ; `club:write` ne s'accorde qu'aux portées `station` et `weapon` ; hors de ces portées le rôle ne garde que la lecture (`club:read`, toutes les épreuves), sauf avec une portée `weapon` où `club:read` suit l'arme.)_ _(Amendé le 2026-12-16 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 3, validé par le mainteneur le 2026-12-16, avant le code (choix « Nouvelle portée arme » et « Arme du compte + sans arme ») : remplace « `club:write` ne s'accorde qu'à la portée `station`, hors de laquelle le rôle ne garde que la lecture (`club:read`, toutes les épreuves) » par « `club:write` ne s'accorde qu'aux portées `station` et `weapon` ; hors de ces portées le rôle ne garde que la lecture (`club:read`, toutes les épreuves), sauf avec une portée `weapon` où `club:read` suit l'arme » ; remplace « `station` (Mode Club) ; lecture : toutes les épreuves, comme `public` » par « `station` ou `weapon` (Mode Club) ; lecture : toutes les épreuves, comme `public` » (colonne Portée de la ligne `clubManager`) ; remplace « un rôle personnalisé peut les recevoir, à la portée `station` seulement » par « un rôle personnalisé peut les recevoir, aux portées `station` et `weapon` seulement ».)_

_(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code : remplace « les fonctions du poste (`club:*`, `station:admin`, `remote:admin`) » par « les fonctions du poste (`station:admin`, `remote:admin`) » aux lignes `admin` et `dayDirector` ; `club:read` et `club:write` sont des permissions de la journée : `admin` et `dayDirector` les portent, un rôle personnalisé peut les recevoir, aux portées `station` et `weapon` seulement.)_ _(Amendé le 2026-12-16 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 3, validé par le mainteneur le 2026-12-16, avant le code (choix « Nouvelle portée arme » et « Arme du compte + sans arme ») : remplace « à la portée `station` seulement » par « aux portées `station` et `weapon` seulement » dans la phrase ci-dessus sur `club:read` et `club:write`.)_

_(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace le tableau « Rôle | Droits | Portée » : « `admin` | tous | tout » ; « `dayDirector` | tous sauf `station:admin`, `remote:admin` ; gère les baux | la journée » ; « `competitionDirector` | lecture, `competition:write`, `fencers:write`, `referees:write`, `structure:write`, `score:write`, `checkin:write` | orchestration : épreuves désignées dont le poste tient le bail ; saisie : épreuves désignées ; lecture : toutes » ; « `assistant` | lecture, `score:write`, `checkin:write` | écriture : épreuves désignées ; lecture : toutes » ; « `checkIn` | lecture, `checkin:write` | écriture : épreuves désignées ; lecture : toutes » ; « `referee` | lecture, `score:write` | son arène » ; « `public` | `competition:read`, `cards:read` | tout, filtré par `publicDto` ». Jusqu'au lot 2, le code garde `ROLE_RIGHTS` (`roles.ts`), qui exprime ce tableau en droits `AccessRight`, sans `score:correct_finished` (lot 2) ; `dayDirector` y a `club:*` (Mode Club). Test : `stations.test.ts`, « matrice figée jusqu'au lot 2 ».)_ _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code (choix « Lecture limitée aux portées et Club accordable ») : remplace « `dayDirector` n'y a pas `club:*` (fonctions du poste) » par « `dayDirector` y a `club:*` (Mode Club) » ; remplace « lecture : `station` » par « lecture : portées du compte (toutes les épreuves si aucune portée d'épreuve) » aux lignes `competitionDirector`, `assistant` et `checkIn` du tableau.)_

- « Portées du compte » : liste de portées. Liste vide = `station`, toutes les épreuves du poste
  serveur (sa base, journée ou non : précision du mainteneur, 2026-11-30). La liste d'épreuves
  d'un compte existant devient des portées `competition`. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « « Épreuves désignées » :
  liste d'épreuves du compte. Liste vide = toutes les épreuves du poste serveur ».)_
- Le moteur vérifie le droit dans l'adaptateur, avant la validation de l'entrée, comme
  `wsRefusal` aujourd'hui. Un refus rend `permission_denied` (permission absente ou retirée) ou
  `scope_denied` (permission accordée sur une autre portée, à partir du lot 3 de l'ADR-0054).
  L'écran ne vérifie rien. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « Un refus rend `permission_denied`. »)_
- Le rôle `referee` reste le mot de passe par arène existant (question 3 de #1982) : un jeton
  `bp_token_arena{N}` vaut un compte `referee` limité à l'arène `N`. Pas de migration des
  tablettes.

### Comptes : identifiant et mot de passe, hors de la base

- Le poste serveur crée les comptes : identifiant libre et unique (« assistant-1 », « Marc »), mot
  de passe, rôles, portées. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « rôle, épreuves désignées ».)_ Un compte par personne ou par fonction, au choix du DT
  (question 1 de #1982).
- Tous les rôles système sont proposés à la création, à partir des comptes version 2 (lot 4 de
  l'ADR-0054) ; d'ici là, `assistant` seul. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « Première livraison : le
  seul rôle proposé à la création est `assistant`. Les autres rôles de la matrice restent dans le
  domaine et viendront avec le bail (lot 5). »)_
- Mot de passe haché (scrypt, comme `auth.ts`), même exigence de robustesse que les espaces du
  serveur distant (`assertPasswordStrength`), sauf le compte `admin` initial d'un poste en
  `--server`, mêmes limites de tentatives, sauf en `--server` : 5 échecs consécutifs d'un compte depuis une adresse, puis verrou fixe de 15 minutes. _(Amendé le 2026-12-18, [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md) réponse 4, acceptée au merge de la PR #2867 ; amendement de cette phrase validé par le mainteneur le 2026-12-18, après la rédaction du code du lot et avant son push (choix « Oui, amender ADR-0029 », #2776) : remplace « mêmes limites de tentatives » par « mêmes limites de tentatives, sauf en `--server` : 5 échecs consécutifs d'un compte depuis une adresse, puis verrou fixe de 15 minutes ».)_ _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « (`assertPasswordStrength`), mêmes limites de tentatives. »)_ Jamais stocké en clair,
  ni sur le serveur ni sur le client.
- La connexion passe par une route du serveur du mode Client-Serveur (ci-dessous). Elle rend un
  jeton de session (8 h), présenté au handshake de `/api`, sauf au compte marqué
  `mustChangePassword` (`password_change_required`). _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « présenté au handshake de `/api`. »)_ _(Amendé le 2026-11-30 : remplace « La
  connexion passe par une route du serveur distant, comme celle des arènes. »)_ Le jeton est révoqué quand le compte est
  supprimé ou son mot de passe changé ; le client est alors déconnecté. _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : aussi quand son poste est déconnecté par `disconnectStation`. La connexion transmet l'identifiant d'appareil, lié à la session.)_
- Le PIN et le QR à usage unique des comptes sont reportés : à décider avec les rôles de salle (pointage). Le QR à usage unique d'appariement d'un téléphone d'arbitre, sans compte, relève de l'ADR-0113. _(Amendé le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md) : remplace « Le PIN et le QR à usage unique sont reportés : à décider avec les rôles de salle (pointage). »)_
- Les comptes sont une fonction du poste qui héberge le moteur
  ([ADR-0022](0022-fonctions-du-poste-contrat.md)) : fichier `<userData>/station-accounts.json`,
  commandes du contrat en `station:manage_accounts`, servies sur `/api` au seul compte qui la
  détient, sous la règle anti-escalade de l'ADR-0054 (§ 2) ; le poste serveur la détient en local.
  **Aucune migration SQL.** _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « commandes du contrat en `station:admin`, jamais
  servies sur le réseau », à partir du lot 4.)_
- **Sans compte, rien ne change** hors `--server` : pas de fichier ou fichier vide → le poste
  local est `admin`, `/api` n'accepte aucune commande (ADR-0020). En `--server`, le moteur crée le
  compte `admin` / `admin` marqué `mustChangePassword` _(Amendé le 2026-12-14, [ADR-0075](0075-image-raspberry-pi-mot-de-passe-admin.md) : sur l'image Raspberry Pi, un script du paquet crée `admin` avec un mot de passe généré par appareil, et non le moteur ; remplace « compte `admin` / `admin` » pour cette image seulement)_, seule exception à
  `assertPasswordStrength` ; pas de jeton avant le changement ([ADR-0060](0060-mode-serveur-application-web.md)). _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « **Sans compte,
  rien ne change** : pas de fichier ou fichier vide → le poste local est `admin`, `/api` n'accepte
  aucune commande (ADR-0020). ».)_
- Les comptes sont déclarés une seule fois, dans les paramètres de l'application, et valent pour
  toutes les épreuves du poste : l'écran crée par défaut un compte de portée `station`, et propose un sélecteur de portée (épreuves désignées ; arène de l'arbitre, portée `arena`, que le moteur impose au rôle `referee` ; armes du Mode Club, portée `weapon` _(Ajouté le 2026-12-16 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 3, validé par le mainteneur le 2026-12-16, avant le code)_ ; l'écran propose le type de portée sans connaître les rôles, et affiche le refus du moteur) pour la restreindre _(Amendé le 2026-12-15, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) lot 5 : remplace « l'écran crée un compte de portée `station` » ; la portée par défaut ne change pas, le sélecteur est celui que l'ADR-0054 prévoit au lot 5)_. En `--server`, le moteur crée aussi le compte `admin` initial (ci-dessus ; _(Amendé le 2026-12-14, ADR-0075 : remplace « le moteur crée » sur l'image Raspberry Pi, où un script du paquet le crée)_). _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : ajout.)_ Un compte qui porte
  des épreuves (créé avant cet amendement, ou désignées par le sélecteur de portée) les garde, en portées `competition`. _(Amendé le 2026-12-15, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) lot 5 : ajout « ou désignées par le sélecteur de portée »)_ _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace
  « l'écran crée un compte sans épreuves désignées. Un compte qui en porte (créé avant cet
  amendement) les garde. »)_ _(Amendé le 2026-11-30 : remplace « Le mode
  multi-poste s'active à la création du premier compte. » ; le mode s'active désormais par le
  mode serveur, ci-dessous.)_

### Mode Client-Serveur : un serveur, un port

_(Ajouté le 2026-11-30, validé par le mainteneur.)_

- Les postes clients ne passent plus par les serveurs distants des épreuves, mais par un serveur
  unique du poste (`src/main/station/stationServer.ts`) : route de connexion des comptes et
  `/api` (`stationApi.ts`, même adaptateur `wsAdapter.ts`), la route d'appariement des téléphones d'arbitre, et, en `--server` seulement, _(Amendé le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md) : remplace « et, en `--server` seulement, » par « la route d'appariement des téléphones d'arbitre, et, en `--server` seulement, ».)_
  l'application web, sa page `/login` et la route de changement du mot de passe du compte
  initial ([ADR-0060](0060-mode-serveur-application-web.md)) et la route d'envoi des gros fichiers de données
  ([ADR-0110](0110-envoi-http-gros-fichiers-console-web.md)). Les tablettes, écrans et la Vue DT gardent le
  serveur distant de chaque épreuve. _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « rien d'autre ». Amendé le 2026-12-24, [ADR-0110](0110-envoi-http-gros-fichiers-console-web.md) : remplace « et la route de changement du mot de passe du compte initial ([ADR-0060](0060-mode-serveur-application-web.md)). » (ajout de la route d'envoi des gros fichiers de données).)_
- Désactivé par défaut. Il s'active dans **Paramètres → Mode Client-Serveur**, section placée
  entre « Salles et pistes » et « Système », avec les comptes des postes clients, ou pour une
  exécution par `--server`. Le volet
  « Postes clients » de la saisie distante (mode expert) disparaît. _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « avec les comptes des
  postes clients. Le volet ».)_
- Un seul port pour toutes les épreuves : 8065 par défaut, ou le premier port libre suivant
  s'il est pris (sondage de `portProbe.ts`, ports des serveurs distants réservés). HTTPS par
  défaut, avec le certificat du poste (`certManager.ts`) ; HTTP reste permis hors `--server` avec
  l'avertissement du poste client ; en `--server`, HTTP seulement sur la boucle locale, avec le lot de code de [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md). _(Amendé le 2026-12-15, [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md) : remplace « HTTP reste permis avec l'avertissement du poste client »)_
- Réglages du poste (`<userData>/station-server.json` : activé, port, HTTPS), appliqués au
  démarrage de l'application, sauf en `--server`, qui suit la ligne de commande sans écrire le
  fichier. Opérations du contrat en `station:admin` : `getStationServerStatus`, servie au rôle
  `admin` en `--server` seulement ; `updateStationServerSettings`, jamais servie sur le réseau
  ([ADR-0060](0060-mode-serveur-application-web.md)). _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « appliqués au démarrage de l'application. Opérations du contrat en
  `station:admin`, jamais servies sur le réseau : `getStationServerStatus`,
  `updateStationServerSettings`. ».)_
- L'adresse du serveur s'affiche dans les paramètres ; l'empreinte SHA-256 du certificat s'affiche
  en infobulle de cette adresse.
- Ce serveur n'a pas le filtre `publicDto.ts` : les comptes reçoivent les données complètes. Il sert aussi les téléphones d'arbitre appariés, sans compte : leur seul agenda, noms selon le réglage RGPD, sans licence ni date de naissance. _(Amendé le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md) : remplace « il ne sert que des comptes, qui reçoivent les données complètes. »)_ Le serveur distant d'une épreuve filtre tous ses paquets, sans exception.
- Désactiver le mode serveur ferme toutes les connexions des postes clients.

### Poste client : le même logiciel, branché sur `/api`

- Au démarrage, l'application propose « Se connecter à un serveur » : URL, identifiant, mot de
  passe. Sans connexion, elle reste un poste seul, comme aujourd'hui.
- En mode client, l'écran garde `IpcClient` : mêmes écrans, toute l'épreuve. Le processus
  principal relaie au `/api` du serveur ([ADR-0020](0020-transport-websocket-contrat.md)) chaque
  opération d'épreuve, et exécute en local les fonctions du poste (réglages, thèmes, connexion
  elle-même) ; la gestion des comptes (`station:manage_accounts`) est relayée au serveur, à partir
  du lot 4 de l'ADR-0054 (d'ici là, locale). _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace
  « les fonctions du poste (`STATION_PERMISSIONS` : réglages, thèmes, comptes, connexion
  elle-même) ».)_ Règle unique, testée : `relayed()` de
  `ipcAdapter.ts`. Les services du poste restent locaux : impression, PDF, dialogues
  ([ADR-0021](0021-services-plateforme.md), [ADR-0030](0030-services-de-bureau.md)). Choix du
  mainteneur, 2026-11-30 : le socket (`socket.io-client`), le jeton et la vérification du
  certificat restent dans le main ; la CSP de l'écran ne s'ouvre pas au réseau.
- Opérations du poste (`contractClient.ts`, `station:admin`, jamais relayées) :
  `getServerCertificate`, `connectServer`, `disconnectServer`, `getClientConnection`,
  `onClientConnection`. Connexion ou déconnexion : l'écran se recharge sur sa nouvelle source.
- `/api` sert alors, en lecture, les épreuves de la portée du compte seulement, et accepte, sur les épreuves de
  la portée du compte, les opérations que ses permissions effectives permettent (union de ses
  rôles et de ses attributions, moins ses retraits). Le droit est contrôlé par le moteur du serveur
  (`decideAccess`), jamais par l'écran : l'écran ne connaît pas les rôles, le serveur refuse ce
  qu'il ne permet pas (`permission_denied`, `scope_denied` ou `lease_required`). `getRefereeAgenda` et `onRefereeAgenda` exigent en plus le jeton d'un téléphone d'arbitre et sont refusées à un compte. _(Amendé le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md) : ajout)_ _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace
  « les opérations que son rôle permet », « l'écran ne connaît pas le rôle » et « (`permission_denied` ou `lease_required`) ».)_ _(Amendé le 2026-12-15, validé par le mainteneur le même jour, avant le code : remplace « `/api` sert alors toutes les épreuves du poste serveur en lecture ». Un compte du réseau ne voit que les épreuves de ses portées : liste, lectures et avis. Il les voit toutes si l'une de ses permissions d'écriture porte sur la portée `station`, si l'une de ses portées n'est ni `station`, ni `competition`, ni `weapon` (arène), ou si aucune de ses permissions ne s'accorde à une épreuve (rôle `public`, lecture seule ; rôle `clubManager`, Mode Club seul, même avec une portée d'épreuve). Le moteur filtre ; l'écran n'affiche que ce qu'il reçoit ; un compte qui demande une épreuve qu'il ne voit pas reçoit `scope_denied`, de même que pour une lecture par identifiant d'entité sans épreuve (`getMatchTimeline`, `getPoolSignatures`, `getFencerStats`, `getFencerHistory`, `getMatchCards`, `getCardsByMatchIds`, `getTableauSignatures`) ou pour le classement de la saison (`getSeasonRanking`, épreuves versées sans épreuve dans l'entrée).)_ _(Amendé le 2026-12-16 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 3, validé par le mainteneur le 2026-12-16, avant le code (choix « Nouvelle portée arme » et « Arme du compte + sans arme ») : remplace « ni `station` ni `competition` (arène) » par « ni `station`, ni `competition`, ni `weapon` (arène) » ; les portées `weapon` d'un compte ne limitent pas les épreuves qu'il voit (elles ne lui donnent aucun droit d'épreuve) ; elles limitent les données du Mode Club à leurs armes.)_ _(Amendé le 2026-12-16 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), rôle « Gestionnaire de club » validé par le mainteneur le même jour, avant le code : remplace « ou s'il n'a aucune portée d'épreuve (rôle `public`, lecture seule) » par « ou si aucune de ses permissions ne s'accorde à une épreuve (rôle `public`, lecture seule ; rôle `clubManager`, Mode Club seul, même avec une portée d'épreuve) ».)_
- Bandeau : en mode client, le bandeau de l'application prend une couleur propre (jeton de thème
  `--banner-client`, clair et sombre) et affiche « Client · `<identifiant>` @ `<serveur>` ». Une coupure s'y affiche aussi, avec la reconnexion automatique du socket ; ses abonnements
  sont rouverts. Session fermée par le serveur : retour au poste seul, annoncé.
- Sécurité du lien :
  - HTTPS par défaut. Le certificat du serveur est celui de `certManager.ts`, auto-signé.
  - HTTP reste permis hors `--server` pour un réseau de salle de confiance, après un avertissement explicite à
    chaque connexion : mot de passe et données de l'épreuve circulent en clair. Le bandeau du mode
    client le signale tant que la connexion dure. Pas d'avertissement sur la boucle locale. _(Amendé le 2026-12-15, [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md) : remplace « HTTP reste permis pour un réseau de salle de confiance » par « HTTP reste permis hors `--server` pour un réseau de salle de confiance » ; en `--server`, HTTP seulement sur la boucle locale, avec le lot de code de ADR-0080.)_
  - Le poste serveur affiche l'empreinte SHA-256 de son certificat (infobulle de l'adresse du
    mode serveur, dans les paramètres ; QR « Rejoindre la salle »). À la première connexion, le
    client la montre et demande de la confirmer, sauf si elle est lue dans ce QR et égale à celle
    du certificat servi (le QR vaut confirmation ; différente : `certificate_mismatch`), puis la
    retient pour cette URL. _(Amendé le 2026-12-24, validé par le mainteneur avant le code (#2460) :
    remplace « À la première connexion, le client la montre et demande de la confirmer » et
    « infobulle de l'adresse du mode serveur, dans les paramètres » sans le QR.)_ Une empreinte différente ensuite → connexion
    refusée, avec un message clair (`certificate_mismatch`). Épinglage : le certificat est
    l'unique autorité acceptée (`ca`) et `checkServerIdentity` compare l'empreinte, pour la
    connexion comme pour le socket. _(Amendé le 2026-11-30 : remplace « Le poste serveur affiche
    l'empreinte SHA-256 de son certificat (carte « Postes clients »). »)_
  - Le client retient l'URL et l'empreinte (`<userData>/client-connection.json`), jamais le mot
    de passe. Le jeton reste en mémoire du processus principal, jamais dans l'écran. _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : le client retient aussi son identifiant d'appareil (UUID).)_
- Le filtre `publicDto.ts` ne s'applique pas à un compte connecté : un assistant voit l'épreuve
  comme le poste serveur (noms, licence, date de naissance), sinon il ne pourrait pas la saisir ni
  pointer. Amendement de l'[ADR-0020](0020-transport-websocket-contrat.md), validé par le
  mainteneur le 2026-11-30. Les espaces publics (Vue DT sans
  compte, écrans, kiosque) restent filtrés.

### Bail par épreuve : en mémoire, dans le moteur

- Règle pure : `src/shared/domain/stations/lease.ts`. Heure injectée.
- États : `free`, `held`, `orphaned`. Battement attendu toutes les 20 s
  (`LEASE_HEARTBEAT_MS`) ; `orphaned` après 60 s sans battement (`LEASE_ORPHAN_MS`), sauf le bail du poste `local`, qui ne bat pas. _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : remplace « `orphaned` après 60 s sans battement (`LEASE_ORPHAN_MS`). »)_
- Prendre : permis si l'épreuve est libre, ou si le bail (même orphelin) est déjà au même titulaire. _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : remplace « au même poste. »)_
  Une épreuve `held` ou `orphaned` chez un autre poste est refusée (`lease_held`). _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : le titulaire est le couple (compte, appareil), pas l'appareil seul ; prendre exige une permission d'orchestration sur l'épreuve, renouveler et rendre être le titulaire ; ces opérations sont exemptées de l'exigence de bail.)_
- Transférer : un compte qui gère les baux à la portée `station` (limité à des épreuves : pour elles seules), quel que soit l'état, vers un poste connecté qui a la permission d'orchestration, ou `local`. _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : remplace « Transférer : `dayDirector` ou `admin` seulement, quel que soit l'état. »)_ L'ancien poste perd
  l'orchestration à son prochain appel ; il garde la saisie que ses permissions effectives
  permettent. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « la saisie que son rôle permet ».)_
- Rendre : le titulaire du bail seulement. _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : remplace « Rendre : le poste qui tient le bail seulement. »)_
- Les commandes d'orchestration exigent le bail du poste appelant : permissions `pools:*`,
  `tableau:*`, `ranking:adjust`, `competition:create`, `competition:rename`, `competition:delete`, `formula:edit`, `referees:*` sur une
  épreuve. Sinon `lease_required`. _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : le poste `local` orchestre sans bail une épreuve libre.)_ _(Amendé le 2026-12-15, validé par le mainteneur le même jour : remplace « `formula:edit`, `fencers:*`, `referees:*` sur une épreuve » par « `formula:edit`, `referees:*` sur une épreuve » ; l'inscription des tireurs est une saisie, voir ci-dessous.)_ _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « droits `structure:write`,
  `competition:write`, `fencers:write`, `referees:write` » ; anciens noms jusqu'au lot 3.)_
- Les saisies (`score:write_*`, `score:dry_run`, `checkin:write`, `fencers:*`) ne demandent pas de bail. _(Amendé le 2026-12-15, validé par le mainteneur le même jour : remplace « (`score:write_*`, `score:dry_run`, `checkin:write`) » par « (`score:write_*`, `score:dry_run`, `checkin:write`, `fencers:*`) » ; plusieurs postes inscrivent des tireurs en parallèle sur la même épreuve, le moteur sérialisant chaque commande dans sa transaction, ADR-0005 ; remplace « `fencers:*` » dans la liste des commandes d'orchestration. Le bail reste exigé pour `pools:*`, `tableau:*`, `ranking:adjust`, `competition:*`, `formula:edit`, `referees:*`.)_ _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace
  « (`score:write`, `checkin:write`) ».)_ Plusieurs postes
  saisissent en même temps sur la même épreuve : un poste tient le bail et orchestre, les autres
  (`assistant`, ou `competitionDirector` sans le bail) saisissent les feuilles de poule en
  parallèle. Chaque poste relit l'état sur les signaux du moteur.
- Une saisie n'envoie pas `expectedRevision` : la révision attendue est celle du journal de
  l'épreuve ([ADR-0006](0006-expected-revision.md)), et deux saisies de matchs différents se
  refuseraient l'une l'autre. Deux saisies d'un même match en cours : la dernière l'emporte, comme aujourd'hui entre l'écran et
  une tablette ; le journal garde les deux, avec leur auteur. Une saisie sur un match déjà terminé
  est une correction : à partir du lot 2 de l'ADR-0054, elle exige `score:correct_finished`, quel
  que soit le chemin (`/api`, écran, tablette ou appareil de piste, rôle `referee`), et le moteur
  la refuse sinon ; la première fin de match fait foi. Jusque-là, la dernière saisie l'emporte
  aussi sur un match terminé. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « Deux saisies du même match : la dernière
  l'emporte » ; réponse 7 du mainteneur.)_
- Pour un poste qui n'a pas le bail d'une épreuve, « lecture seule » ne désigne que
  l'orchestration de cette épreuve, jamais la saisie que ses permissions effectives permettent.
  _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « la saisie que son rôle permet ».)_
- `admin` et `dayDirector` ne passent pas outre le bail : ils le transfèrent d'abord. Un seul
  poste orchestre une épreuve à un instant donné.
- Le bail vit en mémoire du moteur, jamais en base : un redémarrage du moteur rend toutes les
  épreuves libres. Le journal et `expectedRevision` ([ADR-0006](0006-expected-revision.md))
  protègent déjà les commandes d'orchestration contre deux écritures croisées ; les saisies, qui n'envoient pas de révision, suivent la règle de la dernière saisie ci-dessus,
  limitée aux matchs en cours à partir du lot 2. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : ajout de la limite.)_
- Le poste `local`, reconnu à son transport (IPC, agent MCP, sans fenêtre), jamais à un identifiant reçu, orchestre toute épreuve libre ; il est refusé dès qu'un poste tient le bail et la reprend par transfert. Sans compte, rien ne change. _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : remplace « En mode poste seul, le poste local tient implicitement le bail de toutes les épreuves. »)_

### Opérations du contrat (nommage [ADR-0008](0008-nommage-contrat.md))

- `takeCompetitionLease`, `renewCompetitionLease`, `releaseCompetitionLease`,
  `transferCompetitionLease` (`competitionId`, `stationId`) ;
- `listStations` (appareil, compte, rôles, baux, dernier contact) et `onStations` ; _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : détail réservé aux gestionnaires de baux ; les autres comptes reçoivent l'état du bail et le login du titulaire des épreuves qu'ils voient. Opération ajoutée : `disconnectStation { stationId }`, qui révoque les sessions du poste et libère ses baux ; un `admin` n'est déconnecté que par un `admin`, `local` jamais.)_ _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace
  « compte, rôle, baux » ; un seul rôle jusqu'au lot 4.)_
- `createStationAccount` (`login`, `password`, rôles, portées), `updateStationAccount`,
  `deleteStationAccount`, `listStationAccounts` — en `station:manage_accounts` (en `station:admin`, local, jusqu'au lot 4 de l'ADR-0054).
  `createStationInvite` (QR) est reporté avec le PIN.
- `listRoles`, `createRole`, `updateRole`, `deleteRole`, `grantStationAccount`,
  `revokeStationAccount` en `station:manage_accounts`, servies sur `/api` comme les comptes ;
  `listPermissions` (catalogue) et `listStationAudit` (journal de sécurité) en `station:admin`,
  jamais servies sur le réseau, sauf au rôle `admin` d'un poste en `--server`. _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace
  « jamais servies sur le réseau ».)_
  _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « `createStationAccount` (`login`, `password`, `role`, `competitionIds`),
  `updateStationAccount`, `deleteStationAccount`, `listStationAccounts` — en `station:admin`. » ;
  ajout des opérations de rôles et d'attributions.)_
- Codes d'erreur ajoutés au catalogue ([ADR-0009](0009-codes-erreur.md)) : `lease_required`
  (catégorie `conflict`), `invalid_credentials` (catégorie `permission`), `scope_denied`
  (catégorie `permission` : droit accordé sur une autre portée) ; `lease_held` (`conflict`) entre
  avec la prise du bail (#2456). _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : ajout de `scope_denied`.)_

### Journal

- `author` = identifiant technique du compte (`id`, UUID, pas son identifiant de connexion ni
  son nom), `source` = `station` pour un poste distant (Electron client ou
  navigateur), `tablet` inchangé pour les arènes. Identifiants seulement, pas de nom
  ([ADR-0007](0007-format-evenement.md)). L'appareil est l'identifiant de session du poste,
  ajouté à `author` (`<id du compte>@<session>`). _(Amendé le 2026-12-25, [ADR-0120](0120-bail-postes-connectes.md), choix validés par le mainteneur le 2026-12-25, avant le code (« valide les quatre choix et merge la PR #3020 ») : vrai pour le journal ; le titulaire d'un bail est, lui, le couple (compte, identifiant d'appareil).)_ **Pas de nouvelle colonne.** La source `station`
  entre à l'[ADR-0007](0007-format-evenement.md) (amendée le 2026-11-30).
- Les refus d'accès et les changements de comptes, rôles et attributions ne sont pas des faits de
  l'épreuve : ils vont au journal de sécurité du poste (`<userData>/station-audit.log`, conservé
  12 mois), décrit à l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 8. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : ajout du renvoi.)_

### Serveur headless

- `--headless` reste le seul mode sans fenêtre. Le même binaire sert de poste et de serveur : le
  mode Client-Serveur (ci-dessus) s'active aussi sur un poste avec fenêtre. _(Amendé le
  2026-11-30 : remplace « `--headless` reste le seul mode serveur. Le même binaire sert de poste
  et de serveur. »)_
- `--server` implique `--headless` et allume le serveur du poste pour l'exécution, avec
  l'application web. _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : ajout.)_
- Image Docker `bpm-escrime-server` (`docker/Dockerfile`) : Electron avec `--ozone-platform=headless` (ligne de commande), base dans un volume monté sur `<userData>`. Paquet `deb` arm64 avec un service systemd pour le Raspberry Pi (#2457). _(Amendé le 2026-12-14, [ADR-0060](0060-mode-serveur-application-web.md) lot 7 : remplace « Image Docker `bellepoule-modern-server` : Electron sous `xvfb-run`, base dans un volume monté sur `<userData>`. » ; nom de l'image changé.)_

### Annonce mDNS

- Le serveur du mode Client-Serveur en marche est annoncé `_bpm-escrime._tcp` sur le réseau de la
  salle (`src/main/mdns/lanAnnouncer.ts`, `bonjour-service`), retiré à son arrêt. Les serveurs
  distants des épreuves et celui de l'entraînement ne sont pas annoncés. _(Amendé le 2026-11-30 :
  remplace « Chaque serveur distant d'épreuve en marche est annoncé `_bpm-escrime._tcp` sur le
  réseau de la salle (`src/main/mdns/lanAnnouncer.ts`, `bonjour-service`), retiré à son arrêt. Le
  serveur d'entraînement n'est pas annoncé. »)_
- L'annonce ne porte que le nom de la machine, le port et le protocole (`txt` : `proto`, `v`) :
  ni épreuve, ni tireur, ni compte.
- Le poste client la découvre (`listLanServers`, `station:admin`, local) dans la fenêtre de
  connexion. Un poste trouvé remplit l'adresse ; la suite ne change pas : empreinte du
  certificat confirmée, compte, mot de passe. L'annonce ne vaut pas confiance.
- Multicast bloqué : ni annonce ni découverte, sans erreur ; la saisie de l'adresse reste possible.
- QR « Rejoindre la salle » (#2460) : permanent, affiché et imprimable par le poste serveur en
  HTTPS. Contenu : `https://hôte:port/#bpm-join=<empreinte SHA-256>`, jamais de mot de passe ni de
  jeton. Le poste client le lit (caméra ou image) : adresse remplie et empreinte comparée au
  certificat servi (voir « Sécurité du lien »). Un téléphone n'ouvre la page du serveur qu'en
  `--server` (ADR-0060).
  _(Amendé le 2026-12-24, validé par le mainteneur avant le code : remplace « Le QR « Rejoindre la
  salle » est reporté (précision du mainteneur, 2026-11-30 : lot 6 réduit au mDNS). ».)_
  _(Précision « un téléphone… qu'en `--server` » validée le 2026-12-24, après la rédaction du code
  et avant le push.)_
- Pas de bascule automatique vers un second moteur (question 2 de #1982) : reprise manuelle depuis
  une sauvegarde.

## Conséquences

Ordre de livraison (PR séparées, en draft, revue du mainteneur) :

1. Cette ADR, et le domaine pur `stations/` (`roles.ts`, `lease.ts`) avec ses tests.
2. Découpage des droits dans le contrat, `Permission = AccessRight`, test de nommage.
3. Comptes `assistant` à identifiant et mot de passe, route de connexion, jeton ; contrôle des
   droits dans `wsAdapter.ts` à partir du rôle ; `/api` sert, en lecture comme en écriture, les épreuves de la portée du compte seulement, _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), choix « Lecture limitée aux portées » validé par le mainteneur le même jour, avant le code : remplace « `/api` sert toutes les épreuves du poste serveur en lecture et la portée du compte en écriture » par « `/api` sert, en lecture comme en écriture, les épreuves de la portée du compte seulement ».)_
   plus seulement celle du serveur distant, sans filtre `publicDto` pour un compte connecté.
   Mise à jour de `docs/SECURITE_SAISIE_DISTANTE.md`. Aucun bail ne se prend encore :
   `decideAccess` refuse l'orchestration à tout poste distant (`lease_required`), et le poste
   local, qui tient implicitement le bail, reste seul à orchestrer.
4. Electron en mode client : écran de connexion, relais du processus principal, empreinte du
   certificat, bandeau du mode client, changement du mot de passe d'un compte. Test d'écran
   (`e2e/electron/client-station.spec.ts`, deux applications réelles, HTTPS) : un poste client
   saisit un score de poule, le poste serveur le voit ; test d'intégration HTTP et HTTPS
   (`clientConnection.test.ts`). Ce lot livre la saisie des poules d'une même épreuve sur deux PC.
5. Bail dans le moteur, battement, transfert, rôles `competitionDirector` et `dayDirector`,
   écran « Postes connectés » : sorti dans #2456.
6. Annonce mDNS et découverte par le poste client.
7. Docker, paquet Raspberry Pi (systemd), `docs/JOURNEE_MULTI_EPREUVES.md` : sorti dans #2457.
8. _(Ajouté le 2026-11-30.)_ Mode Client-Serveur : serveur unique du poste (port 8065, HTTPS),
   section des paramètres, comptes pour toutes les épreuves, annonce mDNS de ce seul serveur.
   Tests : `stationServer.test.ts` (réglages, port libre suivant, empreinte, comptes, données
   complètes), `ClientServerSettingsSection.test.tsx`, `client-station.spec.ts`.

Points de vigilance :

- Ouvrir l'écriture sur `/api` multiplie la surface d'attaque : chaque commande refusée sans
  rôle doit l'être avant la validation de l'entrée, et testée.
- Les tablettes et appareils de piste gardent leurs chemins actuels (`recordScore` par
  `scoreCommand.ts`) : pas de bail, permissions `score:write_*`. _(Amendé le 2026-12-07, [ADR-0054](0054-amendement-0029-rbac-granulaire.md) : remplace « droit
  `score:write` ».)_
- Le poste client n'a pas d'autre chemin de données que le contrat : le cliquet `ipcChannels`
  et `lint:errors` (ADR-0030) le garantissent déjà ; un écran qui contournerait `BpmClient`
  écrirait dans la base locale.
- Interdit : contrôler un droit dans l'écran ; stocker un mot de passe en clair ou sur le client ;
  se connecter en HTTP sans avertissement hors de la boucle locale ; servir les données complètes
  à un socket sans compte ; écrire le bail en base.

## Alternatives écartées

- **Garder les droits actuels et vérifier le nom de l'opération par rôle** : la règle quitterait
  le contrat ; chaque nouvelle commande demanderait une liste à part.
- **Comptes nominatifs obligatoires** : trop lent à créer le jour J ; l'identifiant est libre.
- **PIN à 6 chiffres comme seule connexion** : trop faible pour un accès qui écrit sur toute
  l'épreuve ; reporté pour les rôles de salle.
- **Pages distantes dédiées (`pool.html`, arènes) pour la saisie déportée** : une page par usage,
  pas l'épreuve entière ; le poste client réutilise les écrans existants.
- **Accepter tout certificat auto-signé sans confirmation** : un poste du réseau pourrait se faire
  passer pour le serveur et recevoir le mot de passe.
- **Comptes et baux en base SQL** : migration de schéma pour des données du poste et de la
  journée, pas de l'épreuve ; le bail est éphémère par nature.
- **Bail persistant** : après une panne du moteur, des baux fantômes bloqueraient les épreuves.
- **Passe-droit du DT général sans transfert** : deux postes orchestreraient la même épreuve.
- **Bascule automatique vers un moteur de secours** : réplication du journal, élection ; coût
  sans rapport avec un jour de compétition de club.
