# Serveur de salle avec Docker

Ce guide installe BPM - Escrime en serveur sans écran dans un conteneur Docker. Les autres appareils de la salle
l'utilisent depuis un navigateur.

## Ce qu'il faut

- Un ordinateur **Linux** avec Docker Engine et Docker Compose v2 (`docker compose version`).
- `git`, un accès Internet pour la construction, environ 5 Go libres (l'image pèse environ 2,6 Go).
- Le port **8065** libre et ouvert dans le pare-feu de la machine.

L'image n'est pas publiée : elle se construit à partir des sources.

## Installer

> Le serveur est accessible du réseau dès son démarrage. Tant que le mot de passe `admin` n'est pas changé, construisez
> l'image (`docker compose -f docker/docker-compose.yml build`), débranchez la machine du réseau de la salle, puis
> démarrez.

```bash
git clone https://github.com/BPM-Escrime/BPM-Escrime.git
cd BPM-Escrime
docker compose -f docker/docker-compose.yml up -d --build
docker compose -f docker/docker-compose.yml logs -f
```

Le journal affiche `Mode serveur en marche sur le port 8065`, les adresses écoutées et l'empreinte du certificat.
Les messages `Failed to connect to the bus` sont sans conséquence.

## Première connexion

> **Avant de brancher la machine sur le réseau de la salle**, changez le mot de passe `admin`. Tant qu'il ne l'est
> pas, toute personne qui atteint le port peut le changer à votre place.

1. Sur la machine elle-même, ouvrez `https://127.0.0.1:8065` (sans écran : `ssh -L 8065:127.0.0.1:8065 utilisateur@machine`
   depuis votre ordinateur, puis la même adresse).
2. Acceptez l'avertissement du navigateur : le certificat est auto-signé. Comparez son empreinte à celle du journal.
3. Connectez-vous avec `admin` / `admin`, puis choisissez un nouveau mot de passe.
4. Suivez l'assistant, ou passez l'étape « Réseau autorisé » si vous êtes connecté depuis la machine.

Depuis les autres appareils : `https://<adresse IP de la machine>:8065`. L'adresse écrite dans la ligne `"url"` du
journal peut être celle d'une interface de Docker (`172.17…`) : utilisez l'adresse de la machine sur le réseau de la
salle (`hostname -I`).

Les comptes, les droits et l'assistant sont décrits dans le [mode serveur](MODE_SERVEUR.md).

## Réseau

Le fichier Compose utilise le réseau de l'hôte (`network_mode: host`). Le serveur écoute la boucle locale et les
interfaces à adresse privée de la machine, jamais une interface à adresse publique.

N'utilisez pas la publication de port (`-p 8065:8065` ou `ports:`) pour la salle : le serveur n'admet que son propre
sous-réseau, celui du conteneur, et coupe les connexions des autres appareils. Seul l'accès depuis la machine
elle-même fonctionne alors.

Docker Desktop (Windows, macOS) n'a pas été vérifié : préférez-y l'application de bureau ([installation](../INSTALLATION.md)).

La saisie sur tablette (port 8066 et suivants) et les appareils de piste n'ont pas été vérifiés dans le conteneur.

## Données

Tout est dans le volume `bpm-data`, monté sur `/data` : base, comptes, certificat, sauvegardes automatiques
(`/data/BPM - Escrime/`). Il survit à la reconstruction de l'image.

La base est chiffrée, mais le conteneur n'a pas de trousseau système : la clé est dans le même volume. **Traitez le
volume et ses copies comme des données en clair** (voir [RGPD](RGPD.md)).

### Sauvegarder

```bash
docker compose -f docker/docker-compose.yml stop
docker run --rm -v bpm-data:/data:ro -v "$PWD":/backup debian:bookworm-slim \
  tar czf /backup/bpm-data.tar.gz -C /data .
docker compose -f docker/docker-compose.yml start
```

### Restaurer

La commande **efface** le contenu actuel du volume.

```bash
docker compose -f docker/docker-compose.yml stop
docker run --rm -v bpm-data:/data -v "$PWD":/backup:ro debian:bookworm-slim \
  sh -c 'find /data -mindepth 1 -delete && tar xzpf /backup/bpm-data.tar.gz -C /data'
docker compose -f docker/docker-compose.yml start
```

## Mettre à jour

Faites d'abord une sauvegarde, puis :

```bash
git pull
docker compose -f docker/docker-compose.yml up -d --build
```

## Arrêter, supprimer

```bash
docker compose -f docker/docker-compose.yml down       # garde les données
docker compose -f docker/docker-compose.yml down -v    # efface aussi le volume bpm-data
```

## Dépannage

| Symptôme                                                  | Cause et solution                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| La page ne s'ouvre que sur la machine                     | Port publié au lieu du réseau de l'hôte (voir « Réseau »), ou pare-feu, ou plage de l'assistant trop étroite. |
| L'adresse change de port (8066…)                          | 8065 était occupé : le serveur a pris le suivant. Voir le journal.                                            |
| État `unhealthy`                                          | Le port 8065 ne répond pas : lire `docker compose -f docker/docker-compose.yml logs`.                         |
| `429` à la connexion                                      | 5 échecs : attendre 15 minutes.                                                                               |
| Mot de passe `admin` perdu, aucun autre compte utilisable | Réinitialiser les comptes (ci-dessous).                                                                       |

Réinitialiser les comptes supprime **tous les comptes** (pas les épreuves) ; `admin` / `admin` est recréé au démarrage.

```bash
docker compose -f docker/docker-compose.yml stop
docker compose -f docker/docker-compose.yml run --rm --entrypoint rm bpm /data/station-accounts.json
docker compose -f docker/docker-compose.yml start
```
