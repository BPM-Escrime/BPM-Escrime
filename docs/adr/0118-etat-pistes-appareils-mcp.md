# ADR-0118 — L'agent MCP lit l'état des pistes, des appareils et des écrans connectés

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-25, avant le merge ; serveur d'entraînement refusé
  et champs des tireurs limités : choix délégué à l'agent par le mainteneur, même jour)
- **Date** : 2026-12-25
- **Tickets** : #2689 (lot 3, lectures) ; complète [ADR-0022](0022-fonctions-du-poste-contrat.md)
  et [ADR-0023](0023-appareils-de-piste-salle.md)

## Contexte

- #2689 : les opérations `remote:admin` n'ont pas d'outil MCP. L'agent ne sait pas dire quelle
  piste est libre ni quel appareil ne répond plus.
- L'[ADR-0035](0035-durees-de-match-mcp.md) demande une ADR pour toute autre opération du poste
  exposée au MCP.
- Une arène porte son mot de passe, les fiches des tireurs et le motif d'une interruption ; un
  écran connecté porte son adresse IP.

## Décision

- **Six lectures** : `list_strip_devices`, `get_competition_strip_devices`, `get_opp2_status`,
  `list_strip_device_routes`, `list_remote_arenas`, `list_remote_clients`. L'état Cyrano reste
  donné par `cyrano_status`.
- **Aucune écriture, aucun secret.** `list_remote_arenas` retire le mot de passe, le motif
  d'interruption, et ne garde d'un tireur que les champs de `list_fencers` (identifiant, numéro,
  nom, prénom, club, nation, statut, classement). `list_remote_clients` retire
  l'adresse IP et le navigateur. Le retrait est déclaré sur l'opération (`mcp.omit`, `mcp.keep`).
- **Le serveur d'entraînement est refusé** : il porte les combats du Mode Club
  ([ADR-0116](0116-club-exercices-materiel-mcp.md)).
- Les adresses des appareils de piste restent lisibles : ce sont des équipements de la salle.
- Sans outil : grille de pilotage de la salle (`listVenueStripControl` charge les appareils dans
  les pilotes), journal des trames, session distante. Toute autre opération `remote:admin`
  demande encore sa propre ADR.
- Rien ne change pour le réseau (ADR-0022).
- Garde-fou : `wsLocalRefusal.test.ts` liste les six lectures.

## Conséquences

- L'agent répond « quelle piste est libre ? » et « quel appareil est hors ligne ? ».
- Les noms des tireurs en piste sont lisibles par l'agent, comme par `list_fencers`.

## Alternatives écartées

- Exposer tout `remote:admin` : commandes d'affichage et mots de passe.
