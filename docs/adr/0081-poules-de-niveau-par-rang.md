# ADR-0081 — Poules de niveau au 2ᵉ tour : répartition `byRank` du tour de poules, une poule par bloc de rangs consécutifs, sans séparation club / nation

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-15 sous le n° 0080, renumérotée 0081 le même jour : 0080 pris sur `dev`). Amendements de l'[ADR-0043](0043-rapieres-briques-generiques.md) (valeurs de `distribution`), de l'[ADR-0044](0044-equipes-formule-v2.md) (refus en équipes), de l'[ADR-0041](0041-controles-structure-mode-expert.md) (réglages experts), de l'[ADR-0066](0066-preparation-poules-figee-au-lancement.md) (§1, séparation enregistrée) et de l'[ADR-0048](0048-entrees-directes-tableau-preliminaire.md) (ordre d'entrée réparti par rang), écrits avec le lot de code ; amendée le 2026-12-15 (amendements des ADR-0066 §1 et ADR-0048 ajoutés, relevés par `/adr-check` ; validé par le mainteneur) ; amendée le 2026-12-15 (premier tour d'une branche de scission et de l'épreuve fille admis, relevé par `/adr-check` ; validé par le mainteneur) ; voir « Amendements annoncés »
- **Date** : 2026-12-15
- **Tickets** : #2798 (#1948, formule I9) ; précise [ADR-0036](0036-formule-v2-arbre-par-phase.md) (Q4 : répartition du tour suivant) et [ADR-0043](0043-rapieres-briques-generiques.md) (réglage `distribution`) ; s'appuie sur [ADR-0002](0002-couches-et-dependances.md), [ADR-0037](0037-deroule-genere-par-la-formule.md), [ADR-0042](0042-moteur-formules-multi-tours.md), [ADR-0048](0048-entrees-directes-tableau-preliminaire.md), [ADR-0066](0066-preparation-poules-figee-au-lancement.md)

## Contexte

- Besoin (I9, jeunes, animation) : au 2ᵉ tour de poules, chacun tire contre des tireurs de son
  niveau. Les meilleurs du 1ᵉʳ tour sont ensemble, puis les suivants, etc.
- Aujourd'hui, un tour suivant est réparti comme le premier : serpentin sur le classement du
  tour précédent (`seeding` `previous_round` ou `cumulative`, ADR-0036 Q4, ADR-0042), puis
  séparation club / région par échanges entre rangs voisins (o.68.2).
- Le tour de poules a déjà un réglage `distribution: 'serpentine' | 'byLevel'` (ADR-0043) :
  - `byLevel` regroupe les binômes par **niveau déclaré** (`fencers.level`, liste `levels`
    de l'entrée en binômes), du plus faible au plus fort ;
  - réglage expert, refusé en équipes en relais (`team_brick_unsupported`).
    Le niveau déclaré n'est pas le rang obtenu au tour précédent : I9 demande une troisième valeur.
- Tirage : une seule fonction, `drawPools` (`shared/domain/pools/poolDraw.ts`), pour l'écran
  (préparation des poules) et le moteur (`generatePools`, MCP). Le moteur lui passe la
  répartition du tour lue dans la formule (`poolDistributionOfRound`).
- Arbitrage du mainteneur, 2026-12-15 :
  - une poule = un groupe de niveau ;
  - aucune séparation club / nation, le rang prime ;
  - 2ᵉ tour et suivants seulement ;
  - refusé en équipes en relais, admis en binômes.

## Décision

**Réglage du tour de poules**

- `PoolDistribution` gagne la valeur `byRank` :
  `distribution: 'serpentine' | 'byLevel' | 'byRank'` (domaine pur, `formulaV2.ts`). Absent :
  serpentin, comme aujourd'hui.
- Il passe par `updateCompetitionFormula` (`setPhase`), à l'écran (éditeur de formule) et par
  l'outil MCP, comme les deux autres valeurs. `null` le retire.
- Réglage expert, comme `byLevel` : il rallume le mode expert de l'éditeur (`formulaExpert.ts`).
- Lu au tirage du tour, comme les deux autres valeurs : un tour déjà tiré n'est pas réparti à
  nouveau ; le changement vaut pour le tirage suivant (« Repréparer », ADR-0066).

**Répartition**

- Ordre de départ : celui que le tirage reçoit déjà pour un tour suivant. Entrées directes en
  tête (ADR-0048), puis classement du tour précédent selon `seeding` (`previous_round` ou
  `cumulative`), ou rang d'entrée au tableau après un tableau arrêté (ADR-0037, Q5). Les ex
  aequo gardent l'ordre de ce classement.
- Nouvelle fonction pure `distributeFencersByRank(fencers, poolCount)`
  (`shared/domain/pools/poolDistribution.ts`) :
  - elle coupe cet ordre en blocs de rangs consécutifs, un bloc par poule. La poule 1 reçoit
    les meilleurs, la dernière poule les derniers ;
  - tailles équilibrées : si les poules sont inégales, les plus grandes sont en tête.
    Exemple : 20 tireurs en 3 poules donnent 7 (rangs 1–7), 7 (8–14) et 6 (15–20) ;
  - nombre et taille des poules : ceux de la préparation (`poolCount`, `sizeMin`, `sizeMax`),
    inchangés.
- `drawPools` l'appelle quand la répartition du tour est `byRank`.
- Positions dans la poule et ordre des matchs : inchangés (`planPoolMatches`).

**Sans séparation**

- Avec `byRank`, les critères club, région et nation ne s'appliquent pas : le rang prime.
- `separationOfDistribution('byRank')` rend le classement seul actif.
- La préparation enregistrée au lancement (`PoolsGenerated.preparation`, ADR-0066) porte donc
  `byRanking` actif et les autres critères inactifs. Ce sont des clés existantes : le format
  d'événement ne change pas.
- La séparation reçue par `generatePools` (`separation`, MCP) est ignorée pour ce tour.
- L'écran de préparation montre les critères club, région et nation inactifs et non
  modifiables, avec la raison. Le DT peut toujours déplacer un tireur à la main (composition
  de l'écran, ADR-0066).

**Contrôles de formule (`invalid_settings`)**

- `byRank` sur le premier tour de poules de la formule, sans phase de combat avant lui :
  refusé. Ce tour se répartit sur l'ordre d'entrée, où les ex aequo et les non classés sont
  tirés au sort.
- Exceptions, admises : le premier tour de poules d'une branche de scission (ADR-0039), et le
  premier tour de l'épreuve fille née de cette branche (`splitFromCompetitionId`, sa formule
  jugée avec `fromSplit`). Leur ordre d'entrée n'est pas tiré au sort : c'est le rang du tireur
  dans la branche, hérité du classement de la mère (`ranking` de la copie, ordre d'entrée figé
  au premier tirage, ADR-0048). La répartition par rang coupe ce classement en blocs ; seuls
  les ex aequo de ce classement restent départagés au tirage, comme dans tout ordre d'entrée.
  _(Ajouté le 2026-12-15, validé par le mainteneur.)_
- Épreuve par équipes en relais : refusé (`team_brick_unsupported`), comme `byLevel`. Un seul
  tour de poules y est admis (ADR-0044) ; le refus reste explicite.
- Entrée en binômes (ADR-0043) : admis.

**Classements**

- Le classement du tour, le classement général des poules, la qualification, l'entrée au
  tableau et le classement final ne changent pas. Ils se calculent comme aujourd'hui, sur tous
  les tireurs du tour (ADR-0036, réglage `ranking`).
- Conséquence assumée : un tireur qui gagne tous ses matchs dans une poule faible peut finir le
  tour devant un tireur d'une poule forte.

**Amendements annoncés, écrits avec le lot de code (écrits le 2026-12-15)**

- [ADR-0043](0043-rapieres-briques-generiques.md), F4c : la phrase sur le réglage
  `distribution: 'serpentine' | 'byLevel'` mentionne la valeur `byRank` (ADR-0081).
- [ADR-0044](0044-equipes-formule-v2.md) : la liste des briques refusées en équipes gagne la
  répartition par rang.
- [ADR-0041](0041-controles-structure-mode-expert.md) : la liste des réglages avancés du mode
  expert gagne la répartition par niveau et par rang.
- [ADR-0066](0066-preparation-poules-figee-au-lancement.md) §1 : sans composition, la
  séparation enregistrée d'un tour réparti par rang est le classement seul, pas la séparation
  reçue. _(Ajouté le 2026-12-15, validé par le mainteneur.)_
- [ADR-0048](0048-entrees-directes-tableau-preliminaire.md) : un tour de poules réparti par
  rang coupe l'ordre d'entrée (entrants directs en tête) en blocs de rangs, au lieu du
  serpentin. _(Ajouté le 2026-12-15, validé par le mainteneur.)_

## Conséquences

- La formule I9 devient réalisable : une formule à 2 tours dont le 2ᵉ est « par rang » donne
  des poules homogènes en rang.
- **Une épreuve existante se rejoue à l'identique** : sans `byRank`, rien ne change. Aucune
  migration de schéma, aucun nouvel événement, aucun nouveau champ d'événement.
- Le contrat ne gagne aucune opération : la nouvelle valeur passe par `setPhase`. La
  description de `updateCompetitionFormula` et `docs/MCP.md` (`npm run docs:mcp`) changent.
- Éditeur de formule : troisième option de « Répartition », libellé et aide dans les
  10 langues (`docs/I18N.md` régénéré).
- Documentation : `docs/FORMULES.md` (guide), `docs/FORMULES_TECHNIQUE.md`.
- Tests attendus :
  - `distributeFencersByRank` : blocs consécutifs, tailles inégales, une poule, plus de poules
    que de tireurs refusé en amont ;
  - `drawPools` et `generatePools` (moteur, MCP) au 2ᵉ tour : poules homogènes en rang ;
    `seeding` `cumulative` ; entrées directes en tête ; séparation reçue ignorée ;
    préparation enregistrée ;
  - contrôles de formule : refus au premier tour, refus en relais, admis en binômes, valeur
    inconnue, `null` ; mode expert ;
  - scission : admis au premier tour d'une branche et de l'épreuve fille ; tirage de la fille
    en blocs sur le rang hérité ;
  - classement du tour inchangé (même résultats, même classement qu'en serpentin) ;
  - écran de préparation : critères inactifs ; éditeur : option et aller-retour ; MCP.

## Alternatives écartées

- **Nombre de groupes réglable** (`levelGroups`, serpentin dans chaque groupe sur plusieurs
  poules) : un réglage en plus, et le nombre de poules n'est connu qu'à la préparation ;
  écarté par le mainteneur.
- **Échanges entre rangs voisins pour séparer les clubs** (o.68.2 aux frontières des blocs) :
  entame l'homogénéité qui fait l'objet du format ; écarté par le mainteneur.
- **Admettre `byRank` au premier tour** (ordre d'entrée) : l'ordre d'entrée tire au sort les ex
  aequo et les non classés ; des poules « de niveau » n'y auraient pas de sens. Écarté par le
  mainteneur, hors scission (voir « Contrôles de formule »).
- **Réutiliser `byLevel` avec le rang comme niveau** : `byLevel` range du plus faible au plus
  fort et lit le niveau déclaré des binômes ; un même nom pour deux règles prêterait à
  confusion.
- **Nouveau critère de séparation `byRank` dans la préparation** : changerait le format de
  `PoolsGenerated.preparation` (ADR-0066) sans rien apporter, la répartition étant lue dans la
  formule.
