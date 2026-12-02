# ADR-0056 — Archivage des séances du Mode Club : statut `archived`, sans migration

- **Statut** : Proposée
- **Date** : 2026-12-02
- **Tickets** : Mode Club (#1872) ; soumise à [ADR-0008](0008-nommage-contrat.md), [ADR-0011](0011-migrations-schema-3-0.md), [ADR-0022](0022-fonctions-du-poste-contrat.md)

## Contexte

La vue Club → Séances liste les séances préparées (« à venir ») et les séances fermées
(« passées »). Avec le temps, la liste des séances passées s'allonge. Le besoin : ranger une
séance dans une section « Séances archivées », sans la supprimer (présences, combats, bilan
restent dans les statistiques), et ne montrer en « Séances futures » que les séances dont la date
est aujourd'hui ou plus tard.

Faits dans le code :

- `club_sessions.status` est un `TEXT NOT NULL` sans contrainte `CHECK` (migration de création du
  Mode Club). Le dépôt (`rowToSession`) lit `planned`, `closed`, et tout le reste comme `open`.
- `ClubSessionStatus` vaut `'planned' | 'open' | 'closed'` (`src/shared/types/club.ts`).
- Une séance préparée a `closed_at = NULL` ; une séance fermée a `closed_at` renseigné.
- Les statistiques (`clubStats`, `memberTimeline`) se fondent sur les combats et les présences,
  pas sur le statut, sauf `memberTimeline` qui écarte les séances `planned`.

## Décision

- **Nouvelle valeur de statut** `archived` dans `ClubSessionStatus` et dans `club_sessions.status`.
  **Pas de migration** : la colonne accepte déjà la valeur ; le dépôt la lit telle quelle.
- **Deux commandes du contrat** (ADR-0008, droit `club:write`, sans journal, ADR-0022) :
  - `archiveClubSession` : séance `closed` ou `planned` → `archived`. Une séance ouverte n'est pas
    archivée (la fermer d'abord) : la commande la renvoie inchangée.
  - `unarchiveClubSession` : `archived` → `closed` si `closed_at` est renseigné, sinon `planned`.
    Aucune colonne d'état antérieur n'est ajoutée.
- Une séance archivée **reste dans les statistiques** comme avant : seuls ses combats et ses
  présences comptent. `memberTimeline` écarte une séance archivée jamais tenue (`closed_at` vide),
  comme une séance `planned`.
- **Interface** (Club → Séances) :
  - « Séances futures » : `planned` dont la date ≥ aujourd'hui (date locale du poste).
  - « Séances passées » : `closed`, et `planned` dont la date < aujourd'hui, marquées « non tenue ».
  - « Séances archivées » : `archived`, avec Désarchiver et Supprimer.
- **Sortie** : `z.custom<ClubSession | null>()`, comme les autres opérations de
  `contractClub.ts`. Écart hérité à la règle « toute sortie est stricte » d'ADR-0008, accepté par
  le mainteneur pour rester homogène ; la mise en conformité de tout `contractClub.ts` est un
  travail à part.
- Pas d'outil MCP dans cette ADR : `list_club_sessions` accepte le filtre `archived`.
- Sauvegardes `.bpclub` et synchronisation : copie générique des colonnes, rien à changer.

## Conséquences

- Un poste d'une version antérieure qui ouvre une base contenant `archived` lit la séance comme
  `open` (repli de `rowToSession`). Accepté : le Mode Club est local au poste et les versions ne
  reculent pas en pratique.
- Les filtres `status === 'closed'` de l'écran (menu de séance, bascule) ignorent les séances
  archivées : c'est voulu, elles sortent des listes courantes.

## Alternatives écartées

- **Colonne `archived_at`** (migration 57) : garde l'état antérieur, mais exige une migration et
  une ADR acceptée avant merge pour un simple rangement d'affichage.
- **Liste des séances archivées dans les réglages du club** : donnée hors de la séance, perdue à
  la suppression ou à la synchronisation de la séance.
