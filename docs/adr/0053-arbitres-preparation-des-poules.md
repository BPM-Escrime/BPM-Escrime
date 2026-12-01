# ADR-0053 — Les arbitres se planifient dès la préparation des poules : la composition porte l'arbitre, le moteur propose et écrit au lancement

- **Statut** : Acceptée (2026-12-01, validée par le mainteneur, PR #2488)
- **Date** : 2026-12-01
- **Tickets** : #2487, #2471, #1958, #1714

## Contexte

- La préparation des poules (`PoolPrepView.tsx`) est un brouillon de l'écran. Rien n'est écrit
  avant « Lancer les poules ». Le lancement appelle `generatePools` avec la `composition` retenue
  par le DT (`usePoolsLaunch.ts`) : poule, piste, tireurs, ordre des matchs. La composition ne
  porte **pas** d'arbitre.
- Les arbitres ne s'affectent qu'à des poules lancées : `assignReferees` (moteur unique,
  [ADR-0014](0014-affectation-arbitres-moteur-unique.md)) et `assignReferee` (`poolNumber`),
  dans `src/main/engine/commands/refereeing.ts`.
- Conséquences pour le DT :
  - il ne voit pas, pendant qu'il compose les poules, quel arbitre ira sur quelle poule, ni les
    conflits de neutralité qu'une permutation de tireurs crée ;
  - il ne peut pas annoncer les arbitres avec les poules (affichage, feuilles imprimées) ;
  - une relance (`replace: true`) recrée les poules et perd les arbitres déjà affectés.
- Les arbitres ne sont pas au journal (`RefereeAssigned` attend le dégel prévu par l'ADR-0014).

## Décision

- **La composition porte l'arbitre.** Chaque poule de `composition` (`generatePools`) gagne
  `refereeIds` (facultatif) : l'arbitre principal d'abord, puis les suivants, au plus
  `maxRefereesPerPool` (1 par défaut).
  - On écrit ces arbitres **dans la transaction** des poules (`runCommand`, ADR-0005, 0006,
    0018). La poule et ses matchs reçoivent l'arbitre comme par `assignReferee` (`poolNumber`) :
    même fonction d'écriture, même propagation aux matchs.
  - On contrôle la neutralité par `neutralityConflicts` seulement (ADR-0014). Un conflit avertit
    sans bloquer : la sortie de `generatePools` gagne `refereeConflicts`
    (`{ poolNumber, refereeId, reasons }`).
  - Un identifiant qui n'est pas un arbitre de l'épreuve est refusé par `referee_not_found`
    (code existant, [ADR-0009](0009-codes-erreur.md)). Plus d'arbitres que
    `maxRefereesPerPool` : refus `invalid_composition` (code existant).
  - Sans `composition` (tirage par le moteur), rien ne change : pas d'arbitre, puis
    `assignReferees` comme aujourd'hui.
- **La proposition vient du moteur unique.** `assignReferees` accepte `composition` (poules
  provisoires : numéro et tireurs), **seulement avec `dryRun: true`** ; sinon refus
  `invalid_composition`.
  - Le moteur calcule l'affectation sur ces poules, avec les réglages de l'épreuve, les verrous et
    les arbitres occupés ailleurs dans la journée (#1714), et ne lit pas les poules en base.
  - La sortie reste celle d'`assignReferees` (affectations, manques expliqués, avertissements).
  - Pas de nouvelle opération : la préparation, le MCP et un poste client passent par la même
    commande ([ADR-0008](0008-nommage-contrat.md)).
- **L'écran de préparation garde l'arbitre sur la poule du brouillon.**
  - Choix à la main ou proposition (`assignReferees`, `dryRun`) ; les conflits affichés viennent
    de `neutralityConflicts`, recalculés à chaque permutation de tireurs.
  - Au lancement et à la relance, l'écran envoie les arbitres dans la composition : une relance
    les conserve.
- **Journal inchangé.** `PoolsGenerated` garde son format ([ADR-0007](0007-format-evenement.md)) :
  les arbitres restent hors du journal, comme ceux d'`assignReferee`, jusqu'à `RefereeAssigned`.
- **Pas de migration.** Les arbitres s'écrivent dans les colonnes existantes des poules et des
  matchs ([ADR-0011](0011-migrations-schema-3-0.md)).

## Conséquences

- Contrat : `generatePools.composition[].refereeIds`, `generatePools` → `refereeConflicts`,
  `assignReferees.composition` (aperçu seulement). Outils MCP régénérés (`npm run docs:mcp`).
- Tests à écrire : écriture des arbitres au lancement (poule et matchs), conflit signalé sans
  refus, `referee_not_found`, plafond `maxRefereesPerPool`, relance qui conserve les arbitres,
  `assignReferees` avec `composition` sans `dryRun` refusé, aperçu identique au résultat d'un
  `assignReferees` sur les mêmes poules lancées.
- Le brouillon de préparation n'est toujours pas enregistré : fermer l'application avant le
  lancement perd la préparation, arbitres compris (comportement actuel des tireurs).
- Le planning (#1958) pourra proposer les arbitres poule par poule sur la même commande.
- Les feuilles de poule imprimées en préparation peuvent afficher l'arbitre prévu.

## Alternatives écartées

- **Enregistrer un brouillon de poules dans le moteur (état « préparé »), puis `assignReferee`
  dessus** : nouvel état de l'épreuve, nouvel événement ou migration, pour un brouillon que le DT
  remanie sans cesse. La composition envoyée au lancement suffit.
- **Lancer les poules pour pouvoir affecter, puis relancer** : la relance efface les arbitres et
  fige trop tôt la composition.
- **Calculer la proposition dans l'écran** (`autoAssignReferees` importé par l'interface) : le
  MCP et un poste client n'auraient pas les verrous ni les arbitres occupés dans la journée, lus
  par le moteur (ADR-0014 : un seul chemin).
- **Nouvelle requête `getPoolRefereeProposal`** : doublon d'`assignReferees` en aperçu, même
  moteur, même sortie.
- **Mettre les arbitres dans `PoolsGenerated`** : changement de format d'événement, alors que
  l'affectation à la main n'est pas journalisée ; à trancher avec `RefereeAssigned`.
