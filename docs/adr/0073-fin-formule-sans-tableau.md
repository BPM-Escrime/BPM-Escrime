# ADR-0073 — Une épreuve dont la formule s'arrête aux poules est terminée quand son dernier tour est réglé : phase déduite par le moteur à la lecture

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-14)
- **Date** : 2026-12-13
- **Tickets** : #2751 ; complète l'[ADR-0017](0017-projections-etat-epreuve.md) §4 (phase déduite des faits), l'[ADR-0062](0062-avancement-epreuves-accueil.md) (avancement sur la carte d'accueil) et l'[ADR-0067](0067-onglet-salle-etat-temporel-journee.md) §4 (amendement du 2026-12-13, formule sans tableau)

## Contexte

- Une formule peut s'arrêter aux poules : un ou plusieurs tours, ni tableau, ni Tour Quest, ni scission (exemple : modèle « CD44 2 tours de poule »). Le classement général des poules est alors le classement final.
- Le moteur n'écrit la phase « résultats » (`currentPhase = 6`) qu'à la fin d'un tableau : `recordScore` (`sport.ts`), `withdrawFencer` (`withdrawal.ts`) et `rebuildCompetitionState` (`rebuild.ts`). Une formule sans tableau ne l'atteint jamais. Elle reste en « poules » (`currentPhase = 2`), avec `finalResults = []`.
- Le passage à l'onglet Classement (`handleGoToRanking`, `useCompetitionNavigation.ts`) change seulement l'onglet du poste. Ce n'est pas une commande.
- Trois lecteurs jugent la fin de l'épreuve, chacun à sa façon :
  - **onglet Salle** : `isCompetitionDone` / `isLastPhaseSettled` (`shared/domain/dayTimeline`, ADR-0067 §4). L'épreuve y est **terminée** ;
  - **export** : `poolsOnlyFormulaDone` (`exportResults.ts`, 84ae6e188), même règle. Le classement final est disponible ;
  - **accueil** (`phaseOfCompetition`, ADR-0062) et **réouverture de l'écran** (`tabToRestore`, `posteUiState.ts`) : `currentPhase` seulement. L'épreuve est **en cours** et l'écran rouvre la saisie des poules. L'onglet Classement gardé par le poste est en effet plafonné à la phase du moteur.
- Constat du 2026-12-12 (journée CD44 N°2) : 6 épreuves sans tableau, poules réglées à 100 %. L'accueil affiche « Poule – Tour 2 (en cours) » et la salle « Terminé ».
- L'ADR-0017 §4 veut que la phase de l'épreuve se déduise des faits et ne soit plus un champ écrit. `competitionState` le fait déjà pour les épreuves par équipes (`teamPhase`, borne par `Math.max`).

## Décision

**Règle unique, dans le domaine**

- On déplace `formulaEndOf` et `isLastPhaseSettled` de `shared/domain/dayTimeline` vers `shared/domain/progress`. La règle est unique : une épreuve dont la formule n'a rien après les poules est terminée quand le dernier tour est tiré et que tous ses matchs sont réglés (terminés, ou tireur retiré, ADR-0062 §2). L'onglet Salle, l'export et le moteur importent cette même fonction.

**Phase déduite à la lecture, jamais écrite**

- On complète la phase déduite de `competitionState` (`src/main/engine/commands/competitionState.ts`). Quand la règle ci-dessus est vraie, `currentPhase` vaut `results` (6) : `Math.max` de la phase écrite et de la phase déduite, comme `teamPhase`. Aucune commande n'écrit cette phase et aucun événement ne s'ajoute.
- Tous les lecteurs qui passent par `competitionState` voient donc la même phase : `getCompetitionState` (écran, MCP `get_competition_state`), `listCompetitionProgress` (accueil : `finished`, règle de l'ADR-0062 inchangée), `getDayTimeline` et `exportResults`.
- Effacer un score du dernier tour, réintégrer un tireur ou retirer les poules annule la règle. La phase relue redevient « poules » sans écriture.
- Le classement final d'une formule sans suite reste `overallRanking`, ajusté par `adjustRanking`. On n'écrit pas de copie dans `finalResults` : un fait, un chemin (ADR-0005).

**Réouverture de l'écran**

- Au premier chargement, sur une épreuve terminée (phase relue `results`), un onglet du poste antérieur au classement (appel, préparation, poules) cède la place à l'onglet **Classement**. Un onglet postérieur ou annexe (tableau, résultats, arbitres…) est gardé (`tabToRestore`).
- Une relecture après une commande garde l'onglet affiché (ADR-0017). Le DT qui saisit le dernier score reste sur les poules.

**Périmètre**

- Épreuves individuelles seulement. Les épreuves par équipes gardent `teamPhase`.
- Les commandes lisent toujours `readSession`, avec la phase écrite. Corriger un score ou une feuille signée (ADR-0072) reste donc possible sur une épreuve terminée.

## Conséquences

- Plus de rattrapage pour les épreuves existantes. Les épreuves de la journée CD44 N°2 passent à « Terminée » dès la relecture, sans `rebuildCompetitionState`.
- `poolsOnlyFormulaDone` (`exportResults.ts`) doit utiliser la règle complète (`isCompetitionDone`, phase `finished` comprise) et non plus seulement `isLastPhaseSettled`. Sinon il deviendrait faux une fois la phase déduite à `finished`.
- `competitionState` reçoit les réglages de l'épreuve (`comp`, déjà en paramètre) pour connaître la fin de la formule. Sans `comp`, pas de déduction.
- Les lecteurs directs de `session_state` hors `competitionState` (résultats publics `remote/routes/resultsRoutes.ts`, `refereeResolver`, `matchCoords`) ne changent pas (ADR-0017 §1) et ne voient pas la phase déduite. Si l'un d'eux doit juger la fin de l'épreuve, on amende d'abord l'ADR-0017 §1. C'est hors de cette ADR.
- Écran : lecteurs de la phase relue autres que l'onglet (`setRankingValidated`, verrous) à vérifier au code. La phase `results` déverrouille déjà le classement validé.
- Tests : règle de fin (domaine) ; `competitionState` déduit `results` puis revient à `pools` après effacement d'un score ; avancement `finished` ; `tabToRestore` (poules → classement sur une épreuve terminée) ; export d'une formule sans tableau.
- L'ADR-0017 §4 est amendée sur place dans la même PR (2026-12-13) : la phase déduite compte aussi le dernier tour réglé d'une formule sans suite.
- Dette restante, hors de cette ADR : la fin d'un tableau écrit encore `currentPhase = results` (`sport.ts`, `withdrawal.ts`, `rebuild.ts`) au lieu de la déduire.

## Alternatives écartées

- **La commande écrit `currentPhase = results` à la fin du dernier tour** (comme la fin du tableau) : contraire à l'ADR-0017 §4 (« ce n'est plus un champ écrit »). Il faudrait un retour arrière dans chaque commande qui rouvre un match (`clearScore`, `reinstateFencer`, `generatePools`…) et un rattrapage des épreuves existantes.
- **Commande explicite de clôture** (`closeCompetition`, événement `CompetitionClosed`) : un geste de plus pour le DT, qu'il peut oublier, ce qui redonne le même symptôme. Il faudrait aussi un nouvel événement à projeter, alors que la fin d'un tableau n'en demande pas.
- **Lever le plafond de `tabToRestore`** : corrige l'écran seulement. L'accueil, le MCP et un poste qui n'a pas d'onglet gardé (poste neuf, poste client) restent sur « poules ».
- **Appliquer la règle dans chaque lecteur** (accueil, écran, export, salle) : c'est la situation actuelle, avec des règles qui divergent déjà.
