# ADR-0092 — Escrime artistique : feuilles imprimées et PDF (ordre de passage, classement, notes détaillées, procès-verbal des cartons)

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « j'autorise la validation d'ADR », message du 2026-12-17 qui lance l'épique #2302 ; lot demandé par le mainteneur : « Fais tout ») ; amendée le 2026-12-17 par l'[ADR-0097](0097-escrime-artistique-comptes-juges.md) (§ 1 : `detail` d'un compte du réseau limité au juge lié ; validée par le mainteneur : « ADR autorisé ») ; amendée le 2026-12-17 (§7 : écran public livré par [ADR-0093](0093-escrime-artistique-affichage-public.md), sous la même validation d'ADR déléguée) ; amendée le 2026-12-31 (§ 2 et § 5 : nom, révision et libellés d'un règlement personnalisé sur ses feuilles, [ADR-0125](0125-reglements-artistiques-generiques.md), #3081, amendement A12 ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR », message du 2026-12-31) ; amendée le 2026-12-31 (§ 2 et § 3 : pénalités de durée et d'opposition au procès-verbal, maximum de N1 et de N2, [ADR-0125](0125-reglements-artistiques-generiques.md) § 6 ; demandée par l'utilisateur : « oui, code la notation Kata et Chorégraphie r2 » ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») ; amendée le 2026-12-31 (§ 3 et § 5 : feuilles du Kata, [ADR-0125](0125-reglements-artistiques-generiques.md) § 6 ; demandée par l'utilisateur : « oui, code la notation Kata et Chorégraphie r2 » ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») ; amendée le 2027-01-01 (§ 2 : juges ayant signalé, [ADR-0127](0127-conduite-epreuve-artistique.md) § 11 ; validée par l'utilisateur : « Valide les cinq ») ; amendée le 2027-01-01 (§§ 1, 3, 5 et 7 : feuille `ballot`, bulletin d'un juge, [ADR-0127](0127-conduite-epreuve-artistique.md) § 14, amendement B11, lot C11 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-02 (§ 3 : règles de la feuille `ballot` ; validée par l'utilisateur : « Valide tout ») ; confirmée le 2027-01-02 (§ 5 : ajouts de la feuille `ballot`, lot C11 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-02 (§§ 1 et 6 : portée `order` de l'ordre de passage, [ADR-0128](0128-exports-ecran-public-artistique.md) § 6, amendement D4, lot E2 ; validée par l'utilisateur : « Valide tout », ADR-0128, D0 à D9) ; amendée le 2027-01-02 (§§ 1, 5 et 6 : `penaltyTotal` vide dans la portée `order`, état fourni par l'écran, feuille `order` toujours dans cette portée ; validée par l'utilisateur : « Valide les quatre ») ; amendée le 2027-01-02 (§§ 1, 3 et 5 : ordre de passage d'un règlement à deux programmes, [ADR-0128](0128-exports-ecran-public-artistique.md) § 6 ; validée par l'utilisateur : « Une liste par programme ») ; amendée le 2027-01-02 (§ 6 : feuille en HTML, logo du poste, [ADR-0128](0128-exports-ecran-public-artistique.md) § 5, amendement D3, lot E4 ; validée par l'utilisateur : « Valide tout », ADR-0128, D0 à D9) ; amendée le 2027-01-02 (§ 3 : `detail` d'une prestation, dossier, [ADR-0128](0128-exports-ecran-public-artistique.md) § 7, amendement D5, lot E5 ; validée par l'utilisateur : « Valide tout », ADR-0128, D0 à D9) ; amendée le 2027-01-02 (§ 3 : feuille `blank`, [ADR-0128](0128-exports-ecran-public-artistique.md) § 8, amendement D6, lot E6 ; validée par l'utilisateur : « Valide tout », ADR-0128, D0 à D9) ; amendement proposé le 2027-01-02 par l'utilisateur (§§ 1, 5 et 6 : portée et libellés de la feuille `blank`, lot E6) ; amendée le 2027-01-02 (§§ 1, 5 et 6 : portée, libellés et titre de `blank` ; validée par l'utilisateur : « Valide »)
- **Date** : 2026-12-17
- **Tickets** : EA-13 #2316 (classements, exports, affichage public : deuxième tranche, feuilles PDF) ; épique #2302 ; s'appuie sur [ADR-0087](0087-escrime-artistique-domaine-profils.md), [ADR-0088](0088-escrime-artistique-journal-contrat.md), [ADR-0090](0090-escrime-artistique-deliberation-cartons.md), [ADR-0091](0091-escrime-artistique-fichiers-resultats.md), [ADR-0021](0021-services-plateforme.md), [ADR-0008](0008-nommage-contrat.md)

## Contexte

Le DT imprime l'ordre de passage, le classement, les notes par juge et le procès-verbal des cartons.
Les feuilles existantes (poules, tableau, appel) sont des générateurs HTML purs dans
`src/shared/utils/pdfExport/`, rendus par `usePlatform()` (impression, PDF).

## Décision

1. **Une source** : la requête `getArtisticReport` (`competition:read`, ADR-0008, outil MCP
   `get_artistic_report`) rend les lignes du rapport du domaine (ADR-0091 §1), classées et limitées à
   la portée (`validated` par défaut, ou `published` ; la portée `order`, propre à l'ordre de passage
   et à la feuille `blank` _(Amendé le 2027-01-02 : ajout, ADR-0128 § 8)_,
   rend toutes les prestations non sorties, sans note, rang, pénalité ni incident _(Amendé le 2027-01-02 : ajout,
   [ADR-0128](0128-exports-ecran-public-artistique.md) § 6)_ ; `penaltyTotal` y vaut `null`, jamais zéro
   _(Amendé le 2027-01-02 : ajout)_ ; à deux programmes, elle rend une ligne par passage, avec son `program`
   _(Amendé le 2027-01-02 : ajout)_), avec les participants nommés par le moteur. Elle
   partage son constructeur avec `getArtisticResultsFile` : fichier et feuille ne peuvent pas diverger.
   Chaque note de juge porte son bulletin (phrases, critères, cellules d'un Kata)
   _(Amendé le 2027-01-01 : ajout, ADR-0127 § 14)_.
   _(Amendé le 2026-12-17, ADR-0097)_ Pour un compte du réseau hors Direction technique, les notes
   par juge et leurs bulletins (`detail`, `ballot`) se limitent au juge lié au compte, aucune sans lien
   _(Amendé le 2027-01-01 : remplace « les notes par juge (`detail`) se limitent au juge lié au compte,
   aucune sans lien »)_. Le fichier de
   résultats (ADR-0091) applique le même filtre : fichier et feuille ne divergent pas.
   Le schéma de sortie est un vrai schéma zod.
2. **Incidents** : chaque ligne porte les incidents **tranchés** (décision du jury : motif du
   catalogue, carton, temps, nombre de juges distincts ayant signalé _(Amendé le 2027-01-01 : remplace « nombre de juges distincts »)_, issue, points, élimination). Un signalement
   non tranché ou une proposition ne sort jamais d'un rapport (ADR-0090). Aucun texte libre : des
   identifiants et des codes du catalogue seulement, sauf, pour un règlement générique, son nom, sa
   révision et ses libellés de motif, rendus à part (`rules`, `null` pour un profil publié)
   _(Amendé le 2026-12-31 : remplace « Aucun texte libre : des identifiants et des codes du catalogue
   seulement »)_ (`reason` et `color` sont validés contre le catalogue du profil à l'écriture du signalement, `artistic_penalty_reason_invalid` sinon ; le rapport ne les retranscrit pas autrement).
   Les pénalités de durée et d'opposition **décidées** d'un règlement générique portent leur motif et
   leur couleur (`penalties`) et figurent au procès-verbal après les incidents ; un écart non décidé n'y
   figure pas _(Amendé le 2026-12-31 : ajout, ADR-0125 § 6)_.
3. **Feuilles** : `src/shared/utils/pdfExport/artisticPdf.ts`, générateurs HTML purs, six sortes
   _(Amendé le 2027-01-02 : remplace « cinq sortes », [ADR-0128](0128-exports-ecran-public-artistique.md) § 8)_
   _(Amendé le 2027-01-01 : remplace « quatre sortes »)_ :
   `order` (ordre de passage, sans note ; à deux programmes, une liste par programme _(Amendé le 2027-01-02 : ajout, ADR-0128 § 6)_), `ranking` (classement : N1, N2, moyenne, pénalités, note
   finale, départage, remarque), `detail` (notes de chaque juge par programme, note écartée et
   bulletin incomplet signalés), `deliberation` (procès-verbal : incidents tranchés par prestation,
   puis pénalités de durée et d'opposition décidées, § 2 _(Amendé le 2026-12-31 : remplace
   « procès-verbal : incidents tranchés par prestation »)_), `ballot` (bulletin d'un juge, phrase par phrase
   ou cellule par cellule) _(Amendé le 2027-01-01 : ajout, ADR-0127 § 14)_, `blank` (feuille papier du
   juge, tirée du règlement de l'épreuve, sans aucune note) _(Amendé le 2027-01-02 : ajout, ADR-0128 § 8)_.
   `detail` se limite en option à une prestation ; un dossier réunit `order`, `ranking`, `detail` et
   `deliberation` _(Amendé le 2027-01-02 : ajout, [ADR-0128](0128-exports-ecran-public-artistique.md) § 7)_.
   Feuille `ballot` : un seul juge par feuille, choisi à l'écran ; il y figure par son numéro, jamais
   par son nom, et ce numéro est dans le nom du fichier. Ni note finale de la prestation, ni carton,
   ni voix. Un juge remplacé depuis reste au choix : son bulletin compte encore dans le calcul
   _(Amendé le 2027-01-02 : ajout)_.
   Avec une somme pondérée générique, les colonnes N1 et N2 portent leur maximum (`N1 /20`, `N2 /10`)
   _(Amendé le 2026-12-31 : ajout, ADR-0125 § 6)_.
   Kata : N1 est la technique du premier passage, N2 l'engagement du second (`N1 /75`, `N2 /25`), la
   moyenne est sur 100, pénalités et note finale sur 20 ; `detail` a un tableau par passage, une note de
   l'autre passage est un tiret ; les passages portent leur nom traduit, fourni par l'écran
   _(Amendé le 2026-12-31 : ajout, ADR-0125 § 6)_.
   Aucune règle ni calcul : mise en page de valeurs déjà calculées ; une note absente est un tiret,
   jamais zéro (ADR-0087), aucun arrondi caché hors affichage à deux décimales.
4. **Résultat provisoire** : une mention explicite figure sur toute feuille de notes dont le
   rapport est provisoire (règle non confirmée du profil, ADR-0087).
5. **Sûreté** : toute donnée dynamique passe par `escapeHtml` ; aucun nettoyage par expression
   régulière. Le nom de fichier proposé passe par `exportFileName`. Les libellés sont des clés
   `pdf.*` des dix langues, sauf le nom des passages d'un Kata, l'état d'une prestation ou d'un passage
   (clés `artistic.status_*`) et le nom des programmes sur la feuille `order` _(Amendé le 2027-01-02 : ajout, ADR-0128 § 6)_ et, sur la feuille `ballot`, ceux des
   critères, difficultés, éléments, cellules et fautes du règlement, fournis par l'écran (§ 3). _(Amendé le
   2027-01-01 : remplace « sauf le nom des passages d'un Kata, fourni par l'écran (§ 3). »)_ La feuille
   `blank` suit la même règle que `ballot` ; son titre est la clé `artistic.sheet_blank` et le nom de ses
   programmes la clé `artistic.program_*` _(Amendé le 2027-01-02 : ajout, ADR-0128 § 8)_. _(Amendé le
   2026-12-31 : remplace « Les libellés sont des clés `pdf.*` des dix langues ; »)_ Le libellé d'un motif de carton est celui du règlement
   personnalisé de l'épreuve, sinon il est fourni par l'écran (clé `artistic.reason_*`). Chaque
   feuille d'une épreuve à règlement générique porte le nom du règlement et, s'il est personnalisé,
   sa révision, jamais « Officiel ». _(Amendé le 2026-12-31 : remplace « le libellé d'un motif de
   carton est fourni par l'écran (clé `artistic.reason_*`). »)_
6. **Interface** : choix de la feuille, boutons « Imprimer » (`platform.print`), « Exporter en PDF »
   (`platform.exportPdf`) et « HTML » (`platform.saveFile`) près du classement, logo du poste _(Amendé le
   2027-01-02 : remplace « boutons « Imprimer » (`platform.print`) et « Exporter en PDF »
   (`platform.exportPdf`) près du classement, », [ADR-0128](0128-exports-ecran-public-artistique.md) § 5)_ ; mêmes portées que les fichiers, sauf `order`, toujours dans
   la portée `order` _(Amendé le 2027-01-02 : remplace « mêmes portées que les fichiers. », ADR-0128 § 6)_,
   et `blank`, dont les prestations viennent de la portée `order` _(Amendé le 2027-01-02 : ajout, ADR-0128 § 8)_.
7. **Hors lot** : rapport d'assesseurs (chronométrage), rendu visuel
   du `.chore`, cas de référence EA-01 _(Amendé le 2027-01-01 : remplace « bulletins phrase par phrase,
   rapport d'assesseurs » : la feuille `ballot` est livrée, § 3)_ _(Amendé le 2026-12-17 : remplace « écran public et action de publication » : l'écran public est livré par ADR-0093)_.

## Conséquences

- Aucune migration ; aucun événement nouveau ; journaux existants inchangés.
- Coût : 1 requête, 1 générateur, clés `pdf.*` ×10 langues.
- Limite : les feuilles du poste nomment les participants ; leur diffusion relève du DT.

## Alternatives écartées

- Recalculer le classement dans le générateur : deux sources de vérité.
- Imprimer depuis `getArtisticState` : ne porte ni portée ni reclassement.
