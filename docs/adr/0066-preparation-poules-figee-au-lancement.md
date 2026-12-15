# ADR-0066 — La préparation des poules se fige au lancement : réglages au journal, vue en lecture seule, « Repréparer » pour modifier

- **Statut** : Acceptée (2026-12-11, validée par le mainteneur, PR #2680) ; amendée le 2026-12-12
  (§2 : pistes d'une poule dédoublée, même nombre, [ADR-0074](0074-poule-dedoublee.md) §4,
  validé par le mainteneur avant le code de #2714) ; amendée le 2026-12-12 (§2 : arbitres d'une
  poule dédoublée, un par piste, ADR-0074 §5, validé par le mainteneur) ; amendée le 2026-12-15 (§1 : avec la répartition par rang, séparation enregistrée au classement seul, [ADR-0080](0080-poules-de-niveau-par-rang.md) ; validé par le mainteneur)
- **Date** : 2026-12-11
- **Tickets** : #2679

## Contexte

- La préparation des poules (`PoolPrepView.tsx`) est un brouillon de l'écran
  ([ADR-0053](0053-arbitres-preparation-des-poules.md)). Le lancement envoie la `composition`
  (poules, pistes, tireurs, ordre des matchs, arbitres) à `generatePools`. Les **réglages** qui ont
  produit cette composition ne sont envoyés nulle part : nombre de poules, tailles min / max,
  critères de séparation (classement, club, région, nation, niveau) et leur ordre.
- Le brouillon vit dans l'état React (`poolPrepDraft`, `useCompetitionSessionSync.ts`) et, pour
  les poules seules, dans le `localStorage` du poste (`writePoolDraft`, `posteUiState.ts`). Il est
  effacé au lancement.
- Conséquences pour le DT, poules lancées :
  - en revenant sur la préparation, il retrouve les critères **par défaut**, pas ceux qu'il a
    choisis ; un autre poste, le MCP et le rejeu du journal ne les connaissent pas ;
  - la vue reste éditable : changer un critère retire les poules à l'écran, alors que les poules
    lancées, déjà jouées peut-être, ne changent pas. L'écran ment sur ce qui est en place.
- Fermer l'application avant le lancement perd la préparation, hors poules (ADR-0053,
  Conséquences).

## Décision

### 1. Les réglages du lancement sont un fait de l'épreuve

- `generatePools` gagne `preparation` (facultatif) :
  `{ poolCount, minPerPool, maxPerPool, separation: [{ key, enabled }] }`, `key` parmi
  `byRanking`, `byClub`, `byRegion`, `byNation`, `byLevel`, dans l'ordre de priorité du DT.
  - Avec `composition` : l'écran envoie les réglages qui l'ont produite. Le moteur les enregistre
    tels quels, sans retirer.
  - Sans `composition` : le moteur enregistre les réglages de son propre tirage (`poolCount`
    retenu, tailles, `separation` reçue ou par défaut ; avec la répartition par rang du tour,
    classement seul actif, les autres critères inactifs, [ADR-0080](0080-poules-de-niveau-par-rang.md)).
    _(Amendé le 2026-12-15 : remplace « `separation` reçue ou par défaut) », ADR-0080.)_
- `PoolsGenerated` gagne `preparation`, **champ facultatif rétrocompatible** en `schemaVersion` 1
  ([ADR-0007](0007-format-evenement.md)). **Absence** : réglages inconnus (poules lancées avant
  cette ADR). Le rejeu d'un ancien événement ne change rien d'autre.
- La projection (`projectCompetition`) garde `preparation` sur le tour ; `getCompetitionState`
  l'expose pour le tour de poules courant (`poolPreparation`). Une relance (`replace: true`) remplace les réglages du
  tour, comme les poules.
- Pas de migration : le journal et `session_state` (JSON) portent le champ
  ([ADR-0011](0011-migrations-schema-3-0.md), [ADR-0017](0017-projections-etat-epreuve.md)).

### 2. Poules lancées : la préparation est en lecture seule

- La vue montre les poules lancées et les réglages enregistrés (`preparation` de l'état). Réglages
  absents : nombre et tailles lus sur les poules lancées, critères affichés « non enregistrés ».
- Tant que le tour de poules n'est **pas clos** (`closePoolRound`) et qu'aucun tableau n'est
  généré, restent modifiables sur place :
  - la ou les **pistes** d'une poule, même nombre (commande existante, `assignMatches`, #1037 ;
    poule dédoublée, [ADR-0074](0074-poule-dedoublee.md) §4) ; _(amendé le 2026-12-12 : remplace
    « la **piste** d'une poule (commande existante, `assignMatches`, #1037) ; »)_
  - l'**arbitre** d'une poule, par la même écriture que l'onglet Poules (`assignMatches`,
    arbitres de la poule, principal propagé aux matchs, [ADR-0014](0014-affectation-arbitres-moteur-unique.md) ;
    poule dédoublée : un arbitre par piste, chacun propagé aux matchs de sa série, ADR-0074 §5) ;
    _(amendé le 2026-12-12 : remplace « arbitres de la poule, principal propagé aux matchs,
    ADR-0014) »)_
    neutralité et occupation dans la journée affichées comme en préparation (ADR-0053).
- Tour clos ou tableau généré : lecture seule totale.
- Le reste est figé : tireurs, ordre, nombre de poules, tailles, critères de séparation, ordre des
  matchs.

### 3. « Repréparer » pour modifier

- Bouton « Repréparer les poules » dans la vue figée, visible tant que le tour n'est pas clos et
  qu'aucun tableau n'est généré.
  - Confirmation ; si des scores sont saisis, l'alerte existante (perte des scores,
    `poolsHaveScores`).
  - La vue redevient éditable, **pré-remplie** avec les poules et les réglages lancés. Rien n'est
    écrit.
  - « Relancer les poules » : `generatePools` avec `composition`, `preparation`, `replace: true`.
  - « Annuler » : retour à la vue figée, poules lancées inchangées.
- Au-delà (tour clos, tableau généré), le DT annule d'abord les étapes suivantes par les commandes
  existantes ; cette ADR n'en ajoute pas.

### 4. Avant lancement : brouillon complet sur le poste

- Le brouillon du poste (`writePoolDraft`) garde toute la préparation : poules (arbitres prévus
  compris), nombre de poules, critères et leur ordre ; les tailles min / max restent dans
  `PosteUiState`. Clé par épreuve et par tour.
- Relu à la réouverture de l'épreuve, effacé au lancement. Lecture tolérante, comme aujourd'hui.
- Pas de brouillon dans le moteur : l'alternative écartée de l'ADR-0053 le reste.

## Conséquences

- Contrat : `generatePools.preparation` ; `getCompetitionState` → `poolPreparation` du tour courant.
  Outil MCP `generate_pools` régénéré (`npm run docs:mcp`).
- Journal : `PoolsGenerated.preparation` facultatif. Le multi-poste, le MCP et le rejeu voient les
  mêmes réglages.
- Interface : `PoolPrepView` gagne un mode figé ; le comportement actuel « préparation éditable
  après lancement, Annuler les modifications » (#1992) disparaît au profit de « Repréparer ».
- Tests à écrire :
  - `generatePools` avec `composition` et `preparation` : réglages au journal et dans l'état,
    composition intacte ;
  - sans `composition` : réglages du tirage du moteur enregistrés ;
  - rejeu d'un `PoolsGenerated` sans `preparation` : état identique, réglages absents ;
  - relance : réglages remplacés ;
  - vue figée : aucun contrôle de répartition actif, piste et arbitre modifiables tour ouvert,
    rien de modifiable tour clos ;
  - « Repréparer » : vue pré-remplie avec les réglages lancés ; « Annuler » n'écrit rien ;
  - brouillon du poste : critères et nombre restaurés après rechargement, effacés au lancement.

## Alternatives écartées

- **Réglages dans le `localStorage` du poste seulement** : perdus sur un autre poste ou une autre
  machine, invisibles du MCP et du rejeu. Le lancement est un fait de l'épreuve, ses réglages aussi.
- **Nouvel événement `PoolPreparationRecorded`** : deux événements pour un seul fait (le
  lancement), contraire à [ADR-0005](0005-journal-un-fait-un-chemin.md).
- **Préparation éditable après lancement, appliquée seulement à la relance** (comportement actuel)
  : l'écran montre une répartition qui n'est pas celle en place.
- **Brouillon partagé dans le moteur avant lancement** : nouvel état « préparé » et nouvelle
  commande pour un brouillon que le DT remanie sans cesse (ADR-0053, alternatives écartées).
- **Repasser par l'appel pour modifier** : détour inutile quand l'appel n'a pas changé.
