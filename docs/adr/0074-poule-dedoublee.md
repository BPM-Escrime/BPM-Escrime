# ADR-0074 — Poule dédoublée : une poule tirée sur N pistes à la fois, en séries parallèles, sans migration

- **Statut** : Acceptée (2026-12-13, validée par le mainteneur après relecture ; lot 1 de #2714,
  PR #2717). Principes validés par le mainteneur le 2026-12-12 (réponses ci-dessous), avant le
  code
  _(Amendé le 2026-12-14, validé par le mainteneur avant le code du lot 2 : précisions du §8 —
  tireur « en piste », arène en attente, déplacement sur N pistes, pistes déduites des matchs,
  créneau OPP2 par série.)_ ; amendée le 2026-12-16 (§5 : `P` puis `A` par piste, sans plafond,
  ADR-0084 §1, validé par le mainteneur le 2026-12-16)
- **Date** : 2026-12-12
- **Tickets** : #2714 ; touche l'[ADR-0014](0014-affectation-arbitres-moteur-unique.md)
  (arbitres), l'[ADR-0053](0053-arbitres-preparation-des-poules.md) et
  l'[ADR-0066](0066-preparation-poules-figee-au-lancement.md) (préparation, lancement),
  l'[ADR-0067](0067-onglet-salle-etat-temporel-journee.md) et
  l'[ADR-0069](0069-vue-plan-salle-journee.md) (plan de la journée),
  l'[ADR-0070](0070-heure-prevue-par-match.md) (heure prévue)

## Contexte

- Le DT du CD44 (12/12/2026) a prévu une **poule de 8 dédoublée** : une seule poule (28 matchs),
  tirée sur **2 pistes à la fois** (P4-P5) avec 2 arbitres. Tous les tireurs se rencontrent ; la
  poule dure environ 80 minutes au lieu de 160.
- BPM ne sait pas le représenter : une poule a **une** piste (`Pool.strip`), un arbitre principal
  (`Pool.referees[0]`, propagé aux matchs), un ordre de matchs pensé pour une piste. Le
  planificateur de la journée met une piste par poule (`dayPlanner.ts`, `maxStrips = 1`) ; le Gantt
  compte donc deux fois la durée réelle et un seul arbitre.
- Deux poules de 4 ne conviennent pas : les tireurs ne se rencontrent plus tous.
- Faits utiles : chaque match a déjà sa piste et son arbitre (`Match.strip`, `Match.referee` ;
  colonnes `matches.strip` et `matches.referee_id`, la première jamais écrite pour une poule) ; le
  plan de la journée a déjà des blocs sur plusieurs pistes (`PlannedBlock.strips`, tours de
  tableau).

## Décision

### 1. Réglage : formule du tour et préparation de la poule (réponse 1)

- **Formule** : `PoolRoundPhase.stripsPerPool` (entier 1 à 4 ; absent = 1). Défaut de toutes les
  poules du tour ; le planificateur le lit avant le tirage. Réglage de structure, figé une fois le
  tour tiré (contrôle S6, [ADR-0041](0041-controles-structure-mode-expert.md)).
- **Préparation** : la composition de `generatePools` (ADR-0053) donne, par poule,
  `strips: number[]` (pistes distinctes ; une seule = poule ordinaire). `strip` reste accepté
  (= `[strip]`). Le DT dédouble ainsi une poule précise (cas du CD44) ou ramène une poule à une
  piste.
- **Tirage du moteur** (sans composition) : chaque poule reçoit `stripsPerPool` pistes
  consécutives du plan des pistes, poule après poule.
- **Limite** : une poule de n tireurs se tire au plus sur ⌊n ÷ 2⌋ pistes (N matchs en même temps
  demandent 2N tireurs). Au-delà, ou pistes en double : refus (`invalid_composition` pour la composition de `generatePools` ; plus de 4 pistes : `invalid_input`, contrat). L'ordre « en vagues » (`waves`,
  `waves_classic`, [ADR-0043](0043-rapieres-briques-generiques.md)) et une poule dédoublée
  s'excluent : refus à l'écriture de la formule et au tirage.

### 2. Ordre des matchs : créneaux de N matchs sans tireur commun

- Règle pure dans `shared/domain/pools` (ADR-0002) : l'ordre d'une poule sur N pistes est une
  suite de **créneaux** de N matchs sans tireur commun (le dernier peut être incomplet). Tous les
  tireurs se rencontrent une fois.
- Le k-ième match de l'ordre (k = 0, 1…) se tire sur la piste `strips[k mod N]` : la **série** i
  est la suite des matchs de rang i dans chaque créneau. La piste d'un match se **déduit** de
  l'ordre et des pistes de la poule ; elle n'est pas un fait à part.
- Repos équilibré : la règle limite d'abord les matchs enchaînés d'un tireur (deux créneaux de
  suite), puis l'écart entre ses repos. Déterministe, sans hasard.
- Le réglage `boutOrder` (FIE, libre) ne s'applique pas à une poule dédoublée : les tables FIE et
  le placement des coéquipiers en tête sont pensés pour une piste. Une poule ordinaire ne change
  pas.

### 3. Enregistrement : sans migration (réponse 2)

- **État** de l'épreuve ([ADR-0017](0017-projections-etat-epreuve.md)) : `Pool.strips` (pistes
  de la poule, dans l'ordre des séries) ; `Pool.strip` = `strips[0]`, pour les lecteurs d'une
  seule piste. Chaque match de la poule porte sa piste (`Match.strip`).
- **Journal** : `PoolsGenerated.pools[].strips`, champ **facultatif** rétrocompatible en
  `schemaVersion` 1 ([ADR-0007](0007-format-evenement.md)). Absent : `[strip]` (poules d'avant).
  L'ordre des matchs est déjà au journal ; la piste de chaque match s'en déduit (§2).
- **Base** : `pools.strip` = première piste ; `matches.strip` = piste de chaque match de la poule
  (colonne existante). Les lectures de la journée (`getAssignments`, `getStripOccupation`) comptent
  les pistes des matchs d'une poule dédoublée. Pas de migration
  ([ADR-0011](0011-migrations-schema-3-0.md)).

### 4. Après le tirage : même nombre de pistes, sinon « Repréparer » (réponse 3)

- `assignMatches` gagne `pools[].strips` : nouvelles pistes, **même nombre**. Les matchs suivent
  (série i → `strips[i]`). Pas d'événement, comme le changement de piste d'une poule aujourd'hui.
- Un autre nombre change l'ordre des matchs : `invalid_input`, le DT passe par « Repréparer » et
  relance ([ADR-0066](0066-preparation-poules-figee-au-lancement.md) §3).

### 5. Arbitres : un principal par piste, puis ses assistants

_(Amendé le 2026-12-16 : remplace le titre « Arbitres : un par piste ».)_

- Une poule dédoublée a N arbitres principaux : `Pool.referees[i]` arbitre la série i (piste
  `strips[i]`), propagé aux matchs de sa série. La liste suit l'ordre des pistes, sans trou : l'arbitre
  de la piste i suppose ceux des pistes d'avant ; on retire en partant de la dernière. Sur chaque
  piste son `P` puis ses `A`, sans plafond, propagés aux matchs de sa série ; un arbitre sur une
  seule piste ; jamais de `V` ([ADR-0084](0084-arbitres-multiples-roles.md) §1). _(Amendé le
  2026-12-16 : remplace « Pas d'assistant ni d'arbitre vidéo (mode expert) sur une poule
  dédoublée. ».)_
- Moteur unique ([ADR-0014](0014-affectation-arbitres-moteur-unique.md)) : une poule dédoublée
  vaut **N créneaux**, N arbitres distincts, neutralité sur tous les tireurs de la poule.
- À la main : `assignReferee` gagne `strip` (piste de la poule) pour une poule dédoublée, `P` ou
  `A` sur cette piste ; absent sur une poule dédoublée : `invalid_input`. `assignMatches`
  (`pools[].refereeIds`) : un principal par piste, dans l'ordre des pistes ; `pools[].referees`
  (`strip` = rang de la piste) : sur chaque piste son `P` puis ses `A` (ADR-0084 §1, §5).
  _(Amendé le 2026-12-16 : remplace « `assignReferee` gagne `strip` (piste de la poule) pour une
  poule dédoublée ; absent sur une poule dédoublée : `invalid_input`. `assignMatches`
  (`pools[].refereeIds`) : un arbitre par piste, dans l'ordre des pistes. ».)_

### 6. Planificateur, plan de la journée, heure prévue

- Bloc d'une poule dédoublée : **exactement N pistes**, consécutives quand c'est possible, durée
  ⌈matchs ÷ N⌉ × durée unitaire, N arbitres de l'arme (`occupiedBy` = nombre de pistes).
- Poules tirées : leurs pistes réelles comptent (N par poule) ; avant le tirage, `stripsPerPool`.
- Poule commencée : jusqu'à maintenant + ⌈restants ÷ N⌉ × durée unitaire, sur ses N pistes.
- Gantt (ADR-0069) : la poule s'affiche sur ses N pistes.
- Heure prévue (ADR-0070) : le k-ième match non réglé **de sa série** est prévu à début du bloc +
  k × durée unitaire.

### 7. Feuille de poule

- Une seule feuille (PDF) : « Pistes 4-5 » en tête, un QR code par piste, la piste de chaque
  match dans la liste des matchs.

### 8. Lot 2 (réponse 4) : tablettes, arènes, appareils, tableau des pistes

- Chaque arène d'une piste de la poule reçoit les matchs de **sa série**, dans l'ordre. Un match
  dont un tireur est encore en piste sur l'autre série attend : l'arène prend le suivant de sa
  série. Les scores reviennent à la même poule par `recordScore`, comme aujourd'hui.
- Tableau des pistes de la journée : une poule dédoublée se déplace en entier, sur N pistes.
- Feuille de poule distante (`/poule`) : la poule entière, piste de chaque match.
- Ces règles sont décidées ici ; le lot 2 les met en œuvre sans nouvelle ADR.
- _Ajouté le 2026-12-14 (précisions du lot 2, validées par le mainteneur avant le code) :_
  - Un tireur est **en piste** dès que le match courant d'une autre arène de la poule le contient,
    chargé et pas fini (pas seulement lancé). Rien de jouable dans la série alors qu'il reste des
    matchs : l'arène reste **en attente** (ni libre, ni poule terminée) et se relance quand une
    autre arène de la poule finit ou libère son match.
  - Série d'une arène : les matchs de la poule dont la piste (`Match.strip`) est celle de l'arène,
    dans l'ordre des numéros ; l'ordre « intelligent » du serveur distant ne s'applique pas. Arbitres
    du match : ceux de sa série, son `P` puis ses `A` (§5), pas la liste des arbitres de la poule.
    _(Amendé le 2026-12-16 : remplace « Arbitre du match : celui de sa série (§5) ».)_
  - Tableau des pistes : la piste choisie et les N − 1 suivantes si elles sont libres, sinon N
    pistes libres quelconques (même règle que le planificateur, §6).
  - Le serveur distant **déduit** les pistes d'une poule des pistes de ses matchs : pas de champ
    nouveau au contrat (`pushPoolsToStrips` inchangé). Le poste repousse les matchs quand leur
    piste change.
  - OPP2 (`software/record`) : une poule dédoublée publie un créneau par série,
    `slotId` = `pool:<poule>:<piste>` ; inchangé pour une poule ordinaire.

### 9. Contrat

- `generatePools` : `composition[].strips` ; sortie `pools[].strips`.
- `assignMatches` : `pools[].strips` ; `assignReferee` : `strip`.
- Formule : `stripsPerPool` (`updateCompetitionFormula`, modèles).
- Outils MCP régénérés (`npm run docs:mcp`).

## Amendements des ADR acceptées (validés par le mainteneur le 2026-12-12)

Le principe « un arbitre par piste, sans assistant » a été validé avant le code. _(Amendé le
2026-12-16 : principe remplacé par « sur chaque piste son `P` puis ses `A`, jamais de `V` », §5,
ADR-0084 §1.)_ Le texte de
l'ADR-0053 et celui des phrases `assignMatches` de l'ADR-0014 et de l'ADR-0066 §2 ont été
rédigés et validés après la première revue `/adr-check`, le code étant déjà écrit.

- [ADR-0014](0014-affectation-arbitres-moteur-unique.md) : « une poule valant un créneau » →
  « une poule valant un créneau par piste (poule dédoublée : N créneaux, ADR-0074 §5) » ;
  `assignMatches` : « principal propagé aux matchs » → « poule dédoublée : un arbitre par piste,
  chacun propagé aux matchs de sa série » (§5).
- [ADR-0053](0053-arbitres-preparation-des-poules.md) : `refereeIds` « au plus
  `maxRefereesPerPool` » → poule dédoublée : un arbitre par piste, au plus le nombre de pistes
  (§5).
- [ADR-0041](0041-controles-structure-mode-expert.md) S6 : `stripsPerPool` d'un tour de poules
  tiré verrouillé (ADR-0074 §1).
- [ADR-0066](0066-preparation-poules-figee-au-lancement.md) §2 : « la **piste** d'une poule » →
  « la ou les **pistes** d'une poule (même nombre, ADR-0074 §4) » ; arbitre : « principal propagé
  aux matchs » → « poule dédoublée : un arbitre par piste, chacun sur sa série » (§5).
- [ADR-0067](0067-onglet-salle-etat-temporel-journee.md) §3 : « poule commencée jusqu'à
  maintenant + matchs restants × durée unitaire, sur sa piste » → « + ⌈matchs restants ÷ pistes
  de la poule⌉ × durée unitaire, sur ses pistes (poule dédoublée, ADR-0074 §6) ».
- [ADR-0070](0070-heure-prevue-par-match.md) §1 (Proposée, en revue) : poule, « le k-ième » →
  « le k-ième de sa série » (ADR-0074 §6).

## Conséquences

- Domaine : ordre en créneaux (`shared/domain/pools`), piste d'un match déduite, planificateur
  (N pistes par poule), heure prévue par série, moteur des arbitres (N créneaux).
- Moteur : `generatePools`, `assignMatches`, `assignReferee`, projection du journal, lectures de la
  journée en base.
- Écran : préparation (pistes d'une poule), onglet Poules (pistes et arbitres par piste), formule
  (`stripsPerPool`), feuille PDF.
- Lot 2 : serveur distant (arènes par série), tableau des pistes, `/poule`.
- Libellés nouveaux dans les 10 langues ; `docs/I18N.md` régénéré.

## Réponses du mainteneur (2026-12-12)

1. Réglage : formule du tour (défaut) et préparation (poule par poule).
2. Stockage : sans migration ; pistes de la poule dans l'état et `PoolsGenerated`, piste de chaque
   match sur le match.
3. Après tirage : changer quelles pistes (même nombre) à tout moment ; changer le nombre par
   « Repréparer ».
4. Livraison en deux lots : lot 1 (ADR, ordre, formule et préparation, tirage, planificateur et
   Gantt, arbitres, PDF) ; lot 2 (tablettes, arènes, appareils, tableau des pistes).
5. Ordre en créneaux de N matchs sans tireur commun ; ni ordre FIE ni coéquipiers en tête ; vagues
   incompatibles.
6. Un arbitre principal par piste, puis ses assistants, jamais de vidéo ; `assignReferee` gagne
   `strip`. _(Amendé le 2026-12-16 : remplace « Un arbitre principal par piste, sans assistant ni
   vidéo ; », ADR-0084 §1.)_
7. Amendements des ADR-0014, 0041, 0066, 0067 et 0070 validés avant le code ; ADR-0053 et
   phrases `assignMatches` de l'ADR-0014 et de l'ADR-0066 §2 validées après la première revue,
   le code déjà écrit (même jour, 2026-12-12).

## Alternatives écartées

- **Deux poules de 4** : les tireurs ne se rencontrent plus tous.
- **Colonne `pools.strips` (migration 60)** : l'état et le journal portent déjà les pistes ; la
  colonne `matches.strip` existe.
- **Piste de chaque match au journal** : redondant, elle se déduit de l'ordre et des pistes.
- **Nouvel événement `PoolStripsChanged`** pour dédoubler une poule lancée : l'ordre des matchs
  change, c'est une relance ([ADR-0005](0005-journal-un-fait-un-chemin.md), ADR-0066).
- **Garder l'ordre FIE et répartir après coup** : un tireur serait attendu sur deux pistes à la
  fois.
