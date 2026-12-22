# ADR-0101 — Un seul appareil d'arbitrage par piste, sauf accès multi-points

- **Statut** : Acceptée (accord de l'utilisateur en session, 2026-12-22)
- **Date** : 2026-12-22
- **Tickets** : #2921 ; soumise à [ADR-0022](0022-fonctions-du-poste-contrat.md) et [ADR-0008](0008-nommage-contrat.md)

## Contexte

En auto-arbitrage, plusieurs personnes ouvrent la tablette arbitre de la même piste. Les choix de
match se contredisent et la liste des matchs montrait un match en double. Rien ne limitait le nombre
d'appareils connectés à une piste.

## Décision

- Par défaut, **une piste n'admet qu'un appareil d'arbitrage**. L'appareil est reconnu par son
  identifiant d'écran (`bp_screen_id`), envoyé dans `join_arena` / `join_team_arena` : un
  rechargement ou une reconnexion du même appareil est admis. Un autre appareil reçoit
  `arena_busy` puis est déconnecté.
- La commande du contrat `setRemoteMultiAccess` (droit `remote:admin`) autorise plusieurs
  appareils. La couper déconnecte, sur chaque piste, tous les appareils sauf le premier connecté.
- Le réglage appartient à la session de saisie distante : coupé à chaque démarrage du serveur ;
  l'écran le retient par épreuve et le renvoie après le démarrage. Aucune migration, aucun
  événement de journal.
- La tablette se déconnecte d'elle-même après **5 minutes** sans action et chrono arrêté ; un
  bouton recharge la page pour reprendre la piste.
- **Entraînement** (Mode Club compris) : ni verrou ni délai ; le lobby attribue les pistes et les
  reprend (#1500). La démo (`?demo=1`) ne prend pas de piste.
- Les sous-pistes (#2300) sont des places distinctes : une tablette envoyée sur une sous-piste
  libre n'est pas refusée.

## Conséquences

- Un arbitre qui change de tablette attend que le serveur constate la perte de la première
  (délai de Socket.IO), ou ferme l'ancienne page.
- Le verrou porte sur la connexion à la piste ; l'authentification (mot de passe de piste) reste
  le seul contrôle d'accès.
