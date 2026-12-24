# ADR-0111 — Onglet « Salle » : vue « Ressources » (arbitres et pistes en direct, affectation)

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-24, avant le code)
- **Date** : 2026-12-24
- **Tickets** : #2474 ; lié à #2427. S'appuie sur l'[ADR-0067](0067-onglet-salle-etat-temporel-journee.md)
  (« Les vues […] Ressources […] viendront par la même requête »), l'[ADR-0068](0068-indisponibilites-datees-journee.md),
  l'[ADR-0014](0014-affectation-arbitres-moteur-unique.md) et l'[ADR-0084](0084-arbitres-multiples-roles.md)

## Contexte

Le DT n'a pas de vue unique des arbitres et des pistes d'une journée. L'état existe, réparti :
`getEventDayOverview` (arbitres libres ou occupés), `getDayStripBoard` (pistes, propositions),
fenêtres d'indisponibilité (ADR-0068), `listVenueStripControl` (appareils de piste).

## Décision

### 1. Une troisième vue de l'onglet Salle

Sélecteur « Simple · Plan · Ressources ». Journées seulement, comme l'ADR-0067 §1.

### 2. Même requête : champ `resources` de `getDayTimeline`

Aucune opération de lecture nouvelle, aucune table, aucune migration, aucun journal.

- `referees[]` (arbitres du groupe de la journée) : identifiant de journée, nom court, club,
  armes, `state` (`free`, `busy`, `break`, `absent`, `fencing`), occupations en cours,
  `matchesRefereed` et `lastMatchEnd` (principal, matchs terminés des épreuves de la journée).
  `busy` = règle de `getEventDayOverview` ; `break` = fenêtre de motif `break` couvrant
  l'instant ; `absent` = toute autre fenêtre ; `fencing` = arbitre qui tire (ADR-0071), créneaux de poule
  seuls (§4 : le tableau reste une alerte).
  Priorité : `busy`, `absent`, `break`, `fencing`, `free`.
- `strips[]` (1…N) : `state` (`free`, `busy`, `out_of_service`), épreuve, poule ou match en
  cours. `out_of_service` = fenêtre de piste (ADR-0068) couvrant l'instant, sur une
  piste sans rencontre en cours (sinon `busy`).
- Règle pure dans `shared/domain/dayTimeline` (ADR-0002).

Données personnelles (ADR-0067 §2) : l'outil MCP `get_day_timeline` sert en plus le nom court et
le club des arbitres de la journée. Ni licence, ni nom complet.

Appareil de piste connecté : lu par l'écran avec `listVenueStripControl` (`remote:admin`) quand
la journée a une salle (`day.venueId` ajouté à la sortie) ; refus ou pas de salle : colonne absente.

Amende l'ADR-0067 §2 (sortie, données personnelles) et l'ADR-0069 §1 (sélecteur de vue).

### 3. Affectation : commande existante `assignReferee`

Sur une piste dont la poule ou le match en cours **n'a pas d'arbitre principal**, liste des
arbitres `free`, rattachés à l'épreuve, dont l'arme convient. Le choix appelle `assignReferee`
(`dryRun` d'abord : un conflit de neutralité est montré et confirmé). Aucune commande nouvelle,
aucune règle dans l'écran. `strips[]` porte pour cela la cible (`poolNumber` ou `matchId`) et
les arbitres candidats (identifiants de l'épreuve).

Placer un travail en attente sur une piste libre reste `assignDayStrip`.

## Conséquences

- Cible de tableau : tableau racine et consolantes (matchs visés par `assignReferee`).
- `getDayTimeline` grossit (relu toutes les 5 s).
- Tests : domaine (états et priorités, candidats), moteur, écran ; `docs/API_CONTRACT.md` et MCP.

## Alternatives écartées

- **Requête à part** (`getDayResources`) : contraire à l'ADR-0067 §1.
- **Commande `assignArbitreToStrip`** : un arbitre s'affecte à une poule ou un match, pas à une
  piste (ADR-0014, ADR-0084).
