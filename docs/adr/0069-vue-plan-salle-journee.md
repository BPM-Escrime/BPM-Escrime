# ADR-0069 — Vue « Plan » de l'onglet Salle : plan de la journée dans `getDayTimeline`, charge des arbitres par arme, repos réglable

- **Statut** : Acceptée (merge de la PR #2713 de #1958, 2026-12-12). Principes validés par le
  mainteneur le 2026-12-12 (réponses ci-dessous), avant le code.
  _(Amendé le 2026-12-12, validé par le mainteneur après un premier contrôle ADR de #2701,
  avant tout push : deux alertes de plus,
  §2 ; la charge des arbitres déduit aussi les créneaux de poule des arbitres qui tirent, §3 ;
  seconde passe du planificateur, Conséquences — [ADR-0071](0071-tireur-deux-epreuves-arbitre-qui-tire.md).)_
  _(Amendé le 2026-12-14, annoncé par l'[ADR-0079](0079-plan-publie-journee.md) §8 acceptée par le
  mainteneur, écrit avec le code de #2702 : blocs déplacés et heures annoncées, alerte
  `pin_shifted`, §2 ; origine de ces champs précisée, §2, validé par le mainteneur après le
  contrôle ADR du lot 1.)_
  _(Amendé le 2026-12-15, validé par le mainteneur après le contrôle ADR du lot 1 de #2702 :
  heures des alertes estimées « ≈ HH:MM », §1 — [ADR-0079](0079-plan-publie-journee.md) §7.)_
  _(Amendé le 2026-12-24, validé par le mainteneur avant le code : troisième vue, §1 —
  [ADR-0111](0111-vue-ressources-salle.md).)_ ; amendée le 2026-12-25 par l'[ADR-0118](0118-epreuve-sur-plusieurs-journees.md) (§2 : un calcul du planificateur par date ; validé par le mainteneur le 2026-12-25 (PR #3018), à effet avec le lot qui la livre)
- **Date** : 2026-12-12
- **Tickets** : #1958 (lots 2 et 3, partie écran) ; s'appuie sur
  l'[ADR-0067](0067-onglet-salle-etat-temporel-journee.md) (onglet Salle, `getDayTimeline`,
  planificateur recalé) et l'[ADR-0068](0068-indisponibilites-datees-journee.md) (fenêtres
  d'indisponibilité) ; renvoie à #2702 (plan publié, convocations) et #2427 (arbitres nommés)

## Contexte

- Le planificateur de journée (`planDay`, `shared/domain/planning/dayPlanner.ts`) produit des blocs
  placés sur les pistes (poules, tours de tableau), un résumé par épreuve (début, fin des poules,
  début du tableau, finale, fin) et des alertes (`referees_short`, `no_strip`).
- L'onglet Salle (ADR-0067) l'appelle toutes les 5 s pour la fin estimée de chaque épreuve, mais
  n'en garde que `estimatedEnd` : blocs, heures des phases et alertes sont jetés.
- #1958 demande au DT de voir l'avance : à quelle heure ont lieu les tableaux et les finales, quelle
  piste fait quoi, quand les arbitres d'une arme manquent. L'ADR-0067 annonce « les vues
  Maintenant, Plan, Ressources et Week-end viendront par la même requête ».
- Le repos entre deux tours d'une épreuve est fixé à 10 min (`DEFAULT_REST_MS`).

## Décision

### 1. Une vue « Plan » dans l'onglet Salle (réponse 1)

- On ajoute à l'onglet Salle un sélecteur de vue « Simple · Plan · Ressources » ; la vue simple
  reste celle par défaut. Même relecture toutes les 5 s, même fenêtre détachable (ADR-0067 §6).
  _(Amendé le 2026-12-24, [ADR-0111](0111-vue-ressources-salle.md) §1 : remplace « un sélecteur
  de vue « Simple · Plan » ».)_
- La vue Plan montre :
  - un tableau des épreuves : poules (début–fin), tableau (début–fin), finale (≈ heure), fin
    estimée ; c'est l'équivalent textuel du Gantt (RGAA) ;
  - les alertes du planificateur en toutes lettres (« ≈ 13:05–13:35 : 3 pistes d'épée voulues,
    2 arbitres libres », « Poule 4 de M15 H : aucune piste autorisée ») ; leurs heures, celles du
    brouillon, sont estimées « ≈ HH:MM » ([ADR-0079](0079-plan-publie-journee.md) §7).
    _(Amendé le 2026-12-15, validé par le mainteneur après le contrôle ADR du lot 1 de #2702 :
    remplace « (« 13:05–13:35 : 3 pistes d'épée voulues, 2 arbitres libres », « Poule 4 de M15 H :
    aucune piste autorisée ») ; ».)_
  - un Gantt par piste : une ligne par piste de la journée, un bloc par poule ou tour de tableau
    (épreuve, poule n° ou tableau de N), trait « maintenant », blocs commencés distingués des
    blocs à venir, fenêtres d'indisponibilité des pistes (ADR-0068) grisées ; un bloc commencé
    sans piste connue va sur une ligne « Piste ? » sous les pistes ;
  - sous le Gantt, la charge des arbitres par arme (§3).
- Hors de cette version : heures prévues sur le kiosque, l'écran public, les tablettes et les
  convocations (#2702) ; Gantt par arbitre nommé (#2427) ; proposition automatique des heures
  d'appel et de scratch ; simulation « et si ».

### 2. Contrat : `getDayTimeline` gagne un champ `plan` (réponse 2)

- On étend la sortie de `getDayTimeline` d'un champ `plan`, calculé par **le même appel** du
  planificateur que `estimatedEnd` (une seule estimation de la journée, ADR-0067 Conséquences) _(amendé le 2026-12-25, [ADR-0118](0118-epreuve-sur-plusieurs-journees.md) §4, validé par le mainteneur le 2026-12-25 (PR #3018) : une estimation par date ; la fin d'une épreuve répartie vient du calcul de sa dernière journée)_ :
  - `restMinutes` : repos appliqué ;
  - `stripCount` et `stripWindows[]` : `{ id, strip, start, end, reason }`, pistes de la journée
    et leurs fenêtres d'indisponibilité (ADR-0068), lues par la même requête (ADR-0067 §1) ;
  - `blocks[]` : `{ id, competitionId, kind: 'pool' | 'tableau', index, matches, strips[], start,
end, fixed }`, instants ISO ; les blocs réglés (durée nulle, dans le passé) ne sont pas servis ;
  - `events[]` : `{ competitionId, start, poolsEnd, tableauStart, finalAt, end }`, ISO ou null ;
  - `alerts[]` : `{ type: 'referees_short', competitionId, blockId, weapon, needed, available,
from, to }` ou `{ type: 'no_strip', competitionId, blockId }`, ou `{ type: 'fencer_overlap', competitionId,
otherCompetitionId, blockId, otherBlockId, name, certain, at }` et `{ type: 'referee_fencing',
competitionId, blockId, name, certain, at }` ; _(Amendé le 2026-12-12, [ADR-0071](0071-tireur-deux-epreuves-arbitre-qui-tire.md) §3-4 :
    remplace « … ou `{ type: 'no_strip', competitionId, blockId }` ; ».)_
  - _(Amendé le 2026-12-14, [ADR-0079](0079-plan-publie-journee.md) §8 :)_ `blocks[]` gagne
    `pinned` (bloc déplacé), `announcedStart`, `announcedEnd` (ISO ou null, plan publié) et
    `lateMinutes` (entier ou null) ; `alerts[]` gagne
    `{ type: 'pin_shifted', competitionId, blockId, requested, start, cause }`, `cause` parmi
    `strip_busy`, `strip_closed`, `rest`, `past` ;
  - `refereeLoad[]` (§3).
- Champ ajouté, rien de retiré ni de renommé : `getDayTimeline` garde son nom, sa permission
  `station:admin` et son outil MCP en lecture `get_day_timeline`, qui sert aussi le plan à
  l'agent. Le champ `plan` n'ajoute ni opération, ni écriture, ni journal, ni migration ; ses
  blocs déplacés et ses heures annoncées viennent des opérations et de la migration 60 de
  l'[ADR-0079](0079-plan-publie-journee.md). _(Amendé le 2026-12-14, validé par le mainteneur
  après le contrôle ADR du lot 1 de #2702 : remplace « Pas de nouvelle opération, pas
  d'écriture, pas de journal, pas de migration. ».)_
- Quand rien n'est planifiable (aucune piste, aucune épreuve en cours ou à venir), comme
  `estimatedEnd` null : `blocks`, `events`, `alerts` et `refereeLoad` vides ; `stripCount` et
  `stripWindows` restent servis (faits de la salle, pas du planificateur).

### 3. Charge des arbitres par arme (réponse 3)

- Le planificateur compte les arbitres par arme sans en affecter aucun (ADR-0014 : l'affectation
  nominative reste au moteur unique, créneau par créneau). La vue montre donc une **charge** :
  par arme et par créneau, pistes occupées (= arbitres nécessaires) et arbitres disponibles (ceux
  de la journée moins les absences datées, ADR-0068). Un bloc commencé dont les pistes ne sont
  pas connues (tour de tableau en cours, poule sans piste) occupe autant d'arbitres que de pistes
  dans le recalage (ADR-0067 §3 : min(matchs restants, pistes) pour un tour, une pour une poule) ;
  le planificateur les compte aussi, pour que la charge et l'alerte disent la même chose.
- `refereeLoad[]` : segments `{ weapon, from, to, needed, available }`, contigus, recalculés à
  chaque changement ; `available` null pour une arme sans arbitre déclaré (pas de limite, comme le
  planificateur). Un segment où `needed > available` s'affiche en rouge, avec l'alerte.
- Règle pure dans `shared/domain/dayTimeline` (ADR-0002), à partir des blocs du plan, des
  arbitres par arme et des absences, dont les créneaux de poule des arbitres qui tirent ; le
  moteur lit pour cela les tireurs des épreuves et les licences des arbitres. _(Amendé le
  2026-12-12, [ADR-0071](0071-tireur-deux-epreuves-arbitre-qui-tire.md) §4 : remplace « …et des absences ; aucun nouveau fait lu par le
  moteur. ».)_

### 4. Repos entre deux tours : réglage du poste (réponse 4)

- On ajoute `dayRestMinutes` (entier 0–60, défaut 10) aux réglages du poste (`app_settings`,
  `updateStationSettings`), à côté de `dayBlockedAlert` et `dayBlockedMinutes` (ADR-0067 §5),
  dans Paramètres → Salles. Commun aux postes d'une même base ; pas de migration.
- `getDayTimeline` le lit et le passe au planificateur (`restMs`) : la fin estimée et le plan en
  tiennent compte. Valeur invalide ou absente : 10 min.

## Conséquences

- La sortie de `getDayTimeline` grossit (quelques dizaines à quelques centaines de blocs par
  journée) ; le plan était déjà calculé, puis jeté ; une seconde passe quand un arbitre de la
  journée tire. _(Amendé le 2026-12-12, [ADR-0071](0071-tireur-deux-epreuves-arbitre-qui-tire.md) §4 : remplace « aucun calcul de plus : le
  plan était déjà calculé, puis jeté. ».)_
- Un réglage du poste de plus (`dayRestMinutes`) : `contractStation.ts`, `appSettings.ts`,
  Paramètres → Salles, `docs/API_CONTRACT.md`, référence MCP (`npm run docs:mcp`).
- L'estimation reste approchée (ADR-0067 Conséquences) : un tour de poules, tableau de tout
  l'effectif tant qu'il n'est pas construit, ordonnancement par liste sans optimum.
- Tests : domaine (`dayTimeline.test.ts` : plan servi, blocs réglés exclus, charge des arbitres,
  repos) ; moteur (`engine/commands/dayTimeline.test.ts` : champ `plan`, réglage lu) ; écran
  (`DayRoomView.test.tsx` : sélecteur, tableau des épreuves, alertes, Gantt, charge) ; réglage
  (`DayAlertSettingsSection`).

## Réponses du mainteneur (2026-12-12, avant le code)

1. **Périmètre** : vue Plan de l'onglet Salle (tableau des épreuves, alertes, Gantt par piste,
   recalée en direct). Kiosque, écran public, tablettes et convocations : #2702.
2. **Contrat** : étendre `getDayTimeline`, pas de nouvelle requête.
3. **Arbitres** : charge par arme ; Gantt par arbitre nommé hors de cette version (#2427).
4. **Repos** : réglage du poste (`app_settings`), pas par journée ni par épreuve.

## Alternatives écartées

- Requête `getDayPlan` séparée — deuxième appel du planificateur toutes les 5 s, deuxième outil
  MCP (exception de plus à l'ADR-0022), pour la même estimation.
- Gantt par arbitre nommé — demande d'affecter les arbitres bloc par bloc dans le plan : c'est le
  travail du moteur unique (ADR-0014) et de #2427.
- Repos par journée ou par épreuve — migration (colonne de `event_days`) ou formule à saisir, pour
  un réglage qui change rarement d'une journée à l'autre.
- Bibliothèque de Gantt — dépendance de plus pour une grille horaire simple ; rendu en SVG dessiné par l'écran.
