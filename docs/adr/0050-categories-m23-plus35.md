# ADR-0050 — Les catégories d'épreuve M23 et +35 entrent dans `Category` (`U23`, `V35`), sans migration

- **Statut** : Acceptée (validée par le mainteneur le 2026-11-30) ; amendée le 2026-12-09 (export FFF `U23` → `m23`, code FFE `M23` du règlement sportif et de BellePoule ; validé par le mainteneur) ; amendée le 2026-12-14 (vétérans regroupés à l'import : catégorie la plus jeune, `VET` dames → `V35`, #2684 ; choix a + b validé par le mainteneur)
- **Date** : 2026-11-29
- **Tickets** : #2371, #1948, #2684 ; complète [ADR-0039](0039-scission-competitions-filles.md) et [ADR-0047](0047-modeles-federaux-selection.md)

## Contexte

- Le règlement sportif FFE fleuret 2025-2026 connaît deux catégories absentes de BPM
  (ADR-0047, constats) : **M23** (championnats de France M23, art. 22) et **+35** (vétérans
  dames, « +35 à V4 », 26.1 et 28.1).
- `Category` (`src/shared/types/index.ts`) est une énumération de **chaînes** : `U9` … `U20`,
  `SEN`, `V1` … `V4`. `competitions.category` et `fencers.category` sont des colonnes `TEXT`
  sans contrainte `CHECK` (migrations 1 et 53). Le `.bpm`, l'export XML et le journal portent
  le code tel quel ; aucun événement du journal ne porte la catégorie (ADR-0007 : identifiants
  seulement).
- Le contrat valide la catégorie d'épreuve par `z.enum(Category)` (`competitionSchema.ts`,
  `contractFormula.ts`, `contractStation.ts`) et celle du tireur par `FENCER_CATEGORIES`
  (`contractDef.ts`, ADR-0039).
- Décision du mainteneur (2026-11-29, #2371) : ajout à l'énumération, pas de catégorie libre.
- M23 et +35 **chevauchent** les tranches d'âge : un M20 et un senior de 20 à 22 ans
  peuvent tirer en M23 ; une dame de 35 ans et plus, senior ou vétérane, peut tirer en +35.

## Décision

**Représentation**

- On ajoute à `Category` deux valeurs de chaîne : **`U23 = 'U23'`** (libellé M23) et
  **`V35 = 'V35'`** (libellé +35). Les valeurs existantes ne changent pas : une base, un
  `.bpm` ou un XML existants se relisent à l'identique.
- Ordre d'affichage (ordre de déclaration de l'énumération, listes de l'écran, filtres) :
  `U9` … `U20`, **`U23`**, `SEN`, **`V35`**, `V1` … `V4`.
- Aucune migration de schéma : les colonnes `TEXT` reçoivent le nouveau code (ADR-0011 non
  concernée). Aucun format d'événement ne change.

**Catégorie d'épreuve seulement**

- `U23` et `V35` sont des catégories **d'épreuve** (`Competition.category`). La catégorie du
  **tireur** reste une tranche d'âge disjointe (ADR-0039) : `FENCER_CATEGORIES` et
  `AGE_CATEGORIES` (Mode Club compris) ne changent pas, le calcul d'après la date de naissance
  ne rend jamais `U23` ni `V35`, et une branche de scission par catégorie ne les propose pas
  (`splitCompetition`, éditeur de scission).
- Pas de règle d'âge d'admissibilité dans cette décision : l'inscription à une épreuve M23
  ou +35 reste libre, comme pour les autres catégories.

**Correspondances**

- En-tête fédéral `Categorie` (import XML de l'extranet) et nom de fichier : `M23`, `U23` →
  `U23` ; `+35`, `V35` → `V35`. Épreuve vétérans regroupée (en-tête, #2684) : catégorie la
  plus jeune du regroupement (`Vétéran 1 + 2`, `V12`, `V1-V2` → `V1` ; `V34`, `V3+V4` → `V3`) ;
  `VET` ou regroupement V1 à V4 (`V1-V4`…) dames → `V35`. Pas de liste de catégories sur
  l'épreuve ; le libellé d'origine reste dans les données fédérales et l'export XML le restitue.
  _(Amendé le 2026-12-14 : remplace « En-tête fédéral `Categorie` (import XML de l'extranet) et
  nom de fichier : `M23`, `U23` → `U23` ; `+35`, `V35` → `V35`. »)_
- Export XML (attribut `Categorie` de la compétition, à défaut d'en-tête fédéral) : `M23` et
  `+35`, relus à l'identique par l'import.
- Libellé court (PDF, liste des tireurs) : `M23`, `+35`. Libellés traduits : clés
  `categories.U23` et `categories.V35` des 10 langues.
- Scores par défaut : `U23` comme les seniors (5 / 15), `V35` comme les vétérans (5 / 10).
- Export FFF : `U23` → `m23` (code FFE `M23` en minuscules, comme `m17`), `V35` → `veteran`.
  _(Amendé le 2026-12-09 : remplace « Export FFF : `U23` → `senior`, `V35` → `veteran`. »)_
  Publication GREG : non publiable (code GREG
  inconnu), refus explicite comme pour une catégorie absente de la table.
- Durées de match (`shared/domain/durations`) : la clé porte le code (`U23`, `V35`) ; sans
  historique pour ce code, repli sur la clé sans catégorie, comme aujourd'hui.

**Contrat et MCP**

- Les opérations qui valident `z.enum(Category)` acceptent `U23` et `V35` ; c'est un
  élargissement, aucune valeur acceptée hier n'est refusée. Référence MCP régénérée
  (`npm run docs:mcp`).
- Les modèles « bpm » générés par catégorie gagnent leurs déclinaisons `U23` et `V35`
  (identifiants nouveaux ; les existants ne changent pas, ADR-0047).

## Conséquences

- Les modèles FFE qui dépendent de ces catégories (CdF M23, vétérans dames +35) deviennent
  possibles ; ils relèvent de l'épique #1948, pas de cette décision.
- Une épreuve M23 ou +35 ouverte dans une version antérieure de BPM affiche le code brut
  (`U23`, `V35`) et son contrat la refuse : pas de compatibilité descendante.
- Une règle d'âge d'admissibilité (avertir à l'inscription d'un tireur hors catégorie) pourra
  venir plus tard, dans le domaine, sans changer la représentation.

## Alternatives écartées

- **Catégorie libre (texte)** — écartée par le mainteneur : perd les libellés, l'ordre, les
  scores par défaut et la correspondance FFE.
- **Codes `M23` / `+35` comme valeurs** — rompt la convention `U…` des jeunes (libellé `M…`
  dérivé) ; `+` est fragile dans une clé de traduction et un identifiant de modèle.
- **`U23` et `V35` aussi pour le tireur** — chevauchement avec les tranches d'âge : la
  scission par catégorie, qui exige qu'une valeur n'appartienne qu'à une branche (ADR-0039),
  ne serait plus une partition.
- **Ajout en fin d'énumération** — inutile pour une énumération de chaînes, et l'ordre de
  déclaration sert d'ordre d'affichage.
