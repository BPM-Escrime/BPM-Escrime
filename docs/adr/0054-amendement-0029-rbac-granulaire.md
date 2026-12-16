# ADR-0054 — Amendement de l'ADR-0029 : permissions granulaires, rôles personnalisés et portées

- **Statut** : Acceptée (2026-12-07, par le mainteneur ; réponses aux questions ouvertes ci-dessous). Amendée le 2026-12-15 (Mode Club accordable : `club:*` sort des permissions jamais accordables, § 1 ; lecture limitée aux portées, ADR-0029 ; validé par le mainteneur le même jour, avant le code). Amendée le 2026-12-15 par l'[ADR-0029](0029-multi-poste-roles-bail.md) (inscription des tireurs hors bail : `fencers:*` n'est plus une permission d'orchestration, § 2 et § 3 ; validé par le mainteneur le même jour, avant le code). Amendée le 2026-12-14 (groupe OU au § 5, validé par le mainteneur le 2026-12-15 ; voir la note au § 5) et le 2026-12-15 (étape (1) de l'ordre du § 5 : retrait par permission du même groupe, décision du mainteneur ; droit de `recordPrint` : [ADR-0064](0064-suivi-des-impressions.md)). Amendement de l'[ADR-0029](0029-multi-poste-roles-bail.md), réécrite sur place le même jour ; amendée le 2026-12-08 par l'[ADR-0060](0060-mode-serveur-application-web.md) (le rôle système `admin` porte les fonctions du poste sur le réseau en `--server` ; jamais accordables à un rôle personnalisé ni par attribution ; principe validé par le mainteneur le 2026-12-08, accepté au merge de la PR de l'ADR-0060 ; prend effet avec le lot de l'ADR-0060 qui le livre)
- **Date** : 2026-12-01
- **Tickets** : #2526 (RBAC granulaire), #1982, épique #1978
- **Amende** : ADR-0029, sections « Droits », « Rôles », « Comptes », « Opérations du contrat » ; dans les sections « Poste client », « Bail » et « Journal », les seuls noms de droits, les codes de refus, le relais de la gestion des comptes et le renvoi au journal de sécurité ; « Conséquences » (noms des droits). Le fond du bail, du mode Client-Serveur, du journal de l'épreuve et de l'annonce mDNS ne change pas. ADR-0022 : exception pour `station:manage_accounts`, servie sur le réseau et, depuis le 2026-12-15, pour `club:read` et `club:write`, servies sur le réseau au compte qui les détient (ADR-0022, 0051, 0060).

## Contexte

L'ADR-0029 a livré un contrôle d'accès en trois niveaux : 12 droits (`AccessRight`, `src/shared/domain/stations/roles.ts`), 7 rôles fixes (`ROLE_RIGHTS`), une portée limitée à une liste d'épreuves et, pour `referee`, à une arène. Le rôle `assistant` est le seul proposé à la création de compte.

Faits, à la date de l'ADR :

- `decideAccess` (`roles.ts`) applique : droit du rôle, puis portée (`inScope` sur `competitionIds`), puis bail (`holdsLease`) pour les droits d'orchestration. Il n'existe ni droit explicite par compte, ni retrait, ni portée par piste, phase, tour ou poule.
- `fencers:write` couvre création, modification, suppression de tireurs. `competition:write` couvre une cinquantaine de commandes de nature différente (formule, poules, tableau, réglages). La granularité demandée dans #2526 ne peut pas être obtenue sans découper ces droits.
- Les comptes sont stockés dans `<userData>/station-accounts.json` (ADR-0029, aucune migration SQL). Leur forme est `StationAccount` : `id`, `role`, `competitionIds`, `arena?`.
- `wsAdapter.ts` refuse avant validation (`permission_denied`) : le point de contrôle existe, seule la règle est trop grossière.
- Le journal (`author` = `<id du compte>@<session>`, ADR-0007) enregistre l'auteur d'un fait. Un refus n'est pas un fait de l'épreuve et n'y est pas écrit (ADR-0005).
- Le champ `permission` de chaque opération du contrat (`src/shared/api/contract.ts`) porte un seul droit.

Le besoin : pouvoir dire « ce compte saisit les scores de la piste 3 et pointe les tireurs, sans modifier la formule », « ce compte lit tout et ne corrige pas un match terminé », et pouvoir le faire sans créer un nouveau rôle en code à chaque demande.

La décision principale de l'ADR-0029 tient : la règle est pure, dans `src/shared/domain/stations/`, vérifiée par le moteur dans l'adaptateur, jamais par l'écran. Cet amendement la précise ; il ne la renverse pas. Il reste donc un amendement sur place de l'ADR-0029 au sens de l'[ADR-0001](0001-processus-adr.md) ; cette ADR en porte le détail et la liste des phrases à réécrire.

## Décision

### 1. Catalogue de permissions

- On remplace l'énumération fermée `AccessRight` par un **catalogue** dans `src/shared/domain/stations/permissions.ts`. Une permission a un identifiant `domaine:action` stable, une catégorie de risque (`read`, `write`, `destructive`, `admin`) et la liste des types de portée qu'elle accepte.
- Le catalogue initial découpe les 12 droits actuels. Le tableau de correspondance est écrit ici, et fixe ce qui est accordé aux rôles système :

| Droit actuel (ADR-0029)         | Permissions du catalogue                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `competition:read`              | `competition:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `cards:read`                    | `cards:read`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `competition:write`             | `competition:create`, `competition:rename`, `competition:delete`, `formula:edit`, `pools:draw`, `pools:edit_order`, `pools:close`, `tableau:generate`, `tableau:edit_seeding`, `tableau:close_round`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `structure:write`               | `pools:*`, `tableau:*`, `ranking:adjust` (les commandes listées à l'ADR-0029 gardent leur classement)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `fencers:write`                 | `fencers:create`, `fencers:update`, `fencers:delete`, `fencers:withdraw`, `fencers:reinstate`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `checkin:write`                 | `checkin:write`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `score:write`                   | `score:write_pool`, `score:write_tableau`, `score:write_team`, `score:write_sabre_laser`, `score:dry_run`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `score:correct_finished`        | nouvelle permission, absente de tout rôle système sauf `admin` et `dayDirector`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `referees:write`                | `referees:write`, `referees:assign`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `station:admin`, `remote:admin` | inchangés ; restent des fonctions du poste (ADR-0022), détenues par le poste local (rôle `admin` du poste) et, en `--server`, par le rôle système `admin` d'un compte du réseau, hors opérations refusées par l'ADR-0060 (dossiers, réglage du serveur du poste, poste client) ; jamais accordables par un rôle personnalisé ou une attribution _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « détenues par le seul poste local (rôle `admin` du poste), jamais accordables à un compte du réseau ».)_                                                                                                                                                                                                                                                                                                                                                         |
| `club:read`, `club:write`       | Mode Club ; portée `station` seulement. Portées par `admin` et `dayDirector`, accordables à un rôle personnalisé et par attribution, servies sur `/api` au compte qui les détient. Les fichiers de données du Club (photos `importClubPhotos`, sauvegardes `.bpclub` `getClubBackupFile` et `importClubBackup`, `getSpreadsheetFile`) et les opérations qui touchent un dossier du poste (synchronisation `getClubSyncStatus`, `enableClubSync`, `disableClubSync`, `syncClubNow`, `resolveClubSyncConflict` ; sauvegardes `listClubBackups`, `createClubBackup`, `restoreClubBackup`) restent des fonctions du poste : poste local, et rôle `admin` en `--server` seulement (ADR-0021). _(Amendé le 2026-12-15 par choix du mainteneur « Club accordable, granulaire », validé par le mainteneur le même jour, avant le code : remplace « `club:read`, `club:write`, `station:admin`, `remote:admin` | inchangés ; restent des fonctions du poste […] jamais accordables par un rôle personnalisé ou une attribution » pour `club:*`.)_ |
| (aucun)                         | `station:manage_accounts` : nouvelle permission, seule permission `station:*` accordable à un compte par un rôle personnalisé ou une attribution _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « seule permission `station:*` accordable à un compte ».)_ ; dans les rôles système, accordée au seul `admin` (pas d'élargissement des autres rôles)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

- Les noms exposés au contrat suivent l'[ADR-0008](0008-nommage-contrat.md) ; la correspondance entre l'ancien nom et le nouveau est écrite dans le contrat, pas dans l'écran.

### 2. Rôles système et rôles personnalisés

- Les 7 rôles de l'ADR-0029 restent des **rôles système**, non modifiables. Leur contenu, en permissions du catalogue, est fixé par la table du § 1. Un test de non-régression vérifie, pour chaque rôle, que `decideAccess` rend les mêmes décisions qu'avec `ROLE_RIGHTS` avant l'amendement, à trois exceptions : celle du § 1, la correction d'un match terminé (`score:correct_finished`), n'est plus accordée qu'à `admin` et `dayDirector` ; l'inscription des tireurs (`fencers:*`), qui ne demande plus de bail ; et le Mode Club (`club:read`, `club:write`), que `dayDirector` porte désormais. Le test liste ces trois exceptions ; il ne vérifie pas le contraire. _(Amendé le 2026-12-15 par l'[ADR-0029](0029-multi-poste-roles-bail.md), validé par le mainteneur le même jour : remplace « à une seule exception, écrite au § 1 : la correction d'un match terminé (`score:correct_finished`) n'est plus accordée qu'à `admin` et `dayDirector`. Le test liste cette exception » par le texte ci-dessus ; amendé le 2026-12-15 : remplace « à deux exceptions : celle du § 1 […] et l'inscription des tireurs (`fencers:*`), qui ne demande plus de bail. Le test liste ces deux exceptions » par le texte ci-dessus, avec le Mode Club.)_
- Un **rôle personnalisé** a un nom, une description et un ensemble de permissions. Il est créé, modifié et supprimé par un compte qui détient `station:manage_accounts`. Il est stocké dans `station-accounts.json` avec les comptes ; pas de table SQL.
- **Règle anti-escalade** : un compte ne peut créer, modifier ou attribuer qu'un ensemble de permissions inclus dans le sien, portées comprises. Il ne peut ni modifier, ni supprimer, ni changer le mot de passe d'un compte dont les permissions ne sont pas incluses dans les siennes. Le moteur le vérifie à l'écriture ; l'écran ne fait qu'afficher les cases disponibles.
- Un compte porte **une liste de rôles** (système ou personnalisés). Ses permissions effectives sont l'union de ses rôles, plus ses attributions directes (§ 4).

### 3. Portée

- `StationAccount.competitionIds` et `StationAccount.arena` sont remplacés par une liste de **portées** : `{ type, id }` avec `type` ∈ `station`, `competition`, `phase`, `pool`, `tableau_round`, `piste`, `arena`, `match`. La liste vide désigne `station`, comme aujourd'hui.
- Une portée large couvre les plus étroites : `station` ⊃ `competition` ⊃ `phase` ⊃ `pool` / `tableau_round` ; `piste` et `arena` ne sont couvertes que par `station` ou par elles-mêmes.
- Chaque permission n'est accordée que sur les types de portée déclarés dans le catalogue. Une permission accordée sur une portée qu'elle n'accepte pas est refusée à l'écriture de la configuration.
- Le bail (`holdsLease`) reste une condition **en plus** de la portée, pour les permissions d'orchestration (`pools:*`, `tableau:*`, `competition:create`, `referees:write`…) _(Amendé le 2026-12-15 par l'[ADR-0029](0029-multi-poste-roles-bail.md), validé par le mainteneur le même jour : remplace « `referees:write`, `fencers:create`… » par « `referees:write`… » ; `fencers:*` sort des permissions d'orchestration, l'inscription des tireurs est une saisie sans bail)_. Il n'est pas remplacé par une portée.

### 4. Attributions directes

- Un compte peut recevoir une **permission supplémentaire** ou un **retrait explicite**, en plus de ses rôles, chacun sur une portée.
- Un retrait explicite l'emporte sur tout rôle et toute attribution, sur la portée où il s'applique. Un compte « assistant sans `checkin:write` » s'écrit donc comme un retrait, pas comme la suppression du rôle.
- Chaque attribution porte la date et l'identifiant du compte qui l'a faite.

### 5. Décision d'accès

- `decideAccess` reste une fonction pure, sans React, Electron, Node, base ni horloge (ADR-0002, heure injectée).
- Ordre : (1) retrait explicite d'une permission couvrant la cible, sans autre permission du même groupe OU accordée qui la couvre → refus _(Amendé le 2026-12-15 : phrase réécrite ici (remplace « retrait explicite couvrant la cible → refus »). Décision du mainteneur : la règle suit le retrait par permission (§ 4) ; le code l'applique, `roles.ts`, `grantAccess.test.ts`.)_ ; (2) permission accordée par un rôle ou une attribution, sur une portée couvrant la cible ; (3) bail, pour les permissions d'orchestration ; (4) règles de l'épreuve, dont `score:correct_finished` sur un match terminé.
- Le contrat déclare désormais, pour chaque opération, **une liste de permissions requises**, combinées par ET ; un élément peut être un groupe OU, dont une seule permission suffit. Une opération qui n'en déclare qu'une garde son sens actuel. Une liste vide est interdite : les opérations de lecture déclarent `competition:read`.
  _(Amendé le 2026-12-14 : phrase réécrite ci-dessus (remplace « combinées par ET. »). Cas visés : `score:write` devient le groupe OU de `score:write_pool`, `score:write_tableau` et `score:write_sabre_laser` ; les relais et cartons d'équipe déclarent `score:write_team`. Les opérations de configuration de l'épreuve (réglages, plan d'arène, saison, bandes, vue du DT) déclarent `competition:rename` seul ; la division de l'épreuve (`splitCompetition`, `splitOffGroup`) aussi. La remise à zéro des signatures de poule (`resetPoolSignatures`, ADR-0072) et l'impression enregistrée (`recordPrint`, ADR-0064) gardent le groupe OU de `competition:*`, comme l'ancien `competition:write` : c'est un élargissement assumé pour ces deux opérations. Un retrait (§ 4) porte sur une permission : une autre permission du même groupe reste accordée ; l'étape (1) du § 5 s'entend ainsi. Validation : validé par le mainteneur le 2026-12-15.)_
- Le rejet a lieu **avant** la validation de l'entrée (comme `wsAdapter.ts` aujourd'hui).
- Codes d'erreur : `permission_denied` (existant) et `lease_required` (existant) ; on ajoute `scope_denied` (catégorie `permission`, message en français) au catalogue de l'[ADR-0009](0009-codes-erreur.md), pour distinguer « droit absent » de « droit accordé sur une autre épreuve ».

### 6. Comptes : création et configuration

- À la création, tous les rôles système sont proposés, pas seulement `assistant`. La restriction de la première livraison de l'ADR-0029 est levée.
- Un compte existant (`role` + `competitionIds`) est lu tel quel et converti : son rôle devient le rôle système homonyme, `competitionIds` devient une liste de portées `competition`, `arena` devient une portée `arena`.
- Le format de `station-accounts.json` passe à la version 2 (champ `version`). Un fichier sans version est lu comme version 1 et réécrit en version 2 à la première écriture. En cas d'échec de lecture, le poste ne sert aucun compte et le signale ; il ne repasse jamais en `admin`.

### 7. Opérations du contrat (nommage ADR-0008)

- `listRoles`, `createRole`, `updateRole`, `deleteRole` ; `listPermissions` (catalogue, lecture seule) ;
- `grantStationAccount`, `revokeStationAccount` (attributions directes, sur une portée) ;
- les opérations existantes `createStationAccount`, `updateStationAccount`, `deleteStationAccount`, `listStationAccounts` gardent leur nom et prennent les nouveaux champs ;
- rôles, attributions et comptes en `station:manage_accounts` : servies sur `/api` à un compte qui la détient, sous la règle anti-escalade (§ 2) ; le poste serveur la détient toujours, en local. `listPermissions` et `listStationAudit` en `station:admin`, jamais servies sur le réseau, sauf au rôle `admin` d'un poste en `--server`. _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « jamais servies sur le réseau ».)_
- Événements du journal : aucun. Une configuration de comptes n'est pas un fait de l'épreuve (ADR-0005) ; elle est tracée au § 8.

### 8. Traces des refus et des changements de droits

- Les refus (`permission_denied`, `scope_denied`, `lease_required`) et les changements de comptes, rôles et attributions sont écrits dans **un journal de sécurité du poste**, `<userData>/station-audit.log`, en JSON ligne à ligne. Il n'est pas le journal de l'épreuve : on n'y ajoute ni colonne ni événement (ADR-0007 inchangée).
- Chaque ligne porte : horodatage, identifiant du compte (ou `anonymous`), session, commande, permission demandée, portée demandée, code de décision. Aucune donnée de tireur, aucun nom (RGPD, `docs/RGPD_TECHNIQUE.md`).
- Rotation : taille bornée (défaut 5 Mo, deux fichiers). Consultable par `listStationAudit` (`station:admin`).
- Conservation : **12 mois**. Une ligne plus ancienne est supprimée à la rotation et au démarrage du poste (heure injectée, ADR-0002). Pas de réglage dans cette livraison.
- Le journal de l'épreuve continue d'enregistrer, pour chaque fait, son auteur (`author`) ; il n'enregistre pas la permission utilisée. Cette information est dans le journal de sécurité, rattachée au même instant.

### 9. Périmètre de cet amendement

- **Dans le périmètre** : permissions, rôles, portées et attributions des comptes du poste serveur (`/api`, mode Client-Serveur).
- **Hors périmètre, ADR séparées à écrire** :
  - jetons MCP multiples et permissions MCP (`mcp:read`, `mcp:write_sport`, `mcp:write_admin`, `mcp:write_destructive`), qui touchent `docs/MCP.md` et `src/main/mcp/` ;
  - identité des tablettes et écrans (jeton par appareil au lieu du mot de passe d'arène), qui touche `src/main/remote/auth.ts` et le serveur distant ;
  - durée de session configurable par rôle.
- Tant que ces ADR ne sont pas acceptées, les mots de passe d'arène, d'appel et de la Vue DT restent en place, sans changement, comme le prévoit l'ADR-0029 (« pas de migration des tablettes »).
- Exception, réponse 7 : la correction d'un match terminé (`score:correct_finished`) est une règle de l'épreuve, vérifiée par le moteur sur tous les chemins dès le lot 2, sans attendre ces ADR. Les identités existantes suffisent : une tablette ou un appareil de piste vaut le rôle `referee` (ADR-0029), qui ne la porte pas ; l'écran du poste serveur et l'agent MCP du poste valent le poste local (`admin`), qui la porte, jusqu'à l'ADR des jetons MCP.

## Conséquences

Ordre de livraison (PR séparées, en draft, revue du mainteneur, pas d'auto-merge : PR rattachée à #1978 et #2526) :

1. Cette ADR acceptée, puis l'amendement sur place de l'ADR-0029 (voir la liste ci-dessous) : fait le 2026-12-07.
2. `permissions.ts` et `roles.ts` : catalogue, rôles système, `decideAccess` à portées, tests de non-régression et de matrice générée. Pas encore de changement de contrat.
3. Contrat : `permission` → liste de permissions, test de nommage (`contractNaming.test.ts`), code `scope_denied`, `npm run docs:mcp`.
4. Comptes version 2 : rôles personnalisés, attributions, migration de `station-accounts.json`, journal de sécurité, `listStationAudit`.
5. Écran « Comptes » : éditeur de rôle, sélecteur de portée, matrice en lecture (Paramètres → Mode Client-Serveur). Textes dans les 10 langues, `check:i18n` et `check:i18n-doc`.

Ce que cela coûte :

- Une matrice plus grande : la correspondance table du § 1 doit être relue par le mainteneur avant le code, car une erreur y donne un accès trop large.
- Un format de fichier à deux versions pendant une période : la lecture de la version 1 reste à tester.
- Le contrat change de forme (`permission` → liste) : toutes les opérations du contrat sont touchées. C'est mécanique, mais large.

Interdit par cet amendement :

- Contrôler une permission dans l'écran ; l'écran affiche, il ne décide pas.
- Accorder une permission sur une portée que son catalogue n'accepte pas.
- Élargir les droits d'un compte lors d'une migration. Un doute à la migration donne un refus.
- Écrire les attributions ou les rôles en base SQL : ils restent dans le fichier du poste, comme les comptes (ADR-0029).
- Journaliser un refus dans le journal de l'épreuve.

## Phrases de l'ADR-0029 réécrites à l'acceptation

Conformément à l'ADR-0001, chaque phrase changée est réécrite à sa place dans l'ADR-0029, suivie de _(Amendé le 2026-12-07 : remplace « … »)_. Liste :

1. « Le type `Permission` du contrat devient le type `AccessRight` de `src/shared/domain/stations/roles.ts` » → réécrite : permissions du catalogue (`permissions.ts`), liste de permissions par opération.
2. La puce « `score:write` ne garde que la saisie de la piste » → inchangée sur le fond ; les noms deviennent `score:write_*`.
3. Le tableau « Rôles » (matrice) → remplacé par les rôles système exprimés en permissions du catalogue.
4. « Le rôle `referee` reste le mot de passe par arène existant » → inchangé ; la portée `arena` est la forme écrite de « son arène ».
5. « Première livraison : le seul rôle proposé à la création est `assistant` » → remplacée par « Tous les rôles système sont proposés à la création », à partir des comptes version 2 (lot 4).
6. « Les autres rôles de la matrice restent dans le domaine et viendront avec le bail (lot 5) » → remplacée par la phrase 5 ; la levée de la restriction prend effet avec les comptes version 2 (lot 4), sans attendre le bail (#2456, non livré).
7. « Sans compte, rien ne change » → inchangée.
8. « Opérations du contrat » : ajout de `listRoles`, `createRole`, `updateRole`, `deleteRole`, `listPermissions`, `grantStationAccount`, `revokeStationAccount`, `listStationAudit` ; code `scope_denied` ajouté au catalogue.
9. « Journal » : inchangé ; un renvoi vers le journal de sécurité est ajouté.
10. « Droits » : « Les fonctions du poste … ne sont jamais servies sur le réseau » → exception pour la gestion des comptes (`station:manage_accounts`), à partir du lot 4 ; la liste des commandes de `contractNaming.test.ts` prend les nouveaux noms.
11. « Rôles » : « Un refus rend `permission_denied` » → `permission_denied` ou `scope_denied`.
12. « Comptes » : les commandes de comptes passent de `station:admin` (jamais servies sur le réseau) à `station:manage_accounts` (servies sur `/api`), à partir du lot 4.
13. « Poste client » : la gestion des comptes est relayée au serveur ; `/api` accepte ce que permettent les permissions effectives du compte ; refus `permission_denied`, `scope_denied` ou `lease_required`.
14. « Bail » : noms des permissions d'orchestration et de saisie.
15. « Conséquences » : « droit `score:write` » des tablettes → `score:write_*`.
16. « Bail » : « Deux saisies du même match : la dernière l'emporte » → limitée aux matchs en cours ; une saisie sur un match terminé exige `score:correct_finished` (réponse 7).

Jusqu'à la livraison du lot qui les met en œuvre (2 à 4), le code garde les anciens noms et règles. Le Statut de l'ADR-0029 donne, une fois, la correspondance entre phrases amendées et lots ; les phrases dont la transition se voit dans le comportement (rôles à la création, comptes en `station:admin`, codes de refus) le répètent à leur place.

## Réponses du mainteneur (2026-12-07)

1. Un compte porte **plusieurs rôles** ; ses permissions sont leur union (§ 2).
2. La correspondance du § 1 est acceptée telle quelle, `competition:create` et `competition:delete` compris.
3. Le contrat déclare une **liste ET** de permissions par opération, dont un élément peut être un groupe OU (§ 5). _(Amendé le 2026-12-14 : remplace « une **liste ET** de permissions par opération » par la phrase ci-dessus. Validé par le mainteneur le 2026-12-15.)_
4. Le journal de sécurité est un **fichier du poste** (`station-audit.log`, § 8), pas une table SQL.
5. Durée de conservation de `station-audit.log` : **12 mois** (§ 8).
6. `station:manage_accounts` est **accordable à un compte** : la gestion des comptes, rôles et attributions est servie sur `/api` au compte qui la détient, sous la règle anti-escalade (§ 1, § 2, § 7).
7. Une seconde saisie sur un match **déjà terminé** est une correction : elle exige `score:correct_finished`, quel que soit le chemin (compte `/api`, écran, tablette ou appareil de piste) ; sinon le moteur la refuse et la première fin de match fait foi. « La dernière saisie l'emporte » (ADR-0029, Bail) ne vaut plus que pour un match en cours.

## Alternatives écartées

- **Nouveau rôle par besoin, en code** : chaque demande de salle demanderait une release ; c'est le problème à résoudre.
- **Un droit par commande** (plus de 200 droits) : illisible pour un DT, et la matrice ne tiendrait pas dans l'écran.
- **Refus par défaut sans retrait explicite** : impossible d'écrire « assistant sans `checkin:write` » sans créer un rôle de plus pour chaque exception.
- **Attributions et rôles en base SQL** : migration de schéma pour des données du poste, pas de l'épreuve (même raison que l'ADR-0029).
- **Journaliser les refus dans le journal de l'épreuve** : un refus n'est pas un fait de la compétition ; l'ajouter polluerait le rejeu (ADR-0017) et le format d'événement (ADR-0007).
- **Traiter MCP et tablettes dans la même ADR** : trois surfaces, trois mécanismes d'identité ; les mélanger rendrait la revue impossible.
