# ADR-0020 — Le contrat passe aussi par Socket.IO : `WsClient`, en lecture seule d'abord

- **Statut** : Acceptée ; amendée le 2026-12-18 par l'[ADR-0098](0098-escrime-artistique-saisie-distante-juges.md) (liste blanche du président du jury : 11 opérations ; validée par le mainteneur : « Valide, puis code + merge », réponse du 2026-12-18 au texte de l'amendement du président sur téléphone) ; amendée le 2026-12-18 par l'[ADR-0098](0098-escrime-artistique-saisie-distante-juges.md) (socket d'un juré connecté par code : saisie de sa feuille seulement, `/api` ouvert à la Vue DT et au juré ; validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18 au texte des amendements) ; amendée le 2026-11-30 (compte du multi-poste : données complètes, lecture de toutes les épreuves du poste serveur et écriture sur la portée du compte décidées par `decideAccess`, [ADR-0029](0029-multi-poste-roles-bail.md), validé par le mainteneur) ; amendée le 2026-11-30 (mode Client-Serveur : les comptes passent par le serveur unique du poste, plus par le serveur distant de l'épreuve, [ADR-0029](0029-multi-poste-roles-bail.md), validé par le mainteneur) ; amendée le 2026-12-08 par l'[ADR-0060](0060-mode-serveur-application-web.md) (mode serveur : l'application entière dans un navigateur, entrée `web` ; principe validé par le mainteneur le 2026-12-08, accepté au merge de la PR de l'ADR-0060 ; prend effet avec le lot de l'ADR-0060 qui le livre) ; amendée le 2026-12-15 par l'[ADR-0029](0029-multi-poste-roles-bail.md) (lecture limitée aux épreuves de la portée du compte ; validé par le mainteneur le 2026-12-15, avant le code (choix « Lecture limitée aux portées »)) ; amendée le 2026-12-24 par l'[ADR-0113](0113-compagnon-mobile-arbitre.md) (téléphones d'arbitre appariés sur `/api` du serveur 8065 ; approche choisie par le mainteneur le 2026-12-24 (réponse « Amender 0020/0029/0060 »), texte validé par le mainteneur le 2026-12-24, avant le code (réponse « Je valide, continue », PR #3001) ; prend effet avec le lot (a) de l'ADR-0113) ; amendée le 2027-01-01 (liste blanche du juré : 10 opérations, 13 pour le président du jury, [ADR-0127](0127-conduite-epreuve-artistique.md) § 11, amendement B9, lot C9 ; validée par l'utilisateur : « Valide tout »)
- **Date** : 2026-11-22
- **Tickets** : #1981 (lot 3), #1982, épique #1978

## Contexte

Le contrat (`src/shared/api/contract.ts`) n'a aujourd'hui que deux transports :

- l'IPC Electron, par `ipcAdapter.ts` et `IpcClient` ;
- le MCP, par `mcpAdapter.ts`.

Le lot 3 de #1981 demande un troisième transport : la vue du DT d'une épreuve doit s'ouvrir dans
un navigateur sur le réseau de la salle, branchée sur le moteur d'un autre poste.

Faits :

- Le serveur distant (`remoteScoreServer.ts`, Express 5 et Socket.IO 4.8, port 8066, HTTPS
  proposé par défaut) existe déjà. Il plafonne les connexions par IP et le débit par socket
  (`socketHandlers.ts`).
- Ses espaces protégés (appel, formateurs, arènes) suivent tous le même modèle :
  - un mot de passe par espace, stocké haché ;
  - un jeton de session en cookie (`auth.ts`, `accessGuards.ts`, validité 8 h).
- Les droits du contrat (`Permission`) sont déclarés sur chaque opération, mais aucun transport
  ne les contrôle. Les comptes et les rôles relèvent de #1982.
- Tout ce qui sort sur le réseau passe par `publicDto.ts`, selon le réglage RGPD des noms sur le
  réseau (`docs/RGPD.md`) : la licence, la date de naissance et l'IP sont toujours retirées.
- 112 fichiers de l'écran appellent encore `window.electronAPI`. L'application React entière
  ne peut donc pas encore tourner dans un navigateur, et l'interface `PlatformServices` (lot 4)
  n'existe pas.
- Le bundle de l'écran est compilé pour la cible `electron-renderer`.

## Décision

### Transport

- On garde Socket.IO, ce qui répond à la question de #1981. Il est déjà servi, protégé et
  relancé par le serveur distant, et il gère la reconnexion.
- On ajoute un espace de noms dédié, `/api`, sur le serveur existant, sans nouveau port. Le
  serveur du mode Client-Serveur ([ADR-0029](0029-multi-poste-roles-bail.md)) porte le même
  `/api` sur son propre port, pour les comptes du multi-poste et les téléphones d'arbitre appariés. _(Amendé le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md) : remplace « pour les seuls comptes du multi-poste. »)_ _(Amendé le 2026-11-30 :
  remplace « On ajoute un espace de noms dédié, `/api`, sur le serveur existant, sans nouveau
  port. »)_
- Trois messages, qui reprennent les trois canaux de l'IPC :
  - `api:invoke` avec `(name, input)` → `ApiEnvelope` ;
  - `api:subscribe` avec `(id, name, input)`, puis des émissions `api:event` avec `(id, event)` ;
  - `api:unsubscribe` avec `(id)`.
- L'enveloppe et les codes d'erreur sont ceux de l'IPC (`invokeEnvelope`,
  [ADR-0009](0009-codes-erreur.md)). Une entrée invalide est refusée avec la même erreur, quel
  que soit le transport.
- Les abonnements d'un socket sont libérés à sa déconnexion. Le plafond par IP et le seau à
  jetons des sockets existants s'appliquent aussi à `/api`.

### Lecture seule tant que #1982 n'est pas livré

_(Amendé le 2026-11-30 : section remplacée par l'[ADR-0029](0029-multi-poste-roles-bail.md) pour
un socket ouvert avec le jeton d'un compte du multi-poste ; elle reste la règle pour un socket
sans compte, sauf le socket d'un juré connecté par code ; amendé le 2026-12-18 par l'[ADR-0098](0098-escrime-artistique-saisie-distante-juges.md), validé par le mainteneur : « Valide, puis merge ».)_

- Pour un socket sans compte, l'adaptateur WebSocket n'accepte que les requêtes et les
  abonnements dont le droit est `competition:read` ou `cards:read`, sauf le socket d'un juré connecté par
  code, qui accepte aussi les 10 opérations de saisie de sa feuille d'une liste blanche (13 pour le président du jury : délibération, ouverture d'un vote et décision des incidents _(Amendé le 2027-01-01 : remplace « les 9 opérations » et « 11 pour le président du jury : délibération et décision des incidents » ; [ADR-0127](0127-conduite-epreuve-artistique.md) § 11, ADR-0098 § 4)_, refusées par le moteur aux autres jurés _(amendé le 2026-12-18 : ajout ; ADR-0098 ; validée par le mainteneur : « Valide, puis code + merge », réponse du 2026-12-18 au texte de l'amendement du président sur téléphone)_), sur l'épreuve servie
  seulement _(Amendé le 2026-12-18 : remplace « …`competition:read` ou `cards:read`. » ; ADR-0098 ; validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18)_. _(Amendé le 2026-11-30 :
  remplace « L'adaptateur WebSocket n'accepte que les requêtes et les abonnements dont le droit
  est `competition:read` ou `cards:read`. »)_
- Pour un socket sans compte, toute commande, et toute opération d'un autre droit, est refusée
  avec `permission_denied`, avant même la validation de l'entrée, sauf les opérations de la liste
  blanche du juré connecté par code _(Amendé le 2026-12-18 : remplace « …avant même la validation de
  l'entrée. » ; ADR-0098 ; validée par le mainteneur : « Valide, puis merge », réponse du 2026-12-18)_. _(Amendé le 2026-11-30 :
  remplace « Toute commande, et toute opération d'un autre droit, est refusée avec
  `permission_denied`, avant même la validation de l'entrée. »)_
- _(Ajouté le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md).)_ Le socket d'un téléphone d'arbitre apparié (serveur du mode Client-Serveur) n'accepte que `getRefereeAgenda` et `onRefereeAgenda`, pour l'arbitre de son jeton ; tout autre socket refuse ces deux opérations.
- La liste des droits admis sans compte est une constante de l'adaptateur, testée. Avec un
  compte, le rôle décide (`decideAccess`, ADR-0029). _(Amendé le 2026-11-30 : remplace « La liste
  des droits admis est une constante de l'adaptateur, testée. #1982 la remplacera par le rôle du
  compte connecté. »)_
- Le serveur distant est lancé par épreuve. Son `/api` ne sert que cette épreuve, et seulement à
  la Vue DT et au juré connecté par code _(amendé le 2026-12-18 : remplace « et seulement à la Vue DT » ; ADR-0098)_ : une entrée sans `competitionId`, ou avec celui d'une autre épreuve, est refusée avec
  `permission_denied`. Un compte du multi-poste n'y entre pas : il passe par le serveur du mode
  Client-Serveur ([ADR-0029](0029-multi-poste-roles-bail.md)), même adaptateur `/api`, lecture
  des épreuves de la portée du compte, écriture sur la portée du compte. _(Amendé le 2026-12-15 par l'[ADR-0029](0029-multi-poste-roles-bail.md), validé par le mainteneur le 2026-12-15, avant le code (choix « Lecture limitée aux portées ») : remplace « lecture de toutes les épreuves du poste serveur, écriture sur la portée du compte » par « lecture des épreuves de la portée du compte, écriture sur la portée du compte ».)_ _(Amendé le
  2026-11-30, mode Client-Serveur : remplace « Le serveur distant est lancé par épreuve. Sans
  compte, son `/api` ne sert que cette épreuve : une entrée sans `competitionId`, ou avec celui
  d'une autre épreuve, est refusée avec `permission_denied`. Un socket ouvert avec le jeton d'un
  compte du multi-poste est servi selon son compte : lecture de toutes les épreuves du poste
  serveur, écriture sur la portée du compte. »)_

### Accès

- On crée un espace protégé « Vue DT », sur le même modèle que l'appel :
  - désactivé par défaut ;
  - un mot de passe haché, avec la même exigence de robustesse (`assertPasswordStrength`) ;
  - un jeton en cookie `bp_dt_token`, valide 8 h, invalidé quand le mot de passe change ;
  - les mêmes limites de tentatives de connexion.
- Le handshake de `/api` refuse un socket sans jeton valide.
- L'espace s'active et se règle par des commandes du contrat, depuis l'écran du poste serveur,
  ou, en `--server`, depuis l'application web au rôle `admin`. _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « depuis l'écran du
  poste serveur. »)_
  Il n'y a pas de nouveau canal `ipcMain.handle`.

### Données

- Chaque sortie vers un socket sans compte du multi-poste passe par le filtre de `publicDto.ts`,
  comme le reste du serveur distant, sauf vers un téléphone d'arbitre apparié, dont l'agenda est réduit à la source (noms selon le réglage RGPD, ni licence ni date de naissance) _(Amendé le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md) : remplace « comme le reste du serveur distant »)_ _(Amendé le 2026-11-30 : remplace « Chaque sortie passe par le
  filtre de `publicDto.ts`, comme le reste du serveur distant »)_ :
  - les noms suivent le réglage RGPD ;
  - la licence, la date de naissance et l'IP sont retirées.
- Le filtre est l'analyseur Socket.IO du serveur distant (`createPublicParser`), qui couvre tous
  ses paquets sortants, `/api` compris. Les handlers n'en savent rien : l'IPC, le MCP local et le
  serveur du mode Client-Serveur gardent les données complètes, sauf l'agenda d'un arbitre apparié. _(Amendé le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md) : remplace « serveur du mode Client-Serveur gardent les données complètes. »)_ _(Amendé le 2026-11-30, mode
  Client-Serveur : remplace « Le filtre est l'analyseur Socket.IO du serveur
  (`createPublicParser`), qui couvre tous les paquets sortants vers un socket sans compte, `/api`
  compris. Les handlers n'en savent rien : l'IPC, le MCP local et les sockets avec compte gardent
  les données complètes. »)_
- _(Ajouté le 2026-11-30, [ADR-0029](0029-multi-poste-roles-bail.md).)_ Un compte du multi-poste reçoit les données complètes, comme le poste
  serveur, par le serveur du mode Client-Serveur, qui n'a pas le filtre `publicDto.ts`. Sur ce serveur, l'agenda d'un arbitre apparié suit le réglage RGPD des noms, sans licence ni date de naissance. _(Amendé le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md) : ajout.)_ Le
  serveur distant de l'épreuve filtre tous ses paquets, sans exception (Vue DT, écrans,
  kiosque). _(Amendé le 2026-11-30, mode Client-Serveur : remplace « Un socket de `/api` ouvert avec le jeton d'un compte du multi-poste
  reçoit les données complètes, comme le poste serveur. Le filtre reste la règle pour tout socket
  sans compte (Vue DT, écrans, kiosque). »)_

### Client et page

- `WsClient` (`src/renderer/api/WsClient.ts`) implémente `BpmClient` avec `socket.io-client`.
  - Ce paquet entre en devDependency, regroupé par Webpack, à la même version que le serveur.
  - Les pages distantes utilisent déjà ce client, servi en `/socket.io.min.js`.
  - Après une reconnexion, il rouvre ses abonnements.
  - Une coupure en cours d'appel rend `ApiError('unavailable')`.
- La vue DT est une entrée Webpack à part (`dt`, cible `web`), servie par le serveur distant
  sous `/dt/`. Elle n'embarque que des composants qui n'appellent plus `window.electronAPI` :
  - fiche de l'épreuve (`getCompetition`) ;
  - état de l'épreuve (`getCompetitionState`), avec poules, tableau et classement ;
  - historique (`getCompetitionTimeline`).
- La page se met à jour par `onCompetitionEvents`, puis par les abonnements de
  l'[ADR-0010](0010-bus-evenements.md) quand ils remplaceront celui-ci : signal reçu, puis
  relecture.
- L'application React entière dans un navigateur passe par `WsClient`, entrée `web` servie par le
  serveur du poste en `--server` ([ADR-0060](0060-mode-serveur-application-web.md)). _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « L'application React entière dans un
  navigateur attend le cliquet `electronApiCalls` à 0 et `PlatformServices` (lot 4). Ce n'est pas
  l'objet de cette ADR. ».)_

## Conséquences

Ordre de livraison, en plusieurs PR :

1. Adaptateur `/api` côté serveur, avec ses tests : droits refusés, erreurs identiques à
   l'IPC, filtre RGPD, libération des abonnements.
2. `WsClient` et ses tests, sur un serveur Socket.IO de test.
3. Espace « Vue DT » : commandes de réglage, cookie, handshake. Mise à jour de
   `docs/SECURITE_SAISIE_DISTANTE.md` et de `docs/RGPD.md`.
4. Entrée `dt` et page en lecture seule. Mise à jour de `docs/SOCKET_EVENTS.md` et de
   `docs/API_CONTRACT.md`. Test E2E : la page s'ouvre dans le navigateur et suit un score saisi
   sur le poste.

Points de vigilance :

- Le bundle `dt` entre dans le budget de `check:bundle-size`, avec un plafond à part.
- La CSP du serveur distant (`csp.ts`) n'autorise aucun script en ligne : la page `dt` charge
  uniquement ses fichiers.
- Interdit : exposer une commande sur `/api` avant #1982, ou contourner le filtre `publicDto`
  pour la vue DT ou pour tout socket sans compte du multi-poste ; le téléphone d'arbitre apparié, servi par le serveur du mode Client-Serveur, n'y reçoit que son agenda réduit. _(Amendé le 2026-12-24, [ADR-0113](0113-compagnon-mobile-arbitre.md) : remplace « pour la vue DT ou pour tout socket sans compte du multi-poste. »)_ _(Amendé le 2026-11-30 : remplace
  « Interdit : exposer une commande sur `/api` avant #1982, ou contourner le filtre `publicDto`
  pour la vue DT. »)_
- Reste à faire : #2100 (tableaux séparés, équipes) et la suite du lot 2 pour que l'application
  entière passe par `WsClient`.

## Alternatives écartées

- **WebSocket natif (`ws`)** : il faudrait recoder la reconnexion, le plafond par IP et le
  limiteur de débit. Socket.IO est déjà servi et protégé.
- **Une API REST (OpenAPI)** : elle ne porte pas les abonnements. Elle reste possible plus tard
  pour des intégrations tierces, générée depuis le même contrat (question ouverte de #1981).
- **Exposer les commandes dès maintenant, derrière le mot de passe DT** : une seule
  fuite de mot de passe donnerait l'écriture sur toute l'épreuve, sans journal de qui a écrit.
  Cette ADR attend les comptes et le bail par épreuve de #1982.
- **Servir l'application React entière tout de suite** : 112 fichiers appellent encore
  `window.electronAPI`. Ces écrans tomberaient en erreur dans le navigateur.
- **Données complètes pour la vue DT, sans `publicDto`** : la licence et la date de naissance
  partiraient sur le réseau de la salle. Le réglage RGPD s'applique à tout le serveur distant,
  sans exception ; les comptes du multi-poste passent par le serveur du mode Client-Serveur
  ([ADR-0029](0029-multi-poste-roles-bail.md)). _(Amendé le 2026-11-30 : remplace « Le réglage
  RGPD s'applique à tout le serveur distant, sauf aux comptes du multi-poste. »)_
