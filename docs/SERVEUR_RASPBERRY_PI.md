# Installer un serveur Raspberry Pi

Serveur de salle sans écran, administrable depuis un navigateur (mode `--server`, `docs/MODE_SERVEUR.md`).
Le `.deb` arm64 de la release est la seule source : l'image Raspberry Pi l'installe, sans code propre.

> Périmètre : cette page décrit ce qui est dans `packaging/pi/`. Les étapes marquées **à valider**
> n'ont pas été exécutées sur un Raspberry Pi réel. La commande de mise à jour depuis la console web
> (téléchargement et dépôt du `.deb`) n'est pas encore livrée : seul l'assistant d'installation l'est.

## Contenu de l'image

- Raspberry Pi OS Lite arm64, sans bureau, sans compte avec mot de passe figé, sans clé SSH. SSH est désactivé :
  la console locale (clavier et écran) reste l'accès administrateur.
- Le paquet `bpm-escrime` de la même version que l'image et `unattended-upgrades` (correctifs de sécurité
  Debian seulement).
- Service `bpm-escrime-server` : lance `bpm-escrime --server --headless`, redémarre en cas d'échec, tourne
  sous l'utilisateur `bpm`, données dans `/var/lib/bpm-escrime`, journal dans `journalctl -u bpm-escrime-server`.

## Mot de passe `admin`

Voir `docs/MODE_SERVEUR.md` : le mot de passe initial est affiché à la console et doit être changé à la
première connexion. Il n'est jamais écrit dans le journal.

## Mise à jour et retour arrière

Le serveur (utilisateur `bpm`, sans droit root) vérifie le `.deb` (SHA-256, adresse de confiance), fait une
sauvegarde, puis le dépose dans `/var/lib/bpm-escrime/update/pending.deb` avec son `pending.deb.sha256`.
L'unité `bpm-escrime-update.path` lance alors l'assistant root `bpm-escrime-apply-update` :

1. il revérifie le SHA-256 du fichier déposé ; en cas d'écart, rien n'est installé ;
2. il refuse sans paquet précédent conservé (`rollback/current.deb`) ;
3. il installe, redémarre le service, puis attend la ligne `[Headless] Prêt` pendant 120 s ;
4. sans cette ligne, il réinstalle le paquet précédent et redémarre.

Le retour arrière ne restaure pas les données : la sauvegarde faite avant la mise à jour reste restaurable
depuis la console. Les causes sont écrites dans le journal ordinaire : `journalctl -t bpm-escrime-update`.

La mise à jour n'est jamais installée sans action d'un compte `admin`. Le canal de développement n'est jamais
proposé sur l'image.

## Construire l'image

L'étage pi-gen est dans `packaging/pi/pi-gen/stage-bpm/`. `BPM_DEB` désigne le `.deb` arm64 de la release.
L'image est produite par la CI de release, jamais à la main. **À valider** sur un Raspberry Pi 4 et 5.
