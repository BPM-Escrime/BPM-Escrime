# Formats de fichiers : référence technique

Pour savoir quel fichier utiliser et par quel menu, lisez d'abord le guide : [FILE_FORMATS.md](../FILE_FORMATS.md). Cette page décrit comment BPM - Escrime lit et écrit chaque format : colonnes, encodages, règles de lecture, structure des fichiers produits.

Elle remplace l'ancienne spécification. Chaque règle ci-dessous a été relevée dans le code ; ce que le code ne fait pas n'y figure plus.

## Sommaire

- [Lecture d'un fichier de tireurs](#lecture-dun-fichier-de-tireurs)
- [Liste FFE : .fff, .csv, .txt, .xlsx](#liste-ffe--fff-csv-txt-xlsx)
- [XML BellePoule et FFE](#xml-bellepoule-et-ffe)
- [Fichiers de l'extranet fédéral](#fichiers-de-lextranet-fédéral)
- [Classement](#classement)
- [Arbitres](#arbitres)
- [Fichiers produits : listes et résultats](#fichiers-produits--listes-et-résultats)
- [Fichiers de données : .bpm, .bpf, .bpclub, ZIP de photos](#fichiers-de-données--bpm-bpf-bpclub-zip-de-photos)
- [Limites](#limites)
- [Erreurs fréquentes](#erreurs-fréquentes)

## Lecture d'un fichier de tireurs

### Choix du lecteur

Le menu choisi (XML, liste FFE, classement) donne le lecteur demandé. Le contenu du fichier peut le corriger :

| Contenu reconnu                                                                   | Lecteur retenu                                |
| --------------------------------------------------------------------------------- | --------------------------------------------- |
| Commence par `<` (après un BOM éventuel)                                          | XML                                           |
| Commence par `FFF;` ou `FFF,`                                                     | FFF                                           |
| Une des 10 premières lignes a la forme `NOM,Prénom,Naissance,Sexe,Nation;...;...` | FFF                                           |
| Rien de reconnu, mais ouvert par « Importer XML »                                 | FFF (le lecteur FFE lit aussi les CSV et TXT) |
| Rien de reconnu, autre menu                                                       | Le lecteur demandé                            |

Un fichier de classement garde toujours le lecteur de classement.

### Encodage

- UTF-16 (BOM `FF FE` ou `FE FF`) : décodé comme tel.
- Sinon UTF-8 strict, BOM retiré.
- Si l'UTF-8 échoue : Windows-1252. C'est le cas des fichiers FFE annoncés `FFF;WIN`.

Le prologue XML (`encoding="..."`) n'est pas consulté : certains fichiers réels se déclarent en ISO-8859-1 et sont écrits en UTF-8.

### Classeurs Excel (.xlsx)

- Seule la première feuille est lue (`sheet1.xml`, sinon la première feuille trouvée).
- Elle est convertie en CSV séparé par `;`, puis lue comme un CSV.
- Les nombres sont lus tels quels. Les dates saisies comme dates Excel restent des numéros de série : elles ne sont pas reconnues. Saisissez les dates de naissance en texte (`15/03/1995`) ou passez par un CSV.
- Taille maximale : 50 Mo.

## Liste FFE : .fff, .csv, .txt, .xlsx

Le lecteur FFE traite trois présentations.

### 1. FFF fédéral

Séparateur `;` entre sections, `,` entre champs d'une section.

```
FFF;WIN;COMPETITION;<organisateur>
<date>;<arme>;<sexe>;<catégorie>;<titre>;<titre court>
NOM,Prénom,naissance,sexe,nation;;licence,ligue,club,classement,points,département;position,statut
```

| Section | Champs lus                                              | Remarque                                                                                                                                                    |
| ------- | ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1       | NOM, Prénom, naissance, sexe, nation                    | Nation vide : `FRA`                                                                                                                                         |
| 2       | (non lue)                                               | `,,` dans les résultats produits par BPM - Escrime (comme Engarde), vide dans la liste                                                                      |
| 3       | licence, ligue, club, classement, (points), département | Classement : entier supérieur à 0 ; `?` ignoré. Le département est le premier code valide parmi les deux champs suivants (01 à 95, 2A, 2B, 971 et suivants) |
| 4       | position, statut                                        | Non lus : la position n'est jamais prise pour un classement                                                                                                 |

Les deux premières lignes (en-tête `FFF;WIN;...` ou `FFF;UTF8;...`, puis `date;arme;...`) sont ignorées. Une ligne dont des champs ou des sections entières manquent reste alignée : chaque section est complétée à sa taille fixe.

Exemple (liste de tireurs produite par l'application) :

```
FFF;WIN;COMPETITION;Cercle d'escrime
7/6/2027;epee;M;senior;Open de printemps;Open
DUPONT,Jean,15/3/1995,M,FRA;;12345678,ILE-DE-FRANCE,PARIS ESCRIME,12,,75;1,
MARTIN,Marie,22/7/1998,F,FRA;;87654321,PROVENCE,MARSEILLE CLUB,8,,13;2,
```

Variante : même structure avec des tabulations entre colonnes et des virgules dans la première colonne (`NOM,Prénom,date,sexe,nation<TAB>...`). La première virgule sépare le nom du prénom.

### 2. CSV ou TXT à un seul séparateur

Colonnes dans cet ordre (c'est celui du modèle d'import) :

| Position | Colonne        | Contenu           |
| -------- | -------------- | ----------------- |
| 1        | NOM            | Mis en majuscules |
| 2        | PRENOM         |                   |
| 3        | SEXE           | Voir ci-dessous   |
| 4        | DATE_NAISSANCE | Voir ci-dessous   |
| 5        | NATION         | Vide : `FRA`      |
| 6        | LIGUE          |                   |
| 7        | CLUB           |                   |
| 8        | LICENCE        |                   |
| 9        | CLASSEMENT     |                   |

Le séparateur est choisi parmi `;`, `,`, tabulation et `|`, d'après les dix premières lignes (nombre de colonnes, régularité, `;` favorisé). Les champs entre guillemets simples ou doubles sont respectés ; une apostrophe au milieu d'un nom (`N'GUYEN`) n'ouvre pas de citation.

Dans cette présentation, le classement est le dernier nombre entier compris entre 1 et 99 999 trouvé en parcourant la ligne depuis la fin. Gardez donc la colonne CLASSEMENT en dernière position et renseignée : si elle est vide, un autre nombre de la ligne peut être pris pour le classement.

### 3. Texte libre (.txt)

Un fichier `.txt` ouvert par « Importer liste FFE » passe par le lecteur de texte libre. Il essaie `;`, `,`, tabulation, `|` et espace sur chaque ligne et garde le découpage le plus plausible. Il lit :

- le nom et le prénom (premiers champs ; un premier champ purement numérique, colonne N°, est sauté) ;
- le sexe (premier champ qui est `M`, `H`, `homme`, `male`, `masculin`, `F`, `femme`, `female` ou `féminin`) ;
- rien d'autre : nation `FRA`, pas de club ni de licence.

### En-têtes et lignes ignorées

- Lecteur FFE : la première ligne est une en-tête si elle contient un champ entier parmi `nom`, `name`, `prenom`, `prénom`, `firstname`, `lastname`, `classement`, `sexe`, `club`, `licence`, `nation`, `nationalité`, `ligue`, `date`, ou une ligne de métadonnées FFF. La comparaison porte sur des champs entiers : un tireur nommé NOMADE n'est pas pris pour une en-tête.
- Sont aussi ignorées : les lignes de tirets ou d'espaces, les lignes de métadonnées, les lignes de moins de deux champs non vides.
- Un tireur est retenu si son nom a au moins 2 caractères dont une lettre, et si le prénom est renseigné.

### Valeurs du sexe

| Valeur lue (casse ignorée)                              | Résultat              |
| ------------------------------------------------------- | --------------------- |
| `M`, `H`, `HOMME`, `MALE`, `MASCULIN`, `HOM`            | Homme                 |
| `F`, `FEMME`, `FEMALE`, `FEMININ`, `DAME`, `FILLE`, `D` | Femme                 |
| Vide ou autre valeur                                    | Mixte (non renseigné) |

### Dates de naissance (FFF et CSV)

| Forme                                  | Lecture                                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `15/03/1995`, `15-03-1995`, `1/3/2000` | Correcte                                                                                                                 |
| `15-03-95`                             | Année sur deux chiffres : au-delà de 50, 19xx ; sinon 20xx                                                               |
| `1995-03-15`, `1995/03/15`             | À éviter : la date est lue de travers (le lecteur prend `95-03-15` pour jour, mois, année). Convertissez en `15/03/1995` |
| `15.03.1995`, mois en lettres          | Non reconnue : date vide, tireur importé quand même                                                                      |

Une date non reconnue n'empêche pas l'import du tireur. Le lecteur XML a ses propres règles (voir plus bas).

### Modèle d'import

Le bouton « Télécharger le modèle d'import (CSV / Excel) » produit un CSV `;` en UTF-8 avec BOM et fins de ligne CRLF : l'en-tête `NOM;PRENOM;SEXE;DATE_NAISSANCE;NATION;LIGUE;CLUB;LICENCE;CLASSEMENT` puis une ligne d'exemple (`DUPONT;Jean;M;15/03/1995;FRA;Île-de-France;Paris Escrime;12345678;12`). La ligne d'exemple n'est pas écartée à l'import : supprimez-la. Le même fichier enregistré en `.xlsx` est accepté.

## XML BellePoule et FFE

Un même lecteur sert aux fichiers de compétition BellePoule (`.cotcot`), aux XML de l'extranet FFE et FIE, et aux XML produits par l'application. Le menu s'appelle « Importer XML (BPM - Escrime) ».

Le lecteur n'est pas un lecteur XML complet : il repère les balises `<Tireur ...>` et `<Arbitre ...>` et lit leurs attributs (entités XML décodées, y compris `&#201;` et `&#xC9;`). Les poules, les matchs, les scores et les tableaux ne sont pas lus.

### Éléments `<Tireur>`

Un tireur est retenu si `Nom` et `Prenom` sont renseignés.

| Attribut                | Lecture                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Nom`                   | Mis en majuscules                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `Prenom`                | Tel quel                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `Sexe`                  | `M` homme, `F` femme, autre valeur : mixte                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `Nation`                | Vide : `FRA`                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `Ligue`                 | Ligue (région)                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `Departement`           | Code normalisé (`095` devient `95`) ; valeur brute si non reconnue                                                                                                                                                                                                                                                                                                                                                                                                        |
| `Club`, `Licence`       | Tels quels                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `Ranking`, `Classement` | Classement d'entrée, entier ; absent ou 0 : pas de classement. `Ranking` (`.cotcot` BellePoule 4, XML BPM - Escrime, Engarde) prime quand il est présent, même à 0 ; sinon `Classement`. Dans l'XML de l'extranet, `Classement` est le classement d'entrée (identique à `Ranking` dans les XML Engarde qui portent les deux) ; dans un `.cotcot` BellePoule et dans l'XML de résultats de BPM - Escrime, c'est la place finale, qui n'est jamais prise pour un classement |
| `DateNaissance`         | `jj.mm.aaaa` ou `jj/mm/aaaa`                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `Categorie`             | Catégorie d'âge du tireur quand le fichier la porte                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `Lateralite`            | `G` ou `L` : gaucher ; `D` ou `R` : droitier                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `Equipe`                | Rattache le tireur à une équipe (voir ci-dessous)                                                                                                                                                                                                                                                                                                                                                                                                                         |

Tous les tireurs lus sont créés « non pointés ».

### Équipes

Les équipes sont reconstituées d'après l'attribut `Equipe` des tireurs. La section `<Equipes>` (spécification FIE) donne le nom (`Nom`, sinon l'`ID`) et le club de chaque équipe par `ID`. L'extranet FFE laisse cette section vide et met le nom d'équipe directement dans `Equipe`.

### Éléments `<Arbitre>`

Lus seulement dans un bloc `<Arbitres>`. `Nom` ou `Prenom` requis. Attributs : `Sexe` (autre que `F` : homme), `Nation` (défaut `FRA`), `Ligue`, `Club`, `Licence`, `Categorie`.

### En-tête de compétition

Lu sur l'élément racine (`BaseCompetitionIndividuelle`, `BaseCompetitionParEquipes`, `CompetitionIndividuelle`, `CompetitionParEquipes`). Les valeurs brutes sont conservées pour être restituées telles quelles dans le fichier de résultats.

| Attribut                                                                          | Usage                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ID`, `Annee`, `Championnat`, `Federation`, `Domaine`                             | Identification fédérale                                                                                                                                                                                                                                                                                                                 |
| `Arme`                                                                            | `E` épée, `F` fleuret, `S` sabre ; autre valeur : avertissement                                                                                                                                                                                                                                                                         |
| `Sexe`                                                                            | `M` ou `H` homme ; `F` ou `D` femme ; `X` mixte                                                                                                                                                                                                                                                                                         |
| `Categorie`                                                                       | `M9` à `M23` ou `U9` à `U23`, `C` (cadet), `J` (junior), `S`, `SEN`, `SENIOR(S)`, `+35` ou `V35`, `V1` à `V4`, sans casse, accents ni espaces. Vétérans regroupés (`Vétéran 1 + 2`, `V12`, `V34`, `V1-V2`, `V3+V4`…) : la catégorie la plus jeune (V1, V3) ; `VET` ou regroupement V1 à V4 (`V1-V4`…) dames : `+35` ; `VET` hommes : V1 |
| `Date`, `DateDebut`, `DateFin`, `DateFichierXML`                                  | `jj.mm.aaaa` (ou `jj/mm/aaaa`) ; `DateDebut` prime sur `Date`                                                                                                                                                                                                                                                                           |
| `Type`                                                                            | `I` individuel, `E` équipes ; sans `Type`, le nom de la racine décide                                                                                                                                                                                                                                                                   |
| `TitreLong`, `TitreCourt` (ou `Titre`), `Lieu`, `Organisateur`, `URLorganisateur` | Titre, lieu, organisateur                                                                                                                                                                                                                                                                                                               |
| `Niveau`                                                                          | Niveau de publication GREG ; sinon proposé d'après `Domaine`                                                                                                                                                                                                                                                                            |
| `Appel`, `Scratch`, `Debut`                                                       | Heures (`H:MM`, `HhMM`, `HH:MM`)                                                                                                                                                                                                                                                                                                        |

Sans en-tête XML, l'arme, le sexe et la catégorie sont devinés d'après le nom du fichier de l'extranet (exemple : `EngardeFHM15.FFF` est un fleuret hommes M15).

## Fichiers de l'extranet fédéral

La fenêtre « Nouvelle compétition » propose « Partir des fichiers de la fédération » : choix ou dépôt de fichiers. Elle lit :

- le `.zip` de l'extranet, qui contient un XML (en-tête, tireurs, équipes, arbitres), un FFF (tireurs, classement, points) et un TXT d'arbitres (Engarde) ;
- ou des fichiers isolés : `.xml`, `.cotcot`, `.fff`, `.txt`, `.csv`.

Règles :

- Chaque fichier est décodé séparément (dans un même `.zip`, le XML peut être en ISO-8859-1 et le FFF en UTF-8 avec BOM).
- Nature d'un fichier : par extension (`.xml` et `.cotcot` : XML ; `.fff` : FFF), sinon par contenu. Un TXT dont la première ligne commence par `nom;prénom;sexe;categorie` est une liste d'arbitres.
- Plusieurs XML ou plusieurs FFF : seul le premier est lu (un `.zip` correspond à une épreuve). Un fichier de nature inconnue est ignoré, avec un avis.
- Les tireurs du XML et du FFF sont rapprochés par licence (zéros initiaux ignorés), sinon par `NOM|prénom`. L'écran signale les écarts : club ou classement différents, tireur présent dans un seul des deux fichiers.
- Le XML fait foi par défaut ; on peut choisir le FFF. Les champs laissés vides par la source retenue sont complétés par l'autre.
- Épreuve par équipes sans XML : les équipes ne peuvent pas être reconstituées. Équipe de moins de 3 tireurs et tireur sans équipe sont signalés.
- Les champs lus dans le fichier sont verrouillés par défaut : la fédération peut refuser le fichier de résultats si l'épreuve est modifiée.
- Limites : 5 fichiers choisis à la fois, 5 Mo par fichier texte, 20 fichiers lus dans une archive.

## Classement

« Importer classement (FFF / CSV) » met à jour le classement d'entrée des tireurs déjà présents dans l'onglet Appel. Un tireur du fichier absent de l'appel est compté « non trouvé » et n'est pas créé.

### CSV avec en-tête

Si la première ligne contient les colonnes nom, prénom et classement, les colonnes peuvent venir dans n'importe quel ordre. Accents, casse, ponctuation (`° . # _ -`) et guillemets sont ignorés.

| Colonne               | En-têtes reconnues                                                               |
| --------------------- | -------------------------------------------------------------------------------- |
| Nom                   | `NOM`, `NOM DE FAMILLE`, `LASTNAME`, `LAST NAME`                                 |
| Prénom                | `PRENOM`, `FIRSTNAME`, `FIRST NAME`                                              |
| Classement            | `CLASSEMENT`, `CLASST`, `RANG`, `RANK`, `RANKING`, `PLACE`                       |
| Licence (facultative) | `LICENCE`, `LICENSE`, `N LICENCE`, `NUMERO LICENCE`, `NO LICENCE`, `LICENCE FFE` |
| Club (facultatif)     | `CLUB`                                                                           |

Séparateur : le premier parmi `;`, tabulation, `,` présent dans la ligne d'en-tête. Le tireur est identifié par la licence (espaces ignorés), sinon par nom et prénom exacts (accents et casse ignorés). Une ligne sans nom ou sans classement entier positif est ignorée.

### FFF ou lignes sans en-tête

- Ligne FFF fédérale : le classement est la position finale en tête de la dernière section (`;2,t` donne 2) ; à défaut, le dernier nombre positif de la section licence, ligue, club, classement.
- Ligne à un séparateur (`NOM;PRENOM;...;CLASSEMENT`) : dernier nombre entier compris entre 1 et 9 999 de la ligne.
- Ligne tout en virgules : premier nombre trouvé après le prénom.
- Le rapprochement avec l'appel est approché : points par nom (exact 10, partiel 5), prénom (exact 8, partiel 4) et club (exact 3, partiel 1), accents et casse ignorés ; il faut au moins 12 points. Le meilleur candidat est retenu.

Le bilan indique : tireurs mis à jour, non trouvés, tireurs de l'appel absents du fichier.

## Arbitres

Fichier de la gestion des arbitres (« Importer fichier Arbitres ») : `.txt` ou `.csv`, séparateur `;`, une ligne par arbitre, lu en UTF-8. L'en-tête est reconnue si la première ligne contient `nom`, `prenom` ou `sexe`.

```
nom;prenom;sexe;categorie;club;ligue;nation;date_nais;licence_fie;licence
```

| Position | Champ                    | Remarque                                                 |
| -------- | ------------------------ | -------------------------------------------------------- |
| 1, 2     | nom, prénom              | Au moins l'un des deux                                   |
| 3        | sexe                     | `M` : homme ; toute autre valeur, y compris vide : femme |
| 4 à 6    | catégorie, club, ligue   |                                                          |
| 7        | nation                   | Vide : `FRA`                                             |
| 8        | date_nais                | Ignorée                                                  |
| 9, 10    | licence FIE, licence FFE | La licence FFE prime                                     |

L'export produit `arbitres.csv` avec l'en-tête `NOM;Prenom;Sexe;Categorie;Club;Region;Nationalite` (sept colonnes, relisible par l'import). Les arbitres peuvent aussi venir du bloc `<Arbitres>` d'un XML ; dans ce cas, un arbitre déjà présent (même licence, ou même nom et prénom) n'est pas recréé.

## Fichiers produits : listes et résultats

Les noms proposés reprennent le titre de la compétition, caractères spéciaux remplacés par `_`.

### Liste de tireurs : FFF et TXT

- `.fff` : encodage Windows-1252 (caractères hors de cette page de codes remplacés par `?`), comme l'annonce l'en-tête `WIN` : BellePoule relit tout fichier `FFF;WIN;` en ISO-8859-1. Fins de ligne CRLF, comme les exports Engarde. L'import de l'application essaie l'UTF-8 d'abord, puis Windows-1252 : il relit le fichier sans perte.

```
FFF;WIN;COMPETITION;<organisateur>
<jj/mm/aaaa sans zéro de tête>;<arme>;<sexe>;<catégorie>;<titre>;<titre court>
NOM,Prénom,naissance,sexe,nation;;licence,région,club,classement,,département;<position>,
```

Arme : `fleuret`, `epee`, `sabre` (le sabre laser s'écrit `sabre`). Sexe : `M`, `F`, `X` (mixte). Catégorie : le code FFE de l'extranet en minuscules, comme l'export Engarde (`m9`, `m11`, `m13`, `m15`, `m17`, `m20`, `m23`, `senior`, `v1` à `v4`) ; +35 s'écrit `veteran` (ADR-0050). Les virgules et points-virgules des champs libres sont remplacés par une espace.

- `.txt` : tableau lisible aux colonnes alignées (N°, Nom, Prénom, Sexe, Né(e) avec l'année seule, Nation, Club, Licence, Classement), pour l'impression ou la lecture. Il n'est pas fait pour être réimporté.

### Résultats : FFF

Écrit en Windows-1252 (caractères hors de cette page de codes remplacés par `?`), selon la forme des exports Engarde de l'extranet (fichiers réels anonymisés) et `Classification::DumpToFFF` de BellePoule. Fins de ligne CRLF. Deux formes, selon l'épreuve :

```
FFF;WIN;competition;<organisateur>;individuel
7/6/2027;fleuret;M;senior;<titre>;<titre court>
NOM,Prénom,naissance,sexe,nation,;,,;licence,ligue,club,classement,,département;<rang>,
```

- Individuel : une ligne par tireur, triée par rang. Section 1 : six champs, le dernier (dossard) vide ; section 2 (FIE) : `,,` ; fin de ligne `<rang>,` sans statut, comme Engarde (BellePoule écrit `t` ou `p` en minuscules ; l'application n'écrit plus `T` / `P`, qu'aucun export réel ne porte). Les tireurs exclus sont omis. Un tireur sans rang (carton noir) a un rang vide.
- Par équipes (`par_equipes`) : pour chaque équipe, une ligne par tireur (`NOM,Prénom,naissance,sexe,nation,<dossard>,<équipe>;,,;<national>;<rang équipe>,`), puis une ligne d'équipe sans tireur (`,,,,FRA,,<équipe>;,,;,<ligue>,<club>,,;<rang équipe>,`). Le nom d'équipe est celui de la fédération quand l'épreuve a été créée depuis ses fichiers.

### Résultats : XML

UTF-8. Racine `CompetitionIndividuelle` ou `CompetitionParEquipes`, structure de la spécification FIE reprise par BellePoule et Engarde.

Spécification FIE 3.3 et schéma XSD de référence : [docs/fie](fie/README.md).

Deux profils, produits par le même écrivain ([ADR-0076](adr/0076-export-xml-profils-ffe-fie.md)) : `ffe`, décrit ci-dessous, et `fie` (plus bas). Le fichier est toujours construit par le moteur depuis la base : l'écran le demande par la requête `getResultsXml`, l'outil MCP `export_results` l'écrit, `publishResults` l'envoie (décision 5).

Épreuve artistique : ni XML, ni FFF de résultats, ni GREG, ni FTP (`unsupported_format`, [ADR-0128](adr/0128-exports-ecran-public-artistique.md)). Aucun format fédéral ne porte ses notes ; ses résultats sortent en CSV, classeur `.xlsx` (mêmes lignes que les CSV, nombres natifs), JSON et feuilles PDF ou HTML (fiche d'une prestation, dossier complet et feuille papier du juge, sans note, compris) depuis l'onglet Résultats, qui donne aussi la liste des tireurs (`.txt`, `.fff`) et le `.bpm`.

Attributs d'identification, restitués tels qu'ils ont été lus à l'import fédéral quand l'épreuve en vient :

| Attribut                                                                    | Valeur                                                                                                                                                             |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ID`                                                                        | Identifiant fédéral ; vide sinon, jamais l'identifiant interne                                                                                                     |
| `Annee`                                                                     | Saison d'origine ; sinon calculée (septembre à août), forme `2026 - 2027`                                                                                          |
| `Championnat`, `Federation`, `Domaine`, `Arme`, `Sexe`, `Categorie`, `Date` | Valeurs d'origine si connues                                                                                                                                       |
| `Appel`, `Scratch`, `Debut`                                                 | Horaires de l'épreuve                                                                                                                                              |
| `Organisateur`, `TitreLong`, `Lieu`, `Niveau`, `URLorganisateur`            | Informations de l'épreuve                                                                                                                                          |
| `Tireur/@Classement`                                                        | Rang final dans la compétition (pas le classement national)                                                                                                        |
| `Tireur/@LicenceNat`, `@IdOrigine`                                          | Licence, zéros initiaux conservés                                                                                                                                  |
| `Tireur/@Statut`                                                            | Codes FIE / BellePoule : `Q` qualifié ou en lice (pointé compris), `N` non qualifié (éliminé), `A` abandon, `E` exclusion, `F` forfait ; absent pour un non pointé |
| `Tireur/@Presence`                                                          | `1` pointé, `0` non pointé ou forfait à l'appel                                                                                                                    |

Individuel : `<Tireurs>` (avant tout classement : tous les inscrits, sans les tireurs passés dans une branche ; ensuite : le classement des poules), `<Equipes/>`, `<Arbitres>`, puis `<Phases>` avec `<Pointage/>`, un `<TourDePoules>` par tour de poules joué (`<Poule>` et ses `<Match>` ; `PhaseID` 2, 3… et `ID="Tour n° N"` ; dans un tour clos, `Q` pour un tireur passé au tour suivant, sinon `N` (`A`, `E` ou `F` s'il est sorti), et son rang de clôture du tour, ADR-0076 décision 6), `<PhaseDeTableaux>` (`<SuiteDeTableaux>`, `<Tableau>`, `<Match>` ; tableau en cours, sinon tableau arrêté clos qu'aucun tour de poules ne suit) et `<ClassementGeneral/>`. Les matchs portent la piste, la date et l'heure quand elles sont connues, et les arbitres (`P` principal, `A` second). Un exempt n'a ni score ni statut.

Équipes : `<Equipes>` (`<Equipe ID Nom Nation Ligue Club Classement>` contenant ses `<Tireur>`), puis `<Arbitres>`. Toutes les équipes inscrites y figurent, `Classement` vide tant que le moteur ne les classe pas. Il est produit par le moteur, pour la vue des équipes (boutons « XML (FFE) » et « XML (FIE) », requête `getResultsXml`), l'export XML et la publication GREG et FTP ; le moteur n'écrit `<Phases>` qu'une fois le tableau tiré. Aucun tour de poules n'est écrit dans ce fichier.

#### Profil `fie`

Fichier valide contre `docs/fie/competitionSchema-v20.xsd` (vérifié en test). Mêmes rangs, poules, suites de tableaux, exempts, arbitres et horaires que le profil `ffe` ; seule l'écriture change :

- Où : « XML (FIE) » dans le menu **Exporter** et le centre d'export de l'écran des résultats, et dans la vue des équipes ; format `xml-fie` de l'outil MCP `export_results` (sans `rankingFilter`, comme `xml`). La publication GREG / FTP et le format `xml` restent au profil `ffe`.
- Racine : `Version="3.3"`, `Domaine` fédéral, sinon `C` ; `Arme` hors FIE (Sabre Laser, Autre) : `X` ; `Sexe` `M`, `F` ou `X`. Ni attribut propre à BellePoule (`Couleur`, `Niveau`, `Appel`…), ni `ScoreMax`, `PhaseEnCours`, `<Pointage/>`, `<ClassementGeneral>`, ni `<Equipes/>` en individuel.
- Ordre du schéma : dans `<Match>`, `Arbitre` puis `Tireur` (ou `Equipe`).
- Un attribut entier inconnu (rang d'un tireur exclu par carton noir) est omis, jamais écrit vide.
- Issues (match et liste `<Tireurs>`), d'après le motif enregistré : motif `dns` (forfait ou sortie avant tout match) → `DNS`, forfait → `DNF`, abandon → `MED`, exclusion → `EXC`. Un tireur classé normalement n'a pas de statut dans `<Tireurs>`, dont le statut est lu sur la liste courante des tireurs.
- Listes des phases : `Q` et `N` comme en `ffe`, un tireur sorti y est `N`. Les exemptés du tour de poules (tireurs du tableau absents des poules) sont listés dans `<Tireurs>`, en `X` dans la liste du tour et dans la liste du tableau.
- Un `<TourDePoules>` par tour (`PhaseID` et `ID` 1, 2…, `PhaseSuivanteDesQualifies` vers le tour suivant puis le tableau), `NbQualifiesParPoule NbQualifiesParIndice` d'après la règle de qualification du tour dans la formule (tour clos : qualifiés réels = tireurs du tour suivant) : `pool_winner` 1 et 0 ; `pool_heads` ⌊count ÷ poules⌋, le reste des qualifiés réels à l'indice (jamais négatif) ; autres règles 0 et tous les qualifiés réels ; formule sans tableau 0 et 0.
- Équipes : ni `Place` ni `Cote` sur `<Equipe>`.

### CSV et JSON

Séparateur `;`, encodage UTF-8 sans BOM.

| Export                         | Colonnes                                                                                                               |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Classement (CSV)               | `Rg;Nom;Prénom;Club;V;M;V/M;TD;TR;Statut;Indice` (+ `Quest;Q/M` en sabre laser) ; statut `MED`, `F` ou `X`             |
| Classement (CSV Excel)         | `Rang;Nom;Prénom;Club;Nationalité;V;D;TD;TR;Statut;Indice`, noms entre guillemets, indice calculé par formule (`=H-I`) |
| Résultats finaux (CSV)         | `Rang;Nom;Prénom;Club;Éliminé à`                                                                                       |
| Classement ou résultats (JSON) | Objet avec `competition`, `date` et `ranking` ou `results`                                                             |
| Statistiques détaillées (CSV)  | Statistiques par tireur et par poule                                                                                   |
| Résultats (HTML)               | Page autonome du classement et des résultats                                                                           |

## Fichiers de données : .bpm, .bpf, .bpclub, ZIP de photos

Ces fichiers sont échangés par le contrat d'API en base64 : l'application ne manipule jamais de chemin de fichier côté interface.

### .bpm

Copie d'une base SQLite réduite à une compétition (état d'avancement compris) ou à toute la base (« Enregistrer », sauvegardes automatiques). Le fichier est autonome (pas de journal `-wal`).

- Ouverture : le fichier est copié à part et migré à la version courante ; l'original n'est pas modifié. Ses compétitions sont **fusionnées** dans la base active. Une compétition de même identifiant est remplacée : rouvrir un `.bpm` restaure l'état sauvegardé. Les réglages du poste (`app_settings`) ne sont jamais fusionnés : ceux du poste restent. Le Mode Club et les salles sont fusionnés. Le fichier d'une seule compétition ne contient ni les réglages ni le Mode Club ; une copie de toute la base les contient.
- **Événement** (ADR-0117) : un `.bpm` des journées choisies (leurs épreuves, journal compris, arbitres, pointage, plan publié, indisponibilités, règles de pistes, salles utilisées), sans réglages ni Mode Club, marqué par la table `bpm_event_manifest`. À l'ouverture : épreuves et journées de même identifiant remplacées ; épreuves et arbitres de journée du poste absents du fichier gardés (même licence : la fiche du fichier) ; une salle déjà présente sur le poste est gardée telle quelle.
- Extensions proposées à l'ouverture : `.bpm` et `.db`.
- Un fichier qui n'a pas l'en-tête SQLite est refusé (« Ce fichier n'est pas une sauvegarde BPM - Escrime »).

### .bpm chiffré

Même contenu, enveloppé ainsi : en-tête `BPMENC1` et saut de ligne, longueur (entier 32 bits, gros-boutiste), en-tête JSON (dérivation de clé, sel, vecteur d'initialisation), puis la base chiffrée en AES-256-GCM (étiquette de 16 octets en fin de fichier). La clé vient du mot de passe par scrypt (N = 2^15, r = 8, p = 1). Mot de passe : 8 caractères minimum, normalisé en NFC. Le mot de passe n'est jamais conservé.

À l'ouverture, un fichier chiffré sans mot de passe est refusé (`password_required`) et l'application demande le mot de passe ; un mot de passe faux ou un fichier altéré donne `wrong_password`.

### .bpf

Archive ZIP renommée :

```
tireurs-<titre>.bpf
├── meta.json      version, nom de la compétition, date d'export, nombre de tireurs
└── fencers.json   tableau des fiches de tireurs, photos comprises (URL de données)
```

À l'import, `fencers.json` est validé : tableau de 20 000 tireurs au plus, nom et prénom texte de 200 caractères au plus, licence, club, ligue, nation, e-mail et téléphone de 500 caractères au plus, photo de 3 Mo de texte au plus. Chaque tireur est rapproché des tireurs de la compétition par licence, sinon par nom et prénom (casse ignorée) : trouvé, il est mis à jour (sa photo est conservée si le fichier n'en porte pas) ; sinon, il est ajouté.

### ZIP de photos

- Export : un JPEG par tireur ayant une photo, nommé `<licence>.jpg` (caractères autres que lettres, chiffres, `_` et `-` remplacés par `_`), ou `NOM_Prénom_<début d'identifiant>.jpg` sans licence. Fichier proposé : `photos-<titre>.zip`.
- Import : entrées `.jpg`, `.jpeg` ou `.png` ; le nom du fichier sans extension est la licence. Seules les photos dont la licence correspond exactement à un tireur de la compétition sont appliquées. Le bilan indique « trouvées sur total ».

### .bpclub

Archive ZIP de la sauvegarde d'un club :

```
manifest.json          format, version, club
tables/<table>.json    lignes brutes de chaque table du club
```

Le contenu couvre la fiche du club, les membres (photos comprises), les séances, les présences, les combats, l'inventaire, les prêts et la bibliothèque d'exercices. Le fichier est refusé s'il n'est pas une sauvegarde de club ou s'il vient d'une version plus récente. Un club déjà présent n'est remplacé qu'après confirmation (`club_exists` sinon). L'import est tout ou rien.

### .choreg

Règlement artistique du poste ([ADR-0125](adr/0125-reglements-artistiques-generiques.md) § 7), JSON UTF-8, 256 Ko au plus :

```json
{ "format": "bpm-choreg", "schemaVersion": 1, "profile": { "schemaVersion": 1, "id": "…" } }
```

- Version ou champ inconnu, invariant violé, fichier trop gros : `invalid_file`, rien n'est écrit.
- L'import crée toujours un règlement personnalisé, sous un nouvel identifiant. Les règles non confirmées du fichier sont gardées.
- Schéma : `src/shared/api/rulesProfileSchema.ts`. Les fichiers `.bpm` d'une épreuve ne contiennent pas ces règlements.

## Limites

| Élément                           | Limite                                          | Variable d'environnement        |
| --------------------------------- | ----------------------------------------------- | ------------------------------- |
| Fichier d'import ZIP ou classeur  | 50 Mo                                           | `BP_ZIP_MAX_FILE_BYTES`         |
| Entrées d'une archive             | 5 000                                           | `BP_ZIP_MAX_ENTRIES`            |
| Taille décompressée d'une archive | 200 Mo                                          | `BP_ZIP_MAX_UNCOMPRESSED_BYTES` |
| Taille décompressée d'une entrée  | 20 Mo                                           | `BP_ZIP_MAX_ENTRY_BYTES`        |
| Tireurs d'un `.bpf`               | 20 000                                          | `BP_IMPORT_MAX_FENCERS`         |
| Fichiers de la fédération         | 5 choisis, 5 Mo chacun, 20 lus dans une archive |                                 |

Les noms d'entrée dangereux d'une archive (chemins qui remontent, fichiers cachés) sont écartés.

## Erreurs fréquentes

| Symptôme                                     | Cause probable                                                                          | Remède                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Accents remplacés par `?` ou des carrés      | Fichier ni UTF-8 ni Windows-1252 (par exemple ISO-8859-15)                              | Réenregistrer en UTF-8 depuis un éditeur de texte                    |
| Aucun tireur trouvé dans un CSV              | Nom ou prénom absent, ou nom d'un seul caractère                                        | Vérifier les deux premières colonnes                                 |
| Dates de naissance vides                     | Format `15.03.1995`, mois en lettres, ou cellule Excel de type date                     | Saisir `15/03/1995` en texte                                         |
| Dates de naissance fausses                   | Format `1995-03-15`                                                                     | Convertir en `15/03/1995`                                            |
| Un nombre de licence pris pour un classement | Colonne CLASSEMENT vide dans un CSV à un séparateur                                     | Renseigner la colonne, ou la mettre en dernière position             |
| Classement non appliqué                      | Tireur absent de l'appel, ou nom différent                                              | Importer d'abord la liste, ou ajouter la licence au CSV              |
| Tireurs en double                            | Fichier importé deux fois : les doublons sont signalés mais créés                       | Supprimer les doublons dans l'appel                                  |
| Aucun tireur trouvé dans un XML              | Aucune balise `<Tireur>` avec `Nom` et `Prenom` (fichier tronqué ou d'une autre nature) | Ouvrir le fichier dans un éditeur de texte et vérifier ces attributs |
| Archive refusée                              | Plus de 50 Mo, trop d'entrées, ou fichier d'une autre nature                            | Voir les limites ci-dessus                                           |
