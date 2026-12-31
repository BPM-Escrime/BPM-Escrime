# Journée multi-épreuves

Guide de l'organisateur. Tables, commandes, routes et travaux à venir : [JOURNEE_MULTI_EPREUVES_TECHNIQUE.md](JOURNEE_MULTI_EPREUVES_TECHNIQUE.md).

Plusieurs épreuves se déroulent dans la même salle le même jour : elles partagent les pistes et les arbitres. Une **journée** regroupe ces épreuves sur un même poste. Vous saisissez les arbitres une seule fois, vous voyez qui est occupé où, et vous répartissez les pistes entre les épreuves.

![Journée multi-épreuves](screenshots/21-journee-multi-epreuves.png)

## 1. Créer une journée

Depuis la liste des compétitions, cliquez sur **Journées**. Le bouton apparaît dès qu'une épreuve existe. La fenêtre « Journées multi-épreuves » s'ouvre. La colonne de gauche liste les journées déjà créées.

Dans « Nouvelle journée », renseignez :

- le **nom** de la journée ;
- la **date** ;
- les **pistes de la salle** : leur nombre (16 par défaut).

Cliquez sur **Créer**. La journée est sélectionnée et son détail s'affiche à droite.

Pour la modifier plus tard, changez le nom, la date ou le nombre de pistes à droite, puis **Enregistrer** (colonne de gauche). **Supprimer** retire la journée après confirmation. Les épreuves et leurs arbitres sont conservés, seul le lien avec la journée disparaît.

Les appareils de piste de la salle (Cyrano, OPP2) se déclarent une fois dans Paramètres → Salles et pistes. Toutes les épreuves de la salle les reprennent sans nouvelle saisie. Voir [Brancher un appareil de piste](APPAREILS_DE_PISTE.md).

## 2. Ajouter les épreuves

Sous « Épreuves », chaque épreuve est une carte avec son titre et son arme. Cliquez sur une carte pour l'ajouter à la journée, cliquez à nouveau pour la retirer. Une épreuve a une seule première journée : si elle est déjà dans une autre, la carte l'indique (« journée … »).

**Épreuve sur plusieurs journées** : depuis sa première journée, sous « Épreuves sur plusieurs journées », choisissez pour chaque journée suivante le tour de tableau où elle reprend et, si vous la connaissez, l'heure de reprise. Les poules ne sont pas coupées.

Pour une épreuve qui n'existe pas encore, cliquez sur **Nouvelle épreuve** à côté du titre « Épreuves ». La fenêtre de création habituelle s'ouvre : formule proposée selon l'arme, la catégorie et le fichier fédéral importé, que vous pouvez changer. L'épreuve créée est ajoutée à la journée et vous restez dans la fenêtre « Journées multi-épreuves » pour créer la suivante. Elle s'ouvre ensuite depuis la liste des compétitions.

Dans la liste des compétitions, **Regrouper par journée** range les cartes sous le nom de leur journée, puis « Hors journée ». Avec le tri **Heure de début**, les épreuves de chaque journée suivent leurs horaires (début, sinon scratch, sinon appel). Le choix est mémorisé sur le poste.

![Accueil regroupé par journée](screenshots/38-accueil-journees.png)

Quand vous ajoutez une épreuve, ses arbitres entrent dans la liste des arbitres de la journée. Un message indique combien ont été importés, ajoutés et mis à jour.

## 3. Saisir les arbitres une seule fois

Sous « Arbitres de la journée », saisissez chaque arbitre avec son prénom, son nom, son club et ses **armes**. Cliquez sur les armes qu'il arbitre (fleuret, épée, sabre, sabre laser) ; sans arme cochée, il arbitre toutes les armes. Les armes se modifient ensuite directement dans le tableau, et l'icône corbeille retire l'arbitre de la journée (ses fiches dans les épreuves sont conservées).

Chaque arbitre est reporté dans chaque épreuve de son arme. Cela se fait quand vous ajoutez l'épreuve à la journée, ou à tout moment avec **Reporter dans les épreuves** :

- si l'arbitre existe déjà dans l'épreuve, sa fiche est mise à jour (nom, club, licence, niveau) ;
- si une fiche du même nom existait déjà dans l'épreuve, elle est reprise ;
- sinon une fiche est créée, **non pointée** : il reste à pointer les arbitres présents dans chaque épreuve, comme pour une saisie manuelle.

Aucune fiche n'est supprimée : les affectations déjà faites restent en place. Un arbitre présent dans plusieurs épreuves n'apparaît qu'une fois dans la journée (même nom et même prénom, accents, majuscules et ordre ignorés). Ses armes sont alors celles de toutes les épreuves où il figure.

### Qui est libre, qui est occupé

La colonne **Statut** du tableau dit pour chaque arbitre s'il est **Libre**, ou sur quelle piste et dans quelle épreuve il arbitre (« Piste 3 · Épreuve (Poule 2) »). Un arbitre est occupé quand une poule non terminée ou un match de tableau en cours lui est affecté. Le statut se rafraîchit seul toutes les 10 secondes ; **Actualiser** le met à jour tout de suite.

Sous « Conflits sur la journée », l'application signale :

- un arbitre occupé dans plusieurs épreuves à la fois ;
- un arbitre occupé sur plusieurs pistes à la fois ;
- un arbitre affecté à une épreuve d'une arme qu'il n'arbitre pas.

Dans l'onglet **Arbitres** d'une épreuve, un arbitre occupé dans une autre épreuve de la journée porte la mention **Occupé ailleurs : …**.

### Arrivée et départ des arbitres

La colonne **Présence** du tableau des arbitres reçoit l'heure d'**arrivée** et l'heure de **départ** de chaque arbitre. Laissez un champ vide pour « dès l'ouverture » ou « jusqu'à la fin ». L'heure est enregistrée quand vous quittez le champ. L'arrivée doit précéder le départ.

**Pause des arbitres.** Sous « Pauses des arbitres », saisissez une plage (par exemple 12:00 à 13:00), laissez **Tous les arbitres** coché ou décochez-le pour choisir les arbitres, puis cliquez sur **Ajouter la pause**. Pendant la plage, les arbitres choisis ne sont ni planifiés ni affectés. Pour un roulement, saisissez une plage par groupe d'arbitres : BPM ne place pas les pauses lui-même. L'icône corbeille retire la pause de tous les arbitres de la plage.

En dehors de sa présence, un arbitre :

- n'est pas compté par le planificateur de journée : la fin estimée de l'onglet Salle en tient compte ;
- n'est pas proposé par l'affectation automatique, ni dans l'épreuve ni par l'agent. Il est aussi écarté si son départ tombe avant la fin estimée de la poule. Cette fin vient des durées de match de référence ;
- reste choisissable à la main, mais l'affectation affiche alors un avertissement.

Dans l'onglet **Arbitres** d'une épreuve et dans la préparation des poules, l'arbitre porte la mention **Arrive à 12:00** ou **Part à 17:00**.

Un arbitre absent toute la journée se retire de la journée. Les pauses se saisissent sous « Pauses des arbitres » (ci-dessus). La pause repas placée automatiquement n’existe pas encore.

### Arbitre qui tire, tireur inscrit dans deux épreuves

Un arbitre peut tirer lui-même dans une épreuve de la journée. BPM le reconnaît seul par sa licence : la fiche d'un arbitre n'a pas de date de naissance, donc un arbitre sans licence n'est jamais relié à un tireur (un homonyme ne retire pas un arbitre). Entre deux épreuves, un tireur est reconnu par sa licence, ou, sans licence, par son nom, son prénom et sa date de naissance. Pendant sa poule et les 20 minutes d'avant, il n'est pas compté par le planificateur ni proposé par l'affectation automatique. Choisi à la main, il déclenche un avertissement (« tire en Épée M17 à 13:30 »). Les mentions de présence affichent **Indisponible 13:10–14:30 (tire)**, échauffement compris. Au tableau, il reste disponible : une alerte rappelle qu'il peut encore tirer s'il est qualifié.

Un tireur inscrit dans deux épreuves du jour est reconnu par la même règle. Si ses poules se chevauchent, ou si sa poule tombe pendant le tableau de l'autre épreuve, la vue Plan de l'onglet Salle l'annonce. Le plan ne change pas : à vous de décaler une épreuve ou une poule.

## 4. Répartir les pistes

Sous « Pistes de la journée », chaque piste de la salle, de 1 jusqu'au nombre indiqué, est une carte. Si le nombre de pistes est à zéro, la section demande de le configurer.

Pour suivre les pistes en temps réel, ouvrez la saisie distante des épreuves de la journée. Sans saisie distante ouverte, l'écran montre seulement l'occupation prévue des poules et ne fait aucune proposition.

Chaque carte de piste indique :

- **Libre**, ou la poule ou le match qui l'occupe, avec son épreuve ;
- pour une piste libre, une liste du **travail en attente** : poules sans piste, poules ou matchs de tableau qui attendent derrière une piste occupée. L'ordre est : le travail sans piste, puis les poules, puis les plus petits tableaux. Choisissez un élément puis **Affecter** : la poule (avec tous ses matchs restants) ou le match s'installe sur la piste. Une piste occupée n'est jamais interrompue ;
- « Rien en attente » quand aucune proposition n'existe.

La case **Affecter automatiquement les pistes libérées** donne, toutes les 5 secondes, à chaque piste libre la première proposition autorisée.

**Réservation.** Le bouton **Réservation** d'une piste permet de la réserver, par exemple pour une piste de finale. Vous choisissez les épreuves autorisées, puis si la piste accepte les poules, le tableau, et une taille maximale de tableau (« Tableau de 8 et moins »). **Enregistrer** applique la réservation, **Sans réservation** la retire. Par défaut tout est autorisé. L'affectation à la main comme l'affectation automatique respectent les réservations.

**Indisponibilités prévues.** Sous « Indisponibilités prévues des pistes », vous pouvez retirer une piste pendant une plage horaire : échauffement jusqu'à 9:00, cérémonie de 15:00 à 15:30, réservation. Choisissez la piste, les heures de début et de fin, puis le motif, et cliquez sur **Ajouter la fenêtre**. Un champ d'heure vide veut dire « depuis l'ouverture » ou « jusqu'à nouvel ordre ». Le planificateur ne place rien sur la piste pendant la plage. Il n'y commence pas non plus une poule qui ne finirait pas avant. L'icône corbeille retire la plage. Une **panne** en cours ne se saisit pas ici : marquez la piste indisponible dans l'épreuve ou pour toute la journée. Le planificateur la lit aussi.

**Plus de poules que de pistes.** Quand une épreuve a plus de poules que de pistes dans sa plage, les poules en trop attendent une piste. Elles sont proposées aux pistes libres de la journée.

**Piste hors de la plage de l'épreuve.** Une épreuve peut recevoir n'importe quelle piste de la salle, sauf celles marquées indisponibles. Si la piste est au-delà de la dernière arène de l'épreuve, les arènes manquantes sont créées, avec le mot de passe de la dernière arène. La plage de pistes réglée dans l'onglet Saisie distante de l'épreuve ne change pas. La tablette de cette piste doit ouvrir l'adresse du serveur de l'épreuve qui la reçoit : chaque épreuve a son propre serveur.

## 5. Suivre la journée

Pendant la journée, quatre moyens permettent de suivre l'ensemble des épreuves :

- l'**onglet Salle** de la journée, décrit ci-dessous ;
- la fenêtre Journées elle-même, avec les statuts des arbitres, les conflits et les pistes ;
- l'affichage public **journée** : une page à ouvrir sur un écran ou un téléviseur, à l'adresse du serveur de saisie distante suivie de `/journee`. Elle n'exige pas de connexion. Elle montre le nom et la date de la journée, la liste des épreuves avec leur arme et leur avancement (toucher une épreuve ouvre ses résultats, avec recherche d'un tireur par nom), et chaque piste, libre ou occupée par une poule ou un match. Elle se rafraîchit toute seule toutes les 10 secondes. La saisie distante d'une épreuve de la journée doit être démarrée, sinon la page indique qu'aucune journée n'est configurée ;
- les écrans habituels de chaque épreuve (tablettes, kiosque, tableau de bord), qui restent ceux de l'épreuve.

Sur un poste à plusieurs écrans, chaque épreuve peut aussi être détachée dans sa propre fenêtre, posée sur son écran : voir [Une compétition dans sa propre fenêtre](PREMIERE_COMPETITION.md#une-compétition-dans-sa-propre-fenêtre-plusieurs-écrans).

### L'onglet Salle

L'onglet Salle montre toutes les épreuves de la journée sur une seule page. Pour l'ouvrir :

- dans la liste des compétitions regroupée par journée, cliquez sur **Onglet Salle** à droite du nom de la journée ;
- ou, dans la fenêtre Journées, sélectionnez la journée puis cliquez sur **Onglet Salle**.

Un seul onglet Salle est ouvert à la fois : en ouvrir un autre le remplace. Il est en lecture seule et se met à jour toutes les 5 secondes.

Chaque épreuve occupe une ligne :

- son titre (un clic ouvre l'épreuve), son arme, son sexe et sa catégorie ;
- sa phase en cours et le nombre de matchs saisis, avec une barre d'avancement ;
- son **début annoncé** : l'heure de début saisie à la création, sinon l'heure du scratch, sinon celle de l'appel ;
- sa **fin estimée**. Le planificateur de journée la calcule pour toutes les épreuves ensemble, car elles partagent les pistes et les arbitres de la journée. Il part des durées de match de référence (Paramètres → Salles) et de l'avancement réel : poules terminées, poules commencées, tours du tableau. Il ne donne pas d'estimation pour une épreuve par équipes ;
- son **état**, en icône et en texte.

| État                    | Signification                                                                                             |
| ----------------------- | --------------------------------------------------------------------------------------------------------- |
| **Bloquée** (rouge)     | Des tireurs attendent sans que rien ne se joue, depuis plus que le seuil. Le motif est écrit sous l'état. |
| **Sans horaire** (gris) | Aucune heure de fin n'est annoncée : l'application ne juge pas le retard.                                 |
| **Terminée**            | Plus rien à jouer.                                                                                        |

Une épreuve passe au rouge dans trois cas :

- la phase en cours est terminée (tous ses matchs sont saisis), mais la suivante n'est pas lancée : poules non closes, barrages non enchaînés ;
- avec la saisie distante, une piste de la journée est libre alors qu'elle peut recevoir une poule ou un match en attente de l'épreuve ;
- avec la saisie distante, un match est appelé sur une piste, mais aucune touche n'a été saisie.

Un retard sur l'horaire ne suffit pas à faire passer une épreuve au rouge. L'indicateur orange de retard arrivera avec le plan publié de la journée.

Le seuil (10 minutes par défaut) se règle dans **Paramètres → Salles → Onglet Salle : pastille rouge**. La même case permet de désactiver la pastille rouge. Le réglage vaut pour tous les postes qui utilisent la même base.

Sur un poste à plusieurs écrans, le bouton **Détacher** de l'onglet Salle l'ouvre dans sa propre fenêtre. Dans cette fenêtre, un clic sur une épreuve l'ouvre dans la fenêtre principale. **Rattacher à la fenêtre principale** remet l'onglet à sa place. Si vous fermez la fenêtre détachée, l'onglet ne revient pas : rouvrez-le depuis la liste des compétitions.

![Onglet Salle d'une journée](screenshots/39-onglet-salle.png)

#### La vue Plan

Les boutons **Simple** et **Plan**, sous le titre de l'onglet, changent de vue. La vue Plan montre le plan de la journée calculé par le même planificateur que la fin estimée. Elle se recale toutes les 5 secondes sur l'avancement réel. Elle contient quatre parties :

- un **tableau des épreuves** : heures prévues des poules (début et fin), du tableau (début et fin) et de la finale, puis la fin estimée ;
- les **alertes** du planificateur, en toutes lettres : pistes voulues alors que trop peu d'arbitres de l'arme sont libres, poule ou tour sans aucune piste autorisée par les réservations, tireur inscrit dans deux épreuves dont les créneaux se chevauchent, arbitre qui tire ;
- les **pistes** : une ligne par piste de la journée, un bloc par poule ou par tour de tableau (une poule dédoublée occupe ses pistes à la fois). Les blocs foncés sont commencés, les clairs sont à venir. Les zones grises sont les indisponibilités prévues des pistes. Le trait rouge marque l'heure actuelle. Survolez un bloc pour voir l'épreuve, la poule ou le tour, les heures et le nombre de matchs ;
- les **arbitres par arme** : sur chaque créneau, le nombre d'arbitres nécessaires (une piste occupée, un arbitre) et le nombre d'arbitres disponibles, absences prévues déduites. Un créneau en rouge manque d'arbitres.

Le plan ne nomme pas les arbitres : il compte ceux de chaque arme. L'affectation reste celle de chaque épreuve.

Le **repos entre deux tours** d'une même épreuve vaut 10 minutes par défaut. Il se règle de 0 à 60 minutes dans **Paramètres → Salles**, sous la pastille rouge, pour tous les postes de la même base. La fin estimée et le plan en tiennent compte.

Sur l'écran d'une épreuve de la journée, chaque match à venir porte aussi son **heure prévue** (« ≈ 10:35 ») : dans la liste des matchs de poule et sur les cartes du tableau. Elle vient du même plan et se recale toutes les 30 secondes. Une épreuve hors journée n'en affiche pas.

![Heure prévue des matchs d'une poule](screenshots/41-heure-prevue.png)

Les heures prévues ne sont pas encore affichées sur le kiosque, l'écran public, les tablettes ni les feuilles imprimées : elles viendront avec le plan publié de la journée.

![Vue Plan de l'onglet Salle](screenshots/40-salle-plan.png)

## 6. Rejouer la journée

Journée terminée : **Exporter pour le rejeu** enregistre un fichier JSON anonymisé (effectifs, formules, pistes, arbitres par arme, heure de fin de chaque match ; ni nom, ni club, ni licence, ni date). Joignez ce fichier à une demande auprès des développeurs : ils comparent l'heure de fin prévue (au scratch, puis 1 h, 2 h, 4 h avant la fin) à la réelle. Seules les épreuves terminées sont exportées ; les épreuves par équipes sont écartées. Limites : l'heure de fin d'un match est celle de sa saisie (une feuille saisie d'un bloc fausse la mesure), seul le dernier tour de poules est rejoué, et les tireurs communs, arbitres qui tirent et blocs déplacés sont ignorés.
