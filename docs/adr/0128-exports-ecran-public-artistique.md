# ADR-0128 — Épreuve artistique : exports comme les épreuves sportives, écran public

- **Statut** : Acceptée (2027-01-01, validée par l'utilisateur : « Valide tout », réponse à la question « ADR-0128 […] Tu valides ? » qui citait D0 à D9), lot E1 livré ; amendée le 2027-01-01 (D5 et D6 : ADR-0092 § 3 compte cinq sortes, [ADR-0127](0127-conduite-epreuve-artistique.md) § 14, amendement B11, lot C11 ; validée par l'utilisateur : « Valide tout ») ; lot E2 livré (D4, D9) ; amendée le 2027-01-02 (§ 6 : à deux programmes, une liste par programme ; validée par l'utilisateur : « Une liste par programme ») ; amendée le 2027-01-02 (rangée D3 : texte courant d'ADR-0092 § 6, « sauf `order` » ; validée par l'utilisateur : « Valide les quatre ») ; lot E4 livré (D1, D2, D3) ; amendée le 2027-01-02 (§§ 3 à 5 : groupes, classeur, logo et bouton HTML, lot E4 ; validée par l'utilisateur : « Valide les sept ») ; lot E3 livré (D7, D8) ; amendée le 2027-01-02 (§§ 9 à 11 : écran public, lot E3 ; validée par l'utilisateur : « Valide les sept », et « Valide » pour l'épreuve inconnue ou sportive) ; lot E5 livré (D5) ; amendée le 2027-01-02 (§ 7 : ordre de passage du dossier, validée par l'utilisateur : « Valide le § 6 » ; formes du dossier et de la fiche, validées par l'utilisateur : « Valide les sept ») ; lot E6 livré (D6) ; amendée le 2027-01-02 (§ 8 : contenu et forme de la feuille vierge, lot E6 ; validée par l'utilisateur : « Valide », réponses aux choix 1 à 4 puis 5 à 10)
- **Date** : 2027-01-01
- **Tickets** : #3081 (suite publiée par l'auteur, § 4.8 et § 7 ; recette E-01, E-02, E-04, E-05) ; épique #2302 ; suite de [ADR-0127](0127-conduite-epreuve-artistique.md) ; s'appuie sur [ADR-0091](0091-escrime-artistique-fichiers-resultats.md), [ADR-0092](0092-escrime-artistique-feuilles-pdf.md), [ADR-0093](0093-escrime-artistique-affichage-public.md), [ADR-0076](0076-export-xml-profils-ffe-fie.md), [ADR-0022](0022-fonctions-du-poste-contrat.md)

## Contexte

L'auteur de #3081 demande « les mêmes exports que les compétitions classiques » et un écran public
qui révèle la note. Le mainteneur a accepté d'ajouter les deux sujets au plan, l'ADR avant le code.

État du code, sur `dev` :

| Demande                                             | Aujourd'hui                                                                                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.bpm`, règlement et journal compris                | **Livré** : liste des épreuves (`App.tsx:445`) et menu Enregistrer sous ; la copie ne retire que les lignes des autres épreuves, le journal reste (`competitionArchive.ts:180`) |
| Liste des participants `.txt`, `.fff`               | Générateurs livrés (`fencerExport.ts:98`, `:150`), sans bouton dans une épreuve artistique : `ArtisticGate.tsx` remplace l'écran qui ouvre `ExportCenterModal`                  |
| CSV, CSV par juge, JSON                             | **Livré** (ADR-0091)                                                                                                                                                            |
| `.xlsx`                                             | Absent aussi des épreuves sportives ; un écrivain générique existe dans le main (`xlsxToCsv.ts:162`)                                                                            |
| HTML autonome                                       | Générateur livré (`artisticPdf.ts:215`), enregistré en PDF ou imprimé seulement                                                                                                 |
| Quatre feuilles, portée, mention provisoire         | **Livré** (ADR-0092), sans logo                                                                                                                                                 |
| Économie d'encre                                    | **Livré** : appliquée par le main à toute impression et à tout PDF (`printInk.ts`)                                                                                              |
| Dossier complet, feuilles vierges                   | Absents                                                                                                                                                                         |
| XML FFE, XML FIE, `.fff` de résultats, GREG, FTP    | Écrits par le moteur pour les épreuves sportives seules ; rien ne dit « artistique » à ces commandes                                                                            |
| Codes de statut FFE réglables, « omettre » éliminés | N'existent pas non plus en sportif : codes fixes (`multiFormatExport.ts:312`)                                                                                                   |
| Publier par un geste explicite                      | **Livré** : état `published` (ADR-0093)                                                                                                                                         |
| Écran public                                        | Une page de téléphone, `results.html`, relue toutes les 30 s ; pas de dernière note, pas de note maximale, pas de pages                                                         |

Trois défauts trouvés à la lecture, avant E1 (qui corrige le premier) :

- **Faux fichier fédéral.** `export_results` (agent MCP, format `xml` ou `xml-fie`), `getResultsXml` et
  `publishResults` vers un dépôt FTP acceptent une épreuve artistique. Le XML part avec les tireurs,
  sans note ni classement artistique, sans erreur (`exportResults.ts:523`, `publishResults.ts:78`). GREG refuse, mais pour
  l'arme seulement (`gregPublication.ts:133`).
- **Ordre de passage vide.** La feuille `order` suit la portée `validated` ou `published` : une prestation
  prévue n'y figure pas. Le jour J, elle s'imprime vide (`resultsReport.ts:21`, `artisticPdf.ts:71`).
  Son statut s'y lit en code anglais (`artisticPdf.ts:81`).
- **Note presque jamais publique.** Les officiels Kata, Chorégraphie et classique portent des règles non
  confirmées, donc un résultat toujours provisoire (`officialRules.ts:96`, `:244`, `:383`,
  `rulesScore.ts:141`), et une copie ne les lève pas (ADR-0125, A7 refusé). Seul le profil
  publié `laser-asl-ffe-2026-2027`, sans retrait des extrêmes ni pénalité de durée, montre aujourd'hui une note au public.

**Aucun format fédéral sourcé.** Le schéma FIE du dépôt n'admet pour `Arme` que `E`, `F`, `S`, `X`, `M`
(`docs/fie/competitionSchema-v20.xsd:13`) ; sa spécification ne cite aucune discipline artistique et
donne à `X` et `M` le sens d'armes mixtes. Une note sur 10, 20 ou 30 n'y a pas de champ. La FFE ne publie
aucun schéma (ADR-0076) et le dépôt n'a aucun fichier fédéral de résultats artistiques. Le `.fff` n'a que
trois armes : un Kata y serait un classement de « sabre » (`fencerExport.ts:232`).

## Décision

Chaque point entre en vigueur avec la PR du lot qui le livre. Un point marqué **(suspendu : Dn)** attend
le lot qui livre cet amendement ; la phrase en vigueur s'applique jusque-là. Ni migration, ni événement, ni droit nouveau.

### Exports

1. **Refus des formats sportifs.** On refuse une épreuve artistique dans `exportResults` (tous ses
   formats), `getResultsXml` et `publishResults`, avant toute écriture ou tout envoi, par le code
   existant `unsupported_format`. Le message renvoie à `getArtisticResultsFile` et `getArtisticReport`.
   Une épreuve est artistique quand son journal porte un profil (ADR-0088).
2. **Ni XML, ni `.fff` de résultats, ni GREG, ni FTP.** On n'écrit aucun code d'arme, d'épreuve ou de
   statut inventé. On rouvre le sujet avec une source : spécification fédérale, ou fichier artistique
   réel accepté par l'extranet. Le formulaire de métadonnées fédérales et la table de statuts
   attendent la même source : sans fichier fédéral, ils ne servent à rien.
3. **Emplacement** _(Amendé le 2027-01-02 : remplace « Emplacement (suspendu : D1) » ; D1 écrit avec le lot E4.)_**.** On garde les exports dans l'onglet Résultats, près du classement
   (ADR-0127 § 1). On n'ouvre pas `ExportCenterModal` : ses données sont des poules, un tableau et un
   classement de poules. On réutilise ses fonctions et ses libellés (`exportCenter.*`).
   - Un groupe « Tireurs » donne la liste `.txt` et `.fff`, par les générateurs existants : c'est une liste
     d'engagés, sans résultat. L'arme y est celle de l'épreuve, comme en sportif : `sabre` au laser, vide
     en classique.
   - On ajoute le bouton `.bpm`, par `saveCompetitionFile`, avec le même refus sur un poste client.
   - L'avertissement de données personnelles (`privacy.export_warning`) s'affiche comme en sportif.
   - _(Amendé le 2027-01-02 : ajout)_ `.bpm` reste inactif tant que l'état de connexion est inconnu ; il est
     dans un groupe « Compétition » à part, le choix de portée ne s'y appliquant pas. Sans tireur, le groupe
     « Tireurs » est masqué.
4. **Classeur** _(Amendé le 2027-01-02 : remplace « Classeur (suspendu : D2) » ; D2 écrit avec le lot E4.)_**.** `getArtisticResultsFile` reçoit deux formats, `xlsx` et `xlsx_detail` :
   mêmes lignes que `csv` et `csv_detail`, écrites par `rowsToXlsx` dans le main. Nombres natifs, textes en
   ligne, donc sans formule. Une note absente est une cellule vide. Pas de « CSV Excel » : le CSV écrit
   `7.55`, qu'un tableur en français lit comme du texte ; le classeur règle ce point.
   La feuille se nomme « Resultats », ses en-têtes sont ceux du CSV, en français. Un texte commençant par `=`
   y reste tel quel, sans l'apostrophe du CSV _(Amendé le 2027-01-02 : ajout)_.
5. **HTML et logo** _(Amendé le 2027-01-02 : remplace « HTML et logo (suspendu : D3) » ; D3 écrit avec le lot E4.)_**.** La feuille choisie s'enregistre aussi en HTML autonome, même
   générateur. Les feuilles portent le logo du poste, s'il existe, comme les autres documents. L'éditeur
   de modèles ne s'ouvre pas aux feuilles artistiques : ses colonnes décrivent poules, tableau et classement sportif.
   Le HTML est un document du DT, noms complets compris, pas une page à mettre en ligne.
   Un logo qui n'est pas une image intégrée (`data:image/`) est ignoré : une feuille ne charge rien du
   réseau. Le bouton « HTML » ne se traduit pas _(Amendé le 2027-01-02 : ajout)_.
6. **Ordre de passage réel** _(Amendé le 2027-01-02 : remplace « Ordre de passage réel (suspendu : D4) » ; D4 écrit avec le lot E2.)_**.** `getArtisticReport` reçoit la portée `order` : toutes les
   prestations non sorties, dans l'ordre de passage. À deux programmes (Kata, classique), une liste par
   programme, le premier puis le second, chacune dans l'ordre de ce programme ; une ligne par passage
   ([ADR-0127](0127-conduite-epreuve-artistique.md) § 6), avec l'état de ce passage, qui est celui de la
   prestation tant qu'elle n'est pas conduite par passage _(Amendé le 2027-01-02 : ajout)_.
   Chaque ligne n'y porte que le numéro, le titre, les participants, l'état et, à deux programmes, le
   programme _(Amendé le 2027-01-02 : remplace « le numéro, le titre, les participants et l'état »)_ ; tout champ de note, de rang, de pénalité ou d'incident est vide. La feuille `order`
   l'utilise toujours, quel que soit le choix de portée, et traduit l'état.
7. **Fiche d'une prestation et dossier** _(Amendé le 2027-01-02 : remplace « Fiche d'une prestation et dossier (suspendu : D5) » ; D5 écrit avec le lot E5.)_**.** La feuille `detail` se limite en option à une
   prestation, avec son rang dans la portée : c'est la fiche individuelle ou d'équipe. Une sortie « Dossier
   complet » réunit `order`, `ranking`, `detail` et `deliberation` par l'assembleur existant
   (`bookAssembly.ts`), dans la portée choisie, sauf `order`, toujours dans la portée `order`
   (§ 6) _(Amendé le 2027-01-02 : remplace « (`bookAssembly.ts`), dans la portée choisie. »)_.
   - _(Amendé le 2027-01-02 : ajout)_ Le dossier est un choix de la liste des feuilles : il s'imprime, s'exporte
     en PDF et en HTML ; seul le PDF numérote les pages au sommaire. Sa page de garde porte le logo et le titre
     de l'épreuve, et `detail` y liste toutes les prestations, sans rang.
   - La fiche ne nomme pas les participants et garde le titre et le nom de fichier de `detail`. Un changement
     de portée qui exclut la prestation choisie revient à toutes les prestations _(Amendé le 2027-01-02 : ajout)_.
8. **Feuilles vierges** _(Amendé le 2027-01-02 : remplace « Feuilles vierges (suspendu : D6) » ; D6 écrit avec le lot E6.)_**.** Une feuille `blank` donne la feuille papier du juge, tirée du
   règlement de l'épreuve : cellules et passes en Kata, phrases et critères ailleurs, maximum de chaque
   note, lignes juge et signature. Une par prestation, ou sans prestation. Aucune note ni
   règle dans le générateur. La saisie se reporte par la feuille de juge du poste.
   - _(Amendé le 2027-01-02 : ajout)_ Les prestations sont celles de la portée `order`, quel que soit le choix de
     portée : une feuille par prestation non sortie, validées et publiées comprises, pas une par juge. Seuls le
     numéro et le titre l'identifient : ni participants, ni juge. Sans prestation inscrite, « Sans prestation »
     est le seul choix.
   - À deux programmes, une seule feuille, un bloc par programme, avec son numéro de passage et ses lignes juge
     et signature _(Amendé le 2027-01-02 : ajout)_. Dix lignes de phrases ou d'éléments, le règlement n'en fixant
     pas le nombre _(Amendé le 2027-01-02 : ajout)_. Au passage 1 du Kata, une ligne par passe : cases « Sans
     faute », chaque faute avec son retrait, « Passe manquée » _(Amendé le 2027-01-02 : ajout)_.
   - Rien de déclaré n'est pré-imprimé. Ni total, ni N1, ni N2 à remplir : le moteur calcule ; pas de mention
     « provisoire ». La feuille `blank` n'entre pas au dossier complet _(Amendé le 2027-01-02 : ajout)_.

### Écran public

9. **Page dédiée** _(Amendé le 2027-01-02 : remplace « Page dédiée (suspendu : D7) » ; D7 écrit avec le lot E3.)_**.** On sert `/competition/:id/ecran` sur le serveur distant, en HTTPS, à
   côté de `results.html`, qui reste la page des téléphones. En haut la prestation ; en bas le classement publié,
   par pages de 10 lignes, 8 s chacune ; en coin l'état de la connexion, lu de la dernière réponse. Lecture seule, aucun socket, aucune
   commande. L'adresse se copie depuis le volet de la saisie distante. La carte « Affichage public » de ce volet donne aussi son
   QR code _(Amendé le 2027-01-02 : ajout)_.
   - Données : la route publique existante, seule source. Elle est relue toutes les 5 s par cette page.
     Le serveur garde l'état rejoué tant que la révision du journal ne change pas.
   - Textes posés par `textContent`, libellés `results.artistic_*` des dix langues.
   - _(Amendé le 2027-01-02 : ajout)_ Sans réponse en 5 s, l'écran dit « Hors ligne » et garde l'affichage. Une
     épreuve inconnue ou sportive n'affiche qu'un message.
10. **Dernière note** _(Amendé le 2027-01-02 : remplace « Dernière note (suspendu : D8) » ; D8 écrit avec le lot E3.)_**.** La vue publique ajoute `revealed` : la dernière prestation publiée,
    jusqu'au prochain départ d'une prestation (`running`, hors reprise après `interrupted`). L'ordre du
    journal suffit. La fin de saisie et la validation ne révèlent rien.
    La note révélée remplace en haut la prestation en cours, même si la suivante est déjà appelée. À deux
    programmes, le départ d'un passage l'efface ; sa reprise après interruption, non _(Amendé le 2027-01-02 : ajout)_.
    - Une nouvelle `revealed` joue une animation, jamais sous `prefers-reduced-motion`. Au premier chargement de
      la page, pas d'animation.
    - Provisoire : « Provisoire », sans chiffre ni rang, selon l'ADR-0093 § 2, **inchangé**.
11. **Contexte de la note** _(Amendé le 2027-01-02 : remplace « Contexte de la note (suspendu : D8) » ; D8 écrit avec le lot E3.)_**.** La vue ajoute la note maximale du règlement (`max`, calculée
    par le domaine, `null` si le règlement n'en fixe pas) et la catégorie de la prestation. Le tour ou le programme en cours
    ne s'affiche qu'avec les passages (ADR-0127, lot C10) : le journal ne le connaît pas avant. L'écran ne montre pas le programme en cours
    _(Amendé le 2027-01-02 : ajout)_. La catégorie part en code et la page la traduit, sans le libellé propre d'un
    règlement personnalisé ; la note maximale des trois profils publiés vient de leur formule (30, 10, 20)
    _(Amendé le 2027-01-02 : ajout)_.
12. **Confidentialité.** ADR-0093 § 3 reste entier : ni bulletin, ni juge, ni signalement, ni motif
    de carton, ni note d'une prestation non publiée. Un test vérifie les clés exactes de la réponse. Les noms suivent le réglage RGPD ; le titre, lui, n'est pas masqué :
    il ne doit pas contenir de nom (ADR-0127 § 3).

## Amendements nécessaires

D0 à D9 sont acceptés. Chacun s'écrit à sa place dans la PR du lot qui le livre (ADR-0001) ; D0 est
écrit avec E1.

| N°  | ADR                   | Phrase en vigueur                                                                                                                                                                                                                                                                                 | Phrase proposée                                                                                                                                                                                              | Coût                                                             | Avis                |
| --- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- | ------------------- |
| D0  | 0076 § 5              | « `publishResults` (GREG, FTP) publie toujours le profil `ffe` »                                                                                                                                                                                                                                  | Ajout : « ; une épreuve artistique est refusée (`unsupported_format`), comme par `getResultsXml` et `export_results` »                                                                                       | Une garde, trois appels                                          | Accepter            |
| D1  | 0091 § 7              | « choix de la portée et trois boutons d'export près du classement. »                                                                                                                                                                                                                              | « choix de la portée, fichiers de résultats, liste des tireurs (`.txt`, `.fff`) et `.bpm`, près du classement. »                                                                                             | Écran seul                                                       | Accepter            |
| D1  | 0127 § 14             | « L'onglet Résultats garde fichiers et feuilles existants près du classement. »                                                                                                                                                                                                                   | Ajout : « L'ADR-0128 y ajoute ses formats, la liste des tireurs et le `.bpm`. »                                                                                                                              | Aucun                                                            | Accepter            |
| D2  | 0091 § 5              | « `format` (`csv` : une ligne par prestation ; `csv_detail` : une ligne par juge et programme ; `json` : rapport complet »                                                                                                                                                                        | Ajout : « `xlsx` et `xlsx_detail` : mêmes lignes, en classeur »                                                                                                                                              | 2 valeurs d'énumération ; écrivain déjà dans le main             | Accepter            |
| D2  | 0088                  | « fichier CSV ou JSON des résultats d'une portée, décisions appliquées seulement »                                                                                                                                                                                                                | « fichier CSV, classeur ou JSON des résultats d'une portée, décisions appliquées seulement »                                                                                                                 | Aucun                                                            | Accepter            |
| D3  | 0092 § 6              | « choix de la feuille, boutons « Imprimer » (`platform.print`) et « Exporter en PDF » (`platform.exportPdf`) près du classement, mêmes portées que les fichiers, sauf `order`, toujours dans la portée `order`. » _(Amendé le 2027-01-02 : remplace « mêmes portées que les fichiers. », lot E2)_ | « choix de la feuille, boutons « Imprimer », « Exporter en PDF » et « HTML » (`platform.saveFile`), logo du poste ; mêmes portées que les fichiers, sauf `order` »                                           | Faible                                                           | Accepter            |
| D4  | 0092 § 1              | « rend les lignes du rapport du domaine (ADR-0091 §1), classées et limitées à la portée (`validated` par défaut, ou `published`) »                                                                                                                                                                | Ajout : « ; la portée `order`, propre à l'ordre de passage, rend toutes les prestations non sorties, sans note, rang, pénalité ni incident »                                                                 | 1 valeur d'énumération ; corrige une feuille inutile le jour J   | Accepter            |
| D5  | 0092 § 3              | « générateurs HTML purs, cinq sortes » _(Amendé le 2027-01-01 : remplace « quatre sortes »)_                                                                                                                                                                                                      | Ajout : « `detail` se limite en option à une prestation ; un dossier réunit `order`, `ranking`, `detail` et `deliberation` » _(Amendé le 2027-01-01 : remplace « les quatre »)_                              | Environ 2 Kio de code et 2 clés                                  | Accepter            |
| D6  | 0092 § 3              | « générateurs HTML purs, cinq sortes » _(Amendé le 2027-01-01 : remplace « quatre sortes »)_                                                                                                                                                                                                      | Une sorte de plus, `blank`, feuille papier du juge ; compte à accorder avec `ballot` (ADR-0127, B11)                                                                                                         | Le plus lourd : générateur et 8 à 10 clés, budget du bundle      | Accepter, après C11 |
| D7  | 0093 § 5, § 6, Limite | « **Page** : `results.html` (`/competition/:id/results`) affiche cette vue quand l'épreuve est artistique » ; « **Hors lot** : kiosque et projecteur dédiés, notification de passage, cas de référence EA-01. » ; « la vue se rafraîchit par interrogation (30 s), pas par diffusion. »           | Ajout : « et `/competition/:id/ecran`, page de projecteur » ; « Hors lot : kiosque, notification de passage, cas de référence EA-01. » ; « 30 s sur `results.html`, 5 s sur l'écran ; jamais par diffusion » | 1 page, 1 route de page, 1 mémoire par révision ; hors du bundle | Accepter            |
| D8  | 0093 § 1              | « `results` = rapport de portée `published` (ADR-0091 §2), reclassé entre prestations publiées. Aucune autre donnée n'en sort. »                                                                                                                                                                  | « […] ; `revealed` = dernière prestation publiée, jusqu'au prochain départ ; catégorie de chaque prestation ; note maximale du règlement. Aucune autre donnée n'en sort. »                                   | Champ d'état rejoué, aucun événement                             | Accepter            |
| D9  | 0127, Contexte        | « La suite annoncée « dans le commentaire ci-dessous » n'a jamais été publiée »                                                                                                                                                                                                                   | « […] n'était pas publiée à la rédaction ; elle l'est depuis, en commentaire de #3081 : § 4.8 et § 7 traités par l'ADR-0128 »                                                                                | Aucun ; les autres écarts restent à poser                        | Accepter            |

Phrases contestées par la demande, à **garder** :

| ADR      | Phrase en vigueur                                                                      | Demande                         | Pourquoi garder                                                                                        |
| -------- | -------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 0091     | « Le XML sportif de la FIE ne sait pas représenter ce format : il n'est pas utilisé. » | XML FFE et FIE (E-04)           | Ni arme, ni note : tout champ serait inventé                                                           |
| 0127 § 1 | « Pas d'onglet Exports »                                                               | Onglet « Exports »              | Deux endroits pour un même classement                                                                  |
| 0093 § 2 | « le public ne voit jamais un résultat provisoire chiffré »                            | Note `/20`, `/30`, `/10` (E-01) | L'auteur la confirme (E-02) ; E-01 n'est donc vérifiable qu'avec un règlement confirmé par un référent |

## Lots

Une PR par lot, dans cet ordre. E1 est livré tout de suite ; E2 à E6 viennent après les lots C3 à C11
d'[ADR-0127](0127-conduite-epreuve-artistique.md).

| Lot | Contenu                                           | Préalable  | Bundle du poste                    |
| --- | ------------------------------------------------- | ---------- | ---------------------------------- |
| E1  | Refus des formats sportifs (§ 1, § 2)             | D0         | nul                                |
| E2  | Ordre de passage réel (§ 6)                       | D4, D9     | < 1 Kio, libellés d'état existants |
| E3  | Écran public (§ 9 à § 12)                         | D7, D8     | ≈ 1 Kio (lien à copier)            |
| E4  | Tireurs, `.bpm`, classeur, HTML, logo (§ 3 à § 5) | D1, D2, D3 | ≈ 3 Kio                            |
| E5  | Fiche d'une prestation, dossier complet (§ 7)     | D5         | ≈ 3 Kio                            |
| E6  | Feuilles vierges (§ 8)                            | D6 ; C11   | ≈ 8 à 10 Kio                       |

Les tailles sont des estimations : chaque PR mesure la sienne.

## Conséquences

- **Budget** : le bundle du poste est à environ 11 Kio de ses 12,2 Mio (`check-bundle-size.js:77`). Une clé
  d'interface dans dix langues pèse environ 0,4 Kio. E1 à E3 tiennent ; E4 et E5 seulement si les lots
  d'ADR-0127 laissent la marge. E6 demande sans doute un relèvement, accordé par le mainteneur, ou un
  gain ailleurs. La page du § 9 et ses traductions sont hors de ce budget.
- E1 retire un comportement : l'agent MCP ne produit plus de XML pour une épreuve artistique.
- L'organisateur transmet ses résultats à la fédération en PDF, CSV ou classeur, pas en fichier fédéral.
- Avec les règlements officiels actuels, l'écran affichera « Provisoire » à chaque publication.
- Une prestation publiée ne se rouvre pas (ADR-0090 § 7) : on publie après le délai de réclamation.
- `docs/MCP.md`, `docs/API_CONTRACT.md` et `docs/I18N.md` suivent leurs lots.

## Alternatives écartées

- **XML avec `Arme="X"`** : « X » veut dire armes mixtes ; le fichier serait valide et faux.
- **`.fff` d'un Kata en « sabre »** : l'extranet pourrait l'enregistrer comme un classement sportif.
- **Ouvrir `ExportCenterModal`** : presque chaque section y serait vide ou fausse.
- **Agrandir `results.html`** : une page de téléphone et un projecteur n'ont pas la même mise en page.
- **Diffusion par socket** : un rôle public de plus à filtrer, pour gagner moins de 5 s.
- **Chiffrer une note provisoire avec un avertissement** : interdit par l'ADR-0093.
