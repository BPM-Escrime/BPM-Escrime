# Glossaire

Ce glossaire explique les mots que vous rencontrez dans BPM - Escrime et dans sa documentation. Il s'adresse à celles et ceux qui découvrent l'organisation d'une compétition d'escrime.

Les termes sont classés par ordre alphabétique. Quand l'application emploie un mot différent de l'usage courant, c'est dit dans la définition. Pour un déroulé complet, commencez par [Ma première compétition](PREMIERE_COMPETITION.md).

## A

**Abandon**
Un tireur qui quitte l'épreuve en cours de route. Dans l'application, le bouton s'appelle **Médical** (voir **Sortie médicale**). Pour une équipe, l'application parle bien d'« abandon » : la rencontre est perdue et l'équipe se retire de l'épreuve. Voir [Compétitions par équipes](TEAM_COMPETITIONS.md).

**Agent IA**
Un assistant (par exemple Claude) qui peut consulter ou conduire une compétition à votre place, à partir de demandes en français. Cette fonction est désactivée par défaut. Elle s'active dans **Paramètres**, section **Agent IA (MCP)**. Voir [Piloter BPM - Escrime avec un agent IA](AGENT_IA.md).

**Appareil de piste**
Le boîtier posé au bord de la piste, qui affiche le score, gère le chrono et reçoit les touches. Relié au logiciel, il envoie les scores et les cartons directement dans la feuille de match. Il est facultatif : sans lui, l'arbitre saisit tout sur la tablette. Voir **Cyrano** et **OPP2**, et le guide [Brancher un appareil de piste](APPAREILS_DE_PISTE.md).

**Appel (pointage)**
Première étape d'une compétition : on note qui est présent. Seuls les tireurs pointés sont répartis dans les poules. Dans l'application, c'est l'onglet **Appel**, avec le bouton **Pointer** (statut **Présent**). Voir [Ma première compétition](PREMIERE_COMPETITION.md#3-lappel-pointage).

**Arbitre**
La personne qui dirige un match, compte les touches et décide des cartons. Dans l'application, on affecte un arbitre à une poule ou à un match de tableau, et on suit les arbitres libres ou occupés. Voir [Interface d'arbitrage](ARBITRAGE.md).

**Arène**
Le mot employé pour la zone de combat en Sabre Laser. Pour l'épée, le fleuret et le sabre, l'application dit **Piste**. Chaque arène a son numéro, son écran et sa tablette d'arbitre. Voir **Piste**.

**Arme**
Le type d'escrime pratiqué : **épée**, **fleuret**, **sabre**, ou **Sabre Laser**. L'application propose aussi **Autre** (formule libre, rapières), nommée **À la carte** dans l'ancienne interface de formule. L'arme se choisit à la création de la compétition et influence les règles appliquées (cartons, temps supplémentaire, classement).

## B

**Barrage**
Un match supplémentaire pour départager des tireurs. Dans l'application, il n'existe pas de barrage entre des tireurs à égalité parfaite à la fin des poules : le réglage **Ex aequo à la barre** de la formule décide (tous qualifiés, départage au classement d'entrée, ou tirage au sort). Une zone **Barrages** apparaît en revanche dans le tableau quand toutes les places sont jouées et que le nombre de qualifiés n'est pas une puissance de deux : ce sont des matchs préliminaires entre les derniers qualifiés. Voir [Guide des formules](FORMULES.md#ex-aequo-à-la-barre).

## C

**Carton jaune**
Un avertissement. Les règles exactes dépendent de l'arme : à l'épée, au fleuret et au sabre, le premier jaune est un simple avertissement ; en Sabre Laser, il donne des points à l'adversaire. À l'épée, au fleuret et au sabre, un jaune qui suit un jaune ou un rouge devient un rouge. Voir **Carton rouge**, **Cartons** et [Interface d'arbitrage](ARBITRAGE.md#34-boutons-de-carton).

**Carton noir**
La sanction la plus grave : le tireur perd le match et est **exclu** de la compétition. Le bouton n'apparaît sur les tablettes que si l'option **Activer le carton noir** est cochée dans les Propriétés de la compétition. Le Directoire technique est alors appelé automatiquement. Voir **Exclusion** et [Scénarios de match](SCENARIOS_MATCH.md#8-carton-noir--exclusion).

**Carton P (passivité)**
Un carton donné aux deux tireurs quand le combat manque d'engagement (non-combativité). Il suit deux degrés (FIE t.124, août 2026) : rouge P (une touche à chacun), puis noir P, qui met fin au combat. En individuel, il ne se donne qu'en élimination directe, jamais en poule ; par équipes, dans toutes les rencontres. Il remplace le carton blanc pour l'épée, le fleuret et le sabre. Le jaune P des règles de décembre 2025 n'existe plus. Voir [Scénarios de match](SCENARIOS_MATCH.md#10-passivité-p-rouge--p-noir--fleuret--sabre--épée).

**Carton rouge**
Une sanction plus lourde que le jaune : l'adversaire reçoit un ou plusieurs points (une touche à l'épée, au fleuret et au sabre ; davantage en Sabre Laser). Voir **Cartons** et [Interface d'arbitrage](ARBITRAGE.md#34-boutons-de-carton).

**Cartons**
Les sanctions données par l'arbitre pour une faute : blanc (Sabre Laser seulement), **jaune**, **rouge** et **noir**, plus le **P** de passivité. Selon l'arme, un carton peut donner des points à l'adversaire. Les cartons sont enregistrés dans le match et visibles sur l'écran d'arène. Voir [Interface d'arbitrage](ARBITRAGE.md#34-boutons-de-carton).

**Catégories**
Les catégories d'âge : **M9**, **M11**, **M13**, **M15**, **M17**, **M20**, **Seniors**, puis **Vétérans 1, 2, 3 et 4**. La catégorie d'un tireur se déduit de sa date de naissance et de la saison de l'épreuve (bouton **Calculer les catégories** dans l'appel). Elle se choisit aussi à la création de la compétition. Voir [Ma première compétition](PREMIERE_COMPETITION.md#1-créer-la-compétition).

**Classement après poules**
Le classement général de tous les tireurs, calculé quand toutes les poules sont terminées. Il sert à construire le tableau. Pour l'épée, le fleuret et le sabre, les tireurs sont classés dans cet ordre : d'abord le ratio **V/M**, puis l'**indice**, puis le nombre de **touches données**. Si tous ces critères sont égaux, les tireurs restent ex aequo. Le bouton **Critères de classement** affiche l'ordre appliqué. Le Sabre Laser a son propre ordre : V/M, puis points Quest par match (Q/M), puis indice, puis victoires par cotation. Voir [Ma première compétition](PREMIERE_COMPETITION.md#6-le-classement-après-poules) et [Procédure Sabre Laser](PROCEDURE_SABRE_LASER.md).

**Classement final**
Le classement de tous les tireurs à la fin de l'épreuve : le champion, le podium, puis tous les autres avec leur club et le tour où ils ont été éliminés. Il s'affiche dans l'onglet **Résultats** et s'exporte en PDF, CSV ou aux formats fédéraux. Voir [Ma première compétition](PREMIERE_COMPETITION.md#8-les-résultats-les-exports-et-la-sauvegarde).

**Classement initial**
Le rang que l'on donne à un tireur avant l'épreuve (colonne **Classement** de l'appel, saisie à l'inscription ou importée). Il sert à répartir les tireurs dans les poules, puis à départager certains ex aequo. Voir [Ma première compétition](PREMIERE_COMPETITION.md#le-classement-des-tireurs).

**Consolante**
Un second tableau pour les tireurs éliminés : éliminés des poules, perdants du premier tour du tableau, ou les deux. Il a son propre podium. Il ne change ni le classement officiel ni les exports fédéraux. Il se règle sur la phase tableau de la formule. Voir [Guide des formules](FORMULES.md#consolante).

**Cyrano**
Un protocole de communication utilisé par certains appareils de piste, notamment les Saint-George SG31 et SG32. Voir **Appareil de piste** et [Brancher un appareil de piste](APPAREILS_DE_PISTE.md).

## D

**Directoire technique (DT)**
L'instance qui veille au bon déroulement de l'épreuve et tranche les litiges. Dans l'application, l'arbitre peut **appeler le DT** depuis la tablette, une notification apparaît alors sur le poste de l'organisateur, et le DT peut corriger un score ou annuler un carton. La **vue DT** est un affichage en lecture seule, consultable dans un navigateur. Voir [Scénarios de match](SCENARIOS_MATCH.md#14-appel-du-directoire-technique).

**DNS et DNF**
Deux abréviations de la légende des résultats : **DNS** pour un tireur sorti avant son premier match, **DNF** pour un tireur sorti pendant les poules. Voir **Sortie médicale** et **Forfait**.

## E

**Écran d'arène**
L'écran de télévision ou de moniteur posé près d'une piste, qui montre le score, le chrono, les cartons et les noms des tireurs. Il se connecte à l'ordinateur de l'organisateur avec un simple navigateur, grâce à la **saisie distante**. Voir [Saisie distante](REMOTE_SCORE_GUIDE.md#3-pages-disponibles).

**Éliminé**
Statut d'un tireur qui a perdu un match du tableau. Le **classement final** indique le tour où il a été éliminé. Voir **Tableau** et **Qualifié**.

**Épée**
Une des trois armes de l'escrime olympique. Elle est choisie à la création de la compétition. À l'épée, la touche double (les deux tireurs touchent) est possible. Voir **Arme**.

**Ex aequo**
Deux tireurs ou plus à égalité sur tous les critères d'un classement. Un réglage de la formule (**Ex aequo à la barre**) dit comment les départager quand ils se trouvent à la limite des qualifiés. Voir [Guide des formules](FORMULES.md#ex-aequo-à-la-barre).

**Exclusion**
Un tireur exclu de la compétition, en particulier à la suite d'un **carton noir**. Son statut devient **Exclu**. La fenêtre de saisie d'un match propose aussi un bouton **Exclusion**. Voir **Carton noir**.

**Exempt**
Au premier tour du tableau, un tireur qui passe sans combattre parce qu'il n'y a pas assez de tireurs pour remplir toutes les places. Les mieux classés sont exemptés. La carte du match affiche **Exempt**. Voir [Ma première compétition](PREMIERE_COMPETITION.md#7-le-tableau-délimination-directe).

## F

**Feuille de poule**
La feuille d'une poule : un tableau où chaque ligne est un tireur et chaque colonne son adversaire. On y inscrit les scores. À droite figurent les colonnes de résultat (V, V/M, TD, TR, Ind, Rg). Elle se saisit à l'écran, sur tablette, ou s'imprime. Les tireurs peuvent la signer sur la tablette. Voir [Ma première compétition](PREMIERE_COMPETITION.md#5-saisir-les-scores-des-poules).

**FFE et FIE**
La **FFE** est la Fédération française d'escrime. La **FIE** est la Fédération internationale d'escrime. Leurs règlements servent de référence : le logiciel lit et écrit des fichiers au format fédéral, et suit le règlement FIE pour l'épée, le fleuret et le sabre. Voir [Formats de fichiers](../FILE_FORMATS.md).

**Fichier .bpclub**
La sauvegarde du club dans le **Mode Club** : fiche du club, membres et leurs photos, séances, présences, combats, inventaire. Voir [Formats de fichiers](../FILE_FORMATS.md#bpclub--sauvegarde-du-club) et [Mode Club](MODE_CLUB.md).

**Fichier .bpf**
La liste des tireurs d'une compétition avec leurs photos, dans un seul fichier. Il sert à reprendre les inscrits d'une épreuve dans une autre. Voir [Formats de fichiers](../FILE_FORMATS.md#bpf--tireurs-et-photos).

**Fichier .bpm**
La sauvegarde d'une compétition complète (tireurs, poules, scores, tableau, arbitres, réglages). Il sert de copie de sécurité et permet de changer d'ordinateur. Un fichier `.bpm` n'est pas chiffré, mais une version chiffrée par mot de passe existe. Voir [Formats de fichiers](../FILE_FORMATS.md#bpm--sauvegarde-de-compétition).

**Fleuret**
Une des trois armes de l'escrime olympique. Elle est choisie à la création de la compétition. Voir **Arme**.

**Forfait**
Un tireur qui ne tire pas, par exemple parce qu'il est absent. Dans l'application, on le déclare dans l'appel (bouton **Forfait**) ou dans la fenêtre de saisie d'un match. Le bouton **Réactiver** annule cette décision. Les matchs non disputés sont signalés comme tels dans les poules. Voir [Ma première compétition](PREMIERE_COMPETITION.md#3-lappel-pointage).

**Formule**
La façon dont se déroule l'épreuve : poules puis tableau, deux tours de poules, poules seules, etc. Une formule standard est choisie d'après l'arme et la catégorie. On peut la modifier ou en construire une autre à la création (**Personnaliser la formule**), puis dans la compétition, **Organisation ▸ Formule**. Voir [Guide des formules](FORMULES.md).

## I

**Indice**
La différence entre les touches données et les touches reçues (**TD** moins **TR**) d'un tireur. C'est le deuxième critère du classement à l'épée, au fleuret et au sabre : un indice élevé signifie que le tireur a mieux dominé ses adversaires. L'application affiche **Indice** (ou **Ind** sur les feuilles de poule). Voir **TD et TR** et **Classement après poules**.

## J

**Journée multi-épreuves**
Un regroupement de plusieurs épreuves qui se déroulent dans la même salle le même jour. Elles partagent les pistes et les arbitres. L'organisateur saisit les arbitres une seule fois, voit qui est occupé où, et répartit les pistes entre les épreuves. Dans l'application, le bouton **Journées** ouvre cet écran. Voir [Journée multi-épreuves](JOURNEE_MULTI_EPREUVES.md).

## K

**Kiosque**
Un affichage public destiné aux spectateurs : tableau, poules, classement. Il tourne dans un navigateur et se règle depuis l'application (**Mode kiosque**, **Kiosque public**). Il fait partie de la **saisie distante**. Voir [Saisie distante](REMOTE_SCORE_GUIDE.md#3-pages-disponibles).

## M

**Match de classement**
Un match qui sert à classer des tireurs déjà éliminés. Le plus connu est la **petite finale** (match pour la 3e place). Avec l'option **Jouer toutes les places** de la formule, les perdants de chaque tour jouent entre eux pour déterminer leur place. Il n'existe pas de **repêchage** : voir ce mot. Voir [Guide des formules](FORMULES.md#tableau-complet).

**Minute supplémentaire**
Un temps de jeu ajouté quand le chrono arrive à 0 sur une égalité. À l'épée, au fleuret et au sabre, la priorité est d'abord tirée au sort, puis la tablette propose **Lancer 1 min** : si personne ne marque, le tireur prioritaire gagne. En Sabre Laser, il n'y a pas de priorité : la tablette propose **Lancer 30s**, et si l'égalité persiste, un **tirage au sort** désigne le vainqueur. Voir [Interface d'arbitrage](ARBITRAGE.md#36-fin-de-temps-temps-supplémentaire-mort-subite) et **Priorité**.

**Mode Club**
La partie du logiciel qui gère la vie du club hors compétition : membres, séances, combats enchaînés sur les pistes, statistiques par tireur, bibliothèque d'exercices, inventaire. On y accède par le bouton **Club** de l'en-tête. Voir [Mode Club](MODE_CLUB.md).

**Mort subite**
En Sabre Laser, un état déclenché quand les deux tireurs ont au moins 10 points : seules les touches en zone C comptent alors. L'application affiche **MORT SUBITE**. Elle peut se combiner avec la minute supplémentaire. Pour les armes olympiques, on parle de **minute supplémentaire**. Voir [Scénarios de match](SCENARIOS_MATCH.md#5-mort-subite-challenger-10-10--sabre-laser).

## O

**OPP2**
Un protocole ouvert (OpenPiste) utilisé par certains appareils de piste, qui se connectent en réseau local. Voir **Appareil de piste** et [Brancher un appareil de piste](APPAREILS_DE_PISTE.md).

## P

**Petite finale**
Le match qui désigne le 3e du tableau, entre les deux perdants des demi-finales. Il s'ajoute à la formule par un réglage (**Petite finale (match pour la 3ème place)**). Voir **Match de classement**.

**Phase**
Une étape de la formule : l'**appel**, un **tour de poules**, le **tableau**, un tour Quest, le **classement final**. L'appel et le classement final sont toujours présents. Les onglets de la compétition suivent les phases. Un onglet est grisé (cadenas) tant que l'étape précédente n'est pas terminée. Voir [Guide des formules](FORMULES.md#les-principes).

**Piste**
La zone rectangulaire sur laquelle se déroule un match. Pour l'épée, le fleuret et le sabre, l'application emploie **Piste**. En Sabre Laser, elle dit **Arène**. Chaque poule ou match de tableau peut être affecté à une piste, et chaque piste a son numéro et sa tablette. Voir [Journée multi-épreuves](JOURNEE_MULTI_EPREUVES.md).

**Point Quest**
Spécifique au Sabre Laser. Chaque victoire rapporte des points Quest selon l'écart de score : 1 point pour un écart de 3 ou moins, 2 points pour un écart de 4 à 7, 3 points pour un écart de 8 à 11, 4 points pour un écart de 12 ou plus. Le rapport **Q/M** (points Quest divisés par le nombre de matchs) est le deuxième critère du classement. Une victoire contre un adversaire forfait ou exclu ne rapporte pas de points Quest. Voir [Procédure Sabre Laser](PROCEDURE_SABRE_LASER.md).

**Pointage**
Voir **Appel (pointage)**.

**Poule**
Un petit groupe de tireurs dans lequel chacun rencontre tous les autres. Les résultats des poules donnent le classement qui sert à construire le tableau. Dans l'application, il faut au moins 3 tireurs pointés pour préparer les poules. Elles sont tirées dans l'onglet **Préparation**, puis saisies dans l'onglet **Poules**. Voir [Ma première compétition](PREMIERE_COMPETITION.md#4-préparer-et-tirer-les-poules).

**Poste client**
Un second ordinateur, avec la même application, connecté au poste de l'organisateur (le **poste serveur**) par un compte **assistant** : identifiant et mot de passe créés sur le poste serveur. Il voit toute l'épreuve, saisit les scores et pointe ; le poste serveur seul tire les poules et le tableau. Le bandeau de l'application change alors de couleur et affiche « Client ». Voir [Saisie distante](REMOTE_SCORE_GUIDE.md#poste-client-second-ordinateur).

**Priorité**
Un avantage donné à l'un des deux tireurs, par tirage au sort **avant** la minute supplémentaire, à l'épée, au fleuret et au sabre : si personne ne marque pendant cette minute, le tireur prioritaire l'emporte. Le Sabre Laser n'a pas de priorité. L'application affiche le tireur concerné (**Prioritaire**) et propose le **tirage au sort**. Voir **Minute supplémentaire** et [Interface d'arbitrage](ARBITRAGE.md#36-fin-de-temps-temps-supplémentaire-mort-subite).

## Q

**Qualifié**
Statut d'un tireur qui passe au tour suivant : après les poules, ceux qui entrent au tableau. Le nombre de qualifiés se règle dans la formule (pourcentage, nombre fixé ou tableau suivant). Voir **Éliminé** et [Guide des formules](FORMULES.md#la-qualification-entre-deux-phases).

## R

**Relais**
Dans une compétition par équipes, un combat individuel entre un titulaire d'une équipe et un titulaire de l'autre. Dans le format par défaut, chaque titulaire d'une équipe affronte chaque titulaire de l'équipe adverse une fois : une rencontre entre équipes de 3 compte donc 9 relais. Le score de la rencontre est le total des touches marquées depuis le premier relais. Voir [Compétitions par équipes](TEAM_COMPETITIONS.md).

**Repêchage**
Une seconde chance donnée à des tireurs éliminés. L'application n'en propose pas : un tireur éliminé du tableau ne revient pas. La double élimination n'est pas proposée non plus. Les tireurs éliminés peuvent jouer des **matchs de classement** pour déterminer leur place, ou une **consolante**, qui ne change pas leur place. Voir **Match de classement** et **Consolante**.

## S

**Sabre**
Une des trois armes de l'escrime olympique. Elle est choisie à la création de la compétition. Voir **Arme**.

**Sabre Laser**
Une discipline à part, avec ses propres règles : trois zones de cible valant 1, 3 et 5 points (zones A, B et C), des cartons et un barème de points Quest. L'application la propose comme arme à part entière. Voir **Point Quest** et [Procédure Sabre Laser](PROCEDURE_SABRE_LASER.md).

**Saisie distante**
La fonction qui transforme l'ordinateur de l'organisateur en serveur web local. Les tablettes d'arbitrage, les écrans d'arène, le kiosque et les spectateurs s'y connectent avec un simple navigateur, sans rien installer. Dans l'application, on la démarre avec le bouton **Saisie distante / Piste** de l'en-tête. Voir [Saisie distante](REMOTE_SCORE_GUIDE.md).

**Salle**
Le lieu de la compétition, déclaré une fois dans **Paramètres**, section **Salles et pistes**. Elle porte les pistes et les appareils de piste. Toutes les épreuves de la salle reprennent ces réglages sans nouvelle saisie. Voir [Journée multi-épreuves](JOURNEE_MULTI_EPREUVES.md) et [Brancher un appareil de piste](APPAREILS_DE_PISTE.md).

**Sauvegarde automatique**
L'application enregistre seule les compétitions toutes les 2 minutes, dans le dossier réglé dans **Paramètres**, section **Système**. **Fichier**, **Enregistrer** (Ctrl+S) force une sauvegarde. Pensez malgré tout à exporter un fichier `.bpm` à la fin de la compétition. Voir [Ma première compétition](PREMIERE_COMPETITION.md#8-les-résultats-les-exports-et-la-sauvegarde).

**Sortie d'arène (ou de piste)**
Un tireur qui sort de la piste est pénalisé : l'adversaire reçoit des points. La tablette a un bouton **Sortie rouge** et un bouton **Sortie verte**. Voir [Interface d'arbitrage](ARBITRAGE.md#37-sortie-darène--de-piste).

**Sortie médicale**
Un tireur qui quitte l'épreuve pour raison médicale. L'application l'appelle **Médical** (statut, bouton) ou **Sortie médicale** (appel). Tous ses matchs restants sont perdus par forfait, et l'action peut être annulée. Voir **Abandon** et **Forfait**.

## T

**Tableau (élimination directe)**
La phase à élimination directe : on joue en un seul match, le vainqueur avance, le perdant est éliminé. Il se lit de gauche à droite jusqu'à la finale. Dans l'application, le bouton **Passer au tableau** le construit d'après le classement après poules : le premier rencontre le dernier qualifié, le deuxième l'avant-dernier, et ainsi de suite. Il n'accepte pas d'égalité. Voir [Ma première compétition](PREMIERE_COMPETITION.md#7-le-tableau-délimination-directe).

**Tableau de 32, tableau de 64**
La taille du premier tour du tableau, c'est-à-dire le nombre de places au départ. Un **tableau de 32** compte 32 places (16 matchs) au premier tour, un **tableau de 64** en compte 64. Les cases s'adaptent au nombre de qualifiés. Quand il y a moins de tireurs que de places, les mieux classés sont **exempts** du premier tour. Les tours suivants s'appellent **Tableau de 16**, **Quarts de finale**, **Demi-finales** et **Finale**. Voir **Exempt**.

**Tablette d'arbitre**
La tablette (ou le smartphone) sur laquelle l'arbitre saisit les touches, les cartons et la fin du match. C'est une page web servie par l'ordinateur de l'organisateur : rien à installer. L'arbitre se connecte en scannant un **QR code**, et un mot de passe peut protéger l'accès. En cas de coupure du réseau, elle garde les actions en attente et les envoie ensuite. Voir [Interface d'arbitrage](ARBITRAGE.md) et [Saisie distante](REMOTE_SCORE_GUIDE.md).

**TD et TR**
**Touches données** (TD) et **touches reçues** (TR) : le nombre de touches qu'un tireur a marquées et subies. Leur différence est l'**indice**. Les colonnes **TD** et **TR** figurent sur la feuille de poule et dans le classement. Voir **Indice**.

**Tête de série**
Le rang d'un tireur pour placer le tableau, d'après le classement après poules. Le mieux classé est la tête de série n° 1, et rencontre le dernier qualifié au premier tour. Les têtes de série évitent que les meilleurs tireurs se rencontrent trop tôt. Le terme apparaît surtout quand on corrige une poule après le tirage du tableau. Voir [Scénarios de match](SCENARIOS_MATCH.md#17-corriger-une-poule-après-le-tirage-du-tableau).

**Tirage au sort**
Un hasard utilisé pour désigner le vainqueur d'une égalité, ou pour départager des ex aequo quand la formule le prévoit. L'application le fait au tableau en cas d'égalité, et sur l'écran d'arène à la fin de la minute supplémentaire. Ne pas confondre avec le tirage des poules (la répartition des tireurs).

**Tour de poules**
Une phase de poules dans la formule. Une épreuve peut avoir un ou deux tours de poules, ou aucun. Voir **Poule** et [Guide des formules](FORMULES.md#tour-de-poules).

**Tour Quest**
En Sabre Laser, une phase facultative où les tireurs se rencontrent en une poule unique, classés aux points Quest. Voir **Point Quest** et [Procédure Sabre Laser](PROCEDURE_SABRE_LASER.md).

## V

**Version stable, version de développement**
La **version stable** est testée et sert aux vraies compétitions. La **version de développement** donne accès aux nouveautés plus tôt, mais peut contenir des erreurs : on la réserve aux essais. Un réglage dans **Paramètres** permet de choisir **Stable** ou **Dev (pré-versions)**. Ne changez pas de version le jour d'une compétition. Voir [Installation](../INSTALLATION.md#choisir-sa-version).

**V/M**
Le ratio **victoires sur matchs** d'un tireur : le nombre de victoires divisé par le nombre de matchs disputés. C'est le premier critère de classement après les poules. L'application l'affiche **V/M**, avec les colonnes **V** (victoires) et **M** (matchs). Voir **Classement après poules**.
