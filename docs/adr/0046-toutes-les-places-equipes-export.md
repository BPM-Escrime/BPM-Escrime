# ADR-0046 — Toutes les places en équipes (tableaux de classement créés par le moteur), places tirées bornées, export XML à une `SuiteDeTableaux` par tableau

- **Statut** : Acceptée (validée par le mainteneur le 2026-11-28) ; amendée le 2026-11-28 (refus `team_brick_unsupported` précisé à la phase tableau, validé par le mainteneur) ; amendée le 2026-11-28 (places au-delà de la borne : rangs distincts en individuel, ex aequo en équipes ; validé par le mainteneur) ; amendée le 2026-11-28 (places au-delà de la borne : rangs distincts aussi en équipes, FIE o.98.3 ; demandé par le mainteneur après la vérification des règlements FIE, FFE et ASL ; validé par le mainteneur) ; amendée le 2026-11-28 (phrases restées en place alignées sur les rangs distincts en équipes ; validé par le mainteneur) ; amendée le 2026-12-14 (consolante refusée en équipes, ADR-0078 ; validé par le mainteneur)
- **Date** : 2026-11-28
- **Tickets** : #1948 (lot 2, étape G2 ; formules E1, E3, I8) ; précise [ADR-0044](0044-equipes-formule-v2.md) (« toutes les places » refusé en équipes jusqu'à G2), [ADR-0036](0036-formule-v2-arbre-par-phase.md) (phase tableau), [ADR-0041](0041-controles-structure-mode-expert.md) (S6), [ADR-0045](0045-tirage-du-tableau.md) (tirage) ; s'appuie sur [ADR-0002](0002-couches-et-dependances.md), [ADR-0007](0007-format-evenement.md), [ADR-0017](0017-projections-etat-epreuve.md), [ADR-0024](0024-tableaux-separes-equipes-moteur.md)

## Contexte

- **Individuel**. « Toutes les places » (`TableauPhase.allPlaces`, `playAllPositions`) existe :
  - le tableau principal est le plus grand tableau plein (`mainTableauSize`), et des barrages
    servent les suivants ;
  - les perdants de chaque tour vont dans des **tableaux de classement** complets, chacun avec sa
    petite finale, jusqu'à la dernière place (`syncConsolationBrackets`, identifiants `cons-…`) ;
  - le moteur et l'écran appellent la même fonction. Les tableaux de classement n'ont ni commande
    ni événement : ils se recalculent depuis les résultats.
- **Équipes** :
  - « toutes les places » est refusé (`team_brick_unsupported`, ADR-0044) ;
  - le tableau d'équipes est un tableau englobant avec exempts (`planTeamTableau`). Sa petite
    finale est la case `{ round: 1, position: 1 }`, créée par le moteur quand les deux
    demi-finales sont finies (`TeamMatchScheduled`) ;
  - les rencontres sont rangées dans `team_matches` : `table_id` vaut l'épreuve au tableau, et
    `NULL` en poule.
- **Aucune borne** : on tire toutes les places ou aucune. Les reliquats `placesToFence` et
  `fifthPlaceMatch` (`TableauPhase.legacy`) s'enregistrent, mais personne ne les lit.
- **Export XML** :
  - l'individuel écrit **une seule** `SuiteDeTableaux` (« Place n°1 »), sans les tableaux de
    classement. Il sort la petite finale comme un tableau « A3 » de taille 3 ;
  - l'XML d'équipes n'écrit ni `<Phases>`, ni tableau, ni match ;
  - le PDF du tableau d'équipes n'imprime pas la petite finale.
- **Export réel** (demi-finale par équipes de Tarbes, Engarde 10.25, `CompetitionParEquipes`
  3.3) :
  - une `PhaseDeTableaux` et huit `SuiteDeTableaux` (`SuiteTab_A` « Tableau principal »,
    `SuiteTab_F` « Tableau pour la 5e place », `SuiteTab_H` « Match pour la 3e place »…) ;
  - chaque `<Tableau>` (`ID` = lettre + taille, `Titre`, `Taille`) désigne la suite de ses
    éliminés (`DestinationDesElimines`). Un match porte `<Equipe REF Score Statut Place Cote>` et
    ses `<Assaut>` ;
  - les places 1 à 16 sont tirées, pas les places 17 à 32.
- Arbitrage du mainteneur, 2026-11-28 :
  - en équipes, on garde le tableau englobant avec exempts, et non les barrages de l'individuel ;
  - le DT peut borner les places tirées, en individuel et en équipes ;
  - l'export XML à plusieurs suites vaut pour l'individuel et pour les équipes ;
  - en équipes, le moteur crée les rencontres de classement au fil des résultats, rangées par
    `table_id`, sans nouvel événement.

## Décision

**Places tirées : réglage de la formule**

- On ajoute à la phase tableau le réglage `placesUpTo` (`TableauPhase.placesUpTo`). C'est la
  dernière place tirée : 4, 8, 16, 32, 64, 128 ou 256. Il n'est lu qu'avec `allPlaces`. Absent :
  toutes les places sont tirées, comme aujourd'hui.
- Un tableau de classement n'est créé que si sa première place est inférieure ou égale à
  `placesUpTo`. Les places au-delà sont classées par tour atteint, puis par rang d'entrée,
  avec des rangs distincts, en individuel comme en équipes
  (FIE o.98.3 : « à partir de la 17e place, les équipes sont classées, par tour du tableau, par
  leur place d'entrée » ; o.119.2.b). _(Amendé le 2026-11-28 : remplace « par tour atteint,
  puis par rang d'entrée (ex aequo par tour). » ; amendé à nouveau le 2026-11-28 : remplace
  « en individuel, rangs distincts dans le tour, au rang d'entrée ; en équipes, ex aequo par
  tour », contraire au règlement FIE.)_
- Le réglage vaut en individuel et en équipes. Il ne change ni la taille du tableau principal, ni
  les barrages (individuel), ni les exempts (équipes).
- `placesToFence` et `fifthPlaceMatch` restent des reliquats non lus (`legacy`). Une formule
  existante se rejoue à l'identique.
- Contrôle de formule : `placesUpTo` hors des valeurs admises, ou présent sans `allPlaces`, est
  refusé (`invalid_settings`).
- Une fois le tableau tiré, `placesUpTo` ne change plus (S6, comme « toutes les places »). (ADR-0041
  amendée le 2026-11-28).

**Toutes les places en équipes**

- On admet `allPlaces` dans une formule d'équipe. Sur la phase tableau, le refus
  `team_brick_unsupported` ne vaut plus que pour un tableau arrêté (`stopAt`) et pour la
  consolante (`plate`, [ADR-0078](0078-consolante.md) ; _amendé le 2026-12-14 : remplace « ne
  vaut plus que pour un tableau arrêté (`stopAt`) »_) ; le Tour Quest, la
  scission, le tour en vagues, les têtes de poule et l'entrée en binômes restent refusés
  (ADR-0044 amendée le 2026-11-28). _(Amendé le 2026-11-28 : remplace « Le refus
  `team_brick_unsupported` ne vaut plus que pour un tableau arrêté (`stopAt`). »)_
- Le tableau principal reste un tableau englobant avec exempts.
- **Tableaux de classement**, construits par une fonction pure du domaine
  (`shared/domain/teams/teamClassification.ts`), qui reprend la règle de l'individuel :
  - les perdants d'un tour de k rencontres (k ≥ 2) jouent les places k + 1 à 2k dans un tableau
    de taille k ;
  - ce tableau a lui-même ses tableaux de classement, jusqu'à la dernière place ou jusqu'à
    `placesUpTo` ;
  - chaque tableau de classement est placé au rang d'entrée des perdants dans le tableau d'origine
    (`seed`), tête de série 1 contre la dernière ;
  - un exempt avance sans rencontre, comme au tableau principal. Une équipe sans adversaire dans
    un tableau de classement est exempte.
- Le **moteur crée les rencontres** de classement au fil des résultats, dès que leurs deux
  équipes sont connues, comme la petite finale aujourd'hui. Le score, les cartons, les relais et
  les remplacements suivent le chemin des rencontres du tableau principal.
- **Identifiants** (déterministes, ADR-0017) :
  - un tableau de classement s'identifie par sa première place : `table_id` vaut
    `<épreuve>-c<première place>`, par exemple `-c5` ou `-c9` ;
  - une rencontre de classement vaut `<épreuve>-c<première place>-t<tour>-<position>`.

  Le tableau principal garde `table_id` = épreuve, et sa petite finale garde la case
  `{ round: 1, position: 1 }`. Les rencontres déjà créées ne changent pas.

- **Journal** (ADR-0007) : pas de nouvel événement. `TeamMatchScheduled` porte en plus le champ
  facultatif `table`, identifiant du tableau de classement ; absent, c'est le tableau principal.
  La projection range la rencontre par ce champ.
- **Classement final** (`teamFinalRanking`) :
  - les places tirées sont lues dans les tableaux de classement ;
  - au-delà de `placesUpTo`, les équipes sont classées par tour, puis par place d'entrée, avec
    des rangs distincts (FIE o.98.3) _(amendé le 2026-11-28 : remplace « au-delà de
    `placesUpTo`, le classement par tour et rang d'entrée reste celui d'aujourd'hui » ; et,
    plus haut, « classées comme sans « toutes les places » : » est retiré, en équipes sans
    toutes les places les perdants restent ex aequo)_ ;
  - le résultat est servi par `getCompetitionState.teams`, qu'utilisent l'écran, les PDF, les
    exports et le MCP.

**Export XML : une `SuiteDeTableaux` par tableau**

- On fait écrire à l'export XML une `SuiteDeTableaux` par tableau :
  - la suite principale, `SuiteTab_A` « Tableau principal » ;
  - puis une suite par tableau de classement, titrée par ses places (« Tableau pour la 5e
    place », « Match pour la 3e place »), avec une lettre par suite dans l'ordre de création.

  Chaque `<Tableau>` porte `ID` (lettre de la suite + taille), `Titre` et `Taille`. Le tableau
  d'un tour dont les perdants sont tirés porte `DestinationDesElimines`, qui désigne la suite de
  classement. C'est la forme de l'export réel.

- **Individuel** (`exportResultsXMLFFE`) :
  - la petite finale devient une suite « Match pour la 3e place », et non plus un tableau « A3 » ;
  - les barrages sont écrits comme le premier tableau de la suite principale, de taille double ;
  - les tableaux de classement sont écrits.
- **Équipes** (`exportTeamResultsXMLFFE`) :
  - l'XML gagne `<Phases>`, avec une `PhaseDeTableaux`, et des
    `<Equipe REF RangInitial RangFinal>` ;
  - chaque rencontre est un `<Match>` avec deux `<Equipe REF Score Statut Place Cote>` (score
    cumulé) et un `<Assaut>` par relais, `<Tireur REF Score Cote>` ;
  - un exempt s'écrit `<Equipe REF Statut="V" Place="1"/>` face à une `<Equipe/>` vide.
- L'export reste construit par une fonction pure à partir de l'état. Un test le compare à la
  structure de l'export réel de Tarbes (suites, tailles, destinations).
- Le tour de poules d'équipes n'est pas exporté en XML ici : sa forme fédérale reste à vérifier
  sur un export réel. Il fait l'objet d'un ticket (#2366).

**Écran et PDF**

- L'écran du tableau d'équipes affiche la petite finale et les tableaux de classement.
- Le PDF du tableau d'équipes les imprime. Le PDF du classement lit `teams.finalRanking` (sans
  changement).
- L'éditeur de formule règle `placesUpTo` sous « toutes les places » (liste « Places tirées
  jusqu'à », « toutes » par défaut), en individuel et en équipes.

## Conséquences

- **Les formats E1 et E3 deviennent réalisables** de bout en bout : sans poule, tirage par
  paires (ADR-0045), toutes les places tirées ou bornées, classement complet, export XML.
- **Une épreuve existante se rejoue à l'identique.** Sans `placesUpTo`, toutes les places restent
  tirées en individuel. Une épreuve par équipes sans `allPlaces` n'a que sa petite finale. Les
  anciens `TeamMatchScheduled`, sans `table`, désignent le tableau principal.
- L'export XML individuel change de forme : la petite finale et les tableaux de classement
  apparaissent, et le faux tableau « A3 » disparaît. Les lecteurs fédéraux reçoivent la forme de
  l'export réel.
- Aucune migration de schéma : `team_matches.table_id` existe déjà.
- Tests attendus :
  - tableaux de classement d'équipes : 4, 8, 16, 27 équipes, avec exempts ; identifiants ;
    places ;
  - borne `placesUpTo`, en individuel et en équipes ;
  - création des rencontres de classement par le moteur au fil des scores ; journal et
    projection ;
  - classement final ;
  - contrôles de formule et verrou S6 ;
  - export XML individuel et équipes, comparé à la structure de l'export réel ;
  - PDF ; écran ; éditeur.
