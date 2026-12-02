# Formats de fichiers : quel fichier pour quoi

Cette page dit quel fichier utiliser, ce qu'il contient et par quel menu l'importer ou l'exporter. Les colonnes, les encodages et les règles de lecture sont dans la [référence technique](docs/FORMATS_TECHNIQUE.md).

Les fichiers de compétition contiennent des données personnelles (noms, dates de naissance, licences, photos). Ne les transmettez qu'aux personnes autorisées. Pour un `.bpm`, préférez la version chiffrée.

## Quel fichier pour quoi

| Je veux... | Fichier | Détail |
|---|---|---|
| Sauvegarder une compétition, ou la porter sur un autre ordinateur | `.bpm` | [Sauvegarde de compétition](#bpm--sauvegarde-de-compétition) |
| Transmettre une compétition sans exposer les données | `.bpm` chiffré | [Archive chiffrée](#bpm-chiffré--archive-protégée-par-mot-de-passe) |
| Copier les tireurs, photos comprises, d'une compétition à l'autre | `.bpf` | [Tireurs et photos](#bpf--tireurs-et-photos) |
| Sauvegarder ou déplacer un club (Mode Club) | `.bpclub` | [Sauvegarde du club](#bpclub--sauvegarde-du-club) |
| Importer la liste des inscrits de la fédération, ou l'exporter | `.fff`, `.txt` | [Liste FFE](#fff-et-txt--liste-ffe) |
| Reprendre une compétition BellePoule, ou un XML de la fédération | `.cotcot`, `.xml` | [XML BellePoule et FFE](#xml-bellepoule-et-ffe) |
| Importer un tableau de tireurs, de classement ou d'arbitres | `.csv`, `.xlsx` | [CSV et Excel](#csv-et-excel) |
| Partir du dossier fourni par la fédération | `.zip` | [Fichiers de la fédération](#fichiers-de-la-fédération) |
| Ajouter ou sortir les photos des tireurs | `.zip` | [ZIP de photos](#zip-de-photos) |
| Imprimer ou archiver les feuilles et les résultats | `.pdf` | [PDF](#pdf) |
| Envoyer les résultats à la fédération | `.xml`, `.fff` | [Résultats pour la fédération](#résultats-pour-la-fédération) |

## .bpm : sauvegarde de compétition

**Contenu.** Une compétition complète avec son état d'avancement : tireurs, poules, scores, tableau, arbitres, réglages. Le fichier n'est pas chiffré.

**Quand l'utiliser.** Pour garder une copie de sécurité, changer d'ordinateur ou passer la compétition à un collègue.

**Enregistrer :**

- Compétition ouverte : **Fichier ▸ Enregistrer sous...** écrit cette compétition seule.
- Sans compétition ouverte : **Fichier ▸ Enregistrer sous...** écrit toutes les compétitions.
- **Fichier ▸ Enregistrer** (Ctrl+S) écrit toutes les compétitions dans un fichier. Le logiciel demande l'emplacement la première fois.
- Dans la liste des compétitions : le bouton **Exporter (.bpm)** de la carte de la compétition.
- Dans la compétition : menu **Actions** (les trois points), puis **Exporter**, section **Compétition**, bouton **Sauvegarder l'état d'avancement (.bpm)**.

Le logiciel fait aussi des sauvegardes automatiques toutes les 2 minutes, dans le dossier réglé dans les **Paramètres**.

**Ouvrir.** **Fichier ▸ Ouvrir...** ou le bouton **Ouvrir…** de l'accueil. Le fichier est ajouté à vos compétitions. Si la même compétition existe déjà sur l'ordinateur, elle est remplacée par la version du fichier : vous revenez à l'état sauvegardé. Les fichiers `.db` sont acceptés aussi.

## .bpm chiffré : archive protégée par mot de passe

**Contenu.** La même chose qu'un `.bpm`, chiffrée. Sans le mot de passe, le fichier est illisible. Un mot de passe perdu ne se récupère pas.

**Quand l'utiliser.** Pour envoyer une compétition par courriel ou la stocker dans un espace partagé.

**Créer.** **Paramètres ▸ Confidentialité (RGPD) ▸ Archive .bpm chiffrée**. Choisissez le contenu (une compétition ou toute la base), saisissez deux fois le mot de passe (8 caractères au minimum), puis cliquez sur **Exporter chiffré**.

**Ouvrir.** Comme un `.bpm`. Le logiciel reconnaît l'archive chiffrée et demande le mot de passe.

## .bpf : tireurs et photos

**Contenu.** La liste des tireurs d'une compétition avec leurs informations et leurs photos, dans un seul fichier.

**Quand l'utiliser.** Pour reprendre les inscrits d'une épreuve dans une autre, ou les passer à un collègue sans refaire les photos.

**Exporter.** Dans l'onglet **Appel** : **Exporter ▾ ▸ Exporter tireurs + photos (.bpf)**. Ou : **Fichier ▸ Exporter ▸ Exporter tireurs + photos (.bpf)**.

**Importer.** Dans l'onglet **Appel** : **Importer ▾ ▸ Importer tireurs + photos (.bpf)**. Ou : **Fichier ▸ Importer ▸ Importer tireurs + photos (.bpf)**. Un tireur déjà présent (même licence, sinon même nom et prénom) est mis à jour. Les autres sont ajoutés. Le bilan donne le nombre d'ajouts et de mises à jour.

Les photos sont des données personnelles : recueillez l'accord des tireurs, ou de leurs parents s'ils sont mineurs.

## .bpclub : sauvegarde du club

**Contenu.** Tout le club du Mode Club : fiche, membres et leurs photos, séances, présences, combats, inventaire, prêts et exercices. Le fichier n'est pas chiffré.

**Quand l'utiliser.** Pour sauvegarder le club, ou le retrouver sur un autre ordinateur.

**Sauvegarder.** Dans l'en-tête du club : **Sauvegarder le club**.

**Charger.** Sur l'écran de choix du club : **Charger une sauvegarde**. Si le club existe déjà sur l'ordinateur, le logiciel demande confirmation avant de remplacer ses données. Un fichier venant d'une version plus récente du logiciel est refusé.

Le bouton **Synchronisation** de l'en-tête du club tient un fichier `.bpclub` à jour dans un dossier de votre choix. Voir le [guide du Mode Club](docs/MODE_CLUB.md).

## .fff et .txt : liste FFE

**Contenu.** Une ligne par tireur : nom, prénom, date de naissance, sexe, nation, licence, ligue, club, classement. Le `.fff` est le format de la fédération (Engarde, extranet FFE). Le `.txt` exporté est un tableau lisible, fait pour l'impression.

**Quand l'utiliser.** Pour importer les inscrits fournis par la fédération ou par un club, ou pour sortir la liste des tireurs.

**Importer.** Dans l'onglet **Appel** : **Importer ▾ ▸ Importer liste FFE (.fff)**. Ou : **Fichier ▸ Importer ▸ Importer liste FFE (.fff)**. Ce menu accepte aussi les fichiers `.csv`, `.txt` et `.xlsx`. Une fenêtre affiche les tireurs trouvés : décochez ceux que vous ne voulez pas, puis validez. Sans fichier, **Importer depuis FFE Connect** récupère les inscrits avec le code de la compétition.

**Exporter.** Dans l'onglet **Appel** : **Exporter ▾ ▸ Exporter FFF** ou **Exporter TXT**. Le **Centre d'export** (menu Actions, puis Exporter) propose aussi **Liste FFE (.fff)** et **Liste (.txt)**.

Le logiciel n'écarte pas les doublons à l'import. N'importez pas deux fois le même fichier.

**Classement.** **Importer ▾ ▸ Importer classement (FFF / CSV)** met à jour le classement des tireurs déjà présents dans l'appel. Les tireurs du fichier absents de l'appel sont comptés « non trouvés » et ne sont pas créés.

## XML BellePoule et FFE

**Contenu.** Le fichier de compétition de BellePoule (extension `.cotcot`) et les XML de la fédération sont du XML. Le logiciel y lit les tireurs, les arbitres, les équipes et l'en-tête de la compétition (titre, date, arme, sexe, catégorie). Il ne lit pas les poules, les scores ni les tableaux.

**Quand l'utiliser.** Pour reprendre dans BPM - Escrime les tireurs d'une compétition préparée dans BellePoule. Voir [Passer de BellePoule à BPM - Escrime](MIGRATION_GUIDE.md).

**Importer.**

- Dans une compétition, onglet **Appel** : **Importer ▾ ▸ Importer XML (BPM - Escrime)**. Ou : **Fichier ▸ Importer ▸ Importer XML (BPM - Escrime)**. Le menu porte ce nom même pour un fichier BellePoule. Les arbitres du fichier sont proposés dans la même fenêtre.
- À la création : **Nouvelle compétition**, puis **Partir des fichiers de la fédération**. L'en-tête du fichier remplit le titre, la date, l'arme et le reste.

**Exporter.** Le logiciel écrit un XML des résultats pour la fédération. Voir [Résultats pour la fédération](#résultats-pour-la-fédération).

## CSV et Excel

**Contenu.** Un tableau de tireurs, de classement ou d'arbitres, ou des résultats exportés.

**Importer des tireurs.** Partez du modèle : dans l'onglet **Appel**, **Importer ▾ ▸ Télécharger le modèle d'import (CSV / Excel)**. Remplissez-le (colonnes NOM, PRENOM, SEXE, DATE_NAISSANCE, NATION, LIGUE, CLUB, LICENCE, CLASSEMENT), supprimez la ligne d'exemple, puis importez-le par **Importer liste FFE (.fff)**. Les fichiers `.xlsx` sont acceptés. Écrivez les dates de naissance en texte, par exemple `15/03/1995`.

**Importer un classement.** Un CSV avec les colonnes NOM, PRENOM et CLASSEMENT, dans l'ordre que vous voulez. Une colonne LICENCE aide à retrouver les bons tireurs. Menu **Importer ▾ ▸ Importer classement (FFF / CSV)**.

**Importer des arbitres.** Écran **Gestion des arbitres**, bouton **Importer fichier Arbitres**. Un `.txt` ou `.csv` avec une ligne par arbitre : NOM;Prénom;Sexe;Catégorie;Club;Région;Nationalité. **Exporter fichier Arbitres** écrit un fichier de même forme.

**Exporter.** Le **Centre d'export** (menu Actions, puis Exporter) écrit le classement (CSV, CSV Excel, JSON), les résultats finaux (CSV, JSON, HTML) et des statistiques (**Stats détaillées (CSV)**). L'écran **Résultats** a aussi un bouton **CSV**. Les fichiers sont en UTF-8, séparés par des points-virgules.

## Fichiers de la fédération

**Contenu.** Le dossier d'une épreuve fourni par l'extranet de la fédération : un `.zip` avec un XML (en-tête, tireurs, équipes, arbitres), un FFF (tireurs et classement) et un TXT d'arbitres.

**Quand l'utiliser.** Pour créer une compétition déjà remplie : titre, date, arme, tireurs, équipes et arbitres.

**Importer.** **Nouvelle compétition**, puis **Partir des fichiers de la fédération**. Choisissez le `.zip` ou déposez-le dans la zone. Des fichiers isolés (`.xml`, `.fff`, `.txt`) sont acceptés aussi, jusqu'à cinq à la fois. Le logiciel signale les écarts entre le XML et le FFF. Par défaut, le XML fait foi.

Les champs lus dans le fichier sont verrouillés : la fédération peut refuser le fichier de résultats si vous les modifiez. Le bouton **Déverrouiller** lève ce verrou.

## ZIP de photos

**Contenu.** Une photo par tireur, au format JPEG ou PNG. Le nom du fichier est le numéro de licence du tireur.

**Quand l'utiliser.** Pour ajouter en une fois les photos de plusieurs tireurs, ou les sortir de la compétition.

**Importer.** Onglet **Appel** : **Importer ▾ ▸ Importer photos (.zip)**. Une photo n'est appliquée que si son nom correspond exactement à la licence d'un tireur de la compétition. Le bilan indique le nombre de photos trouvées sur le total.

**Exporter.** **Exporter ▾ ▸ Exporter photos (.zip)**, ou **Fichier ▸ Exporter ▸ Exporter photos (.zip)**. Un tireur sans licence est exporté sous la forme NOM_Prénom_code : ce fichier ne pourra pas être réimporté tel quel. Voir le [guide des photos](docs/GUIDE_PHOTOS.md).

## PDF

**Contenu.** Les documents à imprimer ou à archiver. Un PDF ne s'importe pas.

| Document | Où le trouver |
|---|---|
| Feuille d'appel | Onglet **Appel**, **Exporter ▾ ▸ Exporter PDF (appel)** |
| Poules | **Centre d'export**, section **Poules**, **Export PDF** ou **Imprimer** |
| Tableau | Onglet **Tableau**, **Export PDF** |
| Classement final | Écran **Résultats**, **PDF classement** |
| Dossier complet | Écran **Résultats**, **PDF complet avec signatures** ou **PDF complet sans signature** |
| Rapport de carton noir | Écran **Résultats**, **Rapport FFE (carton noir)** |

Voir le [guide d'export PDF](docs/USER_GUIDE_PDF_EXPORT.md).

## Résultats pour la fédération

**XML et FFF.** En fin d'épreuve, l'écran **Résultats** propose **XML (FFE)** et **Résultats FFF (.fff)**. Ces fichiers reprennent les données de l'extranet de la fédération (identifiant de l'épreuve, saison, licences telles que reçues). Pour une épreuve par équipes, les mêmes boutons sont dans la vue des équipes. Le **Centre d'export** propose aussi **XML FFE**, **Publier sur GREG** et l'envoi sur un serveur FTP.

**FFE Connect.** Dans le **Centre d'export**, section **Classement**, **Envoyer à la FFE** ouvre **Exporter vers FFE Connect** : code de la compétition, clé API facultative.

## Quelques questions

**Les accents sont abîmés après l'import.** Réenregistrez le fichier en UTF-8 depuis un éditeur de texte, puis recommencez.

**Les dates de naissance sont vides ou fausses.** Écrivez-les `15/03/1995`. Les dates au format `1995-03-15` sont mal lues, et celles d'une cellule Excel de type date ne sont pas lues.

**Un tireur est en double.** Le logiciel crée tous les tireurs du fichier. Supprimez le doublon dans l'onglet **Appel**.

**Le logiciel refuse mon fichier `.bpm`.** Le fichier est peut-être tronqué, ou ce n'est pas une sauvegarde de BPM - Escrime. S'il est chiffré, le logiciel demande le mot de passe. Voir aussi le [dépannage](TROUBLESHOOTING.md).
