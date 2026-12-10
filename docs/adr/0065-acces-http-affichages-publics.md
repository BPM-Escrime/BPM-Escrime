# ADR-0065 — On ouvre un port d'affichage HTTP (9066) réservé à l'overlay

- **Statut** : Proposée
- **Date** : 2026-12-09
- **Tickets** : #2642 (proposition de l'auteur, Dr-Trix). Liens : [ADR-0029](0029-multi-poste-roles-bail.md) (filtrage du serveur distant, données de l'épreuve), [ADR-0060](0060-mode-serveur-application-web.md) (serveur du poste, port 8065, distinct du serveur distant 8066)

## Contexte

- En HTTPS (réglage par défaut), la source « navigateur » d'OBS ne charge pas `https://<IP>:<port>/arene{N}/overlay` : OBS utilise Chromium, qui refuse le certificat auto-signé du poste sans proposer d'exception. La source reste vide, sans message.
- Les contournements actuels (import du certificat dans le PC OBS, `localhost`, désactivation de HTTPS) sont hors de portée de la plupart des organisateurs, ou font passer tout le serveur en clair (mots de passe des arbitres, sessions). Ils sont documentés dans `TROUBLESHOOTING.md` (section « La source OBS (overlay) reste vide en HTTPS »).
- L'overlay ne fait que lire des données d'affichage : `GET /api/arenas/:arenaId`, `GET /api/arenas/:arenaId/obs-json`, et une connexion Socket.IO en rôle `overlay`. Il ne saisit rien et n'a besoin d'aucun compte.

## Décision

On ouvre, sur le serveur distant d'une épreuve, un second port en HTTP, **9066** pour l'affichage public du serveur distant 8066 (préfixe 9 pour l'affichage, 8 pour la saisie). Le port HTTPS existant (8066) ne change pas. Si le port 9066 est déjà pris, le serveur ne l'ouvre pas et l'affiche dans le configurateur, sans en choisir un autre.

On désactive ce port par défaut. Une case à cocher du configurateur d'overlay l'active et affiche l'URL HTTP à donner à OBS, avec la mention que la version HTTP est en clair et réservée à l'affichage.

Sur ce port, on ne monte que les routes d'affichage public, en lecture seule : `/arene{N}/overlay` et ses ressources statiques, `GET /api/arenas/:arenaId`, `GET /api/arenas/:arenaId/obs-json`, et la connexion Socket.IO du rôle `overlay`. Toute autre route répond 404.

On ne transporte sur ce port ni mot de passe, ni cookie `bp_token_arena{N}`, ni donnée de saisie, et on n'y pose aucun cookie de session.

## Conséquences

- Pour plusieurs épreuves en parallèle, le port d'affichage suit le port de saisie (8067 → 9067). La réservation des ports (`portProbe`) doit en tenir compte.
- Le filtrage du serveur distant (ADR-0029, `publicDto`) reste la référence. Le port d'affichage restreint les routes servies ; il n'ajoute aucune donnée.
- ADR-0029 interdit de servir des données complètes à un socket sans compte. Le rôle `overlay` ne reçoit que les champs d'affichage (nom, score, statut du match, chrono). Cela reste à prouver par test dans la PR de code.
- La réponse de `GET /api/arenas/:arenaId` doit être bornée à l'affichage. Si elle contient plus (tireurs hors match, données de saisie), le port d'affichage ne la sert pas, ou une vue réduite est créée.
- Un éventuel amendement d'ADR-0029 (préciser « HTTPS par défaut » pour ce port) fera l'objet d'une proposition séparée, validée par le mainteneur avant le code (ADR-0001).
- Reste à faire, dans une PR de code distincte après acceptation : routes et port, case du configurateur, tests (port désactivé par défaut ; routes absentes = 404 ; pas de cookie ni de jeton ; socket limité à `overlay` ; réponse bornée), mise à jour de `TROUBLESHOOTING.md`.

## Alternatives écartées

- **Basculer tout le serveur en HTTP** : fait passer les mots de passe des arbitres et les sessions en clair. Écarté.
- **Certificat installé sur le PC OBS seulement** : dépend de chaque poste, et casse quand l'IP change. Gardé comme solution de repli dans `TROUBLESHOOTING.md`, pas comme décision.
- **Nom d'hôte dans le SAN du certificat** : utile, mais ne règle pas le refus de Chromium pour un certificat non reconnu. Traité à part.

## Questions ouvertes pour le mainteneur

1. Le kiosque et les tableaux publics (`/public`, `/matchs`) doivent-ils aussi être exposés en HTTP, ou seulement l'overlay ?
2. Faut-il accepter le rôle Socket.IO `kiosk` sur le port d'affichage, ou seulement `overlay` ?
