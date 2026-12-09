# ADR-0064 — Accès HTTP en lecture seule pour les affichages publics (overlay OBS)

- **Statut** : Proposée (en attente de la validation du mainteneur avant tout code) ; acceptée au merge de sa PR (revue du mainteneur, sans auto-merge)
- **Date** : 2026-12-09
- **Tickets** : #2642 (proposition de l'auteur, Dr-Trix). Liens : [ADR-0029](0029-multi-poste-roles-bail.md) (filtrage du serveur distant, données de l'épreuve), [ADR-0060](0060-mode-serveur-application-web.md) (serveur du poste, port 8065, distinct du serveur distant 8066)

## Contexte

- En HTTPS (réglage par défaut), la source « navigateur » d'OBS ne charge pas `https://<IP>:<port>/arene{N}/overlay` : OBS utilise Chromium, qui refuse le certificat auto-signé du poste sans proposer d'exception. La source reste vide, sans message.
- Les contournements actuels (import du certificat dans le PC OBS, `localhost`, désactivation de HTTPS) sont hors de portée de la plupart des organisateurs, ou font passer tout le serveur en clair (mots de passe des arbitres, sessions). Ils sont documentés dans `TROUBLESHOOTING.md` (section « La source OBS (overlay) reste vide en HTTPS »).
- L'overlay ne fait que lire des données d'affichage : `GET /api/arenas/:arenaId`, `GET /api/arenas/:arenaId/obs-json`, et une connexion Socket.IO en rôle `overlay`. Il ne saisit rien et n'a besoin d'aucun compte.

## Décision

1. On ouvre, sur le serveur distant d'une épreuve, un **port d'affichage public en HTTP**, en plus du port HTTPS existant (8066, inchangé). Ce port est fixe (8069), désactivé par défaut, et activé dans les réglages de la saisie distante.
2. On limite ce port aux routes d'affichage public, en lecture seule :
   - `/arene{N}/overlay` et ses ressources statiques ;
   - `GET /api/arenas/:arenaId` et `GET /api/arenas/:arenaId/obs-json`, sous réserve de la vérification de contenu ci-dessous ;
   - la connexion Socket.IO limitée au rôle `overlay`.
3. On ne monte sur ce port aucune route d'authentification, d'arbitrage, de saisie, de réglage ou d'administration. Il n'y a ni cookie de session, ni jeton, et `requireArenaAuth` n'est pas contourné : toute route absente du port répond 404.
4. On ne transporte sur ce port ni mot de passe, ni cookie `bp_token_arena{N}`, ni donnée de saisie.
5. On affiche dans le configurateur d'overlay les deux URL : HTTPS (principal) et HTTP (public, pour OBS), avec la mention que la version HTTP est en clair et réservée à l'affichage.

## Conséquences

- Le filtrage du serveur distant reste la règle (ADR-0029 : le serveur distant filtre ses paquets par `publicDto`). Le port public ne fait que restreindre les routes servies ; il n'ajoute aucune donnée.
- ADR-0029 interdit de servir des données complètes à un socket sans compte : le rôle `overlay` ne reçoit que les champs d'affichage (nom, score, statut du match, chrono). À prouver par test avant le code.
- La réponse de `GET /api/arenas/:arenaId` doit être bornée à l'affichage. Si elle contient plus (tireurs hors match, données de saisie), le port public ne la sert pas, ou une vue réduite est créée.
- Un éventuel amendement d'ADR-0029 (si la phrase « HTTPS par défaut » doit être précisée pour ce port) est **proposé séparément**, validé par le mainteneur **avant** le code, comme l'exige ADR-0001.

## Alternatives écartées

- **Basculer tout le serveur en HTTP** : fait passer les mots de passe des arbitres et les sessions en clair. Écarté.
- **Certificat installé sur le PC OBS seulement** : dépend de chaque poste, et casse quand l'IP change. Maintenu comme solution de repli dans `TROUBLESHOOTING.md`, pas comme décision.
- **Nom d'hôte dans le SAN du certificat** : utile, mais ne règle pas le refus de Chromium pour un certificat non reconnu. Traité à part.

## Questions ouvertes pour le mainteneur

1. Le kiosque et les tableaux publics (`/public`, `/matchs`) sont-ils aussi exposés en HTTP, ou seulement l'overlay ?
2. Accepte-t-on le rôle Socket.IO `kiosk` sur le port public, ou seulement `overlay` ?

## Tests de preuve (à écrire avec le code)

- Port public activé : `GET /arene{N}/overlay` répond 200 en HTTP ; `GET /arene{N}/arbitre`, `POST /api/arenas/:id/score` répondent 404.
- Le port public ne pose aucun cookie et n'accepte aucun jeton.
- Socket.IO sur le port public : seul le rôle `overlay` est accepté ; un `arena_control` est rejeté.
- Port désactivé par défaut : aucun port public ouvert.
- Réponse de l'API publique : aucun champ hors liste d'affichage (test de forme).

## Ce qui n'est pas traité

- Les améliorations optionnelles de #2642 (nom d'hôte dans le SAN, alerte d'IP, téléchargement du certificat) : décision séparée, hors de cette ADR.
