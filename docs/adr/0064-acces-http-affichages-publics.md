# ADR-0064 — Accès HTTP en lecture seule pour les affichages publics (overlay OBS)

- **Statut** : Proposée (en attente de la validation du mainteneur avant tout code) ; acceptée au merge de sa PR (revue du mainteneur, sans auto-merge)
- **Date** : 2026-12-09
- **Tickets** : #2642 (proposition de l'auteur, Dr-Trix). Lien : [ADR-0029](0029-multi-poste-roles-bail.md) (sécurité du lien, un seul port, HTTPS par défaut), [ADR-0060](0060-mode-serveur-application-web.md) (serveur du poste en navigateur)

## Contexte

- En HTTPS (réglage par défaut), la source « navigateur » d'OBS ne charge pas `https://<IP>:<port>/arene{N}/overlay` : OBS utilise Chromium, qui refuse le certificat auto-signé du poste sans proposer d'exception. La source reste vide, sans message.
- Les contournements actuels (import du certificat dans le PC OBS, `localhost`, désactivation de HTTPS) sont hors de portée de la plupart des organisateurs, ou font passer tout le serveur en clair (mots de passe des arbitres, sessions). Ils sont documentés dans `TROUBLESHOOTING.md` (section « La source OBS (overlay) reste vide en HTTPS »).
- L'overlay ne fait que lire des données d'affichage : `GET /api/arenas/:arenaId`, `GET /api/arenas/:arenaId/obs-json`, et une connexion Socket.IO en rôle `overlay`. Il ne saisit rien et n'a besoin d'aucun compte.

## Décision

1. Le serveur distant ouvre, **en plus** du port principal (HTTPS par défaut, ADR-0029), un **port d'affichage public en HTTP**, désactivé par défaut et activé dans les réglages de la saisie distante.
2. Ce port ne sert **que** les routes d'affichage public, en lecture seule :
   - `/arene{N}/overlay` et ses ressources statiques ;
   - `GET /api/arenas/:arenaId` et `GET /api/arenas/:arenaId/obs-json`, sous réserve de la vérification de contenu ci-dessous ;
   - la connexion Socket.IO limitée au rôle `overlay` (et `kiosk` si retenu).
3. Aucune route d'authentification, d'arbitrage, de saisie, de réglage ou d'administration n'est montée sur ce port. Pas de cookie de session, pas de jeton, pas de `requireArenaAuth` contourné : toute route absente du port répond 404.
4. Le port HTTP n'accepte que les affichages publics : il ne transporte ni mot de passe, ni `bp_token_arena{N}`, ni donnée de saisie.
5. Le configurateur d'overlay propose les deux URL : HTTPS (principal) et HTTP (public, pour OBS), avec la mention que la version HTTP est en clair et réservée à l'affichage.

## Conséquences

- ADR-0029 reste la règle du port principal : **un seul port pour toutes les épreuves** est conservé, le port public est un port supplémentaire, fixe et désactivé par défaut. Amendement de ADR-0029 à écrire dans la même PR de code, avec sa phrase « HTTPS par défaut » précisée pour ce port.
- ADR-0029 interdit de servir des données complètes à un socket sans compte : le rôle `overlay` ne doit recevoir que les champs d'affichage (nom, score, statut du match, chrono). À vérifier par test avant le code.
- La réponse de `GET /api/arenas/:arenaId` doit être bornée à l'affichage. Si elle contient plus (tireurs hors match, données de saisie), le port public ne la sert pas, ou une vue réduite est créée.

## Questions ouvertes pour le mainteneur

1. Port public : numéro fixe (8069 proposé par l'auteur) ou premier port libre à partir de 8069, avec le port affiché dans la saisie distante ?
2. Le kiosque et les tableaux publics (`/public`, `/matchs`) sont-ils aussi exposés en HTTP, ou seulement l'overlay ?
3. Accepte-t-on le rôle Socket.IO `kiosk` sur le port public, ou seulement `overlay` ?

## Tests de preuve (à écrire avec le code)

- Port public activé : `GET /arene{N}/overlay` répond 200 en HTTP ; `GET /arene{N}/arbitre`, `POST /api/arenas/:id/score`, `/api/…` non listées répondent 404.
- Le port public ne pose aucun cookie et n'accepte aucun jeton.
- Socket.IO sur le port public : seul le rôle `overlay` est accepté ; un `arena_control` est rejeté.
- Réglage désactivé par défaut : aucun port public ouvert.
- Réponse de l'API publique : aucun champ hors liste d'affichage (test de forme).

## Ce qui n'est pas traité

- Les améliorations optionnelles de #2642 (nom d'hôte dans le SAN, alerte d'IP, téléchargement du certificat) : décision séparée, hors de cette ADR.
