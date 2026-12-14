# ADR-0077 — Plan publié de la journée : versions figées sur le serveur, blocs déplacés à la souris, heure annoncée contre heure estimée

- **Statut** : Proposée. Principes validés par le mainteneur le 2026-12-14 (réponses 1 à 4 avant
  l'ADR, 5 à 10 à sa relecture) ; acceptée au merge de la PR de l'ADR (revue du mainteneur).
  Amendements annoncés (§9), écrits sur place dans la PR du lot 1 avec le code et les tests :
  [ADR-0067](0067-onglet-salle-etat-temporel-journee.md) §4 (statuts `late` et `on_time`),
  validé par le mainteneur le 2026-12-14 ; ADR-0067 §2 et [ADR-0069](0069-vue-plan-salle-journee.md)
  §2 (champs et alerte de `getDayTimeline`), validés avec cette ADR
- **Date** : 2026-12-14
- **Tickets** : #2702 ; s'appuie sur l'[ADR-0067](0067-onglet-salle-etat-temporel-journee.md)
  (onglet Salle, planificateur recalé, orange réservé), l'[ADR-0068](0068-indisponibilites-datees-journee.md)
  (données de la journée sans journal, instants ISO), l'[ADR-0069](0069-vue-plan-salle-journee.md)
  (vue Plan, Gantt) et l'[ADR-0070](0070-heure-prevue-par-match.md) (heure prévue d'un match) ;
  lié à #2456 (multi-poste), #2473, #1966

## Contexte

- Le planificateur de journée (`planDay`, `shared/domain/planning/dayPlanner.ts`) est recalé à
  chaque lecture de `getDayTimeline` (ADR-0067 §3) : ses heures bougent avec chaque match joué.
  C'est l'**heure estimée**. Rien ne la fige.
- Aucune heure n'est **publiée** aux tireurs ni aux arbitres : l'horaire de l'épreuve
  (`Competition.schedule` : appel, scratch, début, « HH:MM ») ne dit rien des poules, des tours ni
  de la finale. Sans heure annoncée, un retard ne se mesure pas : comparée à elle-même,
  l'estimation n'a jamais de retard. L'ADR-0067 §4 réserve donc l'orange (`late`) à #2702.
- La vue Plan (ADR-0069) montre le Gantt des pistes en lecture seule. Le DT ne peut pas corriger
  le placement du planificateur (une poule sur une autre piste, un tour plus tard).
- L'heure prévue d'un match reste sur l'écran du DT, jamais sur le réseau (ADR-0070 §3), tant
  que l'estimation n'a pas été éprouvée en salle.
- Le journal est tenu **par épreuve** (`competition_events`, clé `(competition_id, revision)`,
  [ADR-0007](0007-format-evenement.md)). Le plan est un fait **de la journée**, qui couvre
  plusieurs épreuves, comme les indisponibilités datées (ADR-0068).

## Décision

### 1. Deux heures pour chaque bloc (réponse 1)

- **Heure estimée** : celle du planificateur recalé, inchangée (ADR-0067 §3). Elle forme le
  **brouillon** du plan.
- **Heure annoncée** : celle de la dernière **version publiée**. Elle ne bouge que lorsque le DT
  publie une nouvelle version.
- Bloc = poule ou tour de tableau, même identifiant que le planificateur (`<épreuve>:pool:<n>`,
  `<épreuve>:T<taille>`). Une version publiée porte, par bloc : épreuve, nature, numéro, pistes,
  début, fin ; et, par épreuve : début, fin des poules, début du tableau, finale, fin.
- **Retard** = estimée − annoncée, une seule règle :
  - bloc à venir : début estimé − début annoncé ; bloc commencé : fin estimée − fin annoncée ;
  - tour : le plus grand retard de ses blocs ;
  - épreuve : fin estimée − fin annoncée.
- Un bloc estimé absent de la version publiée (poules tirées en plus grand nombre que prévu, par
  exemple) n'a pas d'heure annoncée : il est signalé « non publié ».

### 2. Stockage : migration 60, sur le serveur (réponse 3, [ADR-0011](0011-migrations-schema-3-0.md))

```sql
CREATE TABLE event_day_plan_versions (
  event_day_id TEXT NOT NULL REFERENCES event_days(id) ON DELETE CASCADE,
  version      INTEGER NOT NULL,          -- 1, 2… par journée
  published_at TEXT NOT NULL,             -- instant ISO
  published_by TEXT,                      -- compte qui publie (null : poste local)
  plan         TEXT NOT NULL,             -- JSON : blocs et épreuves (§1), instants ISO
  PRIMARY KEY (event_day_id, version)
);

CREATE TABLE event_day_plan_pins (
  event_day_id TEXT NOT NULL REFERENCES event_days(id) ON DELETE CASCADE,
  block_id     TEXT NOT NULL,             -- identifiant du bloc (§1)
  strips       TEXT NOT NULL,             -- JSON : pistes imposées
  start_at     TEXT NOT NULL,             -- début au plus tôt, instant ISO
  updated_at   TEXT NOT NULL,
  PRIMARY KEY (event_day_id, block_id)
);
```

- Une version publiée ne se modifie jamais : on en ajoute une. Toutes sont conservées tant que
  la journée existe ; supprimer la journée les supprime (cascade, et suppression explicite par
  le dépôt pour les bases sans `foreign_keys`, comme l'ADR-0068 §2).
- Le plan publié tient dans un JSON : il se lit et s'écrit en entier, jamais par morceaux. Ni
  nom, ni licence : identifiants d'épreuve et de bloc, pistes, heures.
- **Multi-poste** : la base du serveur détient le plan ([ADR-0029](0029-multi-poste-roles-bail.md)).
  Les opérations sont celles de la journée (§3), exécutées par son moteur : un poste client ne
  garde aucune copie.

### 3. Contrat : opérations de la journée, sans journal (réponses 5 et 6)

Nommage [ADR-0008](0008-nommage-contrat.md), permission `station:admin` comme les autres
opérations de la journée (`getDayTimeline`, `addDayUnavailability`), pas de journal
([ADR-0022](0022-fonctions-du-poste-contrat.md)) :

| Opération                                                  | Nature   | Effet                                                   |
| ---------------------------------------------------------- | -------- | ------------------------------------------------------- |
| `getPublishedDayPlan({ dayId, version? })`                 | requête  | version demandée, sinon la dernière ; null si aucune    |
| `listDayPlanVersions({ dayId })`                           | requête  | versions : numéro, instant, auteur, blocs déplacés      |
| `pinDayPlanBlock({ dayId, blockId, strips, start })`       | commande | épingle un bloc du brouillon (§4)                       |
| `unpinDayPlanBlock({ dayId, blockId })`                    | commande | rend le bloc au planificateur                           |
| `publishDayPlan({ dayId, expectedVersion, confirmMoves })` | commande | fige le brouillon en version `expectedVersion + 1` (§5) |

- Refus : journée inconnue `event_day_not_found` ; bloc inconnu, pistes hors de la salle ou en
  nombre différent de celles du bloc : `invalid_input` ; bloc commencé : `day_plan_block_started`
  ; version périmée (un autre écran a publié) : `day_plan_stale` ; convocations déplacées sans
  `confirmMoves` : `day_plan_moves_unconfirmed`, avec la liste des blocs déplacés. Trois codes
  nouveaux, catégorie `conflict` ([ADR-0009](0009-codes-erreur.md)).
- Pas d'événement du journal : le plan couvre plusieurs épreuves et le journal est par épreuve
  (ADR-0007) ; les versions conservées sont l'historique de la publication. Une décision qui
  touche une épreuve (piste hors service, tirage) reste la commande de l'épreuve, qui journalise.
- Outils MCP générés pour les cinq opérations (réponse 6) : `get_published_day_plan`,
  `list_day_plan_versions` en lecture ; `pin_day_plan_block`, `unpin_day_plan_block`,
  `publish_day_plan` en écriture, sur autorisation (`--mcp-write`), comme les écritures de la
  journée de l'ADR-0068 §3. Le DT planifie avec l'agent : l'agent déplace des blocs et publie
  aux mêmes conditions que l'écran (`expectedVersion`, `confirmMoves`). Liste des exceptions
  tenue par `wsLocalRefusal.test.ts`.

### 4. Déplacer un bloc de piste et d'heure : l'épingle (réponses 1 et 7)

- Dans la vue Plan, le DT fait glisser un bloc à venir sur une autre heure ou une autre piste ;
  l'agent demande le même déplacement (`pin_day_plan_block`). Les deux appellent
  `pinDayPlanBlock`. Une poule dédoublée garde son nombre de pistes
  ([ADR-0074](0074-poule-dedoublee.md)) : elle glisse sur N pistes contiguës.
- L'épingle impose les pistes et un **début au plus tôt**. Le planificateur place le bloc épinglé
  avant les autres blocs à venir, à cette heure si ses pistes sont libres, sinon dès qu'elles le
  sont (bloc commencé, fenêtre fermée, autre épingle, repos de l'épreuve, jamais avant
  maintenant). Le déplacement n'échoue jamais ; s'il est décalé, alerte `pin_shifted` du plan
  (heure demandée, heure obtenue, cause, §9), montrée à l'écran et rendue à l'agent. Les autres blocs à venir se
  replacent autour.
- Un bloc commencé ne se déplace jamais : son épingle est ignorée, puis effacée à la publication
  suivante. Une épingle dont le bloc n'existe plus (poules retirées) est ignorée de même.
- L'épingle change le brouillon, pas l'heure annoncée. L'onglet Salle et l'heure prévue des
  matchs (ADR-0070) la suivent aussitôt : une seule estimation de la journée (ADR-0067).
- Bloc déjà publié : l'écran demande confirmation avant l'épingle (« Poule 3 de M15 H : convoquée
  à 10:30, la déplacer ? »), dans une fenêtre de l'application, jamais par `confirm()`.
- Règle pure dans `shared/domain/planning` (ADR-0002) : `PlannerInput.pinned`, placé après les
  blocs figés et avant l'ordonnancement par liste.

### 5. Publier : nouvelle version, confirmation des convocations déplacées (réponse 2)

- `publishDayPlan` relit le brouillon (même appel du planificateur que `getDayTimeline`) et
  l'enregistre comme version suivante, dans une transaction de la base (`ctx.db.transaction`,
  comme `setDayRefereePresence`) : pas de `runCommand`, qui journalise une épreuve.
- Un bloc commencé ou terminé garde l'heure annoncée de la version précédente (« bloc commencé :
  jamais déplacé ») ; jamais publié, il prend son début réel.
- **Convocation déplacée** : bloc présent dans la version précédente dont le début annoncé change,
  plus tôt ou plus tard. S'il y en a, la publication exige `confirmMoves: true` ; l'écran montre
  d'abord la liste (bloc, ancienne heure, nouvelle heure, avancée en premier) et demande
  confirmation. **Pas de limite en minutes** : une convocation avancée se confirme comme une
  convocation reculée.
- La première version n'a rien à confirmer. Les épingles restent après la publication : elles
  disent où le DT veut le bloc, pas ce qui est annoncé.
- `expectedVersion` : numéro de la dernière version lue par l'écran (0 sans version), contrôlé
  dans la transaction, sur le modèle d'`expectedRevision` ([ADR-0006](0006-expected-revision.md)).

### 6. Quand le brouillon s'écarte, et qui décide (réponse 1)

| Événement                               | Brouillon          | Heures annoncées         | Décision                                   |
| --------------------------------------- | ------------------ | ------------------------ | ------------------------------------------ |
| Match terminé                           | recalé             | inchangées               | aucune ; bandeau « Publier » si écart (§7) |
| Piste ou arbitre indisponible, revenu   | recalé             | inchangées               | le DT publie, ou non                       |
| Bloc déplacé à la souris                | épinglé (§4)       | inchangées               | le DT publie, ou retire l'épingle          |
| Bloc commencé                           | figé (ADR-0067 §3) | gardées à la publication | —                                          |
| Publication avec convocations déplacées | —                  | changées                 | confirmation du DT (§5)                    |

- Pas de proposition distincte à « appliquer » : le brouillon est toujours l'estimation courante,
  épingles comprises. Annuler un changement, c'est retirer l'épingle ou la cause (fenêtre
  d'indisponibilité).

### 7. Onglet Salle : orange, bleu, bandeau, heures (réponses 4, 8 et 9)

- `getDayTimeline` gagne, sans rien retirer : `publishedVersion` (numéro ou null) ; par épreuve,
  `announcedEnd` et `lateMinutes` ; par bloc du plan, `pinned`, `announcedStart`,
  `announcedEnd`, `lateMinutes` ; alerte `pin_shifted`. Même appel du planificateur, même
  permission, même outil MCP `get_day_timeline` en lecture. Amendements de l'ADR-0067 §2 et de
  l'ADR-0069 §2 (§9).
- `status` produit enfin `late` (orange, réservé par l'ADR-0067 §4) : fin estimée − fin annoncée
  ≥ seuil. Le rouge (`blocked`) passe avant l'orange. Une épreuve d'un plan publié dans le seuil
  passe en `on_time` (« À l'heure »), en **bleu** : une couleur d'information, pas le vert, que
  l'ADR-0067 §4 exclut par défaut. Sans plan publié, rien ne change (`unscheduled`, gris).
  Amendement de l'ADR-0067 §4 (réponse 8, §9).
- Seuil : réglage du poste `dayLateMinutes` (entier 1–120, défaut 15) dans `app_settings`, à côté
  de `dayBlockedMinutes`. Il sert l'orange et le bandeau « Publier » : écart d'au moins un bloc à
  venir ≥ seuil, ou bloc estimé non publié.
- **Heures précises, sans arrondi** : « HH:MM » à la minute, ni « vers », ni quart d'heure.
  L'heure annoncée s'affiche sans signe ; l'heure estimée s'affiche « ≈ HH:MM », comme l'heure
  prévue d'un match (ADR-0070 §3), pour que les deux ne se confondent pas : la fin estimée de
  l'onglet Salle, aujourd'hui sans signe, le prend au lot 1. Saisie et affichage dans le fuseau du poste (`localTimeAt`,
  ADR-0068 §1).
- Gantt : un bloc montre sa place estimée et, en trait fin, sa place annoncée ; un bloc épinglé
  porte une punaise (icône et texte, RGAA).

### 8. Réseau : les heures annoncées seulement (réponse 10)

- Les écrans publics, le kiosque, la page du tireur (`/tireur/:id`), les tablettes d'arbitre et
  les convocations imprimées montrent l'**heure annoncée** de la dernière version publiée :
  début des poules et de leurs pistes, tours, finale ; pour un tireur, sa poule. Jamais l'heure
  estimée ni l'heure prévue d'un match (ADR-0070 §3 inchangé).
- Le serveur distant lit la version publiée par un port du moteur, sans rien calculer, et la
  sert par ses routes publiques (`publicDto` : identifiants, numéros, pistes, heures).
- Sans version publiée, rien n'est affiché, comme aujourd'hui.

### 9. Amendements annoncés, écrits avec le lot 1

Les ADR-0067 et 0069 sont acceptées : leurs phrases changées s'écrivent sur place dans la PR du
lot 1, avec le code et les tests qui les prouvent ([ADR-0001](0001-processus-adr.md) : seule une
ADR proposée se passe de preuve). Textes validés avec cette ADR :

- **ADR-0067 §2** (sortie de `getDayTimeline`) : « `{ day: { id, name, date }, now, blockedAlert,
blockedMinutes, competitions[] }` » devient « `{ day: { id, name, date }, now, blockedAlert,
blockedMinutes, publishedVersion, competitions[] }` » ; « `estimatedEnd` (horodatage ISO ou
  null), `status`, `blocks[]` » devient « `estimatedEnd` (horodatage ISO ou null),
  `announcedEnd` (ISO ou null) et `lateMinutes` (entier ou null) du plan publié (ADR-0077),
  `status`, `blocks[]` ».
- **ADR-0067 §4** (réponse 8) : « `late` (orange, fin estimée − fin annoncée ≥ seuil) est réservé
  au plan publié (#2702) : non produit ici. » devient « Avec un plan publié (ADR-0077) : `late`
  (orange, fin estimée − fin annoncée ≥ `dayLateMinutes`, réglage du poste, défaut 15 min) ;
  `on_time` (bleu, « À l'heure » : écart sous le seuil). Le rouge passe avant l'orange ; sans
  plan publié, `unscheduled`. »
- **ADR-0069 §2** (champ `plan`) : « `blocks[]` : `{ id, competitionId, kind, index, matches,
strips[], start, end, fixed }` » gagne `pinned` (booléen), `announcedStart`, `announcedEnd`
  (ISO ou null) et `lateMinutes` (entier ou null) ; `alerts[]` gagne `{ type: 'pin_shifted',
competitionId, blockId, requested, start, cause }`, `cause` parmi `strip_busy`,
  `strip_closed`, `rest`, `past` (§4).

## Conséquences

- Migration 60, un dépôt (`dayPlanRepo`), cinq opérations, trois codes d'erreur
  (`npm run docs:mcp`, `docs/API_CONTRACT.md`), cinq outils MCP dont trois en écriture, un
  réglage du poste ; amendements de l'ADR-0067 §2 et §4 et de l'ADR-0069 §2, au lot 1 (§9).
- Domaine : `PlannerInput.pinned` et l'alerte `pin_shifted` (`dayPlanner.ts`) ; règles du plan
  publié dans `shared/domain/dayPlan` (retard, blocs déplacés, version suivante, heures gardées
  des blocs commencés), heure injectée.
- Écran : glisser-déposer dans le Gantt de la vue Plan, punaise, bouton « Publier », liste des
  convocations déplacées, bandeau, versions ; pastilles orange et bleue.
- Archive `.bpm` : versions et épingles suivent la journée, comme `event_day_unavailability`.
- Livraison en deux lots : lot 1, stockage, contrat, épingle, publication, retard et pastilles
  dans l'onglet Salle ; lot 2, réseau et convocations imprimées (§8).
- Hors de cette version : convocation nominative des arbitres (#2427, le planificateur ne nomme
  personne) ; envoi des convocations par courriel ; versions comparées côte à côte.
- Tests : domaine (`dayPlanner.test.ts` : épingles, décalage ; `dayPlan.test.ts` : retard,
  blocs déplacés, heures gardées) ; migration ; moteur (`dayPlan.test.ts` : version périmée,
  confirmation exigée, bloc commencé) ; `contractNaming.test.ts`, `wsLocalRefusal.test.ts` ;
  écran (`DayRoomView.test.tsx` : glisser, confirmation, publier, orange, bleu).

## Réponses du mainteneur (2026-12-14, avant l'ADR)

1. **Plan** : publié et versionné, recalcul en brouillon ; le DT déplace des blocs à la souris
   sur le plan.
2. **Convocation déjà publiée** : tout déplacement demande confirmation ; pas de limite en
   minutes.
3. **Multi-poste** : le serveur détient le plan.
4. **Heures** : précises, sans arrondi.

## Réponses du mainteneur (2026-12-14, relecture de l'ADR)

5. **Journal** : pas d'événement ; versions conservées comme historique ; `station:admin`.
6. **MCP** : lecture et écriture, non négociable : le DT veut planifier avec l'agent.
7. **Déplacer un bloc** : de piste et d'heure ; le déplacement n'échoue pas, mais il alerte
   quand le bloc est décalé.
8. **Couleur « À l'heure »** : pas le vert ; une autre couleur (bleu retenu).
9. **Seuil** : `dayLateMinutes`, 15 min par défaut, pour l'orange et le bandeau.
10. **Réseau** : heure annoncée seulement, au lot 2.

## Alternatives écartées

- **Plan recalculé à la demande, sans version** : l'heure annoncée bougerait avec l'estimation ;
  aucun retard mesurable, aucune trace de ce qui a été annoncé.
- **Événement `DayPlanPublished` au journal de chaque épreuve** : un fait de la journée recopié
  par épreuve, des événements à formater (ADR-0007) ; même refus que l'ADR-0068.
- **Une ligne par bloc publié (table relationnelle)** : une version se lit et s'écrit en entier,
  jamais modifiée ; le JSON suffit et garde la migration simple.
- **Limite d'avance des convocations (RG-T04, N min)** : refusée par le mainteneur au profit de
  la confirmation.
- **Heures arrondies au quart d'heure (« vers 11 h 45 »)** : refusées par le mainteneur.
- **Outils MCP en lecture seule** : refusé par le mainteneur, qui veut planifier avec l'agent.
- **« À l'heure » en vert** : refusé par le mainteneur ; le vert reste exclu par défaut
  (ADR-0067 §4), le bleu dit « annoncé et tenu » sans passer pour un feu vert.
- **Épingle à heure exacte, refusée si les pistes sont prises** : le glisser-déposer échouerait
  à chaque recalage ; le début au plus tôt garde la main du DT sans bloquer.
- **Estimation diffusée sur le réseau** : contraire à l'ADR-0070 §3 ; seule l'heure publiée
  engage le DT.
