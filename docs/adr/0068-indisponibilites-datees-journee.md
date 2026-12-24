# ADR-0068 — Indisponibilités datées des arbitres et des pistes d'une journée (`event_day_unavailability`, migration 59)

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-11, avant le code : principes, schéma,
  contrat et outils MCP en écriture) ; revue du mainteneur à la PR de #2700, sans auto-merge.
  _(Amendé le 2026-12-11, avant le merge : requête `listRefereeAbsences`, réponse 6 ; d'où
  « cinq opérations » dans les conséquences.)_
  _(Amendé le 2026-12-12, validé par le mainteneur après un premier contrôle ADR de #2701,
  avant tout push : motif `fencing` en
  lecture seule, §1 — [ADR-0071](0071-tireur-deux-epreuves-arbitre-qui-tire.md).)_ ; _(Amendé le 2026-12-24, validé par le mainteneur : mise en œuvre, l'écran passe par `assignReferees`, #2975.)_
  _(Amendé le 2026-12-24, sous l'autorisation générale du mainteneur pour les ADR, avant le code, à relire : pause repas groupée, §6,
  #2712.)_
- **Date** : 2026-12-11
- **Tickets** : #2700 ; prérequis de #1958, #2427, #2474, #2497, #2498 ; lié à #2535. S'appuie sur
  l'[ADR-0067](0067-onglet-salle-etat-temporel-journee.md) (fin estimée) et
  l'[ADR-0015](0015-plan-des-pistes-moteur.md) (pistes indisponibles)

## Contexte

- Le planificateur de journée (`planDay`, ADR-0067 §3) compte les arbitres par arme et prend
  toutes les pistes de la salle, sans heure : la fin estimée de l'onglet Salle suppose que tout
  le monde est là toute la journée.
- `DayReferee` (`event_day_referees`) n'a ni heure d'arrivée ni heure de départ. L'affectation
  des arbitres ([ADR-0014](0014-affectation-arbitres-moteur-unique.md)) ne connaît que le pointage
  de l'épreuve (`referees.status`) et les arbitres occupés ailleurs dans la journée.
- Une piste se met hors service par `setStripAvailability` (ADR-0015, journalisé, par épreuve ou
  par journée) : c'est un état **courant**, sans heure. Aucune indisponibilité **prévue**
  (échauffement jusqu'à 9:00, cérémonie de 15:00 à 15:30) ne peut être dite.
- Les réservations de pistes (#1878, `event_day_strip_rules`) disent **qui** peut jouer sur une
  piste, pas **quand**.

## Décision

### 1. Une notion : la fenêtre d'indisponibilité `[début, fin[`

- Une ressource de la journée (un arbitre du groupe, une piste de la salle) porte des fenêtres
  d'indisponibilité. Début absent : depuis l'ouverture ; fin absente : jusqu'à nouvel ordre.
- Arrivée d'un arbitre = fenêtre `[—, arrivée[`, motif `arrival` ; départ = `[départ, —[`, motif
  `departure`. Au plus une de chaque par arbitre.
- Autres motifs : `break` (arbitre, heure fixe), `warmup`, `ceremony`, `reserved` (piste),
  `other`. Pas de texte libre : aucune donnée personnelle ni de santé (docs/RGPD_TECHNIQUE.md).
- Motif `fencing` (_amendement du 2026-12-12_, [ADR-0071](0071-tireur-deux-epreuves-arbitre-qui-tire.md) §4) : arbitre qui tire, fenêtre
  **calculée** à la lecture (`listRefereeAbsences`, affectation, planificateur), jamais écrite ;
  refusé à l'écriture (`addDayUnavailability`).
- Heures : instants ISO 8601 en base et dans le contrat. L'écran saisit « HH:MM » sur la date de la
  journée, dans le fuseau du poste (`localTimeAt`, comme l'horaire annoncé). Une journée ne passe
  pas minuit.

### 2. Stockage : migration 59 ([ADR-0011](0011-migrations-schema-3-0.md))

```sql
CREATE TABLE event_day_unavailability (
  id             TEXT PRIMARY KEY,
  event_day_id   TEXT NOT NULL REFERENCES event_days(id) ON DELETE CASCADE,
  resource       TEXT NOT NULL,                 -- 'referee' | 'strip'
  day_referee_id TEXT REFERENCES event_day_referees(id) ON DELETE CASCADE,
  strip          INTEGER,                       -- piste de la salle (resource = 'strip')
  start_at       TEXT,                          -- ISO ; NULL = depuis l'ouverture
  end_at         TEXT,                          -- ISO ; NULL = jusqu'à nouvel ordre
  reason         TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX idx_event_day_unavailability_day ON event_day_unavailability(event_day_id);
```

- Donnée **de la journée**, comme `event_day_referees` et `event_day_strip_rules` : supprimer la
  journée ou l'arbitre supprime ses fenêtres (cascade, et suppression explicite par le dépôt pour
  les bases sans `foreign_keys`).

### 3. Contrat : opérations du poste, sans journal (réponse 2)

Nommage [ADR-0008](0008-nommage-contrat.md), permission `station:admin`, jamais sur le réseau,
pas de journal ([ADR-0022](0022-fonctions-du-poste-contrat.md)) :

| Opération                                                                              | Nature   | Effet                                          |
| -------------------------------------------------------------------------------------- | -------- | ---------------------------------------------- |
| `listDayUnavailabilities({ dayId })`                                                   | requête  | fenêtres de la journée                         |
| `setDayRefereePresence({ dayId, dayRefereeId, arrival, departure })`                   | commande | remplace l'arrivée et le départ (null = aucun) |
| `addDayUnavailability({ dayId, resource, dayRefereeId?, strip?, start, end, reason })` | commande | ajoute une fenêtre                             |
| `removeDayUnavailability({ dayId, id })`                                               | commande | retire une fenêtre                             |

- Refus : journée inconnue `event_day_not_found` ; arbitre hors du groupe `referee_not_found` ;
  piste hors de la salle, fin ≤ début, motif d'une autre ressource, arrivée ≥ départ :
  `invalid_input`.
- Outils MCP générés (`mcp:` sur l'opération, ADR-0022 « exposition au cas par cas ») :
  `list_day_unavailabilities` en lecture ; `set_day_referee_presence`, `add_day_unavailability`,
  `remove_day_unavailability`, `add_day_referee_breaks` (§6, _ajouté le 2026-12-24_) en écriture,
  sur autorisation (`--mcp-write`). Ni secret, ni donnée
  personnelle, ni effet externe. Premières exceptions **en écriture** à la règle « pas d'outil
  MCP » des opérations du poste : la liste de `wsLocalRefusal.test.ts` les nomme et n'exige plus
  « lecture seule » que des autres.
- Pas de tablette : l'arrivée d'un arbitre se saisit à l'écran (fenêtre Journées) ou par l'agent.
- Requête `listRefereeAbsences({ competitionId })` : fenêtres de chaque arbitre **de l'épreuve**
  (clé : identifiant d'arbitre de l'épreuve, comme `listBusyElsewhere`), par le lien avec l'arbitre
  de journée. L'écran (`RefereeManager`) affecte par la commande `assignReferees`, donc avec la
  même règle, et affiche « arrive à 12:00 ». _(Amendé le 2026-12-24, validé par le mainteneur,
  #2975 : remplace « L'affectation de l'écran (`RefereeManager`) applique la même règle du domaine
  que la commande et affiche « arrive à 12:00 ». ».)_ `station:admin`, sans outil MCP
  (`list_day_unavailabilities` suffit à l'agent). _(Ajouté le 2026-12-11, réponse 6.)_

### 4. La panne reste `setStripAvailability` (réponse 3)

- Un fait, un chemin ([ADR-0005](0005-journal-un-fait-un-chemin.md)) : une piste en panne
  « maintenant, jusqu'à nouvel ordre » reste marquée par `setStripAvailability`. Les fenêtres
  datées ne servent qu'aux indisponibilités **prévues**.
- Le planificateur lit la piste indisponible d'une épreuve comme fermée à cette épreuve à partir
  de maintenant ; les blocs commencés restent figés.

### 5. Règles dans le domaine (`shared/domain/availability`, [ADR-0002](0002-couches-et-dependances.md))

- `isAvailable(windows, from, to)` : aucune fenêtre ne coupe `[from, to[`. Une règle, trois
  lecteurs :
  - **planificateur** : une fenêtre de piste bloque la piste ; une fenêtre d'arbitre retire un
    arbitre de la capacité de son arme sur sa durée. Un bloc ne commence pas sur une piste qui
    ferme avant sa fin estimée ;
  - **affectation des arbitres** (moteur unique, ADR-0014) : un arbitre de la journée n'est pas
    proposé pour un créneau qui commence avant son arrivée ou dont la fin estimée dépasse son
    départ (RG-A04, dure). Durée du créneau : matchs × durée unitaire (#1965) ;
  - **écran de la journée** : « arrive à 12:00 », « part à 13:00 ».
- Correctif lié : un arbitre « toutes armes » (`weapons` vide) compte pour chaque arme des
  épreuves de la journée dans la capacité du planificateur (il n'était compté pour aucune).

### 6. Pause repas groupée (_amendement du 2026-12-24_, #2712)

- On ajoute la commande `addDayRefereeBreaks({ dayId, dayRefereeIds, start, end, durationMinutes? })`,
  `station:admin`, MCP `add_day_referee_breaks`, sans journal ni migration.
- Elle écrit des fenêtres `break` ordinaires : planificateur et affectation les lisent sans
  changement.
- Sans durée, chacun est en pause sur toute la plage. Avec durée, on découpe la plage en créneaux
  consécutifs et on les attribue à tour de rôle (`planBreaks`, pur) ; les arbitres de mêmes armes
  sont répartis d'abord.
- Les pauses de ces arbitres qui coupent la plage sont remplacées, dans la même transaction.
- La pause de la salle entière ou d'une seule épreuve n'est pas faite (fenêtres de piste
  `ceremony` / `other` pour la salle).

## Conséquences

- Migration 59, un dépôt (`DayUnavailabilityRepo`), six opérations, cinq outils MCP
  (`npm run docs:mcp`), `docs/API_CONTRACT.md`, `docs/JOURNEE_MULTI_EPREUVES.md`.
  _(Amendé le 2026-12-11, avant le merge : remplace « un dépôt (`eventDayUnavailabilityRepo`),
  quatre opérations » — dépôt renommé comme son fichier, `listRefereeAbsences` ajoutée, réponse 6.)_
  _(Amendé le 2026-12-24 : `addDayRefereeBreaks`, §6 ; remplace « cinq opérations, quatre outils
  MCP ».)_
- La fin estimée de l'onglet Salle (ADR-0067) et la future vue Plan (#1958) tiennent compte des
  présences ; l'alerte `referees_short` peut apparaître en début ou en fin de journée.
- Hors de cette version : pause repas placée d'après le plan des matchs (RG-A06, ticket à part,
  réponse 4), appel médical (RG-J06, ADR-0063 non codée), indisponibilités des tireurs, panne
  d'appareil reliée automatiquement à `setStripAvailability`.
  _(Amendé le 2026-12-24 : remplace « pause repas placée par le moteur » — le moteur répartit les
  pauses à tour de rôle à la saisie, §6.)_
- Tests : domaine (`availability.test.ts`, `dayPlanner.test.ts`, `dayTimeline.test.ts`,
  affectation), migration, moteur (`dayUnavailability.test.ts`), `contractNaming.test.ts`,
  `wsLocalRefusal.test.ts`, écran (fenêtre Journées).

## Mise en œuvre (#2700, ajoutée le 2026-12-11)

- Règles pures : `src/shared/domain/availability/availability.ts` (`isAvailable`,
  `nextAvailableStart`, `windowError`, `presenceOf`, `presenceWindows`, `absentReferees`,
  `localInstant` : heure locale du poste, même calcul que `localTimeAt`, en instant ISO ;
  `localHhmm`) ; `refereeSlots.ts` (`absentForSlot` : créneau = matchs × durée
  unitaire, lu par le moteur ; _amendé le 2026-12-24 : remplace « commun au moteur et à
  l'écran »_). Planificateur : `PlannerStrip.closed`,
  `PlannerInput.refereeAbsences`, `PlannerEvent.closedStrips` (`dayPlanner.ts`) ; entrée construite
  par `availabilityFactsOf` et `refereesByWeapon` (`dayTimeline.ts`).
- Stockage : migration 59, `src/database/repos/dayUnavailabilityRepo.ts` ; suppression explicite
  avec l'arbitre et la journée (`eventDayRepo`), archive `.bpm` élaguée (`competitionArchive`).
- Contrat : `IsoInstant` (`contractStation.ts`) exige un fuseau (`Z` ou décalage) et ramène
  l'instant en UTC ; `addDayUnavailability` n'accepte ni `arrival` ni `departure` (une de
  chaque par arbitre : `setDayRefereePresence` seulement).
- Moteur : `src/main/engine/commands/dayUnavailability.ts` ; affectation :
  `refereesAbsent` (`poolReferees.ts`) écarte les absents de `assignReferees` et les signale, sans
  bloquer, à l'affectation à la main (`assignReferee`, poule ou match) ; les motifs de
  `refereeConflicts` de la composition restent ceux de l'ADR-0053 ; fin estimée : `getDayTimeline` lit les fenêtres et les
  pistes hors service de chaque épreuve.
- Écran : colonne Présence et « Indisponibilités prévues des pistes » de la fenêtre Journées
  (`DayUnavailabilityPanel.tsx`) ; mention « Arrive à 12:00 » dans `RefereeManager` et la
  préparation des poules ; l'affectation automatique de `RefereeManager` passe par la commande
  `assignReferees`, qui écarte les absents. _(Amendé le 2026-12-24, validé par le mainteneur,
  #2975 : remplace « exclusion à l'affectation automatique de `RefereeManager`
  (`useRefereeAbsences`, `absentForSlot`, créneau `slotOfPools` commun avec la commande) ».)_

## Réponses du mainteneur (2026-12-11, avant le code)

1. **Périmètre** : arrivée et départ des arbitres, fenêtres datées des pistes ; lus par le
   planificateur, la fin estimée et l'affectation. Pause repas et appel médical hors v1.
2. **Sans journal** : donnée de la journée, opérations du poste (ADR-0022).
3. **Panne** : reste `setStripAvailability`, lue par le planificateur.
4. **Pause repas** : hors v1, ticket à part ; une pause à heure fixe se saisit comme fenêtre
   `break`.
5. **ADR et outils MCP en écriture** : ADR validée telle quelle ; écritures exposées à l'agent
   sur autorisation (`--mcp-write`).
6. **Affectation à l'écran** : requête `listRefereeAbsences` en plus, pour que l'écran et la
   commande excluent les mêmes arbitres.

## Alternatives écartées

- **Colonnes `arrival` / `departure` sur `event_day_referees`** : ne couvre ni les pistes ni les
  pauses ; deux notions pour une même question.
- **Fenêtres journalisées dans chaque épreuve** : un fait de salle recopié par épreuve, des
  événements à formater (ADR-0007) pour une donnée qui n'est pas un fait sportif.
- **La panne devient une fenêtre** : deux chemins pour le même fait tant que
  `setStripAvailability` existe.
- **Heures « HH:MM » en base** : ambiguës pour l'agent et pour une journée lue depuis un autre
  fuseau ; l'instant ISO se compare sans contexte.
