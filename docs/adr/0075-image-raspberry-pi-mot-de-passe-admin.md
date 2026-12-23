# ADR-0075 — Image Raspberry Pi : mot de passe `admin` généré à l'installation

- **Statut** : Acceptée (merge de la PR #2777, 2026-12-14, par le mainteneur) ; avant : Proposée ; choix A validé par le mainteneur le 2026-12-14. Amende ADR-0060 et ADR-0029 (compte `admin` initial), pour l'image Raspberry Pi uniquement. Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge).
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
3. **Affichage unique, console seulement** : le mot de passe est affiché une fois sur la console locale (tty) au premier démarrage. Il n'est écrit dans aucun journal système (ni `journalctl`, ni fichier de log) et n'est jamais réaffiché. Sans écran, il n'est pas affiché : la réinitialisation par root (point 4) le régénère.
4. **Réinitialisation** : par un shell root sur le Pi, via une commande du paquet (`bpm-escrime-server --reset-admin-password`), qui régénère le mot de passe et l'affiche une fois. Pas de réinitialisation par le réseau. Cette commande relève d'un lot à ouvrir dans #2457.
5. **Avertissement de démarrage** : sur l'image Raspberry Pi, l'avertissement « compte admin avec le mot de passe par défaut » de ADR-0060 devient « compte admin : mot de passe à changer », sans indication de mot de passe.
6. **Réinitialisation et compte supprimé** : la commande de réinitialisation remet la marque `mustChangePassword`. Elle ne recrée le compte `admin` que si aucun compte actif n'existe ; tant qu'un compte actif existe, `admin` n'est pas recréé (règle de ADR-0060).
7. **Inchangé** : les droits, les portées et le RBAC (ADR-0054), la route de changement de mot de passe, `assertPasswordStrength` et le refus de `admin` comme nouveau mot de passe (ADR-0060).

## Conséquences

- Le mot de passe n'existe qu'une fois, sur la console locale du Pi. L'organisateur doit le lire au premier démarrage, avant de brancher le serveur sur le réseau de la salle ou depuis la boucle locale. Pas d'écran : la réinitialisation par root est le seul recours.
- Si le mot de passe est perdu avant le premier changement, la récupération exige un accès root sur le Pi. Le réseau ne suffit pas.
- Interdit : écrire le mot de passe généré dans l'image, dans un fichier du service, même lisible par root seul (seul le hash y est écrit), dans un journal système ou dans un journal réseau ; réinitialiser le mot de passe depuis le réseau.

## Alternatives écartées

- **Mot de passe commun à tous les Pi** (figé dans l'image) : une seule fuite ouvre tous les postes.
- **Variable `BPM_ADMIN_PASSWORD`** : déjà écartée par ADR-0060 ; elle oblige à configurer avant le premier démarrage.
- **Jeton de premier accès pour tout `--server`** : renverse le principe validé de ADR-0060 ; hors périmètre du choix A.
