# Journée multi-épreuves : référence technique

Pour l'usage à l'écran (créer une journée, arbitres, pistes, kiosque), voir le guide : [JOURNEE_MULTI_EPREUVES.md](JOURNEE_MULTI_EPREUVES.md).

Cette page réunit les tables SQL et les migrations, les commandes du contrat, les routes, le planning prévisionnel (moteur non branché à l'écran), ce qui reste à faire et l'historique de la demande.

> Historique : demande [#1714](https://github.com/BPM-Escrime/BPM-Escrime/issues/1714). Lot 1 : journée + arbitres partagés. Lot 2 : pistes partagées + kiosk journée.

Plusieurs épreuves dans la même salle, le même jour, partagent les pistes et les arbitres.
Une **journée** regroupe ces épreuves sur un même poste (même base `bellepoule.db`).

## Ouvrir

Liste des compétitions → bouton **Journées**.

## Journée

| Champ              | Rôle                                                                                                                                                                                                                                                                                                                          |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nom, date          | Identification                                                                                                                                                                                                                                                                                                                |
| Pistes de la salle | Nombre de pistes ; appareils de piste (Cyrano, OPP2) déclarés sur la salle de la journée, repris par toutes ses épreuves sans nouvelle saisie ; une épreuve peut passer une piste en manuel (`manualStrips`) ou choisir une autre salle (`setCompetitionVenue`) — [ADR-0023](adr/0023-appareils-de-piste-salle.md), CYRANO.md |
| Épreuves           | Cartes activables. Une épreuve appartient à une seule journée. **Nouvelle épreuve** : fenêtre de création (`NewCompetitionModal`, formule proposée par `suggestTemplates`, ADR-0047), puis `createCompetition` et `assignCompetitionToDay` (`useCompetitionTabs`, option `dayId`), onglet non ouvert                          |

**Enregistrer** / **Supprimer** (colonne de gauche, sous **Créer**) : actifs seulement si une journée est sélectionnée.

Supprimer une journée conserve les épreuves et leurs arbitres (liens retirés).

## Arbitres de la journée

- Saisis **une fois**, avec leurs **armes d'arbitrage** (fleuret, épée, sabre, sabre laser).
  Aucune arme sélectionnée = toutes armes.
- **Importés des épreuves** (#1872) : au rattachement d'une épreuve, ou via **Reporter dans les
  épreuves**, les arbitres des épreuves sélectionnées entrent dans la liste de la journée.
  Homonymes (nom + prénom, accents, casse et ordre ignorés) fusionnés en un seul arbitre ;
  ses armes = armes des épreuves où il figure (cumulées). Un arbitre « toutes armes » le reste.
- Reportés dans chaque épreuve de leur arme : au rattachement de l'épreuve, ou via
  **Reporter dans les épreuves**.
  - fiche déjà liée → mise à jour (nom, club, licence, niveau) ;
  - fiche homonyme non liée (saisie avant la journée) → reprise et liée ;
  - sinon → créée, **non pointée** (pointage par épreuve, comme une saisie manuelle).
  - Aucune fiche supprimée : les affectations existantes restent.
- Lien technique : `referees.day_referee_id` → `event_day_referees.id`.

## Statut commun et conflits

Occupation calculée sur toutes les épreuves de la journée (rafraîchie toutes les 10 s) :

- poule **non terminée** dont l'arbitre (principal ou secondaire) est lié ;
- match de tableau **en cours** dont l'arbitre est lié.

Statut : **Libre**, ou **Piste X · Épreuve (Poule/Match N)**.

| Conflit            | Condition                                          |
| ------------------ | -------------------------------------------------- |
| Plusieurs épreuves | Occupé dans au moins deux épreuves                 |
| Plusieurs pistes   | Occupé sur au moins deux pistes d'une même épreuve |
| Arme               | Affecté à une épreuve d'une arme non cochée        |

Dans **Arbitres** de l'épreuve, un arbitre occupé dans une autre épreuve de la journée
porte la mention **Occupé ailleurs : …**.

## Données

Migration 22 :

- `event_days` (`id`, `name`, `date`, `strip_count`)
- `event_day_referees` (`id`, `event_day_id`, `first_name`, `last_name`, `club`, `license`, `category`, `weapons` = `"F,E"`)
- `competitions.event_day_id`, `referees.day_referee_id`

Contrat d'API : `listEventDays`, `createEventDay`, `updateEventDayDetails`, `deleteEventDay`, `assignCompetitionToDay`, `getEventDayOverview`, `listEventDayReferees`, `registerEventDayReferee`, `updateEventDayRefereeDetails`, `removeEventDayReferee`, `syncEventDayReferees`, `listBusyElsewhere` (`src/main/engine/commands/eventDay.ts`, ADR-0022 ; écran : `useStationApi().eventDay`), dépôt
`src/database/repos/eventDayRepo.ts`, règles pures `src/shared/utils/eventDay.ts`.

## Pistes de la journée

La section **Pistes de la journée** de la fenêtre Journées affiche l'état de chaque piste numérotée (1 à N,
N = nombre de pistes de la salle), rafraîchi toutes les 5 s.

**Saisie distante ouverte** (au moins une épreuve) — temps réel, lu sur les serveurs distants
des épreuves (#1878) :

- **occupée** : une épreuve a une affectation en cours sur la piste (match non terminé, ou
  match suivant en file) ;
- **libre** : la piste est proposée au **travail en attente** des épreuves : poule sans piste,
  poule ou match de tableau en file derrière une piste occupée. Liste triée : travail sans piste,
  puis poules, puis les plus petits tableaux. **Affecter** installe la poule (tous ses matchs
  restants) ou le match sur la piste ; une piste occupée n'est jamais interrompue.
- **Affecter automatiquement les pistes libérées** (case, par journée) : toutes les 5 s, chaque
  piste libre reçoit la première proposition autorisée.
- **Réservation** par piste : épreuves autorisées, poules oui / non, tableau oui / non et
  « tableau de N et moins » (piste de finale). Par défaut tout est autorisé. Le clic et
  l'affectation automatique respectent la réservation.

Sans saisie distante ouverte : occupation prévue en base (poules en cours), sans proposition.

**Poule sans piste.** Quand une épreuve a plus de poules que de pistes dans sa plage (piste de
départ à piste de fin, hors pistes indisponibles), les poules en trop attendent une piste : le
serveur ne les place plus sur une piste masquée (sous la piste de départ), qui peut être celle
d'une autre épreuve de la journée. Le plan des pistes est une donnée du moteur, enregistrée sur
l'épreuve (`getStripPlan`, `setStripStart`, `setStripAvailability`,
[ADR-0015](adr/0015-plan-des-pistes-moteur.md)) : le serveur le reçoit à son démarrage et à
chaque changement. Ces poules sont proposées aux pistes libres de la journée.

**Piste en panne pour la salle.** `setStripAvailability` avec `eventDayId` marque la piste
indisponible (ou la remet en service) dans toutes les épreuves de la journée, en une
transaction (écran, agent MCP `set_strip_availability`).

**Piste hors de la plage de l'épreuve.** Une épreuve peut recevoir n'importe quelle piste de la
salle, sauf celles marquées indisponibles dans son plan des pistes, lu en base (`canHostStrip`). À
l'affectation (`hostStrip`, `src/main/remote/arenaSetup.ts`) :

- piste au-delà de sa dernière arène : les arènes manquantes sont créées sans toucher aux
  existantes ; elles héritent du mot de passe de la dernière arène ; la séance est élargie ;
- piste sous sa piste de départ : le plan des pistes est élargi, la piste devient visible sur le
  kiosque et le tableau de bord de l'épreuve.

La plage de pistes saisie dans l'onglet Saisie distante de l'épreuve n'est pas modifiée : le DT
l'ajuste s'il veut retrouver la piste dans la grille des pistes de l'épreuve. La tablette de la
piste doit ouvrir l'adresse du serveur de l'épreuve qui la reçoit (un serveur par épreuve).

Une piste occupée affiche le détail lu en base (poule ou match en cours) quand il concerne
l'épreuve qui l'occupe, sinon le titre de l'épreuve.

Une poule déplacée garde sa piste quand le renderer renvoie la répartition des poules
(surcharge par match, `forcedPoolArena`). Tablettes et écrans restent ceux de l'épreuve (un
serveur par épreuve) ; les appareils de la salle suivent l'épreuve de l'affectation, sauf
pour une épreuve qui a passé la piste en manuel (CYRANO.md § 2 quinquies, ADR-0023).

Données : migration 37, `event_day_strip_rules` (`event_day_id`, `strip`, `rule` JSON) et
`event_days.auto_assign`. Contrat d'API : `getDayStripBoard`, `assignDayStrip`, `setDayStripRule`,
`setDayAutoAssign` (service `src/main/remote/dayStripService.ts`, branché par le port du poste) ; logique `src/main/remote/dayStripBoard.ts`
et `stripHandover.ts` ; règles pures `src/shared/domain/planning/stripRules.ts`.

Occupation en base : requête `getDayStripOccupation({ dayId })`.

## Kiosk journée

Page d'affichage public accessible à `/journee` sur le serveur distant (sans session requise).
Affiche :

- Nom et date de la journée.
- Liste des épreuves rattachées (titre, arme, avancement : en attente, poules, tableau, terminée — `shared/domain/competition/publicStage`). Chaque épreuve ouvre sa page publique `/competition/:id/results`, avec retour au portail et recherche d'un tireur par nom (#2499).
- Grille des pistes : libre ou occupée (poule/match + épreuve).

Rafraîchissement automatique toutes les 10 s.

API : `GET /api/journee-status` → `{ day, strips, competitions }`.

## Planning prévisionnel (#1958)

Moteur pur `planDay` (`src/shared/domain/planning/dayPlanner.ts`), lot 1. Branché par l'onglet Salle (`getDayTimeline`, [ADR-0067](adr/0067-onglet-salle-etat-temporel-journee.md)) : fin estimée, et vue Plan ([ADR-0069](adr/0069-vue-plan-salle-journee.md)) par le champ `plan` (pistes et leurs fenêtres, blocs, heures des phases, alertes, charge des arbitres par arme `refereeLoadOf`), calculés par un seul appel (`dayPlanOf`, `shared/domain/dayTimeline`). Repos entre deux tours : réglage du poste `dayRestMinutes` (0–60, défaut 10).

- Découpe chaque épreuve en blocs : une poule (une piste, ou exactement N pistes consécutives quand c'est possible pour une poule dédoublée, [ADR-0074](adr/0074-poule-dedoublee.md) §6 : pistes de la poule tirée `PoolFact.strips`, sinon `stripsPerPool` de la formule ; durée ⌈matchs ÷ N⌉ ; N arbitres), un tour de tableau (1 à N pistes, exempts non comptés).
- Durée d'un bloc : matchs × (durée de référence ajustée + changement de piste), `matchDurations.ts` (#1965).
- Ordonnancement par liste : pas avant le scratch, repos entre deux tours (10 min par défaut), réservations des pistes (#1878), arbitres libres de l'arme.
- Alertes : `referees_short` (pistes réduites ou décalées faute d'arbitres), `no_strip` (aucune piste autorisée).
- Recalage : blocs commencés passés en `fixed`, durées réelles en `measuredMs`, rien de nouveau avant `now`.
- Heure prévue de chaque match ([ADR-0070](adr/0070-heure-prevue-par-match.md), #2473) : requête `getMatchSchedule` (`station:admin`, jamais sur le réseau), même lecture des faits et même appel du planificateur que `getDayTimeline` ; règle `matchTimesOf` (`shared/domain/dayTimeline/matchSchedule.ts`) : poule, rang parmi les matchs non réglés de sa série (piste du match, poule dédoublée) × durée unitaire ; tour de tableau, vagues sur les pistes du bloc. Écran de l'épreuve seul (`features/matchSchedule`), relu toutes les 30 s.
- Tireur inscrit dans deux épreuves, arbitre qui tire ([ADR-0071](adr/0071-tireur-deux-epreuves-arbitre-qui-tire.md), #2701) : même personne par licence, sinon nom + prénom + date de naissance (`shared/domain/fencers/personIdentity.ts`) ; créneaux d'un tireur lus dans le plan (`shared/domain/dayTimeline/dayPeople.ts`) ; alertes `fencer_overlap` et `referee_fencing` du champ `plan` (le plan ne change pas pour un tireur) ; arbitre qui tire retiré de la capacité pendant sa poule et 20 min avant (deux passes de `planDay` dans `dayPlanOf`, la seconde fait foi) et de l'affectation (fenêtres `fencing` calculées, jamais écrites, ajoutées par `refereeAbsencesWithFencing` à `listRefereeAbsences` et `refereesAbsent`).
- Poule dédoublée ([ADR-0074](adr/0074-poule-dedoublee.md)) : `getStripOccupation` compte chaque piste de ses matchs (`matches.strip`), `getAssignments` donne à chaque arbitre la piste de sa série. Serveur distant (lot 2 de #2714, §8) : pistes de la poule déduites de celles de ses matchs (`stripsFromMatches`) ; une arène par série (`src/main/remote/splitPoolArenas.ts`, règles `shared/domain/pools/splitPoolQueue.ts`) : matchs de sa piste dans l'ordre des numéros, match dont un tireur est chargé sur une autre arène de la poule sauté, arène en attente (`Arena.waiting`) relancée quand une autre arène de la poule change de match ; arbitre de la série (`resolvePoolReferee(poolId, strip)`) ; créneau OPP2 `pool:<poule>:<piste>`. Tableau des pistes : `WaitingWork.strips` = N, `stripsForMovedPool` (piste choisie et les N − 1 suivantes si elles sont libres, sinon N pistes libres dont la piste choisie, consécutives quand c’est possible, §6), `moveSplitPoolToArenas`.

## Pas encore fait

- Heures prévues sur le kiosque, l'écran public, les tablettes et les convocations (#2702) ; Gantt par arbitre nommé (#2427).

- Pilotage de chaque épreuve depuis un poste différent : bail par épreuve, rôles DT d'épreuve et DT de la journée (#2456, ADR-0029). Livré : saisie et pointage depuis un poste client (compte `assistant`), l'orchestration reste au poste serveur.
