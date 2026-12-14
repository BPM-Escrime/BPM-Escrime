# Sécurité de la saisie distante

Périmètre : les postes qui saisissent une épreuve à distance (serveur du poste en `--server`,
navigateur, tablettes du serveur distant d'une épreuve). Contexte et décisions : voir la référence technique du mode serveur.

## Authentification

- Connexion par identifiant et mot de passe (`/api/station/login`). Mot de passe haché (scrypt, sel par compte).
- Limite de tentatives par IP (`LoginGuard`, 5 échecs par fenêtre, puis 429) et débit par IP (60 requêtes par minute sur les routes de connexion).
- Compte initial : mot de passe `admin` à changer à la première connexion ; pas de session tant qu'il n'est pas changé.
- Le jeton de session est posé en cookie `bp_station_token` : `HttpOnly`, `SameSite=Strict`, 8 h, `Secure` en HTTPS.
  Le script de la page ne lit jamais le jeton ; la page `/login` ignore le `token` de la réponse.

## Navigateur

- Content-Security-Policy de page (`csp.ts`) : `script-src 'self'`, pas de script en ligne, `object-src 'none'`, `frame-ancestors 'self'`.
- Application web et `/login` servis seulement en `--server` ; `/` redirige vers `/login` sans session.
- Contrôle d'origine du handshake Socket.IO (`isAllowedOrigin`) : une origine tierce est refusée, même avec un cookie valide (test `origine du handshake`).
- Sur `/api`, le client ne transmet pas de jeton : le cookie HttpOnly part avec le handshake, même origine.

## Droits et données

- Les fonctions du poste sont réservées au rôle `admin` en `--server` ; les autres rôles suivent leurs permissions.
- Les opérations qui exposent ou modifient des chemins du poste (dossiers, `agentFolders`, réglages du serveur) sont refusées sur le réseau, même à `admin`.
- Un compte connecté voit les données complètes de l'épreuve, comme un poste client ; les espaces publics (Vue DT, écrans, kiosque) restent filtrés.
- Révocation : suppression du compte, changement du mot de passe ou déconnexion ferment les sessions du compte.

## Limites connues

- L'application web n'est pas protégée par un second facteur ; le réseau doit être local ou derrière un pare-feu.
- Le certificat HTTPS est auto-signé : l'empreinte est affichée au démarrage pour la vérifier.
- Le paquet Docker / systemd n'est pas encore livré.
