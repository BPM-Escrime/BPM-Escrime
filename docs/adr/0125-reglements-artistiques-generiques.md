# ADR-0125 — Règlements artistiques et techniques : profil générique en données, bibliothèque du poste, format `.choreg`

- **Statut** : Acceptée (2026-12-31, validation déléguée par l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») _(Amendé le 2026-12-31 : remplace « le point marqué « suspendu » attend le lot qui livre son amendement »)_ ; amendée le 2026-12-31 (lot S5 : A4, A5, A8 et A12 livrés ; § 1 : un repère hors calcul ne rend pas une note provisoire ; § 3, § 5 et § 6 précisés : seul un règlement que BPM sait noter de bout en bout se pose sur une épreuve ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR », message du 2026-12-31) ; amendée le 2026-12-31 (lot S6 : A6 livré, plus aucun point suspendu ; § 9 précisé ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR », message du 2026-12-31) ; amendée le 2026-12-31 (§ 6 et § 10 : la Chorégraphie générique se note de bout en bout ; demandée par l'utilisateur : « oui, code la notation Kata et Chorégraphie r2 » ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») ; amendée le 2026-12-31 (§ 1, § 3, § 6, § 7, § 9 et § 10 : le Kata se note de bout en bout, connexions déclarées comprises ; demandée par l'utilisateur : « oui, code la notation Kata et Chorégraphie r2 » ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») ; amendée le 2027-01-01 (§ 11, « Choix sur les points ouverts » et titre du tableau hors socle : la partie hors socle n'attend plus la suite de #3081, ADR-0127 ; choix de l'utilisateur : « Tout le reste », « Je conçois sans la suite de l'auteur » ; texte avant/après du § 11 validé : « Valide tout »)
- **Date** : 2026-12-31
- **Tickets** : #3081 ; épique #2302 ; complète [ADR-0027](0027-choregraphies-document-bibliotheque.md), [ADR-0087](0087-escrime-artistique-domaine-profils.md), [ADR-0088](0088-escrime-artistique-journal-contrat.md), [ADR-0089](0089-import-chore-prestation-artistique.md)

## Contexte

#3081 demande une refonte Kata, Chorégraphie et Classique. Sa suite (ordres de passage, appairage,
conduite, résultats, exports, tablettes, formules, plan en 5 lots, critères d'acceptation) est
annoncée « dans le commentaire ci-dessous » ; ce commentaire n'existe pas. Cette ADR ne traite que
le **socle** : règlement, stockage, échange, lecteur `.chore`.

État du code :

- Trois profils figés (`profiles.ts:13`, `:32`, `:52`), pas deux : #3081 ignore
  `laser-art-proposal-2026` ([ADR-0124](0124-sl-artistique-elements-annonces.md)).
- Le règlement est éclaté : barème dans `profiles.ts`, durées dans `timing.ts` (table par
  identifiant), cartons et seuils dans `incidents.ts` (par formule), formule dans
  `performanceScore.ts`. Aucun Kata noté.
- Le journal ne garde que `profileId` (`artisticState.ts:225`), pas la version, alors
  qu'ADR-0087 la dit figée. Sans effet tant que chaque profil est en version `1`.
- Deux lecteurs `.chore` : `parseChoreFile` (`choreFile.ts:232`, import d'épreuve) et
  `readChoreography` (`choreDocument.ts:355`, bibliothèque), sur le même `parseXmlTree`.
- Le journal ne fige pas la version du profil : écart antérieur à cette ADR, à corriger à part.
- Dernière migration : 72. #3081 ne cite aucun numéro.

## Décision

On décide ici ce qui tient sous les ADR acceptées, telles qu'amendées par les lots du socle.
_(Amendé le 2026-12-31 : remplace « On décide ici ce qui tient sous les ADR acceptées. Le point marqué
**(suspendu : An)** n'est **pas décidé** : c'est une proposition, sans code tant que l'amendement `An`
n'est pas accepté. La phrase en vigueur s'applique jusque-là. »)_

1. **Modèle.** On décrit un règlement par un document `RulesProfile` (`schemaVersion: 1`) :
   identité, catégories (durées et opposition), unités notées, composantes et critères, jury,
   combinaison (`weightedSum` ou `classicalTwoPrograms`), catalogue de sanctions (pénalités fixes,
   formules de durée et d'opposition, cartons, motif libre `other`), `bonuses[]`, départage. Types et
   invariants purs dans `src/shared/domain/artistic/rules/` (ADR-0002), schéma zod strict dans le
   contrat, validé par le moteur à chaque écriture (lot S3).
   - Invariants repris de #3081 § 3.5 : identifiants uniques, familles de sanctions comprises, `other`
     réservé ; unités, formule et composantes du mode ; somme des poids égale à l'échelle combinée
     (Kata : poids technique égal à la somme des cellules) ; bornes de durée, créneau et combattants
     engagés cohérents ; seul un carton noir élimine ; une formule citée par un carton existe, même
     couleur et même échelle ; départage terminé par la décision du jury.
   - **Officiel seulement** : ni bonus ni `excludeFromMean` ; en Chorégraphie, N2 = cinq critères sur
     10 ; en Classique, motif `other` seul.
   - La Chorégraphie a exactement deux composantes, une grille par phrase et une grille artistique :
     une troisième rouvrirait N3. Libellés, critères et poids restent libres dans une copie.
   - Durée et opposition : points par tranche **entamée** (#3081), arrondi non confirmé, donc note
     provisoire dès qu'une telle pénalité est décidée (ADR-0087).
   - Kata : deux passages, donc un bulletin par juge et par passage (ADR-0088). `run1` porte la seule
     composante soustractive, `run2` une ou plusieurs grilles ; la note combinée est la somme des deux
     passages. Chacun a ses durées, `null` quand la source n'en donne pas. _(Amendé le 2026-12-31 :
     remplace « **(suspendu : A4)** Passages du Kata (`run1`, `run2`) et leurs durées : d'ici là, un Kata
     n'en déclare aucun et se note en un seul bulletin par juge. »)_
   - _(Amendé le 2026-12-31 : ajout)_ Connexions du Kata : une grille par cellule peut porter `connection`
     (niveaux en points, négatifs admis ; `notAssessed` : « non évalué » permis). Elle n'est notée
     qu'après une cellule dont la connexion est déclarée. Chaque connexion déclarée ajoute son niveau le
     plus haut au maximum de la grille, avant mise au poids (`scaleToWeight` obligatoire). « Non évalué »
     est une réponse du juge, pas une saisie absente : ni ses points ni son maximum ne comptent (sinon
     il vaudrait un zéro). Une connexion sans réponse laisse le bulletin incomplet.
   - Le document est une **donnée** : formules, agrégations et effets sont choisis dans des listes
     fermées, codées et testées. Jamais d'expression saisie ni évaluée.
   - Aucun mode n'offre N3 ; `2×N1 + N2` est refusé en classique (ADR-0087).
   - Une règle sans source validée figure dans `unconfirmedRules` : résultat provisoire (ADR-0087),
     sauf les repères hors calcul (`category_limits`, `jury_size`, § 3). _(Amendé le 2026-12-31 : remplace « Une règle sans
     source validée figure dans `unconfirmedRules` : résultat provisoire (ADR-0087). »)_
     Dupliquer ou importer un règlement garde cette liste ; seul un référent lève une règle, par cas
     de référence (ADR-0087).
2. **Épreuves existantes.** Les trois identifiants publiés gardent leurs constantes et leurs
   fonctions de calcul. Le nouveau moteur ne lit que `RulesProfile`. Un test rejoue des journaux
   d'aujourd'hui et compare note, rang et statut provisoire.
3. **Règlements officiels.** Ils sont des constantes figées du dépôt (`builtin: true`), jamais des
   lignes de la base : pas de synchronisation au démarrage, ni modification ni suppression possible.
   Une nouvelle saison ou une valeur corrigée = un nouvel identifiant ; les anciens restent.
   - Identifiants nouveaux pour Kata, Chorégraphie et Classique au format générique :
     `kata-laser-2026-2027`, `kata-laser-2026-2027-r2` (le même avec les connexions),
     `choreo-laser-2026-2027-r2`, `classical-ffe-v4.1-r2` _(Amendé le 2026-12-31 : ajout de
     `kata-laser-2026-2027-r2`)_. On ne réemploie
     pas `classical-ffe-2024-v4.1` comme le propose #3081 : ses valeurs changeraient (§ Écarts).
   - Un officiel n'est livré que si chaque valeur est rattachée à un article ou listée dans
     `unconfirmedRules`. Le Livret 5 (Kata) n'est cité nulle part dans le dépôt : le Kata est
     entièrement provisoire jusqu'à preuve.
   - _(Amendé le 2026-12-31 : ajout)_ Les quatre officiels sont dans `rules/officialRules.ts`
     _(Amendé le 2026-12-31 : remplace « Les trois officiels »)_. Valeurs de
     #3081 § 3.4 sans article validé : la liste `unconfirmedRules` s'étend à `phrase_marks` (barème et
     pas des notes de phrase), `criteria_step` (notes N2 entières de la Chorégraphie), `final_floor` (plancher à zéro), `category_limits` (effectifs, durées,
     créneaux) et `jury_size`. Les deux derniers sont des repères, hors du calcul : ils ne rendent pas
     une note provisoire.
   - Le critère « connexions » du Kata (2, 1, 0, −1 ou non évalué) est facultatif dans #3081 :
     `kata-laser-2026-2027` ne le porte pas et ne change pas ; `kata-laser-2026-2027-r2` est identique,
     avec les connexions. L'organisateur choisit à la création. Les deux sont entièrement provisoires.
     _(Amendé le 2026-12-31 : remplace « Le critère facultatif « connexions » du Kata (2, 1, 0, sans objet
     ou −1) n'a pas de place dans le modèle : ni valeur « sans objet », ni points négatifs. Il n'est pas
     livré ; il viendra avec la saisie du Kata. »)_
4. **Bibliothèque du poste.** Table `rules_profiles`, prochaine migration libre au moment du lot
   (73 à ce jour) :

   ```sql
   CREATE TABLE rules_profiles (
     id         TEXT PRIMARY KEY,
     name       TEXT NOT NULL,
     document   TEXT NOT NULL,      -- JSON RulesProfile
     revision   INTEGER NOT NULL,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   ```

   Elle ne contient que les règlements personnalisés. Ce n'est pas une donnée d'épreuve : pas de
   journal (ADR-0022), et le nom évite `artistic_*` (ADR-0088). Chaque enregistrement augmente
   `revision`, sous le même identifiant (ADR-0087). Comme les réglages du poste (ADR-0108), elle ne
   sort pas avec le fichier d'une épreuve et l'ouverture d'un `.bpm` ne la modifie pas.

5. **Gel dans l'épreuve** _(Amendé le 2026-12-31 : remplace « **Gel dans l'épreuve (suspendu : A5).** »)_. `setArtisticProfile` copie le règlement personnalisé entier dans
   `ArtisticProfileSet`, champ facultatif `rules` avec sa révision `rulesRevision` (`schemaVersion` 1 ;
   absent : profil du catalogue, publié ou officiel générique, ADR-0007) _(Amendé le 2026-12-31 :
   remplace « champ facultatif `rules` (`schemaVersion` 1 ; absent : profil du catalogue, ADR-0007) »)_. L'épreuve se rejoue et s'ouvre sur un autre poste sans la bibliothèque.
   Modifier ou supprimer un règlement de la bibliothèque ne change **aucune** épreuve ; pour le
   reprendre, on repose le profil, avant la première prestation seulement (ADR-0088).
6. **Contrat** (ADR-0008, `contractRules.ts`) : `getRulesProfile`, `duplicateRulesProfile`,
   `updateRulesProfile` (document entier, `expectedRevision`, ADR-0006), `deleteRulesProfile`,
   `importRulesProfile`, `exportRulesProfile` ; droit `station:admin` (ADR-0022), sans outil MCP
   dans ce socle. La bibliothèque se lit par `listRulesProfiles`, même droit ;
   `listArtisticProfiles` (`competition:read`) ne la rend pas. La fenêtre de nouvelle
   épreuve la propose après les officiels génériques, et seulement les règlements **notables de bout en
   bout** par la saisie, la délibération et les feuilles existantes (`isScorableRules`, rendu par
   `listRulesProfiles` en `scorable`) ; les autres sont refusés par `setArtisticProfile`
   (`artistic_rules_unsupported`). Aujourd'hui : les quatre officiels et leurs copies personnalisées,
   avec `other` ouvert, sans carton à formule ni bonus, à deux décimales. Classique et Chorégraphie :
   trois difficultés, nombre de phrases libre, phrase manquante à zéro, sans diviseur. Classique : une
   note par phrase, sans pénalité à formule. Chorégraphie : grille de phrase dont chaque critère a au
   plus 21 notes possibles (niveaux, entier ou pas), catégories parmi `duel`, `battle`, `ensemble`,
   pénalités à formule admises. Kata : une technique soustractive et une seule grille par cellule, dont
   chaque critère a au plus 21 notes possibles ; 20 cellules et 20 passes par cellule au plus ; aucune
   borne de durée ni opposition, car le chronométrage par passage n'existe pas (les pénalités de durée
   du document restent alors sans effet) ; diviseur admis. Les règlements refusés restent
   consultables, duplicables et exportables. _(Amendé le 2026-12-31 : remplace « Aujourd'hui :
   `classical-ffe-v4.1-r2`, `choreo-laser-2026-2027-r2` et leurs copies personnalisées, à trois
   difficultés, nombre de phrases libre, phrase manquante à zéro, `other` ouvert, sans carton à formule,
   bonus ni diviseur, à deux décimales. » et « Le Kata attend sa saisie : il reste consultable,
   duplicable et exportable. »)_ _(Amendé le 2026-12-31 : remplace « Aujourd'hui : `classical-ffe-v4.1-r2` et les
   règlements classiques personnalisés à une note par phrase, trois difficultés, sans formule ni bonus.
   Kata et Chorégraphie générique (trois notes par phrase, pénalités à formule) attendent leur saisie :
   ils restent consultables, duplicables et exportables ; la chorégraphie laser se note avec le profil
   publié. »)_
   _(Amendé le 2026-12-31 : remplace « **(suspendu : A8)** la proposer, avec les officiels génériques,
   dans la fenêtre de nouvelle épreuve. »)_ Écrire un officiel est refusé par le moteur.
   Une mise à jour qui retire une règle de `unconfirmedRules` est refusée (A7 refusé, ADR-0087).
   `listRulesProfiles` rend d'abord les officiels au format générique (`builtin`, sans révision),
   pour pouvoir les dupliquer. _(Amendé le 2026-12-31 : remplace « `listRulesProfiles` rend d'abord les officiels au format
   générique (`builtin`, sans révision ; aucun avant S5), pour pouvoir les dupliquer. »)_ Erreurs (ADR-0009) : `rules_profile_not_found`,
   `station_refused`, `revision_conflict`, `invalid_file`.
7. **Format `.choreg`** : JSON UTF-8 `{ "format": "bpm-choreg", "schemaVersion": 1, "profile": … }`,
   256 Ko au plus, en contenu et jamais en chemin (ADR-0021). Version inconnue, champ inconnu ou
   invariant violé, fichier trop gros ou illisible : `invalid_file`, rien n'est écrit. Un import crée toujours un règlement
   personnalisé avec un nouvel identifiant : il n'écrase rien, ni officiel, ni copie locale.
   _(Amendé le 2026-12-31 : ajout)_ `connection` (§ 1) est facultatif, `schemaVersion` reste 1 : absent,
   la grille n'a pas de connexion. Une version de BPM antérieure refuse un fichier qui le porte.
8. **Un seul lecteur `.chore`.** L’import d’épreuve lit par `readChoreography`, projeté en `ChoreProject`,
   à résultat identique (tests existants inchangés). `choreFile.ts` reste le point d'entrée ;
   l'analyse XML et ses limites sont dans le module interne `choreXml.ts`, pour éviter un import
   circulaire.
9. **Champs ajoutés au `.chore`**, facultatifs, en balises `Bpm…` (ADR-0027 § 5) _(Amendé le 2026-12-31 :
   remplace « **Champs ajoutés au `.chore` (suspendu : A6)** »)_ :
   - `BpmDifficulte` (`simple` / `compound` / `advanced`, comme `BpmNiveau`) et `BpmProgramme`
     (`technique` / `free`) sur la séquence _(Amendé le 2026-12-31 : remplace « `BpmDifficulte` et
     `BpmProgramme` (`technique` / `free`) sur la séquence. »)_. Sans
     `BpmDifficulte`, la difficulté est **proposée** par `phraseDifficulty` (`rules/index.ts:29`),
     jamais retenue sans confirmation.
   - `BpmForme` (`F1` à `F6`) sur une séquence `cell` _(Amendé le 2026-12-31 : remplace « `BpmForme` sur
     une séquence `cell`. »)_. L'ordre des formes est celui des séquences `cell` ; une
     connexion déclarée est une séquence `connection` placée entre deux cellules. Pas de
     `<PartitionKata>` : elle dirait deux fois la même chose.
   - Pas de `<Discipline>` : `BpmDiscipline` existe (`laserTechnical` = Kata). `Categorie` n'est
     pas relue : l'éditeur ASL-FFE y écrit déjà un libellé dérivé (`choreDocument.ts:63`, `:530`),
     les valeurs `solo` / `duo` de #3081 entreraient en conflit avec lui.
   - _(Amendé le 2026-12-31 : ajout)_ L'éditeur de chorégraphie saisit ces trois champs. Une valeur
     inconnue est ignorée à la lecture. L'import d'épreuve les garde comme valeurs déclarées
     (ADR-0089 § 3 et § 5). Une connexion déclarée ouvre sa note à la feuille du juge (§ 1).
     _(Amendé le 2026-12-31 : remplace « : le Kata s'importe, il ne se note pas encore. »)_
10. **Lots du socle**, une PR chacun, sauf S3 et S4 livrés ensemble (une opération du contrat
    n'existe qu'avec son écran, ADR-0008) :

    | Lot | Contenu                                                                   | Préalable                               |
    | --- | ------------------------------------------------------------------------- | --------------------------------------- |
    | S1  | Lecteur `.chore` unique (§ 8)                                             | aucun                                   |
    | S2  | `RulesProfile`, invariants, moteur pur, test de non-régression (§ 1, § 2) | cette ADR ; A1, A2, A3, A9, A11         |
    | S3  | Migration, contrat, `.choreg` (§ 4, § 6, § 7)                             | S2 ; A10                                |
    | S4  | Section « Règlements » de `SettingsModal`                                 | S3                                      |
    | S5  | Officiels génériques, gel dans l'épreuve, création d'épreuve (§ 3, § 5)   | S3 ; A4, A5, A8, A12 ; valeurs sourcées |
    | S6  | Champs `.chore` (§ 9), import Kata, import de plusieurs fichiers          | S1, S5 ; A6                             |

    _(Amendé le 2026-12-31 : S6 remplace « Champs `.chore` (§ 9), import Kata »)_

    Les saisies du Kata et de la Chorégraphie générique sont livrées : S5 les propose à la création.
    _(Amendé le 2026-12-31 : remplace « S5 ne propose le Kata à la création qu'une fois sa saisie livrée
    (hors socle) ; celle de la Chorégraphie générique est livrée. »)_ _(Amendé le 2026-12-31 : remplace « S5 ne propose le Kata et la
    Chorégraphie générique à la création qu'une fois leur saisie livrée (hors socle). »)_ _(Amendé le 2026-12-31 : remplace « S5 ne propose le Kata à la création qu'une fois sa
    saisie livrée (hors socle). »)_

11. **Hors socle** : participants, ordres de passage, appairage, conduite, vote collégial, tablettes,
    corrections, départage manuel, exports : [ADR-0127](0127-conduite-epreuve-artistique.md), écrite
    sans attendre la suite de #3081. _(Amendé le 2027-01-01 : remplace « **Hors socle**, ADR à venir
    quand #3081 sera complète : participants, ordres de passage, appairage, conduite, vote collégial,
    tablettes, corrections, départage manuel, exports. »)_

## Écarts entre #3081 et les ADR acceptées

Un amendement s'écrit à sa place, dans la PR du lot qui le livre (ADR-0001). **A1, A2, A3, A9 et A11
sont livrés par S2** (ADR-0087, 0088 pour `missing`, 0090), **A10 par S3** (ADR-0087),
**A4, A5, A8 et A12 par S5** (ADR-0088, 0007, 0092), **A6 par S6** (ADR-0089, 0027, 0088) : la colonne « Phrase en vigueur » cite pour eux le
texte d'avant. _(Amendé le 2026-12-31 : ajout de A6)_ _(Amendé le 2026-12-31 : remplace « **A1, A2, A3, A9 et A11 sont livrés par S2**
(ADR-0087, 0088 pour `missing`, 0090), **A10 par S3** (ADR-0087) : la colonne « Phrase en vigueur » cite
pour eux le texte d'avant. »)_

### À amender pour le socle

| N°  | ADR                           | Phrase en vigueur                                                                                                                                                                                                      | #3081                                           | Amendement proposé                                                                                             |
| --- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| A1  | 0087                          | « Les profils ne sont pas modifiés par le chronométrage : les règles de durée et d'opposition vivent dans une table distincte par identifiant de profil (`timingRulesOf`). »                                           | Durées et opposition dans le règlement          | Restreindre aux trois profils publiés ; `RulesProfile` porte ses durées                                        |
| A2  | 0087                          | « `laser_nfj_2n1_n2` (laser) et `classical_two_programs` (classique) sont des formules distinctes »                                                                                                                    | `weightedSum` générique                         | Ajouter `weightedSum` ; la somme pondérée du laser y est une donnée                                            |
| A3  | 0087                          | « Bonification `B` : désactivée par le profil […] non appliquée tant qu'une source n'est pas documentée. » et « Une phrase notée zéro explicitement compte au dénominateur de N1. »                                    | `bonuses[]` et `excludeFromMean` dans une copie | Permettre les deux dans un règlement personnalisé seulement, ou les retirer du schéma                          |
| A4  | 0088                          | « programme valide pour la discipline (laser : `single` ; classique : `technique`, `free`) »                                                                                                                           | Kata `run1` / `run2`                            | Ajouter `run1`, `run2` pour le Kata                                                                            |
| A5  | 0088, 0007                    | « identifiants et valeurs métier, aucune donnée personnelle » ; « Sa charge utile porte des **identifiants seulement** »                                                                                               | Règlement personnalisé, avec libellés libres    | Autoriser le champ `rules` de `ArtisticProfileSet` ; libellés bornés, avertissement « pas de nom de personne » |
| A6  | 0089 § 2, § 6, § 8 ; 0027 § 1 | « kata ou aucun combattant : prestation sans catégorie, avec avertissement » ; `kata_unsupported` ; « **Hors lot** : […] difficulté des phrases ([…] absente du fichier), kata, import par lot de plusieurs fichiers » | Kata, difficulté et lot importés                | Lever ces trois exclusions ; la règle des valeurs déclarées reste                                              |

| N°  | ADR           | Phrase en vigueur                                                                                                                                                                              | #3081                                                                 | Amendement proposé                                                        |
| --- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| A7  | 0087          | « Un référent les lève par cas de référence (EA-01) »                                                                                                                                          | Levée par édition d'une copie                                         | Permettre la levée dans un règlement personnalisé, ou refuser             |
| A8  | 0088          | « la fenêtre de nouvelle épreuve propose le format (sportif, classique FFE v4.1, laser ASL-FFE 2026-2027, sabre laser artistique /20) »                                                        | Officiels génériques et bibliothèque proposés                         | Ouvrir la liste aux officiels et à la bibliothèque                        |
| A9  | 0090 § 4      | « Catalogue des motifs : laser […] ; classique, seulement `other` […] » ; « Un motif hors catalogue est refusé »                                                                               | Cartons propres à chaque règlement (Kata, copies, groupes classiques) | Le règlement porte son catalogue ; l'officiel classique garde `other`     |
| A10 | 0087          | « Profil de notation = donnée immuable, identifiée et versionnée »                                                                                                                             | Règlement personnalisé modifié sous le même identifiant               | Restreindre aux profils publiés ; une copie est versionnée par `revision` |
| A11 | 0087          | « N2 laser = moyenne de cinq critères sur 10 […] »                                                                                                                                             | Critères libres dans une copie et en Kata                             | Restreindre aux profils publiés et aux officiels Chorégraphie             |
| A12 | 0092 § 2, § 5 | « Aucun texte libre : des identifiants et des codes du catalogue seulement » ; « Les libellés sont des clés `pdf.*` des dix langues ; le libellé d'un motif de carton est fourni par l'écran » | Libellés propres au règlement personnalisé                            | Admettre les libellés du règlement personnalisé sur ses feuilles (lot S5) |

### Écartés par cette ADR, sans amendement

| ADR      | Phrase en vigueur                                                                      | #3081                                                                                                                                                                         |
| -------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0087     | « un profil publié ne se modifie plus (nouvelle version) »                             | Garde l'identifiant `classical-ffe-2024-v4.1` en ajoutant un plancher à zéro (absent du code, `performanceScore.ts:232`) ; enregistre un règlement assigné après confirmation |
| 0088     | « profil figé dès la première prestation (toute nouvelle pose est refusée) »           | Réassigner un règlement compatible à tout moment                                                                                                                              |
| 0088     | « pas de table `artistic_*` »                                                          | Table `artistic_rules_profiles`                                                                                                                                               |
| 0027 § 5 | « Les champs propres à BPM sont écrits dans des balises que l'éditeur viickel ignore » | `<Categorie>` redéfinie                                                                                                                                                       |
| 0008     | Commande : « Verbe à l'impératif + objet, camelCase »                                  | `CORRECT_SCORE`, `SET_JURY_DECISIONS`, `UPDATE_COMPETITION`                                                                                                                   |

### Hors socle, tranché par ADR-0127

_(Amendé le 2027-01-01 : remplace « Hors socle, à trancher avec la suite de #3081 » ; la colonne « À
amender si retenu » est close : [ADR-0127](0127-conduite-epreuve-artistique.md) dit ce qui est retenu,
reporté ou refusé.)_

| ADR           | Phrase en vigueur                                                                                         | #3081                                                     | À amender si retenu                              |
| ------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------ |
| 0089 § 4      | « une licence inconnue est comptée, jamais devinée par le nom ni créée »                                  | Propose d'inscrire les absents                            | § 4 et alternative « Créer les tireurs absents » |
| 0089 § 4      | « noms, prénoms, club et intrigue du fichier ne sont pas conservés »                                      | Équipe, capitaine et assistants pré-remplis               | § 4, et lieu de stockage hors journal            |
| 0090 § 1      | « Seule une décision d'incident acceptée […] ajoute une pénalité validée »                                | Carton direct du président, carton Kata « sans vote »     | § 1                                              |
| 0090 § 2      | « couleurs différentes : la plus basse »                                                                  | Option « Arbitrage président »                            | § 2                                              |
| 0090 § 3      | « classique, moitié des juges arrondie au supérieur ; laser, majorité stricte » ; refus « sous le seuil » | Seuil réglable, vote collégial, sanction sans signalement | § 3 et nouveaux événements                       |
| 0097 § 7      | « **Aucun brouillon persistant** : ni stockage local ni file d'attente »                                  | Outbox hors ligne idempotente                             | § 7                                              |
| 0098 § 2      | « un code par juge du jury (10 caractères […]) »                                                          | Code de 6 caractères                                      | § 2 : affaiblit le code, revue de sécurité       |
| 0098 § 3, § 8 | « Le code n'est jamais dans une URL. » ; « le QR de l'adresse `/jury/` seule, sans code, est fourni »     | Appairage par QR et code                                  | § 3 et § 8, si le QR porte le code               |

## Choix sur les points ouverts

Choix délégués à l'agent par l'utilisateur le 2026-12-31 (« je t autorise de faire les choix a ma
place . valide les ADR et PR »). Chaque amendement retenu
est écrit à sa place (ADR-0001) dans la PR du lot qui le livre et le prouve par un test. La marque
« suspendu » tombe à ce moment ; il n'en reste aucune. _(Amendé le 2026-12-31 : remplace « La marque
« suspendu » tombe à ce moment ; il ne reste que A6 (lot S6). »)_

- **A1, A2, A4, A5, A6, A8, A9, A10, A11** : retenus.
- **A3** : retenu, bonus et `excludeFromMean` dans un règlement personnalisé seulement.
- **A7** : refusé. Seul un référent lève une règle provisoire.
- **A12** (ADR-0092 § 2 et § 5, libellés des feuilles) : retenu, les feuilles d'un règlement
  personnalisé affichent ses propres libellés.
- `laser-art-proposal-2026` : conservé, non duplicable.
- Kata : entièrement provisoire tant que le Livret 5 n'est pas validé par un référent.
- Chorégraphie : le nouvel officiel prend les valeurs de #3081 (4 juges, tranches entamées), listées
  dans `unconfirmedRules` ; les profils publiés ne changent pas.
- Suite manquante de #3081 : on ne l'attend pas, ADR-0127 conçoit à sa place. _(Amendé le
  2027-01-01 : remplace « Suite manquante de #3081 : hors socle tant qu'elle n'est pas publiée. »)_

## Conséquences

- Une migration, un groupe de contrat, un format de fichier ; avec A5, deux champs d'événement
  facultatifs. _(Amendé le 2026-12-31 : remplace « Une migration, un groupe de contrat, un format de fichier ; avec A5, un champ
  d'événement facultatif. »)_
- Deux moteurs de calcul coexistent : les trois profils publiés d'un côté, `RulesProfile` de
  l'autre. C'est le prix d'un recalcul identique des archives.
- Un règlement personnalisé reste sous la responsabilité de l'organisateur ; l'écran et les feuilles
  affichent son nom et sa révision (lots S4 et S5), jamais « Officiel ».
- Avec A5, la sauvegarde d'une épreuve suffit à la rejouer ; la bibliothèque s'échange par `.choreg`.
- Une version de BPM antérieure à S5 ne sait pas noter une épreuve à règlement personnalisé.

## Alternatives écartées

- Officiels copiés dans la base au démarrage (#3081) — deux sources, synchronisation à maintenir,
  lignes modifiables hors du moteur.
- Épreuve reliée à la bibliothèque par identifiant seul — une édition changerait des notes passées
  et l'archive ne s'ouvrirait pas sur un autre poste.
- Convertir les trois profils publiés au nouveau format — risque sur des résultats archivés, sans
  gain pour l'utilisateur.
- Formules libres saisies par l'utilisateur — exécution de code et résultat non vérifiable.
- Étendre `CompetitionSettings` — réglage plat, contraire à l'ADR-0012 ; le journal porte l'épreuve.
