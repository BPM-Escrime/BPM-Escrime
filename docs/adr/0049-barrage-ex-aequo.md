# ADR-0049 — Barrage des ex aequo à une barre : poule de barrage en 5 touches, à la coupe de qualification et à la borne d'une entrée directe

- **Statut** : Acceptée (validée par le mainteneur le 2026-11-29) ; amendée le 2026-11-29 (catégorie `rule` de `barrage_pending` ; `'draw'` retiré de `entries[].ties` ; barrage d'une borne d'entrée gardé dans l'état ; statut spécial refusé en barrage ; validé par le mainteneur) ; amendée le 2026-11-29 (un barrage par coupe dans l'état, `barrages` ; un seul en cours ; validé par le mainteneur) ; amendée le 2026-11-29 (barrage d'entrée figé dès le premier tirage qui suit sa clôture ; relance d'un barrage ouvert par `replace` ; validé par le mainteneur) ; amendée le 2026-11-30 (barrage ouvert effacé par la coupe ou le tirage qui passe sans lui ; validé par le mainteneur) ; amendée le 2026-12-09 (o.73.2.f appliqué par analogie ; décision inchangée ; validé par le mainteneur) ; amendée le 2026-12-15 (borne de fin calculée d'une entrée `fill`, [ADR-0082](0082-entrees-par-numero-de-serie.md) ; validé par le mainteneur le 2026-12-15)
- **Date** : 2026-11-29
- **Tickets** : #1948 (barrage, après G5), #2356, #2357 ; précise [ADR-0040](0040-ex-aequo-a-la-barre.md) (réglage `ties`, valeur `'barrage'`) et [ADR-0048](0048-entrees-directes-tableau-preliminaire.md) (plage d'une entrée directe) ; s'appuie sur [ADR-0002](0002-couches-et-dependances.md), [ADR-0005](0005-journal-un-fait-un-chemin.md), [ADR-0007](0007-format-evenement.md), [ADR-0008](0008-nommage-contrat.md), [ADR-0009](0009-codes-erreur.md), [ADR-0017](0017-projections-etat-epreuve.md)

## Contexte

- L'ADR-0040 prévoit `ties: 'barrage'` sur une règle de qualification, mais le refuse
  (`invalid_settings`) : le format n'était pas fixé.
- Règlement FIE d'organisation (août 2026) :
  - o.73.3 : à égalité absolue pour la dernière place qualifiée, pas de barrage, tous les ex
    aequo passent (règle par défaut, `ties: 'all'`) ;
  - o.86.2 (formule mixte A) : à égalité à la 16e place après les poules, les ex aequo sont
    départagés par un barrage en 5 touches ; après le barrage, le classement des tireurs reste
    établi selon V, TD-TR, TD.
- Dans BPM, la 16e place de la mixte A est la borne d'une entrée directe (`entries`
  `from: 'poules'`, rangs 1 à 16, ADR-0048). Aujourd'hui la plage est coupée par position : les
  ex aequo à la borne sont départagés par l'ordre que laisse le classement des poules, sans
  règle ni trace.
- Le règlement fleuret FFE fourni ne prévoit pas de barrage ; ceux d'épée et de sabre ne sont
  pas fournis.
- Arbitrage du mainteneur, 2026-11-29 :
  - le barrage se déclenche à la coupe de qualification (`ties: 'barrage'`) et à la borne
    d'une plage d'entrée directe ;
  - deux ex aequo : un match ; trois ou plus : une poule de barrage, tous contre tous ;
  - les matchs du barrage se saisissent à l'écran, sur les tablettes et par les appareils de
    piste, comme un match de poule.

## Décision

**Où le barrage se déclenche**

- Coupe de qualification : `ties: 'barrage'` devient accepté sur la règle de qualification
  d'un tour de poules, du tableau et de la scission par rang (ADR-0040), et dans le champ `ties`
  des commandes de coupe (`closePoolRound`, `generateTableau`, `splitCompetition`).
- Borne d'une entrée directe : une entrée `from: <phase>` gagne le réglage facultatif
  `ties` (`'initial_ranking' | 'barrage'`), appliqué aux ex aequo à cheval sur sa borne de fin
  (`ranks.to`, ou pour une entrée qui complète l'effectif, `ranks.fill`, la borne calculée
  `ranks.from` − 1 + X, ADR-0082) _(amendé le 2026-12-15 : remplace « sa borne de fin
  (`ranks.to`) »)_. Absent : la coupe par position d'aujourd'hui, inchangée. `'all'` n'y a pas de
  sens (la plage a une taille fixe) ; `'draw'` n'y serait figé nulle part (la plage est relue à
  chaque tirage) : tous deux sont refusés (`invalid_settings`) _(amendé le 2026-11-29 :
  remplace « `'initial_ranking' | 'draw' | 'barrage'` … `'all'` n'y a pas de sens (la plage a
  une taille fixe) et est refusé (`invalid_settings`) »)_.
- Le modèle FIE mixte A pose `ties: 'barrage'` sur l'entrée « 16 premiers des poules ».
- Il y a barrage quand les ex aequo à la barre dépassent les places restantes (`tiedAtBar` de
  `cutAtBar`, ADR-0040). Sinon, rien ne se passe.

**Format**

- Les ex aequo à la barre jouent une poule de barrage en 5 touches : deux ex aequo, un match ;
  trois ou plus, tous contre tous, dans l'ordre FIE des matchs de poule.
- Durée : celle des matchs du tour de poules d'où vient le classement.
- Classement du barrage par `calculatePoolRanking` (V/M, TD-TR, TD), sans le départage par le
  classement initial : une égalité absolue qui reste est tranchée par tirage au sort, par
  analogie avec FIE o.73.2.f _(amendé le 2026-12-09 : remplace « (FIE o.73.2.f) »)_, hasard
  injecté (ADR-0002) au moment où le barrage est clos.
- Le barrage décide seulement de l'ordre des ex aequo entre eux. Ses matchs ne comptent ni
  dans les poules, ni dans l'indice, ni dans le classement général (o.86.2).

**Déroulé**

- La simulation (`dryRun`) de la commande qui coupe rend `tiedAtBar` avec `barrage: true`.
  Sans barrage joué, la commande refuse (`barrage_pending`, nouveau code, catégorie `rule`,
  comme `pools_not_complete` ; _amendé le 2026-11-29 : remplace « catégorie `state` »_),
  avec les ex aequo et le nombre de places.
- Nouvelle commande `generateBarrage` (`competitionId`, `at` : la coupe en attente, désignée
  par la phase et la borne) : crée la poule de barrage dans l'état de session et écrit
  `BarrageGenerated`. L'état garde un barrage par coupe, `barrages` (liste, une entrée par
  phase et barre) : un barrage d'entrée clos reste à côté d'un nouveau barrage. Un seul barrage
  est en cours à la fois : `generateBarrage` est refusé (`barrage_pending`) tant qu'un autre
  n'est pas clos _(amendé le 2026-11-29 : remplace « crée la poule de barrage dans l'état de
  session (`barrage`) et écrit `BarrageGenerated` »)_.
- Les scores passent par `recordScore` et `clearScore`, comme un match de poule (ADR-0005 : un
  fait, un chemin) ; `listMatches` rend ces matchs avec `kind: 'barrage'`.
- Le dernier score joué clôt le barrage : le moteur classe la poule, tire au sort une égalité
  absolue, et écrit `BarrageCompleted` (ordre des ex aequo). La commande de coupe relancée
  applique cet ordre aux ex aequo. Le barrage d'une coupe de qualification est alors effacé de
  l'état ; celui d'une borne d'entrée directe y reste, son ordre servant à chaque tirage de la
  phase qui reçoit l'entrée (après le tableau préliminaire, ou à un nouveau tirage) _(amendé le
  2026-11-29 : remplace « puis efface l'état `barrage` »)_.
- Un match de barrage n'accepte ni abandon, ni forfait, ni exclusion (`unsupported_format`) :
  le DT retire le tireur (`withdrawFencer`) avant de lancer le barrage, ou, barrage lancé, le
  retire puis relance le barrage par `generateBarrage` avec `replace: true`, qui annule le
  barrage ouvert (non clos) et le recrée sur les ex aequo restants (nouveau `BarrageGenerated`,
  qui remplace le précédent au rejeu) _(ajout du 2026-11-29, amendé le même jour : remplace
  « avant de lancer ou de relancer le barrage »)_.
- Barrage ouvert devenu inutile : si, après un retrait, les ex aequo restants tiennent dans les
  places, la relance est refusée (`invalid_settings`) et la coupe passe sans barrage. La coupe
  ou le tirage alors écrit (`PoolRoundClosed`, `PoolsGenerated`, `TableauGenerated`,
  `GroupSplitOff`, `SplitRankingImported`) efface de l'état le barrage ouvert (non clos), sans
  nouvel événement : la projection le retire au même événement, `rebuildCompetitionState` ne le
  recrée pas, et un score envoyé ensuite sur l'un de ses matchs est refusé. Un autre barrage
  peut alors être lancé _(ajout du 2026-11-30)_.
- `clearScore` sur un match d'un barrage clos rouvre le barrage, tant que la coupe n'a pas été
  appliquée.

**Journal et état** (ADR-0007, ADR-0017)

- `BarrageGenerated` : `{ barrageId, phase, bar, places, fencerIds, matches: [{ matchId,
  fencerAId, fencerBId }], maxScore }` (`phase` : clé de la phase dont le classement est coupé ;
  `bar` : rang de la barre ; `places` : places à attribuer).
- `ScoreRecorded` et `ScoreCleared` gagnent le champ facultatif `barrageId` (comme `poolId`).
- `BarrageCompleted` : `{ barrageId, order, drawn }` (`order` : identifiants dans l'ordre du
  barrage ; `drawn` : vrai si un tirage au sort a départagé).
- Identifiants et nombres seulement. La projection rejoue les trois ; l'état de session
  `barrages` est un cache, sans migration de schéma, reconstruit par
  `rebuildCompetitionState`. Un barrage d'entrée y porte `applied` dès qu'une coupe ou un
  tirage est écrit après `BarrageCompleted` (refus de `clearScore`) : le tableau préliminaire,
  tiré sans les exemptés, en dépend déjà ; ce marqueur se déduit du journal _(amendé le
  2026-11-29 : remplace « une fois la phase qui reçoit l'entrée tirée (refus de `clearScore`) ;
  ce marqueur se déduit du journal (tirage écrit après `BarrageCompleted`) »)_ _(amendé le 2026-11-29 : remplace « l'état de session `barrage` est un
  cache, sans migration de schéma »)_.

**Écran, tablettes, MCP**

- Écran : au moment de la coupe, un bandeau liste les ex aequo et propose **Lancer le
  barrage** ; la poule de barrage s'affiche comme une poule (grille et matchs), avec son
  classement.
- Tablettes et appareils de piste : les matchs du barrage sont envoyés comme une poule de
  barrage (discriminant sur le match d'arène), limite de 5 touches ; la fin de match passe par
  `recordScore`.
- MCP : outil `generate_barrage` (même nom en snake_case, ADR-0008), `record_score`,
  `list_matches`.

**Hors de cette décision**

- Les épreuves par équipes : `ties: 'barrage'` et `entries[].ties` y restent refusés
  (`team_brick_unsupported`).
- Un barrage à la borne de début d'une plage (`ranks.from` > 1) : la borne de fin suffit aux
  formats connus.
- Les PDF du barrage (feuille de barrage) : ticket à part.

## Conséquences

- La mixte A de la FIE se joue conforme à o.86.2. `ties: 'barrage'` cesse d'être refusé.
- Une épreuve existante se rejoue à l'identique : sans `ties: 'barrage'` ni `entries[].ties`,
  rien ne change.
- Amendements validés par le mainteneur le 2026-11-29 :
  - ADR-0040 : `'barrage'` accepté, format et déroulé selon l'ADR-0049 ;
  - ADR-0048 : `entries[].ties` sur une entrée `from: <phase>`.
- Tests attendus : coupe de qualification et borne d'entrée avec barrage (2 et 3 ex aequo),
  refus `barrage_pending`, classement du barrage et tirage d'une égalité absolue, statistiques
  des poules inchangées, journal et projection, réouverture par `clearScore`, tablettes
  (match de barrage, 5 touches), MCP, refus en équipes.
