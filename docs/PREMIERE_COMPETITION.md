# Ma première compétition

Ce guide vous accompagne pas à pas, de l'ouverture du logiciel jusqu'aux résultats. Il suppose que BPM - Escrime est déjà installé (sinon, voir [INSTALLATION.md](../INSTALLATION.md)).

Un mot vous échappe (poule, indice, exempt, DT) ? Le [glossaire](GLOSSAIRE.md) l'explique.

Pour chaque étape : ce que l'on fait, où cliquer, ce que l'on voit. Les captures viennent d'une compétition de démonstration (épée senior, 18 tireurs, 3 poules).

## Sommaire

1. [Avant de commencer](#avant-de-commencer)
2. [Créer la compétition](#1-créer-la-compétition)
3. [Inscrire les tireurs](#2-inscrire-les-tireurs)
4. [L'appel (pointage)](#3-lappel-pointage)
5. [Préparer et tirer les poules](#4-préparer-et-tirer-les-poules)
6. [Saisir les scores des poules](#5-saisir-les-scores-des-poules)
7. [Le classement après poules](#6-le-classement-après-poules)
8. [Le tableau d'élimination directe](#7-le-tableau-délimination-directe)
9. [Les résultats, les exports et la sauvegarde](#8-les-résultats-les-exports-et-la-sauvegarde)
10. [Raccourcis clavier utiles](#raccourcis-clavier-utiles)
11. [Pour aller plus loin](#pour-aller-plus-loin)

## Avant de commencer

Au premier lancement, l'écran d'accueil résume le déroulé en quatre étapes : créer la compétition, ajouter les tireurs, générer les poules, publier les résultats.

![Écran d'accueil](screenshots/01-accueil.png)

Trois boutons peuvent vous aider à vous lancer :

- **Nouvelle compétition** : crée une compétition (étape 1 de ce guide).
- **Ouvrir…** : ouvre un fichier `.bpm` enregistré plus tôt.
- **Première fois ? Créer avec le parcours guidé** : l'application vous montre les étapes à l'écran. On peut le relancer plus tard dans **Paramètres**, section **Système**, avec **Relancer le parcours guidé**.

Le bouton **Démo autonome** joue un tournoi fictif en boucle. Il sert à découvrir les écrans sans rien saisir.

Une compétition se déroule toujours dans le même ordre. Les onglets sont dans la bande sous le titre de la compétition : **Appel**, **Préparation**, **Poules**, **Classement**, **Tableau**, **Résultats**, puis **Historique**. Un onglet est grisé (cadenas) tant que l'étape précédente n'est pas terminée.

## 1. Créer la compétition

1. Sur l'accueil, cliquez sur **Nouvelle compétition** (ou **Ctrl+N**).
2. Remplissez la fenêtre qui s'ouvre :
   - **Titre** : le nom de l'épreuve. Laissé vide, l'application met « Compétition du » suivi de la date.
   - **Date** de l'épreuve.
   - **Appel**, **Scratch** et **Début** : les horaires de l'épreuve (facultatifs).
   - **Arme** : Épée, Fleuret, Sabre, Sabre Laser, ou Autre (formule libre, rapières).
   - **Genre** : Masculin, Féminin ou Mixte.
   - **Catégorie** : M9, M11, M13, M15, M17, M20, Seniors, Vétérans 1, 2, 3 ou 4.
   - **Compétition par équipes** : à cocher pour une épreuve par équipes (voir [TEAM_COMPETITIONS.md](TEAM_COMPETITIONS.md)).
   - **Lieu** (facultatif).
3. Cliquez sur **Créer la compétition**.

![Fenêtre Nouvelle compétition](screenshots/02-nouvelle-competition.png)

**Partir des fichiers de la fédération.** En haut de la fenêtre, le cadre **Partir des fichiers de la fédération** accepte le fichier d'inscription fourni par la fédération (un `.zip` ou un `.xml`, éventuellement avec un `.fff` ou un `.txt` d'arbitres). Cliquez sur **Choisir des fichiers…** ou déposez-les dans le cadre. L'application remplit alors l'arme, le genre, la catégorie, la date, et prépare la liste des tireurs. Les champs lus dans le fichier sont verrouillés, car la fédération peut refuser les résultats si l'épreuve est modifiée. Le bouton **Déverrouiller** permet de les changer malgré tout.

**La formule.** La formule dit comment se déroule l'épreuve : poules puis tableau, deux tours de poules, poules seules, etc. Un modèle est choisi d'après l'arme, la catégorie et le type, et résumé sur une ligne (par exemple « Poules 5 touches → Tableau 15 touches »). Pour la changer, cliquez sur **Personnaliser la formule**, ou plus tard sur **Organisation ▸ Formule** dans la compétition. L'éditeur affiche les phases en frise : le bouton **＋** ajoute un tour de poules ou un tableau, chaque phase porte ses réglages (taille des poules, touches, durée, qualifiés). Détails : [Guide des formules](FORMULES.md).

Cliquez sur **Enregistrer** pour valider. Pour une formule plus élaborée (deux tableaux, scission de l'épreuve, tableau arrêté en cours de route), voir [FORMULES.md](FORMULES.md).

Une fois créée, la compétition s'ouvre dans un onglet, sur l'étape **Appel**. Elle reste dans la liste de l'onglet **Général**, où une carte la représente (arme, catégorie, lieu, nombre de tireurs). Le bouton **Ouvrir →** de la carte la rouvre.

**La couleur.** Chaque compétition a une couleur : bandeau de la compétition et onglet (sur la carte de l'onglet **Général**, le liseré suit l'arme). À la création, une couleur de la palette est tirée au hasard ; le champ **Couleur** permet d'en choisir une autre, dans la palette ou par **Autre couleur**. Elle se change ensuite dans **Propriétés ▸ Informations générales**.

![Liste des compétitions](screenshots/03-competitions.png)

### Une compétition dans sa propre fenêtre (plusieurs écrans)

Avec deux écrans ou plus, une compétition peut sortir de la fenêtre principale pour occuper un autre écran. L'application reste unique : toutes les fenêtres partagent la même base et se tiennent à jour.

1. Sur l'onglet de la compétition, cliquez sur l'icône **Détacher dans une fenêtre**, à gauche de la croix.
2. Une fenêtre s'ouvre avec cette compétition seule ; l'onglet disparaît de la fenêtre principale. La compétition n'est pas fermée : la saisie distante continue.
3. Déplacez la fenêtre sur l'écran voulu, agrandissez-la ou passez-la en plein écran.

![Bouton Détacher sur l'onglet](screenshots/36-onglet-detacher.png)

La fenêtre détachée n'affiche que sa compétition : ni accueil, ni onglets, ni palette de commandes. Un bandeau en haut rappelle son titre.

![Compétition dans sa propre fenêtre](screenshots/37-fenetre-detachee.png)

- **Rattacher à la fenêtre principale**, à droite du bandeau : la fenêtre se ferme, la compétition revient en onglet.
- **Fermer la fenêtre** (croix de la fenêtre) revient à fermer l'onglet : la compétition est fermée et sa saisie distante arrêtée. Si elle a des modifications, la même confirmation que pour l'onglet s'affiche ; **Annuler** garde la fenêtre ouverte.
- Ouvrir depuis l'accueil une compétition déjà détachée met sa fenêtre au premier plan.
- Fermer la fenêtre principale ferme aussi les fenêtres détachées, sans confirmation.

**Place des fenêtres.** L'application retient, pour chaque compétition, l'écran, la position et la taille de sa fenêtre, et si elle était agrandie ou en plein écran. Détachée de nouveau, la fenêtre reprend sa place. Une compétition jamais détachée s'ouvre à la place de la dernière fenêtre détachée, légèrement décalée si une fenêtre détachée l'occupe déjà. Si l'écran n'est plus là (écran débranché, résolution changée), la fenêtre est ramenée entière sur l'écran qui la recouvre le plus ; si aucun ne la recouvre, elle s'ouvre au centre de l'écran de la fenêtre principale. Les fenêtres détachées ne sont pas rouvertes au démarrage de l'application : un clic sur **Détacher** les remet à leur place.

## 2. Inscrire les tireurs

Vous êtes sur l'onglet **Appel**. Trois façons d'inscrire les tireurs, qui se combinent.

### Importer un fichier

1. Cliquez sur **Importer ▾**.
2. Choisissez le format :
   - **Importer liste FFE (.fff)** : accepte aussi les fichiers `.csv`, `.txt` et `.xlsx`.
   - **Importer XML (BPM - Escrime)**.
   - **Importer classement (FFF / CSV)** : met à jour le classement de tireurs déjà inscrits.
   - **Importer tireurs + photos (.bpf)** et **Importer photos (.zip)**.
3. Choisissez le fichier. La fenêtre **Importer des tireurs** liste les tireurs trouvés, avec **Sélectionner tout** et **Désélectionner tout**.
4. Cliquez sur **Importer** suivi du nombre de tireurs (par exemple **Importer 18 tireurs**).

Pour préparer vous-même un fichier, choisissez **Télécharger le modèle d'import (CSV / Excel)** dans le même menu. Le modèle contient les colonnes NOM, PRENOM, SEXE, DATE_NAISSANCE, NATION, LIGUE, CLUB, LICENCE et CLASSEMENT, et une ligne d'exemple à supprimer avant l'import. Ouvrez-le dans un tableur, remplissez-le, puis enregistrez-le en `.csv` ou en `.xlsx`.

Les mêmes imports sont aussi dans le menu **Fichier**, sous-menu **Importer**.

### Saisir un tireur à la main

1. Cliquez sur **+ Ajouter un tireur** (ou **Ctrl+T**).
2. Remplissez la fiche : **Nom** et **Prénom** (obligatoires), **Genre**, **Nationalité**, **Club**, **Région**, **Classement**, **Licence**, ainsi que la latéralité.
3. Cliquez sur **Ajouter** pour saisir un autre tireur, ou **Ajouter et fermer** pour terminer.

Pour corriger une fiche, double-cliquez sur la ligne du tireur, ou cliquez sur le crayon de la colonne **Actions**.

### Le classement des tireurs

La colonne **Classement** sert au tirage des poules : l'application répartit les tireurs d'après ce classement (voir l'étape 4). Si vous l'avez oublié à l'inscription, **Importer classement (FFF / CSV)** le met à jour pour les tireurs déjà inscrits.

## 3. L'appel (pointage)

L'appel consiste à noter qui est présent. Seuls les tireurs pointés sont répartis dans les poules.

![Onglet Appel](screenshots/04-appel.png)

À l'écran, au-dessus de la liste, vous voyez le nombre de tireurs inscrits, le nombre de pointés et d'en attente, et une barre de progression **Pointage**.

1. Pour chaque tireur présent, cliquez sur **Pointer** dans la colonne **Actions**. Son statut passe à **Présent**, et le bouton devient **Absent** (pour retirer le pointage).
2. Pour pointer tout le monde d'un coup, cliquez sur **Tout pointer**. **Tout dépointer** annule tous les pointages.
3. Pour retrouver un tireur dans une longue liste, utilisez la loupe, qui ouvre le champ **Rechercher un tireur…**.
4. Un tireur ne peut plus tirer : les boutons de la colonne **Actions** permettent de le déclarer en **Sortie médicale** ou en **Forfait**. Le bouton **Réactiver** annule cette décision.

Le menu **Colonnes ▾** choisit les colonnes affichées. Le menu **Exporter ▾** produit la feuille d'appel (**Exporter PDF (appel)**) et les listes de tireurs (**Exporter TXT**, **Exporter FFF**).

Quand tout le monde est pointé, cliquez sur **Préparer les poules**, le bouton vert en haut à droite. Il faut au moins 3 tireurs pointés.

## 4. Préparer et tirer les poules

L'onglet **Préparation** propose une répartition automatique des tireurs dans les poules. Vous pouvez la vérifier et l'ajuster avant de lancer.

![Préparation des poules](screenshots/05-preparation.png)

En haut, les réglages :

- **Nombre de poules** : boutons **−** et **+**. L'application indique le nombre **Conseillé** pour la taille de poule choisie. **Poule unique** met tous les tireurs dans la même poule.
- **Tireurs Min** et **Tireurs Max** : la taille souhaitée des poules.
- **Séparation** : l'ordre de priorité des critères **Classement**, **Club**, **Région** et **Nation**. **Classement** est toujours actif. Cliquez sur un autre critère pour l'activer ou le désactiver, glissez-le pour changer sa priorité. L'application évite de mettre dans la même poule deux tireurs du même club ou de la même région.
- **Optimiser** : échange des tireurs entre poules pour réduire les conflits de club ou de région.
- **Ordre des matchs** : affiche l'ordre officiel des matchs selon la taille de la poule.

En dessous, une carte par poule, avec la liste des tireurs, leur classement et leur club. Pour déplacer un tireur, glissez-le dans une autre poule. Un menu **Piste** sur chaque poule permet d'attribuer une piste.

Si la gestion des arbitres est activée, chaque poule a aussi un menu **Arbitre** : l'arbitre se prévoit dès la préparation et reste attaché à la poule au lancement. **Proposer les arbitres** remplit ces menus en respectant la neutralité (club, région, nation) et en écartant les arbitres déjà occupés sur une autre épreuve de la journée. Un conflit de neutralité est signalé sur la poule, sans bloquer le lancement.

Quand la répartition vous convient, cliquez sur **Lancer les poules**. **Retour** revient à l'appel, par exemple pour pointer un retardataire. Pour refaire le tirage, cliquez sur **Repréparer les poules** depuis l'appel.

> Si des scores de poules sont déjà saisis, relancer les poules les efface. L'application demande confirmation.

## 5. Saisir les scores des poules

Après **Lancer les poules**, l'onglet **Poules** affiche une feuille par poule : un tableau où chaque ligne est un tireur et chaque colonne son adversaire. À droite, les colonnes de résultat (V, V/M, TD, TR, Ind, Rg).

![Onglet Poules](screenshots/06-poules.png)

### À l'écran

1. Cliquez sur la case qui croise le tireur et son adversaire. La fenêtre **Saisie rapide du score** s'ouvre.
2. Tapez le score des deux tireurs (la touche **Tab** passe de l'un à l'autre).
3. Validez avec **Entrée** ou le bouton **Valider**.

Le résultat apparaît dans les deux cases du match : vert pour la victoire, rouge pour la défaite. L'application refuse un score supérieur au maximum de la poule et, en général, un match nul.

Quand l'épreuve prévoit un départage à la victoire (Sabre Laser notamment), un bouton **V** apparaît à côté du score. Il désigne le vainqueur en cas d'égalité.

En saisie au clavier, dans la case comme dans la fenêtre de score (poule et tableau), **V** marque une victoire au score maximum et **W** suivi d'un chiffre une victoire au score indiqué : **W4** face à 2 donne 4-2, **W4** face à 4 départage une égalité, **W** suivi du score maximum vaut **V**. L'application refuse un **W** si l'adversaire a un score plus élevé. En Sabre Laser, **W** reste réservé au départage d'une égalité.

Dans cette même fenêtre, les boutons **Médical**, **Forfait**, **Exclusion** et **Annuler match** traitent un tireur qui ne peut pas finir son match.

Pour annuler ou rétablir une saisie, utilisez **Ctrl+Z** et **Ctrl+Y**. Le badge **Terminée** s'affiche sur une poule dont tous les matchs sont saisis.

Sans souris : **Ctrl+F** (ou **/** hors d'un champ) place le curseur dans le champ **Poule (P3…)** de la barre des poules. Tapez le numéro de la poule (**3** ou **P3**) puis **Entrée** : la poule s'affiche (vue « une poule ») ou défile à l'écran (grille), et la saisie de son prochain match s'ouvre. À la fermeture de la saisie, le curseur revient dans le champ.

Les réglages de saisie (saisie directe dans la case, saisie enchaînée, saisie à la souris) sont dans **Paramètres**, section **Saisie des scores**.

### Sur tablette

Les arbitres peuvent saisir les scores sur une tablette, qui renvoie le résultat à l'application en direct. On démarre cela avec le bouton **Saisie distante / Piste** de l'en-tête. Le guide [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md#démarrage-express) explique la mise en place (réseau, QR codes, mots de passe), et [ARBITRAGE.md](ARBITRAGE.md) décrit l'écran de l'arbitre.

### Imprimer les feuilles de poule

Cliquez sur **Imprimer** (ou **Ctrl+P**) : la fenêtre d'impression montre l'aperçu. Le champ **Poules** est vide pour toutes les poules, ou en désigne certaines (`1-2;4-5`). **Imprimer** pour le papier, **Enregistrer en PDF** pour un fichier. Chaque poule a aussi son propre bouton d'impression. Une pastille indique ce qui a déjà été imprimé ([suivi des impressions](USER_GUIDE_PDF_EXPORT.md#suivi-des-impressions)).

## 6. Le classement après poules

Quand toutes les poules sont terminées, cliquez sur **Voir le classement →** en haut à droite. L'onglet **Classement** affiche le classement général de tous les tireurs.

![Classement après poules](screenshots/07-classement.png)

Les colonnes :

| Colonne    | Sens                       |
| ---------- | -------------------------- |
| **V**      | Victoires                  |
| **M**      | Matchs                     |
| **V/M**    | Ratio victoires sur matchs |
| **TD**     | Touches données            |
| **TR**     | Touches reçues             |
| **Indice** | TD moins TR                |

À l'épée, au fleuret et au sabre, le classement se fait d'abord au ratio V/M, puis à l'indice, puis au nombre de touches données. Le bouton **Critères de classement** affiche l'ordre appliqué, y compris pour les ex aequo. Le Sabre Laser a son propre barème (voir [PROCEDURE_SABRE_LASER.md](PROCEDURE_SABRE_LASER.md)).

L'encadré **Origine du classement**, sous le tableau, dit d'après la formule comment le classement est calculé : la clôture du dernier tour joué, sur le tour seul ou sur le cumul des tours, puis les éliminés des tours d'avant. Il est aussi imprimé dans le PDF du classement.

Les boutons au-dessus du tableau :

- **Recalculer** : refait le calcul à partir des scores.
- **CSV** et **PDF** : exportent le classement. L'icône d'imprimante l'envoie à l'imprimante.
- **Modifier** : permet de corriger l'ordre à la main.
- **Colonnes** : choisit les colonnes affichées.

Si le classement vous convient, cliquez sur **Passer au tableau →**.

## 7. Le tableau d'élimination directe

Le bouton **Passer au tableau →** construit le tableau d'après le classement : le premier rencontre le dernier qualifié, et ainsi de suite. Quand il y a moins de tireurs que de places, les mieux classés sont **Exempt** du premier tour.

![Tableau d'élimination directe](screenshots/08-tableau.png)

Le tableau se lit de gauche à droite : **Tableau de 32**, **Tableau de 16**, **Quarts de finale**, **Demi-finales**, **Petite finale**, **Finale**. Les cases s'adaptent au nombre de qualifiés.

Pour saisir un score :

1. Cliquez sur la carte du match. Une fenêtre **Saisie rapide** s'ouvre, avec le nom du tour et le code du match.
2. Tapez les deux scores. Le tableau n'accepte pas d'égalité : en cas d'égalité, désignez le vainqueur ou lancez un **Tirage au sort**.
3. Cliquez sur **Valider**. Le vainqueur avance dans le tableau.

Les boutons **Médical**, **Forfait**, **Exclusion** et **Annuler match** sont aussi dans cette fenêtre.

Au-dessus du tableau :

- **Liste des matchs** : bascule vers une liste des matchs plutôt que l'arbre.
- **Pyramide** : présente le tableau en arbre ; un clic sur un match ouvre aussi la saisie du score.
- Champ **Code (Q3…)** (raccourcis **Ctrl+F**, même depuis un autre champ, et **/**) : tapez le code court d'un match puis **Entrée**. Un match prêt à jouer ouvre sa saisie ; un match en attente est mis en évidence. À la fermeture de la saisie du score, le curseur revient dans le champ : tout le tableau se saisit au clavier, tableau par équipes compris.
- **Imprimer les feuilles de match** (**Ctrl+P**) et **Imprimer l'arbre entier** (A4 ou A3) : fenêtre d'impression avec aperçu et **Enregistrer en PDF** ; la pastille indique ce qui a déjà été imprimé.
- Pistes : bouton **Affecter les pistes** sous l'en-tête de chaque tour (ce tour seulement) ; **Désaffecter tout** dans **Options**.

Le **mode de tirage** (placement, graine, PV de tirage) est affiché sous le tableau.

Les cartes du tableau portent aussi des boutons **Piste** et **Arbitre** pour organiser les matchs.

Chaque carte affiche en haut à gauche le **code court** du match : **F** (finale), **D1**, **D2** (demi-finales), **Q1** à **Q4** (quarts), **H** (tableau de 16), **S** (de 32), **T** (de 64), puis la taille du tour suivie de **M** à partir du tableau de 128 (**128M1**). Les tableaux de classement sont préfixés par leur lettre (**CD1**…). Ce code figure aussi sur les feuilles de match PDF, l'arbre imprimé, les tablettes et les écrans. L'en-tête de chaque tour indique son avancement (matchs saisis / à disputer), en vert quand le tour est complet.

Quand la finale est jouée, l'application passe seule à l'onglet **Résultats**. Si vous revenez au tableau, il est en lecture seule (« Tableau en lecture seule : résultats finaux générés »). Le bouton **Modifier le tableau** le déverrouille, après confirmation, car cela efface les résultats finaux.

## 8. Les résultats, les exports et la sauvegarde

L'onglet **Résultats** affiche le **Champion**, le podium (1er, 2ème, 3ème) et le **classement final** de tous les tireurs, avec leur club et le tour où ils ont été éliminés.

![Résultats](screenshots/09-resultats.png)

### Exporter et imprimer

Sous le classement final :

- L'icône d'imprimante imprime le classement.
- **Copier** place le classement dans le presse-papiers.
- Le menu **Exporter ▾** propose :
  - **CSV** ;
  - **XML (FFE)** : les résultats au format fédéral ;
  - **Résultats FFF (.fff)** ;
  - **PDF classement** ;
  - **PDF complet avec signatures** : vous choisissez les sections et leur ordre (appel, poules, classement provisoire, tableaux, classement final) ;
  - **PDF complet sans signature** : poules et tableaux, sans les signatures des tireurs.

Le **Centre d'export** regroupe tous les exports de la compétition : bouton **Actions ▾** de l'en-tête, puis **Exporter**. On y trouve aussi la publication des résultats (**Publier sur GREG**, **Publier sur le serveur FTP**). Pour les documents PDF et leurs modèles, voir [USER_GUIDE_PDF_EXPORT.md](USER_GUIDE_PDF_EXPORT.md).

### Sauvegarder la compétition dans un fichier .bpm

Un fichier `.bpm` contient toute la compétition (tireurs, poules, scores, tableau). Il sert de sauvegarde et permet de la déplacer sur un autre ordinateur. Trois façons de le créer :

1. Compétition ouverte, menu **Fichier**, puis **Enregistrer sous...** (**Ctrl+Maj+S**).
2. Bouton **Actions ▾** de l'en-tête, puis **Exporter**, puis **Sauvegarder l'état d'avancement (.bpm)**.
3. Sur l'onglet **Général**, l'icône de téléchargement de la carte de la compétition (infobulle **Exporter (.bpm)**).

Pour rouvrir un fichier, cliquez sur **Ouvrir…** (accueil ou liste des compétitions), ou menu **Fichier**, puis **Ouvrir...** (**Ctrl+O**).

L'application enregistre aussi la compétition en cours de route : **Fichier**, **Enregistrer** (**Ctrl+S**) force une sauvegarde, et une sauvegarde automatique est faite toutes les 2 minutes. Le dossier de ces sauvegardes se choisit dans **Paramètres**, section **Système**, **Dossier des sauvegardes**. Une compétition peut avoir son propre dossier, dans ses **Propriétés**, onglet **Informations générales**.

> Pensez à exporter un fichier `.bpm` à la fin de chaque compétition et à le copier hors de l'ordinateur (clé USB, messagerie).

## Raccourcis clavier utiles

Sur Mac, **Cmd** remplace **Ctrl**.

| Raccourci                            | Action                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------- |
| **Ctrl+N**                           | Nouvelle compétition                                                                   |
| **Ctrl+O**                           | Ouvrir un fichier                                                                      |
| **Ctrl+S**                           | Enregistrer                                                                            |
| **Ctrl+Maj+S**                       | Enregistrer sous...                                                                    |
| **Ctrl+T**                           | Ajouter un tireur                                                                      |
| **Ctrl+→**                           | Phase suivante                                                                         |
| **Ctrl+K**                           | Palette de commandes                                                                   |
| **Ctrl+Z** / **Ctrl+Y**              | Annuler / rétablir une saisie de poule                                                 |
| **Ctrl+P**                           | Imprimer les feuilles de poule (écran des poules) ou de match (tableau)                |
| **Ctrl+F** ou **/**                  | Poules : champ **Poule (P3…)** ; tableau : champ **Code (Q3…)**                        |
| **Ctrl+,**                           | Paramètres                                                                             |
| **Ctrl++** / **Ctrl+-** / **Ctrl+0** | Zoomer / dézoomer / taille réelle (rangée de chiffres ou pavé numérique, tout clavier) |
| **F11**                              | Plein écran                                                                            |
| **?**                                | Aide des raccourcis                                                                    |
| **F1**                               | À propos de BPM - Escrime                                                              |
| **Ctrl+Maj+I**                       | Signaler un bug / Suggestion                                                           |

## Pour aller plus loin

- [APRES_LA_COMPETITION.md](APRES_LA_COMPETITION.md) : vérifier le classement, l'envoyer à la fédération, le publier, archiver la compétition.
- [FORMULES.md](FORMULES.md) : choisir ou construire la formule d'une épreuve (deux tours de poules, tableau arrêté, scission par sexe ou par catégorie).
- [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md) : saisie des scores sur tablette, écrans de piste, QR codes.
- [ARBITRAGE.md](ARBITRAGE.md) : l'écran de l'arbitre sur tablette, bouton par bouton.
- [USER_GUIDE_PDF_EXPORT.md](USER_GUIDE_PDF_EXPORT.md) : documents PDF et modèles personnalisés.
- [JOURNEE_MULTI_EPREUVES.md](JOURNEE_MULTI_EPREUVES.md) : plusieurs épreuves dans la même salle, le même jour.
- [TEAM_COMPETITIONS.md](TEAM_COMPETITIONS.md) : compétitions par équipes (relais FIE, arène Sabre Laser).
- [SAUVEGARDER.md](SAUVEGARDER.md) : sauvegarde automatique, fichiers `.bpm`, restauration et changement d'ordinateur.
- [MODE_CLUB.md](MODE_CLUB.md) : la vie du club hors compétition (membres, séances, statistiques).
- [PROCEDURE_SABRE_LASER.md](PROCEDURE_SABRE_LASER.md) : déroulé complet d'une épreuve de Sabre Laser, avec le barème des points Quest.
- [TROUBLESHOOTING.md](../TROUBLESHOOTING.md) : en cas de problème.
