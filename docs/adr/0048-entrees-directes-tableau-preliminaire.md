# ADR-0048 — Entrées directes à une phase de la formule, effectif cible, et tableau qui suit un tableau arrêté (tableau préliminaire, composition en blocs)

- **Statut** : Acceptée (validée par le mainteneur le 2026-11-29) ; amendée le 2026-11-29 (ordre d'entrée de l'épreuve figé dans `entryOrder` ; validé par le mainteneur) ; amendée le 2026-11-29 (plages `initial` en places de l'ordre d'entrée, phrases alignées ; validé par le mainteneur) ; amendée le 2026-11-29 (`ties` d'une entrée `from: <phase>` à sa borne de fin, barrage, ADR-0049 ; validé par le mainteneur) ; amendée le 2026-12-11 (ordre d'entrée tiré par l'écran, transmis à `generatePools`, #2663 ; validé par le mainteneur le 2026-12-11) ; amendée le 2026-12-15 (tour de poules réparti par rang : blocs de rangs sur l'ordre d'entrée, [ADR-0081](0081-poules-de-niveau-par-rang.md) ; validé par le mainteneur) ; amendée le 2026-12-15 (entrée `initial` par numéro de série `serials` / `count`, entrée `from: <phase>` qui complète l'effectif `fill`, [ADR-0082](0082-entrees-par-numero-de-serie.md) ; validé par le mainteneur le 2026-12-15) ; amendée le 2026-12-15 (classement final : abandon d'un tireur issu d'une phase antérieure sur un tour `abandonLast`, [ADR-0083](0083-abandon-tireur-issu-phase-anterieure.md) ; validé par le mainteneur le 2026-12-15)
- **Date** : 2026-11-29
- **Tickets** : #1948 (lot 3, étape G5), #2356, #2357 ; précise [ADR-0036](0036-formule-v2-arbre-par-phase.md) (phases), [ADR-0037](0037-deroule-genere-par-la-formule.md) (tableau arrêté, phase qui suit), [ADR-0041](0041-controles-structure-mode-expert.md) (S2, S3, S4), [ADR-0042](0042-moteur-formules-multi-tours.md) (tirage des tours suivants, un seul tableau), [ADR-0045](0045-tirage-du-tableau.md) (tirage) ; s'appuie sur [ADR-0002](0002-couches-et-dependances.md), [ADR-0007](0007-format-evenement.md), [ADR-0017](0017-projections-etat-epreuve.md), [ADR-0040](0040-ex-aequo-a-la-barre.md)

## Contexte

- La formule v2 est une suite de phases. Chaque phase reçoit les qualifiés de la phase
  précédente, et seulement eux. Un tableau arrêté (`stopAt`) n'est suivi que d'un tour de
  poules ou d'une scission (ADR-0037), et le moteur refuse un second tableau (ADR-0042).
- Les règlements vérifiés le 2026-11-28 demandent :
  - **FIE, formule mixte A** (o.83 à o.88) : Championnats du monde seniors, Coupes du monde
    seniors, Grands Prix.
    - les 16 premiers du classement FIE sont exemptés des poules et du tableau préliminaire ;
    - après les poules, les 16 premiers à l'indice sont exemptés du tableau préliminaire ;
    - le tableau préliminaire va jusqu'à 32 restants ;
    - le tableau de 64 est composé en trois blocs : places 1 à 16 pour les exemptés FIE,
      tirés par tranches de 2 (o.87.2) ; places 17 à 32 pour les 16 premiers des poules, à
      l'indice ; places 33 à 64 pour les 32 issus du préliminaire, à leur indice des poules ;
  - **FFE, nationale EHS sur deux jours** (#2356) : entrée échelonnée par série aux tours 1,
    2 et 3 de la qualificative, puis une nationale de 96 avec entrée directe de la 1re série
    et du top 64 FIE ;
  - **FFE, nationale EH M17 sur 1,5 jour** (#2357 ; RS fleuret 19.2.1) : les 32 premiers de
    la qualificative vont directement à la nationale, les autres passent par un tableau qui
    qualifie 64 tireurs, et la nationale réunit 96 tireurs placés selon la qualificative.
- La « série FFE » du tireur n'existe pas dans les exports de l'extranet. Le rang d'entrée
  (numéro de série, ADR-0044 et `docs/FORMULES.md`) suit l'ordre des séries.
- Arbitrage du mainteneur, 2026-11-29 :
  - les entrées multiples se font dans la même épreuve, avec un seul classement final ;
  - un tableau peut suivre un tableau arrêté, avec une composition en blocs ;
  - les entrées directes se définissent par une plage du rang d'entrée, sans champ « série » ;
  - le barrage à la coupe est reporté après G5 : le départage à la coupe reste celui de
    l'ADR-0040.

## Décision

**Entrées directes**

- On ajoute à un tour de poules et à un tableau de la formule le réglage facultatif `entries` :
  une liste d'entrées directes. Chaque entrée désigne des tireurs (ou des équipes) qui
  commencent l'épreuve à cette phase, sans jouer les phases d'avant :
  - `from: 'initial'` : une plage de places dans l'ordre d'entrée de l'épreuve,
    `ranks: { from, to? }` (par exemple les 16 premiers, ou les places 65 à 128) ; `to` absent :
    jusqu'au dernier _(amendé le 2026-11-29 : remplace « une plage du rang d'entrée de l'épreuve
    … ou les rangs 65 à 128 »)_ ; ou, à la place de `ranks`, un intervalle de numéros de série
    `serials: { from?, to? }` (le `ranking` du tireur, non classés exclus), avec `count`
    facultatif : au plus `count` tireurs, les premiers de l'ordre d'entrée _(ajout du
    2026-12-15, ADR-0082)_ ;
  - `from: <identifiant d'une phase antérieure>` : une plage du classement de cette phase
    (par exemple les 16 premiers des poules, ou les 32 premiers du tour 1). Réglage
    facultatif `ties` (`'initial_ranking' | 'barrage'`) : départage des ex aequo à cheval sur
    la borne de fin ; absent, coupe par position (ADR-0049) _(ajout du 2026-11-29, amendé le
    même jour : remplace « `'initial_ranking' | 'draw' | 'barrage'` »)_. Variante
    `ranks: { from, fill: true }`, sans `to` : autant de tireurs qu'il en manque pour atteindre
    le `target` de la phase, après les entrées `initial` présentes et le `stopAt` du tableau
    arrêté qui la précède _(ajout du 2026-12-15, ADR-0082)_.

  Les tireurs d'une entrée directe sont retirés des phases qu'ils sautent : une phase
  intermédiaire ne les compte ni dans sa répartition, ni dans sa qualification.

- Sans `entries`, la phase reçoit les qualifiés de la phase précédente, comme aujourd'hui.

**Effectif cible**

- On ajoute à un tour de poules et à un tableau le réglage facultatif `target` : l'effectif
  que la phase doit réunir (par exemple « tableau de 64 », « nationale de 96 »). Sans entrée
  `fill`, le nombre de qualifiés pris dans la phase précédente vaut alors `target` moins le
  nombre d'entrées directes réellement présentes _(amendé le 2026-12-15 : remplace « Le nombre
  de qualifiés pris dans la phase précédente vaut alors … », ADR-0082)_. Il remplace la règle de qualification de la phase précédente,
  qui doit être « tous » ou absente (`invalid_settings` sinon).
- Avec une entrée `fill` (ADR-0082), la règle ci-dessus ne s'applique pas : la phase précédente,
  un tableau arrêté, donne son `stopAt`, et l'entrée `fill` complète _(ajout du 2026-12-15)_.
- Sans `target`, la phase reçoit les qualifiés selon la règle de qualification, plus les
  entrées directes.

**Ordre d'entrée de l'épreuve** _(ajout du 2026-11-29)_

- Les plages `ranks` d'une entrée `from: 'initial'` portent sur des places dans l'ordre
  d'entrée de l'épreuve (rang d'entrée, puis tirage des ex aequo et non classés), pas sur les
  valeurs du classement (les numéros de série FFE commencent à 1001) ; une entrée par les
  valeurs du classement s'écrit `serials` (ADR-0082) _(amendé le 2026-12-15 : remplace « Les
  plages `from: 'initial'` portent sur des places … commencent à 1001). »)_. Cet ordre est figé au premier tirage dans l'état de
  session, `entryOrder` (liste d'identifiants), sans migration ni événement ; il est rendu par
  `getCompetitionState`.
- _(amendement du 2026-12-11, #2663 ; validé par le mainteneur le 2026-12-11)_ Un seul ordre,
  figé par le moteur, relu par l'écran. `generatePools` accepte l'entrée facultative
  `entryOrder` : l'ordre d'entrée sur lequel l'écran a préparé le tour (sa composition ou son
  aperçu). Le moteur la valide : mêmes tireurs que les présents de l'épreuve, rang d'entrée
  croissant, non classés à la fin (seuls ex aequo et non classés permutés). Ordre pas encore figé
  et premier tour : il fige cet ordre à la place de son propre tirage. Ordre déjà figé : l'entrée
  doit lui être identique. Sinon : refus `invalid_composition`. Sans `entryOrder` (MCP) : le
  moteur tire et fige, comme avant. L'écran relit l'ordre figé ; tant qu'il ne l'est pas, il tire
  un ordre provisoire (même fonction du domaine, hasard injecté) et l'envoie au lancement.

**Ordre d'entrée de la phase : blocs**

- Une phase qui a des entrées directes range ses entrants par blocs, dans cet ordre :
  1. les entrées directes, dans l'ordre de la liste `entries` ;
  2. les qualifiés de la phase précédente.

  Chaque bloc est rangé par son propre classement : l'ordre d'entrée de l'épreuve pour
  `from: 'initial'` (_amendé le 2026-11-29 : remplace « le rang d'entrée pour `from: 'initial'` »_),
  le classement de la phase désignée pour `from: <phase>`, et pour les qualifiés de la phase
  précédente, l'ordre d'entrée de l'ADR-0037 (les restants d'un tableau arrêté à leur rang
  d'entrée dans ce tableau).

- Un tour de poules répartit cet ordre d'entrée en serpentin, comme aujourd'hui, ou en blocs
  de rangs consécutifs avec la répartition par rang
  ([ADR-0081](0081-poules-de-niveau-par-rang.md)). _(Amendé le 2026-12-15 : remplace « Un tour
  de poules répartit cet ordre d'entrée en serpentin, comme aujourd'hui. », ADR-0081.)_
- Un tableau place cet ordre d'entrée sur la grille. Son mode de tirage (ADR-0045)
  s'applique, et ses bornes `drawHeads` / `drawUpTo` portent sur cet ordre (FIE : exemptés
  tirés par paires, `drawUpTo: 16`, o.87.2).
- Le rang d'entrée enregistré sur les matchs (`seedA`, `seedB`) et le classement des éliminés
  d'un même tour suivent cet ordre d'entrée.

**Tableau qui suit un tableau arrêté**

- Un tableau peut suivre un tableau arrêté (tableau préliminaire). Les restants du tableau
  arrêté entrent dans le tableau suivant comme qualifiés de la phase précédente.
- Le moteur tire ce second tableau après la clôture du premier (`closeTableauStage`), par la
  même commande `generateTableau`. Il n'y a ni nouvelle commande, ni nouvel événement :
  `TableauGenerated` porte la composition du nouveau tableau, `TableauStageClosed` celle de
  l'étape close (ADR-0037).
- Le refus « un seul tableau dans la formule » (ADR-0042) ne vaut plus quand la formule
  prévoit ce second tableau.

**Classement final**

- Le classement final reste « par phase atteinte » (ADR-0037, Q5) : un tireur entré
  directement à une phase et éliminé à cette phase est classé avec les éliminés de cette
  phase, selon son rang d'entrée dans la phase, sauf un tireur entré par une entrée
  `from: <phase>` (il a joué cette phase) qui abandonne pendant un tour de poules réglé
  `abandonLast` : il est classé à la dernière place des tireurs de ce tour
  ([ADR-0083](0083-abandon-tireur-issu-phase-anterieure.md)) ; il passe devant les éliminés des
  phases d'avant. _(Amendé le 2026-12-15, ADR-0083 ; validé par le mainteneur : remplace « selon
  son rang d'entrée dans la phase ; il passe devant les éliminés des phases d'avant. »)_

**Contrôles de formule** (ADR-0041)

- S2 : un tableau arrêté peut être suivi d'un tableau.
- S3, S4 : le nombre d'entrants d'une phase compte les entrées directes ; `target` doit être
  atteignable (entrées directes connues plus qualifiés possibles) et compatible avec la phase
  (poules réalisables, tableau d'au moins 2).
- `entries` : plages valides, phase désignée antérieure, pas de chevauchement entre deux
  entrées ; une phase ne désigne pas une phase qui suit une scission.
- Le verrou S6 s'applique : `entries` et `target` d'une phase commencée ne changent plus.

**Écran et MCP**

- L'éditeur de formule règle `entries` et `target` sur la carte de la phase (mode expert).
  La frise montre les entrées directes comme des flèches vers la phase.
- `updateCompetitionFormula` porte les deux réglages ; le serveur MCP les reçoit par les
  outils générés (`npm run docs:mcp`).

**Hors de cette décision**

- Le barrage : décidé par l'ADR-0049, à la coupe et à la borne d'une entrée directe
  _(amendé le 2026-11-29 : remplace « Le barrage à la coupe (règles à confirmer par un DT) :
  étape à part, amendement de l'ADR-0040. »)_.
- Le champ « série FFE » du tireur.
- Les épreuves par équipes : `entries` et `target` ne sont pas admis dans une formule d'équipe
  (`team_brick_unsupported`), jusqu'à une décision à part.

## Conséquences

- **Formats rendus possibles** : la formule mixte A de la FIE, les nationales FFE sur 1,5 et
  deux jours (#2356, #2357, sauf le barrage), et les modèles fédéraux correspondants (ADR-0047).
- **Une épreuve existante se rejoue à l'identique** : sans `entries`, `target` ni second
  tableau, rien ne change.
- Pas de migration de schéma, pas de nouvel événement : la composition des poules et des
  tableaux est déjà au journal.
- **Amendements validés par le mainteneur le 2026-11-29** :
  - ADR-0036 : une phase peut recevoir des entrées directes (`entries`, `target`) ;
  - ADR-0037 : un tableau arrêté peut être suivi d'un tableau ;
  - ADR-0041 : S2, S3, S4 avec les entrées directes ;
  - ADR-0042 : le refus d'un second tableau ne vaut plus quand la formule le prévoit.
- Tests attendus :
  - formule mixte A complète (exemptés FIE, 16 premiers des poules, préliminaire jusqu'à 32,
    tableau de 64 en trois blocs, exemptés tirés par paires) ;
  - entrées échelonnées aux tours 2 et 3 (EHS) ;
  - 32 directs et 64 qualifiés réunis en 96, placés selon la qualificative (EH M17) ;
  - effectif cible ; contrôles de formule ; verrou S6 ;
  - classement final ; journal et projection ; MCP ; éditeur.
