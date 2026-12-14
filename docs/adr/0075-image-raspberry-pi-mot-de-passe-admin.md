# ADR-0075 — Image Raspberry Pi : mot de passe `admin` généré à l'installation

- **Statut** : Proposée ; choix A validé par le mainteneur le 2026-12-14. Amende ADR-0060 sur un seul point (compte `admin` initial), pour l'image Raspberry Pi uniquement. Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge).
- **Date** : 2026-12-14
- **Tickets** : #2776 (épique Raspberry Pi), #2457 (paquet systemd), #2578 (mode serveur)
- **Amende** : ADR-0060, section « Compte `admin` initial », pour l'image Raspberry Pi seulement.

## Contexte

ADR-0060 fixe le compte initial `admin` / `admin` pour tout `--server`, avec changement obligatoire à la première connexion. Sur un Raspberry Pi branché au réseau de la salle, ce mot de passe connu laisse une fenêtre : entre le premier démarrage et le premier changement, quiconque joint le port peut prendre le poste.

Le mainteneur garde le compte `admin` par défaut pour le mode `--server` générique. Il demande un mot de passe propre à chaque appareil pour l'image Raspberry Pi.

## Décision

1. **Hors image Raspberry Pi** : ADR-0060 inchangée. `admin` / `admin`, marque `mustChangePassword`, changement forcé.
2. **Image Raspberry Pi** (paquet systemd de #2457) : au premier démarrage, avant le lancement du service, un script du paquet génère un mot de passe aléatoire pour `admin`.
   - Longueur 16 caractères minimum, alphabet sans caractères ambigus (`0`, `O`, `1`, `l`, `I`).
   - Généré sur l'appareil, jamais figé dans l'image : deux Pi ne partagent pas de mot de passe.
   - Haché (scrypt) dans le fichier de comptes, comme en ADR-0060. Jamais écrit en clair dans un fichier du service.
   - La marque `mustChangePassword` reste posée : le premier changement reste obligatoire.
3. **Affichage unique** : le mot de passe est affiché une fois sur la console locale et dans `journalctl -u bpm-escrime-server` au premier démarrage. Il n'est plus réaffiché ensuite.
4. **Réinitialisation** : par un shell root sur le Pi, via une commande du paquet (`bpm-escrime-server --reset-admin-password`), qui régénère le mot de passe et l'affiche une fois. Pas de réinitialisation par le réseau. Cette commande relève d'un lot à ouvrir dans #2457.
5. **Avertissement de démarrage** : sur l'image Raspberry Pi, l'avertissement « compte admin avec le mot de passe par défaut » de ADR-0060 devient « compte admin : mot de passe à changer », sans indication de mot de passe.
6. **Réinitialisation et compte supprimé** : la commande de réinitialisation remet la marque `mustChangePassword` et ne crée le compte `admin` que s'il n'existe plus, par la même règle que ADR-0060 (jamais recréé tant qu'un compte existe).
7. **Inchangé** : les droits, les portées et le RBAC (ADR-0054), la route de changement de mot de passe, `assertPasswordStrength` et le refus de `admin` comme nouveau mot de passe (ADR-0060).

## Conséquences

- Le mot de passe n'existe qu'une fois, sur la console ou dans le journal du Pi. L'organisateur doit le lire au premier démarrage, avant de brancher le serveur sur le réseau de la salle ou depuis la boucle locale.
- Si le mot de passe est perdu avant le premier changement, la récupération exige un accès root sur le Pi. Le réseau ne suffit pas.
- Interdit : écrire le mot de passe généré dans l'image, dans un fichier lisible hors root, ou dans un journal réseau ; réinitialiser le mot de passe depuis le réseau.

## Alternatives écartées

- **Mot de passe commun à tous les Pi** (figé dans l'image) : une seule fuite ouvre tous les postes.
- **Variable `BPM_ADMIN_PASSWORD`** : déjà écartée par ADR-0060 ; elle oblige à configurer avant le premier démarrage.
- **Jeton de premier accès pour tout `--server`** : renverse le principe validé de ADR-0060 ; hors périmètre du choix A.
