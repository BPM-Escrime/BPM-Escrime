# Installer un serveur Raspberry Pi

Serveur de salle sans écran, administrable depuis un navigateur (mode `--server`, `docs/MODE_SERVEUR.md`).
Le `.deb` arm64 de la release est la seule source : l'image Raspberry Pi l'installe, sans code propre.

> Périmètre : cette page décrit ce qui est dans `packaging/pi/`. Les étapes marquées **à valider**
> n'ont pas été exécutées sur un Raspberry Pi réel. La console web (Paramètres → mode serveur) propose
> « Rechercher une mise à jour » puis « Préparer la mise à jour » à un compte `admin`. La recherche n'a lieu qu'à ce
> clic : le serveur ne contrôle jamais les versions en tâche de fond. Le workflow qui construit l'image est écrit mais
> **jamais exécuté** : il demande qu'un mainteneur fixe la version de pi-gen (ci-dessous).

## Quelle méthode ?

| Méthode                                                          | État                                                                                                                                                 |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Installation du `.deb` sur Raspberry Pi OS Lite** (ci-dessous) | Possible avec une version qui contient le mode serveur : pré-release `v3.1.0-dev.N`, ou stable à partir de `v3.1.0`. La `v3.0.0` ne le contient pas. |
| **Image prête à flasher** (« Construire l'image »)               | Aucune image publiée à ce jour.                                                                                                                      |

Une pré-release sert à essayer, pas à tenir une compétition officielle.
La suite de commandes reprend, sans `unattended-upgrades`, l'étage pi-gen (`packaging/pi/pi-gen/stage-bpm/00-install/00-run.sh`) ;
elle reste **à valider** sur un Raspberry Pi réel.

## Matériel

- Raspberry Pi 4 ou 5 (système 64 bits obligatoire : le paquet est `arm64`).
- Carte microSD ou SSD USB, alimentation officielle.
- Câble Ethernet vers le routeur de la salle (recommandé plutôt que le Wi-Fi).
- Un ordinateur avec navigateur sur le même réseau. Écran et clavier sur le Pi : facultatifs avec SSH.

## Installer pas à pas

### 1. Préparer la carte

Avec [Raspberry Pi Imager](https://www.raspberrypi.com/software/), écrire **Raspberry Pi OS Lite (64-bit)**.
Dans les réglages de personnalisation : nom de machine (`bpm`), un compte avec mot de passe fort, fuseau horaire,
SSH activé (et Wi-Fi si pas de câble).

Démarrer le Pi, puis depuis un autre ordinateur :

```bash
ssh <ton-compte>@bpm.local
```

Sans réponse à `bpm.local`, lire l'adresse IP du Pi dans l'interface du routeur.

```bash
sudo apt update && sudo apt full-upgrade -y
```

```bash
uname -m   # attendu : aarch64
```

### 2. Télécharger et installer le paquet

Sur la [page des releases](https://github.com/BPM-Escrime/BPM-Escrime/releases), prendre le fichier
`BPM-Escrime-<version>-linux-arm64.deb` (pas `amd64`, pas l'AppImage). Remplacer `<version>` ci-dessous :

```bash
V=<version>
wget "https://github.com/BPM-Escrime/BPM-Escrime/releases/download/v$V/BPM-Escrime-$V-linux-arm64.deb"
```

```bash
sha256sum "BPM-Escrime-$V-linux-arm64.deb"   # comparer à l'empreinte affichée sur la page de la release
```

```bash
sudo apt install "./BPM-Escrime-$V-linux-arm64.deb"
```

Le paquet pose les unités systemd et les commandes, mais **ne crée ni le compte ni les dossiers et n'active rien**.

### 3. Créer le compte de service et les dossiers

```bash
sudo useradd --system --home-dir /var/lib/bpm-escrime --shell /usr/sbin/nologin bpm
```

```bash
sudo install -d -o root -g root -m 755 /var/lib/bpm-escrime
sudo install -d -o bpm -g bpm /var/lib/bpm-escrime/{.config,.cache,Documents,update}
sudo install -d -o root -g root -m 700 /var/lib/bpm-escrime/{staging,rollback}
```

Copie du paquet installé, nécessaire à la mise à jour depuis la console (retour arrière) :

```bash
sudo install -o root -g root -m 600 "./BPM-Escrime-$V-linux-arm64.deb" /var/lib/bpm-escrime/rollback/current.deb
```

### 4. Activer les services

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now bpm-escrime-init.service bpm-escrime-server.service bpm-escrime-update.path
```

### 5. Obtenir le mot de passe `admin`

Le mot de passe du premier démarrage s'affiche sur l'écran du Pi (`tty1`), pas dans la session SSH.
En SSH, en générer un nouveau, affiché dans le terminal :

```bash
sudo bpm-escrime-server --reset-admin-password
```

Détails : « Mot de passe `admin` » ci-dessous.

### 6. Vérifier et se connecter

```bash
systemctl status bpm-escrime-server
```

```bash
journalctl -u bpm-escrime-server -n 50 --no-pager
```

Le journal doit contenir `[Headless] Prêt` et une ligne `{"url": "…"}` avec l'empreinte du certificat.
Depuis le navigateur d'un ordinateur du même réseau, ouvrir `https://<adresse-IP-du-Pi>:8065` :

1. le navigateur signale un certificat auto-signé : comparer son empreinte à celle du journal avant de l'accepter ;
2. se connecter avec `admin` et le mot de passe lu à l'étape 5, puis en choisir un nouveau ;
3. suivre l'assistant : réseau autorisé, rôle des nouveaux comptes, récapitulatif (`docs/MODE_SERVEUR.md`).

## Réglages pour la salle

- **Adresse fixe** : réserver l'adresse IP du Pi dans le routeur (bail DHCP fixe). Les tablettes et les signets
  gardent ainsi la même adresse.
- **Réseau** : le serveur n'écoute que les interfaces privées actives **à son démarrage**. Après un changement de
  réseau : `sudo systemctl restart bpm-escrime-server`. Ne pas exposer le port sur Internet.
- **Heure** : sans Internet (et sans pile d'horloge), le Pi peut être en retard. Vérifier avec `timedatectl`
  avant la compétition.
- **Chiffrement de la base** : la clé dépend d'un trousseau système, absent de Raspberry Pi OS Lite. La base peut
  alors rester **en clair** sur la carte (le journal le signale) : protéger physiquement le Pi. **À valider**.
- **Alimentation** : arrêter proprement avec `sudo poweroff` avant de débrancher.

## Dépannage

| Symptôme                                | Piste                                                                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `apt` refuse le paquet (architecture)   | `uname -m` doit donner `aarch64` ; prendre le fichier `linux-arm64.deb`.                                                            |
| Service en échec ou redémarre en boucle | `journalctl -u bpm-escrime-server -b --no-pager` ; vérifier le compte `bpm` et les dossiers (étape 3).                              |
| `bpm-escrime-init` en échec             | `journalctl -u bpm-escrime-init -b` ; le serveur ne démarre pas tant qu'il échoue.                                                  |
| Page inaccessible                       | Vérifier l'adresse (`hostname -I`), le `https://`, le port (suivant si 8065 est pris, voir le journal), puis redémarrer le service. |
| Connexion coupée aussitôt               | L'ordinateur est hors du réseau autorisé (`docs/MODE_SERVEUR.md`, « Réseau et verrou »).                                            |
| Réponse `429` à la connexion            | 5 échecs : attendre 15 minutes.                                                                                                     |

## Mettre à jour à la main

Pour l'**installation manuelle** seulement : une image se met à jour depuis la console. Il n'y a ici **aucun retour
arrière automatique**.

Sauvegarder d'abord (console → « Créer une sauvegarde maintenant »), télécharger le nouveau `.deb` comme à l'étape 2, puis :

```bash
sudo apt install "./BPM-Escrime-$V-linux-arm64.deb"
```

```bash
sudo systemctl daemon-reload && sudo systemctl restart bpm-escrime-server
```

Une fois `[Headless] Prêt` lu au journal (étape 6), conserver ce paquet pour le retour arrière de la console :

```bash
sudo install -o root -g root -m 600 "./BPM-Escrime-$V-linux-arm64.deb" /var/lib/bpm-escrime/rollback/current.deb
```

La mise à jour depuis la console (« Mise à jour et retour arrière ») ne propose que des versions stables.

## Contenu de l'image

- Raspberry Pi OS Lite arm64, sans bureau, sans compte avec mot de passe figé, sans clé SSH. SSH est désactivé :
  la console locale (clavier et écran) reste l'accès administrateur.
- Le paquet `bpm-escrime` de la même version que l'image (il embarque le service et l'assistant de mise à jour)
  et `unattended-upgrades`, limité aux correctifs de sécurité Debian.
- Service `bpm-escrime-server` : lance `bpm-escrime --server --headless`, redémarre en cas d'échec, tourne
  sous l'utilisateur `bpm`, données dans `/var/lib/bpm-escrime`, journal dans `journalctl -u bpm-escrime-server`.

## Mot de passe `admin`

Contrairement au mode `--server` générique (`docs/MODE_SERVEUR.md`, compte `admin` / `admin`), l'image n'a **aucun
mot de passe connu d'avance** :

- au premier démarrage, avant le service, l'unité `bpm-escrime-init` génère un mot de passe aléatoire de 16 caractères
  (sans `0`, `O`, `1`, `l`, `I`), le hache dans le fichier des comptes et l'**affiche une seule fois sur la console
  locale** (clavier et écran, `tty1`). Il n'est écrit ni dans l'image, ni dans un journal (`journalctl` compris), ni
  affiché de nouveau ;
- le premier changement du mot de passe reste obligatoire : lis le mot de passe sur l'écran du Pi avant de brancher le
  serveur sur le réseau de la salle ;
- sans écran, ou mot de passe perdu avant son premier changement : sur le Pi, en root,
  `sudo bpm-escrime-server --reset-admin-password` arrête le service, génère un nouveau mot de passe, l'affiche une
  fois sur ce terminal et relance le service. Il n'existe aucune réinitialisation par le réseau ;
- la réinitialisation ne recrée pas le compte `admin` tant qu'un autre compte existe ; elle remet la marque « mot de
  passe à changer ».

L'affichage sur la console (ordre avec `getty`, `tty1`) et la commande de réinitialisation **restent à valider** sur un Raspberry Pi réel. Le moteur ne crée jamais `admin` / `admin` sur l'image : sans compte (fichier supprimé), l'unité d'initialisation (au démarrage suivant) ou la réinitialisation ci-dessus en recrée un, avec un nouveau mot de passe aléatoire.

Au démarrage, le serveur affiche « Compte admin : mot de passe à changer. », sans indication de mot de passe.

## Mise à jour et retour arrière

Le serveur (utilisateur `bpm`, sans droit root) vérifie le `.deb` (SHA-256, adresse de confiance), fait une
sauvegarde, puis dépose dans `/var/lib/bpm-escrime/update/` le fichier `pending.deb`, son `pending.deb.sha256` et
le marqueur `pending.backup`. Ce dossier est une boîte de dépôt : son contenu n'est jamais cru. Le fichier `pending.deb` se dépose en dernier
(l'unité se déclenche dès qu'il existe), après `pending.deb.sha256` et `pending.backup`.
L'unité `bpm-escrime-update.path` lance alors l'assistant root `bpm-escrime-apply-update` :

1. il copie le dépôt dans `staging/` (réservé à root), refuse un lien symbolique, un fichier non régulier ou
   l'absence de `pending.backup`, puis revérifie le SHA-256 de la copie ; en cas d'écart, rien n'est installé ;
2. il refuse sans paquet précédent conservé (`rollback/current.deb`, réservé à root) ;
3. il installe, redémarre le service, puis attend la ligne `[Headless] Prêt` pendant 120 s ;
4. sans cette ligne, il réinstalle le paquet précédent et redémarre.

Si l'assistant est interrompu (coupure de courant), le dépôt restant relance l'unité au démarrage suivant.

Le retour arrière ne restaure pas les données. La sauvegarde faite avant la mise à jour est gardée sur le serveur
(fichier daté, les 3 plus récentes, dossier `avant-mise-a-jour/` du dossier de sauvegarde) ; sa restauration depuis la
console est décrite ci-dessous. Les causes sont écrites dans le journal ordinaire : `journalctl -t bpm-escrime-update`.

### Créer une sauvegarde depuis la console

Dans la section « Sauvegardes du serveur », le bouton « Créer une sauvegarde maintenant » (compte `admin`) fait une copie
datée de la base dans le dossier `a-la-demande/` du dossier de sauvegarde ; les 10 plus récentes sont gardées. Elle ne
demande rien au serveur (épreuves et tablettes continuent), mais elle est refusée s'il reste moins de trois fois la taille
de la base d'espace libre, ou pendant une restauration. La copie apparaît dans la liste et se restaure comme les autres.

Pour déplacer les épreuves vers un autre Raspberry Pi, utiliser l'archive chiffrée (Paramètres → confidentialité, export
de toute la base avec mot de passe) puis son ouverture sur le nouveau Pi. Depuis la console web, les gros fichiers (archive
`.bpm`, archives de licenciés, photos, import Mode Club) partent par une route HTTP authentifiée, jusqu'à 100 Mio, un
envoi à la fois ; un deuxième envoi simultané est refusé (« Un autre envoi de fichier est en cours »). Les listes
fédérales et la chorégraphie artistique restent limitées à environ 750 Ko depuis le navigateur. La durée et la mémoire
d'un envoi de 100 Mio restent à mesurer sur un Pi réel. L'ouverture d'une archive ne change pas
les réglages du Pi neuf (HTTPS, interface d'écoute, dossiers, rôle par défaut) : ils restent ceux du Pi.

### Restaurer une sauvegarde depuis la console

Dans la console web (Paramètres → mode serveur), la liste « Sauvegardes du serveur » montre les copies d'avant mise à
jour et d'avant restauration (les 3 plus récentes de chaque sorte) et celles faites à la demande. Un compte `admin` peut en restaurer une :

- **Restauré** : tout le contenu de la base (épreuves, tireurs, salles et appareils, Mode Club…) revient à l'état de la copie.
- **Conservé** : les réglages du poste et les comptes gardent leurs valeurs d'aujourd'hui. Une personne effacée ou
  anonymisée depuis la copie peut réapparaître.
- **Filet** : une copie de l'état actuel est faite d'abord (dossier `avant-restauration/`). Si elle échoue, rien n'est remplacé.
  Une restauration erronée s'annule en restaurant cette copie.
- **Refus** : si une épreuve est ouverte ou servie aux tablettes, si le serveur distant est actif, si une mise à jour du
  serveur est en attente ou si une autre session est connectée, il faut d'abord fermer l'épreuve, arrêter le serveur distant et déconnecter les autres sessions.
- Le serveur redémarre ensuite : la console est indisponible un court instant. Le compte auteur est écrit au journal ordinaire.

Le serveur prépare lui-même le dépôt : il interroge les versions publiées, retient la dernière version **stable** avec
un paquet arm64 et son empreinte SHA-256 publiée (sans empreinte : refusé), télécharge depuis une adresse de confiance,
vérifie l'empreinte, **fait la sauvegarde**, puis écrit `pending.deb.sha256`, `pending.backup` et enfin `pending.deb`.
Au moindre échec (réseau, empreinte, sauvegarde), rien n'est déposé. Il n'installe rien lui-même.

La mise à jour n'est jamais installée sans action d'un compte `admin`. Le canal de développement n'est jamais
proposé sur l'image.

## Construire l'image

L'étage pi-gen (arm64, exporté par `EXPORT_IMAGE`) est dans `packaging/pi/pi-gen/stage-bpm/`. Le `.deb` arm64 de la release est posé à côté de l'étage par la CI.
L'image est produite par la CI, jamais à la main : après la création d'une release **stable** `vX.Y.Z`, le workflow
« Image Raspberry Pi » télécharge le `.deb` arm64 de cette release, en vérifie la somme SHA-256 publiée par GitHub,
construit l'image avec pi-gen et joint à la release `BPM-Escrime-X.Y.Z-raspberrypi-arm64.img.xz` et son `.sha256`.
Une pré-release (`-dev`, `-rc`) ne donne jamais d'image. Il peut aussi être lancé à la main pour une release stable
existante (Actions → « Image Raspberry Pi » → tag).

Avant le premier lancement, un mainteneur renseigne la variable de dépôt `PI_GEN_REF` : le SHA complet (40 caractères)
du commit de pi-gen à utiliser. Sans elle, le workflow s'arrête, car aucune version flottante n'est acceptée. L'image
est construite sur un exécuteur arm64 de GitHub. **À valider** : une première exécution complète, puis l'image sur un
Raspberry Pi 4 et 5.
