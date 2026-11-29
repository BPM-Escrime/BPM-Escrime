# Préparer la salle

Guide pour l'organisateur ou le responsable de salle, à suivre la veille ou le matin de la compétition, avant l'arrivée des tireurs. À la fin, une check-list à cocher résume tout.

Ce guide fait le chemin le plus court et renvoie vers les pages détaillées. Une fois la salle prête, gardez [Le jour J : réagir en cas de problème](JOUR_J.md) sous la main.

Prévoyez de la marge : un essai complet (étape 9) prend du temps la première fois, et c'est lui qui évite les mauvaises surprises devant les tireurs.

## 1. Rassembler le matériel

| Matériel | À savoir |
| --- | --- |
| Poste organisateur | Ordinateur où BPM - Escrime est installé, branché sur le secteur. C'est lui qui joue le rôle de serveur pour tout le reste. |
| Routeur ou point d'accès Wi-Fi | Un réseau de salle, avec ou sans Internet : Internet n'est pas nécessaire. Évitez les réseaux invités ou publics, qui isolent souvent les appareils les uns des autres. |
| Tablettes ou téléphones des arbitres | Un par piste, avec un navigateur récent. Prévoyez une tablette de rechange et des chargeurs. |
| Écrans d'arène | Une TV ou un écran avec navigateur par piste, si vous voulez afficher le score. |
| Écran public (facultatif) | Une TV pour le tableau, les poules et le classement. |
| Imprimante | Branchée au poste. Sans imprimante, l'application peut tout enregistrer en PDF. |
| Appareils de piste (facultatif) | Les boîtiers qui comptent les touches (Cyrano, OPP2), avec leur câble ou leur Wi-Fi. |
| Clé USB | Pour copier une sauvegarde de la compétition avant et après la journée. |

Sur le poste, réglez la mise en veille sur « jamais » pendant la compétition : une veille coupe le réseau. Sur chaque tablette, choisissez aussi la durée de veille la plus longue.

## 2. Mettre tout le monde sur le même réseau

Le poste, les tablettes et les écrans doivent être sur le **même réseau** (même Wi-Fi, ou Wi-Fi et câble du même routeur). Une tablette en 4G ou 5G ne peut pas se connecter.

Pour éviter de saisir le mot de passe du Wi-Fi sur chaque tablette, générez un QR code :

1. Ouvrez la compétition.
2. En haut de l'application, cliquez sur **Outils**, puis **QR Code WiFi**.
3. Renseignez le nom du réseau, le type de sécurité et le mot de passe, puis **Générer le QR Code**.
4. Affichez-le à l'écran ou imprimez-le. Les arbitres le scannent avec l'appareil photo de leur tablette.

![Générateur de QR code Wi-Fi](screenshots/32-qr-wifi.png)

Le détail du formulaire est dans [Connecter les tablettes au Wi-Fi par QR code](../REMOTE_SCORE_GUIDE.md#connecter-les-tablettes-au-wi-fi-par-qr-code).

Si le poste est branché sur plusieurs réseaux (câble du bureau et Wi-Fi de la salle, par exemple), vous choisirez le bon à l'étape suivante.

## 3. Démarrer la saisie distante

La saisie distante transforme le poste en petit serveur : les tablettes et les écrans s'y connectent avec leur navigateur.

1. Ouvrez la compétition, puis l'onglet **Saisie distante**.
2. Dans le cadre **Pistes**, choisissez la **Piste de départ** et la **Piste de fin**, puis cliquez sur **Sauvegarder**.
3. Dans le cadre **Réseau**, choisissez la carte réseau du Wi-Fi de la salle. Gardez le port proposé, sauf s'il est déjà pris.
4. Gardez **Activer HTTPS (connexion chiffrée)** coché (voir l'étape 4).
5. Cliquez sur **Démarrer la saisie distante**.

Sous Windows, acceptez l'invite du pare-feu quand elle apparaît. Si elle n'est pas apparue, ou si les tablettes n'arrivent pas à se connecter plus tard, utilisez **Vérifier le pare-feu Windows** (en mode Expert, voir étape 4). Les autres systèmes sont traités dans [Une tablette ou un écran n'arrive pas à se connecter](../TROUBLESHOOTING.md#une-tablette-ou-un-écran-narrive-pas-à-se-connecter).

Pour modifier plus tard l'interface, le port, HTTPS ou le nombre de pistes sans perdre la session, utilisez le bouton **Recharger**.

## 4. HTTPS et l'avertissement de certificat

Avec HTTPS, les mots de passe et les sessions sont chiffrés sur le Wi-Fi. Gardez-le coché.

Le certificat est créé par votre poste, pas par un organisme extérieur. À la première connexion, le navigateur de chaque tablette affiche donc un avertissement (« connexion non privée » ou équivalent). C'est normal. Pour accepter en toute confiance :

1. Sur le poste, passez en mode **Expert** (onglets **Basique** et **Expert** en haut de l'onglet Saisie distante). L'adresse du serveur et l'**Empreinte cert. SHA-256** s'affichent.
2. Sur la tablette, ouvrez le détail de l'avertissement et repérez l'empreinte SHA-256 du certificat.
3. Si les deux empreintes sont identiques, acceptez l'exception (**Continuer** ou **Accéder au site**, selon le navigateur). Si elles diffèrent, ne continuez pas.

L'avertissement ne revient pas tant que le certificat du poste reste le même. La vérification se fait donc une seule fois par tablette, de préférence la veille. Détails : [Sécurité de la saisie distante](SECURITE_SAISIE_DISTANTE.md).

## 5. Mots de passe des pistes

Un mot de passe empêche un tireur ou un spectateur d'ouvrir par curiosité la tablette d'une piste.

1. Dans le cadre **Pistes**, saisissez dans la case **MDP Pistes** un mot de passe commun (8 caractères minimum), puis validez avec le bouton en forme de coche (**Appliquer à toutes les pistes**).
2. Pour une piste précise, utilisez la case **MDP** de la piste, puis **Définir le mot de passe**.
3. Case vide : l'accès est libre.

À savoir :

- Les mots de passe ne sont pas conservés quand l'application est fermée : après un redémarrage du poste, il faut les redéfinir.
- L'accès d'un arbitre reste valable 8 heures, puis le mot de passe est redemandé.
- Notez le mot de passe sur une feuille pour les arbitres. Il n'existe pas de code individuel par arbitre.

## 6. Connecter chaque tablette

Pour chaque piste, le cadre **Pistes** propose l'adresse et un **QR code** pour chaque écran (**Arbitre**, **Affichage**, **Poule**, **Public**).

Le plus simple est de tout imprimer d'un coup :

1. Cliquez sur le bouton **QR Codes** du cadre **Pistes**.
2. Cochez les QR codes voulus (**Arbitres (tablette de saisie)** au minimum).
3. Cliquez sur **Imprimer**, ou sur **Exporter en PDF** si vous n'avez pas d'imprimante.

Sur chaque tablette :

1. Scannez le QR code « Arbitre » de la piste, ou tapez l'adresse dans le navigateur.
2. Acceptez l'avertissement de certificat la première fois (étape 4).
3. Saisissez le mot de passe de la piste.
4. Vérifiez que la liste des matchs de la piste s'affiche.

![Liste des matchs d'une piste sur la tablette](screenshots/28-tablette-matchs.png)

Collez ou notez le numéro de piste sur chaque tablette. Une tablette est liée à une piste par son adresse, pas à un arbitre.

Dans le cadre **Écrans connectés**, vérifiez que chaque tablette apparaît. Le bouton **Identifier** fait clignoter l'écran concerné pour le reconnaître, et le niveau de batterie est affiché quand le navigateur de la tablette le permet.

Pour comprendre l'écran de l'arbitre : [Interface d'arbitrage](ARBITRAGE.md).

## 7. Ouvrir les écrans d'arène et l'affichage public

Sur chaque TV ou écran :

1. Ouvrez le navigateur et scannez le QR code **Affichage** de la piste, ou tapez l'adresse de la piste (elle se termine par `/arene1`, `/arene2`, etc.).
2. Acceptez l'avertissement de certificat la première fois.
3. L'écran affiche le score, le chrono et les cartons du match en cours de la piste.

![Écran d'arène pendant un match](screenshots/29-ecran-arene.png)

Pour l'affichage public (tableau, poules, classement) : dans le cadre **Kiosk (affichage public)**, scannez le QR code ou ouvrez l'adresse se terminant par `/kiosk`. Ajoutez `?display=1` à la fin de l'adresse pour masquer les menus et les réglages sur un écran de salle.

Si vous ne savez pas encore quelle TV ira sur quelle piste, ouvrez l'adresse d'attente (`/lobby`) sur chaque TV, puis affectez-les depuis le poste avec la télécommande TV (**Outils**, **Télécommande TV**) : [Télécommande TV](TELECOMMANDE_TV.md).

## 8. Brancher les appareils de piste

Cette étape est facultative : sans appareil, l'arbitre saisit tout sur la tablette.

Avec des appareils de piste :

1. Déclarez-les une seule fois sur la salle (**Paramètres**, **Salles et pistes**).
2. Démarrez le pilote correspondant (bouton **Appareils** de la salle, cadre **Pilotes des appareils**, **Démarrer**). Cochez **Démarrer avec la saisie distante** pour ne plus y penser.
3. Vérifiez dans l'onglet **Saisie distante** que la carte **Appareils de piste** montre une liaison verte pour chaque piste.

Le pas à pas, les ports à ouvrir et les trois modes d'une piste sont dans [Brancher un appareil de piste](APPAREILS_DE_PISTE.md). Si une salle est partagée entre plusieurs épreuves, voir aussi [Journée multi-épreuves](JOURNEE_MULTI_EPREUVES.md).

## 9. Faire un essai complet avant l'arrivée des tireurs

Ne testez pas sur la vraie compétition : un score saisi pour essayer y resterait. Utilisez le **mode entraînement**, qui est indépendant de vos compétitions.

1. En haut de l'application, cliquez sur **Entraînement**.
2. Dans la fenêtre **Mode Entraînement**, choisissez l'arme, le nombre de pistes et la bonne **Interface réseau**, puis cliquez sur **Lancer**.
3. Le panneau d'entraînement affiche les adresses et les QR codes des pistes. Ouvrez-les sur une tablette (arbitre) et sur une TV (affichage).
4. Jouez un match test de bout en bout sur la tablette : **Démarrer**, quelques touches, un carton, **Terminer**, **Confirmer**.
5. Vérifiez que l'écran d'arène a suivi le score, le chrono et le carton en direct.
6. Si vous avez un appareil de piste, faites la même chose depuis l'appareil.
7. Coupez le Wi-Fi de la tablette quelques secondes, marquez une touche, puis rallumez-le. L'indicateur de la tablette affiche **Hors ligne – N en attente**, puis disparaît quand tout est envoyé, avec le message « N action(s) synchronisée(s) ».
8. Imprimez une page (par exemple les QR codes des pistes). Sans imprimante, vérifiez que l'enregistrement en PDF fonctionne.
9. Cliquez sur **Arrêter l'entraînement**.

Le serveur d'entraînement utilise une adresse propre. Si le navigateur d'une tablette réaffiche l'avertissement de certificat, acceptez-le de nouveau.

Les situations rencontrées pendant l'essai (tablette qui ne se connecte pas, écran figé, appareil de piste muet) sont traitées dans [Dépannage](../TROUBLESHOOTING.md).

## Check-list récapitulative

Matériel

- [ ] Poste organisateur branché sur le secteur, veille désactivée
- [ ] Routeur ou point d'accès Wi-Fi allumé, réseau de salle identifié
- [ ] Tablettes chargées, chargeurs et tablette de rechange prêts
- [ ] Écrans d'arène et écran public installés
- [ ] Imprimante branchée et testée (ou PDF vérifié)
- [ ] Clé USB prête pour la sauvegarde

Réseau et serveur

- [ ] Poste, tablettes et écrans sur le même réseau
- [ ] QR code Wi-Fi généré, imprimé ou affiché
- [ ] Nombre de pistes réglé, bonne carte réseau choisie
- [ ] Saisie distante démarrée, HTTPS coché
- [ ] Pare-feu du poste autorise le port du serveur
- [ ] Certificat accepté sur chaque tablette après comparaison de l'empreinte

Pistes

- [ ] Mots de passe des pistes définis et notés
- [ ] QR codes des pistes imprimés (ou exportés en PDF)
- [ ] Chaque tablette ouvre la liste des matchs de sa piste
- [ ] Chaque tablette apparaît dans **Écrans connectés**
- [ ] Chaque écran d'arène affiche sa piste
- [ ] Affichage public ouvert (si prévu)
- [ ] Appareils de piste en liaison verte (si prévus)

Essai

- [ ] Match test joué dans le mode entraînement, de la tablette à l'écran d'arène
- [ ] Coupure Wi-Fi testée : actions mises en attente puis synchronisées
- [ ] Impression ou PDF testé
- [ ] Mode entraînement arrêté

Avant l'ouverture

- [ ] Sauvegarde de la compétition copiée sur la clé USB (menu **Fichier**, **Enregistrer sous…**)
- [ ] Pas de mise à jour de l'application le jour même
- [ ] [Le jour J : réagir en cas de problème](JOUR_J.md) imprimé ou ouvert sur un second écran
