# ADR-0082 — Entrées directes par numéro de série (top 64 FIE, premiers du classement FFE) et entrée qui complète l'effectif cible

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-15) ; précisée le 2026-12-15 (un tireur qui a joué une phase antérieure n'entre pas par `serials` ; validé par le mainteneur le 2026-12-15). Amende l'[ADR-0048](0048-entrees-directes-tableau-preliminaire.md) (deux réglages d'une entrée directe), amendement écrit avec le lot de code.
- **Date** : 2026-12-15
- **Tickets** : #2356 (lot B : RS épée 2025-2026, 23.2, épée hommes senior), #1948 ; précise [ADR-0048](0048-entrees-directes-tableau-preliminaire.md) (entrées directes, effectif cible) et [ADR-0049](0049-barrage-ex-aequo.md) (départage à la borne) ; s'appuie sur [ADR-0002](0002-couches-et-dependances.md), [ADR-0036](0036-formule-v2-arbre-par-phase.md), [ADR-0041](0041-controles-structure-mode-expert.md), [ADR-0047](0047-modeles-federaux-selection.md)

## Contexte

- RS FFE épée 2025-2026 (11-09-2025), 23.2, épée hommes senior :
  - qualificative open : poules à 7 ou 6, jusqu'à 30 % d'éliminés ; « X tireurs qualifiés à
    l'issue des poules, pour atteindre 96 tireurs pour l'épreuve nationale » ; égalité
    départagée par le classement initial ; tableau qui qualifie 64 tireurs ;
  - nationale de 96 : « jusqu'à 16 tireurs classés entre la 1re et la 64e place du classement
    FIE », « les 16 premiers tireurs du classement FFE », les X qualifiés des poules et les 64
    du tableau ; poules de 6, 64 qualifiés, barrage en 5 touches, tableau ;
  - 9.1.3 : classement initial = top 64 FIE, puis classement national.
- Le numéro de série FFE est le `ranking` du tireur, pris tel quel (attribut `Classement` de
  l'extranet, `docs/FORMULES.md`) : classé national = 1000 + rang national (1001, 1002…) ;
  top 64 FIE = 936 à 999 (RS 9.2), saisi à la main quand l'extranet ne le porte pas. Un seul
  champ porte donc les deux classements : un numéro ≤ 1000 désigne un tireur du top 64 FIE.
- L'ADR-0048 désigne une entrée `from: 'initial'` par une plage de **places** de l'ordre
  d'entrée. Avec n tireurs FIE présents, « FIE au plus 16 » et « 16 premiers FFE » ne forment
  pas une plage de places fixe (places 1 à n + 16 si n ≤ 16 ; deux plages disjointes sinon).
- L'ADR-0048 fixe le nombre de qualifiés pris dans la phase précédente à `target` moins les
  entrées présentes ; ici, c'est l'inverse : le tableau qualificatif donne 64 (fixe) et la
  plage des poules (X) complète.
- Arbitrage du mainteneur, 2026-12-15 : source RS épée 2025-2026 (pas la version à trois tours
  et séries du ticket) ; numéro de série comme critère (« le rang FIE est < 1000, porté par le
  même champ ») ; X calculé par le moteur (plage qui complète l'effectif) ; abandon d'un tireur
  de la qualificative pendant les poules de la nationale : ticket à part (#2816).

## Décision

**Entrée par numéro de série** (`from: 'initial'`)

- Une entrée `from: 'initial'` accepte, à la place de `ranks`, le réglage `serials: { from?, to? }`
  : les tireurs dont le numéro de série (`ranking`) est dans cet intervalle, bornes comprises ;
  `from` absent : depuis le plus petit ; `to` absent : jusqu'au plus grand. Les non classés
  n'y entrent jamais.
- Réglage facultatif `count` : au plus `count` tireurs, les premiers dans l'ordre d'entrée de
  l'épreuve (ADR-0048), parmi ceux de l'intervalle.
- Un tireur qui a joué une phase antérieure à la phase de l'entrée n'entre pas par `serials` :
  une entrée directe saute les phases d'avant (ADR-0048), et la clôture d'un tour de poules ou
  d'un tableau arrêté réécrit son `ranking` en rang d'entrée du tour, qui n'est plus un numéro
  de série (les 64 restants du tableau qualificatif portent 1 à 64). Le numéro de série d'un
  tireur réservé reste intact : il ne joue aucune phase avant la sienne. _(Ajouté le
  2026-12-15.)_
- `ranks` et `serials` s'excluent (`invalid_settings`). `serials` est refusé sur une entrée
  `from: <phase>`.
- 23.2 : `{ from: 'initial', serials: { to: 1000 }, count: 16 }` (top 64 FIE, au plus 16) puis
  `{ from: 'initial', serials: { from: 1001 }, count: 16 }` (16 premiers du classement FFE).
- Pas de chevauchement : deux entrées `initial` se chevauchent si un même tireur peut entrer
  par les deux ; deux intervalles disjoints n'en ont pas.

**Entrée qui complète l'effectif** (`from: <phase>`)

- Une entrée `from: <phase>` accepte `ranks: { from, fill: true }` (sans `to`) : elle prend,
  dans le classement de cette phase, autant de tireurs qu'il en manque pour atteindre le
  `target` de la phase qui la reçoit.
- Nombre pris : `target` − entrées directes `initial` présentes − effectif fixe de la phase
  précédente. L'effectif fixe est celui d'un tableau arrêté (`stopAt`) ; une entrée `fill` n'est
  admise que si la phase précédente de la phase cible est un tableau arrêté (`invalid_settings`
  sinon). Résultat négatif : 0.
- Le nombre est fixé à la coupe de la phase source (clôture du tour de poules), quand les
  présents sont connus. Les ex aequo à la borne suivent `ties` de l'entrée (ADR-0048, ADR-0049 :
  `'initial_ranking'` pour 23.2).
- Les tireurs restants qualifiés de la phase source vont à la phase suivante (le tableau
  qualificatif), comme aujourd'hui.
- Une seule entrée `fill` par phase. Avec `fill`, la règle de l'ADR-0048 (« qualifiés pris dans
  la phase précédente = `target` − entrées présentes ») ne s'applique plus : la phase précédente
  donne son effectif fixe.

**Contrôles de formule** (ADR-0041)

- S3, S4 : l'effectif d'une entrée `serials` est inconnu à l'écriture (il dépend des inscrits) :
  compté comme au plus `count`, sinon comme toute la plage possible ; `target` jugé atteignable
  avec ces bornes.
- Verrou S6 : inchangé (`entries` et `target` d'une phase commencée ne changent plus).

**Écran, MCP, modèles**

- L'éditeur de formule règle ces deux réglages sur la carte de la phase (mode expert), comme les
  autres entrées : choix « places » ou « numéros de série » pour une entrée `initial` ; case
  « complète l'effectif » pour une entrée d'une phase.
- `updateCompetitionFormula` les porte ; description du contrat et `docs/MCP.md`
  (`npm run docs:mcp`).
- Nouveau modèle FFE épée « Épreuve nationale épée hommes senior » (23.2), à valider, dans le
  catalogue de l'ADR-0047 : qualificative (poules à 7 ou 6, 70 % qualifiés par défaut, à régler
  par le DT), tableau arrêté à 64, nationale `target: 96` avec les trois entrées ci-dessus,
  poules de 6, 64 qualifiés avec barrage, tableau.
- « Possibilité de dépasser 30 % d'éliminés s'il y a plus de 256 tireurs qualifiés après les
  poules, afin d'atteindre un T256 » : non automatisé, à régler par le DT (pourcentage du tour).

**Amendement de l'ADR-0048, écrit avec le lot de code**

- [ADR-0048](0048-entrees-directes-tableau-preliminaire.md), « Entrées directes » et « Effectif
  cible » : les deux nouveaux réglages (`serials` / `count`, `fill`).

## Conséquences

- Pas de migration de schéma ni de nouvel événement : la formule vit dans les réglages de
  l'épreuve ; les entrées et la coupe gardent leurs événements (ADR-0048, ADR-0049).
- Ordre d'entrée de la phase (blocs, ADR-0048) inchangé : entrées dans l'ordre de la liste,
  chacune rangée par l'ordre d'entrée de l'épreuve, puis qualifiés de la phase précédente.
- Ambiguïté du RS, à valider avec le référent : un tireur du top 64 FIE qui est aussi dans les
  16 premiers du classement FFE porte un numéro ≤ 1000 ; il entre par l'entrée FIE, et les
  « 16 premiers FFE » sont alors les 16 premiers numéros > 1000.
- Tests attendus : domaine (sélection `serials`, `count`, non classés exclus, chevauchement,
  `fill` et ses bornes, refus) ; moteur (épreuve 23.2 de bout en bout : n FIE présents < 16 et
  > 16, X calculé, forfait d'une entrée directe, ex aequo à la borne de X) ; éditeur ; MCP ;
  > modèle.

## Alternatives écartées

- **Champ « rang FIE » distinct** : le numéro de série porte déjà l'information (≤ 1000) ;
  migration inutile.
- **Entrants FIE désignés à la main par le DT** : saisie à chaque épreuve, alors que le numéro
  suffit.
- **X saisi par le DT** : réglage manuel à chaque épreuve ; écarté par le mainteneur.
- **Série FFE du tireur (version à trois tours du ticket)** : absente des exports de l'extranet ;
  le RS épée 2025-2026 ne l'utilise pas.
