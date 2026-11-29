# Piloter BPM - Escrime avec un agent IA

> Référence technique (outils, arguments, ligne de commande, fichiers) : [MCP.md](MCP.md).

## À quoi ça sert

BPM - Escrime peut dialoguer avec un **agent IA** (par exemple Claude) par l'intermédiaire d'un
serveur au standard [MCP](https://modelcontextprotocol.io), intégré à l'application. Vous
décrivez ce que vous voulez en français, l'agent consulte ou modifie la compétition à votre
place :

- faire le point sur la salle : poules en retard, pistes libres, conflits d'arbitres,
  tablettes connectées ;
- préparer une journée à partir d'un dossier de fichiers (tireurs, arbitres) ;
- conduire une épreuve : pointer, tirer les poules, affecter les arbitres, saisir des scores,
  construire le tableau, exporter les résultats ;
- préparer et suivre les séances du Mode Club.

Le serveur est **désactivé par défaut**. Tant que vous ne l'activez pas, aucun agent ne peut
accéder à l'application.

## Activer le serveur

1. Ouvrez **Paramètres → Système → Agent IA (MCP)**.
2. Cochez **Activer le serveur MCP**. L'état affiche « En marche : » suivi de l'adresse du
   serveur. Le **Port** par défaut est 8067 ; changez-le seulement s'il est déjà utilisé.
3. Pour que l'agent puisse modifier des données et pas seulement les lire, cochez **Autoriser
   l'écriture (créer une épreuve, importer des tireurs, pointer)**. Cette case n'apparaît
   qu'une fois le serveur activé et reste décochée par défaut.

### Le jeton

Le jeton est le mot de passe de l'agent. Une fois le serveur activé :

- **Afficher le jeton** / **Masquer le jeton** le révèle ou le cache ;
- **Nouveau jeton** en crée un autre et invalide l'ancien : tous les agents déjà configurés
  doivent alors être mis à jour ;
- si l'application indique « Jeton illisible dans ce contexte », le trousseau du système a
  changé ou est verrouillé : créez un nouveau jeton.

Ne diffusez pas le jeton et ne le collez pas dans un document partagé.

### Les dossiers accessibles à l'agent

Sous **Dossiers accessibles à l'agent**, l'agent ne lit des fichiers d'import et n'écrit des
exports que dans les dossiers listés. Par défaut : Documents, Téléchargements et Bureau.
**Ajouter un dossier** en ajoute un ; l'icône de corbeille à côté d'un dossier ajouté le retire.
L'agent ne peut pas modifier cette liste lui-même.

### Le journal des appels

**Journal des appels de l'agent** liste les derniers appels (heure, action, réussi ou erreur,
durée). **Actualiser** met la liste à jour.

## Brancher Claude Code (plugin)

Un plugin prêt à l'emploi accompagne le projet. Dans Claude Code :

1. `/plugin install bpm-escrime --marketplace BPM-Escrime/BPM-Escrime`
2. `/plugin configure bpm-escrime` : renseignez le **jeton** (copié depuis l'application) et, si
   vous l'avez changé, le **port**.
3. `/reload-plugins`

Le plugin ajoute trois commandes :

| Commande | Usage |
|---|---|
| `/bp-etat` | État de la salle (lecture seule) : retards, conflits d'arbitres, pistes libres, tablettes |
| `/bp-journee <dossier>` | Préparer une journée depuis un dossier de fichiers (écriture à autoriser) |
| `/bp-epreuve <épreuve>` | Conduire une épreuve : pointage, poules, scores, tableau (écriture à autoriser) |

Si l'agent répond que le jeton est refusé (erreur 401, `AUTH_HEADER_REJECTED` dans Claude Code),
le jeton est absent ou périmé : reconfigurez-le avec `/plugin configure bpm-escrime`, surtout
après un **Nouveau jeton**.

## Brancher un autre client

Tout logiciel compatible MCP en HTTP peut se connecter. Dans l'application, **Copier la
configuration (.mcp.json)** copie le bloc à coller dans le fichier de configuration du client :

```json
{
  "mcpServers": {
    "bpm-escrime": {
      "type": "http",
      "url": "http://127.0.0.1:8067/mcp",
      "headers": { "Authorization": "Bearer <votre jeton>" }
    }
  }
}
```

Le bloc copié contient déjà le bon port et le bon jeton.

## Ce que l'agent peut faire

**Toujours (lecture)** : épreuves, tireurs, classements de poules, tableau, arbitres, journées
multi-épreuves, occupation des pistes, matchs, formules, serveur distant et appareils de piste,
paramètres du poste, salles, clubs et séances de club.

**Avec « Autoriser l'écriture »** :

- créer une épreuve, importer tireurs, arbitres ou une journée complète depuis des fichiers ;
- pointer les tireurs, tirer les poules, affecter les arbitres, saisir ou annuler un score,
  construire le tableau, passer ou clore un tour, retirer ou réintégrer un tireur ;
- modifier la formule d'une épreuve, gérer les pistes de départ et leur disponibilité ;
- démarrer ou arrêter le serveur de saisie distante ;
- exporter les résultats (XML, FFF, CSV, HTML, PDF) dans un dossier autorisé ;
- créer, ouvrir, fermer, rouvrir et modifier les séances du Mode Club, et pointer les membres ;
- modifier quelques paramètres du poste (langue, thème, HTTPS et interface réseau du serveur
  distant) et déclarer des salles.

L'agent peut presque toujours **simuler** une action avant de l'exécuter : demandez-lui de vous
montrer ce qu'il ferait. Pour les épreuves par équipes, certaines étapes restent à faire à
l'écran.

## Ce que l'agent ne peut pas faire

- Se connecter depuis un autre ordinateur : le serveur n'écoute que sur le poste lui-même.
- Modifier les réglages de l'agent IA : activation, jeton, dossiers accessibles.
- Lire ou écrire en dehors des dossiers accessibles.
- Supprimer une séance du Mode Club ni y saisir des combats : cela se fait à l'écran.
- Supprimer une épreuve sans connaître son titre exact, qu'il doit redonner en confirmation.
- Voir la date de naissance, la licence ou la photo des personnes : seuls les noms sont
  accessibles (voir [RGPD.md](RGPD.md)).

## Sécurité

- Désactivé par défaut ; **local uniquement** (adresse `127.0.0.1`) : le serveur n'est pas
  visible depuis le Wi-Fi de la salle.
- Jeton obligatoire pour chaque appel ; il est conservé chiffré par le système.
- Écriture désactivée par défaut, et réservée à un choix explicite de votre part.
- Dossiers limités à une liste que seul l'organisateur modifie.
- Journal des appels consultable à tout moment.
- Ce que l'agent lit est transmis au service d'IA que vous utilisez : n'activez le serveur que
  si cela est compatible avec l'information que vous avez donnée aux personnes inscrites.
