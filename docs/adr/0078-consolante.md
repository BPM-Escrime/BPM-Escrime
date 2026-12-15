# ADR-0078 — Consolante : tableau à part pour les éliminés des poules ou du premier tour, réglage de la phase tableau, classement officiel inchangé ; double élimination et repêchage écartés

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-14). Amendements annoncés de l'[ADR-0041](0041-controles-structure-mode-expert.md) (S6), de l'[ADR-0044](0044-equipes-formule-v2.md) (tableau d'équipes) et de l'[ADR-0046](0046-toutes-les-places-equipes-export.md) (refus en équipes), à écrire dans la PR du lot de code (« Amendements annoncés ») ; amendée le 2026-12-14 (consolante créée par le moteur seul, l'écran la relit ; validé par le mainteneur) ; amendée le 2026-12-15 (entrants figés au premier match joué de la consolante, correction du premier tour refusée ensuite ; validé par le mainteneur)
- **Date** : 2026-12-14
- **Tickets** : #1948 (lot 4, étape G7 ; formule I10 ; I11 et I12 écartées) ; précise [ADR-0036](0036-formule-v2-arbre-par-phase.md) (phase tableau ; Alternatives écartées : « les cas visés s'expriment comme réglages de phase dans un arbre »), [ADR-0041](0041-controles-structure-mode-expert.md) (S6) et [ADR-0044](0044-equipes-formule-v2.md) (briques refusées en équipes) ; s'appuie sur [ADR-0002](0002-couches-et-dependances.md), [ADR-0005](0005-journal-un-fait-un-chemin.md), [ADR-0007](0007-format-evenement.md), [ADR-0017](0017-projections-etat-epreuve.md), [ADR-0046](0046-toutes-les-places-equipes-export.md)

## Contexte

- L'épique #1948 prévoyait au lot 4 (étape G7) trois formats : la **consolante** (I10), le
  **tableau à repêchage** (I11) et la **double élimination** (I12).
- Aucun règlement fourni ne les décrit (FIE Organisation août 2026, RS FFE fleuret 2025-2026,
  livrets ASL 2026-2027) :
  - le RS FFE écrit, pour chaque épreuve individuelle, « Tableau d'élimination directe sans
    repêchage » ; le livret 2 ASL, « sans repêchage, ni combats de classements » ;
  - la FIE classe les éliminés des poules d'après les poules, après les qualifiés (o.82) ;
  - les seuls tableaux des perdants des règlements (FIE o.108-110, RS FFE équipes N2 et N3)
    sont des tableaux de classement, déjà couverts par « toutes les places » (ADR-0046).
- La consolante est une pratique d'animation (jeunes, club) : les éliminés jouent un second
  tableau, qui a son propre podium.
- Code :
  - « consolation » désigne déjà les **tableaux de classement** de « toutes les places »
    (`ConsolationBracket`, `syncConsolationBrackets`, état `consolationBrackets`) ;
  - ces tableaux n'ont ni commande ni événement propres : ils se recalculent depuis les
    résultats (dérivés, ADR-0017). Leurs scores passent par `recordScore` (`ScoreRecorded`,
    `TableauMatchDecided`) ;
  - le store de double élimination, jamais branché, a été supprimé le 2026-12-09 (e4ceb99f5) ;
  - le glossaire dit « l'application ne propose pas de repêchage ».
- L'ADR-0036 a écarté le graphe à arêtes : la consolante doit s'exprimer comme réglage de phase.
- Arbitrage du mainteneur, 2026-12-14 :
  - consolante seule ; double élimination et repêchage écartés ;
  - entrants réglables : éliminés des poules, perdants du premier tour du tableau, ou les deux ;
  - le classement officiel ne change pas ; la consolante a son classement à part ;
  - les poules de niveau par groupes de rang (I9) font l'objet d'un ticket à part.

## Décision

**Réglage de la phase tableau**

- On ajoute à la phase tableau le réglage `plate` (`TableauPhase.plate`, domaine pur) :

  ```ts
  interface PlateSettings {
    entrants: 'pool' | 'firstRound' | 'both';
    thirdPlace: boolean; // match pour la 3e place de la consolante
  }
  ```

  - `pool` : les tireurs éliminés au tour de poules qui précède le tableau ;
  - `firstRound` : les perdants du premier tour joué du tableau (hors exempts) ;
  - `both` : les deux.

  Absent : pas de consolante, comme aujourd'hui.

- Nom : `plate` est le terme anglais de la consolante. `consolation` reste aux tableaux de
  classement, pour ne pas confondre les deux.
- Les matchs de la consolante suivent le score maximum et la durée de la phase tableau.
- Contrôles de formule (`invalid_settings`) :
  - `entrants` `pool` ou `both` sans tour de poules juste avant le tableau ;
  - `entrants` `firstRound` ou `both` avec `allPlaces` : les perdants du premier tour jouent
    déjà leurs places ;
  - consolante sur un tableau arrêté (`stopAt`) ou sur le tableau qui le suit.
- En équipes, la consolante est refusée (`team_brick_unsupported`) : ADR-0044 et ADR-0046
  amendées (voir « Amendements annoncés »).
- Une fois le tableau tiré, `plate` ne change plus (S6, comme « toutes les places ») : ADR-0041
  amendée (voir « Amendements annoncés »).

**Construction par le moteur, dérivée des faits**

- Une fonction pure du domaine (`shared/domain/tableau/plate.ts`) construit la consolante :
  - entrants dans l'ordre du classement officiel : perdants du premier tour par rang d'entrée
    au tableau, puis éliminés des poules par rang de poules ;
  - taille : la puissance de 2 supérieure ou égale, placement strict
    (`generateSeedingChart`), exempts aux premiers rangs ; pas de tirage (ADR-0045) ;
  - petite finale si `thirdPlace`.
- Le moteur la crée dès que tous ses entrants sont connus : au tirage du tableau pour `pool`,
  à la fin du premier tour pour `firstRound` et `both`. Seul le moteur la crée : l'écran la
  relit dans l'état et appelle les mêmes fonctions du domaine pour sa fin et son classement.
  _(Amendé le 2026-12-14 : remplace « Le moteur et l'écran appellent la même fonction, comme
  pour les tableaux de classement. » ; un dérivé créé aussi par l'écran contredit l'ADR-0017.)_
- **Entrants figés au premier match joué.** Tant qu'aucun match de la consolante n'est joué
  (score, abandon, forfait ; exemptions exclues), elle suit ses entrants : une correction du
  premier tour du tableau principal la reconstruit, ou la retire si le tour n'est plus complet.
  Dès son premier match joué, ses entrants ne changent plus : la correction d'un match du premier
  tour du tableau principal (`recordScore`, `clearScore`) est refusée (`next_match_played`),
  comme celle d'un match dont le suivant est joué. Pour corriger, effacer d'abord les scores
  joués de la consolante. _(Amendé le 2026-12-15 : ajoute ce paragraphe, absent de la première
  rédaction ; validé par le mainteneur.)_
- **Identifiants** déterministes (ADR-0017) : matchs `plate-<tour>-<position>`, préfixés par
  le groupe d'un tableau séparé (ADR-0024).
- **État** : la consolante est un dérivé (ADR-0017), rangée dans l'état de session à côté de
  `consolationBrackets` (champ `plate`), recalculée au rejeu (`rebuildCompetitionState`).
- **Journal** (ADR-0007) : pas de nouvel événement. Les scores passent par `recordScore`
  (`ScoreRecorded`, `TableauMatchDecided`), la correction par `clearScore`, l'abandon et le
  forfait par le chemin des tableaux de classement. La projection range le match par son
  identifiant.
- Arbitres, pistes, tablettes, appareils de piste, durée estimée et décompte des matchs
  comptent les matchs de la consolante comme ceux du tableau.
- La phase tableau n'est terminée (`TableauCompleted`, phase Résultats) que lorsque la
  consolante l'est aussi.

**Classement**

- Le classement officiel ne change pas : les entrants gardent la place que leur donnent les
  poules ou le tableau (FIE o.82). Écran, PDF du classement, `.fff`, XML (`ffe`, `fie`),
  publication GREG / FTP et `export_results` l'ignorent.
- La consolante a son propre classement (`plateRanking`), calculé comme celui d'un tableau sans
  « toutes les places » : vainqueur, finaliste, 3e (ex aequo sans petite finale), puis par tour.
  Il est servi par `getCompetitionState`.

**Écran, PDF, MCP**

- L'écran du tableau affiche la consolante dans une section à part. L'écran des résultats
  affiche son podium sous le classement officiel.
- Le PDF du tableau l'imprime ; le PDF « Consolante » imprime son classement.
- L'éditeur de formule règle la consolante sur la phase tableau (« Consolante » : entrants,
  petite finale). L'agent la règle par `updateCompetitionFormula` (`setPhase`), comme le reste
  de la phase.

**Écartés**

- **Double élimination** et **tableau à repêchage** ne sont pas proposés. Le glossaire le dit ;
  le tableau des formules de l'épique est mis à jour (I11, I12 écartées).

**Amendements annoncés, écrits avec le lot de code (écrits le 2026-12-14)**

ADR acceptées : chaque phrase s'écrit sur place, avec « remplace « … » », dans la PR du lot de
code qui la prouve par le code et les tests ([ADR-0001](0001-processus-adr.md)).

- **ADR-0041, S6** : la liste des réglages figés d'un tableau tiré gagne la consolante :
  « le mode d'un tableau tiré (petite finale, « toutes les places » et sa borne `placesUpTo`,
  mode de tirage, consolante `plate`, [ADR-0078](0078-consolante.md)) non plus ».
- **ADR-0044, tableau d'équipes** : « seul un tableau arrêté (`stopAt`) reste refusé
  (`team_brick_unsupported`) » devient « un tableau arrêté (`stopAt`) et la consolante (`plate`,
  ADR-0078) restent refusés (`team_brick_unsupported`) ».
- **ADR-0046, toutes les places en équipes** : « le refus `team_brick_unsupported` ne vaut plus
  que pour un tableau arrêté (`stopAt`) » devient « le refus `team_brick_unsupported` ne vaut
  plus que pour un tableau arrêté (`stopAt`) et pour la consolante (`plate`, ADR-0078) ».

## Conséquences

- La formule I10 devient réalisable, pour les éliminés des poules, du premier tour ou des deux.
- **Une épreuve existante se rejoue à l'identique** : sans `plate`, rien ne change. Aucune
  migration de schéma, aucun nouvel événement.
- Le classement officiel et les exports fédéraux ne bougent pas, même avec une consolante.
- Une épreuve avec consolante se termine plus tard : la phase Résultats attend la consolante.
- Le glossaire change : « Les tireurs éliminés peuvent seulement jouer des matchs de
  classement » devient faux ; il gagne l'entrée « Consolante » (lot de code).
- Tests attendus :
  - construction : 3, 5, 8, 13 entrants ; ordre ; exempts ; identifiants ; petite finale ;
  - entrants `pool`, `firstRound`, `both` ; création au bon moment ;
  - contrôles de formule, refus en équipes, verrou S6 ;
  - scores, correction, abandon dans la consolante ; journal et rejeu ;
  - fin de phase qui attend la consolante ;
  - classement officiel, `.fff` et XML identiques avec et sans consolante ;
  - `plateRanking` ; écran ; PDF ; éditeur ; MCP.

## Alternatives écartées

- **Nouveau type de phase `consolation`** : la consolante court en même temps que le tableau ;
  une phase à part demanderait une arête vers ses entrants, que l'ADR-0036 écarte.
- **Consolante qui place ses entrants au classement officiel** : contraire à la FIE (o.82) et
  aux exports fédéraux ; écartée par le mainteneur.
- **Tirage de la consolante** (modes de l'ADR-0045) : demanderait une graine et un événement ;
  le placement strict suffit pour une animation.
- **Double élimination, repêchage** : aucun règlement ne les décrit, et le RS FFE et l'ASL
  écrivent « sans repêchage » ; écartés par le mainteneur.
