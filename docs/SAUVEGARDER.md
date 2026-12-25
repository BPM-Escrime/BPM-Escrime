# Sauvegarder, restaurer, changer de poste

Ce guide explique comment ne pas perdre votre travail : où sont vos compétitions, quelles copies l'application fait seule, comment en faire une à la main, et comment passer d'un ordinateur à l'autre.

Si une compétition a disparu, commencez par [Une compétition semble perdue](../TROUBLESHOOTING.md#une-compétition-semble-perdue).

## Sommaire

1. [Où sont vos données](#où-sont-vos-données)
2. [La sauvegarde automatique](#la-sauvegarde-automatique)
3. [Sauvegarder à la main](#sauvegarder-à-la-main)
4. [Rouvrir une sauvegarde](#rouvrir-une-sauvegarde)
5. [Passer d'un ordinateur à un autre](#passer-dun-ordinateur-à-un-autre)
6. [Le Mode Club](#le-mode-club)
7. [Archiver après la saison](#archiver-après-la-saison)
8. [Plusieurs ordinateurs le jour de la compétition](#plusieurs-ordinateurs-le-jour-de-la-compétition)
9. [Ce qu'il ne faut pas faire](#ce-quil-ne-faut-pas-faire)

## Où sont vos données

Vos compétitions sont enregistrées dans une base de données, sur l'ordinateur, dans le dossier de données de l'application. Elle est séparée du programme : réinstaller ou mettre à jour l'application ne l'efface pas. L'emplacement exact, selon le système, est indiqué dans [Où sont les données](../TROUBLESHOOTING.md#où-sont-les-données).

Ce que cela implique pour vous :

- **Chaque compte de l'ordinateur a ses propres données.** Ouvrez toujours la même session Windows, macOS ou Linux.
- **La base est chiffrée, avec une clé propre à l'ordinateur et à votre compte.** Sans cette clé, le fichier est illisible. On ne peut donc pas la copier sur un autre poste.
- **Si le système ne fournit pas de trousseau de clés** (cas possible sous Linux sans gestionnaire de secrets), la base reste en clair. Un avertissement est écrit dans le journal de l'application.
- **Les fichiers de sauvegarde, eux, se transportent partout.** Ce sont les fichiers `.bpm`. Ils sont lisibles sur n'importe quel poste où BPM - Escrime est installé.

## La sauvegarde automatique

Toutes les 2 minutes, l'application écrit une copie complète de toutes les compétitions du poste.

- **Fichier produit** : `BPM-Escrime-autosave.bpm`. Il est remplacé à chaque cycle : il ne s'empile pas. C'est une copie de l'état récent, pas un historique.
- **Dossier par défaut** : le dossier **BPM - Escrime**, dans vos **Documents**.
- Quittez toujours par **Fichier**, **Quitter** : la base est alors fermée proprement.

### Changer le dossier

1. Ouvrez **Paramètres** (**Ctrl+,**), section **Système**.
2. Dans **Dossier des sauvegardes**, cliquez sur **Choisir le dossier…**.
3. Pour revenir au dossier **Documents**, cliquez sur **Rétablir le dossier par défaut**.

Ce dossier sert aussi de point de départ aux fenêtres **Enregistrer** et **Enregistrer sous**. Choisissez un dossier que vous retrouverez facilement, par exemple un dossier synchronisé avec un service en ligne ou une clé USB branchée en permanence.

### Un dossier propre à une épreuve

Une compétition peut avoir sa propre copie, dans un autre dossier : celui d'une clé USB, par exemple.

1. Ouvrez la compétition, puis menu **Actions** de l'en-tête, **Informations générales**.
2. **Dossier de sauvegarde dédié (facultatif)** : **Choisir le dossier…**.
3. **Retirer le dossier dédié** supprime ce réglage.

Les copies de cette compétition y sont écrites toutes les 2 minutes, **en plus** de la copie générale. Le fichier est nommé d'après le titre de la compétition, par exemple `Épée senior-1a2b3c4d-autosave.bpm`. Ce réglage est propre au poste : il ne suit pas la compétition sur un autre ordinateur.

### Si la sauvegarde échoue

Un message « Échec de la sauvegarde automatique » s'affiche. Le plus souvent, le dossier est introuvable (clé USB retirée), protégé en écriture, ou le disque est plein. Choisissez un autre dossier comme ci-dessus. Les compétitions elles-mêmes restent dans la base : seule la copie n'a pas été écrite.

## Sauvegarder à la main

Un fichier `.bpm` contient une compétition entière : tireurs, poules, scores, tableau, état d'avancement. Faites-en un :

Pour emporter un **événement** (le week-end préparé à la maison, ouvert en salle) : écran **Journée**, bloc **Exporter l'événement**, cochez les journées. Le fichier contient les épreuves, les arbitres, le plan et les salles utilisées ; un mot de passe le chiffre. Il s'ouvre par **Fichier → Ouvrir**.

- **avant et après une journée de compétition** ;
- avant une mise à jour de l'application ;
- avant de changer d'ordinateur ou de nettoyer l'ancien.

Trois façons de le faire :

- **Fichier**, **Enregistrer sous…** (**Ctrl+Maj+S**) : enregistre la compétition ouverte. Sans compétition ouverte, il enregistre toutes les compétitions du poste.
- **Fichier**, **Enregistrer** (**Ctrl+S**) : enregistre toutes les compétitions du poste dans un seul fichier. L'application demande l'emplacement la première fois, puis réutilise ce fichier tant qu'elle reste ouverte.
- Dans l'en-tête de la compétition, bouton **Actions ▾**, **Exporter**, **Sauvegarder l'état d'avancement (.bpm)**. Sur l'onglet **Général**, l'icône de téléchargement d'une carte (**Exporter (.bpm)**) fait la même chose pour cette compétition.

### En clair ou chiffré ?

| | Fichier `.bpm` ordinaire | Archive chiffrée |
|---|---|---|
| Lisible par tous | Oui, par quiconque ouvre le fichier | Non, mot de passe obligatoire |
| Contient les noms des tireurs | Oui, en clair | Oui, mais protégés |
| Si vous perdez le mot de passe | Sans objet | Le fichier est définitivement illisible |

Choisissez le **fichier ordinaire** pour vos copies de travail rangées chez vous ou sur votre clé USB. Choisissez l'**archive chiffrée** dès que le fichier quitte vos mains : envoi par messagerie, dépôt sur un service en ligne, archivage pour la saison, ordinateur partagé.

Pour créer une archive chiffrée :

1. **Paramètres**, section **Confidentialité (RGPD)**, cadre **Archive .bpm chiffrée**.
2. Dans **Contenu**, choisissez une compétition, ou **Toute la base**.
3. Saisissez un mot de passe de 8 caractères au minimum, confirmez-le, puis cliquez sur **Exporter chiffré**.

Notez le mot de passe en lieu sûr : il n'existe aucun moyen de le retrouver.

## Rouvrir une sauvegarde

1. Cliquez sur **Ouvrir…** (accueil ou liste des compétitions), ou **Fichier**, **Ouvrir…** (**Ctrl+O**).
2. Choisissez le fichier `.bpm`. Si le fichier est une archive chiffrée, l'application demande son mot de passe.

Ce que fait l'ouverture :

- **Les compétitions du fichier sont ajoutées à celles du poste.** Rien d'autre n'est supprimé.
- **Attention : une compétition déjà présente sur le poste est remplacée par celle du fichier.** C'est le cas quand vous rouvrez une copie de la même compétition. L'état du fichier (scores compris) remplace alors celui du poste. Si le fichier est plus ancien que ce que vous avez à l'écran, vous perdez ce qui a été saisi depuis. En cas de doute, faites d'abord une sauvegarde de l'état actuel avec **Enregistrer sous…**.
- Le fichier d'origine n'est pas modifié.
- **Les réglages du poste ne changent pas** : langue, modèles et dossiers restent ceux de ce poste, quel que soit le fichier ouvert.
- Si le fichier est une copie de toute la base (sauvegarde automatique, **Enregistrer**), le Mode Club qu'elle contient est aussi ajouté. Le fichier d'une seule compétition ne contient pas le Mode Club.
- Les fichiers de l'ancien logiciel (`.cotcot`) sont proposés dans la même fenêtre : ils sont importés dans la compétition ouverte.

Un conseil après une fausse manipulation : copiez tout de suite le fichier `BPM-Escrime-autosave.bpm` ailleurs. Il est remplacé au cycle suivant, et il refléterait alors l'erreur.

## Passer d'un ordinateur à un autre

1. Sur l'ancien poste, enregistrez la compétition ouverte avec **Fichier**, **Enregistrer sous…**. Pour emporter toutes les compétitions du poste en un seul fichier, utilisez **Fichier**, **Enregistrer** (**Ctrl+S**).
2. Copiez le fichier sur le nouveau poste : clé USB, messagerie, service en ligne. Chiffrez-le si le transport n'est pas sûr (voir plus haut).
3. Installez BPM - Escrime sur le nouveau poste. Idéalement, la même version ou une version plus récente que sur l'ancien.
4. Sur le nouveau poste, **Fichier**, **Ouvrir…**, et choisissez le fichier.

Ce qui ne suit pas toujours :

- **Les réglages de l'application** (affichage, saisie, modèles PDF, logos, minuteur vocal, webhook) : exportez-les sur l'ancien poste dans **Paramètres**, section **Système**, **Sauvegarde des paramètres**, **Exporter (JSON)**, puis **Importer (JSON)** sur le nouveau.
- **Le dossier de sauvegarde** et les **dossiers dédiés** par épreuve : à régler de nouveau sur le nouveau poste.
- **Le certificat de la saisie distante** est propre à chaque poste. Sur le nouvel ordinateur, les tablettes afficheront de nouveau l'avertissement de certificat à la première connexion (voir [Avertissement de certificat sur les tablettes](../TROUBLESHOOTING.md#avertissement-de-certificat-sur-les-tablettes)).

Avant le jour J, faites un essai complet : ouvrez le fichier sur le nouveau poste et vérifiez que la compétition, les tireurs et les scores y sont.

## Le Mode Club

Le Mode Club (membres, séances, prêts de matériel) a sa propre sauvegarde, au format `.bpclub`. Elle ne passe pas par les fichiers `.bpm` d'une seule compétition (une copie de toute la base contient aussi le club).

- **Sauvegarder le club** (en-tête du club) enregistre tout le club dans un fichier `.bpclub`.
- **Charger une sauvegarde** (écran de choix du club) le recrée à l'identique sur un autre poste. Si le club existe déjà sur ce poste, l'application demande confirmation, puis **remplace** ses données par celles du fichier.
- **Synchronisation** (en-tête du club) tient le club à jour dans un dossier de votre choix, par exemple celui de Google Drive ou de Dropbox. Plusieurs postes peuvent pointer vers le même dossier.
- Le fichier `.bpclub` n'est pas chiffré et contient des données personnelles : rangez-le dans un espace de confiance.

Le détail est dans [MODE_CLUB.md](MODE_CLUB.md#8-sauvegarde-et-changement-dordinateur).

## Archiver après la saison

À la fin de la saison :

1. Faites une **archive chiffrée de toute la base** (voir plus haut, **Contenu**, **Toute la base**). Rangez-la hors de l'ordinateur, avec le mot de passe en lieu sûr.
2. Si vous gardez aussi des `.bpm` ordinaires, rangez-les avec soin : ils contiennent les noms des tireurs.
3. Décidez de la durée de conservation des données dans l'application : **Paramètres**, section **Confidentialité (RGPD)**, **Durée de conservation**. Vous pouvez **anonymiser** les compétitions anciennes (les résultats sont conservés) ou les **supprimer définitivement**.

Faites l'archive **avant** d'appliquer une purge : une suppression est définitive, et la sauvegarde automatique suivante ne contiendra plus les données supprimées.

Les fichiers déjà produits (`.bpm`, PDF, CSV, XML) ne sont pas suivis par l'application. Leur effacement après la durée voulue est de votre responsabilité. Les règles sont décrites dans [RGPD.md](RGPD.md).

## Plusieurs ordinateurs le jour de la compétition

**Un seul ordinateur pilote une compétition** : lui seul tire les poules, clôt les tours et génère le tableau. Ne copiez pas la compétition sur deux postes pour la saisir en parallèle : les deux versions divergeraient, et rouvrir l'une remplacerait l'autre.

Pour répartir le travail :

- **Poste client** : un second ordinateur se connecte au poste principal avec un compte assistant. Il saisit les scores et pointe dans la même compétition, sans copie. Voir [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md#poste-client-second-ordinateur).

- **Tablettes d'arbitres** : les arbitres saisissent les scores sur tablette, qui les renvoie à l'ordinateur principal en direct. C'est le moyen normal de partager la saisie. Voir [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md).
- **Vue DT** : le directoire technique consulte la compétition dans un navigateur, en lecture seule. Voir [SECURITE_SAISIE_DISTANTE.md](SECURITE_SAISIE_DISTANTE.md#vue-dt).
- **Plusieurs épreuves le même jour** : une journée multi-épreuves regroupe les épreuves sur un même poste, avec des pistes et des arbitres partagés. Voir [JOURNEE_MULTI_EPREUVES.md](JOURNEE_MULTI_EPREUVES.md).

Prévoyez un poste de secours : avant la journée, installez l'application dessus et vérifiez qu'il ouvre un `.bpm` de test.

## Ce qu'il ne faut pas faire

- **Ne copiez pas le fichier de base de données** (`bellepoule.db`) d'un ordinateur à l'autre, et ne le remplacez pas à la main. Il est chiffré avec une clé qui reste sur le poste d'origine : sur un autre poste ou un autre compte, il est illisible.
- **Ne supprimez pas le dossier de données de l'application** pour « repartir de zéro » sans avoir fait de sauvegarde `.bpm` avant.
- **Ne comptez pas sur la seule sauvegarde automatique.** Elle est écrasée toutes les 2 minutes : une erreur y est copiée au cycle suivant. Gardez au moins un `.bpm` fait à la main, hors de l'ordinateur.
- **Ne rouvrez pas un vieux fichier** sur une compétition en cours sans avoir mis l'état actuel de côté : le vieux fichier remplacerait ce qui a été saisi depuis.
- **N'envoyez pas un `.bpm` ordinaire** par messagerie ou sur un service en ligne : chiffrez-le d'abord.
- **Ne mettez pas à jour l'application pendant une compétition.** Faites-le la veille, après une sauvegarde.
