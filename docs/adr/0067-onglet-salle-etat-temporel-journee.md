# ADR-0067 — Onglet « Salle » : état temporel des épreuves d'une journée, requête `getDayTimeline`, pastille rouge « blocage »

- **Statut** : Acceptée (merge de la PR #2709 de #2706, 2026-12-11). Principes validés par le mainteneur le 2026-12-11 (réponses ci-dessous), avant le code. _(Amendé le 2026-12-12, validé par le mainteneur après un premier contrôle ADR de #2701, avant tout push : nom court d'un tireur ou d'un arbitre dans deux alertes du plan, §2 ; une ou deux passes du planificateur par lecture, Conséquences — [ADR-0071](0071-tireur-deux-epreuves-arbitre-qui-tire.md).)_ _(Amendé le 2026-12-12, validé par le mainteneur avant le code de #2714 : poule commencée sur plusieurs pistes, §3 — [ADR-0074](0074-poule-dedoublee.md) §6.)_ _(Amendé le 2026-12-13, validé par le mainteneur avant le code : formule sans tableau, dernier tour de poules réglé = épreuve terminée, pas de `phase_settled` sans suite, §4 — voir « Amendements ».)_ _(Amendé le 2026-12-14, annoncé par l'[ADR-0079](0079-plan-publie-journee.md) §8 acceptée par le mainteneur, écrit avec le code de #2702 : plan publié dans la sortie et tables lues, §2 ; pastilles orange et bleue, §4 ; fenêtre détachée, §6 — voir « Amendements ».)_ _(Amendé le 2026-12-24, validé par le mainteneur avant le code : sortie et données personnelles, §2 — [ADR-0111](0111-vue-ressources-salle.md).)_ ; amendée le 2026-12-25 par l'[ADR-0119](0119-epreuve-sur-plusieurs-journees.md) (§3, §4 et Conséquences : épreuve répartie sur des journées ; validé par le mainteneur le 2026-12-25 (« Valider et merger », PR #3018), à effet avec le lot qui la livre)
- **Date** : 2026-12-11
- **Tickets** : #2706 (première version) ; suite de #2699 ; réunit #1958, #2474, #2498, #2533 ;
  l'orange dépend de #2702 (plan publié). Amende l'[ADR-0061](0061-fenetres-competition-detachees.md)

## Contexte

- La journée se pilote depuis la fenêtre modale Journées (`EventDayModal`), chaque épreuve depuis
  son écran. Les pistes, les arbitres et l'horloge sont communs à la salle : aucun écran ne montre
  toutes les épreuves du jour, leur avancement et leur fin estimée.
- L'avancement par épreuve existe (`listCompetitionProgress`, [ADR-0062](0062-avancement-epreuves-accueil.md)).
  La fin estimée n'existe que pour la phase en cours, sur le serveur distant, séance ouverte
  (`computePhaseEta`). Le planificateur de journée (`planDay`, `shared/domain/planning/dayPlanner.ts`,
  #1958) est écrit et testé, mais branché nulle part.
- Le DT veut une alerte quand des tireurs attendent sans que rien ne se joue, pas quand une épreuve
  a du retard sur un horaire que personne n'a publié.

## Décision

### 1. Un onglet « Salle » par journée

- Onglet de la barre d'onglets de l'application, comme l'onglet Club, titré « Salle · <nom de la
  journée> ». Ouvert depuis l'accueil (en-tête de groupe d'une journée, #2699) et depuis la fenêtre
  Journées (bouton par journée). Un seul onglet Salle à la fois : en ouvrir un autre le remplace.
- Première version : la **vue simple**. Une ligne par épreuve rattachée : titre, arme, phase,
  avancement de la phase, horaire annoncé (début), fin estimée, pastille. Un clic ouvre l'épreuve.
  Les vues Maintenant, Plan, Ressources et Week-end viendront par la même requête.
- L'onglet **complète** la fenêtre Journées : création, modification, arbitres et suivi actuel y
  restent. Le suivi de la fenêtre sera retiré une fois l'onglet validé (réponse 3).
- Les journées seulement : la journée implicite d'une épreuve seule est hors de cette version.

### 2. Une requête du contrat : `getDayTimeline`

- Requête `getDayTimeline({ dayId })` (nommage [ADR-0008](0008-nommage-contrat.md)), permission
  `station:admin` comme les autres lectures de la journée (`getDayStripBoard`). Journée
  inconnue : `event_day_not_found`.
- Outil MCP `get_day_timeline` en lecture : troisième exception à la règle « `station:admin`,
  pas d'outil MCP » de l'[ADR-0022](0022-fonctions-du-poste-contrat.md), après l'ADR-0033 et
  l'[ADR-0035](0035-durees-de-match-mcp.md). Ni secret, ni effet externe ; il sert l'état de la
  salle à l'agent (#1880). Données personnelles : le nom court
  (« T. Roux ») d'un tireur inscrit dans deux épreuves ou d'un arbitre qui tire dans les alertes du
  plan, et le nom court et le club des arbitres de la journée dans `resources` (l'agent local lit
  déjà les tireurs par `list_fencers`) ; ni licence, ni nom complet ; sinon titres d'épreuves,
  heures, numéros de piste. _(Amendé le 2026-12-12,
  [ADR-0071](0071-tireur-deux-epreuves-arbitre-qui-tire.md) §5 : remplace « Ni secret, ni donnée
  personnelle (titres d'épreuves, heures, numéros de piste), ni effet externe ; il sert l'état de
  la salle à l'agent (#1880). ».)_ _(Amendé le 2026-12-24,
  [ADR-0111](0111-vue-ressources-salle.md) §2 : remplace « seulement le nom court (« T. Roux »)
  d'un tireur inscrit dans deux épreuves ou d'un arbitre qui tire, dans les alertes du plan ».)_
  Liste des exceptions tenue par `wsLocalRefusal.test.ts`.
- Sortie : `{ day: { id, name, date }, now, blockedAlert, blockedMinutes, competitions[] }` ; par
  épreuve : identité (titre, arme, sexe, catégorie), `phase`, `matchesEntered`, `matchesTotal`
  (règle de l'ADR-0062), `announcedStart` (horaire `schedule` : début, sinon scratch, sinon appel ;
  `"HH:MM"` ou null), `estimatedEnd` (horodatage ISO ou null), `status`, `blocks[]`.
  _(Amendé le 2026-12-24, [ADR-0111](0111-vue-ressources-salle.md) : la sortie gagne `day.venueId`
  et `resources`.)_
  _(Amendé le 2026-12-14, [ADR-0079](0079-plan-publie-journee.md) §8 :)_ la sortie gagne
  `publishedVersion` (version du plan publié, null sans plan) ; par épreuve, après
  `estimatedEnd`, `announcedEnd` (ISO ou null) et `lateMinutes` (entier ou null) du plan publié.
- `getDayTimeline` n'écrit rien et n'a ni journal, ni table, ni migration propres ; il lit le plan
  publié et les blocs déplacés de l'[ADR-0079](0079-plan-publie-journee.md) (ses opérations et sa
  migration 60). _(Amendé le 2026-12-14, validé par le mainteneur après le contrôle ADR du lot 1
  de #2702 : remplace « Pas d'écriture, pas de journal, pas de table, pas de migration. ».)_
  Lecture relue par l'onglet
  toutes les 5 s et au retour sur la fenêtre, comme l'accueil (ADR-0062, amendement §3).

### 3. Fin estimée : planificateur de journée recalé (réponse 1)

- Le moteur construit l'entrée de `planDay` pour toutes les épreuves de la journée : pistes de la
  journée et leurs réservations (#1878), arbitres de la journée par arme, durées de référence du
  poste (#1965), heure courante.
- Recalage en direct sur l'état projeté de chaque épreuve : blocs terminés figés dans le passé
  (fin = dernière activité de l'épreuve, la plus récente du journal et de la session), blocs à
  venir placés par le planificateur, jamais avant maintenant. Blocs commencés figés à partir de
  maintenant : poule commencée jusqu'à maintenant + ⌈matchs restants ÷ pistes de la poule⌉ ×
  durée unitaire, sur ses pistes (poule dédoublée, [ADR-0074](0074-poule-dedoublee.md) §6 ;
  _amendé le 2026-12-12 : remplace « poule commencée jusqu'à maintenant + matchs restants × durée
  unitaire, sur sa piste »_) ;
  tour de tableau commencé jusqu'à maintenant + ⌈restants ÷ min(restants, pistes de la journée)⌉ ×
  durée unitaire (les matchs restants se répartissent sur les pistes).
- Poules réelles dès qu'elles sont tirées : leurs tailles alimentent le planificateur ; leur piste
  ne fige que les poules commencées. Sinon tailles de la formule (`poolSizeMax`, défaut 7) sur
  l'effectif (pointés s'il y en a au moins deux, sinon inscrits hors forfaits, exclus, abandons).
- `estimatedEnd` = fin du dernier bloc de l'épreuve. Null : épreuve terminée, épreuve par équipes
  (le planificateur ne modélise pas les relais), épreuve sans tireur. _(Amendé le 2026-12-25, [ADR-0119](0119-epreuve-sur-plusieurs-journees.md) §4 : épreuve répartie : fin du dernier bloc de la dernière journée ; retard et pastilles se comptent sur elle.)_
- Règles dans le domaine (`shared/domain/dayTimeline`, ADR-0002) : construction de l'entrée du
  planificateur à partir de faits lus par le moteur. Le moteur lit, le domaine décide.

### 4. Pastilles : rouge = blocage, gris = sans horaire (réponse 2)

- `status` : `finished` (épreuve terminée), `blocked` (rouge), `unscheduled` (gris, « Sans
  horaire » : aucune fin annoncée, pas de jugement). Épreuve terminée : phase « finished »,
  tableau entièrement réglé, ou dernier tour de poules entièrement réglé d'une formule sans suite
  (ni tableau, ni quête, ni scission ; fin de la formule lue dans la formule v2, sinon dans les
  réglages effectifs). _(Amendé le 2026-12-13, voir « Amendements ».)_ **Jamais de vert par défaut.** Avec un plan
  publié (ADR-0079) : `late` (orange, fin estimée − fin annoncée ≥ `dayLateMinutes`, réglage du
  poste, défaut 15 min) ; `on_time` (bleu, « À l'heure » : écart sous le seuil). Le rouge passe
  avant l'orange ; sans plan publié, `unscheduled`. _(Amendé le 2026-12-14,
  [ADR-0079](0079-plan-publie-journee.md) §8 : remplace « `late` (orange, fin estimée − fin
  annoncée ≥ seuil) est réservé au plan publié (#2702) : non produit ici. ».)_
- Rouge quand au moins un signal dure depuis le seuil :
  - `phase_settled` : tous les matchs de la phase en cours sont réglés, la phase suivante n'est pas
    lancée ; durée comptée depuis la dernière activité de l'épreuve (dernier événement du journal
    ou dernière écriture de l'état de session, la plus récente). Jamais quand la formule n'a pas
    de phase suivante (dernier tour de poules sans suite) _(amendé le 2026-12-13)_ ; _(Amendé le 2026-12-25, [ADR-0119](0119-epreuve-sur-plusieurs-journees.md) §9 : ni quand le tour suivant est prévu sur une journée ultérieure.)_
  - `strip_idle` (saisie distante) : une piste de la journée est libre alors qu'elle peut recevoir
    du travail en attente de l'épreuve (propositions de `getDayStripBoard`) ;
  - `match_waiting` (saisie distante) : un match est chargé sur une piste de l'épreuve (statut
    « prêt ») sans qu'aucune touche ne soit saisie.
- Pour `strip_idle` et `match_waiting`, la durée part de la **première observation** par le moteur
  (mémoire du processus, perdue au redémarrage) : ni table, ni horodatage ajouté au serveur
  distant. Une observation tardive retarde l'alerte, elle n'en crée jamais une fausse.
- Le registre des appels DT ([ADR-0059](0059-appels-dt-multi-poste.md), Proposée) n'entre pas dans
  cette version.
- Affichage : pastille avec icône **et** texte (RGAA), motif du blocage en toutes lettres
  (« Phase terminée depuis 18 min », « Piste 4 libre, poule en attente »).

### 5. Réglages du poste (réponse 4)

- `dayBlockedAlert` (booléen, défaut vrai) et `dayBlockedMinutes` (entier 1–120, défaut 10), dans
  les réglages du poste (`app_settings`, Paramètres), pas dans l'épreuve.
- Multi-poste ([ADR-0029](0029-multi-poste-roles-bail.md)) : les seuils sont dans la base
  (`app_settings`), pas dans un fichier du poste. La requête, réservée au poste qui tient la base
  (`station:admin`, jamais sur le réseau, ADR-0022), les y lit.
- Alerte éteinte : aucun `blocked`, les motifs ne sont pas calculés.

### 6. Amendement de l'ADR-0061 : la fenêtre d'une journée se détache

- Bouton « Détacher » de l'onglet Salle : `window.open` sur `…#detached-day=<id>`. Nouvelle clé,
  `#detached=<id>` des épreuves inchangé. Même motif d'identifiant, mêmes contrôles du main
  (`setWindowOpenHandler` : page de l'application, depuis la fenêtre principale seulement).
- La fenêtre n'affiche que l'onglet Salle de cette journée, avec le bandeau « Rattacher à la
  fenêtre principale ». Ouvrir une épreuve depuis la fenêtre détachée l'ouvre dans la principale
  (`bpm:open-competition`, déjà prévu).
- Rattacher : message `bpm:attach-day` (émetteur vérifié : la fenêtre ouverte par la principale).
  Fermer la fenêtre : l'onglet Salle n'est pas rouvert (déplacements et publications sont
  enregistrés aussitôt : rien à confirmer). _(Amendé le 2026-12-14,
  [ADR-0079](0079-plan-publie-journee.md) §8 : remplace « l'onglet Salle n'est pas rouvert
  (lecture seule, rien à confirmer) ».)_
  Fermetures commandées par la principale (rechargée, fermée) : message `bpm:close-day-window`
  (émetteur vérifié : `window.opener`), pendant de `bpm:close-window` des épreuves.
- Une fenêtre Salle à la fois ; ouvrir la journée déjà détachée met sa fenêtre au premier plan.
- Place mémorisée par journée dans `detached-windows.json` (clé `day:<id>`), mêmes règles
  d'écran débranché. Toujours aucun canal IPC, aucune opération du contrat.

## Conséquences

- Un contrat de plus (`docs/API_CONTRACT.md`, référence MCP) ; deux réglages du poste.
- Le planificateur devient la seule estimation de la journée : la future vue Plan (#1958) et
  l'orange (#2702) le réutilisent.
- Coût : un planificateur par lecture (toutes les 5 s, onglet ouvert), deux passes quand un
  arbitre de la journée tire (un seul résultat servi), sur les épreuves d'une journée ; état
  projeté lu en mémoire quand la révision n'a pas changé. _(Amendé le 2026-12-12, [ADR-0071](0071-tireur-deux-epreuves-arbitre-qui-tire.md) §4 :
  remplace « Coût : un planificateur par lecture (toutes les 5 s, onglet ouvert), sur les
  épreuves d'une journée ».)_ _(Amendé le 2026-12-25, [ADR-0119](0119-epreuve-sur-plusieurs-journees.md) §4, validé par le mainteneur le 2026-12-25 (PR #3018) : un calcul par date concernée ; une journée qui porte une épreuve répartie en demande donc plusieurs.)_
- Estimation approchée : un seul tour de poules modélisé, tableau de tout l'effectif tant qu'il
  n'est pas construit, durées de référence (pas de mesure par match).
- Tests : domaine (`dayTimeline.test.ts` : entrée du planificateur, signaux, seuils, statut) ;
  moteur (`engine/commands/dayTimeline.test.ts`) ; `contractNaming.test.ts` ; détachement
  (`detachedCompetition.test.ts`, `mainWindow.detached.test.ts`, `useDayRoomTab.test.ts`) ;
  écran (`DayRoomView.test.tsx`, `CompetitionList.test.tsx`).

## Mise en œuvre (#2706)

- Règles pures : `src/shared/domain/dayTimeline/dayTimeline.ts` (`plannerInputOf`,
  `estimatedEnds`, `blockSignals`, `timelineStatus`, `trackFirstSeen`) ; `unitMs` exporté par
  `dayPlanner.ts`.
- Lecture : `src/main/engine/commands/dayTimeline.ts` ; dernière activité par
  `eventLog.getLastEventAt` et `getSessionUpdatedAt` ; arènes par le port `dayStrips.arenas`.
- Écran : `src/features/dayRoom/` (vue, relecture 5 s), `useDayRoomTab` (onglet, détachement),
  `DetachedDayApp` (fenêtre détachée), `DayAlertSettingsSection` (Paramètres → Salles).

## Amendements

- **2026-12-13, §4 — formule sans tableau** (validé par le mainteneur le 2026-12-13, avant le
  code) : une épreuve à deux tours de poules sans tableau (FM9 de la journée CD44 n°2) restait
  « Bloquée — Phase terminée, suite non lancée » une fois son dernier tour joué, faute de phase
  suivante : le moteur ne passe en Résultats qu'à la fin d'un tableau. Le dernier tour de poules
  réglé d'une formule sans suite vaut désormais épreuve terminée (`isCompetitionDone`,
  `formulaEndOf`), et `phase_settled` n'est plus produit quand rien ne suit (`blockSignals`,
  `isLastPhaseSettled`). Les barrages (phase « placement ») gardent le signal : leur suite se
  décide à l'écran.
- **2026-12-14, §2, §4, §6 — plan publié** (annoncé par l'[ADR-0079](0079-plan-publie-journee.md)
  §8, acceptée par le mainteneur le 2026-12-14 ; écrit avec le code de #2702) : la sortie sert la
  version publiée, la fin annoncée et le retard de chaque épreuve ; l'orange (`late`) et le bleu
  (`on_time`) ne sont produits qu'avec un plan publié, au seuil `dayLateMinutes` ; la fenêtre
  détachée n'est plus en lecture seule, mais tout y est enregistré aussitôt. Précision du §2
  validée par le mainteneur après le contrôle ADR du lot 1 : `getDayTimeline` reste sans
  écriture, journal, table ni migration propres, et lit les tables de l'ADR-0079.

## Réponses du mainteneur (2026-12-11, avant le code)

1. **Fin estimée** : planificateur de journée recalé (pistes et arbitres partagés, blocs commencés
   figés), même modèle que la future vue Plan.
2. **Rouge première version** : phase finie non enchaînée, piste libre avec du travail en attente,
   match appelé non commencé. Pas « aucune saisie depuis le seuil » (faux positifs en saisie
   papier), pas d'appel DT (ADR-0059 non acceptée).
3. **Fenêtre Journées** : l'onglet la complète le temps d'une version.
4. **Principes validés** : `#detached-day=<id>`, requête `getDayTimeline`, règles dans
   `src/shared/domain`, seuils dans `app_settings` (communs aux postes d'une même base).

## Alternatives écartées

- **Estimation par épreuve** (matchs restants × durée ÷ pistes de l'épreuve) — trop optimiste
  quand les épreuves se partagent les pistes.
- **Fin de la phase en cours seule** (`computePhaseEta`) — pas de fin d'épreuve, rien sans
  saisie distante.
- **Second seuil de retard pour le rouge** — un retard qui se résorbe n'est pas une urgence ; une
  phase finie et non enchaînée en est une.
- **Horodatage des statuts d'arène dans le serveur distant** — touche toutes les transitions de
  l'arène ; la première observation suffit à une alerte qui ne doit jamais être fausse.
- **Seuils propres à chaque poste (stockage local)** — deux postes de la même salle verraient deux
  rouges différents.
- **`#detached=day:<id>`** — mélange deux sortes d'identifiants sous une clé ; une clé distincte
  garde le contrôle des épreuves intact.
