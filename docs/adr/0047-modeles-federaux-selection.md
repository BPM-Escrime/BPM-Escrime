# ADR-0047 — Modèles de formule fédéraux (FFE, FIE, ASL) par saison, statut de validation, et modèle proposé à la création selon l'en-tête fédéral

- **Statut** : Acceptée (validée par le mainteneur le 2026-11-28) ; amendée le 2026-11-28 (score : `genders` ne compte pas pour un modèle dont le championnat n'est pas reconnu ; validé par le mainteneur) ; amendée le 2026-11-29 (classement par groupe, fournis puis personnels ; modèles bpm retirés en G0 gardés pour l'origine ; validé par le mainteneur) ; amendée le 2026-11-29 (formule mixte A et nationales fleuret sur 1,5 jour livrées en G5 ; validé par le mainteneur) ; amendée le 2026-11-29 (constat des exports réels ; motif `championship` cherché aussi dans le titre de l'épreuve, `title` ; étape G4 ; validé par le mainteneur) ; amendée le 2026-12-11 (niveau de l'épreuve tiré du `Domaine`, du `Niveau` et du titre ; un modèle d'un autre niveau est déclassé ; #2677 ; validé par le mainteneur) ; amendée le 2026-12-14 (standard « bpm » Sabre Laser individuel avec 3e place, livret 2 IX.2.4 ; une épreuve existante de l'ancien standard passe « Adaptée » ; #2370 ; validé par le mainteneur le 2026-12-14) ; amendée le 2026-12-15 (RS épée 2025-2026 fourni : modèles FFE épée dans `ffe-2025-2026-epee.ts`, un fichier par règlement et saison ; barrage admis dans le catalogue ; #2356 ; validé par le mainteneur le 2026-12-15)
- **Date** : 2026-11-28
- **Tickets** : #1948 (lot 5, étape G3) ; #2677 (niveau de l'épreuve, amendement du 2026-12-11) ; #2370 (3e place du standard Sabre Laser, amendement du 2026-12-14) ; précise [ADR-0033](0033-modeles-de-formule.md) (modèles fournis, `listFormulaTemplates`, `applyFormulaTemplate`) et [ADR-0036](0036-formule-v2-arbre-par-phase.md) (corps `formula` en v2) ; s'appuie sur [ADR-0002](0002-couches-et-dependances.md), [ADR-0044](0044-equipes-formule-v2.md), [ADR-0045](0045-tirage-du-tableau.md), [ADR-0046](0046-toutes-les-places-equipes-export.md)

## Contexte

- Les modèles fournis (ADR-0033) se résument à un seul fichier, `presets/bpmTemplates.ts`.
  Il compte environ 200 modèles « bpm » (standard, 2 tours, poules seules, par arme, catégorie
  et type), sans `season` ni `reference`. `OFFICIAL_TEMPLATES` (`tournamentTemplates.ts`)
  n'est plus lu.
- `FormulaTemplate.applies` ne connaît que l'arme, la catégorie et le type (individuel ou
  équipes). L'en-tête fédéral (#1938, `FederalCompetitionInfo` : `type`, `domain` I/N/R/L/C,
  `championship`, `category`, `weapon`) est lu à l'import, mais **aucune formule n'est
  proposée** à partir de lui. Le modèle « standard » suit seulement l'arme, la catégorie et le
  type.
- Les briques des formats fédéraux sont maintenant là :
  - équipes dans la formule (ADR-0044) ;
  - tirage du tableau (ADR-0045) ;
  - toutes les places, avec une borne (ADR-0046).
- Le contenu réglementaire (tailles de poules, qualifiés, places tirées, mode de tirage) change
  chaque saison et doit citer sa source. Une erreur d'interprétation fausse une épreuve.
- **Documents fournis** par le mainteneur (2026-11-28), vérifiés article par article :
  - FIE : Règlement d'organisation, août 2026 (chapitre des formules, o.66 à o.104, identique
    à la version de décembre 2025) ;
  - FFE : règlement sportif **fleuret** 2025-2026, mis à jour le 01-09-2025. Il renvoie à la
    FIE pour tout ce qu'il ne précise pas (art. 1) ;
  - FFE : règlement sportif **épée** 2025-2026, version du 11-09-2025, fourni par le mainteneur
    le 2026-12-15 (#2356). Le règlement sabre n'est pas fourni. _(Amendé le 2026-12-15 :
    remplace, à la fin du point fleuret, « Les règlements épée et sabre ne sont pas
    fournis ».)_
  - ASL (Sabre Laser) : livrets 0, 2 et 3 de septembre 2026, cahier technique v02.7.2. Le
    livret 2 (XII) annonce la compétition par équipes « à venir ».
- Constats de la vérification :
  - les formules FFE diffèrent entre dames et hommes (RS fleuret 19.1/19.2, 21.3/21.4,
    23.1/23.2, 24.2/24.4) ;
  - chez les vétérans FFE, le nombre de tours dépend de l'effectif (26.1, 28.1) ;
  - les catégories M23 (22) et +35 (26.1) n'existent pas dans BPM ;
  - le libellé exact du champ `Championnat` de l'extranet n'est donné par aucun règlement.
- Constat sur des exports réels, 2026-11-29 (étape G4) _(ajout du 2026-11-29)_ :
  - deux fichiers d'inscription de l'extranet (`BaseCompetitionIndividuelle`,
    `BaseCompetitionParEquipes`) et deux fichiers de résultats Engarde portent
    `Championnat="FFE"`, ou rien ; le niveau de l'épreuve est dans `TitreLong` (« Epreuve
    National(e) 3 », « Epreuve National(e) Demi-finale des championnats de France par
    équipe ») ;
  - les fichiers d'inscription n'ont pas de section `<Phases>` ; celle des fichiers de
    résultats n'est pas lue pour reconstruire une formule (arbitrage du mainteneur, G4 limitée
    au constat).
- Constat du rejeu des Challenges des Titans, 2026-12-11 (#2677) _(ajout du 2026-12-11)_ :
  - les 32 fichiers BellePoule (`.cotcot`) portent `Championnat="FFE"`, `Niveau="L"` (code
    GREG : CID) et un `TitreLong` « Epreuve Régional(e) 3 … ER3 ». Aucun ne porte `Domaine` ;
  - seul `Domaine` est lu pour le critère `domains`. Aucun modèle ne perd donc de point, et un
    modèle fédéral passe devant le standard dans 25 fichiers sur 32 :
    - la nationale FFE sur 1,5 jour en M17 et M20 hommes (sexe, catégorie et arme explicites,
      saison : 21 points) ;
    - ailleurs, les modèles FIE, qui gagnent seulement par la saison (5 points contre 4) ;
  - arbitrage du mainteneur, 2026-12-11 :
    - un modèle d'un autre niveau reste proposé, mais après les autres : il est déclassé, pas
      écarté ;
    - le niveau combine `Domaine`, `Niveau` et titre ;
    - pas de modèle régional FFE.
- Arbitrage du mainteneur, 2026-11-28 :
  - le mainteneur fournit les règlements de la saison, et les valeurs ne sont écrites qu'à
    partir de ces documents ;
  - pas de variantes par effectif : la formule v2 s'adapte déjà à l'effectif (poules, taille du
    tableau, exempts) ; une formule qui change de structure selon l'effectif devient un modèle
    par tranche d'effectif ;
  - la sélection automatique se fait à la création d'une épreuve, surtout à l'import d'un XML
    fédéral. La « Journée » ne crée pas d'épreuve : son point d'entrée fait l'objet d'un
    ticket ;
  - on étend les modèles fournis de l'ADR-0033, sans les renommer en « presets » et sans nouvel
    outil MCP (`suggest_formula` reste au lot 7).

## Décision

**Fichiers du catalogue**

- On range les modèles fédéraux dans `src/shared/domain/formula/presets/`, **un fichier par
  règlement et saison**, la saison étant celle du document fourni : `fie-2026-2027.ts`,
  `ffe-2025-2026.ts` (fleuret), `ffe-2025-2026-epee.ts` (épée), `asl-2026-2027.ts`. Le domaine
  les assemble avec `bpmTemplates.ts` dans `providedTemplates()`. _(Amendé le 2026-12-15 :
  remplace « un fichier par source et saison » et la liste sans `ffe-2025-2026-epee.ts` ; la
  FFE publie un règlement par arme.)_
- Chaque modèle fédéral porte un corps `formula` en v2 (ADR-0036). Il porte aussi sa `season`
  et sa `reference` : article, page ou lien du règlement fourni.
- On n'écrit aucune valeur fédérale sans document source fourni par le mainteneur. Un format
  dont la source manque n'est pas livré.

**Forme d'un modèle** : on étend `FormulaTemplate` (amendement de l'ADR-0033)

- `applies` gagne quatre critères facultatifs :
  - `domains` : domaines de l'épreuve (`I`, `N`, `R`, `L`, `C`), comparés au niveau de
    l'épreuve (`competitionLevel`, plus bas) _(amendé le 2026-12-11 : remplace « domaines de
    l'en-tête fédéral (`I`, `N`, `R`, `L`, `C`) »)_ ;
  - `championship` : motif, sous forme de texte (par exemple `N1|Nationale 1`), cherché dans
    le champ `Championnat` de l'en-tête, puis dans le titre de l'épreuve (`TitreLong`), sans
    casse ni accents, mot entier ; la raison affiche l'alternative trouvée _(amendé le
    2026-11-29 : remplace « comparé sans casse au champ `Championnat` de l'en-tête (par exemple
    `N1|Nationale 1`). Les motifs sont à confirmer sur des XML réels de l'extranet »)_. Aucun
    motif n'est ajouté pour « Epreuve National(e) N » : c'est une épreuve du circuit national,
    pas un championnat N1, N2 ou N3 ;
  - `genders` : sexes de l'épreuve (dames, hommes, mixte) ;
  - `entries` : tranche d'effectif `{ min?, max? }`, lue seulement quand l'effectif est connu
    (import d'un fichier d'inscrits). Elle remplace les variantes par effectif.
- `validation` : `'to_validate'` ou `'validated'`, avec en plus, quand le modèle est validé,
  `validatedBy` (fonction : arbitre ou DT) et `validatedOn` (date). Un modèle fédéral naît
  `'to_validate'`. Il ne passe `'validated'` qu'après relecture par un arbitre ou un DT, sur
  indication du mainteneur.
- Les modèles « bpm » et personnels n'ont pas de `validation` : ils ne revendiquent aucun
  règlement.
- **Pas de variantes par effectif** : un modèle a une seule formule. Une formule dont la
  structure change avec l'effectif s'écrit en plusieurs modèles, chacun avec sa tranche
  `entries`.

**Test de chaque modèle fourni**

- Un test charge chaque modèle fourni et le juge par les contrôles de formule (`formulaV2Issues`,
  `teamFormulaIssues`) : aucune remarque bloquante.
- Pour chaque modèle fédéral, le test vérifie sur des effectifs donnés le nombre de poules, la
  taille du tableau et le nombre de matchs attendus (simulation existante). Les valeurs
  attendues viennent du règlement cité.

**Modèle proposé à la création** (domaine pur, `shared/domain/formula/templateSelection.ts`)

- `suggestTemplates(templates, context)` classe les modèles compatibles avec le contexte de
  l'épreuve. Le contexte comprend l'arme, la catégorie, le type, s'il existe l'en-tête
  fédéral, et le titre de l'épreuve (`title`) _(amendé le 2026-11-29 : remplace « l'arme, la
  catégorie, le type et, s'il existe, l'en-tête fédéral »)_.
- **Niveau de l'épreuve** _(ajouté le 2026-12-11, #2677)_ : `competitionLevel(federal, title)`
  (domaine pur, `shared/domain/formula/`) donne l'ensemble des domaines possibles de l'épreuve
  (`I`, `N`, `R`, `L`, `C`), d'après le premier indice connu. Les indices suivants ne sont pas
  lus. Un indice qui ne dit rien (`X`, titre sans motif) n'est pas un indice connu : on passe
  au suivant.
  1. `Domaine` de l'en-tête (`I`, `N`, `R`, `L`, `C`) : ce domaine seul ;
  2. sinon `Niveau`, code GREG d'un fichier BellePoule ou BPM - Escrime, lu dans l'en-tête comme
     `federal.level` :
     - `IE` et `A` donnent `I` ;
     - `F` et `CN` donnent `N` ;
     - `Z` donne `R`, et `L` donne `L` ;
     - `X` (« Autre ») ne dit rien ;
  3. sinon le titre de l'épreuve (`title`, puis `TitreLong`), sans casse ni accents, mot
     entier. Le premier groupe trouvé, dans cet ordre, l'emporte :
     - `I` : « international(e) », « coupe du monde », « championnat(s) du monde »,
       « championnat(s) d'Europe » ;
     - `N` : « national(e) », « circuit national », « championnat(s) de France » ;
     - `R`, `L`, `C` : « régional(e) », « départemental(e) », « interdépartemental(e) »,
       « ligue », « CID », `ER` suivi d'un chiffre ;
  4. sinon le niveau est inconnu.

  `FederalCompetitionInfo` et `FederalSchema` gagnent `level`, texte facultatif : le code GREG
  brut de l'attribut `Niveau` (`IE`, `CN`, `L`…), à ne pas confondre avec l'ensemble de
  domaines que rend `competitionLevel`. `listFormulaTemplates` ne gagne pas d'entrée : `level` arrive dans `federal`. Le niveau
  GREG (`gregLevel`, `levelFromFederalDomain`) ne change pas.

- **Score** : un modèle incompatible (arme, catégorie, type) est écarté. Parmi les autres, le
  score compte les critères satisfaits, du plus fort au plus faible :
  1. `championship` ;
  2. `domains` ;
  3. `genders` ;
  4. `entries` ;
  5. catégorie et arme explicites (et non « toutes ») ;
  6. modèle validé plutôt qu'à valider ;
  7. saison la plus récente.

  Un critère `genders` ou `entries` contraire au contexte connu écarte le modèle ; inconnu, il
  ne compte pas. Un modèle qui porte un motif `championship` non reconnu par l'en-tête ne
  gagne pas de point sur `genders` : les fichiers de l'extranet portent `Championnat="FFE"`,
  et un modèle de championnat ne doit pas l'emporter sur le seul sexe. _(Amendé le 2026-11-28 :
  ajoute cette phrase.)_

  Le critère `domains` compte quand un domaine du modèle appartient au niveau de l'épreuve.
  _(Ajouté le 2026-12-11 : précise la définition de `domains` amendée plus haut.)_

  **Domaine contraire** _(ajouté le 2026-12-11, #2677)_ : un modèle est déclassé quand le niveau
  de l'épreuve est connu et qu'aucun de ses `domains` n'y appartient. Il reste proposé, avec son
  score et ses raisons, mais il passe après tous les modèles non contraires de son groupe. Sont
  hors de cette règle :
  - un modèle sans `domains` : il n'est jamais contraire ;
  - un niveau inconnu : le classement ne change pas.

  Quand le niveau de l'épreuve est connu et qu'aucun modèle non contraire ne satisfait un
  critère fédéral (`championship`, `domains`, `genders`, `entries`), le standard du contexte
  passe en tête, comme sans en-tête fédéral. Niveau inconnu : cette règle ne s'applique pas.
  Tous les modèles fédéraux du catalogue portent `I` ou `N`. Une épreuve régionale ou
  départementale reçoit donc le standard, et le DT peut toujours choisir un modèle fédéral. De
  même, une épreuve `N` déclasse les modèles FIE (`I`), et une épreuve `I` les modèles FFE
  (`N`).

  Le classement se fait à l'intérieur de chaque groupe : les modèles fournis d'abord, puis les
  modèles personnels (ADR-0033, « Fournis puis personnels »). À score égal, l'ordre du catalogue
  décide. Sans en-tête fédéral, le premier modèle est le « standard » actuel (ADR-0033,
  inchangé). _(Amendé le 2026-11-29 : remplace « À score égal, l'ordre du catalogue décide. » ;
  le score ne fait pas passer un modèle personnel devant un modèle fourni.)_

- **Raison** : chaque modèle proposé porte la liste des critères satisfaits. L'écran l'affiche,
  par exemple « Championnat N1 · domaine national · équipes · épée ».
- `listFormulaTemplates` reçoit en entrées facultatives l'en-tête fédéral (`federal`) et le
  titre de l'épreuve (`title`) _(amendé le 2026-11-29 : remplace « en entrée facultative
  l'en-tête fédéral (`federal`) »)_. Sa sortie
  garde `standardId` et ajoute, pour chaque modèle, `score` et `reasons`. Le classement est
  celui de `suggestTemplates`.

**Livré en G5** (ADR-0048, tous `'to_validate'`) : FIE formule « mixte A » (exemptés, tableau
préliminaire, tableau de 64 en trois blocs, o.83-o.88) ; FFE fleuret nationales sur 1,5 jour,
M17 dames (19.1.1 : 17 entrées directes + 32 = 49) et M17/M20 hommes (19.2.1 : 34 entrées
directes + 64 = 98). Le #2357 décrit l'épée (32 + 64 = 96) : livrée avec le RS épée (19.2,
ci-dessous). Le barrage ([ADR-0049](0049-barrage-ex-aequo.md)) entre dans le catalogue quand
le règlement le demande : FIE « mixte A » (o.86.2), nationale FFE épée M17 / M20 hommes
(19.2). _(Ajouté le 2026-11-29 ; « Non livré » est réécrit à sa place. Amendé le 2026-12-15 :
remplace « , dont le règlement n'est pas fourni. Le barrage reste hors catalogue. »)_

**Livré avec le RS épée** (#2356, tous `'to_validate'`) _(ajouté le 2026-12-15)_ :
`ffe-2025-2026-epee.ts`, arme épée seulement : nationale dames sur 1 jour (18.3, 19.1, 23.1) ;
Semaine de l'épée hommes (18.1, 18.3) ; nationale M17 / M20 hommes sur 1,5 jour, au-delà de 96
inscrits (19, 19.2 : qualificative, 32 entrées directes + 64 = 96, barrage à la coupe) ; CdF
M17 / M20 N1, N2 hommes, N2 dames, N3 hommes (21.1-21.4) ; CdF seniors N1, N2, N3 (25.1-25.4) ;
Challenge M13 et Fête des Jeunes M15 (16.1-16.2, 17.1.3-17.1.4) ; équipes seniors finale N1 et
N2, N3, M17 / M20 finale N1 et N2, N3 (26.1-26.2, 21.5) ; nationale épée hommes senior, qualificative et nationale (9.2, 23.2 : entrées par
numéro de série et X qui complète les 96, [ADR-0082](0082-entrees-par-numero-de-serie.md)). Non
livré : nationale M17 / M20 hommes
de 96 inscrits ou moins (19 : « une journée, sans épreuve qualificative », formule non donnée) ;
M23, vétérans, Fête des Jeunes M15 et M13 par équipes, vétérans par équipes, équipes
seniors dames N1 et N2 (24.1), ½ finales seniors hommes (24.2) et M17 / M20 par équipes (20.1).

**Catalogue livré en G3** (tous `'to_validate'`)

- **FIE** (`fie-2026-2027.ts`) :
  - individuel « mixte B » : Championnats du monde et Coupe du monde juniors et cadets,
    championnats de zone (o.67, o.68, o.72, o.73, o.76, o.89-o.94) ;
  - individuel vétérans, sans éliminé après les poules (o.118) ;
  - équipes, Championnats du monde : tableau seul, 3 titulaires et 1 remplaçant, ordre FIE,
    tirage strict, non classées tirées au sort (`teamEntryRanking: 'entered'`), toutes les
    places jusqu'à la 16e (o.97-o.99, annexe B) ;
  - équipes, Coupe du monde : comme les Championnats du monde, avec le tirage par paires après
    4 têtes placées (`drawHeads: 4`, o.100, o.102.1) ;
  - équipes vétérans : 3 titulaires et 2 remplaçants, relais à 45 touches, 3e place, places
    jusqu'à la 16e (o.119.2), placement au rang saisi.
- **FFE fleuret** (`ffe-2025-2026.ts`, arme fleuret seulement) :
  - individuel : nationale sur 1 jour et Semaine du fleuret (18.3, 19.1.2, 19.2.2, 23.1
    province) ; CdF M17/M20 N1 et N2 hommes (21.1-21.2) ; CdF M17/M20 N2 dames et N3 hommes
    (21.3-21.4) ; CdF seniors N1 et N2 hommes, tableau sans poule (24.1-24.2) ; CdF seniors N2
    dames (24.3) ; CdF seniors N3 hommes (24.4) ; Challenge M13 et Fête des Jeunes M15,
    demi-finale et finale (16.1, 17.1.3-17.1.4) ;
  - équipes : CdF seniors N1 et N2 hommes, sans poule, tirage par paires, toutes les places
    (25.1, 9.2.2) ; CdF seniors N2 dames et N3 hommes, 3e place et places 5 à 8 (25.2-25.3) ;
    demi-finale M17/M20, places tirées à partir du tableau de 16 (20) ; finale M17/M20
    (21.5.1) ; N3 M17/M20 (21.5.2-21.5.3). Rang d'entrée : `teamEntryRanking: 'ffe'`
    (9.2.1), sauf N1 et N2 seniors, au rang saisi (9.2.2).
- **ASL** (`asl-2026-2027.ts`, individuel seulement) : ASL Compétition, épreuve nationale
  senior (X.2), internationale (X.3), CFSL senior à 40 qualifiés (X.4) et CFSL M17 (XI.2) :
  poules au classement national avec séparation par club puis par région, tableau strict avec
  3e place (IX.2, IX.5). Pratique mixte (livret 2, I).
- **Non livré, faute de brique ou de source** :
  - FIE : équipes de zone (départage des non classées par l'épreuve
    individuelle, o.102.2) ; Jeux olympiques (o.95) ; _(Amendé le 2026-11-29 : remplace « FIE :
    formule « mixte A » (exemptés, tableau préliminaire, tableau de 64 en trois blocs, o.83-o.88, étape G5) ;
    équipes de zone … », livrée en G5)_
  - FFE : nationales seniors avec qualificative (23.1 Île-de-France, 23.2 : entrées par les
    classements FIE et FFE, nombre de qualifiés variable) ; _(Amendé le 2026-11-29 : remplace « FFE :
    épreuves sur 1,5 jour avec qualificative (19.1.1, 19.2.1, 23.1 Île-de-France, 23.2) » ; 19.1.1 et 19.2.1 livrés
    en G5, 23.1 Île-de-France et 23.2 restent non livrés, faute du nombre de qualifiés ;
    amendé le 2026-12-15 : ces deux nationales s'entendent au **fleuret** ; l'épée 23.2 est
    livrée avec l'[ADR-0082](0082-entrees-par-numero-de-serie.md), voir « Livré avec le RS
    épée »)_
    CdF M23 et vétérans (catégories absentes, tableaux par catégorie) ; Fête des Jeunes
    M15 par équipes (décalage par ligue, tableau B) ; M13 mixte par équipes (8 relais par
    sexe) ; vétérans par équipes (formule laissée au DT) ; toutes les épreuves de sabre
    (règlement non fourni) ; épée : voir « Livré avec le RS épée » _(amendé le 2026-12-15 :
    remplace « toutes les épreuves d'épée et de sabre (règlements non fournis) »)_ ;
  - ASL : formule Quest (Quest, Quest à 8, tableau de 4, classement de VIII.5), pré-tournoi
    (barrage), toute épreuve par équipes.

**Standard « bpm » Sabre Laser** _(ajouté le 2026-12-14, #2370)_

- Le standard « bpm » Sabre Laser individuel (`bpm/L/<catégorie>/ind/standard`) tire la 3e
  place. Source : livret 2 ASL, IX.2.4 et VIII.2.4, « On tire la 3e place ». Le standard suit
  toujours les réglages de création (`buildDefaultCompetitionSettings`, ADR-0033). Ces réglages
  portent donc `thirdPlaceMatch` vrai pour le Sabre Laser individuel.
- Le modèle « bpm » Sabre Laser individuel « 2 tours de poules + tableau »
  (`bpm/L/<catégorie>/ind/two_rounds`) suit le standard : il a un tableau, donc il tire la 3e
  place. Le modèle « poules seules » (`…/ind/pools_only`) n'a pas de tableau : il garde
  `thirdPlaceMatch` faux, et son badge ne change pas.
- Le Sabre Laser par équipes ne change pas : pas de 3e place. Le livret 2 (XII) annonce la
  compétition par équipes « à venir » et ne donne pas de règle. Les armes olympiques ne changent
  pas non plus.
- Le modèle garde son identifiant, et il n'y a pas de modèle retiré pour l'ancien corps. Une
  épreuve existante créée par l'ancien standard, ou par l'ancien « 2 tours », garde sa formule,
  sans 3e place. Son badge
  passe de « Standard » à « Adaptée », avec l'écart « 3e place ». Le badge signale ainsi l'écart
  au règlement. Le DT peut tirer la 3e place ou garder la formule.
- Ce n'est pas un modèle fédéral : pas de `validation`, ni de `season`, ni de `reference`.

**Écran**

- À l'import d'un XML fédéral dans « Nouvelle compétition », le modèle le mieux classé est
  choisi par défaut, avec sa raison. Le DT peut en choisir un autre, ou une formule libre. Le
  retour au standard quand le contexte change (Q21) vaut aussi pour la proposition fédérale.
- Un modèle `'to_validate'` porte un badge « À valider » dans le sélecteur et sur la formule de
  l'épreuve. Il reste utilisable.
- Le badge Standard / Adaptée / Libre est inchangé (ADR-0033).

**Hors de cette décision**

- Le point d'entrée de création d'épreuves depuis la « Journée » fait l'objet d'un ticket (#2369).
- Les catégories M23 et +35 font l'objet d'un ticket (#2371).
- L'outil MCP de suggestion (`suggest_formula`) et `docs/FORMULES.md` complet relèvent du lot 7
  (étape G6). Le MCP lit déjà les modèles par `list_formula_templates`, qui gagne `score` et
  `reasons`.

## Conséquences

- Une épreuve créée depuis un XML fédéral reçoit d'emblée une formule proposée, avec sa raison.
  Le DT garde la main.
- Le catalogue fédéral grandit au rythme des règlements fournis. Tant qu'aucun document n'est
  fourni, seul le mécanisme est livré : sélection, raison, statut et test du catalogue.
- G3 ne change pas les modèles « bpm ». Ceux que G0 a retirés (épreuves par équipes en épée,
  fleuret et sabre : « 2 tours » et « poules seules », formules refusées par l'ADR-0044) restent
  connus pour l'origine d'une épreuve, sans être proposés ni appliqués. Une épreuve existante
  garde son `formulaOrigin`, et son badge ne change pas. _(Amendé le 2026-11-29 : remplace
  « Les modèles « bpm » ne changent pas. ».)_ Exception, venue de #2370 et non de G3 : le
  standard Sabre Laser individuel, et son « 2 tours », tirent la 3e place. Une épreuve de
  l'ancien standard ou de l'ancien « 2 tours » passe « Adaptée » (voir « Standard « bpm » Sabre
  Laser »). _(Ajouté le 2026-12-14, #2370.)_
- Une épreuve régionale importée d'un fichier BellePoule ou de l'extranet reçoit le standard en
  tête, et non plus un modèle national ou FIE. _(Ajouté le 2026-12-11.)_
- Aucune migration de schéma. `federal.level` est facultatif : une épreuve existante n'en a pas
  besoin. _(Ajouté le 2026-12-11 : « `federal.level` est facultatif… ».)_
- **Revue de saison** : un nouveau fichier par saison. L'ancien reste lisible pour les épreuves
  qui le citent.
- Tests attendus :
  - chaque modèle fourni sans remarque bloquante ;
  - modèles fédéraux : poules, tableau et matchs par effectif ;
  - `suggestTemplates` : critères, ordre, raisons ; sans en-tête, le standard actuel ;
  - `listFormulaTemplates` avec `federal` et `title` _(amendé le 2026-11-29 : remplace « avec
    `federal` »)_ ; motif reconnu dans le titre ; titre sans en-tête fédéral : standard en tête ;
  - `competitionLevel` _(ajouté le 2026-12-11)_ :
    - priorité `Domaine`, puis `Niveau`, puis titre ;
    - chaque code GREG ;
    - les motifs du titre, dont « Epreuve Régional(e) 3 … ER3 » et « Epreuve National(e) 3 » ;
    - `Niveau="X"` : le titre est lu ; `X` et titre sans motif, ou aucun indice : niveau
      inconnu ;
  - `suggestTemplates` avec un niveau _(ajouté le 2026-12-11)_ :
    - en-tête du constat des Titans (`Niveau="L"`, `Championnat="FFE"`) : standard en tête, et
      les modèles FFE et FIE gardés après lui ;
    - épreuve `N` : modèles FIE après les modèles non contraires ;
    - niveau inconnu : classement inchangé ;
  - lecture de `Niveau` dans `federal.level` par `parseCompetitionHeader` _(ajouté le
    2026-12-11)_ ;
  - écran : proposition à l'import, raison et badge « À valider » ;
  - standard Sabre Laser _(ajouté le 2026-12-14, #2370)_ :
    - réglages de création : 3e place en individuel, pas par équipes ;
    - standard individuel avec 3e place, par équipes sans, pour chaque catégorie ;
    - « 2 tours » individuel avec 3e place, « poules seules » sans ; épreuve « poules seules »
      existante : badge inchangé ; épreuve « 2 tours » sans 3e place : « Adaptée » ;
    - épreuve de l'ancien standard sans 3e place : « Adaptée », seul écart la 3e place.
