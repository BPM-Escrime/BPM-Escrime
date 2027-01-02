# Saisie distante : référence technique

> Public : développeurs et mainteneurs. Pour l'usage au quotidien, voir les guides :
> [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md) (organisateur),
> [ARBITRAGE.md](ARBITRAGE.md) (arbitre), [SCENARIOS_MATCH.md](SCENARIOS_MATCH.md) (cas
> pratiques), [SECURITE_SAISIE_DISTANTE.md](SECURITE_SAISIE_DISTANTE.md) (sécurité côté
> organisateur), [TELECOMMANDE_TV.md](TELECOMMANDE_TV.md) (écrans connectés). Événements
> Socket.IO générés : [SOCKET_EVENTS.md](SOCKET_EVENTS.md).

Cette page regroupe ce qui a été sorti des guides : API REST et Socket.IO, options en
clés internes, protocole de l'interface d'arbitrage, architecture de la télécommande TV,
sécurité (CSP, DTO publics, IPC, performance, polices) et détails d'implémentation cités
par les guides.

## Sommaire

1. [Pages, alias et accès](#1-pages-alias-et-accès)
2. [Options de la compétition (`competition.settings`)](#2-options-de-la-compétition-competitionsettings)
3. [Pendant la compétition : traces et avis](#3-pendant-la-compétition--traces-et-avis)
4. [API REST](#4-api-rest)
5. [Socket.IO](#5-socketio)
6. [Protocole de l'interface d'arbitrage (`arena_control`)](#6-protocole-de-linterface-darbitrage-arena_control)
7. [Interface d'arbitrage : détails d'implémentation](#7-interface-darbitrage--détails-dimplémentation)
8. [Scénarios de match : traces en base](#8-scénarios-de-match--traces-en-base)
9. [Télécommande TV : architecture](#9-télécommande-tv--architecture)
10. [Sécurité : partie développeur](#10-sécurité--partie-développeur)

---

## 1. Pages, alias et accès

Origine : `docs/REMOTE_SCORE_GUIDE.md` § 3, `docs/ARBITRAGE.md` § 1 et § 6.

| URL                        | Accès technique                                                                |
| -------------------------- | ------------------------------------------------------------------------------ |
| `/`                        | redirige vers `/lobby`                                                         |
| `/formateur`               | mot de passe formateur, option `trainerCommentsEnabled`                        |
| `/competition/:id/checkin` | libre ; échecs limités par IP (blocage progressif, comme les mots de passe)    |
| `/competition/:id/ecran`   | libre, lecture seule ; route `artistic-public` relue toutes les 5 s (ADR-0128) |
| `/poule-ocr`               | authentifié                                                                    |
| `/appel` (`/checkin`)      | mot de passe d'appel obligatoire                                               |

Alias :

- Anglais : `/arena{N}`, `/arena{N}/referee`, `/arena{N}/public`, etc.
- Tablette arbitre : `/arena{N}/referee`, `/arene{N}/referee`, `/arbitre/{N}`,
  `/arbitre/arene{N}`.

Mode écran de salle : `?display=1` sur `/kiosk`, `/arene{N}/public`, `/arene{N}/overlay`
masque menu, réglages et bascules (lecture seule, routes GET uniquement).

Session de l'arbitre : une arène protégée redirige vers `/login` ; après saisie, le cookie
`bp_token_arena{N}` (HttpOnly, 8 h) garde la session. Tentatives limitées par IP et par
arène, blocage progressif en cas d'échecs.

Écran de démarrage : si le port demandé est occupé, le port libre suivant est pris. Le
**Recharger** (serveur actif, mode expert, en-tête) applique interface, port, HTTPS et pistes
en attente sans arrêter la session : pistes, matchs, scores et jetons arbitres sont conservés.
Port occupé : l'ancienne écoute est rétablie.

Pages d'équipe (`/equipe{N}`, `/equipe{N}/arbitre`) : format arène du Sabre Laser par
équipes ; voir [TEAM_COMPETITIONS.md](TEAM_COMPETITIONS.md). Appareils de piste Cyrano
(UDP 50100) : [CYRANO.md](CYRANO.md).

## 2. Options de la compétition (`competition.settings`)

Origine : `docs/REMOTE_SCORE_GUIDE.md` § 4. Le guide en donne la version en langage d'écran
(Propriétés de la compétition).

| Paramètre (`competition.settings`)                     | Effet tablette                                                                                                                                 |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `weapon`                                               | `L` Sabre Laser : +1/+3/+5, cartons B/J/R (+3/+5), mort subite 10-10, 30 s supp. `E`/`F`/`S` : +1, carton P (passivité), rouge +1, 1 min supp. |
| `defaultPoolTimerSeconds` / `defaultTableTimerSeconds` | Durée du chrono (180 s par défaut)                                                                                                             |
| `blackCardEnabled`                                     | Affiche les boutons **N** (exclusion). Défaut : désactivé                                                                                      |
| `refereeFeatureEnabled`                                | Barre arbitre + changement d'arbitre sur tablette                                                                                              |
| `signTableauMatches`                                   | Signature des tireurs après chaque match de tableau. Défaut : activée                                                                          |
| `trainerCommentsEnabled`                               | Ouvre l'espace `/formateur`                                                                                                                    |

Options de session (panneau Saisie distante) : `cardAnnounce` (annonce des cartons : motifs
et annonces à l'écran), affichage des photos, thèmes (global et par écran), logo, fond
d'écran, note kiosque, minuteur vocal (voix, paliers), webhook.

Mode entraînement : durée du chrono personnalisée ; `disableSuddenDeath` supprime la mort
subite et le temps supplémentaire ; `allowedZones` restreint les zones autorisées.

## 3. Pendant la compétition : traces et avis

Origine : `docs/REMOTE_SCORE_GUIDE.md` § 5 et `docs/TELECOMMANDE_TV.md`.

- Résultats : chaque match terminé sur tablette met à jour la poule ou le tableau dans
  l'application par l'avis `match_finished` de l'abonnement `onRemoteActivity`
  ([ADR-0022](adr/0022-fonctions-du-poste-contrat.md)). Les signatures apparaissent dans
  Poule → Signatures et Tableau → Signatures.
- Audit : chaque score est tracé dans `score_audit_log` (arbitre, IP, poule). Un conflit
  d'IP est signalé.

## 4. API REST

Origine : `docs/REMOTE_SCORE_GUIDE.md` § 7 (REST principales).

| Méthode  | Route                                                | Rôle                                                                                    |
| -------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------- |
| GET      | `/api/session`                                       | Session active (arme, options, règles d'entraînement)                                   |
| GET      | `/api/server-info`, `/api/config`                    | Infos serveur                                                                           |
| GET      | `/api/arenas`, `/api/arenas/:id`                     | État des arènes                                                                         |
| GET      | `/api/arenas/:id/matches`                            | Matchs de l'arène                                                                       |
| GET      | `/api/arenas/:id/pool-data`, `/pool-order`           | Feuille de poule                                                                        |
| GET      | `/api/arenas/:id/obs-json`                           | Données overlay (`:id` = `arena{N}`)                                                    |
| GET/POST | `/api/arenas/:id/black-cards[/:fencerId/cancel]`     | Cartons noirs                                                                           |
| POST     | `/api/auth/login/:arenaId`                           | Connexion arène                                                                         |
| POST     | `/api/matches/:id/score`                             | Sauvegarde intermédiaire du score                                                       |
| POST     | `/api/matches/:id/finish`                            | Fin de match (scores, cartons, vainqueur imposé, carton noir)                           |
| POST     | `/api/matches/:id/fencers/:fencerId/signature`       | Signature tableau                                                                       |
| POST     | `/api/pools/:poolId/fencers/:fencerId/signature`     | Signature poule                                                                         |
| POST     | `/api/pools/:poolId/matches/:matchId/score`          | Score depuis la feuille de poule                                                        |
| POST     | `/api/ocr/pool-sheet`                                | OCR d'une feuille de poule                                                              |
| POST     | `/api/sync`                                          | Rejeu de la file hors-ligne                                                             |
| GET      | `/api/bracket`, `/api/competitions/:id/results-data` | Tableau, résultats                                                                      |
| GET      | `/api/referees/rotation-report`                      | Rapport de rotation des arbitres                                                        |
| GET/POST | `/api/checkin/*`, `/api/trainer/*`, `/api/register*` | Appel, formateurs, inscription                                                          |
| POST     | `/api/competitions/:id/self-checkin`                 | Pointage autonome (`{ license, birthDate: 'AAAA-MM-JJ' }`), tireur non pointé seulement |
| POST     | `/api/arenas/arena{N}/slot`                          | Sous-piste d'une tablette (clé `bp_screen_id`, voir § 7)                                |
| POST     | `/api/arenas/:id/finish`                             | Fin de match d'une arène (même 409 que `/api/matches/:id/finish`)                       |

REST utilisé par la tablette d'arbitrage : `GET /api/session`, `GET /api/tts-config`,
`GET /api/arenas/:id/matches`, `GET /api/arenas/:id/black-cards`,
`POST /api/arenas/:id/black-cards/:fencerId/cancel`, `POST /api/matches/:id/score`,
`POST /api/matches/:id/finish`, `POST /api/matches/:id/fencers/:fencerId/signature`.

Routes d'administration (`/api/session/start|stop`, `/api/debug`) : limitées à la machine
locale. Scores validés (entiers 0 à 50), limitation du nombre de soumissions par minute.

## 5. Socket.IO

Origine : `docs/REMOTE_SCORE_GUIDE.md` § 7 (Socket.IO).

| Client → serveur                                                                             | Rôle                             |
| -------------------------------------------------------------------------------------------- | -------------------------------- |
| `join_arena`, `join_pool`, `join_team_arena`, `dashboard:subscribe`                          | Abonnements                      |
| `client:register`, `client:pong`, `client:battery`                                           | Suivi des écrans                 |
| `arena_control`                                                                              | Commandes d'arbitrage (voir § 6) |
| `team_touch`, `team_timer_start`, `team_timer_pause`, `team_advance_bout`, `team_reset_bout` | Sabre Laser équipe               |

| Serveur → client                                                      | Rôle                                                                  |
| --------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `arena:{id}:update`                                                   | État de l'arène (match, score, chrono, cartons, mort subite, options) |
| `arena:{id}:card_announcement`, `:exit_announcement`, `:coin_flip`    | Annonces et tirage au sort                                            |
| `team_arena_state`                                                    | État Sabre Laser équipe                                               |
| `rankings:update`, `pools:update`, `matches:update`, `bracket:update` | Kiosk / dashboard                                                     |
| `server:command`                                                      | Thèmes, identification, ping, rechargement                            |
| `logo:update`, `wallpaper:update`, `tts:update`, `kiosk:note`         | Personnalisation                                                      |
| `auth_error`, `error`                                                 | Erreurs                                                               |

## 6. Protocole de l'interface d'arbitrage (`arena_control`)

Origine : `docs/ARBITRAGE.md` § 7.

Socket.IO, événement unique `arena_control` `{ arenaId, action, ... }` (auth par cookie
d'arène, sauf `toggle_swap`).

| `action`                                       | Émis par | Effet serveur                                                                                                                                 |
| ---------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `select_match`                                 | tablette | Assigne le match à l'arène, remet cartons/touches/sorties à zéro.                                                                             |
| `start` / `pause`                              | tablette | Statut de l'arène.                                                                                                                            |
| `update_score`                                 | tablette | Scores, cartons, zones touchées, état mort subite (anti-rebond). Appareil maître en ligne : cartons ajoutés ignorés, tablette resynchronisée. |
| `update_timer` / `pause_timer` / `reset_timer` | tablette | Diffusion du chrono ; dernier chrono sauvegardé avec l'arène (reprise au redémarrage).                                                        |
| `waiting_overtime`                             | tablette | Égalité en attente de temps supplémentaire.                                                                                                   |
| `coin_flip`                                    | tablette | Animation de tirage au sort sur l'arène.                                                                                                      |
| `add_card`, `arena_exit`                       | tablette | Cartons / sorties (`add_card` refusé si l'appareil maître est en ligne).                                                                      |
| `card_announcement`, `exit_announcement`       | tablette | Annonce à l'écran d'arène.                                                                                                                    |
| `dt_call` / `dt_cancel`                        | tablette | Notification DT dans l'application ; `incident` = `material` ou `other` transmet le motif et marque le combat interrompu.                     |
| `resume_incident`                              | tablette | Lève l'interruption du combat (matériel, autre) tenue par le serveur ([ADR-0105](adr/0105-incident-arbitrage.md)).                            |
| `change_referee`                               | tablette | Change l'arbitre du match.                                                                                                                    |
| `finish`, `next`, `reset_scores`               | tablette | Fin, match suivant, remise à zéro.                                                                                                            |
| `toggle_swap`                                  | arène    | Inverse l'affichage.                                                                                                                          |

Diffusion vers les écrans : `arena:{id}:update`, `arena:{id}:card_announcement`,
`arena:{id}:exit_announcement`, `arena:{id}:coin_flip`, `server:command` (thèmes,
identification d'écran, ping).

## 7. Interface d'arbitrage : détails d'implémentation

Origine : paragraphes techniques de `docs/ARBITRAGE.md` §§ 1 à 6. Les numéros de section
ci-dessous sont ceux de ce guide.

### § 2. Sous-pistes

**Tour en vagues** (ordre des matchs « waves » ou « waves_classic » de la formule, tournoi
des rapières compris, ADR-0043), pendant les vagues : seuls les matchs de la vague active
sont proposés, et plusieurs tablettes peuvent arbitrer en même temps des matchs différents de
la même piste. Chaque tablette reçoit une **sous-piste** (`POST /api/arenas/arena{N}/slot`,
clé `bp_screen_id`) : `arena{N}`, puis `arena{N}s2`, `arena{N}s3`… (10 au plus), affichée
« Arène N · 2 ». Une sous-piste a son propre score, chrono et cartons, partage le mot de
passe et la poule de la piste, et ne propose pas les matchs chargés sur les autres
sous-pistes. La tablette garde sa sous-piste au rechargement ; elle en change (rechargement
automatique) à l'affichage de la liste si une vague est lancée ou terminée. À la fin des
vagues, les sous-pistes sans match en cours sont supprimées. L'écran d'arène `/arene{N}`
n'affiche que la piste elle-même.

**Plusieurs tablettes sur une piste de poule, tous modes** (#2300) : une tablette qui ouvre
`/arene{N}/arbitre` alors qu'une autre tablette connectée tient déjà la piste reçoit une
sous-piste, comme pendant les vagues d'un tour en vagues : elle arbitre un autre match de la
poule sans couper celui de la piste. Un match ouvert ou lancé sur une arène n'est proposé ni
rechargé sur les autres ; un match seulement préchargé sur la piste et ouvert sur une
sous-piste fait passer la piste au match suivant. Une tablette absente (fermée, éteinte) ne
bloque rien : la suivante reprend la piste et son match en cours. Une tablette sans match
ouvert revient sur la piste dès qu'elle est libre, et sa sous-piste vide est supprimée. Pas
de sous-piste en tableau, en entraînement ni en Mode Club (une tablette de plus rejoint la
piste, comme avant). L'écran d'arène `/arene{N}` et l'appareil de piste (Cyrano, OPP2)
suivent la piste seule.

### § 3.1 et § 3.2. Mémorisations de la tablette

- Mode daltonien (👁, #2472) : `bpApplyColorVision` (`common.js`), classe `colorblind` sur `<html>` et `<body>`, persistant par `localStorage bp_colorblind` ; `?cb=1` / `?cb=0` dans l'URL de toute page distante.
- Côtés : l'écran d'arène peut aussi inverser son affichage (`toggle_swap`).

### § 3.4. Cartons

- **Barème du Sabre Laser** (+3 / +5) : provisoire, en attendant l'arbitrage de #2208 (les
  livrets ASL-FFE 2026-2027 ne le donnent pas). Le domaine applique le même barème
  (`WEAPON_CARD_CONFIGS[LASER]`, `src/shared/domain/penalties/cards.ts`), parité testée
  (`refereeCards.test.ts`) ; l'escalade par groupe relève de #2209.
- **Carton avant le départ du chrono** (B/J/R, toutes armes) : le match s'ouvre chrono arrêté
  et les touches de pénalité comptent ; **Démarrer** lance ensuite le chrono (#2300).
- **Vainqueur du P-noir** : meilleur score ; à égalité, le mieux classé au départ ; sinon
  tirage au sort (`passivityWinner`, `src/shared/domain/match/matchEndValidation.ts` ; copie
  servie aux tablettes dans `src/remote/js/refereeCards.js`, parité testée). Au tableau, dès
  M15 (FFE, règlement de l'arbitrage 4.3.2), « au départ » = rang du tirage du tableau en
  cours, envoyé par le serveur (`passivityRanks` de la mise à jour d'arène,
  `passivityUsesTableauSeed`) ; en poule, en M13 et moins, ou sans rang du tirage,
  classement initial de l'épreuve.
- **Pas de carton P à 14:14** (t.124.3) : à une touche du score limite des deux côtés, **P**
  est refusé avec un message (`passivityCardAllowed`, score limite `scoreLimit` envoyé par le
  serveur dans la mise à jour d'arène). Relais par équipes : même règle à 44:44 (cible
  finale − 1), refusée par le moteur (`passivity_at_last_touch`).
- **Carton noir** : visible seulement si `blackCardEnabled`. Statut `EXCLUDED`, motif
  enregistré.
- **Sélecteur de motif** : option `cardAnnounce`. Le domaine (`determineCardType`,
  `src/shared/domain/penalties/cards.ts`, cartons des relais par équipes) applique t.165 à t.169
  complets ; motifs et groupes de la tablette (`src/remote/js/refereeFaults.js`) et du
  domaine : parité testée. Le motif est annoncé sur l'écran d'arène (`card_announcement`).
- Récidive du 3ᵉ groupe au Sabre Laser : la tablette ouvre la confirmation du carton noir,
  comme le bouton **N** (#2209).

### § 3.5. Chronomètre

- Durée : `defaultPoolTimerSeconds` en poule, `defaultTableTimerSeconds` en tableau (180 s
  par défaut). Mode entraînement : durée personnalisée.
- Rafraîchissement de la page pendant un match : le temps restant est mémorisé sur la
  tablette (`localStorage bp_referee_timer_<arène>`, 6 h max).
- Redémarrage de l'application pendant un match : le serveur rend le dernier chrono
  sauvegardé de l'arène (à l'arrêt, jamais relancé), voir [CYRANO.md](CYRANO.md) § 2 quater.
- Le temps est diffusé chaque seconde à l'écran d'arène.

### § 3.6. Mort subite

Mort subite Challenger + temps supplémentaire peuvent se cumuler (`challenger_supplementary`) :
30 s, zone C uniquement.

### § 3.7. Sortie d'arène

Enregistrée dans `match_arena_exits`.

### § 3.9. Fin de match

**Confirmer** : `POST /api/matches/:id/finish` → vainqueur (`decideMatchWinner`,
`src/shared/domain/match/matchEndValidation.ts`, règles communes avec l'appareil Cyrano) :
adversaire du tireur au carton noir, sinon meilleur score, sinon tirage au sort / P-noir,
sinon priorité → enregistrement par la commande `recordScore` du moteur (session, base et
journal), diffusion `match_finished`. Scores hors 0 à 50 refusés (`invalid_scores`). Score
refusé par le moteur (règle du score, tableau tiré, tour suivant joué, match absent de la
session) : `409 score_refused` avec le code et le message, rien n'est écrit, le match reste en
cours ; le DT corrige au poste (#2151). Vaut aussi pour un refus à l'écriture après le
contrôle préalable : l'arène n'est pas avancée (score et état d'avant rétablis).
`POST /api/arenas/:id/finish` rend le même 409 ; l'action socket `finish` répond par `error`
(`score_refused`, `code`, `message`). Un match validé par erreur se rappelle par PREV : bouton
**Match précédent** de la liste des matchs (dans les 3 min suivant la fin, aucun combat en
cours), le serveur répond par un succès ou par le motif du refus (notification). Le bouton n'est
affiché que si le réglage du poste `developerMode` (« Mode développeur », éteint par défaut, #2378)
est allumé : la tablette le lit dans `GET /api/session` à son chargement (classe `dev-on`).

Sabre, tableau à 15 : à 8 touches, le serveur envoie `sabre_break` ; la tablette arrête le
chrono et lance la minute de repos (t.39.1), puis rétablit le chrono d'avant (CYRANO.md § 5).

Option `signTableauMatches` : écran de signature avant le match suivant (signatures dans
`de_match_signatures`).

### § 3.10. Barre arbitre

Visible si `refereeFeatureEnabled`. **Changer** → `change_referee` (mise à jour en base et
dans l'application organisateur).

### § 4. Signatures de poule

Signatures stockées dans `pool_signatures`. Toutes les signatures enregistrées : poule
verrouillée, API `409 signatures_locked`.

### § 5. Mode hors-ligne

Service Worker (`/sw.js`). Chaque sauvegarde de score (`POST /api/matches/:id/score`) qui
échoue est placée dans une file IndexedDB (`OfflineQueueInline`). Socket.IO se reconnecte
seul (200 ms → 5 s).

### § 6. Appareil de piste maître

Appareil **maître et en ligne** : l'appareil fait foi. La tablette ne peut plus ajouter ni
points ni cartons (jaune, rouge, noir, P) ; une notification l'explique. Le retrait (appui
long sur le bouton carton, −1) reste permis pour corriger. Le serveur refuse aussi tout point
ou carton ajouté depuis la tablette ; un carton noir refusé (appareil passé en ligne entre
temps) est retiré et le combat continue. Protocole : [CYRANO.md](CYRANO.md).

Mode Club en séance (#1872) : en arrivant sur la piste, la tablette demande la carte de club
du tireur A puis du tireur B (caméra ou code en clair, chaque carte peut être passée) ;
bouton **Cartes** pour recommencer. Voir [MODE_CLUB.md](MODE_CLUB.md).

## 8. Scénarios de match : traces en base

Origine : `docs/SCENARIOS_MATCH.md`.

| Scénario                            | Détail technique                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 6. Sortie d'arène                   | Enregistrée dans `match_arena_exits`.                                                                    |
| 8. Carton noir                      | Statut `EXCLUDED`, motif `black_card`. Prérequis : `blackCardEnabled`.                                   |
| 11. Match de tableau avec signature | Option `signTableauMatches` ; chrono `defaultTableTimerSeconds` ; signatures dans `de_match_signatures`. |
| 15. Fin de poule                    | Signatures dans `pool_signatures`.                                                                       |
| 16. Sabre Laser équipe              | `teamFormat = 'laser-arena'`.                                                                            |
| 3. Cartons avec motif               | Récidive du 3ᵉ groupe : confirmation du carton noir (#2209).                                             |
| 17. Poule corrigée après le tirage  | Poules et classement figés dès que le tableau est tiré (#1996).                                          |

## 9. Télécommande TV : architecture

Origine : `docs/TELECOMMANDE_TV.md` (vue d'ensemble, « Architecture technique »).

```
PC organisateur
      │  IPC
      ▼
 Main process (Electron)
      │  Socket.IO broadcast
      ▼
 Serveur remote (port 8066)
      │  WebSocket
      ├──► TV Arène 1  (http://<ip>:8066/arene1)
      ├──► TV Arène 2  (http://<ip>:8066/arene2)
      ├──► Kiosk       (http://<ip>:8066/kiosk)
      └──► Lobby       (http://<ip>:8066/lobby)
```

La télécommande passe par le serveur Socket.IO déjà utilisé pour les arbitres (port 8066 par
défaut).

### Enregistrement des clients

Quand un navigateur ouvre `/arene1`, `/lobby`, `/kiosk` ou `/public`, il émet automatiquement
via Socket.IO :

```js
socket.emit('client:register', { clientType, arenaId, userAgent });
```

Le serveur stocke le client dans `connectedClients: Map<socketId, ConnectedClient>` et notifie
le renderer Electron par l'abonnement `onRemoteClients` du contrat d'API. Le signe de vie
(heartbeat) est de 30 s : vert sous 35 s, orange de 35 s à 2 min, gris au-delà.

### Commandes serveur → client

```ts
type TVCommand =
  | { type: 'refresh' }
  | { type: 'navigate'; url: string }
  | { type: 'message'; text: string; duration?: number }
  | { type: 'ping' };
```

Chaque client écoute `socket.on('server:command', cmd => { ... })` et réagit immédiatement.
« Tout actualiser » envoie un `reload` à tous les écrans.

### Contrat d'API (renderer → main → serveur)

| Opération                                                            | Description                                  |
| -------------------------------------------------------------------- | -------------------------------------------- |
| `listRemoteClients`                                                  | Liste tous les écrans enregistrés            |
| `sendClientCommand`                                                  | Commande vers un seul écran (socketId)       |
| `broadcastClientCommand`                                             | Commande vers tous les écrans                |
| `renameRemoteClient` / `identifyRemoteClient` / `setClientKioskMode` | Nom, identification, mode kiosque d'un écran |
| `onRemoteClients` (abonnement)                                       | Push temps réel quand la liste change        |

Droit `remote:admin`, jamais servi sur le réseau
([ADR-0022](adr/0022-fonctions-du-poste-contrat.md)).

## 10. Sécurité : partie développeur

Origine : `docs/SECURITE_SAISIE_DISTANTE.md`. Le guide garde la partie organisateur.

### Certificat et mots de passe

- Certificat auto-signé généré au premier démarrage HTTPS, conservé dans
  `<userData>/certs/` (`server.pem`, `server.key`), valable 10 ans.
- Mots de passe (arène, appel, vue DT) : 8 caractères minimum, stockés en mémoire
  uniquement, hachés avec scrypt salé. Sessions valables 8 h, invalidées à chaque
  changement de mot de passe. Cookies HttpOnly `SameSite=Strict`, `Secure` en HTTPS.
- Origines HTTP et Socket.IO restreintes au réseau local.

### Protections automatiques

| Menace                                       | Protection                                                                                                                                |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Force brute                                  | 5 essais/min par IP, 20/min par arène ou appel ; blocage progressif après 5 échecs (30 s, doublé, max 15 min) ; alerte dans le diagnostic |
| Action sans mot de passe                     | Toutes les actions de score (HTTP et Socket.IO) vérifient la session de l'arène                                                           |
| Page web tierce (CSRF, WebSocket cross-site) | Origine étrangère refusée                                                                                                                 |
| Saturation                                   | 30 connexions Socket.IO max par IP ; 20 événements/s par connexion (rafale 40) ; corps JSON 4 Ko sur les routes de connexion              |

L'IP client est celle de la connexion TCP. `X-Forwarded-For` est ignoré, sauf derrière un
reverse proxy de confiance (`setTrustProxy(true)`).

### Vue DT (ADR-0020)

Consultation de l'épreuve dans un navigateur du réseau de la salle : espace de noms Socket.IO
`/api` du serveur distant (contrat d'API, `docs/API_CONTRACT.md`).

- Fermée par défaut ; ouverte par la commande `configureDtView`, mot de passe obligatoire.
- Connexion : `POST /api/dt/login` (mêmes limites que l'appel, plus 60 requêtes/min par IP sur
  `/api/dt/*`), cookie `bp_dt_token` (`HttpOnly`, `SameSite=Strict`, 8 h). Poignée de main de
  `/api` refusée sans jeton valide.
- Fermeture ou nouveau mot de passe : jetons invalidés, vues ouvertes déconnectées.
- **Lecture seule** : aucune commande, épreuve du serveur seulement. Les postes clients
  (comptes `assistant`, ADR-0029) passent par le même `/api` avec leur propre jeton : voir
  [SECURITE_SAISIE_DISTANTE.md](SECURITE_SAISIE_DISTANTE.md#postes-clients-comptes-assistant).
- Mêmes plafonds que les autres sockets (30 connexions par IP, 20 événements/s, rafale 40).

### Données personnelles (#1194)

Aucune réponse REST (`res.json`) ni aucun paquet Socket.IO ne contient de date de naissance,
de licence (tireurs, `code` des arbitres) ou d'IP de tablette (`ipAddress` du journal). Les
photos ne sont diffusées par Socket.IO que si l'affichage des photos est activé, jamais en
REST. Filtrage central : `src/main/remote/publicDto.ts` (middleware `publicJson`, encodeur
Socket.IO `createPublicParser`).

Noms abrégés en option (RGPD, #1882) : Paramètres → Confidentialité → Noms sur le réseau
(`DUPONT L.` ou `D. L.`), appliqué à chaud à toutes les pages. Voir [RGPD.md](RGPD.md).

### IPC fichiers (processus principal, #1146)

- Le renderer ne peut lire/écrire que des chemins renvoyés par une boîte de dialogue native
  (`dialog:openFile`, `dialog:saveFile`) ou par le menu Importer (`.bpf`).
  `src/main/pathAuthorization.ts` les mémorise (10 min, 200 max, sens lecture/écriture).
- `file:writeContent`, `file:exportPhotos/importPhotos`,
  `file:exportFencersArchive/importFencersArchive`, `file:printHtmlToPDF` refusent tout autre
  chemin, les liens symboliques, les extensions exécutables en écriture (`.exe`, `.sh`,
  `.js`…) et exigent `.zip` / `.bpf` / `.pdf` selon l'usage.
- Imports ZIP bornés (surchargeables : `BP_ZIP_MAX_FILE_BYTES` 50 Mo, `BP_ZIP_MAX_ENTRIES`
  5000, `BP_ZIP_MAX_UNCOMPRESSED_BYTES` 200 Mo, `BP_ZIP_MAX_ENTRY_BYTES` 20 Mo,
  `BP_IMPORT_MAX_FENCERS` 20000) ; entrées `..`, absolues ou avec `\` ignorées ;
  `fencers.json` validé (tableau, champs texte bornés) avant `upsertFencersByLicense`.

### CSP des pages distantes (#1149)

- Chaque page HTML est servie par `sendHtmlPage` (`src/main/remote/csp.ts`) : nonce aléatoire
  (16 octets) ajouté à tous les `<script>`/`<style>`, en-tête `script-src 'nonce-…' 'self'`
  **sans `'unsafe-inline'`**, `object-src 'none'`, `base-uri 'self'`,
  `connect-src 'self' ws: wss:`. Les `.html` ne sont plus servis en statique brut.
- Plus de handlers inline (`onclick=`…) ni de `javascript:` : délégation `data-click` /
  `data-change` / `data-input` + `data-args` (JSON, `"$el"`, `"$value"`) dans `common.js`.
  Les cibles sont des fonctions globales de la page (`window.refereeApp` pour l'arbitre).
  Nouvelle page avec action : charger `/common.js` et utiliser ces attributs ; les arguments
  dynamiques passent par `escHtml(JSON.stringify([...]))`.
- `style-src` garde `'unsafe-inline'` (attributs `style=` trop nombreux, voir #1157).
- `BP_CSP_REPORT_ONLY=1` : politique stricte en mode rapport seul (diagnostic d'une casse sur
  le terrain). Pas d'endpoint `/csp-report` : le navigateur journalise les violations en
  console.
- Test `csp.test.ts` : nonce sur chaque script, aucun handler inline dans `src/remote` ni
  dans les pages générées, chaque `data-click` statique cible une fonction définie.

### Performance des pages distantes (#1151)

- Au démarrage, `remote/pageStore.ts` extrait chaque `<script>` inline (client socket.io
  compris) vers un asset `/_a/<hash>.js` (`Cache-Control: public, max-age=31536000,
immutable`, dédupliqué entre pages) ; plus aucun script inline ⇒ CSP fixe
  `script-src 'self'` (sans nonce). Une page qui garde un bloc inline non extractible (ex.
  JSON) retombe sur le nonce par réponse (#1149).
- Pages et `common.js`/`i18n.js`/`app.js`/`styles.css` sont pré-compressés (brotli q9 + gzip),
  servis selon `Accept-Encoding` (q-values), avec `ETag` + `Cache-Control: no-cache` (304 au
  rechargement) et `Vary: Accept-Encoding`.
- Les réponses `res.json()` > 1 Ko sont compressées en gzip (`jsonCompression`).
- Mesure (Chromium, `referee.html` complet, socket.io inclus) : ~60 Ko au premier chargement
  contre ~220 Ko avant (chiffre de l'issue) ; test `pageStore.test.ts` : page + assets brotli
  < 60 Ko.
- Service worker : cache `bellepoule-referee-v6` ; les assets `/_a/*` sont mis en cache à la
  volée (réseau d'abord, repli cache hors-ligne).

### Kiosque sans polling (#1152)

- `kiosk.html` n'interroge plus le serveur périodiquement (avant : session/pools 15 s,
  tableau 15 s, logo 30 s, ETA 30 s). Chargement initial, puis rechargement sur événements
  Socket.IO : `kiosk:data` (toute écriture en base via `DatabaseManager.onChange`, mise à
  jour d'une piste, début/fin de session ; regroupé sur 300 ms par `notifyKioskData`),
  `bracket:update`, `logo:update`.
- Resynchronisation complète à la **reconnexion** Socket.IO, au retour de **visibilité** de
  la page et à l'événement `online` ; en cas d'échec de chargement : backoff exponentiel (1 s
  → 30 s) avec jitter.
- Les timers d'animation (barres de progression, pan du tableau) ne travaillent pas quand la
  page est masquée. Remplacement par `requestAnimationFrame`/CSS non fait.
- Mesure (Chromium + serveur Socket.IO réel, kiosque inactif) : 0 requête HTTP en 15 à 40 s ;
  7 requêtes de rechargement par événement `kiosk:data` ; 7 après coupure/reprise du réseau.
- Tests : `kioskNoPolling.test.ts`, `remoteScoreServer.test.ts` (`kiosk:data`).

### Polices embarquées (#1153)

- Inter variable (OFL, latin + latin-ext, `font-display: swap`) est servie localement :
  `src/renderer/assets/fonts/` (bundle webpack) et `src/remote/fonts/` +
  `src/remote/fonts.css` (pages kiosque/dashboard, `/fonts/*` en cache 1 an, préchargement
  `Inter-latin`, précache du service worker v7). DSEG7 était déjà embarquée.
- Plus aucun hôte Google Fonts : retirés des CSP (`main.ts`, `index.html`, `remote/csp.ts`),
  des `preconnect` et de `design.css` ; aucune IP d'appareil envoyée à un tiers, rendu
  identique hors-ligne.
- zh-HK : Inter ne couvre pas le CJK ; les piles `font-family` retombent sur les polices
  système, comme avant.
- Test : `embeddedFonts.test.ts` ; vérifié dans Chromium : seul l'hôte local est contacté et
  Inter se charge.
