# ADR-0084 — Arbitres multiples par poule et par match, avec leur rôle (principal, assistant, vidéo)

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-15) ; amendée le 2026-12-16 (§2 : ordre des sources de la reprise et colonne `matches.referee_id` des matchs de tableau recalée ; §5 : champ de lecture `refereeRoles` ; amende aussi l'ADR-0076 ; validé par le mainteneur le 2026-12-16) ; amendée le 2026-12-16 (§1, §5, §8 : arbitres rattachés à la poule et à la piste, poule dédoublée avec son `P` puis ses `A` sur chaque piste ; §3, §4 : plus de plafond d'arbitres par poule, `maxRefereesPerPool` ni lu ni écrit, au plus un `A` posé par l'affectation automatique par poule ou par piste, compatibilité de `maxRefereesPerMatch` sans valeur écrite ; §5 : `replace` de `tableauRound` ; validé par le mainteneur le 2026-12-16) ; amendée le 2026-12-16 (Conséquences : limites connues de la reprise et des tableaux retirés, validé par le mainteneur le 2026-12-16 ; §9 : tablettes et arène, tous les arbitres joints, validé par le mainteneur le 2026-12-16) ; amendée le 2026-12-24 (§5 : matchs verrouillés `lockedMatchIds`, `replace` limité aux poules à jouer, consolations et consolante dans `tableauRound`, sortie `shortages` ; validé par le mainteneur le 2026-12-24)
- **Date** : 2026-12-15
- **Tickets** : #2428 (suite de #1959, étape 4), #1957 (rôle `V` du XML FIE) ; amende l'[ADR-0014](0014-affectation-arbitres-moteur-unique.md) (`assignMatches`, `assignReferee`, `assignReferees`) et l'[ADR-0053](0053-arbitres-preparation-des-poules.md) (arbitres de la composition), et l'[ADR-0076](0076-export-xml-profils-ffe-fie.md) §2 (« octet pour octet » sauf rôles des arbitres), amendements écrits avec le lot de code ; _(Amendé le 2026-12-16 : remplace « et l'ADR-0053 (arbitres de la composition), amendements écrits avec le lot de code ; ».)_ s'appuie sur [ADR-0002](0002-couches-et-dependances.md), [ADR-0008](0008-nommage-contrat.md), [ADR-0009](0009-codes-erreur.md), [ADR-0011](0011-migrations-schema-3-0.md), [ADR-0076](0076-export-xml-profils-ffe-fie.md)

## Contexte

- Les arbitres d'une rencontre sont rangés de trois façons, sans rôle :
  - une poule : liste ordonnée en JSON, `pools.referee_ids` (migration 16), le premier étant le principal, plus `pools.referee_id` ;
  - un match de poule : son principal seul, `matches.referee_id` ;
  - un match de tableau : son principal en base (`matches.referee_id`) ; les autres (`TableauMatch.referees`, mode expert, #908) vivent seulement dans l'état de session JSON, et `assignMatches` ne les écrit pas.
- Le nombre d'arbitres se règle par deux réglages d'expert, `maxRefereesPerPool` et `maxRefereesPerMatch`, qui ne disent pas le rôle.
- Le XML (ADR-0076) déduit le rôle de la position : premier `P`, suivants `A` ; le rôle `V` (vidéo) du schéma FIE (`RoleArbitre` : `P`, `A`, `V`) ne s'écrit jamais.
- Le moteur d'affectation (ADR-0014) ne pose qu'un arbitre par créneau, en une passe ; le tableau n'a pas de commande d'affectation (`scope: 'tableauRound'` prévu par l'ADR-0014, non livré) : l'écran appelle le domaine et écrit par `assignMatches`.

## Décision

1. **Rôle** : `RefereeRole = 'P' | 'A' | 'V'` (principal, assistant ou deuxième arbitre, vidéo), les codes du schéma FIE.
   - une rencontre (poule ou match) a au plus un `P` par piste, au plus un `V`, des `A` dans l'ordre ;
   - un arbitre n'a qu'un rôle sur une rencontre ;
   - une poule porte `P` et `A`, jamais `V` ; un match de tableau porte `P`, `A` et `V` ;
   - un match de poule reprend les arbitres de sa poule, sauf affectation propre au match (tablette « changer d'arbitre ») ;
   - **les arbitres sont rattachés à la poule et à la piste** ; une poule a 1, 2, 3 arbitres ou plus, sans plafond : dans l'ordre de sélection, le premier est `P`, les suivants `A` (position) ; _(Ajouté le 2026-12-16.)_
   - **poule dédoublée** ([ADR-0074](0074-poule-dedoublee.md) §5, amendée le 2026-12-16) : sur chaque piste (`strip` = rang de la piste dans la poule, 0 à N − 1), son `P` puis ses `A` dans l'ordre, propagés aux matchs de sa série ; au plus un `P` par piste ; un arbitre sur une seule piste (un rôle par rencontre) ; jamais de `V`. Un match de la série i reprend le `P` et les `A` de la piste i. Ce n'est donc pas « deux `P` pour une rencontre » : la rencontre arbitrée est le couple poule et piste. _(Amendé le 2026-12-16 : remplace « **poule dédoublée** (ADR-0074 §5, inchangée) : N principaux, un par piste, chacun `P` de sa piste (`strip` = rang de la piste dans la poule, 0 à N − 1), propagé aux matchs de sa série ; ni `A` ni `V`. Un match de la série i reprend le `P` de la piste i. ».)_
2. **Table dédiée** `referee_assignments` (migration 61, citant cette ADR, ADR-0011) :
   - colonnes : `competition_id`, `target_kind` (`pool` | `match`), `target_id` (`pools.id`, ou `matches.id`, de la forme `${competitionId}-${matchId}` pour un match de tableau), `referee_id`, `role` (`P` | `A` | `V`, `CHECK`), `strip` (rang de la piste dans une poule dédoublée, 0 sinon), `position` (ordre des `A`) ;
   - clé primaire (`target_kind`, `target_id`, `referee_id`) : jamais deux rôles pour un arbitre sur une rencontre, ni deux pistes d'une même poule dédoublée (elles jouent en même temps) ;
   - index uniques partiels : un seul `P` par rencontre et par piste (`target_kind`, `target_id`, `strip`), un seul `V` par rencontre ;
   - la migration reprend, dans l'ordre : les poules de l'état de session, puis `pools.referee_ids` des poules restantes (premier `P`, suivants `A` ; poule dédoublée : un `P` par piste, dans l'ordre des pistes, ADR-0074 §5) ; un match de poule n'a de ligne que pour une affectation propre (arbitre différent du `P` de sa poule ou de sa piste), en `P` ; le `P` d'un match de tableau est pris dans l'état de session, ses arbitres secondaires en `A`, dans l'ordre ; pour les matchs de tableau repris, `matches.referee_id` est recalé sur le `P` de la table (NULL sinon) ; _(Amendé le 2026-12-16 : remplace « la migration reprend `pools.referee_ids` (premier `P`, suivants `A` ; poule dédoublée : un `P` par piste, dans l'ordre des pistes, ADR-0074 §5), `matches.referee_id` (`P`) et les arbitres secondaires des matchs de tableau de l'état de session (`A`, dans l'ordre) ; ».)_
   - la table est la **source unique** des arbitres d'une rencontre. `pools.referee_id` et `matches.referee_id` restent le principal, écrits dans la même transaction par le même dépôt, pour les requêtes existantes (statistiques, matchs d'un arbitre) ; `pools.referee_ids` n'est plus écrit ; l'état de session ne porte plus d'arbitres secondaires.
3. **Domaine** (`src/shared/domain/referees`, pur, ADR-0002) :
   - `refereeRoles` : règles du point 1, contrôle d'une liste d'arbitres d'une rencontre ;
   - seconde passe du moteur unique (ADR-0014) : après les principaux, une passe par rôle (`A`, puis `V`) avec les arbitres restants, mêmes règles (arme, disponibilité, neutralité, plafond `maxMatchesPerDay`, équilibrage) ;
   - simultanéité : un arbitre posé sur un créneau, dans n'importe quel rôle, est occupé pour toutes les passes de ce créneau ;
   - l'affectation automatique pose au plus un `A` par poule, et par piste d'une poule dédoublée (N créneaux principaux, ADR-0014, ADR-0074 §5), si le réglage du point 4 le demande ; jamais de `V` en poule ; au-delà, les arbitres s'ajoutent à la main. _(Amendé le 2026-12-16 : remplace « poule dédoublée : N créneaux principaux (ADR-0014, ADR-0074 §5), pas de passe `A` ni `V`, même si le réglage du point 4 demande un assistant en poules. ».)_
4. **Réglage par épreuve** `settings.refereeing.roles` (JSON existant, sans migration, ADR-0014) :
   - `assistant: { pools: boolean, fromRound: number | null }` : assistant en poules, et dans le tableau à partir du tour `fromRound` (taille du tableau : 64, 32… ; 8 = quarts ; `null` : jamais) ;
   - `video: { fromRound: number | null }` : arbitre vidéo à partir du tour `fromRound` ;
   - absent : ni assistant ni vidéo ;
   - il remplace `maxRefereesPerPool` et `maxRefereesPerMatch`, plus écrits, retirés de l'écran. `maxRefereesPerPool` n'est plus lu : une poule n'a plus de plafond d'arbitres. `maxRefereesPerMatch` est relu en compatibilité (`≥ 2` : assistant dans tout le tableau) tant que `assistant.fromRound` est absent du réglage enregistré (`null` : jamais) ; la lecture rend alors `fromRound: 'all'`, valeur jamais écrite en base : la fusion d'un réglage partiel n'écrit que les champs fournis. _(Amendé le 2026-12-16 : remplace « il remplace `maxRefereesPerPool` et `maxRefereesPerMatch` : relus en compatibilité (`≥ 2` : assistant en poules, ou dans tout le tableau), plus écrits, retirés de l'écran. ».)_
5. **Contrat** (ADR-0008) :
   - `assignMatches` : `pools[].referees` (`[{ refereeId, role, strip }]`, `strip` : rang de la piste d'une poule dédoublée) et `matches[].referees` (`[{ refereeId, role }]`) : liste complète de la rencontre, qui remplace la précédente ; `pools[].refereeIds` et `matches[].refereeId` restent acceptés (principal en tête, suivants `A` ; poule dédoublée : un principal par piste) ; la composition de `generatePools` accepte les mêmes `referees` ; _(Amendé le 2026-12-16 : remplace « `assignMatches` : `pools[].referees` et `matches[].referees` : `[{ refereeId, role }]`, liste complète de la rencontre, qui remplace la précédente ; `pools[].refereeIds` et `matches[].refereeId` restent acceptés (principal en tête, suivants `A`) ; ».)_
   - `assignReferee` gagne `role` (`P` par défaut : remplace le principal ; `A` ou `V` : ajoute l'arbitre dans ce rôle, ou l'y déplace) ; poule dédoublée : `strip` (ADR-0074 §5) désigne la piste, `role` `P` ou `A` sur cette piste, `V` refusé (`invalid_input`), arbitre d'une autre piste refusé (`referee_already_assigned`) ; _(Amendé le 2026-12-16 : remplace « poule dédoublée : `strip` (ADR-0074 §5) désigne la piste, `role` autre que `P` refusé (`invalid_input`) ; ».)_
   - `assignReferees` gagne `scope: 'tableauRound'` et `round` (prévus par l'ADR-0014, livrés ici) et pose les rôles selon le réglage du point 4 ; sans `replace`, seuls les matchs sans arbitre sont affectés : un match qui a déjà son `P` n'est pas complété d'un `A` ou d'un `V` ; avec `replace`, un match sans `P` trouvé perd ses anciens arbitres (table, colonne et état de session vidés dans la même transaction), qui ne restent jamais sur deux rencontres simultanées ; _(Amendé le 2026-12-16 : remplace « `assignReferees` gagne `scope: 'tableauRound'` et `round` (prévus par l'ADR-0014, livrés ici) et pose les rôles selon le réglage du point 4 ; ».)_
   - les lectures : `getCompetitionState` rend `refereeRoles: [{ referee, role, strip }]` par poule, par match de poule et par match de tableau, `referee` (principal) et `referees` (les principaux, puis les assistants) restant pour la compatibilité ; `listRefereeMatches` rend `referees: [{ refereeId, refereeName, role }]`. _(Amendé le 2026-12-16 : remplace « les lectures (état de l'épreuve, `listRefereeMatches`) rendent `referees: [{ referee, role }]` par rencontre, `referee` (principal) restant présent. ».)_
   - **matchs verrouillés** (choisis à la main à l'écran) : `assignReferees` reçoit `lockedMatchIds` ; un match verrouillé garde ses arbitres, tous rôles ; _(Ajouté le 2026-12-24.)_
     - tableau : il n'est pas réaffecté, ses arbitres sont occupés sur le tour ;
     - poule : son principal devient celui de la poule (ou de la piste) ; ses arbitres ne sont posés sur aucune autre poule, et restent candidats pour la leur ;
   - poules : `replace: true` ne réaffecte que les poules ayant un match à jouer ; _(Ajouté le 2026-12-24.)_
   - `scope: 'tableauRound'` : un tour comprend les matchs du tableau, des tableaux de classement (consolations) et de la consolante de même taille de tour ; _(Ajouté le 2026-12-24.)_
   - la sortie porte `shortages` : groupes de créneaux en manque de principaux (`slots` : tous les créneaux du groupe), nombre d'arbitres manquants, arbitres compatibles et arbitres écartés par la neutralité (identifiants), pour le rapport de l'écran. _(Ajouté le 2026-12-24.)_
6. **Conflits** :
   - deux rôles pour un arbitre sur une même rencontre, deux `P` sur une même piste ou deux `V` : refusés partout, nouveau code `referee_already_assigned` (catalogue, ADR-0009 ; distinct de `referee_busy`, qui désigne un autre créneau) ;
   - matchs simultanés : jamais posés par l'affectation automatique ; à la main (écran, tablette), avertissement non bloquant (`conflicts`), comme aujourd'hui.
7. **Journal** : inchangé, les arbitres restent hors du journal ([ADR-0053](0053-arbitres-preparation-des-poules.md)) jusqu'à `RefereeAssigned`.
8. **Export XML** (ADR-0076) : le rôle écrit est le rôle enregistré (`P`, `A`, `V`), dans l'ordre `P`, `A`…, `V` ; un match de poule sans arbitre propre reprend ceux de sa poule (poule dédoublée : le `P` et les `A` de sa piste) ; la `<Poule>` d'une poule dédoublée liste ses N `P`, dans l'ordre des pistes, puis ses `A` (le schéma FIE ne limite pas le nombre de `P`). _(Amendé le 2026-12-16 : remplace « (poule dédoublée : le `P` de sa piste) ; la `<Poule>` d'une poule dédoublée liste ses N arbitres en `P`, dans l'ordre des pistes (le schéma FIE ne limite pas le nombre de `P`). ».)_
9. **Écran** : modale d'arbitres de tableau et `RefereeManager` : un choix de rôle par arbitre ; modale d'arbitres de poule : le rôle vient de l'ordre de sélection (point 1), sans choix par arbitre ; réglage des rôles dans les propriétés de l'épreuve. Tablettes et écran d'arène affichent tous les arbitres d'un match, joints par « / » : le principal d'abord, puis les `A` dans l'ordre, puis le `V` ; aucun rôle n'est affiché. Pour un match de poule, ce sont les arbitres de la poule ou de sa piste, ou l'affectation propre du match. _(Amendé le 2026-12-16 : remplace « **Écran** : modales d'arbitres de poule et de tableau, `RefereeManager` : un choix de rôle par arbitre ; réglage des rôles dans les propriétés de l'épreuve. Tablettes et écran d'arène affichent le principal, comme aujourd'hui. ».)_

## Conséquences

- Le rôle est enregistré et relu après redémarrage ; un arbitre n'a jamais deux rôles sur une même rencontre ; l'affectation automatique ne pose jamais un arbitre sur deux matchs simultanés.
- L'export XML porte `V` (FIE 3.3) et le vrai rôle de chaque arbitre, sauf limites connues ci-dessous. _(Amendé le 2026-12-16 : remplace « L'export XML porte `V` (FIE 3.3) et le vrai rôle de chaque arbitre. ».)_
- Les arbitres secondaires d'un match de tableau survivent au rechargement et passent par le moteur (aujourd'hui perdus hors de l'état de session).
- Coût :
  - migration 61 et dépôt `refereeAssignmentRepo` ; `poolRepo` et `matchRepo` délèguent ;
  - commande `assignReferees` étendue au tableau, seconde passe du domaine ;
  - écrans d'arbitres et propriétés de l'épreuve, libellés dans les 10 langues, `docs/I18N.md` ;
  - `docs/ARBITRAGE.md`, `docs/API_CONTRACT.md`, `docs/MCP.md` (`npm run docs:mcp`) ;
  - amendements de l'ADR-0014 (contrat, `scope: 'tableauRound'` livré) et de l'ADR-0053 (arbitres de la composition : `referees` avec rôle), écrits avec le lot de code.
- Lots :
  - **A** : table, migration, dépôt, lecture et écriture par `assignMatches` / `assignReferee`, XML ;
  - **B** : réglage des rôles, seconde passe du moteur, `assignReferees` sur le tableau ;
  - **C** : écrans.
- Interdit : déduire un rôle de la position hors de la migration et de la compatibilité d'entrée du contrat.
- Limites connues _(ajouté le 2026-12-16)_ :
  - un tableau tiré après une étape close reprend ses identifiants de match : son retrait laisse cette étape sans arbitre au XML (jamais ceux d'un autre tableau) ;
  - la reprise de la migration 61 donne priorité au tableau en cours, puis à l'étape la plus récente.

## Alternatives écartées

- **Colonnes JSON** (`matches.referees_json`, rôles dans `pools.referee_ids`) : moins de changements, mais l'unicité (un rôle par arbitre, un seul `P`) et les statistiques par rôle se contrôleraient en code, pas en SQL.
- **Rôles sur le tableau seulement** : les poules garderaient une liste sans rôle, et deux règles cohabiteraient.
- **Tout refuser à la main, matchs simultanés compris** : bloquerait le DT qui dépanne en salle ; l'avertissement de l'ADR-0014 suffit.
- **Rôles en plus des `max…`** : deux réglages qui se recouvrent.
