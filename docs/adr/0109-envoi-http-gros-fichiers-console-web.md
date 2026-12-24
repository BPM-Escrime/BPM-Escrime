# ADR-0109 — Console web : les gros fichiers de données partent par un envoi HTTP authentifié

- **Statut** : Proposée. Approche « envoi HTTP authentifié » choisie par le mainteneur le 2026-12-24 (réponse à la question sur les gros fichiers) ; le détail ci-dessous est à valider avant le code. Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge)
- **Date** : 2026-12-24
- **Tickets** : #2776 (limite (a) d'[ADR-0107](0107-sauvegarde-a-la-demande-serveur-pi.md) § 5 : un `.bpm` de plus de 750 Ko environ ne passe pas depuis le navigateur)
- **Complète** : [ADR-0021](0021-services-plateforme.md), [ADR-0022](0022-fonctions-du-poste-contrat.md) (fichiers de données du contrat, 100 Mio, base64), [ADR-0060](0060-mode-serveur-application-web.md), [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md). **Amende ADR-0107** § 5 (a) et ses Conséquences (voir « Amendement »)

## Contexte

Le contrat accepte des fichiers de données jusqu'à `MAX_DATA_FILE_BYTES` = 100 Mio, en base64 (`src/shared/api/contractFiles.ts`). La console web les envoie en un seul message Socket.IO, or `stationServer.ts` limite un message entrant à `maxHttpBufferSize: 1e6` : au-delà de ~750 Ko de fichier, la connexion est coupée. Seuls les messages **entrants** sont bornés.

Relever cette limite n'est pas sûr (contrôle d'ADR, reproduit) : `maxHttpBufferSize` est global au serveur, et l'espace Socket.IO `/` n'exige aucun jeton (seul `/api` en exige un, à la poignée de main, `wsAdapter.ts`). Un client **sans compte** pourrait envoyer des messages de ~130 Mo : 3 connexions ont porté la mémoire de 53 à 710 Mo, de quoi épuiser un Pi de 2 Go. La limite de 1 Mo est donc aussi une protection, à garder.

## Décision

1. **Une route HTTP d'envoi**, `POST /api/upload/:operation`, sur le serveur de la console (en `--server` et en client-serveur de bureau : même serveur, même authentification). Le corps est le **fichier brut** (`application/octet-stream`), pas du base64 ni du JSON. Le reste de l'entrée de l'opération (mot de passe, identifiant d'épreuve…) est un objet JSON dans le paramètre de requête `input` (4 Kio au plus).
2. **Liste fermée d'opérations** : seules les opérations dont l'entrée porte **un seul** fichier dans un champ `content` (`openCompetitionFile`, `importFencersArchive`, les photos ZIP d'une épreuve et du club, l'import d'un `.bpm` dans le club, la restauration d'un `.bpclub` — liste exacte lue du contrat, test exigé) sont servies. `listFederalFiles` (plusieurs fichiers) et toute autre opération : refus `unknown_operation`. Le champ `content` de l'entrée est rempli par le serveur depuis le fichier reçu ; il est interdit dans `input`.
3. **Le jeton est vérifié avant de lire le corps** : le cookie `bp_station_token` ou l'en-tête `Authorization: Bearer` est résolu par le même contrôle que la poignée de main de `/api` ; sans session valide, la réponse est `401` **sans lecture du corps** et la connexion est fermée. La même **porte** que la voie Socket.IO s'applique ensuite, avant lecture : droit de l'opération, portée de l'épreuve, bail, journal de sécurité des refus (ADR-0054 § 8). Un fichier n'est lu que pour un appelant qui a le droit de l'envoyer.
4. **Une seule porte, un seul moteur** : l'opération est exécutée par `invoke` du moteur avec le contexte du compte (`author` = `compte@session`), comme pour Socket.IO ; la réponse HTTP est la même enveloppe `{ ok, data | error }`. La porte de `wsAdapter.ts` est extraite en une fonction commune, appelée par les deux voies ; aucune règle dupliquée.
5. **Bornes** : le corps est compté pendant la lecture et refusé au-delà de `MAX_DATA_FILE_BYTES` (`413`, enveloppe `invalid_input`, connexion fermée) ; il est écrit sur disque (fichier temporaire dans le dossier de données, supprimé en fin de requête, réussie ou non), puis relu pour l'opération. **Un seul envoi à la fois** sur le poste (le deuxième reçoit `429`, enveloppe `upload_busy`, code `conflict` ajouté au catalogue) ; le débit par IP existant (60 requêtes par minute) s'applique. Pic de mémoire d'un envoi : environ 2,3 fois la taille du fichier, un seul à la fois, appelant authentifié.
6. **Le transport Socket.IO ne change pas** : `maxHttpBufferSize` reste à 1 Mo sur tous les serveurs. Aucun nouvel espace Socket.IO ni nouveau canal `ipcMain.handle`.
7. **Client** : `WsClient` envoie par HTTP une opération de la liste dont `content` dépasse 512 Kio, **transparente pour les écrans** (mêmes opérations du contrat, même résultat, mêmes erreurs) ; en dessous, voie Socket.IO inchangée. Délai long pour ces opérations (120 s, comme les sauvegardes). Un fichier de plus de 100 Mio est refusé par le client avant l'envoi (`invalid_input`). Le bureau (IPC) n'est pas concerné.
8. **Pas de téléversement par morceaux** ni de reprise : un fichier = une requête.
9. **Contrat** : aucune opération ajoutée ni modifiée ; la route n'est pas une opération (docs/API_CONTRACT.md inchangé) ; documentée dans docs/MODE_SERVEUR.md. Un code d'erreur ajouté : `upload_busy` (conflict, message en français, `npm run docs:mcp`).

## Amendement d'ADR-0107 (en place, à valider avant le code ; prend effet avec le lot de code)

ADR-0107 § 5 (a) (« le serveur web limite un message Socket.IO à 1 Mo […] à mesurer sur un Pi, puis ADR de transport par morceaux si confirmé ») est traité ici : la limite est confirmée par le code, le transport choisi est un envoi HTTP authentifié d'un seul tenant et non un transport par morceaux. Le texte amendé est dans ADR-0107, à sa place, avec _(Amendé le 2026-12-24 : remplace « … »)_ ; ce texte fait foi.

## Alternatives écartées

- **Relever `maxHttpBufferSize`** : écarté : reproduit dangereux, la limite est globale et l'espace `/` n'exige pas de jeton.
- **Limite relevée seulement en `--server`** : écarté : même exposition avant jeton.
- **Téléversement par morceaux sur Socket.IO** : écarté : nouvelle opération, état serveur à garder ; la route HTTP vérifie le jeton avant tout octet utile.
- **Ne rien faire** : écarté : le critère « sur un Pi neuf » d'ADR-0107 échoue dès qu'une base dépasse 750 Ko.

## Conséquences

- Ouvrir un `.bpm` ou importer un fichier jusqu'à 100 Mio fonctionne depuis le navigateur, sans exposer le serveur à des messages volumineux avant authentification.
- Dernier point à mesurer sur un Pi réel : durée et mémoire d'un envoi de 100 Mio. Hors de cette décision.
- Documentation à corriger avec le code : docs/SERVEUR_RASPBERRY_PI.md (la limite de 750 Ko disparaît), docs/MODE_SERVEUR.md (route d'envoi).
- Tests exigés avec le code :
  - sans jeton ou avec un jeton périmé : `401` sans lecture du corps (la requête n'est pas consommée), y compris avec un corps annoncé énorme ;
  - jeton valide sans le droit de l'opération : refus de la porte, journal de sécurité, sans lecture du corps ;
  - opération hors liste (dont `listFederalFiles`) : `unknown_operation` ; `content` dans `input` : refus ;
  - fichier de plus de `MAX_DATA_FILE_BYTES` : `413`, fichier temporaire supprimé ;
  - un envoi à la fois : le deuxième reçoit `upload_busy`, puis passe après la fin du premier ;
  - envoi de bout en bout d'un `.bpm` de plus de 1 Mo (base chiffrée), même résultat que par Socket.IO, fichier temporaire supprimé en réussite comme en échec ;
  - la liste d'opérations servies égale celle déduite du contrat (champ `content` unique) ;
  - `WsClient` : au-dessus de 512 Kio par HTTP, en dessous par Socket.IO, refus avant envoi au-delà de 100 Mio, délai long ;
  - `maxHttpBufferSize` inchangé sur les trois serveurs ; la voie Socket.IO refuse toujours un message de plus de 1 Mo.
