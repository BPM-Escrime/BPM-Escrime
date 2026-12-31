# ADR-0126 — Squelette du tableau préparé pendant les poules : un fait léger, des cases calculées

- **Statut** : Acceptée (2026-12-31, validée par le mainteneur avant le code). §3 précisé avant fusion (panneau aux
  écrans pointage, poules et classement ; refus de `pool_winner`), choix délégués par le mainteneur
  le 2026-12-31
- **Date** : 2026-12-31
- **Tickets** : #1966 (lot 2)
- **Amende** : [ADR-0029](0029-multi-poste-roles-bail.md) (liste des commandes de structure)

## Contexte

- Le tableau n'existe qu'après la dernière poule. Sa forme est pourtant presque connue dès le
  pointage.
- Le lot 1 (PR #2620) a livré les fonctions pures de `shared/domain/tableau/tableauSkeleton.ts`
  (estimation, squelette sans noms, contrôle, remplissage). Rien ne les appelle à l'écran.
- Le lot 3 posera pistes et arbitres sur les matchs du squelette : sa taille ne doit pas changer
  seule.
- Choix du 2026-12-31 (mainteneur) : création sur demande du DT, rangs sans noms, un seul
  squelette quand la taille est incertaine.

## Décision

### 1. Seule la demande du DT est enregistrée

- Commandes `createTableauSkeleton` et `deleteTableauSkeleton`
  `{ competitionId, expectedRevision }`, droit `tableau:generate` (comme `generateTableau`), sans
  outil MCP dans ce lot (lot 5).
- Événements `TableauSkeletonCreated { size }` et `TableauSkeletonDeleted {}`, `schemaVersion` 1,
  rejouables ([ADR-0017](0017-projections-etat-epreuve.md)). Aucun nom, aucun rang.
- L'état garde `tableauSkeleton: { size }`. Pas de migration : journal et `session_state`.
- La taille est figée à la création. Pour en changer : relancer la création, qui la remplace.

### 2. Estimation et cases sont dérivées, par le moteur

- `getCompetitionState` rend `tableauSkeleton` : `size`, `estimate { expected, min, max }`,
  `sizeIsCertain`, `expectedSize`, `slots` (match `taille-position`, rangs, exempt possible).
  Hormis `size`, lu de l'état (§1), rien de cela n'est écrit ni journalisé.
- Estimation : pointés moins forfaits, abandons et exclus ; règles de qualification des tours de
  poules appliquées dans l'ordre. Marge basse 1, marge haute 2 (ex aequo à la barre ; 0 en haut
  si le réglage `ties` ne les retient pas tous, [ADR-0040](0040-ex-aequo-a-la-barre.md)).
  Dernière poule close : effectif réel, `min = max`.
- `expectedSize` différente de `size`, ou taille incertaine : alerte à l'écran. Rien n'est
  reconstruit.

### 3. Conditions et affichage

- Création refusée : épreuve par équipes, tableaux séparés, entrées directes ou effectif cible
  ([ADR-0048](0048-entrees-directes-tableau-preliminaire.md)), qualification des seuls vainqueurs
  de poule (`pool_winner`) (`unsupported_format`), formule sans
  élimination directe (`invalid_settings`), tableau déjà construit (`bracket_exists`), aucun
  tireur pointé (`invalid_settings`). Une seconde création remplace la première.
- Panneau « Tableau provisoire » aux écrans pointage, poules et classement, tant qu'aucun
  tableau n'est construit (l'onglet Tableau reste verrouillé jusqu'aux poules finies) : bouton
  « Préparer le tableau », puis rangs sans noms, exempts prévus et possibles, impression vierge,
  recalcul de la taille sur demande, retrait.
- Tableau construit : le squelette n'est plus affiché. `generateTableau` ne change pas ; le
  contrôle à la clôture (différences d'exempts, taille) est le lot 4, avec son ADR ou un
  amendement de celle-ci.

## Conséquences

- Contrat : deux commandes, `getCompetitionState.tableauSkeleton`. Journal : deux types.
- Tests : rejeu création / suppression ; 34 pointés et 20 % d'éliminés → 27 (26–29), tableau de
  32 sûr, 5 exempts, 11 matchs ; taille figée quand l'estimation passe au-delà ; refus ; sans
  squelette, rien ne change.

## Alternatives écartées

- **Enregistrer les cases du squelette** : elles se recalculent ; une copie vieillirait à chaque
  forfait.
- **Ne rien enregistrer (aperçu à l'écran)** : les lots 3 et 5 et les autres postes ne
  verraient rien.
- **Créer au pointage** : écarté par le mainteneur.
- **Noms provisoires, ou deux squelettes** : écartés par le mainteneur.
