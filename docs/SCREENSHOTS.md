# Captures d'écran

Aperçu des principaux écrans et menus de BPM - Escrime, sur une compétition de démonstration (épée senior, 18 tireurs, 3 poules, tableau de 32), une journée à deux épreuves et un club de démonstration. Les captures 27 à 31 sont des pages web servies par la saisie distante (HTTPS, sans mot de passe), photographiées avec un navigateur Chromium à côté de l'application.

> Captures générées automatiquement : `npm run build && npm run docs:screenshots` (sous Linux sans écran : `xvfb-run -a npm run docs:screenshots`). Script : [`scripts/capture-screenshots.js`](../scripts/capture-screenshots.js).

## Sommaire

1. [Accueil](#accueil)
2. [Nouvelle compétition](#nouvelle-compétition)
3. [Liste des compétitions](#liste-des-compétitions)
4. [Appel (pointage)](#appel-pointage)
5. [Préparation des poules](#préparation-des-poules)
6. [Poules](#poules)
7. [Classement après poules](#classement-après-poules)
8. [Tableau](#tableau)
9. [Résultats](#résultats)
10. [Saisie distante](#saisie-distante)
11. [Historique des scores](#historique-des-scores)
12. [Menu Actions de la compétition](#menu-actions-de-la-compétition)
13. [Menu Outils](#menu-outils)
14. [Paramètres](#paramètres)
15. [Mode Entraînement](#mode-entraînement)
16. [Palette de commandes](#palette-de-commandes)
17. [Appareils de piste (saisie distante)](#appareils-de-piste-saisie-distante)
18. [Tableau de bord analytique](#tableau-de-bord-analytique)
19. [Salles et pistes](#salles-et-pistes)
20. [Paramètres Système (agent IA, sauvegardes)](#paramètres-système-agent-ia-sauvegardes)
21. [Journée multi-épreuves](#journée-multi-épreuves)
22. [Mode Club : membres](#mode-club--membres)
23. [Mode Club : séance](#mode-club--séance)
24. [Mode Club : statistiques](#mode-club--statistiques)
25. [Appareils d'une salle (déclaration en masse)](#appareils-dune-salle-déclaration-en-masse)
26. [Pilotage de la salle](#pilotage-de-la-salle)
27. [Tablette d'arbitre : match](#tablette-darbitre--match)
28. [Tablette d'arbitre : liste des matchs](#tablette-darbitre--liste-des-matchs)
29. [Écran d'arène](#écran-darène)
30. [Accueil des écrans (lobby)](#accueil-des-écrans-lobby)
31. [Résultats publics (téléphone)](#résultats-publics-téléphone)
32. [QR code Wi-Fi](#qr-code-wi-fi)
33. [Centre d'export](#centre-dexport)
34. [Mode Client-Serveur](#mode-client-serveur)
35. [Compétition dans sa propre fenêtre (plusieurs écrans)](#compétition-dans-sa-propre-fenêtre-plusieurs-écrans)

## Accueil

Premier lancement : étapes clés, **Nouvelle compétition** ou **Ouvrir…** un fichier existant.

![Accueil](screenshots/01-accueil.png)

## Nouvelle compétition

Départ depuis les fichiers de la fédération, titre, date, horaires (appel, scratch, début), arme, genre, catégorie, lieu, couleur, formule ; case **Compétition par équipes**.

![Nouvelle compétition](screenshots/02-nouvelle-competition.png)

## Liste des compétitions

Onglet **Général** : une carte par compétition (arme en couleur, catégorie, lieu, horaires, phase en cours sur une échelle de gris, nombre de tireurs), export `.bpm`. Tris par date, par **heure de début** ou par nom.

![Liste des compétitions](screenshots/03-competitions.png)

## Appel (pointage)

Phase **Appel** : liste des tireurs, pointage individuel ou **Tout pointer**, import / export, colonnes configurables.

![Appel](screenshots/04-appel.png)

## Préparation des poules

Phase **Préparation** : nombre de poules, taille, critères de séparation (club, région, nation), glisser-déposer entre poules, arbitre prévu par poule et **Proposer les arbitres**.

![Préparation des poules](screenshots/05-preparation.png)

## Poules

Phase **Poules** : feuilles de poule avec saisie des scores, impression, export PDF, arbitres.

![Poules](screenshots/06-poules.png)

## Classement après poules

Phase **Classement** : V, M, V/M, TD, TR, indice ; export CSV / PDF ; **Passer au tableau**.

![Classement après poules](screenshots/07-classement.png)

## Tableau

Phase **Tableau** : élimination directe, petite finale, code court de chaque match et recherche par code, avancement de chaque tour, vues tableau / pyramide, menu **Options**.

![Tableau](screenshots/08-tableau.png)

## Résultats

Phase **Résultats** : podium et classement final.

![Résultats](screenshots/09-resultats.png)

## Saisie distante

Bouton **Saisie distante / Piste** du bandeau de la compétition : serveur démarré, volets **Basique** / **Expert**, pistes (intervalle, plan, mots de passe), kiosque, thème global, écrans connectés. Voir [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md).

![Saisie distante](screenshots/10-saisie-distante.png)

## Historique des scores

Phase **Historique** : journal horodaté de chaque modification de score, filtres, export CSV / JSON.

![Historique des scores](screenshots/11-historique.png)

## Menu Actions de la compétition

Bouton **Actions ▾** de l'en-tête, en groupes : **Épreuve** (informations générales, formule, arbitrage : fenêtre des propriétés), **Écrans** (présentation, kiosque, kiosque public), **Partage et export** (partager, exporter, publication GREG automatique), **Analyse** (comparaisons, tableau de bord analytique).

![Menu Actions](screenshots/12-menu-actions.png)

## Menu Outils

Barre supérieure : **QR Code WiFi** ([guide de saisie distante](REMOTE_SCORE_GUIDE.md#connecter-les-tablettes-au-wi-fi-par-qr-code)), **Télécommande TV** ([TELECOMMANDE_TV.md](TELECOMMANDE_TV.md)).

![Menu Outils](screenshots/13-menu-outils.png)

## Paramètres

Sections Affichage (langue, thème, taille du texte, vision des couleurs et contraste, densité), Saisie des scores, Documents & PDF, Arbitrage, Notifications, Confidentialité (RGPD), Salles et pistes, Système ; recherche dans les paramètres.

![Paramètres](screenshots/14-parametres.png)

## Mode Entraînement

Arme, nombre de pistes, durée du combat, interface réseau.

![Mode Entraînement](screenshots/15-entrainement.png)

## Palette de commandes

`Ctrl+K` : recherche de compétitions et d'actions, navigation entre phases (`Ctrl+1…8`). Voir [COMMANDES.md](COMMANDES.md).

![Palette de commandes](screenshots/16-palette-commandes.png)

## Appareils de piste (saisie distante)

Saisie distante, bloc **Pistes**, dès qu'un pilote tourne : salle de l'épreuve, appareils Cyrano et OPP2 des pistes de l'épreuve (lecture seule), liaison de chaque piste, case **Manuel** qui passe une piste en saisie sur tablette pour cette épreuve, secours. Pilotes et journal des trames : Paramètres → Salles et pistes. Voir [CYRANO.md](CYRANO.md).

![Appareils de piste](screenshots/17-appareils-piste.png)

## Tableau de bord analytique

Menu **Actions ▾** → **Analyse** : performances, statistiques, graphiques, organisation (retards), arbitres, journal ; **Rapport PDF** post-tournoi. Le bouton **Planning** des onglets Poules et Tableau ouvre directement ce tableau de bord sur l'onglet **Organisation** (fin estimée, pause entre poules et tableau, écart au planning).

![Tableau de bord analytique](screenshots/18-analytics.png)

## Salles et pistes

Paramètres → **Salles et pistes** : salles du poste et leurs pistes, réutilisées par les journées, les arènes et les appareils de piste. Chaque piste déclare son appareil une fois (Cyrano : adresse, port, version ; OPP2 : identifiant MQTT ; mode), repris par toutes les épreuves de la salle. Les pistes se saisissent dans une grille à colonnes (piste, libellé, protocole, adresse, port, version, mode). Voir [Brancher un appareil de piste](APPAREILS_DE_PISTE.md).

![Salles et pistes](screenshots/19-salles-pistes.png)

## Paramètres Système (agent IA, sauvegardes)

Paramètres → **Système** : canal de mise à jour, proxy, **Agent IA (MCP)** local et désactivé par défaut ([MCP.md](MCP.md)), dossier des sauvegardes, export / import des paramètres, **Mode développeur** (décoché par défaut : remplissage automatique des scores en poule et au tableau, bouton **Match précédent** de la tablette d'arbitre ; démonstration, tests et formation).

![Paramètres Système](screenshots/20-parametres-systeme.png)

## Journée multi-épreuves

Accueil → **Journées** : épreuves d'une même salle regroupées, pistes de la salle, arbitres saisis une fois et reportés selon leur arme. Voir [JOURNEE_MULTI_EPREUVES.md](JOURNEE_MULTI_EPREUVES.md).

![Journée multi-épreuves](screenshots/21-journee-multi-epreuves.png)

Accueil → **Regrouper par journée** (visible dès qu'une journée contient une épreuve affichée) : un groupe par journée, puis « Hors journée » ; le tri s'applique dans chaque groupe.

![Accueil regroupé par journée](screenshots/38-accueil-journees.png)

Accueil regroupé → **Onglet Salle** (ou fenêtre Journées → **Onglet Salle**) : une ligne par épreuve de la journée, phase et avancement, début annoncé, fin estimée par le planificateur de journée, état (rouge « Bloquée » avec son motif, gris « Sans horaire », « Terminée »). Détachable dans sa propre fenêtre.

![Onglet Salle d'une journée](screenshots/39-onglet-salle.png)

Onglet Salle → **Plan** : heures prévues des poules, du tableau et de la finale par épreuve, alertes du planificateur, une ligne par piste (blocs commencés foncés, à venir clairs, indisponibilités grisées, trait de l'heure actuelle), arbitres nécessaires et disponibles par arme.

![Vue Plan de l'onglet Salle](screenshots/40-salle-plan.png)

Épreuve d'une journée → **Poules**, vue des matchs : heure prévue de chaque match à venir (« ≈ HH:MM »), tirée du plan de la journée et recalée toutes les 30 secondes. Aussi sur les cartes du tableau.

![Heure prévue des matchs d'une poule](screenshots/41-heure-prevue.png)

## Mode Club : membres

Bouton **Club** : espace permanent du club, membres (cartes à code, photo webcam, import / export), maîtres d'armes, séances, statistiques, exercices, inventaire. Voir [MODE_CLUB.md](MODE_CLUB.md).

![Mode Club : membres](screenshots/22-mode-club.png)

## Mode Club : séance

Séance ouverte : scan des cartes, pointage, plan de cours, saisie distante des combats libres, pistes.

![Mode Club : séance](screenshots/23-club-seances.png)

## Mode Club : statistiques

Classement du club par période et par catégorie d'âge, à partir des combats des séances.

![Mode Club : statistiques](screenshots/24-club-statistiques.png)

## Appareils d'une salle (déclaration en masse)

Salles et pistes → bouton **Appareils** d'une salle → **Déclaration en masse** : ajout en lot (première piste, nombre, protocole, profil constructeur, IP de la première piste incrémentée, port, version), export et import JSON des appareils de la salle. Voir [CYRANO.md](CYRANO.md#pilotage-de-la-salle-hors-compétition-2117).

![Appareils d'une salle](screenshots/25-salle-appareils.png)

## Pilotage de la salle

Même panneau, **Pilotage de la salle**, sans compétition ouverte : grille des pistes (protocole, liaison, épreuve qui occupe la piste, dernier envoi et accusé), sélection de plusieurs pistes, envoi en une fois de l'arme, des noms et des nations, remise à blanc. Résultat par piste : envoyé puis **Reçu** quand l'appareil renvoie l'affichage, refusé si la piste est occupée par une épreuve en cours, hors ligne. Voir [CYRANO.md](CYRANO.md#pilotage-de-la-salle-hors-compétition-2117).

![Pilotage de la salle](screenshots/26-pilotage-salle.png)

## Modifier ou retirer l'appareil d'une piste

Même grille, boutons de fin de ligne : **Modifier la piste** (crayon) déplie sous la ligne le libellé, le protocole, l'adresse IP, le port et la version (Cyrano) ou l'identifiant OPP2, et le mode ; **Enregistrer** ne change que cette piste. **Retirer** (corbeille), après confirmation, rend la piste à la saisie sur tablette.

![Modifier l'appareil d'une piste](screenshots/35-salle-piste-modifier.png)

## Tablette d'arbitre : match

Page web servie par la saisie distante (`/arene{N}/arbitre`), ici en épée sur une tablette : tireurs rouge et vert, score (le point s'ajoute au toucher de la case score), cartons P, J et R, chrono, **Reprendre** et **Terminer**, sorties, **Annuler**. Piste en saisie manuelle : la tablette saisit. Voir [ARBITRAGE.md](ARBITRAGE.md).

![Tablette d'arbitre : match](screenshots/27-tablette-arbitre.png)

## Tablette d'arbitre : liste des matchs

Premier écran de la tablette : matchs de la poule affectés à la piste, recherche par tireur, badge **À jouer** ou **En cours**, **Match précédent** (seulement si le **Mode développeur** du poste est coché). Toucher une carte ouvre l'écran de match. Voir [ARBITRAGE.md](ARBITRAGE.md#2-écran--liste-des-matchs-).

![Tablette d'arbitre : liste des matchs](screenshots/28-tablette-matchs.png)

## Écran d'arène

Page `/arene{N}` affichée sur la TV de la piste : noms, score, chrono et cartons du match en cours (capture en 1920×1080). Voir [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md).

![Écran d'arène](screenshots/29-ecran-arene.png)

## Accueil des écrans (lobby)

Page `/lobby` : une TV non encore affectée attend sa piste, puis l'organisateur l'affecte depuis la télécommande TV. Voir [TELECOMMANDE_TV.md](TELECOMMANDE_TV.md).

![Accueil des écrans](screenshots/30-accueil-ecrans.png)

## Résultats publics (téléphone)

Page `/competition/:id/results`, atteinte par le QR code de **Actions ▾**, **Partager** : classement final, tableau, poules, fiche d'un tireur. Voir [APRES_LA_COMPETITION.md](APRES_LA_COMPETITION.md#5-les-résultats-sur-les-téléphones-des-spectateurs).

![Résultats publics](screenshots/31-resultats-publics.png)

## QR code Wi-Fi

Outils → **QR Code WiFi** : nom du réseau, sécurité, mot de passe, réseau masqué ; les tablettes scannent le QR code pour rejoindre le réseau sans saisir le mot de passe. Voir [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md#connecter-les-tablettes-au-wi-fi-par-qr-code).

![QR code Wi-Fi](screenshots/32-qr-wifi.png)

## Centre d'export

**Actions ▾** → **Exporter** : sauvegarde `.bpm`, listes de tireurs, poules, classement (CSV, JSON), résultats finaux, publication GREG et serveur FTP. Voir [APRES_LA_COMPETITION.md](APRES_LA_COMPETITION.md#depuis-le-centre-dexport).

![Centre d'export](screenshots/33-centre-export.png)

## Mode Client-Serveur

Paramètres → **Mode Client-Serveur** : mode serveur (désactivé par défaut, port 8065, HTTPS), adresse à saisir sur le poste client avec l'empreinte du certificat en infobulle, comptes des postes clients valables pour toutes les épreuves. Voir [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md#poste-client-second-ordinateur).

![Mode Client-Serveur](screenshots/34-mode-client-serveur.png)

## Compétition dans sa propre fenêtre (plusieurs écrans)

Icône **Détacher dans une fenêtre** de l'onglet, à gauche de la croix : la compétition s'ouvre seule dans une fenêtre, à poser sur un autre écran. Bandeau du titre et **Rattacher à la fenêtre principale**. Voir [PREMIERE_COMPETITION.md](PREMIERE_COMPETITION.md#une-compétition-dans-sa-propre-fenêtre-plusieurs-écrans).

![Bouton Détacher sur l'onglet](screenshots/36-onglet-detacher.png)

![Compétition dans sa propre fenêtre](screenshots/37-fenetre-detachee.png)
