# Mode serveur (`--server`) : application web du poste

Ce guide décrit le lancement du poste en serveur sans écran et l'application web qu'il sert.

Le poste BPM sert son épreuve à un navigateur, sans fenêtre. Le moteur tourne, le serveur du poste
est allumé pour la durée de l'exécution, et une application web sert l'interface.

## Lancer

```bash
# Électron, sans fenêtre ; Linux sans écran : backend headless (ligne de commande)
electron . --server --ozone-platform=headless
```

| Option                               | Effet                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `--server` ou `BPM_ESCRIME_SERVER=1` | Allume le serveur du poste pour cette exécution. Implique `--headless`. N'écrit jamais `station-server.json`. |
| `--server-port=N`                    | Port d'écoute, de 1024 à 65535 (8065 par défaut, port libre suivant si occupé).                               |
| `--server-http`                      | HTTP au lieu de HTTPS, servi sur `127.0.0.1` seulement (HTTPS par défaut, certificat auto-signé du poste).    |
| `--ozone-platform=headless`          | Linux uniquement, à passer sur la ligne de commande : sans cette option, Electron exige un écran X.           |

Au démarrage, la sortie standard porte une ligne JSON `{"url": "…"}` (et l'empreinte du certificat en HTTPS).
Un avertissement est écrit sur la sortie standard et dans le journal tant que le mot de passe initial n'est pas changé.

## Compte initial

- Au premier démarrage sans aucun compte, le moteur crée le compte `admin` (mot de passe `admin`, rôle `admin`).
- Ce compte est marqué « mot de passe à changer » : la page `/login` exige un nouveau mot de passe avant toute session.
- Changer ce mot de passe **avant** de brancher le serveur sur le réseau de la salle, ou le faire depuis la boucle locale du poste.
- Le nouveau mot de passe suit les règles de `assertPasswordStrength` ; `admin` est refusé.
- Le compte n'est recréé que si le poste n'a aucun compte (fichier absent ou vide). Un `admin` supprimé n'est jamais recréé tant qu'un autre compte existe.
- Hors `--server`, ce compte n'est jamais créé.

## Ce qui est servi

| Chemin                                        | Accès             | Contenu                                                                                           |
| --------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------- |
| `/`                                           | cookie de session | application web (même interface que le poste de bureau) ; sans session, redirection vers `/login` |
| `/login`                                      | public            | identifiant, mot de passe, puis changement obligatoire pour le compte initial                     |
| `/api`                                        | cookie de session | Socket.IO du contrat d'API, comme un poste client                                                 |
| `/api/station/login`, `/api/station/password` | public, limité    | connexion, changement du mot de passe initial (`--server` seulement)                              |
| `/api/upload/<opération>`                     | cookie de session | envoi des gros fichiers (`--server` seulement, voir ci-dessous)                                   |
| fichiers du build                             | public            | JS, CSS, polices de `dist/web` (sans données)                                                     |

Hors `--server`, le poste de bureau ne sert que la connexion des comptes et `/api` (mode client-serveur) : `/` et `/login` répondent 404.

### Envoi des gros fichiers

Les fichiers de plus de 512 Kio (archive `.bpm`, archives de licenciés, photos, import Mode Club) sont envoyés par
`POST /api/upload/<opération>`, pas par Socket.IO, dont la taille de message reste limitée à 1 Mo. Opérations servies :
`openCompetitionFile`, `importFencersArchive`, `importFencerPhotos`, `importClubPhotos`,
`getClubCompetitionImportPreview`, `importClubCompetition`, `importClubBackup`.

- Corps `application/octet-stream` : 4 octets (longueur N du préambule, grand-boutiste), N octets de JSON (le reste de
  l'entrée : mot de passe, identifiants, correspondances, jamais `content`), puis le fichier brut. Rien dans l'URL.
- Cookie de session et en-tête `Origin` exigés. Mêmes droits, mêmes portées, mêmes filtres de sortie que Socket.IO.
- Réponse : l'enveloppe habituelle `{ ok, data | error }`. Statuts : 200, 400, 401, 403, 404, 408, 413, 415, 429
  (`upload_busy`), 500 (`write_failed`).
- 120 requêtes par minute et par adresse (un envoi valide compte pour une requête) ; au-delà : `429`.
- Fichier de 100 Mio au plus, ZIP et tableurs de 50 Mio au plus, un envoi à la fois, coupé après 30 s sans donnée ou 4
  min au total. Le fichier temporaire est écrit dans le dossier des données (mode 0600), supprimé à la fin.

## Réseau et verrou

- Écoute (HTTPS) : la boucle locale et les interfaces IPv4 **privées** actives (10/8, 172.16/12, 192.168/16, lien local) ; jamais une interface à adresse publique. `--server-http` n'écoute que sur `127.0.0.1`.
- Toute requête d'une adresse hors du réseau autorisé (boucle locale et plage de l'assistant, sinon sous-réseaux des interfaces privées actives au démarrage) voit sa connexion coupée, jeton valide ou non, WebSocket compris. Aucune interface privée : la boucle locale seulement.
- Connexion : 5 échecs consécutifs d'un compte depuis une adresse, puis verrou de 15 minutes (`429`, `Retry-After`) ; le verrou est propre au couple compte + adresse ; la limite de 5 tentatives par minute et par adresse de `LoginGuard` reste en vigueur ; le succès remet à zéro.
- Chaque démarrage écrit dans le journal les interfaces écoutées et le réseau autorisé.
- Sous-réseau autorisé : saisi par l'administrateur à l'assistant de premier démarrage (plage privée contenant l'adresse de son navigateur), enregistré dans `station-setup.json` du dossier de données ; appliqué sans redémarrage, les connexions ouvertes hors de la plage sont fermées. Sans plage choisie : sous-réseaux des interfaces privées actives.

## Assistant de premier démarrage

À la première connexion de l'`admin` (après le changement du mot de passe initial), l'application web propose un assistant en trois étapes, chacune passable :

1. **Réseau autorisé** : une plage CIDR privée (de /8 à /32), proposée à partir des interfaces actives. Elle doit contenir l'adresse du navigateur qui la saisit ; depuis la boucle locale, passer l'étape (repli sur les interfaces privées). Une plage publique est refusée.
2. **Rôle des nouveaux comptes** : rôle présélectionné à la création d'un compte (écran des comptes). Aucun compte existant n'est modifié.
3. **Récapitulatif** : adresse du serveur, réseau retenu, rôle par défaut.

« Plus tard » masque l'assistant pour la session ; il revient à la connexion suivante tant qu'il n'est pas terminé. L'assistant n'est jamais proposé aux autres rôles et ne bloque aucune fonction. La plage retenue s'applique tout de suite, sans redémarrage.

## Droits

- Le rôle `admin` a les fonctions du poste (`station:admin`, `remote:admin`) en `--server` seulement. Le Mode Club (`club:read`, `club:write`) est servi au compte qui le détient (`admin`, `dayDirector`, rôle personnalisé), hors photos et sauvegardes `.bpclub`.
- Un compte ne voit que les épreuves de ses portées (liste, lectures, avis) ; la portée `station` les voit toutes.
- Les opérations qui exposent ou modifient des chemins du poste restent refusées, même à `admin` :
  dossiers de sauvegarde et de l'agent, `agentFolders` (retiré de `getStationSettings` et `updateStationSettings` sur le réseau), réglages du serveur du poste.
- Les autres rôles gardent leurs permissions habituelles.

## Limites

- Sans build web (`npm run build:web`), l'API reste servie et l'application web est absente : un avertissement l'indique.
- Le paquet Raspberry Pi et l'unité systemd ne sont pas couverts par ce guide (voir la section Docker pour l'image).

## Vérifier

```bash
npm run build                   # inclut dist/web
npm run check:bundle-size       # plafonds de l'application web (webEntry, webTotal)
npx playwright test e2e/station-server.spec.ts --project=chromium   # parcours : connexion, changement, arrivée
```

## Docker

**Avant de lancer le conteneur sur le réseau de la salle :** `-p 8065:8065` publie le port sur toutes les interfaces. Changer le mot de passe du compte `admin` depuis la boucle locale du poste, ou avant de brancher le conteneur sur le réseau (voir « Compte initial »).

Image construite depuis `docker/Dockerfile` (à la racine du dépôt) :

```bash
docker build -f docker/Dockerfile -t bpm-escrime-server .
docker run -d --name bpm -p 8065:8065 -v bpm-data:/data bpm-escrime-server
```

- Le conteneur lance `--server` sans écran (`--ozone-platform=headless`) ; le serveur écoute sur le port 8065 en HTTPS (certificat auto-signé créé dans le volume).
- `/data` (volume `bpm-data`) porte la base, les comptes et le certificat : il survit aux mises à jour de l'image.
- Premier démarrage : compte `admin` / `admin` à changer à la première connexion (voir « Compte initial »).
- `--no-sandbox` est passé à Electron : le bac à sable de Chromium ne fonctionne pas dans un conteneur sans privilèges. L'isolation repose sur le conteneur lui-même.
- Le paquet Raspberry Pi et le service systemd ne font pas partie de cette image.
