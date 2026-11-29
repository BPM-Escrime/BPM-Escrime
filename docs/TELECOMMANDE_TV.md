# Télécommande TV : guide d'utilisation

> Architecture et opérations techniques :
> [SAISIE_DISTANTE_TECHNIQUE.md](SAISIE_DISTANTE_TECHNIQUE.md#9-télécommande-tv--architecture).
> Mise en place de la saisie distante : [REMOTE_SCORE_GUIDE.md](../REMOTE_SCORE_GUIDE.md).

Fonctionnalité accessible via **Outils → Télécommande TV** depuis n'importe quelle phase de
compétition.

---

## Vue d'ensemble

La télécommande TV permet de piloter tous les écrans connectés à BPM - Escrime (TV Android,
Xiaomi TV Stick, PC secondaire) depuis le poste organisateur, sans installation
supplémentaire. Elle utilise le même serveur que les tablettes des arbitres : les écrans
s'y connectent par leur navigateur.

---

## Pages disponibles sur les TV

| Adresse | Description |
|-----|-------------|
| `/arene1`, `/arene2`, … | Affichage d'arène (match en cours, score, chrono) |
| `/kiosk` | Écran public rotatif (classements, poules, tableau) |
| `/lobby` | Page d'attente neutre : la TV attend son affectation |
| `/` | Redirige vers `/lobby` (accueil des écrans) |

### Page Lobby (`/lobby`)

Utilisez cette adresse pour les TV dont l'affectation n'est pas encore décidée. La TV affiche
« En attente d'affectation » et apparaît dans le panneau de contrôle avec le type **Lobby**.
Depuis le panneau, l'organisateur lui assigne ensuite une arène d'un clic.

![Page d'attente d'une TV (lobby)](screenshots/30-accueil-ecrans.png)

---

## Panneau de contrôle

### Accès

La saisie distante doit être **démarrée** (onglet Saisie distante de la compétition). Le
panneau est accessible depuis n'importe quelle phase via **Outils → Télécommande TV**.

Le bouton **Verrouiller** protège le panneau contre les fausses manœuvres : les actions sont
désactivées jusqu'à un clic sur **Verrouillé**.

### Liste des écrans

Chaque écran connecté est affiché avec :
- **Indicateur de statut** : vert (moins de 35 s), orange (35 s à 2 min), gris (hors ligne)
- **Type** : Arène 1, Lobby, Kiosque, Public, etc.
- **Adresse réseau** et heure du dernier signe de vie

### Actions par écran

| Contrôle | Effet |
|----------|-------|
| **Sélecteur d'arène** (Lobby / Arène 1…N) | Affecte immédiatement l'écran à la vue sélectionnée |
| **↻** | Force le rechargement de la page |
| **▾** (menu) | Navigation vers n'importe quelle vue (lobby, arènes, kiosque, classement) |
| **⇄** | Sélectionne l'écran pour une permutation |

### Actions globales

| Bouton | Effet |
|--------|-------|
| **Actualiser** | Rafraîchit la liste des écrans connectés |
| **Tout actualiser** | Recharge la page de tous les écrans |
| **Envoyer** (message) | Affiche un bandeau texte en bas de tous les écrans |

### Permuter deux arènes

1. Cliquer **⇄** sur le premier écran (il est surligné)
2. Cliquer **⇄** sur le second écran
3. Un bandeau s'affiche en bas du panneau pour annoncer la permutation, par exemple
   « Arène 1 ↔ Arène 2 »
4. Cliquer **Confirmer** : les deux TV passent simultanément à la vue de l'autre
5. **Annuler** vide la sélection sans rien envoyer

> Fonctionne aussi entre un écran Arène et un écran Lobby.

### Message global

Saisir un texte, choisir la durée (3 / 5 / 10 / 30 / 60 s) et cliquer **Envoyer**. Un bandeau
translucide apparaît en bas de **tous** les écrans connectés pendant la durée indiquée.

---

## Dépannage

| Problème | Solution |
|----------|----------|
| L'écran n'apparaît pas dans la liste | Vérifier que la saisie distante est démarrée (onglet Saisie distante) |
| L'écran est gris (hors ligne) | La TV a fermé le navigateur ou perdu le Wi-Fi : le signe de vie envoyé toutes les 30 s n'est plus reçu |
| Le rafraîchissement ne fonctionne pas | La TV a quitté la page BPM - Escrime ; ouvrir à la main l'adresse `/lobby` pour la reconnecter |
| La commande « Naviguer » change l'adresse mais la TV reste blanche | L'arène demandée n'existe pas sur le serveur : vérifier le nombre de pistes configuré |
