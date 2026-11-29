# Après la compétition : résultats, publication, archivage

La dernière touche est tirée. Il reste à vérifier le classement, à le remettre aux participants et à la fédération, puis à ranger proprement la compétition. Ce guide suit cet ordre.

Il suppose que vous avez suivi [Ma première compétition](PREMIERE_COMPETITION.md) jusqu'au tableau.

## Sommaire

1. [Vérifier le classement final](#1-vérifier-le-classement-final)
2. [Imprimer et exporter les résultats](#2-imprimer-et-exporter-les-résultats)
3. [Envoyer les résultats à la fédération](#3-envoyer-les-résultats-à-la-fédération)
4. [Publier sur GREG ou sur un serveur](#4-publier-sur-greg-ou-sur-un-serveur)
5. [Les résultats sur les téléphones des spectateurs](#5-les-résultats-sur-les-téléphones-des-spectateurs)
6. [Les feuilles signées](#6-les-feuilles-signées)
7. [Archiver la compétition](#7-archiver-la-compétition)
8. [Les données personnelles](#8-les-données-personnelles)
9. [Check-list de fin de journée](#check-list-de-fin-de-journée)

## 1. Vérifier le classement final

Quand la finale est jouée, l'application passe seule à l'onglet **Résultats**. Il affiche le **Champion**, le podium (**1er**, **2ème**, **3ème**) et le classement final de tous les tireurs, avec leur club et la colonne **Éliminé en**.

1. Parcourez la liste de haut en bas. Vérifiez l'orthographe des noms et des clubs, et l'ordre des places.
2. Lisez la légende sous le tableau : **(MED)** pour médical, **(F)** pour forfait, **(X)** pour exclu, **DNF** et **DNS** pour un tireur sorti en poules ou avant son premier match.
3. Comparez avec les feuilles papier si vous en avez gardé : le score de la finale et celui de la petite finale en priorité.

Si la formule de l'épreuve propose des filtres (catégorie, sexe, niveau), une barre **Filtres du classement** apparaît au-dessus de la liste. Un classement filtré est renuméroté à partir de 1. C'est un simple affichage : l'affichage, l'impression, le CSV et le PDF classement suivent le filtre, mais le XML et le fichier `.fff` contiennent toujours le classement complet.

**Une erreur de score ?**

1. Ouvrez l'onglet **Tableau**. Il est en lecture seule (« Tableau en lecture seule : résultats finaux générés »).
2. Cliquez sur **Modifier le tableau**. L'application prévient que cela efface les résultats finaux : confirmez.
3. Corrigez le score du match concerné. Le classement final est recalculé dès que le score est enregistré.
4. Revenez sur **Résultats** et vérifiez de nouveau.

Pour une erreur dans une poule, ouvrez l'onglet **Poules** et utilisez **Corriger un résultat**. L'application montre l'effet de chaque correction sur le classement et sur le tableau avant de l'appliquer. Cliquez sur **Terminer la correction** quand vous avez fini.

## 2. Imprimer et exporter les résultats

### Depuis l'onglet Résultats

Sous le classement final :

- l'icône d'imprimante ouvre la boîte d'impression avec un aperçu ;
- **Copier** place le classement dans le presse-papiers, pour le coller dans un courriel ou un message ;
- le menu **Exporter ▾** propose les fichiers ci-dessous.

| Bouton | Ce que vous obtenez | À quoi ça sert |
|---|---|---|
| **CSV** | `resultats_<titre>.csv` : rang, nom, prénom, club, statut, éliminé à | Ouvrir dans un tableur (colonnes séparées par des points-virgules) |
| **XML (FFE)** | `resultats_<titre>.xml` | Résultats au format fédéral |
| **Résultats FFF (.fff)** | `resultats_<titre>.fff` | Autre fichier de résultats pour la fédération |
| **PDF classement** | Le classement final en PDF | Afficher ou envoyer |
| **PDF complet avec signatures** | Le dossier de l'épreuve : vous choisissez les sections et leur ordre | Archive papier ou numérique (voir la partie 6) |
| **PDF complet sans signature** | Poules et tableaux, sans les signatures des tireurs | Diffusion large |
| **Rapport FFE (carton noir)** | Rapport d'exclusion pré-rempli, à compléter | N'apparaît que si un tireur a reçu un carton noir |

Le rapport de carton noir est à compléter puis à envoyer sous 48 h à la fédération, comme l'indique l'infobulle du bouton.

Pour choisir le contenu du dossier complet, cliquez sur **PDF complet avec signatures**. Dans la fenêtre **Contenu du dossier**, choisissez les sections (feuilles d'appel, poules, classement provisoire, tableaux, classement final), changez leur ordre avec **Monter** et **Descendre**, puis cliquez sur **Générer le PDF**.

Pour les modèles de PDF et leur personnalisation, voir le [guide d'export PDF](USER_GUIDE_PDF_EXPORT.md).

### Depuis le Centre d'export

Le Centre d'export regroupe tous les exports au même endroit.

1. Dans l'en-tête de la compétition, cliquez sur le bouton **⋯** (**Actions**).
2. Cliquez sur **Exporter**.
3. Choisissez le bouton voulu. Seules les sections qui ont des données s'affichent.

![Centre d'export](screenshots/33-centre-export.png)

| Section | Boutons |
|---|---|
| **Compétition** | **Sauvegarder l'état d'avancement (.bpm)** |
| **Tireurs** | **Liste (.txt)**, **Liste FFE (.fff)** |
| **Poules** | **Export PDF**, **Imprimer** |
| **Classement** (après poules) | **CSV**, **CSV Excel**, **JSON**, **Envoyer à la FFE** |
| **Résultats finaux** | **CSV**, **JSON**, **HTML**, **XML FFE**, **Publier sur GREG** |
| **Serveur FTP** | Adresse, identifiant, mot de passe, **Publier sur le serveur FTP** |
| **Statistiques** | **Stats détaillées (CSV)** |

Un rappel s'affiche en haut de la fenêtre : les exports contiennent des données personnelles, ne les transmettez qu'aux destinataires autorisés. Chaque bouton enregistre un fichier sur l'ordinateur.

## 3. Envoyer les résultats à la fédération

L'application propose deux façons de préparer les résultats pour la fédération.

**Le fichier XML (ou `.fff`).** Dans **Résultats**, **Exporter ▾**, choisissez **XML (FFE)** ou **Résultats FFF (.fff)**. Ces fichiers reprennent les données de l'extranet de la fédération : identifiant de l'épreuve, saison, licences telles que reçues. Pour que la fédération les accepte, créez de préférence l'épreuve à partir des fichiers fournis par la fédération (voir « Partir des fichiers de la fédération » dans [Ma première compétition](PREMIERE_COMPETITION.md)) et ne modifiez pas l'arme, le genre ni la catégorie en cours de route.

Le dépôt du fichier sur le site de la fédération se fait selon la procédure que votre ligue vous a donnée. Ce guide ne la décrit pas.

**Envoyer à la FFE.** Dans le Centre d'export, section **Classement**, **Envoyer à la FFE** ouvre la fenêtre **Exporter vers FFE Connect**.

1. Saisissez le **Code de compétition** (obligatoire, par exemple 2024-IDF-001).
2. Saisissez la **Clé API** si on vous en a donné une (facultatif).
3. Lisez le décompte sous les champs : il indique combien de tireurs sont prêts à partir. Les tireurs sans numéro de licence sont ignorés et comptés à part.
4. Cliquez sur **Exporter**. Le message « Résultats envoyés à la FFE avec succès. » confirme l'envoi.

Ce bouton envoie le classement après poules, avec les numéros de licence, pas le classement final du tableau. Vérifiez avec votre ligue qu'il convient à votre épreuve avant de vous y fier, et conservez le fichier XML.

**À demander à la ligue ou au club organisateur :**

- la procédure de dépôt des résultats de votre épreuve et la date limite ;
- le code de compétition et, s'il en existe une, la clé API pour **Envoyer à la FFE** ;
- si le fichier XML ou le `.fff` est attendu, et sous quel nom.

## 4. Publier sur GREG ou sur un serveur

Il faut une connexion à internet.

### GREG (escrime-info.com)

1. Ouvrez la compétition, puis **Propriétés** (icône d'engrenage de l'en-tête), onglet **Informations générales**.
2. Renseignez le **Lieu** : GREG le refuse s'il est vide.
3. Choisissez le **Niveau GREG** : CID, Zone, Circuit national, Coupe du monde, Championnats de France, Championnats du monde ou Autre. Sans choix, c'est « Autre ». Cliquez sur **Enregistrer**.
4. Ouvrez le Centre d'export (**⋯**, **Exporter**).
5. Dans la section **Résultats finaux**, cliquez sur **Publier sur GREG**.

Le message « Résultats envoyés à GREG » s'affiche en cas de succès. Le site ne renvoie pas de confirmation détaillée : allez voir sur escrime-info.com que l'épreuve apparaît.

À savoir :

- seuls l'épée, le fleuret et le sabre sont publiables. Le Sabre Laser et la formule à la carte sont refusés ;
- une épreuve mixte est transmise comme masculine ;
- en cas de refus, un message d'erreur explique la cause (arme, catégorie, lieu, réseau).

**Publication automatique pendant l'épreuve.** Sur l'onglet **Saisie distante**, le bouton **Publication GREG automatique** (précédé de **ON** ou **OFF** selon l'état) envoie les résultats à GREG dès qu'on le passe sur ON, puis toutes les 15 secondes. Le réglage est mémorisé pour chaque compétition. Il ne fonctionne que tant que l'application est ouverte. Vérifiez le lieu et le niveau avant de l'activer.

### Un autre serveur (FTP, FTPS, HTTP)

Certains clubs ou ligues reçoivent les résultats sur leur propre serveur.

1. Ouvrez le Centre d'export (**⋯**, **Exporter**).
2. Dans la section **Serveur FTP**, remplissez :
   - **Adresse du serveur (ftp://, ftps://, http:// ou https://)**, avec le dossier de dépôt, par exemple `ftp://serveur/dossier` ;
   - **Identifiant** ;
   - **Mot de passe**.
3. Cliquez sur **Publier sur le serveur FTP**.

Le fichier `resultats_<titre>.xml` est déposé dans le dossier indiqué. En `http://` ou `https://`, il est envoyé par une requête de dépôt (PUT) vers cette adresse.

Quelques règles :

- ne mettez pas l'identifiant ni le mot de passe dans l'adresse : l'application les refuse, utilisez les deux champs ;
- l'application retient l'adresse et l'identifiant pour la fois suivante, jamais le mot de passe ;
- la case adresse contient au départ `escrime-info.com`. Une adresse de ce site part toujours vers GREG, comme pour le bouton **Publier sur GREG**.

**À demander à la ligue ou au club qui gère le serveur :** l'adresse complète avec le protocole (ftp, ftps, http ou https) et le dossier de dépôt, l'identifiant, le mot de passe, et le nom de fichier attendu s'il y en a un. Gardez ces informations en lieu sûr, hors de l'application.

## 5. Les résultats sur les téléphones des spectateurs

L'application peut servir une page de résultats lisible sur un téléphone : classement final, tableau, poules, et programme d'un tireur choisi dans la liste **Choisir un tireur…**. Un bouton **Actualiser** relit les données.

1. Démarrez la saisie distante avec le bouton **Saisie distante / Piste** de l'en-tête (voir [le guide de la saisie distante](../REMOTE_SCORE_GUIDE.md)).
2. Cliquez sur **⋯**, puis **Partager**. La fenêtre **Partager les résultats** affiche un QR code.
3. Au choix : affichez le QR code à l'écran, cliquez sur **Imprimer le QR Code** pour l'afficher à l'entrée, **Télécharger le QR Code**, ou **Copier** l'adresse pour l'envoyer.

![Page de résultats sur un téléphone](screenshots/31-resultats-publics.png)

La page se met à jour pendant l'épreuve et continue de montrer le classement final après la finale. Mais :

- elle est servie par votre ordinateur : on la lit depuis un appareil connecté au même réseau, et seulement tant que l'application est ouverte avec la saisie distante démarrée. Sans serveur démarré, la fenêtre indique : « Le serveur distant doit être démarré pour partager les résultats. » ;
- ce n'est pas une page sur internet. Pour un public éloigné, envoyez le PDF classement ou publiez sur GREG ;
- les noms affichés suivent le réglage **Noms sur le réseau** (noms complets, prénom abrégé ou initiales), dans **Paramètres**, section **Confidentialité (RGPD)**. Date de naissance, licence et adresse IP ne sont jamais montrées.

## 6. Les feuilles signées

Les signatures des tireurs sont recueillies sur les tablettes pendant l'épreuve : sur la feuille de poule, à la fin de la poule, et après chaque match de tableau si l'option **Signature des combattants sur tablette (tableau)** est cochée dans les **Propriétés**.

- Pour consulter celles d'une poule, utilisez **Consulter les signatures** sur la feuille de poule. Pour un match de tableau, le même bouton est sur la carte du match.
- Pour les garder avec le dossier, générez le **PDF complet avec signatures** (partie 2) et conservez-le avec l'archive de la compétition.
- Pour un document à diffuser sans signatures, utilisez **PDF complet sans signature**.

L'application ne produit ni diplômes ni planches de photos à partir des résultats.

## 7. Archiver la compétition

Une compétition terminée reste dans la liste de l'onglet **Général**. Pour la garder ailleurs que sur cet ordinateur, créez un fichier `.bpm`. Il contient toute la compétition : tireurs, poules, scores, tableau.

1. Au choix : menu **Fichier**, **Enregistrer sous...** ; ou Centre d'export, section **Compétition**, **Sauvegarder l'état d'avancement (.bpm)** ; ou l'icône de téléchargement de la carte de la compétition (infobulle **Exporter (.bpm)**).
2. Choisissez un nom clair, par exemple la date et le nom de l'épreuve.
3. Copiez le fichier hors de l'ordinateur : clé USB, disque externe, espace de stockage du club.
4. Pour contrôler la copie, rouvrez-la avec **Ouvrir…** sur l'accueil.

Pour la méthode complète (où ranger les fichiers, combien de copies, comment restaurer), voir le [guide de la sauvegarde](SAUVEGARDER.md).

Un fichier `.bpm` contient les données personnelles des tireurs. Si vous le transmettez ou le stockez sur un service en ligne, chiffrez-le : voir la partie suivante.

## 8. Les données personnelles

Une compétition contient des noms, des dates de naissance, des numéros de licence et parfois des photos et des signatures. Quelques bons réflexes :

- **Chiffrer l'archive.** Dans **Paramètres**, section **Confidentialité (RGPD)**, bloc **Archive .bpm chiffrée**, choisissez le contenu (la compétition ou **Toute la base**), saisissez un mot de passe de 8 caractères au minimum, puis cliquez sur **Exporter chiffré**. Un mot de passe perdu rend l'archive illisible, sans aucun recours. Pour la rouvrir, **Ouvrir…** reconnaît le fichier chiffré et demande le mot de passe.
- **Fixer une durée de conservation.** Dans **Paramètres**, **Confidentialité (RGPD)**, **Durée de conservation**, indiquez en mois la durée de garde des compétitions (0 pour illimitée) et l'action à appliquer : anonymiser en gardant les résultats, ou supprimer définitivement. **Vérifier maintenant** liste ce qui est échu, **Appliquer** demande confirmation.
- **Penser aux exports.** L'application ne suit pas les PDF, CSV, XML et `.bpm` déjà produits. Effacer une compétition ne les supprime pas : c'est à vous de les ranger ou de les détruire.

Tous les détails (droits des personnes, effacement, modèle de mention d'information) sont dans le guide [RGPD](RGPD.md).

## Check-list de fin de journée

- Le classement final de l'onglet **Résultats** est vérifié.
- Le PDF classement est imprimé ou envoyé aux participants.
- Le XML (ou le `.fff`) est prêt pour la fédération, et le dépôt est fait ou planifié.
- Les résultats sont publiés sur GREG ou le serveur de la ligue, si l'épreuve l'exige.
- Le **PDF complet avec signatures** est enregistré.
- Un fichier `.bpm` est copié hors de l'ordinateur, chiffré s'il quitte vos mains.
- Les durées de conservation sont réglées.

## Pour aller plus loin

- [Ma première compétition](PREMIERE_COMPETITION.md) : le déroulé complet, de la création aux résultats.
- [Export PDF](USER_GUIDE_PDF_EXPORT.md) : documents PDF et modèles personnalisés.
- [Formats de fichiers](../FILE_FORMATS.md) : ce que contient chaque fichier d'import et d'export.
- [Compétitions par équipes](TEAM_COMPETITIONS.md) : les exports de résultats d'une épreuve par équipes sont dans la vue des équipes.
- [Saisie distante](../REMOTE_SCORE_GUIDE.md) : démarrer le serveur, les QR codes, les mots de passe.
- [RGPD](RGPD.md) : données personnelles, conservation, droits des personnes.
- [Dépannage](../TROUBLESHOOTING.md) : en cas de problème.
