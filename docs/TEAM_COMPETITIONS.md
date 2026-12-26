# Compétitions par équipes

Guide de l'organisateur. Commandes, journal, tables et limites techniques : [TEAM_COMPETITIONS_TECHNIQUE.md](TEAM_COMPETITIONS_TECHNIQUE.md).

## Principe

Une compétition par équipes oppose des équipes de **titulaires** (3 par défaut), avec des **réservistes** (1 par défaut). Un match d'équipe se dispute en **relais** : chaque titulaire d'une équipe affronte chaque titulaire de l'équipe adverse une fois. Pour des équipes de 3, cela fait 9 relais.

Les relais sont **progressifs** : le score de la rencontre est le total des touches marquées par chaque équipe depuis le premier relais. Chaque relais s'arrête quand une équipe atteint le palier de ce relais (5, 10, 15 et ainsi de suite jusqu'à 45 pour des équipes de 3), ou à la fin du temps. L'équipe qui atteint la première le total visé (45 pour des équipes de 3), ou qui a le plus de touches à la fin du temps, gagne la rencontre. Le total visé se calcule ainsi : 5 touches par titulaire et par adversaire, soit 5 × 3 × 3 = 45.

Le **nombre de relais** se règle dans la formule, pour toute l'épreuve ou pour une phase. Il sert aux « matchs à suivre » des épreuves jeunes, où tous les tireurs ne se rencontrent pas. Exemple en M9, avec 2 titulaires : 2 relais à 2 touches en poule (rencontre en 4), puis 2 relais à 3 touches au tableau (rencontre en 6). Le relais 1 oppose les deux premiers tireurs, le relais 2 les deux suivants. Le total visé vaut alors palier × nombre de relais. Laissé vide, il vaut titulaires × titulaires. À 3 titulaires en épée, fleuret et sabre, l'ordre FIE impose 9 relais.

L'ordre des relais est celui du règlement FIE pour l'épée, le fleuret et le sabre à 3 titulaires. Dans les autres cas (Sabre Laser, arme « Autre », autre nombre de titulaires), les relais tournent en diagonale : le titulaire 1 de l'équipe A rencontre le 4, puis le 2 rencontre le 5, et ainsi de suite. L'ordre est fixé quand les rencontres sont créées : les rencontres déjà créées gardent le leur.

## Ce qui change selon l'arme

- **Épée** : pas de priorité. Une touche double est possible et compte pour les deux équipes. Un bouton « double » l'enregistre.
- **Fleuret et sabre** : une seule équipe marque par touche (priorité classique).
- **Sabre Laser** : zones A, B et C valant 1, 3 et 5 points. Deux façons de compter, au choix à la création :
  - **Touches** (par défaut) : chaque touche compte pour 1, comme les autres armes ;
  - **Points** : chaque touche compte la valeur de sa zone, avec un sélecteur de zone à la saisie.

## Les deux formats

### Relais FIE (par défaut)

C'est le format décrit plus haut, pour toutes les armes.

### Arène Sabre Laser (règlement ASL-FFE)

Réservé au Sabre Laser. Il suit le règlement d'épreuve par équipe transmis par l'ASL-FFE :

- **Assaut plafonné** : un assaut s'arrête à 5 touches valides au total (les deux côtés) ou à 3 minutes, quel que soit son numéro. Il n'y a pas de palier progressif.
- **Score de la rencontre** : total des points marqués sur les 9 assauts (ou N × N), et non le nombre d'assauts gagnés.
- **Classement de poule** : d'abord les points marqués cumulés, puis le rapport marqués sur reçus. En cas d'égalité, l'application la signale et le tirage au sort se fait à la main.
- **Cartons d'équipe « E »** (blanc, jaune, rouge, noir) pour un retard dans la désignation d'un combattant. Ils s'additionnent sur les assauts d'une rencontre. Ils sont enregistrés pour mémoire et ne changent pas le score : le club n'a pas encore fixé leur valeur en points.
- **Calendriers de poule imposés** pour 8 équipes (2 poules de 4) ou 12 équipes (3 poules de 4), avec l'équipe qui tient la table à chaque ronde. Pour un autre effectif, rien n'est généré : les équipes se saisissent à la main. L'affectation aux poules se fait dans l'ordre de création des équipes.
- **Pas de revanche** au premier tour du tableau : si les équipes classées 5 et 6, ou 7 et 8, tombent contre une équipe déjà rencontrée en poule, leurs places sont échangées.
- **Saisie sur tablette** : l'écran d'arène s'ouvre à l'adresse du serveur suivie de `/equipe1` (arène 1), la tablette de l'arbitre à `/equipe1/arbitre`. Le compteur de touches fait passer seul au relais suivant ; la tablette propose aussi les cartons E et le minuteur de 3 minutes.

## Créer une compétition par équipes

À la création de l'épreuve, cochez **Compétition par équipes**. Les réglages suivants apparaissent :

- **Titulaires par équipe** (de 1 à 10) ;
- **Réservistes par équipe** (de 0 à 5) ;
- pour le Sabre Laser seulement : **Cible Sabre Laser** (« Touches (comme les autres armes) » ou « Points de zone cumulés (A/B/C) ») et **Format de rencontre** (« Relais FIE classique (cible cumulée) » ou « Arène équipe (assauts 5 touches/3min, règlement ASL-FFE) »).

## Étapes d'utilisation

Dans une compétition par équipes, la barre des phases devient **Appel, Équipes, Poule équipes, Tableau équipes, Classement équipes**. Les phases individuelles de poules et de tableau n'apparaissent pas. Chaque phase propose **Exporter PDF**.

1. **Équipes.** Après l'Appel, **Composer les équipes** ouvre la phase Équipes. Saisissez le nom et le club, puis **+ Créer**. Affectez chaque tireur à une position de titulaire, ou comme réserviste dans la limite choisie. Une équipe complète porte la mention « ✓ Complète ». Le rang d'entrée de l'équipe est décrit dans [Rang d'entrée des équipes](#rang-dentrée-des-équipes).
2. **Poule.** **Générer la poule** crée les rencontres ; toutes les équipes doivent être complètes. Pour saisir, ouvrez une rencontre avec **Scorer** : seul le relais en cours se saisit. Les boutons « + » et « − » comptent les touches à l'écran. Le relais se termine au palier, ou avec **Terminer le relais**, ce qui enregistre son score. Le dernier relais terminé peut être rouvert avec **Rouvrir ce relais pour le corriger**. **Faire entrer le remplaçant** remplace un tireur dans les relais restant à tirer : le remplaçant choisi entre (sinon le premier remplaçant de l'équipe), un seul par équipe et par rencontre. Le tireur remplacé peut revenir une fois dans la rencontre, à la place de son remplaçant : choisir le remplaçant comme tireur sortant. La case **Remplacement définitif (raison médicale)** rend le remplacement définitif, sans retour. **Arène** envoie la rencontre sur une tablette d'arbitre, qui affiche le score cumulé de l'équipe, le palier en cours et le chrono de 3 minutes.
3. **Tableau.** Rien n'est créé à l'ouverture de la phase. Une fois les poules terminées, **Générer le tableau** le tire : les têtes de série suivent le classement de poule coupé par la qualification de la formule, ou le rang d'entrée sans poule. Le placement suit le mode de tirage de la formule ([FORMULES.md](FORMULES.md#tableau-complet)). Au-dessus du bouton, le DT choisit **Tirage par la machine** (graine facultative) ou **Tirage manuel** (un clic par paire). Sans poule, les équipes à rang égal et sans rang sont tirées au sort. Les tours suivants se créent au fil des résultats. **Tirer de nouveau le tableau** le refait tant qu'aucun relais n'y est joué. Sur un tableau tiré, **Rejouer avec cette graine** refait le tirage, relais joués compris après confirmation : les rencontres, relais et cartons du tableau sont effacés, les poules restent intactes. Le rejeu est refusé si une équipe a été retirée ou exclue sur une rencontre du tableau (un retrait en poule ne bloque pas) ; le bouton est alors grisé, avec une infobulle. **Toutes les places** (réglage de la formule, avec la borne « Places tirées jusqu'à ») : après la petite finale, les perdants d'un tour de k rencontres jouent les places k + 1 à 2k dans un tableau de classement de taille k (rang d'entrée, exempts), lui-même suivi des siens. Ces rencontres existent dès que le tour d'origine est fini ; l'écran et le PDF les affichent sous le tableau. En cas d'égalité au dernier relais d'un match de tableau, l'écran demande de désigner le vainqueur (minute avec priorité). Sur la tablette, l'arbitre choisit l'équipe prioritaire ou tire au sort.
4. **Classement.** Classement des équipes : victoires, relais individuels gagnés et perdus, touches cumulées. Il s'exporte en CSV et en PDF. Les places tirées se lisent dans les tableaux de classement ; au-delà de la borne, les équipes se classent par tour atteint puis par rang d'entrée, avec des rangs distincts (FIE o.98.3). Sans « toutes les places », les perdants ex aequo se classent par tour. Dans l'export XML fédéral, chaque tableau forme une suite de tableaux (forme de l'export réel Engarde) ; le tour de poules d'équipes n'y est pas encore.

## Rang d'entrée des équipes

Le rang d'entrée d'une équipe est le rang saisi ou importé. Les rangs saisis passent toujours devant les rangs calculés. À défaut, la formule le calcule selon le réglage **Rang calculé des équipes** (réglage courant de l'éditeur de formule, voir [FORMULES.md](FORMULES.md#le-mode-expert)) :

- **Somme des classements des titulaires** (défaut) : tous les titulaires doivent être classés ;
- **FFE (trois meilleurs numéros de série)** (règlement sportif FFE 9.2.1) : le classement du tireur est son numéro de série FFE, pris tel quel (attribut `Classement` de l'extranet : 1000 + rang national ; 936 à 999 pour le top 64 FIE ou CEE, saisi à la main). Non classé : plus grand numéro des engagés + 1. L'équipe totalise ses trois meilleurs numéros, remplaçants compris. Le plus petit total passe devant. En cas d'égalité : le meilleur numéro, puis le tirage au sort (graine du tableau, sans poule). Il n'y a pas de champ de rang FIE ; les sources sont dans [FORMULES.md](FORMULES.md#rangs-classements-et-numéros-de-série-ffe-fie) ;
- **FIE (rang saisi seulement)** : pas de rang calculé. Sans rang saisi, l'équipe est non classée et tirée au sort.

## Les cartons

- **Cartons individuels** : jaune, rouge et noir, donnés à un tireur pendant un relais avec **Ajouter un carton**, depuis l'écran ou la tablette. On choisit le motif ; la couleur suit l'escalade habituelle selon les cartons déjà reçus dans la rencontre. Pour les armes olympiques, un carton rouge donne une touche à l'adversaire, qui peut ainsi dépasser le palier du relais d'autant.
- **Carton noir** : le tireur est exclu de l'épreuve. Aux armes olympiques, la rencontre est perdue, l'équipe est exclue du classement et ses rencontres de poule ne comptent plus. En Sabre Laser, seul le tireur est retiré ; le remplaçant entre avec **Faire entrer le remplaçant**.
- **Abandon d'une équipe** : si une équipe est incomplète et n'a pas de remplaçant, le bouton « Abandon de » suivi du nom de l'équipe donne la rencontre perdue et retire l'équipe, qui apparaît « N'a pas terminé ».
- **Carton P** (non-combativité) : réservé aux armes olympiques en relais FIE. Il est donné **aux deux équipes** avec le bouton **Carton P**, et monte de rouge P à noir P (FIE t.124, août 2026 : plus de jaune P). Le noir P décide la rencontre : l'écran demande confirmation et rappelle d'enregistrer d'abord le relais en cours.
- **Carton E** (arène Sabre Laser) : retard de désignation. **Désignation tardive** donne le carton suivant dans l'escalade, blanc puis jaune, avec le motif « désignation tardive ». On peut aussi choisir la couleur, à l'écran ou sur la tablette : le carton n'a alors pas de motif. L'escalade compte tous les cartons E de l'équipe dans la rencontre, avec ou sans motif.
- **Annuler ce carton (Directoire technique)** : bouton sur le carton, après confirmation. C'est une décision du Directoire technique, inscrite au journal de l'épreuve. Elle ne se fait pas depuis l'appareil de piste. Si l'option « L'arbitre peut corriger un carton » est cochée (Paramètres → Sabre Laser, épreuves de Sabre Laser seulement), l'arbitre annule aussi le dernier carton à la tablette (appui long, confirmation), jamais un noir ni après la fin de la rencontre.

## Limites connues

- **Score et cartons** : un carton ne modifie jamais le score tout seul. La touche donnée par un carton rouge (ou rouge P) doit être comptée dans le score du relais, sur l'écran, la tablette ou l'appareil de piste.
- **Appareil de piste** : les cartons jaunes et rouges montrés sur l'appareil sont repris avec leur couleur seulement ; le motif se complète à l'écran si besoin.
- **Remplacement** : un seul remplacement par équipe et par rencontre. Le tireur remplacé peut revenir une fois, sauf remplacement définitif.
- **Composition** : elle est figée dès le tirage des poules.
- **Noir P en poule** : à égalité de score, l'équipe gagnante est celle de meilleur rang d'entrée (rang saisi ou importé, sinon rang calculé selon la règle de la formule).

Détail technique et historique : [limites connues de la référence](TEAM_COMPETITIONS_TECHNIQUE.md#limites-connues).
