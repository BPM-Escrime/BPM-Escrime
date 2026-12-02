# Passer de BellePoule à BPM - Escrime

BPM - Escrime est un logiciel à part entière. Ce n'est pas une mise à jour de BellePoule. Il sait lire les fichiers de BellePoule pour reprendre une liste de tireurs, mais il ne reprend pas une compétition en cours.

Pour le détail de chaque fichier et de chaque menu d'import, voir [Formats de fichiers](FILE_FORMATS.md).

## Ce qui se récupère

À partir du fichier de compétition de BellePoule (extension `.cotcot`) :

- **Les tireurs** : nom, prénom, sexe, date de naissance, nation, ligue, département, club, licence, classement, catégorie et latéralité, quand le fichier les contient.
- **Les arbitres**, si le fichier en contient.
- **Les équipes**, pour une épreuve par équipes.
- **L'en-tête de la compétition** (titre, date, lieu, arme, sexe, catégorie, horaires), à la création de la compétition seulement.

D'autres fichiers s'ajoutent à ceux de BellePoule :

- **Les classements** : un fichier FFF ou un CSV avec les colonnes NOM, PRENOM et CLASSEMENT met à jour le classement des tireurs déjà inscrits.
- **Les listes d'inscrits** de la fédération (`.fff`, `.csv`, `.xlsx`) et le dossier `.zip` de l'extranet.
- **Les photos**, avec un ZIP dont chaque fichier porte le numéro de licence du tireur.

## Comment récupérer vos données

Copiez d'abord le fichier `.cotcot` sur l'ordinateur où BPM - Escrime est installé.

### Pour une nouvelle compétition

1. Cliquez sur **Nouvelle compétition**.
2. Dans **Partir des fichiers de la fédération**, choisissez le fichier `.cotcot`, ou déposez-le dans la zone.
3. Vérifiez le titre, la date, l'arme et le nombre de tireurs, arbitres et équipes annoncés.
4. Cliquez sur **Créer la compétition**.

### Pour une compétition déjà créée

1. Ouvrez la compétition, onglet **Appel**.
2. Cliquez sur **Importer ▾**, puis **Importer XML (BPM - Escrime)**. Ce menu lit aussi les fichiers BellePoule. Vous pouvez aussi passer par **Fichier ▸ Importer ▸ Importer XML (BPM - Escrime)**.
3. Choisissez le fichier `.cotcot`.
4. Décochez les tireurs que vous ne voulez pas, puis validez avec le bouton d'import, qui indique le nombre de tireurs.

Le logiciel n'écarte pas les doublons. N'importez pas deux fois le même fichier.

### Mettre à jour les classements

Dans l'onglet **Appel**, **Importer ▾ ▸ Importer classement (FFF / CSV)**. Seuls les tireurs déjà présents sont mis à jour.

### Vérifier avant le jour J

Importez le fichier d'une ancienne compétition et contrôlez :

- le nombre de tireurs ;
- les dates de naissance, les clubs et les licences ;
- les arbitres et les équipes, si le fichier en contient ;
- les accents dans les noms.

## Ce qui ne se récupère pas

- **Les poules, les scores, les tableaux et les résultats** déjà saisis dans BellePoule, y compris ceux des compétitions passées. Le logiciel ne lit que les tireurs, les arbitres, les équipes et l'en-tête.
- **Les autres réglages** du fichier BellePoule : ils ne sont pas lus.

Une compétition commencée dans BellePoule se termine dans BellePoule.

## Ce qui change dans l'usage

**La saisie des scores sur tablette.** Le poste de l'organisateur sert de serveur. Les arbitres ouvrent une page dans le navigateur de leur tablette ou de leur téléphone, par QR code, et saisissent les touches et les cartons. Aucune application à installer sur les tablettes. Voir le [guide de la saisie distante](docs/REMOTE_SCORE_GUIDE.md).

**Les formules.** Le déroulé d'une épreuve se règle dans un éditeur de formule : nombre de tours de poules, tableau complet ou arrêté, qualification entre deux phases. Voir le [guide des formules](docs/FORMULES.md).

**Les sauvegardes.** Une compétition se sauvegarde dans un fichier `.bpm`, qui se rouvre sur n'importe quel ordinateur équipé du logiciel. Le logiciel sauvegarde aussi seul, toutes les 2 minutes. Voir [Formats de fichiers](FILE_FORMATS.md#bpm--sauvegarde-de-compétition).

**Une base chiffrée.** Les données sont chiffrées sur le disque de l'ordinateur (sauf si le système n'a pas de trousseau de secrets : voir le [guide RGPD](docs/RGPD.md)). La clé reste liée au compte de l'ordinateur : pour changer de poste, passez par un fichier `.bpm`, de préférence chiffré.

**Les systèmes.** Windows, macOS et Linux. Voir l'[installation](INSTALLATION.md).

**Les résultats pour la fédération.** L'écran **Résultats** produit le XML et le FFF attendus par l'extranet de la fédération. Voir [Formats de fichiers](FILE_FORMATS.md#résultats-pour-la-fédération).

## Les deux logiciels côte à côte le jour J

Les deux logiciels ne partagent aucune donnée en cours de compétition. Si vous gardez BellePoule en secours :

- menez chaque épreuve du début à la fin dans un seul logiciel ;
- n'entrez pas les scores dans les deux logiciels pour la même épreuve : en cas d'écart, rien ne les réconcilie ;
- imprimez en PDF la feuille d'appel de BPM - Escrime, puis les poules dès qu'elles sont prêtes : c'est votre secours papier ;
- sauvegardez régulièrement avec **Fichier ▸ Enregistrer** et copiez le `.bpm` sur une clé. Il se rouvre sur un autre ordinateur équipé de BPM - Escrime.

## Pour aller plus loin

- [Formats de fichiers](FILE_FORMATS.md) : quel fichier pour quoi.
- [Référence technique des formats](docs/FORMATS_TECHNIQUE.md) : colonnes, encodages et règles de lecture.
- [Ma première compétition](docs/PREMIERE_COMPETITION.md)
- [Dépannage](TROUBLESHOOTING.md)
