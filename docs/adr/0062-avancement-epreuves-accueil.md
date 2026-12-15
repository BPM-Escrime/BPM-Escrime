# ADR-0062 — Avancement de chaque épreuve sur sa carte d'accueil : requête de synthèse du contrat

- **Statut** : Acceptée (2026-12-13, validée par le mainteneur ; code livré par la PR #2654 de #2533, mergée le 2026-12-11). Réponses du mainteneur consignées ci-dessous
  _(Amendé le 2026-12-13, validé par le mainteneur avant le code : appel d'un tour suivant, `phase.round` sur `check_in` à partir du tour 2, libellé « Appel, tour N », §1 et §3 — voir « Amendements ».)_
  _(Amendé le 2026-12-15, validé par le mainteneur avant le code : badge « Appel DT » lu par l'écran dans `listDtCalls` / `onDtCalls` (droits de l'ADR-0059), pas dans `listCompetitionProgress` ; pistes affichées — §4 et réponse 4, voir « Amendements ».)_
- **Date** : 2026-12-09
- **Tickets** : #2533 ; liens #2479, #2496, #2474, #2534, #2535. S'appuie sur l'[ADR-0059](0059-appels-dt-multi-poste.md) pour le badge « Appel DT » (§4) _(Amendé le 2026-12-15 : remplace « Dépend de … (partie non décidée ici) »)_

## Contexte

- L'accueil (`src/renderer/components/CompetitionList.tsx`) affiche, par épreuve, le nom, l'arme, la catégorie et le nombre de tireurs. Rien sur l'avancement : le DT doit ouvrir chaque épreuve.
- `listCompetitions` renvoie `CompetitionSchema` : pas de phase, pas de compte de matchs. Ajouter ces champs à `CompetitionSchema` alourdirait une lecture déjà utilisée ailleurs (export, confidentialité, MCP).
- L'état de l'épreuve (poules, tours, tableau, phase) est tenu par le moteur (`getCompetitionState`, [ADR-0017](0017-projections-etat-epreuve.md)). Lire cet état pour chaque épreuve depuis le renderer, à chaque carte, est une lecture lourde : le critère de #2533 l'interdit.
- Un poste client (multi-poste, [ADR-0029](0029-multi-poste-roles-bail.md)) doit voir les mêmes informations : la lecture passe donc par le contrat, pas par l'écran du poste serveur.
- Le calcul « phase en cours » et « matchs saisis / total » est une règle métier : elle ne vit pas dans l'écran ([ADR-0002](0002-couches-et-dependances.md)).

## Décision

### 1. Une requête de synthèse, pas de champs ajoutés à `listCompetitions`

- Nouvelle requête du contrat `listCompetitionProgress` (nommage [ADR-0008](0008-nommage-contrat.md) : requête `list…`), entrée `{}`, permission `competition:read`.
- Sortie : une ligne par épreuve du poste, `{ competitionId, phase, matchesEntered, matchesTotal }` ;
  - `phase` : `{ kind: 'not_started' | 'check_in' | 'pools' | 'tableau' | 'placement' | 'finished', round?, tableauSize? }` (`round` = tour N des poules, et pour `check_in` le tour N ≥ 2 dont c'est l'appel ; `tableauSize` = T32, T16…) _(amendé le 2026-12-13 : remplace « (`round` = tour N des poules, `tableauSize` = T32, T16…) »)_ ;
  - `matchesEntered` / `matchesTotal` : matchs saisis / total de la **phase en cours** ; `null` si la phase n'a pas de matchs.
- `listCompetitions` et `CompetitionSchema` ne changent pas.
- Forme : un seul appel pour toutes les épreuves, calculé par le moteur à partir de l'état projeté de chaque épreuve (`getCompetitionState`, lecture en mémoire quand la révision n'a pas changé). Pas de nouvelle table, pas de migration, pas d'écriture (pas de journal).

### 2. Règle de calcul dans le domaine

- Fonction pure dans `src/shared/domain/progress/` (heure et hasard injectés, ADR-0002) : `phaseOfCompetition(state)` et `phaseMatchCount(state, phase)`.
- Réutilise l'avancement par tour de #2479 (`countRoundProgress`) pour les tableaux. Pour les poules, un match est saisi s'il est réglé comme pour la fin de poule (terminé, ou un tireur retiré : abandon, forfait, exclusion), pour que la barre atteigne 100 % quand la poule est close (amendement, voir « Amendements »).
- Pas de règle dans le moteur ni dans l'écran.

### 3. Affichage

- La carte lit `listCompetitionProgress` une fois par rafraîchissement : toutes les 5 s et au retour sur la fenêtre (amendement, voir « Amendements »). Une seule requête pour toutes les cartes, pas une par carte.
- Libellés en i18n (10 langues), badge et barre de progression annoncés (RGAA : texte, pas seulement couleur).
- Épreuve sans état : « Non commencée ».

### 4. Hors périmètre de cette ADR

- **Badge « Appel DT »** : il ne passe pas par `listCompetitionProgress`. L'écran le tire des appels qu'il suit déjà pour le panneau du DT (`listDtCalls` / `onDtCalls`, [ADR-0059](0059-appels-dt-multi-poste.md) §3), état partagé entre le panneau et les cartes : même droit de saisie (un compte de pointage ou public ne voit pas le badge, ADR-0059 réponse 2), mise à jour en direct, épreuves suivies par l'écran seulement (onglets ouverts, épreuves du jour). La carte affiche « Appel DT » et les numéros de piste concernés, en texte. `listCompetitionProgress` est inchangée. _(Amendé le 2026-12-15, validé par le mainteneur avant le code : remplace « il dépend du registre des appels ([ADR-0059](0059-appels-dt-multi-poste.md), `listDtCalls`), encore **Proposée**. Il sera ajouté par la même requête (`dtCalls: number` par épreuve) une fois l'ADR-0059 acceptée et livrée. Rien n'est codé ici pour le badge. » : un compte dans une requête `competition:read` aurait montré les appels à tout compte, contre l'ADR-0059 §2.)_
- Appel médical (#2535).

## Conséquences

- Un contrat de plus : `listCompetitionProgress` entre dans `docs/API_CONTRACT.md` et dans la référence MCP (`npm run docs:mcp`) ; outil MCP `list_competition_progress` en lecture.
- Tests : domaine (phase par état, compte par phase, « non commencée », tableau sans matchs) ; `contractNaming.test.ts` ; composant (libellés, barre, badge annoncé).
- Coût : une lecture de l'état de chaque épreuve par rafraîchissement, bornée par la révision ; pas de stockage.

## Réponses du mainteneur (reçues le 2026-12-10, avant le code)

1. **Phase en cours** : la première non terminée (poules, puis barrages, puis tableau). Une épreuve en poules avec un tableau déjà préparé affiche les poules.
2. **Barrages et classement inclus** dans le compte « matchs » : les matchs de barrage forment la phase « Classement » ; les matchs des tableaux de classement (consolante) sont décomptés avec la phase « Tableau ».
3. **Requête dédiée** `listCompetitionProgress` : `CompetitionSchema` inchangé.
4. **Badge « Appel DT »** : tiré par l'écran de `listDtCalls` / `onDtCalls`, avec les numéros de piste (§4). _(Amendé le 2026-12-15, réponse du mainteneur : « Écran, droits 0059 » et « Appel DT + pistes » ; remplace « attend l'ADR-0059. Aucun compte provisoire. »)_

## Amendements (revue /adr-check, validés par le mainteneur le 2026-12-10)

- **§2, compte des poules** : règle de fin de poule (match terminé, ou tireur retiré), et non « FINISHED » strict. Sans cela, une poule close avec un retrait resterait à moins de 100 %.
- **§3, rafraîchissement** : interrogation toutes les 5 s et au retour sur la fenêtre, faute de signal global par épreuve sur l'accueil. L'abonnement global au journal (nouvelle souscription du contrat, ADR-0022) reste l'étape suivante.

- **2026-12-13, §1 et §3, appel d'un tour suivant** (validé par le mainteneur le 2026-12-13, avant le code) : une épreuve revenue à l'appel pour son tour 2 (SM11 de la journée CD44 n°2) affichait « Appel » sans tour, comme avant le tour 1. `phase.round` accompagne désormais `check_in` à partir du tour 2 (épreuves individuelles ; pas les équipes), libellé « Appel, tour N » (`competitionList.progress_checkin_round`, 10 langues). Champ déjà optionnel du schéma : contrat inchangé.
- **2026-12-15, §4 et réponse 4, badge « Appel DT »** (validé par le mainteneur le 2026-12-15, avant le code) : l'ADR-0059, livrée (#2534), réserve la lecture des appels au droit de saisie. Le badge vient donc de l'état des appels que l'écran suit déjà, partagé avec le panneau du DT, et non d'un compte ajouté à `listCompetitionProgress`. Il montre les pistes concernées.

## Mise en œuvre (#2533)

- Règle pure : `src/shared/domain/progress/competitionProgress.ts`. Calcul moteur : `src/main/engine/commands/competitionProgress.ts`.
- Lecture : une requête pour toutes les épreuves ; relecture côté accueil toutes les 5 s et au retour sur la fenêtre (pas de signal par épreuve sur l'accueil). Un abonnement global au journal serait l'étape suivante.
- Épreuves par équipes : phase déduite de l'état des équipes ; rencontres de poule et de tableau comptées (réglées : statut « finished »).
- Libellés : clés `competitionList.progress_*` ; phases réutilisant `phases.*`.

## Alternatives écartées

- **Champs `phase` / `matchesEntered` dans `CompetitionSchema`** : alourdit toutes les lectures de l'épreuve, et mélange la fiche et l'avancement.
- **Lecture de `getCompetitionState` par carte** : une requête par épreuve à chaque rendu, interdit par #2533 et coûteux sur un poste client.
- **Calcul dans l'écran** : règle métier hors du domaine, non partagée avec le MCP ni les postes clients.
