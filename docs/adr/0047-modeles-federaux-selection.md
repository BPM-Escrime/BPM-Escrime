# ADR-0047 — Modèles de formule fédéraux (FFE, FIE, ASL) par saison, statut de validation, et modèle proposé à la création selon l'en-tête fédéral

- **Statut** : Proposée
- **Date** : 2026-11-28
- **Tickets** : #1948 (lot 5, étape G3) ; précise [ADR-0033](0033-modeles-de-formule.md) (modèles fournis, `listFormulaTemplates`, `applyFormulaTemplate`) et [ADR-0036](0036-formule-v2-arbre-par-phase.md) (corps `formula` en v2) ; s'appuie sur [ADR-0002](0002-couches-et-dependances.md), [ADR-0044](0044-equipes-formule-v2.md), [ADR-0045](0045-tirage-du-tableau.md), [ADR-0046](0046-toutes-les-places-equipes-export.md)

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
- Arbitrage du mainteneur, 2026-11-28 :
  - le mainteneur fournit les règlements de la saison, et les valeurs ne sont écrites qu'à
    partir de ces documents ;
  - pas de variantes par effectif : la formule v2 s'adapte déjà à l'effectif (poules, taille du
    tableau, exempts) ;
  - la sélection automatique se fait à la création d'une épreuve, surtout à l'import d'un XML
    fédéral. La « Journée » ne crée pas d'épreuve : son point d'entrée fait l'objet d'un
    ticket ;
  - on étend les modèles fournis de l'ADR-0033, sans les renommer en « presets » et sans nouvel
    outil MCP (`suggest_formula` reste au lot 7).

## Décision

**Fichiers du catalogue**

- On range les modèles fédéraux dans `src/shared/domain/formula/presets/`, **un fichier par
  source et saison** : `ffe-2026-2027.ts`, `fie-2026-2027.ts`, `asl-2026-2027.ts`. Le domaine
  les assemble avec `bpmTemplates.ts` dans `providedTemplates()`.
- Chaque modèle fédéral porte un corps `formula` en v2 (ADR-0036). Il porte aussi sa `season`
  et sa `reference` : article, page ou lien du règlement fourni.
- On n'écrit aucune valeur fédérale sans document source fourni par le mainteneur. Un format
  dont la source manque n'est pas livré.

**Forme d'un modèle** : on étend `FormulaTemplate` (amendement de l'ADR-0033)

- `applies` gagne deux critères facultatifs :
  - `domains` : domaines de l'en-tête fédéral (`I`, `N`, `R`, `L`, `C`) ;
  - `championship` : motif, sous forme de texte, comparé sans casse au champ `Championnat` de
    l'en-tête (par exemple `N1|Nationale 1`).
- `validation` : `'to_validate'` ou `'validated'`, avec en plus, quand le modèle est validé,
  `validatedBy` (fonction : arbitre ou DT) et `validatedOn` (date). Un modèle fédéral naît
  `'to_validate'`. Il ne passe `'validated'` qu'après relecture par un arbitre ou un DT, sur
  indication du mainteneur.
- Les modèles « bpm » et personnels n'ont pas de `validation` : ils ne revendiquent aucun
  règlement.
- **Pas de variantes par effectif** : un modèle a une seule formule.

**Test de chaque modèle fourni**

- Un test charge chaque modèle fourni et le juge par les contrôles de formule (`formulaV2Issues`,
  `teamFormulaIssues`) : aucune remarque bloquante.
- Pour chaque modèle fédéral, le test vérifie sur des effectifs donnés le nombre de poules, la
  taille du tableau et le nombre de matchs attendus (simulation existante). Les valeurs
  attendues viennent du règlement cité.

**Modèle proposé à la création** (domaine pur, `shared/domain/formula/templateSelection.ts`)

- `suggestTemplates(templates, context)` classe les modèles compatibles avec le contexte de
  l'épreuve. Le contexte comprend l'arme, la catégorie, le type et, s'il existe, l'en-tête
  fédéral.
- **Score** : un modèle incompatible (arme, catégorie, type) est écarté. Parmi les autres, le
  score compte les critères satisfaits, du plus fort au plus faible :
  1. `championship` ;
  2. `domains` ;
  3. catégorie et arme explicites (et non « toutes ») ;
  4. modèle validé plutôt qu'à valider ;
  5. saison la plus récente.

  À score égal, l'ordre du catalogue décide. Sans en-tête fédéral, le premier modèle est le
  « standard » actuel (ADR-0033, inchangé).

- **Raison** : chaque modèle proposé porte la liste des critères satisfaits. L'écran l'affiche,
  par exemple « Championnat N1 · domaine national · équipes · épée ».
- `listFormulaTemplates` reçoit en entrée facultative l'en-tête fédéral (`federal`). Sa sortie
  garde `standardId` et ajoute, pour chaque modèle, `score` et `reasons`. Le classement est
  celui de `suggestTemplates`.

**Écran**

- À l'import d'un XML fédéral dans « Nouvelle compétition », le modèle le mieux classé est
  choisi par défaut, avec sa raison. Le DT peut en choisir un autre, ou une formule libre. Le
  retour au standard quand le contexte change (Q21) vaut aussi pour la proposition fédérale.
- Un modèle `'to_validate'` porte un badge « À valider » dans le sélecteur et sur la formule de
  l'épreuve. Il reste utilisable.
- Le badge Standard / Adaptée / Libre est inchangé (ADR-0033).

**Hors de cette décision**

- Le point d'entrée de création d'épreuves depuis la « Journée » fait l'objet d'un ticket (#2369).
- L'outil MCP de suggestion (`suggest_formula`) et `docs/FORMULES.md` complet relèvent du lot 7
  (étape G6). Le MCP lit déjà les modèles par `list_formula_templates`, qui gagne `score` et
  `reasons`.

## Conséquences

- Une épreuve créée depuis un XML fédéral reçoit d'emblée une formule proposée, avec sa raison.
  Le DT garde la main.
- Le catalogue fédéral grandit au rythme des règlements fournis. Tant qu'aucun document n'est
  fourni, seul le mécanisme est livré : sélection, raison, statut et test du catalogue.
- Les modèles « bpm » ne changent pas. Une épreuve existante garde son `formulaOrigin`, et son
  badge ne change pas.
- Aucune migration de schéma.
- **Revue de saison** : un nouveau fichier par saison. L'ancien reste lisible pour les épreuves
  qui le citent.
- Tests attendus :
  - chaque modèle fourni sans remarque bloquante ;
  - modèles fédéraux : poules, tableau et matchs par effectif ;
  - `suggestTemplates` : critères, ordre, raisons ; sans en-tête, le standard actuel ;
  - `listFormulaTemplates` avec `federal` ;
  - écran : proposition à l'import, raison et badge « À valider ».
