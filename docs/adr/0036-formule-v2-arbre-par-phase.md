# ADR-0036 — Formule v2 : un arbre de phases pour toutes les armes, lu par phase par le moteur, sans migration de schéma

- **Statut** : Acceptée (arbitrage du 2026-11-25 : arbre, sans migration SQL, réglage de répartition du tour suivant, nouvelle clé `settings.formula`) ; amendée le 2026-11-26 (forme de `SplitPhase.branches` : `SplitBranch[]` d'[ADR-0039](0039-scission-competitions-filles.md), validé par le mainteneur) ; amendée le 2026-11-26 (lecture d'une formule d'avant E3 avec la compétition couplée, validé par le mainteneur) ; amendée le 2026-11-27 (réglages plats reportés dans la formule enregistrée, validé par le mainteneur) ; amendée le 2026-11-27 (exception des formules d'équipe, ADR-0044, validé par le mainteneur) ; amendée le 2026-11-28 (formule figée de l'arène Sabre Laser, ADR-0044, validé par le mainteneur) ; amendée le 2026-11-29 (entrées directes et effectif cible d'une phase, ADR-0048 ; validé par le mainteneur) ; amendée le 2026-11-29 (exemptés et préliminaire selon l'ADR-0048 ; `phaseSettings` lit le second tableau par `index` ; validé par le mainteneur) ; amendée le 2026-11-30 (une formule, un format quelle que soit l'arme : `flatSettingsOf` sans arme, `formula` à la création, `legacyFormulaOf`, Tour Quest par la brique, onglet Formule en v2, clé `customFormula` figée gardée après le tirage, arène sans modèle hors formule, vues v1 dérivées de la formule, `FormulaDraft` : dernier lecteur à l'écran en PR 3, #2350 ; validé par le mainteneur) ; amendée le 2026-11-30 (`questConfig` écrit d'après la brique quand un réglage de structure retire une formule avec Tour Quest, #2350 ; validé par le mainteneur) ; amendée le 2026-12-12 (classement de clôture d'un tour de poules par cumul des tours : `ranking` du tour, lu par la qualification, l'entrée au tableau et le classement final, #2735 ; validé par le mainteneur)
- **Date** : 2026-11-25
- **Tickets** : #2013 (étape C ; questions Q3, Q4, Q19), #1948 (ex-lot 0), #2735 (classement par cumul des tours) ; complète [ADR-0012](0012-formule-domaine.md), [ADR-0032](0032-formule-interface-unique-apercu.md) et [ADR-0033](0033-modeles-de-formule.md), soumise à [ADR-0011](0011-migrations-schema-3-0.md)

## Contexte

- Deux modèles de formule coexistent (ADR-0032) :
  - `FormulaDraft`, réécrit en réglages plats (`poolRounds`, `defaultPoolMaxScore`…), pour
    l'épée, le fleuret, le sabre et le Sabre Laser ;
  - `CustomFormulaConfig` v1 (`customFormula`), pour l'arme « Autre », réduite en réglages
    plats par `deriveSettingsFromFormula`.
- Le moteur, les tablettes et les exports ne lisent que les réglages plats : **un seul jeu de
  touches, de chrono et de taille de poule pour tous les tours**. Les réglages du tour 2 et
  suivants sont masqués dans la nouvelle interface (ADR-0032, bridage P2).
- Les écrans et l'agent modifient déjà la formule par des opérations de frise
  (`updateCompetitionFormula`, ADR-0033) : c'est le seul endroit à adapter côté écriture.
- Arbitrages du 2026-11-25 :
  - **arbre** plutôt que graphe (Q3) ;
  - **sans migration de schéma** : la formule vit dans les réglages JSON de l'épreuve ;
  - **répartition du tour suivant** : réglage avancé du tour, défaut inchangé (Q4).

## Décision

**Modèle v2** (`src/shared/domain/formula/formulaV2.ts`, domaine pur)

```ts
interface FormulaV2 {
  version: 2;
  phases: FormulaPhaseV2[]; // dans l'ordre ; l'appel et le classement final sont implicites
  general: { restTimeSeconds: number; ruleSet?: 'modern' | 'laser' }; // ruleSet : arme « Autre »
}

type FormulaPhaseV2 = PoolRoundPhase | QuestPhase | TableauPhase | SplitPhase;

interface PoolRoundPhase {
  kind: 'pool';
  id: string;
  label?: string;
  sizeMin: number;
  sizeMax: number;
  maxScore: number;
  timerSeconds: number;
  scoring?: CustomScoringConfig; // barème à zones, arme « Autre »
  qualification: AdvancementRule; // vers la phase suivante : all, percentage, fixed_count, pool_winner…
  seeding: 'previous_round' | 'cumulative'; // Q4 : défaut previous_round (comportement actuel)
  ranking?: 'round' | 'cumulative'; // classement de clôture ; absent : round (ajout du 2026-12-12, #2735)
  boutOrder: 'fie' | 'free';
}

interface QuestPhase {
  kind: 'quest';
  id: string;
  hasPreliminaryPools: boolean;
  qualifiersCount?: number; /* … QuestPhaseConfig */
}

interface TableauPhase {
  kind: 'tableau';
  id: string;
  label?: string;
  maxScore: number;
  timerSeconds: number;
  thirdPlace: boolean;
  allPlaces: boolean;
  scoring?: CustomScoringConfig;
  stopAt?: number; // étape D : tableau arrêté à N tireurs (tableau intercalé)
}

interface SplitPhase {
  kind: 'split';
  id: string;
  criterion: 'gender' | 'category' | 'rank' | 'manual';
  branches: SplitBranch[]; // forme : ADR-0039 (label, phases, gender, categories, take…)
} // étape E
```

_(Amendé le 2026-11-26 : `branches: SplitBranch[]` remplace
« `branches: { label: string; phases: FormulaPhaseV2[] }[]` » ; `SplitBranch` est décrite par
[ADR-0039](0039-scission-competitions-filles.md).)_

Un tour de poules et un tableau peuvent aussi recevoir des entrées directes (`entries` : places
dans l'ordre d'entrée de l'épreuve, ou plage du classement d'une phase antérieure) et un effectif
cible (`target`) ; ces tireurs sautent les phases d'avant
([ADR-0048](0048-entrees-directes-tableau-preliminaire.md)). _(Amendé le 2026-11-29 : ajoute les
entrées directes ; sans elles, chaque phase reçoit les qualifiés de la phase précédente. Amendé
à nouveau le 2026-11-29 : remplace « plage du rang d'entrée », comme l'ADR-0048.)_

- **Arbre** : une suite de phases ; une scission porte ses branches, chacune suite de phases.
  Les exemptés de #1948 sont des entrées directes d'une phase (`entries`), et le tableau
  préliminaire un tableau arrêté suivi d'un tableau (ADR-0048) ; il n'y a toujours pas d'arêtes.
  _(Amendé le 2026-11-29 : remplace « Les exemptés et le tableau préliminaire de #1948 seront
  des réglages du tableau, pas des arêtes. »)_ `quest`, `stopAt` et `split` sont déclarés ici mais n'entrent dans la grammaire de
  la frise qu'aux étapes D et E.
- **Grammaire** : celle de la frise (ADR-0032), désormais définie sur `FormulaV2`. Les
  opérations de `updateCompetitionFormula` (ADR-0033) ne changent pas de forme ; `setPhase`
  accepte les réglages **de chaque tour**, plus seulement du premier.

**Stockage, sans migration de schéma**

- Nouvelle clé **`CompetitionSettings.formula`** (`FormulaV2`). Une seule clé pour toutes les
  armes : `customFormula` (v1) n'est plus écrite par la formule, seulement lue pour la conversion
  ; l'onglet « Formule » des Propriétés l'écrit encore jusqu'à la PR 3 de « Une formule, un
  format », et une épreuve aux poules tirées garde sa clé figée telle quelle, à toute écriture
  de la formule (commande de formule ou report d'un réglage plat), sans plus la lire _(amendé le
  2026-11-30 : remplace « `customFormula` (v1) n'est plus écrite, seulement lue pour la
  conversion »)_.
  - Choix validé le 2026-11-25 à la place de « customFormula, version 2 » : garder une clé dont
    le contenu change de forme selon la version obligerait chaque lecteur à tester la version,
    et `customFormula` laisse croire à une formule réservée à l'arme « Autre ».
- **Lecture** : `formulaOf(competition)` rend `settings.formula` (une formule enregistrée avant
  l'étape E3 avec `postPoolSplitCriteria = 'gender'` est relue avec sa scission par sexe,
  [ADR-0039](0039-scission-competitions-filles.md)), sinon la construit depuis les réglages
  plats (épée… Sabre Laser) ou depuis `customFormula` v1 (arme « Autre »). Fonction pure,
  testée sur des sauvegardes réelles : **une épreuve existante se déroule à l'identique**.
  _(Amendé le 2026-11-26 : remplace « **Lecture** : `formulaOf(competition)` rend
  `settings.formula`, sinon la construit depuis les réglages plats (épée… Sabre Laser) ou depuis
  `customFormula` v1 (arme « Autre ») ».)_
- **Écriture** : toute commande qui modifie la formule écrit `formula` **et** les réglages
  plats dérivés (`flatSettingsOf(formula)`, valeurs du premier tour et du tableau), tant que
  des lecteurs plats existent. Une version antérieure de l'application qui ouvre la base
  continue donc de fonctionner, sauf pour les règles et le barème à zones de l'arme « Autre »,
  qu'elle lit dans `customFormula`, plus écrite, et pour le Tour Quest, qu'elle lit dans
  `questConfig`, plus écrit sauf au retrait d'une formule qui en a un (elle peut aussi y lire zéro
  tour de poules) _(amendé le 2026-11-30 : remplace « `questConfig`, plus écrit (elle peut aussi y lire zéro
  tour de poules) »)_ _(amendé le 2026-11-30 : remplace « continue
  donc de fonctionner. » ; conséquence acceptée par le mainteneur avec « Une formule, un
  format »)_. Un réglage plat écrit sans `formula` (`updateCompetitionSettings`)
  qui a sa place dans la formule (scores, durées, repos, tailles et ordre des poules de tous les
  tours, petite finale, toutes les places) est reporté dans la formule enregistrée, gardée
  (`withFlatSettings`) ; un réglage de structure (tours, qualification, tableau) ou
  un changement d'arme la retire _(amendé le 2026-11-30 : remplace « (tours, qualification,
  tableau, Tour Quest) » ; les réglages du Tour Quest s'écrivent dans sa brique, voir « Une
  formule, un format », à partir de la PR 2)_, et elle est relue depuis les réglages plats. Exceptions
  ([ADR-0044](0044-equipes-formule-v2.md)) : formule d'une épreuve par équipes en relais FIE, où un
  réglage de structure qui la retirerait est refusé ; formule figée d'une épreuve en arène Sabre
  Laser, ni reportée ni retirée. _(Amendé le 2026-11-27 : remplace « Une version antérieure de
  l'application qui ouvre la base continue donc de fonctionner. » seule ; jusque-là, tout réglage
  plat retirait la formule, perdant qualification, binômes et filtres, ADR-0041 S6. Amendé le
  2026-11-27, puis le 2026-11-28 : remplace « un changement d'arme la retire, et elle est relue
  depuis les réglages plats. » ; exceptions des formules d'équipe et de l'arène, ADR-0044.)_
- Une épreuve existante ne reçoit `formula` qu'à sa prochaine modification de formule. Aucune
  réécriture de masse.

**Lecture par phase dans le moteur**

- Une seule entrée pour les lecteurs : `phaseSettings(formula, ref)` avec `ref` =
  `{ kind: 'pool', round }` ou `{ kind: 'tableau', index? }` (`index` : rang du tableau dans la
  formule, 0 par défaut ; 1 pour le tableau qui suit un tableau arrêté, ADR-0048 ; _amendé le
  2026-11-29 : remplace « `{ kind: 'tableau' }` »_). Elle rend touches, chrono, barème, taille
  de poule, qualification, répartition et classement de clôture de la phase _(amendé le
  2026-12-12 : remplace « qualification et répartition de la phase », #2735)_.
- Les lecteurs qui ont besoin du tour (feuilles de poule, tablettes, arène, préparation des
  poules, clôture du tour) le prennent dans l'état de session (`currentPoolRound`), déjà tenu
  par le moteur (`poolRound.ts`). Les lecteurs qui ne connaissent pas le tour gardent les
  réglages plats (valeurs du premier tour) jusqu'à leur passage à `phaseSettings`.
- Points d'entrée à faire passer par `phaseSettings` (recensement du 2026-11-25, hors
  tests) ; les autres lecteurs en dépendent :
  - moteur : `effectiveSettings` (`engine/commands/sport.ts`), qui appelle
    `resolveCompetitionSettings` (`shared/utils/customFormulaSettings.ts`), et la clôture du
    tour (`engine/commands/poolRound.ts`, qualifiés par tour) ;
  - tablettes et arène : `main/remote/sessionSettings.ts`, seul lecteur côté serveur distant
    (les pages `src/remote` ne lisent pas la formule) ;
  - écran : `useCompetitionCore` (`renderer/hooks/competitionView`), qui alimente la
    navigation, les poules et le tableau ;
  - appareils de piste : `main/cyrano/matchCoords.ts` (nombre de tours).
- Le bridage (ADR-0032) se lève **réglage par réglage**, une fois que tous ses lecteurs
  passent par `phaseSettings` ; un test liste les lecteurs plats restants (cliquet).
  - Levé le 2026-11-25 (#2013 R1) : qualification du dernier tour vers le tableau
    (pourcentage, nombre, taille de tableau) pour toutes les armes. Seul lecteur :
    `computeEffectiveTableauRanking` (écran et moteur), par `tableauQualificationOf`. Épreuve
    sans formule v2 : inchangée (vainqueurs de poule ou tous).

**Classement de clôture d'un tour de poules par cumul des tours** _(ajout du 2026-12-12, #2735)_

- Constat : `seeding: 'cumulative'` (Q4) ne règle que la qualification et la répartition du
  tour **suivant**. Le classement général des poules (`computeOverallRankingAllRoundsFor`,
  `mergeRoundRankings`) prend le dernier tour seul. Or c'est lui qui donne l'entrée au tableau
  (`overallRanking` de la session) et le rang des éliminés des poules au classement final
  (`finalRanking`). Un organisateur ne peut donc pas classer sur l'ensemble des tours joués.
- **Réglage** : `PoolRoundPhase.ranking`, rendu par `phaseSettings`.
  - Absent ou `'round'` : classement du tour seul, comportement actuel. Une épreuve existante se
    déroule à l'identique.
  - `'cumulative'` : les tireurs du tour sont classés sur le cumul des tours de poules qu'ils
    ont joués (victoires, matchs, touches données et reçues), selon la même règle que la
    répartition `cumulative` (`cumulativeRanking`). Hors Sabre Laser : V/M, indice, touches
    données. Sabre Laser : points Quest, indice, touches données. Égalité parfaite : même rang.
    Un tireur entré directement dans un tour ([ADR-0048](0048-entrees-directes-tableau-preliminaire.md))
    ne cumule que les tours qu'il a joués, comme pour la répartition `cumulative`.
- **Lecteurs** :
  - Le classement de clôture du tour sert à la répartition `previous_round` du tour suivant, au
    classement général des poules (écran, PDF), à la scission par rang
    ([ADR-0039](0039-scission-competitions-filles.md)), à l'entrée au tableau et au rang des
    éliminés des poules au classement final (écran, CSV, PDF, XML fédéral).
  - La qualification vers la phase suivante suit le cumul si le tour est classé par cumul
    (`ranking`), ou si le tour suivant est réparti par cumul (`seeding`, règle actuelle,
    inchangée).
    Dans ce second cas, la coupe suit le cumul et le classement de clôture le tour seul, comme
    aujourd'hui.
  - Une seule fonction du domaine pour l'écran et le moteur, comme `nextRoundPlan`.
- **Éliminés des tours précédents** : toujours derrière les tireurs du tour, dans l'ordre de
  clôture de leur propre tour (`mergeRoundRankings`). Un tireur qui a atteint un tour plus
  avancé reste devant (phase atteinte, ADR-0048).
- **Écriture** : réglage avancé du mode expert ([ADR-0041](0041-controles-structure-mode-expert.md)),
  comme `seeding: 'cumulative'`, ouvert à `setPhase` (`updateCompetitionFormula`, ADR-0033).
  L'éditeur ne le montre qu'à partir du tour 2, comme `seeding` ; au premier tour, il est sans
  effet. Il est figé à la clôture du tour (`closePoolRound`), ou, pour le dernier tour, une fois
  la phase suivante commencée (tableau tiré, scission faite), comme la qualification qui en sort
  (ADR-0041, S6).
- **Épreuve par équipes** : sans objet, un seul tour de poules
  ([ADR-0044](0044-equipes-formule-v2.md)).
- **Stockage et journal** : dans `settings.formula`. Ni migration, ni nouvel événement : le
  classement se recalcule depuis les poules, au rejeu comme en direct.

**Modèles de formule** (ADR-0033) : nouveau corps `{ kind: 'formula'; formula: FormulaV2 }`.
Les corps `draft` et `custom` restent lisibles et sont convertis à la lecture ; les modèles
fournis sont réécrits en v2.

**Une formule, un format, quelle que soit l'arme** _(ajout du 2026-11-30, #2350)_

- Constat : l'écriture choisit encore son format d'après l'arme. `flatSettingsOf(f, weapon)`
  écrit `customFormula` v1 pour l'arme « Autre » (contre la phrase « `customFormula` (v1) n'est
  plus écrite ») et `questConfig` pour le Sabre Laser ; une épreuve neuve sans modèle est créée
  sans `formula` ; plusieurs lecteurs lisent `customFormula` **avant** `formula`
  (`getActiveFormula`, barème des tablettes, règle du tableau).
- **Écriture** : `flatSettingsOf(f)` ne prend plus l'arme. Une même formule donne les mêmes
  réglages plats pour toutes les armes ; `customFormula` n'est plus écrite par la formule.
  Phasage : `questConfig` reste écrit d'après la brique `quest` (sans regarder l'arme) jusqu'à la
  PR 2, puis n'est plus écrit, sauf quand un réglage de structure retire une formule qui a un
  Tour Quest : il est alors écrit d'après sa brique, pour la relecture à plat _(amendé le
  2026-11-30 : remplace « puis n'est plus écrit ; »)_ ; jusqu'à la PR 3, l'onglet « Formule » des Propriétés
  (`FormulaDraft`) écrit encore `customFormula` et `questConfig` selon l'arme ; un `questConfig`
  désactivé n'y remplace pas un `questConfig` absent.
- **Création** : toute épreuve créée par `createCompetition` reçoit `formula` (modèle choisi,
  formule du patch, sinon formule construite depuis ses réglages par `formulaOf`), sauf l'arène
  Sabre Laser créée sans modèle, qui reste hors formule ([ADR-0044](0044-equipes-formule-v2.md)).
- **Lecture** : `formulaOf` rend `formula` ; sans elle, une épreuve enregistrée avant est
  décodée par `legacyFormulaOf` : `customFormula` (arme « Autre »), réglages plats et
  `questConfig` (Sabre Laser), rapières (ADR-0043) ; `getActiveFormula` en est la vue v1, pour
  une épreuve « Autre » sans `formula`. Les vues v1 de compatibilité (onglet « Formule » des
  Propriétés jusqu'à la PR 3, champ `customFormula` de `getCompetitionFormula`) sont dérivées de
  la formule enregistrée (`legacyCustomView`), sinon de l'ancienne clé. Ce décodage est le seul endroit où l'arme dit **comment
  les données ont été enregistrées** ; aucune autre branche sur l'arme ne choisit un format. Les
  règles propres à une arme restent des règles d'arme : brique Tour Quest proposée au seul Sabre
  Laser, scores par défaut, barème Laser, et, pour l'arme « Autre », le jeu de règles
  (`ruleSet` : modernes ou Laser) et le barème à zones.
- **Lecteurs de `customFormula`** (`getActiveFormula`, `usesModernRules`, `remoteCustomScoring`,
  `resolveCompetitionSettings`, règle du tableau à l'écran et au moteur, réglages des
  tablettes) : ils lisent la formule enregistrée (`settings.formula` : règles `general.ruleSet`,
  barème `scoring` des phases), sinon l'ancien format.
- **Tour Quest** : il se lance quand la formule contient la brique `quest` (plus
  `questConfig.enabled` ni l'arme). Ajouter ou retirer le Tour Quest, ou ses poules
  préliminaires, reste un changement de structure. Ses réglages s'écrivent dans la brique, par les opérations
  de formule ; ils ne retirent plus la formule (PR 2).
- **Onglet « Formule » des Propriétés** : il lit et écrit la formule v2 par la commande de
  formule (`updateCompetitionFormula`), comme la fenêtre de formule ; `FormulaDraft` et
  l'éditeur v1 de l'arme « Autre » n'y écrivent plus.
- **Modèles** : un corps `custom` ou `draft` appliqué produit `formula` (converti), jamais
  `customFormula`.
- **Épreuves déjà enregistrées** : pas de migration. Elles se relisent par `legacyFormulaOf` à
  l'identique et reçoivent `formula` à leur prochaine modification de formule. Tests de
  relecture : arme « Autre », Sabre Laser avec Tour Quest, épée 2.0, et une archive `.bpm`
  d'une épreuve ancienne.
- Livraison en trois PR (draft, sans auto-merge) : 1. écriture et lecture sans arme
  (`flatSettingsOf`, `legacyFormulaOf`, création, modèles, lecteurs de `customFormula`) ; 2. Tour Quest par la brique ; 3. onglet « Formule » des Propriétés sur la formule v2.

## Conséquences

- Découpage en trois PR, chacune en draft sans auto-merge :
  1. **Modèle v2 et conversion** dans le domaine (`formulaV2.ts`, `formulaOf`,
     `flatSettingsOf`, `phaseSettings`), tests de non-régression sur des sauvegardes réelles.
     Aucun effet visible.
  2. **Moteur** : écriture de `formula` + plats par les commandes de formule ; lecteurs du
     moteur, des tablettes et de la préparation des poules par `phaseSettings`.
  3. **Écran (aperçu) et MCP** : réglages par tour ouverts dans la frise et dans `setPhase`,
     répartition du tour suivant (Q4) en réglage avancé.
- `FormulaDraft` et la frise sur deux modèles (ADR-0032) disparaissent ; la frise ne connaît
  plus que `FormulaV2`. Dernier lecteur à l'écran : l'onglet « Formule » des Propriétés (PR 3 de
  « Une formule, un format »). Restent des lectures de compatibilité : le champ `draft` de
  `getCompetitionFormula` jusqu'à la 3.0, et les corps `draft` des modèles, convertis en
  formule _(amendé le 2026-11-30 : remplace « disparaissent à la fin de la PR 2 »)_.
- `getCompetitionFormula` rend `formula` ; ses champs `draft` / `customFormula` restent une
  version pour la compatibilité de l'agent, puis disparaissent à la 3.0.
- `docs/MCP.md` et `docs/API_CONTRACT.md` régénérés à chaque PR qui touche le contrat.

## Alternatives écartées

- **Graphe à arêtes** (#1948 d'origine) : plus général (consolante, repêchage), mais la frise
  deviendrait un éditeur de graphe et les contrôles S1 à S6 se compliquent ; les cas visés
  s'expriment comme réglages de phase dans un arbre.
- **Migration de schéma** réécrivant toutes les épreuves en v2 : irréversible une fois
  mergée, risquée sur des sauvegardes anciennes, inutile puisque la formule se construit à la
  lecture.
- **Réutiliser `customFormula` avec `version: 2`** : un même champ à deux formes, et un nom
  trompeur pour une formule commune à toutes les armes.
- **Ne plus écrire les réglages plats** : casserait les lecteurs non migrés et les versions
  antérieures de l'application.
