# BPM - Escrime (Base de Poules et Management) : saisie distante (guide organisateur)

> Avant la compétition : [Préparer la salle](PREPARER_LA_SALLE.md) · pendant la compétition :
> [Le jour J : réagir en cas de problème](JOUR_J.md).

> Côté arbitre : [ARBITRAGE.md](ARBITRAGE.md) · cas pratiques :
> [SCENARIOS_MATCH.md](SCENARIOS_MATCH.md) · sécurité :
> [SECURITE_SAISIE_DISTANTE.md](SECURITE_SAISIE_DISTANTE.md) · écrans de salle :
> [TELECOMMANDE_TV.md](TELECOMMANDE_TV.md).
> Référence technique (API, options en clés internes) :
> [SAISIE_DISTANTE_TECHNIQUE.md](SAISIE_DISTANTE_TECHNIQUE.md).

La saisie distante transforme le poste organisateur en serveur web local. Tablettes
d'arbitrage, écrans d'arène, kiosque, spectateurs et overlays de streaming s'y connectent
avec un simple navigateur.

## Démarrage express

### Organisateur (2 minutes)

1. Poste et tablettes sur le même Wi-Fi (pour connecter les tablettes d'un scan :
   **Outils → QR Code WiFi**, voir [Connecter les tablettes au Wi-Fi par QR code](#connecter-les-tablettes-au-wi-fi-par-qr-code)).
2. Compétition → onglet **Saisie distante**.
3. Régler **Pistes**, garder **Activer HTTPS** coché, **Démarrer la saisie distante**.
4. Optionnel : mot de passe par arène (8 caractères minimum) ou **MDP Pistes** commun.
5. Afficher le **QR code** « Arbitre » de chaque arène, le faire scanner.
6. Sur la TV de chaque arène : ouvrir `/arene{N}` (QR « Affichage piste »).

### Arbitre (30 secondes)

1. Scanner le QR code, accepter le certificat, saisir le mot de passe si demandé.
2. Toucher le match dans la liste.
3. **Démarrer**, puis saisir les touches (**+1 / +3 / +5**) et les cartons (**B J R N** ou **P**).
4. **Terminer**, puis **Confirmer**. Match suivant.

| Geste               | Effet                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tap +1/+3/+5        | Ajoute des points                                                                                                                                        |
| Appui long +1/+3/+5 | Retire des points                                                                                                                                        |
| Appui long carton   | Option « L'arbitre peut corriger un carton » (Paramètres → Arbitrage) : annule le dernier carton après confirmation. Sinon, Directoire technique au poste (entraînement : retire) |
| Tap chrono          | Pause / reprise                                                                                                                                          |
| Appui long chrono   | Remise à zéro                                                                                                                                            |
| Annuler             | Annule la dernière action (jusqu'à 10)                                                                                                                   |
| ⇄                   | Inverse rouge/vert                                                                                                                                       |
| 📣                  | Appel DT (appui long = annuler)                                                                                                                          |

![Tablette d'arbitre pendant un match](screenshots/27-tablette-arbitre.png)

Détails : [ARBITRAGE.md](ARBITRAGE.md) · cas concrets :
[SCENARIOS_MATCH.md](SCENARIOS_MATCH.md).

### Adresses des pages

```
https://<IP>:8066/arene1/arbitre   tablette arbitre, arène 1
https://<IP>:8066/arene1           écran d'arène 1
https://<IP>:8066/arene1/public    spectateurs
https://<IP>:8066/arene1/poule     feuille de poule + signatures
https://<IP>:8066/kiosk            affichage public général
https://<IP>:8066/appel            pointage
https://<IP>:8066/tireur/<id>      suivi personnel d'un tireur (QR imprimable)
```

QR imprimables (bouton **QR Codes** de l'onglet Saisie distante) : arbitres, ordre des
matchs, et **tireurs** : chaque tireur scanne son QR et suit son prochain match, sa piste et
ses résultats.

## 1. Prérequis

- Poste organisateur et appareils sur le **même réseau** (Wi-Fi ou Ethernet). Internet
  inutile.
- Port **8066** (ou celui choisi) autorisé dans le pare-feu du poste. Sous Windows, le
  panneau Saisie distante propose un diagnostic du pare-feu.
- Navigateurs récents (Chrome/Edge, Safari iPadOS, Firefox).
- Astuce : **Outils → QR Code WiFi** pour connecter les tablettes au réseau.

## 2. Démarrage

1. Ouvrir la compétition, onglet **Saisie distante**.
2. Panneau « Saisie distante inactive » :
   - **Pistes** : nombre d'arènes/pistes (modifier puis **Sauvegarder**).
   - **Réseau** : interface (toutes, ou une carte précise) et **port** (1 à 65535, 8066 par
     défaut ; s'il est occupé, le port libre suivant est pris).
   - **Activer HTTPS (connexion chiffrée)**, coché par défaut : un certificat est généré et
     conservé sur le poste. Son empreinte SHA-256 est affichée.
3. **Démarrer la saisie distante**. L'adresse réseau s'affiche (par exemple
   `https://192.168.1.20:8066`).
4. Pour chaque arène : adresse et **QR code** des vues (arène, arbitre, poule, public,
   overlay) et **mot de passe** facultatif (8 caractères minimum, vide = accès libre). Un
   **MDP Pistes** commun peut s'appliquer à toutes les pistes.

> HTTPS : à la première connexion, chaque appareil affiche un avertissement de
> certificat. L'accepter après avoir comparé l'empreinte (voir
> [SECURITE_SAISIE_DISTANTE.md](SECURITE_SAISIE_DISTANTE.md)).

5. **Recharger** (serveur actif, mode expert, en-tête) : applique interface, port, HTTPS et
   pistes en attente **sans arrêter la session** (pistes, matchs, scores et accès des
   arbitres conservés). Les appareils se reconnectent seuls si l'adresse ne change pas ;
   sinon, rescanner les QR codes. Si le nouveau port est occupé, l'ancienne écoute est
   rétablie.

## 3. Pages disponibles

| Adresse                            | Appareil                                                                                                              | Accès                                     |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `/` (redirige vers `/lobby`)       | Écran d'accueil / salle d'attente                                                                                     | libre                                     |
| `/arene{N}`                        | TV de l'arène : score, chrono, cartons, photos, annonces                                                              | libre                                     |
| `/arene{N}/arbitre`                | Tablette d'arbitrage                                                                                                  | mot de passe d'arène                      |
| `/arene{N}/poule`                  | Feuille de poule + signatures                                                                                         | mot de passe d'arène                      |
| `/arene{N}/public`                 | Smartphone spectateur                                                                                                 | libre                                     |
| `/arene{N}/overlay`                | Overlay OBS / vMix (`/overlay-config` pour le configurer)                                                             | libre                                     |
| `/arene{N}/matchs`                 | Ordre des matchs                                                                                                      | libre                                     |
| `/arene{N}/journal`                | Journal du match en cours                                                                                             | libre                                     |
| `/equipe{N}`, `/equipe{N}/arbitre` | Sabre Laser équipe (format arène)                                                                                     | arbitre : mot de passe                    |
| `/kiosk`                           | Affichage public (tableau, poules, classement), configurable                                                          | libre                                     |
| `/poule-ocr`                       | Saisie d'une feuille de poule par photo (reconnaissance de texte)                                                     | avec mot de passe                         |
| `/appel`                           | Pointage tireurs/arbitres ; carte de membre du club (caméra en HTTPS, ou code saisi)                                  | mot de passe d'appel obligatoire          |
| `/formateur`                       | Commentaires des formateurs sur les arbitres                                                                          | mot de passe formateur (option à activer) |
| `/inscription`                     | Pré-inscription tireur                                                                                                | selon ouverture                           |
| `/competition/:id/results`         | Résultats publics : classement final, tableau (finale en haut), poules ; liste des tireurs pour la fiche individuelle | libre                                     |
| `/competition/:id/ecran`           | Écran de projecteur d'une épreuve artistique : prestation en cours ou dernière note publiée, classement publié        | libre                                     |
| `/competition/:id/checkin`         | Pointage autonome du tireur (QR « Partager ») : numéro de licence + date de naissance                                 | libre ; les essais ratés sont limités     |

![Écran d'arène](screenshots/29-ecran-arene.png)

Mode écran de salle : ajouter `?display=1` à l'adresse de `/kiosk`, `/arene{N}/public` ou
`/arene{N}/overlay` masque menu, réglages et bascules (lecture seule).

### Overlay OBS / vMix : paramètres d'URL

Dans OBS : **Sources → + → Navigateur**, adresse `/arene{N}/overlay?…`. Largeur et hauteur de la source
OBS = `w` et `h` de l'adresse. Le configurateur de la saisie distante (volet **Overlay**) et la page
`/overlay-config` génèrent l'adresse ; en HTTPS, OBS refuse le certificat du poste : activer l'affichage
public HTTP (port de saisie + 1000), l'adresse proposée devient alors celle de ce port (en clair, réservée à l'affichage).

| Paramètre    | Effet                                                                                                                                                                                                                            | Saisie distante | `/overlay-config` |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------: | :---------------: |
| `w`, `h`     | Dimensions du bandeau (px)                                                                                                                                                                                                       |       oui       |        oui        |
| `theme`      | `transparent` (défaut), `dark`, `neon`, `light`                                                                                                                                                                                  |       oui       |        oui        |
| `hide`       | `timer`, `cards`, `club`, `phase`, combinables (`hide=club,phase`)                                                                                                                                                               |       oui       |        oui        |
| `scores`     | `outer` (défaut) : scores côté extérieur, `[Score·Nom] \| [Nom·Score]` ; `inner` : côté centre, `[Nom·Score] \| [Score·Nom]`                                                                                                     |       oui       |        oui        |
| `swap=1`     | Inverse gauche et droite (noms, scores, couleurs)                                                                                                                                                                                |       oui       |        oui        |
| `logo`       | URL http(s) d'un logo au-dessus du chrono. Son origine est ajoutée à `img-src` de cette page seule                                                                                                                               |       oui       |        oui        |
| `holdresult` | Secondes d'affichage du résultat avant le match suivant (défaut 5, `0` = aucun délai)                                                                                                                                            |       oui       |        oui        |
| `scale`      | Zoom de 0.5 à 3, mémorisé par le navigateur (`scale=1` pour l'annuler)                                                                                                                                                           |       non       |        non        |
| `arena=N`    | Piste, prioritaire sur celle de l'adresse                                                                                                                                                                                        |       non       |        non        |
| `info`       | Libellé sous le chrono : `phase` (défaut) affiche la phase du match (« Poule 3 », « Tableau de 32 », « Finale »…) et « Piste N » quand elle est inconnue ; `strip` : toujours « Piste N » ; `both` : « Piste 1 · Tableau de 32 » |       non       |        non        |
| `label`      | Texte imposé sous le chrono (80 caractères), prioritaire sur `info`                                                                                                                                                              |       non       |        non        |

Exemple : `/arene1/overlay?w=1920&h=80&hide=club,phase&holdresult=10`.

`hide=phase` masque tout le libellé sous le chrono (phase et numéro de piste). Le serveur transmet la phase
avec le match (`round` : taille du tour du tableau, 2 = finale, 3 = petite finale ; `poolNumber` : n° de poule), y compris sur le port d'affichage HTTP.

Vainqueur : un « V » apparaît à côté de son score une fois la fin du combat validée (arbitre ou appareil de
piste) et le score accepté, jamais avant ni déduit du score. Classes pour le CSS personnalisé d'OBS : `.winner`
sur le panneau du vainqueur, `.has-winner` sur `#overlay-root`.

Données brutes pour une intégration tierce : `GET /api/arenas/arena{N}/obs-json` (identifiant `arena{N}`, pas `arene{N}`),
aussi servi sur le port d'affichage HTTP (sans arbitre, tireurs réduits aux champs d'affichage).

## 4. Options utiles à la saisie distante

### Propriétés de la compétition

Menu **Actions** de l'en-tête de la compétition, groupe **Épreuve** (**Informations générales**, **Arbitrage**) :

| Option                                                      | Effet sur les tablettes                                                                                                                                                             |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Arme de l'épreuve                                           | Sabre Laser : touches +1/+3/+5, cartons B/J/R, mort subite à 10-10, 30 s supplémentaires. Fleuret, épée, sabre : touche +1, carton P (passivité), rouge = +1, 1 min supplémentaire. |
| **Chrono poules (secondes)**, **Chrono tableau (secondes)** | Durée du chrono (180 s par défaut)                                                                                                                                                  |
| **Activer le carton noir**                                  | Affiche les boutons **N** (exclusion). Désactivé par défaut.                                                                                                                        |
| **Activer la gestion des arbitres**                         | Affiche l'arbitre sur l'arène et permet de le changer depuis la tablette                                                                                                            |
| **Signature des combattants sur tablette (tableau)**        | Les deux tireurs signent sur la tablette après chaque match de tableau                                                                                                              |
| **Activer les commentaires des formateurs d'arbitres**      | Ouvre l'espace `/formateur`                                                                                                                                                         |

### Panneau Saisie distante

**Carton avancé** (motifs des cartons et annonces à l'écran), **Photos combattants**,
**thèmes** (global et par écran), logo, fond d'écran, **note d'organisation** affichée sur le
kiosque, minuteur vocal (voix, paliers), webhook de notification.

### Affichage adapté (par appareil)

Paramètres ajoutés à l'adresse d'une page, mémorisés sur l'appareil :

| Paramètre     | Effet                                                                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `?cb=1`       | Mode daltonien : vert → bleu, rouge → orange (tablette, arène, public, kiosque, feuille de poule). `?cb=0` le retire. Bouton 👁 sur la tablette d'arbitre. |
| `?contrast=1` | Contraste projecteur : fond noir, texte blanc. `?contrast=0` le retire.                                                                                   |

Sur le poste : Paramètres → Affichage → **Vision des couleurs** et **Contraste**.

## 5. Pendant la compétition

- **Écrans connectés** : liste des appareils (type, arène, adresse, batterie),
  identification à l'écran (l'écran clignote), renommage, commandes à distance
  ([TELECOMMANDE_TV.md](TELECOMMANDE_TV.md)).
- **⇄ par écran** (Écrans connectés ; affichage, arbitre, public) : inverse rouge/vert
  sur cet écran seul, depuis le poste. La piste et ses autres écrans ne changent pas.
- **Appels DT** : notification à chaque 📣 d'une tablette (et à chaque carton noir) ;
  acquittement depuis l'application.
- **Résultats** : chaque match terminé sur tablette met à jour la poule ou le tableau dans
  l'application. Les signatures apparaissent dans Poule → Signatures et Tableau →
  Signatures.
- **Saisie manuelle** possible en parallèle depuis l'application : l'arène est libérée.
- **Supprimer ce résultat** d'un match de poule depuis l'application en cas d'erreur.
- **Traçabilité** : chaque score est enregistré avec l'arbitre, la tablette et la poule. Un
  conflit d'adresse est signalé.

### Poste client (second ordinateur)

Un autre ordinateur, avec la même application BPM - Escrime, se connecte au poste
organisateur (le **poste serveur**) et saisit les feuilles de poule en même temps que lui.
Il voit toutes les épreuves du poste serveur, dans les écrans habituels. Le mode serveur est
désactivé par défaut : chaque poste reste seul.

Sur le poste serveur, **Paramètres → Mode Client-Serveur** (entre **Salles et pistes** et
**Système**) :

1. **Activer le mode serveur**. Un seul port pour toutes les épreuves : **8065**, ou le port libre
   suivant s'il est pris. **HTTPS** est recommandé.
2. **Comptes des postes clients** : saisir un **Identifiant** et un mot de passe (8 caractères
   minimum), puis **Créer le compte**. Un compte est déclaré une seule fois et vaut pour toutes
   les épreuves.
3. Noter l'adresse affichée. L'**empreinte du certificat** s'affiche en infobulle de l'adresse.

![Paramètres → Mode Client-Serveur](screenshots/34-mode-client-serveur.png)

Sur le poste client :

1. Bouton **Serveur** de l'en-tête. **Rechercher sur le réseau** trouve le poste serveur ; sinon,
   saisir son adresse (par exemple `https://192.168.1.10:8065`).
2. **Vérifier le serveur**. À la première connexion, comparer l'empreinte affichée avec celle
   du poste serveur (infobulle de l'adresse), puis la confirmer.
3. Saisir l'identifiant et le mot de passe, puis **Se connecter**.

Connecté, le bandeau change de couleur et affiche « Client · identifiant @ serveur ». Le
compte **assistant** saisit les scores et pointe. Il ne tire pas les poules, ne clôt pas de
tour, ne génère pas le tableau : le poste serveur garde l'orchestration. Deux postes peuvent
saisir des poules différentes de la même épreuve ; si les deux saisissent le même match, la
dernière saisie l'emporte. **Se déconnecter du serveur** rend le poste seul. Supprimer le
compte, changer son mot de passe ou désactiver le mode serveur déconnecte le poste client.

Le poste client garde ses propres réglages (thèmes, langue, connexion). Les fonctions du poste
qui portent sur une épreuve du serveur se font depuis le poste serveur, qui l'héberge :
publication GREG / FTP, **Enregistrer sous** (.bpm de l'épreuve), archives des tireurs (.bpf) et
des photos, dossier de sauvegarde de l'épreuve, salle et appareils de piste. Sur le poste client,
elles sont inactives et indiquent « Fonction réservée au poste serveur ». Les informations de la journée multi-épreuves
(arbitres occupés dans une autre épreuve, absences, heures prévues des matchs) ne s'y affichent
pas.

Fermer BPM - Escrime sur le poste serveur alors que des postes clients sont connectés demande
une confirmation. La fenêtre liste les postes connectés (compte, adresse, heure de connexion).
**Annuler** garde l'application ouverte ; **Fermer quand même** déconnecte les postes clients,
qui reviennent au poste seul.

Détails de sécurité : [SECURITE_SAISIE_DISTANTE.md](SECURITE_SAISIE_DISTANTE.md#postes-clients-comptes-assistant).

## 6. Sécurité

Détails : [SECURITE_SAISIE_DISTANTE.md](SECURITE_SAISIE_DISTANTE.md).

- Les connexions sont limitées au réseau local.
- Mots de passe de 8 caractères minimum ; l'accès d'un arbitre reste valable 8 heures.
- Les tentatives de connexion sont limitées, avec un blocage de plus en plus long en cas
  d'échecs répétés.
- Les commandes d'administration du serveur ne sont accessibles que depuis le poste
  organisateur.
- Les scores sont contrôlés avant d'être acceptés.

## Connecter les tablettes au Wi-Fi par QR code

Le menu **Outils**, dans l'en-tête de l'application, donne accès à un générateur de QR code
Wi-Fi. Les arbitres connectent leur tablette au réseau en un scan, sans saisir le mot de
passe.

1. Ouvrir une compétition.
2. Dans l'en-tête de l'application, cliquer sur **Outils**, puis **QR Code WiFi**.
3. Remplir le formulaire :

   | Champ                          | Description                                                   |
   | ------------------------------ | ------------------------------------------------------------- |
   | **Nom du réseau (SSID)**       | Nom exact du réseau Wi-Fi (majuscules et minuscules comptent) |
   | **Type de sécurité**           | WPA/WPA2/WPA3, WEP, ou Aucune (réseau ouvert)                 |
   | **Mot de passe**               | Masqué si la sécurité est « Aucune »                          |
   | **Réseau masqué (SSID caché)** | À cocher si le nom du réseau n'est pas diffusé                |

4. Cliquer sur **Générer le QR Code**.
5. Afficher le QR code sur l'écran, ou l'imprimer avec **Télécharger**.
6. Les arbitres le scannent avec leur tablette : la connexion Wi-Fi se fait toute seule.

![Générateur de QR code Wi-Fi](screenshots/32-qr-wifi.png)

Compatibilité : Android 10 et suivants, iOS 11 et suivants (scan avec l'appareil photo), ou
tout lecteur de QR code qui comprend le format Wi-Fi.

## 7. Dépannage

| Symptôme                                  | Cause probable                        | Solution                                                                     |
| ----------------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------- |
| Page inaccessible                         | Réseau différent, pare-feu            | Même Wi-Fi ; autoriser le port ; choisir la bonne interface                  |
| Avertissement de certificat               | HTTPS avec certificat propre au poste | Accepter après avoir comparé l'empreinte ; ou désactiver HTTPS et redémarrer |
| « Le port 8066 est déjà utilisé »         | Autre instance ou autre programme     | Changer le port ou fermer l'autre programme                                  |
| Retour en boucle sur la page de connexion | Cookies bloqués ou navigation privée  | Autoriser les cookies, navigation normale                                    |
| « Trop de tentatives »                    | Blocage progressif                    | Attendre, vérifier le mot de passe                                           |
| Tablette « Déconnecté »                   | Wi-Fi instable                        | La saisie continue hors-ligne ; synchronisation au retour du réseau          |
| Score non remonté                         | Match fini hors-ligne                 | Re-confirmer une fois reconnecté ; sinon saisie manuelle                     |
| Boutons +3/+5 absents                     | Arme olympique                        | Normal (1 touche)                                                            |
| Bouton N absent                           | Carton noir désactivé                 | Cocher **Activer le carton noir** dans les Propriétés de la compétition      |

Voir aussi [TROUBLESHOOTING.md](../TROUBLESHOOTING.md).

Appareils de piste (Cyrano, OPP2) : [APPAREILS_DE_PISTE.md](APPAREILS_DE_PISTE.md).
