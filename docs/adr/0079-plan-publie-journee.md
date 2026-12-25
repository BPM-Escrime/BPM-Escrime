# ADR-0079 — Plan publié de la journée : versions figées sur le serveur, blocs déplacés, heure annoncée contre heure estimée

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-14, après relecture de la PR #2788). Principes validés le 2026-12-14 (réponses ci-dessous). Amendements annoncés de l'[ADR-0067](0067-onglet-salle-etat-temporel-journee.md) §2, §4 et §6 et de l'[ADR-0069](0069-vue-plan-salle-journee.md) §2 (§8), écrits sur place avec le code du lot 1 ; précisions de l'ADR-0069 §1 et de l'[ADR-0070](0070-heure-prevue-par-match.md) §2 validées le 2026-12-15 après le contrôle ADR (§8). _(Amendé le 2026-12-15, validé par le mainteneur avant le code du lot 2 : requête `getAnnouncedSchedule`, §3 ; réseau et feuilles imprimées, §9, avec l'amendement de l'[ADR-0064](0064-suivi-des-impressions.md) ; Conséquences.)_ _(Amendé le 2026-12-15, validé par le mainteneur avant le code de #2813 : §9, PDF complet, documents sans bloc, aperçu des modèles.)_ ; amendée le 2026-12-25 par l'[ADR-0119](0119-epreuve-sur-plusieurs-journees.md) (§1, §3 et §9 : épreuve répartie sur des journées ; validé par le mainteneur le 2026-12-25 (« Valider et merger », PR #3018), à effet avec le lot qui la livre)
- **Date** : 2026-12-14
- **Tickets** : #2702, #2813 ; s'appuie sur l'ADR-0067 (onglet Salle, planificateur recalé),
  l'[ADR-0068](0068-indisponibilites-datees-journee.md) (données de la journée sans journal),
  l'ADR-0069 (vue Plan) et l'[ADR-0070](0070-heure-prevue-par-match.md) (heure prévue d'un
  match) ; lié à #2456, #2473, #1966

## Contexte

- Le planificateur de journée (`planDay`) est recalé à chaque lecture de `getDayTimeline`
  (ADR-0067 §3) : ses heures bougent avec chaque match. Rien ne les fige.
- Rien n'est publié aux tireurs ni aux arbitres : l'horaire de l'épreuve (`Competition.schedule` :
  appel, scratch, début) ne dit rien des poules, des tours ni de la finale. Comparée à elle-même,
  l'estimation n'a jamais de retard : l'ADR-0067 §4 réserve l'orange (`late`) à #2702.
- La vue Plan (ADR-0069) est en lecture seule : le DT ne peut pas corriger le placement.
- Le journal est tenu par épreuve ([ADR-0007](0007-format-evenement.md)) ; le plan couvre la
  journée, comme les indisponibilités datées (ADR-0068).

## Décision

### 1. Heure estimée, heure annoncée, retard (réponse 1)

- **Heure estimée** : celle du planificateur recalé (ADR-0067 §3), inchangée. Elle forme le
  **brouillon**, épingles comprises (§4).
- **Heure annoncée** : celle de la dernière **version publiée**. Elle ne bouge qu'à une nouvelle
  publication. Une version porte, par bloc (identifiant du planificateur, `<épreuve>:pool:<n>`,
  `<épreuve>:T<taille>`) : épreuve, nature, numéro, pistes, début, fin ; par épreuve : début,
  fin des poules, début du tableau, finale, fin.
- L'horaire de l'épreuve (`schedule`, `announcedStart` de l'ADR-0067 §2) reste saisi sur
  l'épreuve : la version publiée annonce les blocs et la fin, pas l'appel ni le scratch.
- **Retard** = estimée − annoncée : bloc à venir, sur le début ; bloc commencé, sur la fin ; tour,
  le plus grand de ses blocs ; épreuve, sur la fin. Un bloc absent de la version publiée est
  « non publié ».

_(Amendé le 2026-12-25, [ADR-0119](0119-epreuve-sur-plusieurs-journees.md) §4 et §9, validé par le mainteneur le 2026-12-25 (« Valider et merger », PR #3018) : épreuve répartie : les versions restent par journée ; la fin annoncée et la fin estimée d'une épreuve, donc son retard, sont celles de sa dernière journée.)_

### 2. Stockage : migration 60, sur le serveur (réponses 3 et 5, [ADR-0011](0011-migrations-schema-3-0.md))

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
  block_id     TEXT NOT NULL,
  strips       TEXT NOT NULL,             -- JSON : pistes demandées
  start_at     TEXT NOT NULL,             -- début au plus tôt, instant ISO
  updated_at   TEXT NOT NULL,
  PRIMARY KEY (event_day_id, block_id)
);
```

- Une version ne se modifie jamais ; toutes sont gardées tant que la journée existe, et partent
  avec elle (cascade et suppression explicite par le dépôt, comme l'ADR-0068 §2 ; archive `.bpm`
  idem). Ni nom ni licence : identifiants, pistes, heures.
- **Pas de journal** : les versions sont l'historique de la publication.
- **Multi-poste** : la base du serveur détient le plan ([ADR-0029](0029-multi-poste-roles-bail.md)) ;
  un poste client n'en garde aucune copie.

### 3. Contrat (réponses 5 et 6)

Nommage [ADR-0008](0008-nommage-contrat.md), permission `station:admin` comme les autres
opérations de la journée, sauf `getAnnouncedSchedule` (`competition:read`, ci-dessous), sans
journal propre ([ADR-0022](0022-fonctions-du-poste-contrat.md)) _(amendé le 2026-12-15, lot 2 :
remplace « permission `station:admin` comme les autres opérations de la journée, sans journal
propre »)_ :

| Opération                                                  | Nature   | Effet                                                |
| ---------------------------------------------------------- | -------- | ---------------------------------------------------- |
| `getPublishedDayPlan({ dayId, version? })`                 | requête  | version demandée, sinon la dernière ; null si aucune |
| `listDayPlanVersions({ dayId })`                           | requête  | numéro, instant, auteur, blocs déplacés              |
| `pinDayPlanBlock({ dayId, blockId, strips, start })`       | commande | déplace un bloc du brouillon (§4)                    |
| `unpinDayPlanBlock({ dayId, blockId })`                    | commande | rend le bloc au planificateur                        |
| `publishDayPlan({ dayId, expectedVersion, confirmMoves })` | commande | publie la version suivante (§5)                      |
| `getAnnouncedSchedule({ competitionId })`                  | requête  | horaire annoncé d'une épreuve (§9)                   |

- Refus ([ADR-0009](0009-codes-erreur.md)) : `event_day_not_found` ; `invalid_input` (bloc
  inconnu, pistes hors de la salle ou en nombre différent de celles du bloc) ;
  `day_plan_block_started` (`conflict`, bloc commencé) ; `day_plan_stale` (`conflict`, une autre
  version a été publiée) ; `day_plan_moves_unconfirmed` (`rule`, convocations déplacées sans
  `confirmMoves`, avec leur liste).
- `getAnnouncedSchedule` est servie avec la permission `competition:read`, au poste client, aux
  comptes et à la Vue DT, et non `station:admin` : le poste qui imprime calcule l'empreinte de la
  feuille (§9), et une même feuille doit avoir la même empreinte sur le serveur et sur un poste
  client. Sortie : version (numéro, instant) ; blocs de l'épreuve (nature, numéro, pistes, début,
  fin) ; épreuve (début, fin des poules, début du tableau, finale, fin) ; ni auteur ni nom ; null
  sans version ou hors journée. _(Amendé le 2026-12-15, lot 2 : ligne ajoutée au tableau et
  paragraphe ajouté.)_ _(Amendé le 2026-12-25, [ADR-0119](0119-epreuve-sur-plusieurs-journees.md) §9 : épreuve répartie : chaque bloc porte l'heure de la version publiée de sa journée ; numéro et instant sont ceux de la journée du jour.)_
- Outils MCP pour les six opérations : `get_published_day_plan`, `list_day_plan_versions`,
  `get_announced_schedule` en lecture ; `pin_day_plan_block`, `unpin_day_plan_block`,
  `publish_day_plan` en écriture, sur autorisation (`--mcp-write`), comme l'ADR-0068 §3. L'agent
  planifie aux mêmes conditions que l'écran, rediffusion du réseau comprise (§9). Liste des cinq
  fonctions du poste tenue par `wsLocalRefusal.test.ts` ; `get_announced_schedule`, lecture de
  l'épreuve, n'en fait pas partie. _(Amendé le 2026-12-15, lot 2 : remplace « Outils MCP pour les
  cinq opérations : `get_published_day_plan`, `list_day_plan_versions` en lecture ;
  `pin_day_plan_block`, `unpin_day_plan_block`, `publish_day_plan` en écriture, sur autorisation
  (`--mcp-write`), comme l'ADR-0068 §3. L'agent planifie aux mêmes conditions que l'écran. Liste
  tenue par `wsLocalRefusal.test.ts`. »)_

### 4. Déplacer un bloc de piste et d'heure (réponses 1 et 7)

- Le DT fait glisser un bloc à venir dans le Gantt de la vue Plan ; l'agent demande le même
  déplacement. Les deux appellent `pinDayPlanBlock`. Une poule dédoublée garde exactement N pistes,
  consécutives quand c'est possible ([ADR-0074](0074-poule-dedoublee.md) §6).
- L'épingle impose les pistes et un **début au plus tôt**. Le planificateur la place avant les
  autres blocs à venir : à cette heure si les pistes sont libres, sinon dès qu'elles le sont
  (bloc commencé, fenêtre fermée, autre épingle, repos, jamais avant maintenant). Une piste prise
  ne fait jamais échouer le déplacement : alerte `pin_shifted` (heure demandée, heure obtenue,
  cause), à l'écran et à l'agent.
- Bloc commencé ou disparu : l'épingle est ignorée, puis effacée à la publication suivante.
- L'épingle change le brouillon, donc l'onglet Salle et l'heure prévue des matchs (ADR-0070),
  pas l'heure annoncée. Bloc déjà publié : l'écran demande confirmation avant de déplacer, dans
  une fenêtre de l'application.
- Règle pure ([ADR-0002](0002-couches-et-dependances.md)) : `PlannerInput.pinned`
  (`dayPlanner.ts`), placé après les blocs figés.

### 5. Publier (réponse 2, réponse du 2026-12-14 sur les pistes)

- `publishDayPlan` relit le brouillon (même appel du planificateur que `getDayTimeline`) et
  l'enregistre en version suivante, dans une transaction de la base (`ctx.db.transaction`).
  `expectedVersion` (0 sans version) y est contrôlé, sur le modèle de
  l'[ADR-0006](0006-expected-revision.md).
- Un bloc commencé garde l'heure annoncée de la version précédente ; jamais publié, son début
  réel.
- **Convocation déplacée** : bloc de la version précédente dont le début ou les pistes changent.
  S'il y en a, `confirmMoves: true` est exigé ; l'écran montre d'abord la liste, avancées en
  tête. **Pas de limite en minutes.**
- **Pistes appliquées** : pour une poule tirée et pas commencée, la publication donne à la poule
  les pistes publiées par la commande de son épreuve (`assignMatches`, `pools[].strips`,
  ADR-0074 §4 : sans événement, comme à l'écran), dans la même transaction et aux mêmes
  conditions (bail, #2456). Un refus annule toute la publication. La feuille de poule et la convocation
  donnent toujours la même piste.

### 6. Quand le brouillon s'écarte (réponse 1)

- Match terminé, piste ou arbitre indisponible ou revenu, bloc déplacé : le brouillon se recale,
  les heures annoncées ne bougent pas ; le DT publie ou non. Annuler, c'est retirer l'épingle ou
  la cause.
- Bandeau « Publier » : écart d'au moins un bloc à venir ≥ `dayLateMinutes`, ou bloc non publié.

### 7. Onglet Salle (réponses 4, 8 et 9)

- `getDayTimeline` gagne, sans rien retirer : `publishedVersion` ; par épreuve, `announcedEnd`,
  `lateMinutes` ; par bloc, `pinned`, `announcedStart`, `announcedEnd`, `lateMinutes` ; l'alerte
  `pin_shifted`. Même appel du planificateur, même outil MCP en lecture.
- Avec un plan publié : `late` (orange) si fin estimée − fin annoncée ≥ `dayLateMinutes` ;
  sinon `on_time` (« À l'heure », **bleu**, pas le vert). Le rouge passe avant l'orange. Sans
  plan publié, rien ne change (`unscheduled`).
- `dayLateMinutes` : réglage du poste (`app_settings`, entier 1–120, défaut 15), à côté de
  `dayBlockedMinutes` ; il sert l'orange et le bandeau.
- **Heures précises** : « HH:MM » à la minute, sans arrondi. L'heure annoncée sans signe ;
  l'heure estimée « ≈ HH:MM », comme l'heure prévue (ADR-0070 §3) : la fin estimée de l'onglet,
  aujourd'hui sans signe, le prend au lot 1.
- Gantt : place estimée, place annoncée en trait fin, punaise sur un bloc épinglé (icône et
  texte, RGAA).

### 8. Amendements annoncés, écrits avec le lot 1

ADR acceptées : chaque phrase s'écrit sur place, avec « remplace « … » », dans la PR du lot 1 qui
la prouve par le code et les tests ([ADR-0001](0001-processus-adr.md)).

- **ADR-0067 §2** : la sortie gagne `publishedVersion` ; par épreuve, après `estimatedEnd`,
  `announcedEnd` (ISO ou null) et `lateMinutes` (entier ou null) du plan publié.
- **ADR-0067 §4** : « `late` (orange, fin estimée − fin annoncée ≥ seuil) est réservé au plan
  publié (#2702) : non produit ici. » devient « Avec un plan publié (ADR-0079) : `late` (orange,
  fin estimée − fin annoncée ≥ `dayLateMinutes`, réglage du poste, défaut 15 min) ; `on_time`
  (bleu, « À l'heure » : écart sous le seuil). Le rouge passe avant l'orange ; sans plan publié,
  `unscheduled`. »
- **ADR-0067 §6** : « l'onglet Salle n'est pas rouvert (lecture seule, rien à confirmer) » devient
  « l'onglet Salle n'est pas rouvert (déplacements et publications sont enregistrés aussitôt :
  rien à confirmer) ».
- **ADR-0069 §2** : `blocks[]` gagne `pinned`, `announcedStart`, `announcedEnd`, `lateMinutes` ;
  `alerts[]` gagne `{ type: 'pin_shifted', competitionId, blockId, requested, start, cause }`,
  `cause` parmi `strip_busy`, `strip_closed`, `rest`, `past`.
- Ajoutés au lot 1, validés par le mainteneur le 2026-12-14 après le contrôle ADR : ADR-0067 §2
  « Pas d'écriture, pas de journal, pas de table, pas de migration » et ADR-0069 §2 « Pas de
  nouvelle opération, pas d'écriture, pas de journal, pas de migration » précisés :
  `getDayTimeline` et son champ `plan` restent sans écriture, journal, table ni migration
  propres, et lisent les tables de la migration 60.
- Ajoutés au lot 1, validés par le mainteneur le 2026-12-15 après le contrôle ADR : ADR-0070 §2
  « Pas d'écriture, pas de journal, pas de migration » précisé de même (`getMatchSchedule` lit
  les épingles) ; ADR-0069 §1 : l'exemple d'alerte prend « ≈ » (heures du brouillon, §7).

### 9. Réseau et feuilles imprimées, au lot 2 (réponse 10)

_(Amendé le 2026-12-15, validé par le mainteneur avant le code du lot 2 : remplace « Écrans
publics, kiosque, page du tireur, tablettes d'arbitre et convocations imprimées montrent
l'**heure annoncée** de la dernière version : poules et leurs pistes, tours, finale ; pour un
tireur, sa poule. Jamais l'heure estimée ni l'heure prévue (ADR-0070 §3 inchangé). Sans version,
rien. » et « Le serveur distant lit la version par un port du moteur, sans rien calculer
(`publicDto`). »)_

- Le réseau montre l'**heure annoncée** de la dernière version, jamais l'heure estimée ni
  l'heure prévue (ADR-0070 §3 inchangé) :
  - kiosque : horaire annoncé de l'épreuve (poules : numéro, pistes, heure ; tours ; finale ;
    fin) ;
  - page du tireur : sa poule (numéro, pistes, heure annoncée) ;
  - écran public d'arène et tablette d'arbitre : bloc en cours ou suivant de la piste
    (« Poule 3 · annoncée 10:30 »).
- La « Fin estimée » (#1077) quitte le réseau : kiosque et tableau de bord. `/api/public/eta`
  et `eta:update` sont supprimés ; l'outil MCP garde sa lecture locale.
- À chaque publication, le serveur distant rediffuse (`kiosk:data`, arènes).
- Le serveur distant lit l'horaire comme `getAnnouncedSchedule` (§3), par un port du moteur,
  sans rien calculer (`publicDto`). _(Amendé le 2026-12-25, [ADR-0119](0119-epreuve-sur-plusieurs-journees.md) §9 : le réseau suit la même réunion des journées.)_
- Pas de convocation imprimée à part : la feuille de poule (date et heure), la feuille de match
  du tableau (heure du tour) et l'arbre (heure de chaque tour) portent l'heure annoncée, dans
  l'empreinte ([ADR-0064](0064-suivi-des-impressions.md), amendée) : une republication qui change
  l'heure d'une feuille imprimée la signale « à réimprimer ».
- Le PDF complet de l'épreuve (écran, et `export_results` au format book) porte la même heure :
  feuilles de poule du tour courant (les blocs de poule du plan sont ceux de ce tour), feuilles de
  match du tableau principal. Il n'est pas suivi (ADR-0064) : pas d'empreinte. _(Ajouté le
  2026-12-15, #2813.)_
- Sans bloc propre dans le plan, pas d'heure (case blanche) : _(Ajouté le 2026-12-15, #2813.)_
  - feuilles des vagues : le rythme d'un tour en vagues n'est pas planifié
    ([ADR-0043](0043-rapieres-briques-generiques.md)) ;
  - tableaux de classement et consolante : le plan n'a de blocs que pour les tours du tableau
    principal (ADR-0069).
- L'aperçu des modèles PDF montre une heure d'exemple sur la feuille de poule et la feuille de
  match (l'arbre n'a pas d'aperçu). _(Ajouté le 2026-12-15, #2813.)_
- Sans version : aucune heure, ni sur le réseau ni sur les feuilles (case blanche).

## Conséquences

- Migration 60, `dayPlanRepo`, six opérations et outils MCP (`npm run docs:mcp`,
  `docs/API_CONTRACT.md`), trois codes d'erreur, un réglage du poste, quatre amendements (§8).
  _(Amendé le 2026-12-15, lot 2 : remplace « cinq opérations ».)_
- Domaine : `PlannerInput.pinned`, `pin_shifted` ; `shared/domain/dayPlan` (retard, convocations
  déplacées, version suivante), heure injectée.
- Lot 1 : stockage, contrat, déplacement, publication et pistes appliquées, onglet Salle. Lot 2 :
  requête `getAnnouncedSchedule`, réseau, fin estimée retirée du réseau, heure annoncée sur les
  feuilles imprimées et dans leur empreinte (ADR-0064 amendée). _(Amendé le 2026-12-15 : remplace
  « Lot 2 : réseau et convocations imprimées. »)_ Hors version : convocation nominative des arbitres (#2427),
  envoi par courriel.
- Tests : `dayPlanner.test.ts`, `dayPlan.test.ts` (domaine et moteur : version périmée,
  confirmation, bloc commencé, pistes appliquées), migration, `contractNaming.test.ts`,
  `wsLocalRefusal.test.ts`, `DayRoomView.test.tsx` (glisser, publier, orange, bleu).

## Réponses du mainteneur (2026-12-14)

1. Plan publié et versionné, recalcul en brouillon ; blocs déplacés à la souris.
2. Convocation publiée : tout déplacement se confirme ; pas de limite en minutes.
3. Multi-poste : le serveur détient le plan.
4. Heures précises, sans arrondi.
5. Pas d'événement du journal ; versions comme historique ; `station:admin`.
6. MCP en lecture et écriture : planifier avec l'agent.
7. Déplacement de piste et d'heure : jamais d'échec, mais une alerte.
8. « À l'heure » en bleu, pas en vert.
9. `dayLateMinutes` à 15 min.
10. Réseau : heure annoncée seulement.
11. Poule tirée : pistes appliquées à la publication.

## Alternatives écartées

- **Plan recalculé sans version** : aucun retard mesurable, aucune trace de l'annonce.
- **Événement au journal de chaque épreuve** : un fait de la journée recopié par épreuve ; même
  refus que l'ADR-0068.
- **Une ligne par bloc publié** : une version se lit et s'écrit en entier ; le JSON suffit.
- **Épingle à heure exacte, refusée si les pistes sont prises** : le déplacement échouerait à
  chaque recalage.
- **Pistes d'une poule tirée changées au déplacement** : la feuille changerait avant la
  convocation. **Pistes figées** : le plan ne pourrait plus changer de piste une poule tirée.
