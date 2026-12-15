# Formules de compétition : référence technique

Pour l'usage de l'éditeur (briques, qualification, exemples), voir le guide : [FORMULES.md](FORMULES.md).

Cette page réunit les contrôles de structure, le mode expert, les notes d'implémentation et les renvois vers le code, les contrats et les décisions (ADR).

## Sommaire

- [Les contrôles de structure](#les-contrôles-de-structure)
- [Le mode expert](#le-mode-expert)
- [Tirage du tableau](#tirage-du-tableau)
- [Toutes les places et export XML](#toutes-les-places-et-export-xml)
- [Consolante](#consolante)
- [Poules de niveau](#poules-de-niveau)
- [Entrées directes et effectif cible](#entrées-directes-et-effectif-cible)
- [Abandon d'un tireur issu d'une phase antérieure](#abandon-dun-tireur-issu-dune-phase-antérieure)
- [Catalogue fédéral et sélection du modèle](#catalogue-fédéral-et-sélection-du-modèle)
- [Barrage des ex aequo](#barrage-des-ex-aequo)
- [Notes d'implémentation](#notes-dimplémentation)
- [Référence technique](#référence-technique)

## Les contrôles de structure

Ces contrôles tournent à chaque changement dans l'éditeur. Un contrôle **bloquant** s'affiche sur la carte de la phase fautive et grise **Enregistrer**. Le moteur refuse aussi la formule si elle est enregistrée autrement (agent MCP, par exemple), avec le même message.

| Contrôle | Règle en clair                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Exemple de message                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| **S1**   | Il faut au moins une phase de combat (tour de poules, Tour Quest ou tableau), dans la formule et dans chaque branche d'une scission.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | « au moins une phase de combat (tour de poules, Tour Quest ou tableau) »                     |
| **S2**   | Une phase ne suit un tableau que si ce tableau s'arrête avant la finale. Un tableau arrêté doit être suivi d'un tour de poules, d'une scission ou d'un tableau, précédé d'un tour de poules, et sans Tour Quest. La scission reste en dernier.                                                                                                                                                                                                                                                                                                                                                         | « tours de poules après le tableau : arrêter le tableau à N tireurs »                        |
| **S3**   | Quand la qualification fixe un nombre, il suffit à la phase suivante : au moins la taille minimale d'une poule, au moins 2 pour un tableau, plus de N pour un tableau arrêté à N. Le nombre d'entrants d'une phase compte ses entrées directes. Un effectif cible est atteignable (entrées directes connues plus qualifiés possibles) et ne vaut pas moins que les entrées directes. Les entrées directes désignent le rang d'entrée ou une phase antérieure, sans chevauchement.                                                                                                                      | « effectif cible 96 : 32 entrées directes et 32 qualifiés au plus »                          |
| **S4**   | Ce nombre (ou l'effectif cible) est compatible avec la phase suivante : il se répartit en poules de la taille voulue, au moins 2 pour un tableau. Dans une scission par rang, la somme des parts reste sous l'effectif. Avec « têtes de poule », il y a au plus autant de poules que de qualifiés.                                                                                                                                                                                                                                                                                                     | « tour 1 : 8 qualifiés ne se répartissent pas en poules de 6 à 7 tireurs »                   |
| **S5**   | Chaque branche d'une scission se termine par une phase qui classe : un tour de poules ou un tableau complet, jamais un tableau arrêté.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | « se termine par un tableau arrêté à 8 : finir par un tour de poules ou un tableau complet » |
| **S6**   | Une phase commencée ne se retire pas, ne change pas de nature, et rien ne s'insère avant elle. La règle de qualification qui sort d'un tour de poules clos, ou qui mène à une phase commencée, ne change plus : les éliminés d'un tour clos sont fixés dès la clôture, et le classement final relit la formule, la coupe doit rester celle du tirage. Un tableau arrêté clos n'est pas concerné. Le mode d'un tableau tiré (petite finale, « toutes les places » et ses places tirées, placement, consolante) ne change plus. Les entrées directes et l'effectif cible d'une phase commencée non plus. | « phase déjà commencée (tableau) : elle ne se retire pas »                                   |

**Pistes par poule** (poule dédoublée, [ADR-0074](adr/0074-poule-dedoublee.md)) : `stripsPerPool` d'un tour de poules, de 1 à 4, au moins 2 tireurs par piste (`2 × stripsPerPool ≤ sizeMin`), pas avec un ordre en vagues ; sinon remarque bloquante `invalid_strips_per_pool`. Verrou S6 : `started_strips_changed` quand le tour est tiré.

Le contrôle S3 d'un pourcentage dépend de l'effectif : il ne bloque pas, il alimente les avertissements de la simulation.

**Avertissements** (non bloquants, dans l'aperçu à droite de l'éditeur) :

- plus de la moitié d'exempts au premier tour du tableau ;
- poules de moins de 4 tireurs ;
- moins de 4 qualifiés vers une phase de combat ;
- plus de 3 tours de poules.

## Le mode expert

Le mode expert se règle par la case **Mode expert**, en haut de l'éditeur. C'est une **préférence du poste**, éteinte par défaut. Elle ne change que ce que l'éditeur propose : une formule reste valide quel que soit le mode.

**Niveau simple** : tours de poules, tableau complet, réglages courants (taille des poules, touches, durées, qualification, petite finale, tous les classements ; épreuve par équipes : règle de rencontre et **rang calculé des équipes**, somme des classements des titulaires, FFE ou FIE, voir [TEAM_COMPETITIONS.md](TEAM_COMPETITIONS.md)).

**Le mode expert montre en plus :**

- les briques **Scission** et **Tour Quest** au bouton « + » ;
- le **tableau arrêté à N**, et un tableau après lui ;
- les **entrées directes** et l'**effectif cible** d'un tour de poules ou d'un tableau ;
- la qualification **têtes de poule** ;
- **ex aequo à la barre** ;
- dans un tour de poules : répartition ou classement de clôture (`ranking`, #2735) par cumul des tours, ordre des matchs libre ou en vagues, répartition par niveau ou par rang, barème à zones ;
- dans le tableau : barème à zones (arme « Autre ») ;
- dans les réglages généraux : **compétition couplée**, **entrée en équipes**, **filtres du classement final** (sauf le sexe seul : proposé sans le mode expert pour une épreuve mixte, il ne rallume pas le mode).

Une formule qui contient déjà une brique ou un réglage expert rallume le mode expert pour la durée de l'édition, même si votre préférence est éteinte. La case est alors grisée. Votre préférence ne change pas.

Ne confondez pas avec le réglage « mode expert » de l'épreuve, qui règle les pistes et les arbitres.

## Tirage du tableau

Usage dans le guide : [Tableau complet](FORMULES.md#tableau-complet). Décision : [ADR-0045](adr/0045-tirage-du-tableau.md), amendée le 2026-11-29.

- **Placement** : réglage `draw` de la phase tableau (strict par défaut, par paires `pairs`, par groupes, intégral). Sans formule enregistrée : strict.
- **Bornes du tirage par paires** : **Rangs placés avant les paires** = `drawHeads` (0 par défaut ; 4 en Coupe du monde par équipes, les paires commencent au rang 5) ; **Dernier rang tiré par paires** = `drawUpTo` (16 pour un tableau de 64 ; au-delà, placement strict ; vide : jusqu'au dernier qualifié). Les bornes ne se règlent qu'avec le tirage par paires, sinon le moteur refuse avec `invalid_settings`.
- **Tirage par la machine** : le champ **Graine** est passé au moteur. Vide, le moteur tire la graine, affichée sur l'écran du tableau avec le mode. La même graine redonne le même tableau. **Rejouer avec cette graine** refait ce tirage.
- **Tirage manuel** : le moteur refuse une saisie qui sort un qualifié de son bloc (`invalid_draw`). Un tirage manuel n'a pas de graine.
- **Ex aequo et non classés** : départagés par tirage au sort avec la graine du tableau, quel que soit le placement (strict compris). Le PV de tirage porte « non classé · tiré au sort » ou « départagé par tirage ».
- **S6** : une fois le tableau tiré, son mode et ses bornes ne changent plus.
- **Tableau qui suit un tableau arrêté** : dans la frise, il s'appelle « Tableau 2 » ; sa clé pour l'agent est `tableau-1`. Après **Passer à la phase suivante**, **Générer le tableau** appelle la commande `generateTableau`, la même que pour le premier tableau, sans nouvel événement. Décision : [ADR-0048](adr/0048-entrees-directes-tableau-preliminaire.md).

## Toutes les places et export XML

Décision : [ADR-0046](adr/0046-toutes-les-places-equipes-export.md). Usage dans le guide : [Tableau complet](FORMULES.md#tableau-complet) ; pour les équipes, [TEAM_COMPETITIONS.md](TEAM_COMPETITIONS.md).

- La liste **Places tirées jusqu'à** borne les places tirées. Un tableau de classement n'est créé que si sa première place ne dépasse pas la borne. Au-delà, rangs distincts par tour atteint puis rang d'entrée, en individuel comme en équipes (FIE o.98.3). La taille du tableau, les barrages (individuel) et les exempts (équipes) ne changent pas.
- Une fois le tableau tiré, la borne ne change plus (S6).
- L'export XML écrit une `SuiteDeTableaux` par tableau.
- Dans un match de tableau, le tireur qui perd sur abandon, forfait ou exclusion porte `Statut="A"`, `"F"` ou `"E"` (comme en poules), son adversaire `V` ; sinon `V` / `D` selon le score. `ScoreMax` du tableau et `Date` / `Heure` des matchs viennent de l'épreuve : score cible enregistré du match (sinon celui de la phase en cours), heure de début enregistrée à l'ouverture sur la piste. L'export en fichier depuis l'écran des résultats écrit `ScoreMax` mais pas `Date` / `Heure` (heures absentes de l'état de l'écran).

## Consolante

Décision : [ADR-0078](adr/0078-consolante.md). Usage dans le guide : [Consolante](FORMULES.md#consolante).

- Réglage `plate: { entrants: 'pool' | 'firstRound' | 'both', thirdPlace }` de la phase tableau (`TableauPhase.plate`). Contrôles (`invalid_plate`, refus `invalid_settings`) : `pool` et `both` exigent un tour de poules juste avant le tableau (ou le début d'une branche) ; `firstRound` et `both` refusés avec `allPlaces` ; refusée sur un tableau arrêté et sur celui qui le suit. En équipes : `team_brick_unsupported`. Verrou S6 une fois le tableau tiré.
- Construction pure (`shared/domain/tableau/plate.ts`) : entrants dans l'ordre du classement officiel (perdants du premier tour par rang d'entrée, puis éliminés des poules), taille à la puissance de 2 supérieure, placement strict (`generateBracketMatches`), matchs `plate-<tour>-<position>`, préfixés par le groupe d'un tableau séparé.
- Créée par le moteur seul (`settleBracket`, `syncPlate`) dès que ses entrants sont connus : au tirage pour `pool`, à la fin du premier tour sinon. Champ `plate` de l'état de session (ou du tableau du groupe), dérivé, rejoué par `rebuildCompetitionState` : absente du cache alors que ses entrants sont connus, elle est signalée (écart `plate`, `dryRun` compris) puis recréée, ses scores reportés d'après le journal. Aucun événement nouveau : `recordScore`, `clearScore`, `withdrawFencer`, `assignMatches`, `assignReferee` (tablette, MCP) la traitent comme un tableau de classement.
- Entrants figés au premier match joué (`plateStarted` : score, abandon, forfait ; exemptions exclues). Avant, `syncPlate` reconstruit la consolante si ses entrants changent, ou la retire s'ils ne sont plus connus. Ensuite, la correction d'un match du premier tour du tableau principal est refusée (`next_match_played`, `assertPlateEntrantsOpen`) : effacer d'abord les scores de la consolante.
- La phase tableau n'est terminée (classement final, phase Résultats) que lorsque la consolante l'est (`plateDone` au moteur, `plateSettled` à l'écran).
- Simulation de la formule (`simulationFormulaOf`, `plateMatchCount`) : ses matchs s'ajoutent au décompte et à la durée estimée du tableau (perdants du premier tour effectif, éliminés du tour de poules juste avant). Les statistiques des arbitres comptent ses matchs.
- `getCompetitionState` sert `plate` et `plateRanking` (classement à part, `calculateFinalResults`) ; le classement final, le `.fff`, le XML et la publication ne la lisent pas.

## Poules de niveau

Décision : [ADR-0081](adr/0081-poules-de-niveau-par-rang.md). Usage dans le guide : [Poules de niveau](FORMULES.md#poules-de-niveau).

- Valeur `byRank` du réglage `distribution` du tour de poules (`PoolDistribution` : `serpentine` | `byLevel` | `byRank`), par `updateCompetitionFormula` (`setPhase`, écran et MCP) ; `null` la retire. Réglage expert (`formulaExpert.ts`).
- Contrôles (`poolDistributionIssues`, `shared/domain/formula/poolDistributionIssues.ts`) : `invalid_distribution` (refus `invalid_settings`) sur un tour de poules sans phase de combat avant lui (premier tour de la formule) ; admis au premier tour d'une branche de scission (`inBranch`) et de l'épreuve fille (`FormulaScope.fromSplit`, lu dans `splitFromCompetitionId` par le moteur et l'éditeur), dont l'ordre d'entrée est le rang hérité de la mère (`ranking` des copies, ordre d'entrée figé au premier tirage) ; en équipes en relais, `team_brick_unsupported` ; admise avec l'entrée en binômes.
- Répartition pure `distributeFencersByRank(fencers, poolCount)` (`shared/domain/pools/poolDistribution.ts`) : blocs de rangs consécutifs de l'ordre reçu, poule 1 en tête, plus grandes poules en tête. `drawPools` l'appelle avec `distribution: 'byRank'` (écran `PoolPrepView`, moteur `buildPools`, lu par `poolDistributionOfRound`).
- Ordre reçu : celui du tour suivant, inchangé (`sessionPoolOrder` : entrées directes, puis `seedRankingForNextRound` selon `seeding`, ou rang d'entrée au tableau après un tableau arrêté).
- Sans séparation : `separationOfDistribution('byRank')` rend `byRanking` seul actif, les autres critères inactifs. La séparation reçue par `generatePools` est ignorée. La préparation enregistrée (`PoolsGenerated.preparation`) garde les clés existantes : format d'événement inchangé, sans migration.
- Classement du tour, qualification, tableau et classement final : calcul habituel, sur tous les tireurs du tour.

## Entrées directes et effectif cible

Décision : [ADR-0048](adr/0048-entrees-directes-tableau-preliminaire.md), [ADR-0082](adr/0082-entrees-par-numero-de-serie.md) (numéros de série, entrée qui complète l'effectif). Usage dans le guide : [Entrées directes et effectif cible](FORMULES.md#entrées-directes-et-effectif-cible).

- Entrée `from: 'initial'` : `ranks: { from, to? }` (places de l'ordre d'entrée) ou `serials: { from?, to? }` (intervalle du `ranking`, non classés exclus) avec `count` facultatif (les premiers de l'ordre d'entrée) ; les deux s'excluent (`invalid_settings`).
- Entrée `from: <phase>` : `ranks: { from, fill: true }`, sans `to` : nombre pris = `target` − entrées `initial` présentes − `stopAt` du tableau arrêté qui précède la phase (`fillCount`, `shared/domain/formula/directEntries.ts`), 0 au plus bas ; `qualifierCount` n'est plus calculé (la phase précédente donne son `stopAt`). Une seule par phase, `target` exigé, phase précédente tableau arrêté (`entries_fill`).
- S3, S4 : une entrée `serials` compte `count`, sinon la taille de l'intervalle borné ; une entrée `fill` n'a pas de taille fixe. Simulation : `simulationEntriesOf` convertit ces entrées en plages de places.

- Les entrées directes et l'effectif cible d'une phase commencée ne changent plus (S6).
- Les contrôles S2, S3, S4 et S6 ci-dessus couvrent ces réglages.
- Le tableau qui suit un tableau arrêté est la base du tableau préliminaire (formule mixte A de la FIE, nationales FFE sur 1,5 jour).

## Abandon d'un tireur issu d'une phase antérieure

Décision : [ADR-0083](adr/0083-abandon-tireur-issu-phase-anterieure.md). Usage dans le guide : [Abandon d'un tireur issu d'une phase antérieure](FORMULES.md#abandon-dun-tireur-issu-dune-phase-antérieure).

- Réglage `abandonLast: true` du tour de poules (`PoolRoundPhase`), par `updateCompetitionFormula` (`setPhase`, écran et MCP) ; `false` ou `null` le retire. Réglage expert (`formulaExpert.ts`).
- Contrôles : `abandonLastIssues` (`shared/domain/formula/poolRoundIssues.ts`), `invalid_abandon_last` (refus `invalid_settings`) sur un tour sans phase de combat avant lui dans sa liste de phases (premier tour de la formule, d'une branche, d'une épreuve fille) ou pour une valeur non booléenne ; en relais, `team_brick_unsupported` (`teamFormulaIssues`).
- Tireurs concernés : `abandonLastPlacements` (`shared/domain/ranking/abandonLast.ts`) lit les poules du tour (`poolHistory` puis `pools`) et les tableaux arrêtés clos : tireur des poules du tour au statut de poule `ABANDONED` (posé par `withdrawFencer` en poule), au statut courant `ABANDONED`, hors motif `dns`, présent dans un tour de poules ou un tableau arrêté d'avant. Ordre : `ranking` du tireur de la poule (rang d'entrée du tour).
- Place : `placeAbandonLast`, appliqué par `originFinalRanking` (`shared/domain/formula/splitPlan.ts`) après `rankAfterStages` : juste après le dernier autre tireur des poules du tour, une place chacun, égalités voisines gardées. Moteur : `sessionAbandonLast` (`main/engine/commands/directEntries.ts`) dans `resultsData` (exports, publication, MCP) ; écran : `useDirectEntries` dans `resultsRanking`. Export XML de l'écran : construit par le moteur (`getResultsXml`), suit la règle. Centre d'export (CSV, JSON, HTML des résultats) : classement final de l'écran (`finalRanking` sur `resultsRanking`, calculé par `CompetitionView`, #2823). Hors règle (écart antérieur) : page publique, `publicFinalResults` (#2824).
- Sans migration ni événement : la formule est dans les réglages, le retrait garde ses événements (ADR-0016).
- Hors périmètre : la page publique et le kiosque (`publicFinalResults`) n'appellent pas `originFinalRanking` (écart existant, Q5 d'ADR-0037 compris).

## Catalogue fédéral et sélection du modèle

Décision : [ADR-0047](adr/0047-modeles-federaux-selection.md). Usage dans le guide : [Catalogue fédéral](FORMULES.md#catalogue-fédéral).

- Modèles fédéraux par saison, avec le statut « à valider ».
- Modèle proposé à la création : opération `suggestTemplates` ; `listFormulaTemplates` porte l'indicateur `federal`. Niveau de l'épreuve : `competitionLevel(federal, title)` (`shared/domain/formula/competitionLevel.ts`) lit `Domaine`, puis `federal.level` (attribut `Niveau`, code GREG), puis le titre ; un modèle dont aucun `domains` n'appartient au niveau connu est déclassé (`domainContrary`), et le standard passe en tête si aucun modèle non contraire ne satisfait un critère fédéral (ADR-0047, amendement du 2026-12-11).
- FFE épée : un fichier à part, `ffe-2025-2026-epee.ts` (`FFE_EPEE_2025_2026`, ids `ffe-2025-2026/epee-…`), assemblé comme le fleuret dans `bpmTemplates.ts`.
- Mixte A de la FIE : le tableau de 64 en trois blocs utilise `drawUpTo` 16.
- Motif `championship` : cherché dans le champ `Championnat`, puis dans le titre de l'épreuve (`TitreLong`, ou `title` du contexte et de `listFormulaTemplates`), sans casse ni accents, mot entier ; « ½ » se lit « 1/2 ».

### Constat des exports réels (étape G4)

Fichiers examinés le 2026-11-29 : deux inscriptions de l'extranet (`BaseCompetitionIndividuelle`, fleuret seniors ; `BaseCompetitionParEquipes`, demi-finale M17 épée) et deux résultats Engarde (individuel sabre M17, demi-finale par équipes sabre M17).

- `Championnat` vaut « FFE » ou est absent ; le niveau de l'épreuve est dans `TitreLong`.
- Aucun attribut de série, ni de formule.
- Les inscriptions n'ont pas de `<Phases>`. Les résultats en ont (`TourDePoules` : `NbDePoules`, `NbQualifiesParIndice`, `NbExemptes` ; `PhaseDeTableaux` et ses `SuiteDeTableaux`), mais BPM ne les lit pas pour reconstruire une formule (arbitrage du mainteneur).

## Barrage des ex aequo

Décision : [ADR-0049](adr/0049-barrage-ex-aequo.md).

- Déclenchement : `ties: 'barrage'` sur une règle de qualification (tour de poules, tableau, scission par rang) ou dans le champ `ties` de `closePoolRound`, `generateTableau`, `splitCompetition` ; `ties` d'une entrée directe `from: <phase>` bornée (`'initial_ranking'` ou `'barrage'` ; `'all'` et `'draw'` refusés), appliqué à sa borne de fin. Un match de barrage n'accepte ni abandon, ni forfait, ni exclusion (`unsupported_format`) : retirer le tireur avant de lancer le barrage. `barrage_pending` : catégorie `rule`.
- La simulation de la coupe rend `barrage` (`phase`, `bar`, `places`, `fencerIds`, `entry` pour une borne d'entrée) ; sans barrage clos, la coupe refuse `barrage_pending`.
- `generateBarrage` (`at: { phase, bar }`) crée la poule de barrage (état de session `barrages`, un barrage par coupe, phase et barre ; un seul en cours, sinon `barrage_pending` ; `replace: true` relance le barrage ouvert de la même coupe sur les ex aequo restants, après `withdrawFencer`, le nouveau `BarrageGenerated` remplaçant l'ancien au rejeu ; barrage clos : `round_closed` ; plus assez d'ex aequo en lice : `invalid_settings`, la coupe passe alors sans barrage et la coupe ou le tirage écrit efface le barrage ouvert, dans l'état comme au rejeu ; `BarrageGenerated`) ; scores par `recordScore` / `clearScore` (`barrageId` dans `ScoreRecorded`, `ScoreCleared`), `listMatches` avec `kind: 'barrage'` ; le dernier score écrit `BarrageCompleted` (`order`, `drawn`). La coupe relancée applique l'ordre puis retire ce barrage de l'état (coupe de qualification) ; un barrage de borne d'entrée y reste, à côté des suivants, marqué `applied` dès qu'une coupe ou un tirage est écrit après sa clôture (le tableau préliminaire, tiré sans les exemptés, en dépend déjà). `rebuildCompetitionState` reconstruit la liste d'après le journal. Simulation à la borne d'une entrée : `tiedAtBar` porte les ex aequo de la borne, `barrage: true`. Scission : « Lancer le barrage » dans la fenêtre de scission. Simulation : `tiedAtBar.barrage: true` pour les ex aequo d'un barrage en attente ; refus `barrage_pending` avec `data` (`phase`, `bar`, `places`, `fencerIds`). Durée d'un match : `timerSeconds` du tour de poules coupé (`timerDuration` des tablettes). Une fois la coupe d'une borne d'entrée appliquée, `clearScore` sur le barrage est refusé (`round_closed`).
- Tablettes : la poule de barrage part au serveur distant (`assignPools`), matchs marqués `barrageId`, limite du match (5 touches).
- Épreuves par équipes : refusé (`team_brick_unsupported`).

## Notes d'implémentation

- **Origine des exemples.** Les exemples A à G du guide viennent de la conception de la formule (#2013). A à D se construisent sans mode expert, E à G demandent le mode expert.
- **Contrôles et moteur.** Les contrôles S1 à S6 tournent dans l'éditeur à chaque changement. Le moteur applique les mêmes règles : une formule enregistrée par un autre chemin (agent MCP, par exemple) est refusée avec le même message.
- **S3 et pourcentage.** Le contrôle S3 d'un pourcentage dépend de l'effectif : il ne bloque pas, il alimente les avertissements de la simulation.
- **Modèle du Tournoi des rapières.** Modèle fourni `bpm/C/rapieres`, arme « Autre ». Le modèle porte les règles modernes, un tour en vagues (poules de 2 à 10, répartition par niveau, 5 touches et 180 secondes par défaut), l'entrée en binômes (niveaux Débutant, Intermédiaire, Expert), la qualification de tous les binômes vers un tableau (15 touches, 180 secondes, match pour la 3ᵉ place), les filtres du classement (catégorie, sexe, niveau, HANDI) et le départage d'une égalité en fin de temps par la victoire.
- **Mode de tableau des rapières.** C'est un réglage de la formule, modifiable tant que le tableau n'est pas tiré : Normal = tous qualifiés ; 3ᵉ place = match pour la 3ᵉ place ; Toutes les places = tous les classements ; Demi-finales = têtes de poule, 4 qualifiés, et match pour la 3ᵉ place. `specialMode` n'est plus écrit, il est lu en compatibilité (`src/shared/domain/formula/rapieresFormula.ts`).
- **Ex aequo à la barre.** Valeurs du réglage : `all` (défaut), `initial_ranking`, `draw` (tirage fait une fois à la coupe, jamais retiré ; par analogie avec le départage de rang FIE o.73.2.f), `barrage` (poule de barrage en 5 touches, voir plus haut). La règle FIE par défaut reste « tous qualifiés » (o.73.3) ; le barrage en 5 touches (o.86.2) concerne la 16ᵉ place exemptée du tableau préliminaire.
- **Une formule, un format.** Toute épreuve créée reçoit sa formule (`settings.formula`), quelle que soit l'arme ; les réglages plats en sont dérivés par `flatSettingsOf(formula)`, mêmes pour toutes les armes. L'ancien format de l'arme « Autre » (`customFormula`) n'est plus écrit par la formule : il est relu, par `legacyFormulaOf`, pour une épreuve enregistrée sans `formula`. Une épreuve aux poules tirées garde sa clé telle quelle, sans plus la lire. L'onglet Formule des Propriétés édite la formule v2 et l'enregistre par la commande de formule, comme la fenêtre de formule ; l'ancien éditeur (`FormulaDraft`) n'est plus utilisé à l'écran. L'arène Sabre Laser créée sans modèle reste hors formule (ADR-0036, amendée le 2026-11-30). Le Tour Quest se lance quand la formule contient sa brique, sans regarder l'arme ; ses réglages (qualifiés, combats par tireur, temps, arènes, contrainte d'adversaire) s'écrivent dans la brique et ne retirent plus la formule. `questConfig` n'est plus écrit (relu seulement sans `formula`), sauf quand un réglage de structure retire une formule qui a un Tour Quest : il est écrit d'après sa brique, pour la relecture. Un Tour Quest sans poules préliminaires (Tour Quest → Tableau) compte zéro tour de poules.
- **Épreuves existantes.** Une épreuve créée avant les formules se déroule à l'identique, rien n'est réécrit tant que sa formule n'est pas modifiée. À la première modification, la formule est enregistrée et l'ancien format effacé (gardé tel quel si les poules sont tirées). Une épreuve de rapières enregistrée avant ces formules se rejoue et s'affiche à l'identique.

## Référence technique

Pour le code, les contrats et les décisions :

- [ADR-0036](adr/0036-formule-v2-arbre-par-phase.md) : le modèle de formule (arbre de phases, lecture par phase, stockage).
- [ADR-0037](adr/0037-deroule-genere-par-la-formule.md) : déroulé généré par la formule, zéro tour de poules, tableau arrêté à N.
- [ADR-0039](adr/0039-scission-competitions-filles.md) : scission, compétitions filles, compétition couplée, catégorie du tireur.
- [ADR-0040](adr/0040-ex-aequo-a-la-barre.md) : ex aequo à la barre (`all`, `initial_ranking`, `draw`, `barrage`).
- [ADR-0041](adr/0041-controles-structure-mode-expert.md) : contrôles S1 à S6 et mode expert.
- [ADR-0042](adr/0042-moteur-formules-multi-tours.md) : le moteur pilote les formules à plusieurs tours.
- [ADR-0043](adr/0043-rapieres-briques-generiques.md) : tour en vagues, têtes de poule, binômes, classements filtrés, fin du mode spécial.
- [ADR-0044](adr/0044-equipes-formule-v2.md) : équipes et formule v2 (rang calculé des équipes, `general.teamEntryRanking`).
- [ADR-0045](adr/0045-tirage-du-tableau.md) : tirage du tableau (modes, graine, tirage manuel, PV).
- [ADR-0046](adr/0046-toutes-les-places-equipes-export.md) : toutes les places en équipes, places tirées bornées, export XML à une suite par tableau.
- [ADR-0047](adr/0047-modeles-federaux-selection.md) : modèles fédéraux par saison, statut « à valider », modèle proposé à la création (`suggestTemplates`, `listFormulaTemplates` avec `federal`).
- [ADR-0048](adr/0048-entrees-directes-tableau-preliminaire.md) : entrées directes, effectif cible, tableau qui suit un tableau arrêté (formule mixte A de la FIE, nationales FFE sur 1,5 jour).
- [API_CONTRACT.md](API_CONTRACT.md) et [MCP.md](MCP.md) : commandes et outils de l'agent (`updateCompetitionFormula`, `splitCompetition`, `closeTableauStage`, `launchPoolWave`…).

Le code de référence est dans `src/shared/domain/formula/` (règles) et `src/renderer/components/formula/` (éditeur).
