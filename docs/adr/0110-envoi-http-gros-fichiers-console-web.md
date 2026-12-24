# ADR-0110 — Console web : les gros fichiers de données partent par un envoi HTTP authentifié

- **Statut** : Acceptée (merge de la PR #2990, 2026-12-24, par klinnex) ; avant : Proposée. Approche « envoi HTTP authentifié » choisie par le mainteneur le 2026-12-24 (réponse à la question sur les gros fichiers) ; texte validé par le mainteneur le même jour (réponse « Valider et pousser en draft »). Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge)
- **Date** : 2026-12-24
- **Tickets** : #2776 (limite de taille de message d'[ADR-0107](0107-sauvegarde-a-la-demande-serveur-pi.md) § 5 : un `.bpm` de plus de 750 Ko environ ne passe pas depuis le navigateur)
- **Complète** : [ADR-0022](0022-fonctions-du-poste-contrat.md), [ADR-0054](0054-amendement-0029-rbac-granulaire.md) § 8, [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md). **Amende en place** : [ADR-0021](0021-services-plateforme.md) (forme du contenu binaire), [ADR-0029](0029-multi-poste-roles-bail.md) et [ADR-0060](0060-mode-serveur-application-web.md) (routes du serveur de la console), [ADR-0107](0107-sauvegarde-a-la-demande-serveur-pi.md) § 5 (voir « Amendements »)

## Contexte

Le contrat accepte des fichiers de données jusqu'à `MAX_DATA_FILE_BYTES` = 100 Mio, en base64 (`src/shared/api/contractFiles.ts`). La console web les envoie en un seul message Socket.IO, or `stationServer.ts` limite un message entrant à `maxHttpBufferSize: 1e6` : au-delà de ~750 Ko de fichier, la connexion est coupée. Seuls les messages **entrants** sont bornés.

Relever cette limite n'est pas sûr (contrôle d'ADR, reproduit) : elle est globale au serveur et l'espace Socket.IO `/` n'exige aucun jeton (seul `/api` en exige un, à la poignée de main). Un client **sans compte** pourrait envoyer des messages de ~130 Mo : 3 connexions ont porté la mémoire de 53 à 710 Mo, de quoi épuiser un Pi de 2 Go. La limite de 1 Mo est donc aussi une protection, à garder.

Hors `--server` (poste de bureau en Client-Serveur), `wsAccountRefusal` refuse déjà les opérations de fichiers : ces opérations ne sont servies à distance qu'en `--server`.

## Décision

1. **Une route HTTP d'envoi**, `POST /api/upload/:operation`, **en `--server` seulement** (comme l'application web et le changement du mot de passe initial, ADR-0060). Elle est montée **après `networkGate` (ADR-0080) et avant tout analyseur de corps** (`express.json` global). Seul `Content-Type: application/octet-stream` est accepté (`415` sinon, sans lecture du corps).
2. **Corps** : 4 octets (longueur `N`, grand-boutiste, `N` ≤ 1 Mio), puis `N` octets de JSON UTF-8 (le reste de l'entrée de l'opération : mot de passe, identifiants, correspondances…), puis le **fichier brut**. Ni mot de passe ni entrée dans l'URL ni dans un en-tête : rien qui finisse dans un journal d'accès, un mandataire ou une trace d'erreur. Le champ `content` est interdit dans le JSON ; le serveur le remplit depuis le fichier.
3. **Liste fermée, par noms** : `openCompetitionFile`, `importFencersArchive`, `importFencerPhotos`, `importClubPhotos`, `getClubCompetitionImportPreview`, `importClubCompetition`, `importClubBackup` (le `.bpclub` ; `restoreClubBackup` n'est pas un envoi). Les autres opérations de `contractFiles.ts`, `listFederalFiles` (plusieurs fichiers, reste limité à 1 Mo par Socket.IO), `importArtisticChoreography` et `importStripDevices` (petits, texte ou 4 Mio) : `unknown_operation`. Garde-fou : un test lit le contrat, et toute opération de `contractFiles.ts` dont l'entrée porte un `content` base64 doit être dans la liste ou dans une liste d'exclusion écrite à côté, sinon il échoue.
4. **Ordre des contrôles** : (1) session du cookie `bp_station_token` (`HttpOnly`, `SameSite=Strict`) résolue comme à la poignée de main de `/api`, sans quoi `401` ; pas d'en-tête `Authorization` (aucun client n'en a besoin) ; (2) `Origin` **exigé** et accepté par `isAllowedOrigin` comme à la poignée de main (`SameSite=Strict` ignore le port ; une origine absente est refusée par cette route à part), sans quoi `403` ; (3) `Content-Type: application/octet-stream`, sans quoi `415` ; (4) opération de la liste, sans quoi `404` `unknown_operation` ; (5) **droit de l'opération** pour ce compte (porte sans l'épreuve, que le corps seul donne), sans quoi `403` `permission_denied` et journal de sécurité ; (6) créneau d'envoi pris, sans quoi `429` ; puis (7) lecture du **préambule** (longueur `N` ≤ 1 Mio, sans quoi `413` ; JSON invalide ou `content` présent : `400` `invalid_input`) ; (8) **porte complète** avec l'entrée (portée de l'épreuve, bail) ; (9) lecture du **fichier** ; (10) porte de nouveau (§ 5). Les contrôles (1) à (6) n'ont lu aucun octet du corps ; le client web garde le mode `cors` par défaut et l'application ne pose pas `Referrer-Policy: no-referrer`, pour que le navigateur envoie `Origin`. Le type `application/octet-stream` force en plus un contrôle préalable du navigateur pour toute autre origine.
5. **Une seule porte, un seul moteur** : la porte de `wsAdapter.ts` (droit de l'opération, portée de l'épreuve, bail, compte relu, journal de sécurité des refus ADR-0054 § 8, et les filtres de sortie `withoutNetworkPaths`, `onlyVisible`, `onlyClubWeapons`) est **extraite en une fonction commune** appelée par les deux voies ; aucune règle dupliquée. Au contrôle (10), juste avant l'exécution, la **session du cookie est résolue de nouveau** en plus de la porte : compte révoqué, mot de passe changé (jeton révoqué) ou droit retiré pendant l'envoi : refus `permission_denied` (`401` si la session n'existe plus), rien d'exécuté (sur Socket.IO, c'est la fermeture du socket qui couvre ce cas). L'opération s'exécute par `invoke` avec le contexte du compte (`author` = `compte@session`) ; la réponse est la même enveloppe `{ ok, data | error }`. Statuts : `200` enveloppe (réussie ou erreur du moteur) ; hors `200`, l'enveloppe d'erreur est aussi dans le corps : `400` entrée invalide (`invalid_input`, comme `415` et `413`), `401` sans session et `403` droit ou origine (`permission_denied`, ou le code que rend la porte : `scope_denied` pour une épreuve hors portée, `lease_required` pour un bail manquant, comme sur Socket.IO), `404` opération absente (`unknown_operation`), `408` inactivité ou durée dépassée (`invalid_input`, rendu par la route avant le délai de Node), `413` trop gros, `415` type, `429` envoi occupé (`upload_busy`), `500` écriture impossible (`write_failed`).
6. **Bornes et mémoire** : le corps est compté en lecture et refusé au-delà de `4 + 1 Mio + MAX_DATA_FILE_BYTES` (`413`, `invalid_input`, connexion fermée). Les limites de format de chaque opération s'appliquent après : **ZIP et classeurs : 50 Mio** (`invalid_file` au-delà), `.bpm` : 100 Mio. **Un seul envoi à la fois** : le créneau est pris après la porte et avant la lecture ; un second reçoit `429`, enveloppe `upload_busy` (code `conflict` ajouté au catalogue), sans lecture. Délai d'inactivité de 30 s sans octet, durée maximale de **4 min**, propre à la route et plus courte que le `requestTimeout` de Node (300 s, contrôlé toutes les 30 s, qui répond `408` sans corps) pour que l'enveloppe soit rendue : 100 Mio en 4 min demandent environ 3,5 Mbit/s ; le créneau est libéré à la fin, à la coupure du client et à l'expiration. Le débit par IP existant ne s'applique pas à cette route ; elle est bornée par ces règles. **Mémoire** : mesure de contrôle de **~4,5 fois** la taille du fichier (relu, base64, redécodé, déchiffré : 471 Mio pour 100 Mio), un envoi à la fois et appelant authentifié ; à mesurer sur un Pi réel.
7. **Fichier temporaire** : dossier de données, nom imposé par le serveur (`.upload-<aléa>`), droits `0600`, supprimé en fin de requête (réussie, échouée ou coupée) ; les `.upload-*` restants sont purgés au démarrage du serveur. Écriture impossible (disque plein) : `write_failed`, rien d'exécuté.
8. **Transport Socket.IO inchangé** : `maxHttpBufferSize` reste à 1 Mo sur tous les serveurs ; aucun nouvel espace Socket.IO ni canal `ipcMain.handle`.
9. **Client web** : `WsClient` envoie par HTTP une opération de la liste dont le **fichier fait plus de 512 Kio** (octets, avant base64), transparent pour les écrans (mêmes opérations du contrat, même résultat, mêmes erreurs, y compris les réponses non enveloppées de `networkGate`, traduites) ; en dessous, voie Socket.IO inchangée. Délai long : **5 min** pour l'appel entier (envoi, au plus 4 min, et exécution) ; une réponse non enveloppée (`networkGate`, `408` de Node) est traduite en `unavailable`. Fichier de plus de 100 Mio : refus avant envoi (`invalid_input`). Le bureau (IPC) n'est pas concerné.
10. **Pas de téléversement par morceaux** ni de reprise : un fichier = une requête.
11. **Contrat** : aucune opération ajoutée ni modifiée (la route n'est pas une opération, docs/API_CONTRACT.md inchangé) ; un code ajouté : `upload_busy` (`npm run docs:mcp`). Route documentée dans docs/MODE_SERVEUR.md.

## Amendements (en place, validés par le mainteneur ; prennent effet avec le lot de code)

Chaque phrase changée est réécrite à sa place dans l'ADR amendée, suivie de _(Amendé le 2026-12-24 : remplace « … »)_ ; ce texte fait foi et n'est pas répété ici.

- **ADR-0021** : la phrase sur le contenu binaire (« même forme par IPC, JSON (MCP) et Socket.IO ») et celle sur les fonctions du poste servies au rôle `admin` en `--server` (« contenu base64, jamais de chemin »).
- **ADR-0029** : la liste des routes du serveur du poste en `--server` seulement (ajout de la route d'envoi).
- **ADR-0060** : « La route de changement du mot de passe du compte initial n'existe aussi qu'en `--server`. » (ajout de la route d'envoi).
- **ADR-0107** § 5 : la limite de taille de message, avec ses Conséquences et son Statut.

## Alternatives écartées

- **Relever `maxHttpBufferSize`** : écarté : reproduit dangereux, limite globale et espace `/` sans jeton.
- **Mot de passe ou entrée dans l'URL ou un en-tête** : écarté : fuite dans les journaux, taille bornée (correspondances d'import du club).
- **Route aussi hors `--server`** : écarté : les opérations de fichiers y sont refusées, la route n'y servirait à rien.
- **Téléversement par morceaux sur Socket.IO** : écarté : nouvelle opération, état serveur ; la route HTTP vérifie le jeton avant tout octet utile.
- **Ne rien faire** : écarté : le critère « sur un Pi neuf » d'ADR-0107 échoue dès qu'une base dépasse 750 Ko.

## Conséquences

- Ouvrir un `.bpm` (jusqu'à 100 Mio) ou importer un ZIP (jusqu'à 50 Mio) depuis le navigateur fonctionne, sans exposer le serveur à des messages volumineux avant authentification.
- `listFederalFiles` (plusieurs fichiers) et `importArtisticChoreography` (jusqu'à 4 Mio) restent limités à ~750 Ko depuis le navigateur ; non traité ici.
- À mesurer sur un Pi réel : durée et mémoire d'un envoi de 100 Mio.
- Comme pour ADR-0020 (« une coupure en cours d'appel rend `unavailable` »), le client traduit de même une coupure pendant l'envoi HTTP ; ADR-0100 (« contenu base64 ») reste vrai pour l'opération, pas pour le transport au-delà de 512 Kio.
- Documentation à corriger avec le code : docs/SERVEUR_RASPBERRY_PI.md (la limite de 750 Ko disparaît), docs/MODE_SERVEUR.md (route d'envoi).
- Tests exigés avec le code :
  - sans jeton ou avec un jeton périmé, **quel que soit le type** (dont `application/json` annoncé énorme) : `401` sans lecture du corps ; avec session : type autre qu'`octet-stream` : `415` ; `Origin` absent ou autre avec cookie valide : `403` ;
  - jeton valide sans le droit de l'opération : refus de la porte, journal de sécurité, corps non lu ; compte révoqué, mot de passe changé ou droit retiré pendant l'envoi : refus après lecture, rien d'exécuté ; `competitionId` du préambule hors portée : refus `scope_denied` à la porte complète, avant la lecture du fichier ; bail manquant : `lease_required` ;
  - longueur de préambule `N` > 1 Mio : `413` ; JSON de préambule invalide : `400` ;
  - opération hors liste : `unknown_operation` ; `content` dans le JSON : refus ; la liste servie égale la liste fermée, avec le garde-fou du contrat ;
  - route absente hors `--server` ; route derrière `networkGate` ;
  - corps trop gros : `413`, fichier temporaire supprimé ; ZIP de plus de 50 Mio : `invalid_file` ;
  - un envoi à la fois : le deuxième reçoit `upload_busy` sans lecture, puis passe après la fin du premier ; envoi lent coupé au délai d'inactivité, envoi trop long coupé à 4 min avec l'enveloppe `408`, créneau libéré ; coupure du client : créneau libéré, fichier supprimé ;
  - droits `0600` du fichier temporaire, purge des `.upload-*` au démarrage, disque plein : `write_failed` ;
  - mot de passe absent de l'URL et des journaux ;
  - envoi de bout en bout d'un `.bpm` de plus de 1 Mio (base chiffrée), même résultat et mêmes filtres de sortie que Socket.IO ; entrée de plusieurs centaines de correspondances d'import du club ;
  - `WsClient` : coupure pendant l'envoi HTTP traduite en `unavailable` ; HTTP au-dessus de 512 Kio, Socket.IO en dessous, refus avant envoi au-delà de 100 Mio, délai long, traduction des réponses non enveloppées ;
  - `maxHttpBufferSize` inchangé sur les trois serveurs ; la voie Socket.IO refuse toujours un message de plus de 1 Mo.
