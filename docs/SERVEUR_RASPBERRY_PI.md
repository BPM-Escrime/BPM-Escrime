# Installer un serveur Raspberry Pi

Serveur de salle sans écran, administrable depuis un navigateur (mode `--server`, `docs/MODE_SERVEUR.md`).
Le `.deb` arm64 de la release est la seule source : l'image Raspberry Pi l'installe, sans code propre.

> Périmètre : cette page décrit ce qui est dans `packaging/pi/`. Les étapes marquées **à valider**
> n'ont pas été exécutées sur un Raspberry Pi réel. La commande de mise à jour depuis la console web
> (téléchargement, sauvegarde et dépôt du `.deb`, canal, action d'un `admin`) n'est pas encore livrée : seul l'assistant
> d'installation l'est. Le workflow de release qui lance pi-gen n'est pas encore écrit.

## Contenu de l'image

- Raspberry Pi OS Lite arm64, sans bureau, sans compte avec mot de passe figé, sans clé SSH. SSH est désactivé :
  la console locale (clavier et écran) reste l'accès administrateur.
- Le paquet `bpm-escrime` de la même version que l'image (il embarque le service et l'assistant de mise à jour)
  et `unattended-upgrades`, limité aux correctifs de sécurité Debian.
- Service `bpm-escrime-server` : lance `bpm-escrime --server --headless`, redémarre en cas d'échec, tourne
  sous l'utilisateur `bpm`, données dans `/var/lib/bpm-escrime`, journal dans `journalctl -u bpm-escrime-server`.

## Mot de passe `admin`

Voir `docs/MODE_SERVEUR.md` : le compte `admin` doit changer son mot de passe initial à la première
connexion. Le mot de passe initial aléatoire propre à chaque image n'est **pas encore livré** : tant qu'il ne l'est pas,
ne branche pas le serveur sur un réseau non maîtrisé avant le premier changement.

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

Le retour arrière ne restaure pas les données : la sauvegarde faite avant la mise à jour reste restaurable
depuis la console. Les causes sont écrites dans le journal ordinaire : `journalctl -t bpm-escrime-update`.

La mise à jour n'est jamais installée sans action d'un compte `admin`. Le canal de développement n'est jamais
proposé sur l'image.

## Construire l'image

L'étage pi-gen (arm64, exporté par `EXPORT_IMAGE`) est dans `packaging/pi/pi-gen/stage-bpm/`. `BPM_DEB` désigne le `.deb` arm64 de la release.
L'image est produite par la CI de release, jamais à la main. L'étage refuse de construire sans `BPM_ACCEPT_DEFAULT_ADMIN` (garde volontaire). **Ne publie pas d'image avant** la livraison du mot de passe
initial aléatoire (ci-dessus) : sans lui, l'image démarre avec le compte `admin` par défaut. **À valider** sur un Raspberry Pi 4 et 5.
