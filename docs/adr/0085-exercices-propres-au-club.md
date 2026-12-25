# ADR-0085 — Les exercices du Mode Club appartiennent à un club (`club_exercises.club_id`, migration 62)

- **Statut** : Acceptée (2026-12-16, validation déléguée par le mainteneur : « je t'autorise à valider les ADR », message du 2026-12-16 qui lance le traitement de #1872 ; amendée le 2026-12-25 par l'[ADR-0116](0116-club-exercices-materiel-mcp.md) : les exercices sont ouverts à l'agent MCP, validé par le mainteneur le même jour)
- **Date** : 2026-12-16
- **Tickets** : Mode Club #1872 (retours du 20/11, point 4) ; complète [ADR-0022](0022-fonctions-du-poste-contrat.md), soumise à [ADR-0011](0011-migrations-schema-3-0.md)

## Contexte

La bibliothèque d'exercices du Mode Club est **partagée entre tous les clubs du poste** :
`club_exercises` (migration 31) n'a pas de `club_id`, `listClubExercises` ne prend aucun argument.
Un poste qui suit plusieurs clubs (ou une salle partagée) voit les exercices de chacun, et la
sauvegarde `.bpclub` d'un club emporte la bibliothèque entière. Demande des utilisateurs (#1872,
20/11) : les listes d'exercices ne sont plus associées à tous les clubs, elles ne sont visibles
que dans le club où les exercices ont été créés ou importés.

## Décision

- **Migration 62** : colonne `club_exercises.club_id TEXT` et index `idx_club_exercises_club`.
  Reprise des exercices existants, sans perte :
  - chaque exercice existant est **copié pour chaque club** du poste (nouvel identifiant pour les
    copies ; le premier club, par date de création, garde l'identifiant d'origine) ;
  - exercices présents et aucun club : le club `club-default` est créé (nom vide, comme à la
    migration 28) et les reçoit ;
  - plus aucune ligne sans `club_id` après la migration.
- **Contrat** (ADR-0008) : `listClubExercises`, `createClubExercise` et `importClubExercises`
  reçoivent `clubId` (obligatoire, comme `listClubMembers`). `updateClubExerciseDetails` et
  `deleteClubExercise` restent par `exerciseId` : l'exercice sait son club. Pas de nouvelle
  opération, pas de nouveau canal ; droits `club:read` / `club:write` inchangés.
- **Doublons** à l'import : même titre (casse ignorée) et même famille **dans le même club**.
- **Sauvegardes `.bpclub`** : `club_exercises` est traitée avec les tables du club (hors
  `CLUB_TABLES`, qui ne couvre que les tables à insertion stricte). Exportée avec son club
  seulement (`WHERE club_id = ?`), rechargée sous son club, supprimée avec lui (`deleteClub`,
  remplacement d'une sauvegarde). Une sauvegarde antérieure (lignes sans `club_id`, bibliothèque
  entière) se recharge en rattachant ses exercices au club restauré ; un identifiant déjà pris
  par un autre club reçoit un nouvel identifiant (copie, aucune perte).
- **Partage par fichier** (`clubShare`, export / import d'exercices et de plans) : l'import écrit
  dans le club courant ; format du fichier d'exercices inchangé (le fichier de plan gagne la clé
  `weapons`, [ADR-0086](0086-seances-multi-armes.md)).
- Les exercices copiés dans le plan d'une séance (`ClubPlanItem`) ne portent pas d'identifiant de
  bibliothèque : aucun lien à rompre.

## Conséquences

- Un club ne voit plus que ses exercices ; le même exercice peut exister dans deux clubs (copie).
- La bibliothèque d'un club grossit à l'import de ses propres fichiers seulement.
- Le MCP expose les exercices ([ADR-0116](0116-club-exercices-materiel-mcp.md)). _(Amendé le 2026-12-25 : remplace « Le MCP n'expose pas les exercices : aucun outil à changer. ».)_ `docs/API_CONTRACT.md` régénéré.
- Coût : migration 62, `clubRepo`, `clubBackupRepo`, contrat, écrans (liste, éditeur, sélecteur du
  plan de séance), `docs/EXERCICES_CLUB.md`, `docs/MODE_CLUB_TECHNIQUE.md`.

## Alternatives écartées

- **`club_id` NULL = exercice commun à tous les clubs** : garde deux régimes (commun, propre) et
  ne répond pas à la demande ; les catégories d'âge « communs à tous » existent déjà dans la fiche.
- **Attribuer les exercices existants au seul premier club** : les autres clubs perdraient
  silencieusement leur bibliothèque.
- **Table de liaison exercice ↔ clubs** : un exercice modifié le serait dans tous les clubs, ce
  que la demande écarte.
