# ADR-0053 — Les arbitres se planifient dès la préparation des poules : la composition porte l'arbitre, le moteur propose et écrit au lancement

- **Statut** : Acceptée (2026-12-01, validée par le mainteneur, PR #2488) ; amendée le
  2026-12-01 (arbitre occupé ailleurs dans la journée, PR #2506, validé par le mainteneur) ;
  amendée le 2026-12-11 (brouillon gardé par le poste, `preparation` dans `PoolsGenerated`,
  ADR-0066, PR #2680, validé par le mainteneur) ; amendée le 2026-12-12 (poule dédoublée : un
  arbitre par piste, [ADR-0074](0074-poule-dedoublee.md) §5, validé par le mainteneur, #2714) ;
  amendée le 2026-12-15 (arbitres de la composition avec leur rôle, table `referee_assignments`,
  [ADR-0084](0084-arbitres-multiples-roles.md), validé par le mainteneur le 2026-12-15) ;
  amendée le 2026-12-16 (plus de plafond d'arbitres par poule, `maxRefereesPerPool` ni lu ni
  écrit ; poule dédoublée : sur chaque piste son `P` puis ses `A`, ADR-0084 §1, validé par le
  mainteneur le 2026-12-16) ; amendée le 2026-12-24 (aperçu sur `composition` : pas de verrous de match, `lockedMatchIds` refusé, #2975, validé par le mainteneur le 2026-12-24)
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
  `referees` (facultatif) : `[{ refereeId, role, strip? }]`, rôle `P` ou `A`
  ([ADR-0084](0084-arbitres-multiples-roles.md) §1, §5), ou `refereeIds` en compatibilité
  (l'arbitre principal d'abord, puis les suivants en `A`, dans l'ordre), jamais les deux ; sans
  plafond : 1, 2, 3 arbitres ou plus (`maxRefereesPerPool` n'est ni lu ni écrit). Poule
  dédoublée : sur chaque piste (`strip` = rang de la piste), son principal puis ses assistants
  dans l'ordre, chacun propagé aux matchs de sa série ([ADR-0074](0074-poule-dedoublee.md) §5,
  [ADR-0084](0084-arbitres-multiples-roles.md) §1) ; `refereeIds` en compatibilité : un principal
  par piste, dans l'ordre des pistes, au plus le nombre de pistes. Un arbitre deux fois sur la
  poule (même sur deux pistes) : `referee_already_assigned`. _(Amendé le 2026-12-16 : remplace
  « (l'arbitre principal d'abord, puis les suivants en `A`), jamais les deux ; au plus
  `maxRefereesPerPool` (1 par défaut). Poule dédoublée : un principal par piste (`strip` = rang
  de la piste), dans l'ordre des pistes, au plus le nombre de pistes de la poule, chacun propagé
  aux matchs de sa série (ADR-0074 §5). Un arbitre deux fois sur la poule :
  `referee_already_assigned`. ».)_ _(Amendé le 2026-12-12 : remplace « l'arbitre principal
  d'abord, puis les suivants, au plus `maxRefereesPerPool` (1 par défaut). ».)_ _(Amendé le
  2026-12-15 : remplace « `refereeIds` (facultatif) : l'arbitre principal d'abord, puis les
  suivants, au plus `maxRefereesPerPool` (1 par défaut). Poule dédoublée : un arbitre par
  piste ».)_
  - On écrit ces arbitres **dans la transaction** des poules (`runCommand`, ADR-0005, 0006,
    0018). La poule et ses matchs reçoivent l'arbitre comme par `assignReferee` (`poolNumber`) :
    même fonction d'écriture, même propagation aux matchs.
  - On contrôle la neutralité par `neutralityConflicts` seulement (ADR-0014), et l'occupation
    sur une autre épreuve de la journée par la lecture du moteur (#1714). Un conflit avertit sans
    bloquer : la sortie de `generatePools` gagne `refereeConflicts`
    (`{ poolNumber, refereeId, reasons }`), `reasons` = critères de neutralité et
    `busy_elsewhere`. _(Amendé le 2026-12-01 : remplace « On contrôle la neutralité par
    `neutralityConflicts` seulement (ADR-0014). Un conflit avertit sans bloquer : la sortie de
    `generatePools` gagne `refereeConflicts` (`{ poolNumber, refereeId, reasons }`). ».)_
  - Un identifiant qui n'est pas un arbitre de l'épreuve est refusé par `referee_not_found`
    (code existant, [ADR-0009](0009-codes-erreur.md)). Poule dédoublée, plus de `refereeIds` que
    de pistes : refus `invalid_composition` (code existant). _(Amendé le 2026-12-16 : remplace
    « Plus d'arbitres que `maxRefereesPerPool` (poule dédoublée : que de pistes) : refus
    `invalid_composition` (code existant). ».)_ _(Amendé le 2026-12-12 : remplace « Plus d'arbitres que `maxRefereesPerPool` :
    refus `invalid_composition` (code existant). ».)_
  - Sans `composition` (tirage par le moteur), rien ne change : pas d'arbitre, puis
    `assignReferees` comme aujourd'hui.
- **La proposition vient du moteur unique.** `assignReferees` accepte `composition` (poules
  provisoires : numéro et tireurs), **seulement avec `dryRun: true`** ; sinon refus
  `invalid_composition`.
  - Le moteur calcule l'affectation sur ces poules, avec les réglages de l'épreuve et les arbitres
    occupés ailleurs dans la journée (#1714), et ne lit pas les poules en base. Une poule qui a déjà
    ses arbitres prévus les garde, sauf `replace`. `lockedMatchIds` est refusé avec `composition`.
    _(Amendé le 2026-12-24 : remplace « Le moteur calcule l'affectation sur ces poules, avec les
    réglages de l'épreuve, les verrous et les arbitres occupés ailleurs dans la journée (#1714), et
    ne lit pas les poules en base. ».)_
  - La sortie reste celle d'`assignReferees` (affectations, manques expliqués, avertissements).
  - Pas de nouvelle opération : la préparation, le MCP et un poste client passent par la même
    commande ([ADR-0008](0008-nommage-contrat.md)).
- **L'écran de préparation garde l'arbitre sur la poule du brouillon.**
  - Choix à la main ou proposition (`assignReferees`, `dryRun`) ; les conflits de neutralité
    affichés viennent de `neutralityConflicts`, recalculés à chaque permutation de tireurs ;
    l'occupation dans la journée vient de la requête `listBusyElsewhere`. _(Amendé le 2026-12-01 :
    remplace « les conflits affichés viennent de `neutralityConflicts`, recalculés à chaque
    permutation de tireurs. ».)_
  - Au lancement et à la relance, l'écran envoie les arbitres dans la composition : une relance
    les conserve.
- **Arbitres hors du journal.** `PoolsGenerated` ne porte pas les arbitres
  ([ADR-0007](0007-format-evenement.md)) : ils restent hors du journal, comme ceux
  d'`assignReferee`, jusqu'à `RefereeAssigned` ; seul `preparation` s'y ajoute
  ([ADR-0066](0066-preparation-poules-figee-au-lancement.md)). _(Amendé le 2026-12-11 : remplace
  « **Journal inchangé.** `PoolsGenerated` garde son format : les arbitres restent hors du
  journal, comme ceux d'`assignReferee`, jusqu'à `RefereeAssigned`. ».)_
- **Table des rôles.** Les arbitres s'écrivent dans la table `referee_assignments` (migration
  61, [ADR-0084](0084-arbitres-multiples-roles.md) §2, [ADR-0011](0011-migrations-schema-3-0.md)),
  le principal restant dans les colonnes `referee_id` des poules et des matchs, dans la même
  transaction. _(Amendé le 2026-12-15 : remplace « **Pas de migration.** Les arbitres s'écrivent
  dans les colonnes existantes des poules et des matchs (ADR-0011). ».)_

## Conséquences

- Contrat : `generatePools.composition[].refereeIds` (et `referees`, ADR-0084), `generatePools` → `refereeConflicts`,
  `assignReferees.composition` (aperçu seulement). _(Amendé le 2026-12-15 : remplace « Contrat :
  `generatePools.composition[].refereeIds`, `generatePools` → `refereeConflicts` ».)_ Outils MCP régénérés (`npm run docs:mcp`).
- Tests à écrire : écriture des arbitres au lancement (poule et matchs), conflit signalé sans
  refus, `referee_not_found`, trois arbitres acceptés dans l'ordre (`P`, `A`, `A`) _(amendé le
  2026-12-16 : remplace « plafond `maxRefereesPerPool` »)_, relance qui conserve les arbitres,
  `assignReferees` avec `composition` sans `dryRun` refusé, aperçu identique au résultat d'un
  `assignReferees` sur les mêmes poules lancées.
- Le brouillon de préparation est gardé par le poste, arbitres prévus compris
  ([ADR-0066](0066-preparation-poules-figee-au-lancement.md) § 4) : fermer l'application avant le
  lancement ne le perd plus. _(Amendé le 2026-12-11 : remplace « Le brouillon de préparation
  n'est toujours pas enregistré : fermer l'application avant le lancement perd la préparation,
  arbitres compris (comportement actuel des tireurs). ».)_
- Le planning (#1958) pourra proposer les arbitres poule par poule sur la même commande.
- Les feuilles de poule imprimées en préparation peuvent afficher l'arbitre prévu.

## Amendement du 2026-12-01 : arbitre occupé ailleurs dans la journée (PR #2506)

Validé par le mainteneur le 2026-12-01, avant le code, à la revue de #2506.

- Un arbitre prévu peut être **occupé sur une autre épreuve de la journée** (#1714). L'occupation
  est celle que lit le moteur (`eventDays.getAssignments`) : poule lancée non terminée, match de
  tableau en cours. Elle avertit **sans bloquer**, comme un conflit de neutralité.
- `generatePools` → `refereeConflicts[].reasons` accepte, en plus des critères de neutralité,
  `busy_elsewhere` (`PoolRefereeConflictReason`). Les autres sorties (`assignReferees`,
  `assignReferee`) gardent les critères de neutralité seuls.
- L'écran de préparation affiche cette occupation à côté des conflits de neutralité, par la
  requête existante `listBusyElsewhere` (pas de nouvelle opération).
- Limite connue : un arbitre prévu en préparation n'occupe rien tant que ses poules ne sont pas
  lancées, et l'occupation ne tient pas compte de l'horaire. La planification des arbitres et des
  pistes par créneau relève d'un ticket et d'ADR à venir.

## Alternatives écartées

- **Enregistrer un brouillon de poules dans le moteur (état « préparé »), puis `assignReferee`
  dessus** : nouvel état de l'épreuve, nouvel événement ou migration, pour un brouillon que le DT
  remanie sans cesse. La composition envoyée au lancement suffit.
- **Lancer les poules pour pouvoir affecter, puis relancer** : la relance efface les arbitres et
  fige trop tôt la composition.
- **Calculer la proposition dans l'écran** (`autoAssignReferees` importé par l'interface) : le
  MCP et un poste client n'auraient pas les arbitres occupés dans la journée, lus par le moteur
  (ADR-0014 : un seul chemin). _(Amendé le 2026-12-24 : remplace « le MCP et un poste client
  n'auraient pas les verrous ni les arbitres occupés dans la journée, lus par le moteur (ADR-0014 :
  un seul chemin). ».)_
- **Nouvelle requête `getPoolRefereeProposal`** : doublon d'`assignReferees` en aperçu, même
  moteur, même sortie.
- **Mettre les arbitres dans `PoolsGenerated`** : changement de format d'événement, alors que
  l'affectation à la main n'est pas journalisée ; à trancher avec `RefereeAssigned`.
