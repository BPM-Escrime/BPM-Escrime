# Dépannage

En pleine compétition : [Le jour J : réagir en cas de problème](docs/JOUR_J.md).

Ce guide s'adresse aux organisateurs. Cherchez votre symptôme dans le tableau, puis suivez les étapes de la section correspondante. Les causes sont données de la plus probable à la plus rare.

| Ce que vous constatez | Section |
|---|---|
| L'application ne s'ouvre pas, ou affiche une erreur au démarrage | [L'application ne démarre pas](#lapplication-ne-démarre-pas) |
| Une tablette ou un écran n'arrive pas à ouvrir la page | [Une tablette ou un écran n'arrive pas à se connecter](#une-tablette-ou-un-écran-narrive-pas-à-se-connecter) |
| Le navigateur parle d'un certificat ou d'une connexion non privée | [Avertissement de certificat](#avertissement-de-certificat-sur-les-tablettes) |
| La tablette refuse le mot de passe ou revient à la page de connexion | [Mot de passe refusé](#mot-de-passe-refusé-sur-une-tablette) |
| Un score saisi n'apparaît pas, un écran reste figé | [Les écrans ou le classement ne se mettent pas à jour](#les-écrans-ou-le-classement-ne-se-mettent-pas-à-jour) |
| Le boîtier de piste ne répond pas | [Un appareil de piste ne répond pas](#un-appareil-de-piste-ne-répond-pas) |
| L'import d'une liste de tireurs échoue ou donne un résultat étrange | [L'import des tireurs échoue](#limport-des-tireurs-échoue) |
| L'impression ne part pas, l'aperçu est vide, le PDF est faux | [L'impression ou le PDF ne fonctionne pas](#limpression-ou-le-pdf-ne-fonctionne-pas) |
| Une compétition ou des scores ont disparu | [Une compétition semble perdue](#une-compétition-semble-perdue) |
| La mise à jour n'est pas proposée ou échoue | [La mise à jour ne se fait pas](#la-mise-à-jour-ne-se-fait-pas) |
| L'application est lente ou l'affichage est déformé | [Lenteurs et problèmes d'affichage](#lenteurs-et-problèmes-daffichage) |

Avant tout, une règle simple : le jour de la compétition, ne désinstallez rien et ne supprimez aucun dossier. Les compétitions sont enregistrées en dehors de l'application. Les réinstaller ne les efface pas, mais les supprimer à la main peut les faire perdre.

## L'application ne démarre pas

### Windows : « Windows a protégé votre ordinateur »

Les installeurs ne sont pas signés. Windows SmartScreen affiche donc un avertissement au premier lancement.

1. Dans la fenêtre bleue, cliquez sur **Informations complémentaires**.
2. Cliquez sur **Exécuter quand même**.

Si un antivirus met le fichier en quarantaine, restaurez-le depuis l'antivirus, ou téléchargez-le de nouveau depuis la [page des versions](https://github.com/BPM-Escrime/BPM-Escrime/releases/latest). Téléchargez toujours depuis cette page.

La version portable (`-portable.exe`) ne s'installe pas : elle se lance directement. Elle se décompresse dans un dossier `BPMEscrimePortable` au premier lancement, ce qui peut prendre quelques secondes.

### macOS : « BPM - Escrime est endommagé et ne peut pas être ouvert »

L'application n'est pas notariée par Apple. Après un téléchargement par navigateur, macOS la met en quarantaine et ne propose pas toujours **Ouvrir quand même**.

1. Glissez l'application dans le dossier **Applications** (pas depuis le disque `.dmg` ouvert).
2. Ouvrez **Terminal** et tapez :

   ```bash
   xattr -cr "/Applications/BPM - Escrime.app"
   ```

3. Lancez l'application normalement.

Si macOS répond « Vous ne pouvez pas ouvrir l'application » sur un Mac Intel, vous avez installé la version Apple Silicon (`arm64`). Prenez la version `x64`. Pour savoir laquelle choisir, voir [docs/MAC_VERSION.md](docs/MAC_VERSION.md).

Fermer la fenêtre sur macOS ne quitte pas l'application. Pour la quitter vraiment, utilisez **Cmd+Q**.

### Linux : rien ne se passe en double-cliquant sur l'AppImage

1. Rendez le fichier exécutable : `chmod +x BPM-Escrime-*-linux-*.AppImage`.
2. Lancez-le depuis un terminal pour lire le message d'erreur : `./BPM-Escrime-*-linux-*.AppImage`.

### Linux (Ubuntu 24.04 et plus récent) : « The SUID sandbox helper binary was found, but is not configured correctly »

Ubuntu 24.04 interdit par défaut à un programme ordinaire de créer l'espace isolé que le navigateur intégré à l'application utilise pour se protéger. L'application s'arrête alors dès le lancement.

Dépannage ponctuel : lancez l'application avec l'option `--no-sandbox`.

```bash
./BPM-Escrime-*-linux-*.AppImage --no-sandbox
```

Cette option désactive une protection de l'application. Réservez-la à un poste qui n'affiche que vos compétitions et n'ouvre pas de contenu d'origine inconnue. Pour un réglage durable, un administrateur peut autoriser l'application dans AppArmor : la marche à suivre est dans [docs/SECURITE_ELECTRON.md](docs/SECURITE_ELECTRON.md), section « Sandbox Chromium sous Linux ».

### Toutes plateformes : un message d'erreur mentionne « la clé de la base »

Au démarrage, une fenêtre d'erreur peut indiquer « Clé de la base illisible » ou « La base … est chiffrée mais la clé … est absente ». La base de données est chiffrée. Sa clé est gardée dans le trousseau du système et liée à votre compte.

Causes probables :

- vous êtes connecté avec un autre compte du système que d'habitude ;
- le trousseau du système a été réinitialisé (changement de mot de passe, restauration du système) ;
- les données ont été copiées depuis un autre ordinateur.

Que faire :

1. Ouvrez une session avec le compte habituel et relancez l'application.
2. Sinon, utilisez la dernière sauvegarde `.bpm` (voir [Une compétition semble perdue](#une-compétition-semble-perdue)). Pour repartir d'une base vide, **renommez** (sans les supprimer) les fichiers `bellepoule.db` et `db-key.bin` du dossier des données (voir [Où sont les données](#où-sont-les-données)), puis relancez l'application et rouvrez la sauvegarde avec **Fichier**, **Ouvrir**. Les réglages du poste ne reviennent pas avec le fichier : réglez-les de nouveau (l'import de la sauvegarde des paramètres rend seulement les réglages d'affichage, pas les dossiers). Si vous hésitez, [demandez de l'aide](#signaler-un-problème) avant de toucher aux fichiers.

Ne remplacez jamais `bellepoule.db` par un autre fichier : sans la bonne clé, il serait illisible.

## Une tablette ou un écran n'arrive pas à se connecter

La saisie distante transforme l'ordinateur de l'organisateur en petit serveur. Les tablettes et les écrans s'y connectent avec un navigateur. Internet n'est pas nécessaire, mais tous les appareils doivent être sur le même réseau.

Vérifiez dans cet ordre :

1. **La saisie distante est démarrée.** Dans l'onglet **Saisie distante** de la compétition, le bouton doit indiquer **Arrêter la saisie distante** et l'adresse du serveur doit s'afficher. Sinon, cliquez sur **Démarrer la saisie distante**.
2. **Même réseau.** Le poste et la tablette doivent être sur le même Wi-Fi (ou le même réseau filaire). Une tablette en 4G ou 5G ne peut pas se connecter. Certains réseaux invités ou publics isolent les appareils les uns des autres : utilisez plutôt un routeur de salle, ou le partage de connexion d'un téléphone auquel le poste et les tablettes se connectent.
3. **Bonne adresse.** Tapez l'adresse exactement comme affichée (par exemple `https://192.168.1.20:8066`) ou scannez le QR code. Si le poste a changé de réseau ou d'adresse depuis l'impression des QR codes, rescannez-les.
4. **Bonne carte réseau.** Si le poste est branché sur plusieurs réseaux (Ethernet du bureau et Wi-Fi de la salle, par exemple), choisissez la bonne interface dans la section **Réseau** avant de démarrer, puis rescannez les QR codes.
5. **Pare-feu.** Le pare-feu du poste doit laisser entrer les connexions sur le port du serveur (8066 par défaut).
   - Windows : acceptez l'invite du pare-feu au premier lancement. Si elle n'est jamais apparue, cliquez sur **Vérifier le pare-feu Windows** dans l'onglet **Saisie distante**. Le diagnostic lit la configuration et indique si le port est bloqué ou si le réseau est classé « Public ». Dans ce cas, passez le réseau en « Privé » dans les paramètres de Windows.
   - macOS : **Réglages Système**, **Réseau**, **Coupe-feu**, puis autorisez BPM - Escrime.
   - Linux : par exemple `sudo ufw allow 8066/tcp`.
6. **Le port est déjà pris.** Le message « Le port 8066 est déjà utilisé » (ou le numéro choisi) indique qu'un autre programme écoute sur ce port. Choisissez un autre numéro dans la section **Réseau**, puis redémarrez. Si deux compétitions de l'application sont ouvertes en même temps, la seconde reçoit automatiquement le port libre suivant : utilisez l'adresse affichée pour chacune.
7. **Test depuis le poste lui-même.** Ouvrez dans le navigateur du poste l'adresse `https://localhost:8066` (avec le port affiché). Un avertissement de certificat est normal. Si la page s'ouvre sur le poste mais pas sur la tablette, le problème vient du réseau ou du pare-feu. Si elle ne s'ouvre pas non plus, redémarrez la saisie distante.

Après avoir modifié l'interface, le port ou HTTPS, le bouton **Recharger** applique les changements sans perdre la session : pistes, matchs et scores sont conservés.

Le serveur est prévu pour le réseau local de la salle. Il n'est pas conçu pour être joint depuis Internet.

## Avertissement de certificat sur les tablettes

Quand HTTPS est activé (c'est le cas par défaut), l'application crée un certificat propre au poste. Aucun organisme ne le garantit : le navigateur de la tablette affiche donc un avertissement (« connexion non privée » ou équivalent) à la première connexion. C'est normal.

1. Sur le poste, relevez l'**Empreinte cert. SHA-256** affichée sous l'adresse du serveur.
2. Sur la tablette, ouvrez le détail de l'avertissement et comparez l'empreinte.
3. Si elle est identique, acceptez l'exception (**Continuer** ou **Accéder au site**, selon le navigateur). Si elle diffère, ne continuez pas.

L'avertissement ne revient pas tant que le certificat du poste reste le même. Il revient si le certificat est recréé (autre compte, données supprimées).

Vous pouvez décocher **Activer HTTPS** avant de démarrer, mais les mots de passe et les sessions circulent alors en clair sur le Wi-Fi : l'application l'indique par un avertissement. Certaines fonctions des tablettes, comme la caméra, ne marchent qu'en HTTPS.

Détails : [docs/SECURITE_SAISIE_DISTANTE.md](docs/SECURITE_SAISIE_DISTANTE.md).

## La source OBS (overlay) reste vide en HTTPS

OBS affiche la source navigateur avec son propre moteur (Chromium). Ce moteur refuse le certificat auto-signé du poste sans proposer d'exception : l'URL `https://<IP>:<port>/arene{N}/overlay` reste vide, sans message d'erreur. Un navigateur classique, lui, propose l'exception.

Solution recommandée : **cocher « Affichage HTTP » dans la saisie distante**, puis utiliser l'URL `http://<IP>:9066/arene{N}/overlay` dans OBS (le port est celui de la saisie + 1000). Ce port est en clair mais en lecture seule : il ne sert que la page overlay et l'état de l'arène, sans mot de passe, sans cookie, sans saisie. Le HTTPS de la saisie, des tablettes et des arbitres reste inchangé. Le configurateur d'overlay affiche cette URL quand le port est actif. Si le port 9066 est déjà utilisé, le message d'erreur l'indique : fermer le programme qui l'occupe ou changer le port de saisie.

Autres solutions, par ordre de préférence :

1. **Importer le certificat du poste** (`certs/server.pem`) dans le magasin de certificats de confiance du PC qui fait tourner OBS, puis redémarrer OBS. Le certificat reste HTTPS de bout en bout.
2. **Passer par `localhost`** sur le PC qui fait tourner OBS, si l'overlay est sur le même poste.
3. **Désactiver HTTPS** : OBS fonctionne en `http://…`, mais tout le serveur passe en clair (mots de passe des arbitres, sessions). À réserver à un réseau de confiance.

Le certificat est lié à l'adresse IP du poste au moment de sa création. Si l'IP change, ou si OBS tourne sur un autre poste, la solution 1 doit être refaite avec un certificat régénéré.

## Mot de passe refusé sur une tablette

Chaque arène peut avoir un mot de passe (8 caractères minimum). Il n'existe pas de code individuel par arbitre. Un **MDP Pistes** commun peut aussi s'appliquer à toutes les pistes.

- **« Mot de passe incorrect »** : vérifiez le mot de passe dans l'onglet **Saisie distante**. Pour autoriser un accès libre, videz le champ.
- **« Trop de tentatives. Réessayez dans N s. »** : après plusieurs échecs, l'accès est bloqué pour cet appareil et cette arène, de 30 secondes jusqu'à 15 minutes. Attendez, puis saisissez le bon mot de passe.
- **La page de connexion revient en boucle** : les cookies sont bloqués ou la navigation est privée. Passez en navigation normale et autorisez les cookies. L'accès d'un arbitre est mémorisé 8 heures.
- **Après un redémarrage du serveur ou un changement de mot de passe**, les tablettes doivent se reconnecter.
- **« Mot de passe trop court (8 caractères min.) »** : choisissez un mot de passe plus long.

## Les écrans ou le classement ne se mettent pas à jour

Les écrans d'arène, le kiosque et les tablettes reçoivent les scores en direct. Un indicateur donne l'état de la liaison (**Connecté**, **Déconnecté**, **Hors-ligne**).

1. **Vérifiez l'indicateur de l'appareil.** S'il indique **Déconnecté**, reprenez la section [Une tablette ou un écran n'arrive pas à se connecter](#une-tablette-ou-un-écran-narrive-pas-à-se-connecter). Un Wi-Fi de salle saturé ou instable est la cause la plus courante.
2. **Rechargez la page** du navigateur de l'écran ou de la tablette.
3. **Le serveur est-il toujours démarré ?** Dans l'onglet **Saisie distante** du poste, le bouton doit indiquer **Arrêter la saisie distante**.
4. **L'adresse a-t-elle changé ?** Si le poste a changé de réseau, l'adresse est différente : rescannez les QR codes.
5. **Le poste s'est-il mis en veille ?** Une veille ou un verrouillage peut couper le réseau. Désactivez la mise en veille pendant la compétition.

### Un arbitre a saisi un score sans réseau

La tablette de l'arbitre garde en mémoire les actions saisies quand le réseau coupe. Son indicateur affiche alors **Hors ligne – N en attente**. À la reconnexion, elle les envoie toute seule.

- Si l'indicateur affiche **Échec – Réessayer**, touchez-le pour relancer l'envoi.
- Ne fermez pas l'onglet et n'effacez pas les données du navigateur tant que des actions sont en attente.
- Si le score n'arrive toujours pas, confirmez-le de nouveau une fois la tablette reconnectée, ou saisissez-le à la main depuis l'application.

La saisie manuelle depuis l'application reste toujours possible : l'arène est alors libérée. Pour corriger un match de poule, vous pouvez le réinitialiser depuis l'application.

## Un appareil de piste ne répond pas

Le boîtier de piste (Cyrano, OPP2) est facultatif : sans lui, l'arbitre saisit tout sur la tablette. Si un appareil devient muet, la piste bascule d'elle-même en saisie manuelle, et le match en cours lui est renvoyé quand il revient.

Contrôles rapides :

1. Dans **Saisie distante**, bloc **Pistes**, la carte **Appareils de piste** montre l'état de chaque liaison : verte (répond), orange (pas de nouvelle depuis 20 à 40 secondes), rouge (plus de 40 secondes), grise (jamais vu).
2. Le pilote est-il démarré ? Dans **Paramètres**, **Salles et pistes**, bouton **Appareils** de la salle, cadre **Pilotes des appareils** : cliquez sur **Démarrer**.
3. Le poste et le boîtier sont-ils sur le même réseau local, dans le même sous-réseau ?
4. Le pare-feu laisse-t-il passer le port UDP 50100 (Cyrano) ou TCP 1883 (OPP2) ?
5. Les scores du boîtier ne sont pris en compte que si la saisie distante de l'épreuve est démarrée.

En cas de panne franche, cochez **Manuel** sur la ligne de la piste (carte **Appareils de piste**) : l'arbitre saisit alors sur la tablette. Décochez pour rendre la piste à l'appareil.

Procédure complète : [docs/APPAREILS_DE_PISTE.md](docs/APPAREILS_DE_PISTE.md).

## L'import des tireurs échoue

Les formats acceptés pour une liste de tireurs sont le fichier fédéral (`.fff`, `.csv`, `.txt`) et l'export XML de l'application. Le détail de chaque format est dans [FILE_FORMATS.md](FILE_FORMATS.md).

- **« Le fichier est vide »** : le fichier ne contient aucune ligne lisible. Rouvrez-le dans un tableur ou un éditeur pour vérifier son contenu, et réexportez-le depuis sa source.
- **« Aucun tireur trouvé dans le fichier. Vérifiez le format. »** : le fichier n'a pas le format attendu. Utilisez le bon menu : **Importer liste FFE (.fff)** pour un fichier fédéral, **Importer XML (BPM - Escrime)** pour un export de l'application. L'application reconnaît le format d'après le contenu du fichier, quelle que soit son extension.
- **« Ligne N : … »** : une ligne précise est invalide (par exemple « NOM ou PRENOM manquant »). Corrigez la ligne signalée dans le fichier, puis réimportez.
- **Les accents sont déformés** : l'application lit l'UTF-8, l'UTF-16 et l'ancien codage Windows (Windows-1252). Si les accents sont tout de même abîmés, le fichier a probablement été enregistré par un autre logiciel dans un codage inhabituel. Rouvrez-le dans un tableur, puis enregistrez-le en **CSV UTF-8**.
- **Une liste préparée dans Excel** : le menu **Importer** propose **Télécharger le modèle d'import (CSV / Excel)**. Remplissez ce modèle et importez-le.
- **Import d'un classement** : les tireurs du fichier sont rapprochés de la liste d'appel. La fenêtre d'import indique combien sont mis à jour et combien sont « non trouvés dans la liste d'appel ». Importez d'abord les tireurs, puis le classement.
- **Photos** : **Importer photos (.zip)** associe les photos aux tireurs déjà inscrits. Le message indique le nombre de photos rapprochées sur le total.

## L'impression ou le PDF ne fonctionne pas

L'application ouvre sa propre fenêtre d'impression, avec aperçu, choix de l'imprimante, des pages, du papier et de l'échelle.

- **« Aperçu impossible. Vous pouvez utiliser la boîte de dialogue système. »** : cliquez sur **Boîte de dialogue système…** pour imprimer par le système.
- **« Aucune imprimante détectée »** : vérifiez que l'imprimante est installée et allumée dans le système. En attendant, cliquez sur **Enregistrer en PDF**, puis imprimez le PDF depuis un autre programme.
- **« Échec de l'impression »** : réessayez une fois. Si cela échoue encore, enregistrez en PDF.
- **Une poule déborde de la page** : utilisez **Mise à l'échelle conseillée**, ou réglez l'**Échelle (%)** et l'**Orientation** dans la fenêtre d'impression.
- **Recto-verso ou format de papier indisponible** : ces choix dépendent du pilote de l'imprimante.
- **Trop d'encre consommée** : activez **Économie d'encre** dans **Paramètres**, section **Documents & PDF**. Les fonds colorés disparaissent des impressions et des PDF.
- **Le fichier PDF ne s'enregistre pas** : choisissez un autre dossier. Si le message mentionne un fichier utilisé par un autre programme, fermez-le (lecteur PDF, tableur), puis réessayez.

## Une compétition semble perdue

Pour apprendre à sauvegarder, restaurer et changer d'ordinateur sans rien perdre, voir [docs/SAUVEGARDER.md](docs/SAUVEGARDER.md).

Les compétitions sont enregistrées dans une base de données du poste, distincte de l'application : elle survit à une réinstallation. L'application en fait en plus une copie de sauvegarde au format `.bpm`.

### Vérifications rapides

1. **Bon compte du système ?** Les données sont propres à chaque compte Windows, macOS ou Linux. Ouvrez la session de l'ordinateur avec laquelle vous avez créé la compétition.
2. **Bonne compétition affichée ?** Revenez à la liste des compétitions et vérifiez la saison et les filtres.
3. **Fermeture normale ?** Quittez par **Fichier**, **Quitter** (ou Cmd+Q sous macOS), sans couper le courant.

### Récupérer à partir de la sauvegarde automatique

Toutes les 2 minutes, l'application écrit une copie complète dans le dossier de sauvegarde, sous le nom `BPM-Escrime-autosave.bpm`. Ce fichier est remplacé à chaque cycle. Par défaut, le dossier est **BPM - Escrime**, dans vos **Documents**.

Si une compétition a un **dossier de sauvegarde dédié** (réglé dans ses **Propriétés**), une copie de cette seule compétition y est aussi écrite, sous un nom de la forme `titre-identifiant-autosave.bpm`. Cette copie ne contient ni les réglages ni le Mode Club.

1. **Copiez tout de suite** le fichier `.bpm` ailleurs (clé USB, autre dossier). Il est écrasé toutes les 2 minutes : une compétition supprimée par erreur disparaîtrait aussi de la copie au cycle suivant.
2. Dans l'application, cliquez sur **Fichier**, **Ouvrir…** et choisissez la copie.
3. Les compétitions du fichier sont ajoutées à celles du poste. Une compétition déjà présente (même compétition, par exemple ouverte une seconde fois) est remplacée par celle du fichier. Le fichier d'origine n'est pas modifié.

Si la notification « Échec de la sauvegarde automatique » apparaît, la copie n'a pas pu être écrite : le dossier de sauvegarde est introuvable ou protégé en écriture, ou le disque est plein. Dans **Paramètres**, section **Système**, **Dossier des sauvegardes**, choisissez un autre dossier. Le bouton **Rétablir le dossier par défaut** revient au dossier **Documents**.

### Faire une sauvegarde à la main

- **Fichier**, **Enregistrer sous…** (Ctrl+Maj+S) enregistre la compétition ouverte dans un fichier `.bpm`. Sans compétition ouverte, il enregistre toutes les compétitions du poste.
- **Fichier**, **Enregistrer** (Ctrl+S) enregistre toutes les compétitions du poste dans un fichier `.bpm`. L'application demande l'emplacement la première fois, puis réutilise le même fichier pendant la session.

Faites une copie sur une clé USB avant et après une grosse journée. Les fichiers `.bpm` ordinaires ne sont pas chiffrés et contiennent les noms des tireurs : rangez-les avec soin.

### Où sont les données

La base de données se nomme `bellepoule.db`. Elle se trouve, avec le certificat de la saisie distante et les réglages, dans le dossier de données de l'application :

| Système | Dossier |
|---|---|
| Windows | `%APPDATA%\BPM - Escrime` |
| macOS | `~/Library/Application Support/BPM - Escrime` |
| Linux | `~/.config/BPM - Escrime` |

La base est chiffrée. Ne la copiez pas d'un ordinateur à l'autre et ne la remplacez pas à la main : utilisez les fichiers `.bpm` (menu **Fichier**). Pour transporter des données en les protégeant, voir [docs/RGPD.md](docs/RGPD.md) (archive `.bpm` chiffrée).

## La mise à jour ne se fait pas

L'application vérifie l'existence d'une nouvelle version au démarrage, puis toutes les 12 heures. Vous pouvez lancer la vérification vous-même avec **Aide**, **Vérifier les mises à jour…**. Rien n'est téléchargé sans votre accord.

1. **Aucune mise à jour proposée.** Vérifiez que le poste accède à Internet. Dans **Paramètres**, section **Système**, **Mises à jour**, contrôlez que **Vérifier automatiquement les mises à jour** est coché et que le **Canal de mise à jour** est celui que vous voulez. Le canal stable ne propose que les versions stables.
2. **Le poste passe par un proxy** (réseau de mairie, de club ou d'entreprise). Dans **Paramètres**, section **Système**, **Proxy réseau**, laissez **Proxy du système** ou renseignez le proxy, puis cliquez sur **Tester la connexion**. Ce réglage ne concerne pas la saisie distante.
3. **« L'intégrité de la mise à jour n'a pas pu être vérifiée. Installation annulée. »** : le fichier téléchargé ne correspond pas à l'empreinte publiée. Réessayez. Sinon, téléchargez la version à la main depuis la [page des versions](https://github.com/BPM-Escrime/BPM-Escrime/releases/latest).
4. **« Impossible de lancer l'installateur. Veuillez installer manuellement. »** : téléchargez et installez la version depuis la page des versions. Vos compétitions sont conservées.
5. **Sur Mac**, vérifiez que le nom du fichier contient la bonne architecture (`arm64` ou `x64`) : voir [docs/MAC_VERSION.md](docs/MAC_VERSION.md).

Ne mettez pas l'application à jour pendant une compétition. Faites-le la veille, après avoir copié une sauvegarde `.bpm`.

Détails : [UPDATE_SYSTEM.md](docs/UPDATE_SYSTEM.md), [INSTALLATION.md](INSTALLATION.md).

## Lenteurs et problèmes d'affichage

- **L'application devient lente au fil de la journée.** Quittez-la et relancez-la entre deux épreuves, et fermez les programmes lourds (navigateur avec de nombreux onglets, visioconférence). Les compétitions sont enregistrées : le redémarrage ne fait rien perdre.
- **Un message indique « base de données occupée »** : attendez quelques secondes, puis réessayez.
- **L'écran est noir, clignote ou est déformé (Linux, machine virtuelle ou ordinateur sans carte graphique).** Lancez l'application avec le rendu logiciel, qui n'utilise pas la carte graphique :

  ```bash
  BPM_ESCRIME_SW_RENDER=1 ./BPM-Escrime-*-linux-*.AppImage
  ```

  Ce rendu est plus lent, mais plus tolérant.
- **Le texte est trop petit ou trop grand.** Dans **Paramètres**, section **Affichage**, réglez **Taille du texte** et **Densité**, ou utilisez le zoom du menu **Affichage**.
- **Un écran de salle affiche des menus et des réglages.** Ajoutez `?display=1` à la fin de l'adresse du kiosque, de la page spectateur ou de l'overlay : menus et réglages disparaissent.

## Pour les utilisateurs avancés

### Rapport de diagnostic

**Aide**, **À propos de BPM - Escrime**, bouton **Exporter un rapport de diagnostic**. L'application enregistre un petit fichier JSON qui contient :

- la version, le numéro de build et le canal ;
- le système, son architecture, sa version et la langue ;
- les versions des composants intégrés (Electron, Chrome, Node) ;
- la durée de fonctionnement, la mémoire utilisée et le nombre de serveurs de saisie distante actifs.

Il ne contient ni nom de tireur, ni mot de passe, ni jeton, ni chemin de vos fichiers. Vous pouvez le joindre à un signalement.

### Messages techniques de l'application

L'application n'écrit pas de fichier journal. Les avertissements et les erreurs sont affichés dans la console du programme. Pour les lire, lancez l'application depuis un terminal.

- Linux : `./BPM-Escrime-*-linux-*.AppImage`
- macOS : `"/Applications/BPM - Escrime.app/Contents/MacOS/BPM - Escrime"`
- Windows : lancez le fichier `.exe` depuis une invite de commandes.

Copiez les dernières lignes dans votre signalement, en retirant tout nom de personne.

### Options de lancement utiles

| Option | Effet |
|---|---|
| `--no-sandbox` | Dépannage ponctuel sous Ubuntu 24.04 (voir plus haut). Désactive une protection : à éviter en usage normal. |
| `BPM_ESCRIME_SW_RENDER=1` (variable d'environnement, Linux) | Rendu logiciel, sans carte graphique. |

## Signaler un problème

Si rien de ce qui précède ne règle votre problème, ouvrez un signalement sur [github.com/BPM-Escrime/BPM-Escrime/issues](https://github.com/BPM-Escrime/BPM-Escrime/issues). Un compte GitHub est nécessaire. Dans l'application, **Aide**, **Signaler un bug / Suggestion** (Ctrl+Maj+I) ouvre la page de création dans le navigateur, avec la version et le système déjà renseignés.

Indiquez :

- ce que vous vouliez faire, ce qui s'est passé à la place, et le message d'erreur exact ;
- les étapes pour reproduire le problème ;
- la version et le numéro de build (menu **Aide**, **À propos**) ;
- le système (Windows, macOS ou Linux, avec sa version) ;
- pour un problème de réseau : le type de réseau (Wi-Fi de salle, partage de connexion, Ethernet), les appareils concernés (modèle de tablette, navigateur) et si HTTPS est activé ;
- le rapport de diagnostic (voir plus haut) et, si possible, une capture d'écran.

Ne joignez pas de fichier `.bpm` ni de liste de tireurs : ils contiennent des données personnelles. Décrivez le contenu à la place, ou fournissez un fichier d'exemple anonymisé.

Pour comprendre une fonction plutôt que dépanner : [Ma première compétition](docs/PREMIERE_COMPETITION.md), [REMOTE_SCORE_GUIDE.md](docs/REMOTE_SCORE_GUIDE.md), [FILE_FORMATS.md](FILE_FORMATS.md).
