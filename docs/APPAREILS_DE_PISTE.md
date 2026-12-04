# Brancher un appareil de piste

Guide pour l'organisateur ou le responsable de salle. Pour le détail des protocoles, voir la référence technique : [Cyrano](CYRANO.md) et [OPP2](OPP2.md).

## À quoi ça sert

Un appareil de piste est le boîtier posé au bord de la piste : il affiche le score, gère le chrono et reçoit les touches. Une fois relié à BPM - Escrime :

- le logiciel envoie à l'appareil les noms, l'arme et le match en cours ;
- le score, les cartons et la fin de match saisis sur l'appareil arrivent directement dans la feuille de match, sans ressaisie sur la tablette ;
- l'arbitre peut rappeler le match précédent pour le corriger.

Deux familles d'appareils sont prises en charge, en même temps si besoin :

- **Cyrano** (EFP1 et EFP1.1), notamment les Saint-George SG31 et SG32 ;
- **OPP2** (protocole ouvert OpenPiste, appareils connectés en MQTT).

Une même piste ne peut pas avoir à la fois un appareil Cyrano et un appareil OPP2.

L'appareil reste facultatif : sans lui, l'arbitre saisit tout sur la tablette.

## Avant de commencer

1. Branchez le poste BPM - Escrime et les appareils sur le **même réseau local** (Ethernet ou Wi-Fi de la salle). Internet n'est pas nécessaire.
2. Relevez l'adresse IP de chaque appareil (Cyrano) ou son identifiant (OPP2). Sur un Saint-George SG32, l'adresse est fixe : `192.168.1.` suivi de 100 plus le numéro de piste (piste 3 : `192.168.1.103`).
3. Vérifiez que le poste est dans le même sous-réseau que les appareils (par exemple `192.168.1.x` pour des Saint-George) et que son adresse n'est pas dans la plage 101 à 112 réservée aux appareils.
4. Autorisez BPM - Escrime dans le pare-feu :
   - Cyrano : port **UDP 50100**, en entrée ;
   - OPP2 : port **TCP 1883** (port MQTT du logiciel, modifiable).
   - Windows : acceptez l'invite du pare-feu au premier lancement. macOS : Réglages Système, Réseau, Coupe-feu, autoriser BPM - Escrime. Linux : par exemple `sudo ufw allow 50100/udp`.

## Déclarer les appareils sur la salle

Les appareils se déclarent une seule fois, sur la salle. Toutes les épreuves et toutes les journées qui utilisent cette salle les reprennent, sans nouvelle saisie.

1. Ouvrez **Paramètres**, puis **Salles et pistes**.
2. Créez la salle si elle n'existe pas (**Ajouter une salle**, avec son nombre de pistes), ou cliquez sur **Modifier** à côté d'une salle existante.
3. Ouvrez la rubrique **Libellés et appareils des pistes**. Pour chaque piste, choisissez le protocole (**Cyrano**, **OPP2** ou **Sans appareil**), puis :
   - Cyrano : l'**adresse IP**, le **port** et la **version** du protocole (laissez **Auto** si vous ne savez pas) ;
   - OPP2 : l'**identifiant OPP2** (par défaut, le numéro de la piste).
4. Choisissez le **mode** de la piste (voir plus bas), puis **Enregistrer**.

Pour une salle équipée de nombreux appareils, utilisez plutôt la déclaration en masse :

1. Dans la liste des salles, cliquez sur **Appareils** à côté de la salle. Un panneau de pilotage s'ouvre.
2. Dans **Déclaration en masse**, indiquez la **Première piste**, le **Nombre de pistes**, le **Protocole** et l'**IP de la première piste** (elle est incrémentée piste après piste).
3. Pour des Saint-George, choisissez le **Profil constructeur** « Saint-George SG31 / SG32 » : adresses et réglages sont préremplis.
4. Cliquez sur **Ajouter en lot**.

Les boutons **Exporter les appareils** et **Importer des appareils** permettent de copier la déclaration d'une salle vers un autre poste. L'import vérifie tout le fichier : une seule ligne invalide et rien n'est écrit.

![Salle et appareils](screenshots/25-salle-appareils.png)

## Démarrer le pilote

Les déclarations ne suffisent pas : le poste doit écouter le réseau.

1. Dans **Paramètres**, **Salles et pistes**, cliquez sur **Appareils** à côté de la salle.
2. Dans le cadre **Pilotes des appareils**, cliquez sur **Démarrer** pour Cyrano (port UDP 50100 par défaut) et pour OPP2 (**Port MQTT**) si vous avez des appareils des deux familles.
3. Si le poste a plusieurs cartes réseau, choisissez la bonne dans **Interface d'écoute** (sinon laissez **Toutes les interfaces**).
4. Pour ne pas y penser à chaque épreuve, cochez **Démarrer avec la saisie distante** : les pilotes se lancent d'eux-mêmes quand vous démarrez la saisie distante.

Pour les Saint-George, laissez le réglage **HELLO** sur **Selon l'appareil**. Un envoi de HELLO bloque le chrono d'un SG32 jusqu'à son redémarrage.

## Les trois modes d'une piste

| Mode | Ce que fait l'appareil | Quand l'utiliser |
| --- | --- | --- |
| **Maître** (par défaut) | Il fait foi : son score, ses cartons et sa fin de match sont repris par le logiciel | Cas normal, appareil en état de marche |
| **Afficheur** | Il affiche les noms et le score envoyés par le logiciel, mais ce qu'il saisit est ignoré | L'appareil sert de simple écran ; sabre laser et armes personnalisées (toujours en afficheur) |
| **Manuel** | Le logiciel ne lui envoie rien et ignore ce qu'il envoie | Appareil en panne, absent ou débranché : l'arbitre saisit sur la tablette |

En mode maître et appareil en ligne, la tablette de l'arbitre refuse d'ajouter des points ou des cartons (un message l'explique), puisque c'est l'appareil qui compte. Elle permet encore de retirer un point ou un carton pour corriger. En mode afficheur ou manuel, ou si l'appareil est hors ligne, la saisie sur la tablette est libre.

Si un appareil devient muet, la piste bascule d'elle-même en manuel. Quand il revient, le match en cours lui est renvoyé.

### Passer une piste en manuel pour une épreuve

Si une seule épreuve doit se passer de l'appareil (les autres épreuves de la salle continuent de l'utiliser) :

1. Ouvrez l'épreuve, puis **Saisie distante**.
2. Dans le bloc **Pistes**, repérez la carte **Appareils de piste**.
3. Cochez **Manuel** sur la ligne de la piste concernée.

Décochez la case pour rendre la piste à l'appareil.

![Appareils de piste dans la saisie distante](screenshots/17-appareils-piste.png)

## Vérifier que ça marche

Dans **Saisie distante**, bloc **Pistes**, la carte **Appareils de piste** liste uniquement les pistes de l'épreuve, avec le protocole, l'adresse, le mode et l'état de la liaison.

| Icône de la colonne État | Signification |
| --- | --- |
| Verte (signal Wi-Fi) | L'appareil répond depuis moins de 20 secondes |
| Orange (point d'exclamation) | Pas de nouvelle depuis 20 à 40 secondes |
| Rouge (signal barré) | Pas de nouvelle depuis plus de 40 secondes |
| Grise (cercle vide) | Aucune trame reçue depuis la déclaration : jamais vu |

Pour un test sans match, ouvrez le panneau **Appareils** de la salle (Paramètres, Salles et pistes) : la colonne **Liaison** indique **En ligne**, **Incertain**, **Hors ligne**, **Jamais vu** ou **Pilote arrêté**.

Vous pouvez aussi envoyer un affichage à toutes les pistes sans lancer d'épreuve :

1. Dans le panneau **Appareils**, cochez les pistes voulues.
2. Choisissez l'**Arme** et saisissez des noms (**Nom à gauche**, **Nom à droite**), ou cliquez sur **Remettre à blanc**.
3. Cliquez sur **Envoyer à la sélection**.
4. Au bout de 8 secondes, la colonne **Dernier envoi** indique **Reçu**, **Refusé** (l'appareil est en plein combat), **Affichage différent** ou **Sans réponse**.

Une piste occupée par une épreuve en cours est refusée, sauf si l'épreuve l'a passée en manuel.

![Pilotage de la salle](screenshots/26-pilotage-salle.png)

### Modifier ou retirer l'appareil d'une piste

Chaque ligne du panneau **Appareils** se termine par deux boutons :

- **Modifier la piste** (crayon) : libellé, protocole, adresse IP, port et version (Cyrano) ou identifiant OPP2, et mode s'affichent sous la ligne. Corrigez, puis **Enregistrer** : seule cette piste change. Une piste sans appareil se déclare de la même façon.
- **Retirer** (corbeille) : après confirmation, l'appareil est retiré et la piste repasse en saisie sur tablette.

![Modifier l'appareil d'une piste](screenshots/35-salle-piste-modifier.png)

## Ce que fait l'appareil pendant le match

Pour que les scores de l'appareil soient enregistrés, la **saisie distante** de l'épreuve doit être démarrée (**Démarrer la saisie distante**). Sans cela, l'état des appareils s'affiche mais aucun score n'est pris en compte.

- **Chargement du match** : le logiciel envoie à l'appareil les noms, l'arme, la poule ou le tableau et le numéro du match. Le match suivant est chargé à la demande de l'arbitre (touche NEXT de l'appareil) ou quand le match précédent est terminé ; un match non terminé n'est jamais abandonné en silence.
- **Pendant le combat** : score, cartons et chrono de l'appareil sont repris en direct, et l'écran d'arène et la tablette les suivent.
- **Fin de match** : l'arbitre valide sur l'appareil. Le logiciel contrôle la fin (score, égalité, priorité) puis acquitte. Si la fin n'est pas valide, l'appareil la refuse (égalité sans priorité, par exemple) : l'arbitre corrige puis valide à nouveau. Abandon et exclusion sont aussi repris.
- **Correction avec PREV** : la touche PREVIOUS de l'appareil rappelle le dernier match terminé de la piste, avec ses scores et ses cartons, pendant **3 minutes** après sa fin. Après correction, une nouvelle validation l'enregistre de nouveau. Le bouton **Match précédent** de la tablette fait la même chose. Au-delà de 3 minutes ou pendant un combat, le rappel est refusé.
- **Correction depuis la tablette** : un score corrigé sur la tablette est renvoyé à l'appareil. Si l'appareil ne se met pas à jour pendant le combat, corrigez directement sur l'appareil.
- **Cartons** : jaunes, rouges, noirs et cartons P donnés sur l'appareil apparaissent dans la feuille de match.

### Secours à la disposition de l'organisateur

Dans la ligne d'une piste de la carte **Appareils de piste**, les boutons de la colonne **Secours** dépannent sans toucher à l'appareil :

| Bouton | Quand l'utiliser |
| --- | --- |
| **ACK** | L'appareil reste bloqué en attente d'acquittement après une fin de match |
| **NEXT** | Charger le match suivant à la place de la touche de l'appareil |
| **PREV** | Rappeler le match précédent à la place de la touche de l'appareil |
| **Resynchroniser** | L'appareil affiche autre chose que le match de la piste : le logiciel oublie son état et lui renvoie le bon match |

## Dépannage courant

| Symptôme | À vérifier |
| --- | --- |
| Piste « jamais vue » ou « hors ligne » | Pilote démarré (**Pilotes des appareils**) ; poste et appareil sur le même réseau ; adresse IP déclarée identique à celle de l'appareil ; pare-feu ouvert en entrée (UDP 50100 ou port MQTT) ; bonne **Interface d'écoute** |
| Colonne **Liaison** : **Pilote arrêté** | Cliquer sur **Démarrer** dans **Pilotes des appareils** |
| Alerte **BAD MATCH** | L'appareil affiche d'autres tireurs que ceux du match de la piste : ses saisies sont ignorées. Appuyer sur NEXT sur l'appareil, ou cliquer sur **Resynchroniser** |
| Le chrono d'un Saint-George ne démarre plus | Réglage **HELLO** sur **Selon l'appareil** ; redémarrer l'appareil, puis redéclarer la salle avec le profil « Saint-George SG31 / SG32 » si elle date d'une ancienne version |
| Les scores de l'appareil n'arrivent pas | Saisie distante démarrée ; piste en mode **Maître** et non cochée **Manuel** ; piste de l'appareil identique à la piste de l'arène |
| La tablette refuse d'ajouter un point ou un carton | Normal en mode maître avec l'appareil en ligne : saisir sur l'appareil, ou passer la piste en **Manuel** |
| Fin de match refusée (l'appareil revient en halte) | Score incohérent (égalité sans priorité, par exemple) : corriger puis valider à nouveau |
| Un appareil émet mais n'apparaît pas | Les trames d'une adresse non déclarée sont ignorées : déclarer l'adresse exacte de l'appareil |

Pour comprendre une anomalie, le **Journal des trames** (cadre **Pilotes des appareils**) montre les échanges entre le logiciel et les appareils. **Exporter le journal** produit un fichier texte à joindre à une demande d'aide.

## S'entraîner sans matériel

Il existe un simulateur d'appareil et une télécommande web, mais ils se lancent en ligne de commande et s'adressent aux développeurs : voir la section « Simulateur d'appareil » de la [référence Cyrano](CYRANO.md) et la section « Simulateur et télécommande web » de la [référence OPP2](OPP2.md).
