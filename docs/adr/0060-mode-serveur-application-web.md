# ADR-0060 — Mode serveur : l'application entière dans un navigateur, servie par le serveur du poste, compte `admin` initial

- **Statut** : Acceptée (PR #2594 mergée le 2026-12-08) ; principe validé par le mainteneur le 2026-12-08 (réponses aux questions de
  #2578, amendement et non remplacement de l'ADR-0022) ; acceptée au merge de sa PR (revue du
  mainteneur, sans auto-merge). Amendements sur place des ADR 0008, 0020, 0021, 0022, 0023, 0026,
  0029, 0030, 0035, 0051, 0054 et 0059 écrits dans la même PR ; chacun prend effet avec le lot de cette ADR qui le livre. Amendée le 2026-12-14, validée par le mainteneur le même jour : sans écran sous Linux (`--ozone-platform=headless` à la place de `xvfb-run`) et portée de l'E2E du lot 6 (connexion, changement forcé, arrivée). L'amendement suit le code du lot 6 déjà mergé : il en acte l'écart. Phrases marquées « Amendé le 2026-12-14 ». Amendée par ADR-0075 le 2026-12-14 (mot de passe `admin` généré à l'installation sur l'image Raspberry Pi, choix A validé par le mainteneur) ; les phrases contredites sont réécrites à leur place, marquées « Amendé le 2026-12-14 » ; lot 7 (Docker seul) amendé le 2026-12-14, validé par le mainteneur le même jour (découpe du lot 7 : systemd et Raspberry Pi hors de ce lot). Amendée le 2026-12-15 par [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md), validée par le mainteneur le même jour (option A, amendements dans la même PR) : `--server-http` ne sert HTTP que sur la boucle locale. Amendée le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) (Mode Club servi au compte qui détient `club:*`, accordable ; validé par le mainteneur le même jour, avant le code, choix « Club accordable, granulaire »). Amendée le 2026-12-16 par l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md) (liste des refus sur le réseau : mise à jour automatique au démarrage ; validé par le mainteneur le 2026-12-16) ; amendée le 2026-12-17 par l'[ADR-0095](0095-image-raspberry-pi-paquet-deb-mises-a-jour.md) (mise à jour du poste serveur par le contrat en `--server`, rôle `admin` ; principe choisi par le mainteneur le 2026-12-17 (« Amender 0030 et 0060 », #2776), formulation validée en revue de la PR ; prend effet avec le lot de code de l'ADR-0095) ; **Amendée le 2026-12-24** par l'[ADR-0110](0110-envoi-http-gros-fichiers-console-web.md) (route d'envoi des gros fichiers) : approche choisie par le mainteneur, texte validé par le mainteneur le 2026-12-24 (réponse « Valider et pousser en draft ») ; prend effet avec le lot de code d'ADR-0110. ; amendée le 2026-12-24 par l'[ADR-0113](0113-compagnon-mobile-arbitre.md) (route d'appariement hors `--server` ; approche choisie par le mainteneur le 2026-12-24 (réponse « Amender 0020/0029/0060 »), texte validé par le mainteneur le 2026-12-24, avant le code (réponse « Je valide, continue », PR #3001) ; prend effet avec le lot (a) de l'ADR-0113)
- **Date** : 2026-12-08
- **Tickets** : #2578, #2457 (empaquetage), épique #1978
- **Amende** : ADR-0008, 0020, 0021, 0022, 0023, 0026, 0029, 0030, 0035, 0051, 0054 et 0059 ; liste des phrases dans
  « Conséquences ».

## Contexte

#2578 demande un mode serveur : BPM lancé sans fenêtre, et le logiciel entier utilisable depuis
un navigateur, avec un compte par défaut.

Faits, à la date de l'ADR :

- `--headless` (`src/main/cliArgs.ts`) lance le moteur, l'autosave et les serveurs sans fenêtre.
  Rien ne s'y règle sans écran : le mode Client-Serveur est désactivé par défaut
  (`<userData>/station-server.json`) et ne s'active que depuis **Paramètres**.
- Le serveur du mode Client-Serveur (`src/main/station/stationServer.ts`, port 8065, HTTPS par
  défaut) sert la route de connexion des comptes et `/api`, rien d'autre. Il n'a pas le filtre
  `publicDto.ts` : un compte reçoit les données complètes.
- L'interface n'appelle plus `window.electronAPI` hors `src/shared/platform` et
  `src/renderer/api` (garde-fou `lint:errors`, ADR-0030). `BrowserPlatform`
  (`src/shared/platform/platforms.ts`) existe : enregistrement par lien Blob, ouverture par
  `<input type="file">`, impression par `window.print`, pas de fonctions de bureau.
- `WsClient` implémente `BpmClient` sur `/api`. La vue DT (entrée Webpack `dt`, cible `web`) en
  est le seul usage dans un navigateur.
- Sans compte, `/api` n'accepte aucune commande (ADR-0020). Avec un compte, `wsAccountRefusal`
  (`wsAdapter.ts`) refuse toute opération des fonctions du poste (`STATION_PERMISSIONS` :
  `station:admin`, `remote:admin`), même au rôle `admin` (ADR-0029, table des rôles). _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code : remplace « `station:admin`, `remote:admin`, `club:*` » par « `station:admin`, `remote:admin` » ; `club:*` est servi au compte qui le détient.)_
- Le jeton d'un poste client reste dans le processus principal, jamais dans l'écran (ADR-0029).
  Un navigateur n'a pas de processus principal.
- La route de connexion (`/api/station/login`, `stationApi.ts`) pose déjà le jeton dans un cookie
  `bp_station_token` (`HttpOnly`, `SameSite=Strict`, `Path=/`, `Secure` en HTTPS), et le
  handshake de `/api` le lit quand aucun jeton n'est présenté (`authenticate`). Le handshake du
  serveur du poste contrôle l'origine (`isAllowedOrigin`, `stationServer.ts`). Aucun test ne
  couvre ce contrôle d'origine.

Réponses du mainteneur (2026-12-08, questions de #2578) :

1. Compte par défaut : identifiant `admin`, mot de passe `admin`, changement obligatoire à la
   première connexion.
2. Fonctions du poste dans le navigateur : au compte `admin` seulement, et seulement quand le poste
   tourne en mode serveur (`--server`).
3. L'application web est servie par le serveur du poste (8065), pas par le serveur distant (8066).
4. Livraison : cette ADR d'abord, le code en lots après revue.

## Décision

### `--server` : moteur sans fenêtre, serveur du poste allumé

- On ajoute l'option `--server` à `cliArgs.ts`. Elle implique `--headless`.
- Elle allume le serveur du poste pour cette exécution, sans écrire `station-server.json`, comme
  `--mcp` pour le MCP. Options de cette exécution : `--server-port=N` (1024 à 65535),
  `--server-http` (HTTP, sur la boucle locale seulement ; hors boucle locale, HTTPS seul ; prend effet avec le lot de code de [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md)). Variable équivalente : `BPM_ESCRIME_SERVER=1`. _(Amendé le 2026-12-15, [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md) : remplace « `--server-http` (HTTP au lieu de HTTPS). »)_
- Port pris : le port libre suivant, comme aujourd'hui (`portProbe.ts`). L'adresse retenue et
  l'empreinte SHA-256 du certificat s'écrivent sur la sortie standard au démarrage.
- Le binaire reste Electron (base `better-sqlite3-multiple-ciphers` reconstruite pour Electron,
  fenêtre cachée du rendu PDF). Sans écran sous Linux : `--ozone-platform=headless` sur la ligne de commande (_Amendé le 2026-12-14 : remplace « Sans écran sous Linux : `xvfb-run`, comme l'image Docker de #2457. » ; le rendu PDF d'une fenêtre cachée sans GPU est prouvé par le test « rendu PDF réel » de `e2e/station-server.spec.ts` (`export_results` au format PDF, serveur en `--server`, chemin `printToPDF` réel))._
- Sans `--server`, rien ne change : poste de bureau, `--headless` et mode Client-Serveur restent
  ceux de l'ADR-0029.

### Compte `admin` initial

- Au démarrage en `--server`, si le poste n'a aucun compte (fichier absent ou vide), le moteur crée
  le compte `admin` : mot de passe `admin` _(Amendé le 2026-12-14, ADR-0075 : sur l'image Raspberry Pi, le mot de passe est généré par appareil ; remplace « mot de passe `admin` » pour cette image seulement)_, rôle `admin`, portée `station`, marqué
  `mustChangePassword`.
- Ce compte est la seule exception à `assertPasswordStrength` _(Amendé le 2026-12-14, ADR-0075 : sur l'image Raspberry Pi, cette exception n'existe pas, le mot de passe généré respecte la règle)_. Le mot de passe est haché (scrypt)
  comme les autres ; jamais stocké en clair.
- Tant que `mustChangePassword` est posé :
  - la route de connexion refuse de rendre un jeton de session et répond
    `password_change_required` (nouveau code du catalogue, catégorie `permission`) ;
  - seule la route de changement de mot de passe du serveur du poste est servie : identifiant,
    mot de passe actuel, nouveau mot de passe. Le nouveau passe `assertPasswordStrength` et ne
    peut pas valoir `admin`. Mêmes limites de tentatives (`LoginGuard`) ;
  - à chaque démarrage, un avertissement sur la sortie standard et dans le journal : « compte
    admin avec le mot de passe par défaut ». _(Amendé le 2026-12-14, ADR-0075 : sur l'image Raspberry Pi, l'avertissement devient « compte admin : mot de passe à changer », sans indication de mot de passe.)_ _(Amendé le 2026-12-14, [ADR-0075](0075-image-raspberry-pi-mot-de-passe-admin.md) : remplace « Le mot de passe n'est jamais écrit dans un journal. » Hors image Raspberry Pi, le mot de passe n'est jamais écrit dans un journal ; sur l'image Raspberry Pi, le mot de passe généré est affiché une fois sur la console locale au premier démarrage, jamais dans `journalctl`, puis jamais réaffiché.)_
- Le changement réussi retire la marque. On ne recrée jamais le compte initial tant qu'un compte
  existe, même si `admin` a été supprimé. _(Amendé le 2026-12-14, ADR-0075 : sur l'image Raspberry Pi, `admin` est recréé seulement si aucun compte actif n'existe ; remplace « tant qu'un compte existe, même si `admin` a été supprimé ».)_
- Un poste de bureau (sans `--server`) ne crée jamais ce compte : « Sans compte, rien ne change »
  (ADR-0029) reste vrai hors `--server`, et s'y restreint.

### Fonctions du poste au compte `admin`, en mode serveur seulement

- En `--server`, `wsAccountRefusal` laisse passer les opérations de `STATION_PERMISSIONS` pour un
  compte qui porte le rôle `admin`. `decideAccess` décide ensuite, comme pour toute opération.
- Restent refusées sur le réseau, même à `admin` en mode serveur, avec `permission_denied` :
  - les opérations de dossier du poste serveur (`setBackupDir`, `resetBackupDir`,
    `setCompetitionBackupDir`, `resetCompetitionBackupDir`, `addAgentFolder`,
    `removeAgentFolder`) et leurs lectures (`getBackupDir`, `getCompetitionBackupDir`, `listAgentFolders`, `getResolvedSetting` sur `agentFolders`) : un
    chemin n'a de sens que sur le poste qui l'a choisi (ADR-0030) ;
  - les champs de chemin des sorties servies (`agentFolders` de `getStationSettings`) : retirés de
    la réponse sur le réseau, pas seulement masqués à l'écran ;
  - `updateStationServerSettings` : en `--server`, le serveur du poste suit la ligne de commande,
    pas `station-server.json` ; le compte ne coupe pas le serveur qui le sert ;
  - ces refus forment une liste constante de l'adaptateur, testée ;
  - les opérations du poste client (`contractClient.ts`) : un navigateur n'est pas un poste client ;
  - `getUpdateAutoOnStart` et `setUpdateAutoOnStart` : réglage de l'application installée sur le poste
    serveur (ADR-0077) ; les commandes de mise à jour de l'ADR-0095 sont d'autres opérations, servies au rôle `admin` en `--server`. _(Amendé le 2026-12-16 par l'[ADR-0077](0077-mise-a-jour-au-demarrage-windows.md) : ajoute cette puce.)_ _(Amendé le 2026-12-17 par l'[ADR-0095](0095-image-raspberry-pi-paquet-deb-mises-a-jour.md), principe choisi par le mainteneur le 2026-12-17 (« Amender 0030 et 0060 », #2776), formulation validée en revue de la PR : remplace « réglage de l'application installée sur le poste serveur (ADR-0077) ».)_
- Hors `--server`, la règle de l'ADR-0029 ne change pas : aucune fonction du poste pour un compte
  du réseau, quel que soit son rôle, sauf la gestion des comptes (`station:manage_accounts`,
  ADR-0054) et le Mode Club (`club:read`, `club:write`, au compte qui les détient). _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code (choix « Club accordable, granulaire ») : remplace « sauf la gestion des comptes (`station:manage_accounts`, ADR-0054) » par « sauf la gestion des comptes (`station:manage_accounts`, ADR-0054) et le Mode Club (`club:read`, `club:write`, au compte qui les détient) ».)_ Un poste avec écran garde la main sur ses réglages.
- Les fonctions de bureau (menu natif, choix de dossier, mise à jour, taille de fenêtre) restent
  absentes dans le navigateur (`desktop` absent, ADR-0030), sauf la mise à jour du poste serveur en `--server`, exposée par la console d'administration au rôle `admin` par le contrat (ADR-0095). L'interface masque les autres. _(Amendé le 2026-12-17 par l'[ADR-0095](0095-image-raspberry-pi-paquet-deb-mises-a-jour.md), principe choisi par le mainteneur le 2026-12-17 (« Amender 0030 et 0060 », #2776), formulation validée en revue de la PR : remplace « restent absentes dans le navigateur (`desktop` absent, ADR-0030). L'interface les masque déjà ».)_

### Application web : entrée `web`, servie par le serveur du poste

- On ajoute une entrée Webpack `web` (cible `web`) : l'application React entière (`App`),
  avec `WsClient` comme `BpmClient` et `BrowserPlatform` comme `PlatformServices`. Le bundle du
  poste de bureau (cible `electron-renderer`) ne change pas.
- Le serveur du poste sert ses fichiers statiques sous `/`, et une page de connexion sous
  `/login` (identifiant, mot de passe, puis changement obligatoire si `password_change_required`).
  Même CSP que le serveur distant (`csp.ts`) : aucun script en ligne.
- Il ne sert l'application web qu'en `--server`. Un poste de bureau en mode Client-Serveur garde
  la route de connexion, `/api` et la route d'appariement des téléphones d'arbitre, rien d'autre. _(Amendé le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md) : remplace « la route de connexion et `/api`, rien d'autre. »)_ La route de changement du mot de passe du
  compte initial et la route d'envoi des gros fichiers n'existent aussi qu'en `--server`. _(Amendé le 2026-12-24, [ADR-0110](0110-envoi-http-gros-fichiers-console-web.md) : remplace « La route de changement du mot de passe du compte initial n'existe aussi qu'en `--server`. ».)_
- Le bundle `web` entre dans `check:bundle-size`, avec un plafond à part.

### Jeton du navigateur : le cookie `HttpOnly` existant

- Le navigateur s'authentifie par le cookie `bp_station_token` que la route de connexion pose
  déjà. On ne change ni son nom, ni ses attributs, ni sa durée (8 h, ADR-0029).
- Le script de la page ne lit jamais le jeton : la page `/login` ignore le `token` de la réponse,
  et `WsClient` ouvre `/api` sans jeton, sur la même origine, cookie compris.
- Révocation inchangée : compte supprimé, mot de passe changé, déconnexion.
- Le contrôle d'origine du handshake (`isAllowedOrigin`) reste la protection contre l'ouverture
  d'un socket depuis une autre origine avec le cookie. On ajoute le test qui le prouve.
- Le jeton d'un poste client Electron reste dans le processus principal (ADR-0029, inchangé).

### Données

- Le navigateur connecté est un compte : données complètes, sans `publicDto`, comme un poste
  client (ADR-0029). Les espaces publics du serveur distant (Vue DT, écrans, kiosque) restent
  filtrés.
- Le journal de l'épreuve note l'auteur comme pour un poste client (`source: 'station'`,
  identifiant du compte).

## Conséquences

Lots, une PR chacun, en draft sans auto-merge (épique #1978) :

1. `--server` (`cliArgs.ts`, `main.ts`), serveur du poste allumé pour l'exécution, adresse et
   empreinte sur la sortie standard. Tests de `parseCliArgs`.
2. Compte `admin` initial, marque `mustChangePassword`, route de changement de mot de passe, code
   `password_change_required` (`errors.ts`, `npm run docs:mcp`). Tests : création seulement sans
   compte et en `--server`, jeton refusé tant que la marque est posée, `admin` refusé comme
   nouveau mot de passe, marque retirée après changement.
3. `wsAccountRefusal` en mode serveur : fonctions du poste au rôle `admin`, liste des opérations à
   chemin refusées. Tests : refus hors `--server`, refus des autres rôles, refus des chemins.
4. Test du contrôle d'origine du handshake (cookie valide, autre origine : refusé). Le cookie et
   sa lecture existent déjà.
5. Entrée `web`, page `/login`, fichiers statiques, CSP, plafond de `check:bundle-size`.
6. E2E Playwright : parcours dans le navigateur contre `--server` (connexion `admin` /
   `admin`, changement forcé, arrivée sur l'application) _(Amendé le 2026-12-14 : remplace « parcours complet […] création d'épreuve, poules, tableau, résultats » ; le parcours d'épreuve (création, poules, tableau, résultats) fera l'objet d'un lot 8, à ouvrir)._ Doc :
   `docs/MODE_SERVEUR.md`, `docs/SECURITE_SAISIE_DISTANTE.md`, `CLAUDE.md` (commandes).
7. Empaquetage Docker : #2457, sur `--server` (`docker/Dockerfile`). _(Amendé le 2026-12-14 : remplace « Empaquetage Docker et systemd : #2457, sur `--server`. » ; le paquet Raspberry Pi et le service systemd restent dans #2457, décidés par l'ADR-0029, hors de ce lot.)_
8. Parcours d'épreuve dans le navigateur contre `--server` (création d'épreuve, poules, tableau, résultats), E2E dédié. Ouvert par l'amendement du 2026-12-14.

Amendements sur place (statut daté, phrases « remplace « … » »), écrits dans cette PR,
comme l'ADR-0054 l'a fait pour la gestion des comptes. Chaque phrase « jamais servie(s) sur le
réseau » reçoit l'exception « sauf au rôle `admin` d'un poste en `--server` (ADR-0060) », hors
opérations refusées ci-dessus :

- ADR-0020 : « Accès », l'espace « se règle […] depuis l'écran du poste serveur » ; « Client et page », « L'application React entière dans un navigateur attend […] Ce
  n'est pas l'objet de cette ADR » (l'entrée `web` de l'ADR-0060 la livre) ;
- ADR-0022 : titre ; « Droits », « ces opérations ne sont **jamais** servies sur le réseau […] Un
  test le vérifie pour chaque opération » (le test vérifie l'exception) ; « Publication »,
  `publishResults` « jamais servie sur le réseau » ;
- ADR-0023 : « Contrat », opérations `remote:admin` « jamais servies sur le réseau » ;
- ADR-0029 : « Droits », fonctions du poste « jamais servies sur le réseau » ; table des rôles,
  ligne `admin` (« jamais à un compte du réseau ») ; « Comptes » (compte initial, exception à
  `assertPasswordStrength` ; « Sans compte, rien ne change » restreint aux postes hors
  `--server`) ; « Mode Client-Serveur », « rien d'autre » (application web en
  `--server`), « Il s'active dans **Paramètres → Mode Client-Serveur** » et « appliqués au
  démarrage de l'application » (ou par `--server`, sans écrire le fichier), et `getStationServerStatus` / `updateStationServerSettings` « jamais servies sur le
  réseau » ; « Opérations du contrat », `listPermissions` et `listStationAudit` ; « Serveur
  headless » (`--server`) ;
- ADR-0030 : les opérations de dossier (`setBackupDir`, `resetBackupDir`,
  `setCompetitionBackupDir`, `resetCompetitionBackupDir`, `getBackupDir`,
  `getCompetitionBackupDir`, `addAgentFolder`, `removeAgentFolder`, `listAgentFolders`, `getResolvedSetting` sur `agentFolders`, champ `agentFolders` de `getStationSettings`) restent hors réseau, sans
  exception : phrases inchangées, une phrase datée ajoutée qui le dit ;
- ADR-0054 : table des permissions, `station:admin`, `remote:admin` « jamais
  accordables à un compte du réseau » (le rôle système `admin` les porte en `--server`, elles
  restent non accordables à un rôle personnalisé ou par attribution) ; `club:*` est accordable à un rôle personnalisé et par attribution ; _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code (choix « Club accordable, granulaire ») : remplace « `club:*`, `station:admin`, `remote:admin` « jamais accordables à un compte du réseau » (le rôle système `admin` les porte en `--server`, elles restent non accordables à un rôle personnalisé ou par attribution) » par « `station:admin`, `remote:admin` « jamais accordables à un compte du réseau » (le rôle système `admin` les porte en `--server`, elles restent non accordables à un rôle personnalisé ou par attribution) ; `club:*` est accordable à un rôle personnalisé et par attribution ».)_ « Opérations »,
  `listPermissions` et `listStationAudit` ;
- ADR-0021 : fichiers de données « jamais servies sur le réseau » (en `--server`, servis au rôle
  `admin`, en contenu, jamais en chemin) ;
- ADR-0035 : `getMatchDurations` « Toujours refusé sur le WebSocket » ;
- ADR-0026 : `listPlaceSuggestions` « jamais sur le réseau » ;
- ADR-0051 : « Les opérations du Mode Club ne sont jamais servies sur le réseau », « aucune
  opération du Mode Club n'est servie sur le réseau (ADR-0022 inchangée) » et le test
  « jamais sur le réseau » de `contractClub.ts` (hors `--server`) ;
- ADR-0059 : opérations `remote:admin` « jamais servie sur le réseau » (hors `--server`) ;
- ADR-0008 : l'exception `z.custom<T>()` des sorties des fonctions du poste était justifiée par
  « jamais servie sur le réseau ». En `--server`, ces sorties partent vers un compte `admin` qui
  voit déjà toutes les données du poste ; l'exception reste, avec cette justification.

Réponse du mainteneur (2026-12-08) : l'exception est un amendement de l'ADR-0022, pas un
remplacement.

Points de vigilance :

- _(Amendé le 2026-12-14, ADR-0075 : remplace « Le mot de passe par défaut est connu de tous. » pour l'image Raspberry Pi : sur cette image, le mot de passe n'est pas le même d'un appareil à l'autre.)_ Hors image Raspberry Pi, le mot de passe par défaut est connu de tous. Entre le premier démarrage et le premier
  changement, quiconque joint le port peut le changer à la place de l'organisateur et prendre le
  poste. La doc demande de faire ce changement avant de brancher le serveur sur le réseau de la
  salle, ou depuis la boucle locale.
- Un compte `admin` du réseau, en mode serveur, règle le serveur distant, le Mode Club et les
  appareils : la fuite de son mot de passe donne le poste entier. Le journal de sécurité de
  l'ADR-0054 trace ses actions.
- Interdit : créer le compte initial hors `--server` ; rendre un jeton tant que la marque est
  posée ; écrire le mot de passe dans un journal (sauf l'affichage unique sur la console de l'image Raspberry Pi, ADR-0075) ; servir une opération à chemin sur le réseau ;
  exposer le jeton du navigateur au script de la page ; servir l'application web sur le serveur
  distant d'une épreuve.

## Alternatives écartées

- **Mot de passe aléatoire affiché une fois, ou `BPM_ADMIN_PASSWORD`** : plus sûr, mais le
  mainteneur veut un compte par défaut connu (`admin` / `admin`), avec changement forcé. _(Amendé le 2026-12-14, ADR-0075 : remplace « Mot de passe aléatoire affiché une fois » pour l'image Raspberry Pi, où il est retenu ; `BPM_ADMIN_PASSWORD` reste écarté.)_
- **Application web sur le serveur distant (8066)** : ce serveur est lancé par épreuve et filtre
  tous ses paquets par `publicDto` ; il faudrait une exception au filtre RGPD.
- **Application web sans fonctions du poste** : la saisie distante, les salles et le Mode Club ne
  se régleraient plus sur un serveur sans écran ; le logiciel ne serait pas entier.
- **Fonctions du poste au compte `admin` du réseau, même avec un écran local** : deux personnes
  régleraient le même poste ; l'ADR-0029 garde la main au poste qui a l'écran.
- **Jeton dans `localStorage`** : lisible par tout script de la page (XSS) ; le cookie `HttpOnly`
  ne l'est pas.
- **Serveur Node sans Electron** : base reconstruite pour Node, rendu PDF à refaire ; coût sans
  rapport avec le besoin. Reste possible plus tard.
