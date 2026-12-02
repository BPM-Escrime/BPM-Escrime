# Installation

Ce guide explique comment télécharger, installer et lancer BPM - Escrime sur Windows, macOS et Linux. Il s'adresse aux organisateurs : aucune connaissance en informatique n'est nécessaire.

Pour installer depuis les sources (développeurs), voir [Installer depuis les sources](DEVELOPMENT_GUIDE.md#installer-depuis-les-sources).

## Configuration requise

|               | Minimum                                                           | Recommandé                                        |
| ------------- | ----------------------------------------------------------------- | ------------------------------------------------- |
| Système       | Windows 10, macOS 12 (Monterey), Linux Ubuntu 20.04 ou équivalent | Windows 11, macOS récent, Linux Ubuntu LTS récent |
| Mémoire (RAM) | 4 Go                                                              | 8 Go ou plus                                      |
| Espace disque | 500 Mo                                                            | 1 Go                                              |
| Écran         | 1024 x 768                                                        | 1920 x 1080                                       |

- Un processeur 64 bits est obligatoire (x64 ou ARM 64 bits).
- Internet n'est pas nécessaire pour gérer une compétition. Il sert au téléchargement, aux mises à jour et à quelques fonctions optionnelles.
- Pour la saisie sur tablettes, tous les appareils doivent être sur le même réseau que l'ordinateur de l'organisateur. Voir le [guide de la saisie distante](docs/REMOTE_SCORE_GUIDE.md).

## Choisir sa version

- **Version stable** : testée, à utiliser pour une vraie compétition. [Télécharger la dernière version stable](https://github.com/BPM-Escrime/BPM-Escrime/releases/latest).
- **Version de développement** : contient les nouveautés les plus récentes, mais peut contenir des erreurs. À réserver aux essais. [Voir les versions de développement](https://github.com/BPM-Escrime/BPM-Escrime/releases?q=-dev.&expanded=true). Leur numéro se termine par `-dev.` suivi d'un nombre. Prendre la première de la liste.

Ne changez pas de version le jour d'une compétition.

Sur la page de téléchargement, ouvrez la rubrique « Assets » (parfois « Fichiers ») pour voir la liste des fichiers. Dans leur nom, `<version>` est le numéro de version et `<arch>` l'architecture du processeur :

`BPM-Escrime-<version>-<système>-<arch>.<extension>`

## Windows

1. Téléchargez le fichier `BPM-Escrime-<version>-win-x64-portable.exe`.
2. Double-cliquez dessus pour lancer le logiciel. Rien n'est installé sur l'ordinateur : le fichier peut rester sur le bureau ou sur une clé USB.

Si la version téléchargée propose aussi un fichier `-setup.exe`, c'est l'installeur :

1. Double-cliquez sur le fichier.
2. Choisissez le dossier d'installation.
3. Lancez le logiciel depuis le raccourci du bureau ou le menu Démarrer.

## macOS

1. Choisissez le bon fichier selon votre Mac : `mac-arm64` pour une puce Apple (M1, M2, M3 et suivantes), `mac-x64` pour un processeur Intel. En cas de doute, suivez le guide [Choisir la bonne version pour macOS](docs/MAC_VERSION.md).
2. Téléchargez le fichier `.dmg` (image disque). Le fichier `.zip` contient la même application.
3. Ouvrez le `.dmg` et glissez BPM - Escrime dans le dossier Applications.
4. Lancez l'application depuis Applications. Au premier lancement, macOS peut la bloquer : voir [Premier lancement](#premier-lancement).

## Linux

Les fichiers existent en 64 bits Intel/AMD (x86_64) et en ARM 64 bits (arm64).

| Format   | Pour qui                                    | Fichiers                                        |
| -------- | ------------------------------------------- | ----------------------------------------------- |
| AppImage | Toutes les distributions, sans installation | `linux-x86_64.AppImage`, `linux-arm64.AppImage` |
| .deb     | Debian, Ubuntu et dérivés                   | `linux-amd64.deb`, `linux-arm64.deb`            |
| .rpm     | Fedora, openSUSE et dérivés                 | `linux-x86_64.rpm`                              |

### AppImage

1. Téléchargez le fichier `.AppImage`.
2. Rendez-le exécutable. Dans un terminal :

   ```bash
   chmod +x BPM-Escrime-*-linux-*.AppImage
   ```

3. Lancez-le par un double-clic, ou dans le terminal :

   ```bash
   ./BPM-Escrime-*-linux-*.AppImage
   ```

### Paquet .deb ou .rpm

```bash
sudo apt install ./BPM-Escrime-*-linux-*.deb    # Debian, Ubuntu
sudo dnf install ./BPM-Escrime-*-linux-*.rpm    # Fedora
```

Le logiciel apparaît ensuite dans le menu des applications.

### Raspberry Pi et autres ordinateurs ARM

Prenez le fichier `arm64` (AppImage ou .deb). Le système doit être en 64 bits. Un Raspberry Pi 4 ou 5 avec Raspberry Pi OS 64 bits convient.

### Ubuntu 24.04 et plus récent

Si le logiciel ne démarre pas et affiche une erreur de « sandbox », le système bloque une protection du navigateur intégré. La solution est décrite dans [Sandbox Chromium sous Linux](docs/SECURITE_ELECTRON.md#sandbox-chromium-sous-linux-ubuntu-2404-1715).

### Nix (flake)

Pour les utilisateurs de Nix (Linux, x86_64 et arm64) : `nix run github:BPM-Escrime/BPM-Escrime`. Détails : [Installer depuis les sources](DEVELOPMENT_GUIDE.md#nix).

## Premier lancement

Au premier lancement, le logiciel crée sa base de données sur l'ordinateur. Elle est chiffrée : sa clé est gardée dans le coffre de mots de passe du système (Windows, Trousseau macOS, ou gestionnaire de secrets sous Linux). Sous Linux, sans gestionnaire de secrets, la base reste non chiffrée. Détails dans les [informations sur la protection des données](docs/RGPD.md).

Cette clé est liée à votre session sur l'ordinateur. Pour changer d'ordinateur, ne copiez pas le dossier de données : exportez vos épreuves dans un fichier d'archive, puis ouvrez-le sur le nouvel ordinateur.

Le logiciel n'est pas signé par un éditeur reconnu par Microsoft ou Apple. Le système affiche donc un avertissement. C'est normal.

### Windows : écran « Windows a protégé votre ordinateur »

1. Cliquez sur « Informations complémentaires ».
2. Cliquez sur « Exécuter quand même ».

Si le fichier a été téléchargé avec un navigateur, vous pouvez aussi faire un clic droit sur le fichier, choisir Propriétés, cocher « Débloquer », puis valider.

### macOS : application bloquée

1. Faites un clic droit sur l'application, puis choisissez « Ouvrir ». Confirmez en cliquant sur « Ouvrir ».
2. Si macOS indique que l'application est « endommagée », ouvrez le Terminal et tapez cette commande, après avoir glissé l'application dans Applications :

   ```bash
   xattr -cr "/Applications/BPM - Escrime.app"
   ```

3. Relancez l'application.

Le guide complet est dans [Choisir la bonne version pour macOS](docs/MAC_VERSION.md).

### Pare-feu

Quand vous démarrez la saisie sur tablettes, le système peut demander s'il faut autoriser BPM - Escrime à communiquer sur le réseau. Acceptez, au moins pour les réseaux privés. Sans cela, les tablettes ne peuvent pas se connecter. Le logiciel utilise par défaut le port 8066 (ou le suivant s'il est occupé). Si votre réseau filtre les accès, voir le [guide de la saisie distante](docs/REMOTE_SCORE_GUIDE.md).

## Mises à jour

Le logiciel vérifie quelques secondes après son démarrage, puis une fois par jour, si une version plus récente existe. Une notification s'affiche alors. Le téléchargement et l'installation se font toujours avec votre accord. Vous pouvez aussi lancer la vérification depuis le menu.

Vous pouvez aussi installer une nouvelle version à la main : téléchargez-la et installez-la comme la première fois. Vos épreuves sont conservées.

Le fonctionnement détaillé est dans [UPDATE_SYSTEM.md](docs/UPDATE_SYSTEM.md).

## Où sont mes données

| Système | Dossier des données (base `bellepoule.db`)     |
| ------- | ---------------------------------------------- |
| Windows | `%APPDATA%\BPM - Escrime\`                     |
| macOS   | `~/Library/Application Support/BPM - Escrime/` |
| Linux   | `~/.config/BPM - Escrime/`                     |

Les sauvegardes automatiques sont enregistrées par défaut dans le dossier `Documents/BPM - Escrime/`. Le dossier peut être changé dans les réglages du logiciel. Ces sauvegardes ne sont pas chiffrées : protégez-les comme vos autres fichiers de licenciés.

Pensez à copier régulièrement ce dossier de sauvegarde sur une clé USB ou un autre disque.

## Désinstaller

Avant de désinstaller, exportez vos épreuves ou copiez le dossier des données : la désinstallation ne l'efface pas.

- **Windows, version portable** : supprimez le fichier `.exe`.
- **Windows, installeur** : Paramètres, Applications, BPM - Escrime, Désinstaller.
- **macOS** : glissez BPM - Escrime de Applications vers la corbeille.
- **Linux, AppImage** : supprimez le fichier `.AppImage`.
- **Linux, .deb ou .rpm** : `sudo apt remove bpm-escrime` ou `sudo dnf remove bpm-escrime`.

Pour supprimer aussi toutes vos données, effacez ensuite le dossier indiqué dans la section [Où sont mes données](#où-sont-mes-données). Cette action est définitive.

## En cas de problème

Consultez le [guide de dépannage](TROUBLESHOOTING.md). Pour demander de l'aide ou signaler une erreur, ouvrez une demande sur la [page des problèmes](https://github.com/BPM-Escrime/BPM-Escrime/issues). Ensuite, le guide [Ma première compétition](docs/PREMIERE_COMPETITION.md) explique comment créer et gérer une compétition.
