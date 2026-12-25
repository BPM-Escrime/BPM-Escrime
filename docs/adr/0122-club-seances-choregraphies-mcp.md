# ADR-0122 — L'agent MCP tient les séances du club et lit les chorégraphies

- **Statut** : Acceptée (périmètre choisi par l'agent sur délégation du mainteneur, « Fais tout »,
  le 2026-12-25)
- **Date** : 2026-12-25
- **Tickets** : #2689 (lot 5, Mode Club) ; complète [ADR-0022](0022-fonctions-du-poste-contrat.md)
  et [ADR-0116](0116-club-exercices-materiel-mcp.md)

## Contexte

- L'[ADR-0116](0116-club-exercices-materiel-mcp.md) demande une ADR pour toute autre opération
  `club:*`.
- L'[ADR-0027](0027-choregraphies-document-bibliotheque.md) refuse l'écriture des chorégraphies
  par l'agent tant que les droits du poste ne sont pas servis.

## Décision

- **Lectures** : `get_club`, `list_choreographies`, `get_choreography`,
  `get_choreography_vocabulary`.
- **Écritures, sur autorisation** : `plan_club_session_series`,
  `cancel_planned_club_sessions` (destructive), `archive_club_session`,
  `unarchive_club_session`. Mêmes commandes que l'écran (ADR-0005).
- **Vers l'agent** : ni licence (combattants et assistants d'une chorégraphie), ni remarque par
  tireur (`memberFeedback`), ni fichier intégré.
- **Sans outil** : écriture des chorégraphies (ADR-0027), membres, entraîneurs, combats,
  classement, remarques, codes de cartes, imports, suppressions et fiche d'un club
  (`updateClubDetails` règle la pondération du classement,
  [ADR-0100](0100-import-competition-mode-club.md)). Toute autre opération
  `club:*` demande encore sa propre ADR.
- Rien ne change pour le réseau (ADR-0022).
- Garde-fous : `wsLocalRefusal.test.ts` et `club.test.ts` listent ces opérations.

## Conséquences

- L'agent peut préparer une saison de séances et la corriger.
- Un écran Club ouvert n'est pas prévenu des écritures de l'agent.
- Les noms des combattants d'une chorégraphie sont lisibles par l'agent.

## Alternatives écartées

- Tout le Mode Club d'un coup : membres et classement portent des données personnelles.
