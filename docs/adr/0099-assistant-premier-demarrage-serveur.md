# ADR-0099 — Assistant de premier démarrage du serveur : sous-réseau autorisé et rôle par défaut

- **Statut** : Acceptée (merge de la PR #2892, 2026-12-18, par le mainteneur) ; avant : Proposée ; décidée le 2026-12-18 par Claude sur délégation du mainteneur (« Rédige et décide pour moi », #2776, assistant de premier démarrage choisi comme prochain lot le 2026-12-18). Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge).
- **Date** : 2026-12-18
- **Tickets** : #2776 (épique Raspberry Pi), #2578 (mode serveur)
- **Complète** : [ADR-0080](0080-administration-distante-par-defaut-mode-serveur.md) (point 2 : sous-réseau saisi à l'assistant), [ADR-0096](0096-roles-par-defaut-dernier-administrateur-serveur.md) (§ 2 : rôle par défaut, opérations `getDefaultAccountRole` et `setDefaultAccountRole`), [ADR-0075](0075-image-raspberry-pi-mot-de-passe-admin.md) et [ADR-0060](0060-mode-serveur-application-web.md) (mot de passe initial). N'amende aucune phrase existante. **Dépend** des PR #2882 (ADR-0080 amendée) et #2891 (ADR-0096 amendée, opérations du rôle par défaut), à merger avant le lot de code de cette ADR.

## Contexte

ADR-0080 et ADR-0096 renvoient à « l'assistant de premier démarrage » : saisie du sous-réseau autorisé, choix du rôle par défaut des nouveaux comptes. Cet assistant n'existe pas. Aujourd'hui, en `--server`, le sous-réseau est le repli d'ADR-0080, le rôle par défaut vaut `assistant`, et le seul écran de premier démarrage est le changement obligatoire du mot de passe initial (ADR-0060). En `--server`, `station-server.json` (activé, port, HTTPS) n'est ni lu ni écrit : ces réglages suivent la ligne de commande (ADR-0029 amendée par ADR-0060). Cette règle ne vise que ce fichier et ces trois réglages ; le sous-réseau n'en fait pas partie et ne peut pas y être rangé sans la changer.

## Décision

1. **L'assistant est un écran de l'application web du poste** (`--server`, ADR-0060), servi au seul compte `admin` (ADR-0054 : `station:admin`). Une fois connecté (sur l'image Raspberry Pi, avec le mot de passe lu à la console, ADR-0075 inchangé), l'`admin` n'a besoin ni de console, ni de SSH, ni de clavier pour le terminer (critère #2776).
2. **Déclenchement** : après le changement obligatoire du mot de passe initial, tant que l'assistant n'est pas terminé. « Plus tard » le masque pour la session ; il revient à la connexion suivante de l'`admin`. Il n'est jamais imposé à un autre rôle, et ne bloque aucune autre fonction.
3. **Trois étapes passables et un comportement de l'écran de création de compte** :
   - **Sous-réseau autorisé** : une plage en notation CIDR (de /8 à /32), proposée à partir des interfaces privées actives. Une plage publique est refusée ; il n'existe pas de valeur « tout » (ADR-0080). La plage doit contenir l'adresse du navigateur qui la saisit, sinon refus (pas de verrouillage de l'administrateur par lui-même).
   - **Rôle par défaut des nouveaux comptes** : l'écran appelle `setDefaultAccountRole` (ADR-0096 § 2, droit `station:manage_accounts`, mêmes refus) ; l'assistant n'ajoute aucun second chemin d'écriture de ce réglage.
   - **Présélection à la création de compte** : l'écran de création de compte présélectionne le rôle lu par `getDefaultAccountRole` (ADR-0096 § 2). Il ne l'applique à aucun compte existant et n'attribue aucun droit.
   - **Récapitulatif** : adresse du serveur, sous-réseau retenu, rôle par défaut.
4. **Stockage** : un fichier `<userData>/station-setup.json` (`allowedSubnet`, `completedAt`), distinct de `station-server.json` dont la règle d'ADR-0029 n'est pas touchée. Il est lu au démarrage de `--server` ; écrit seulement par la commande de l'assistant. Un fichier absent ou illisible vaut « assistant à faire, repli ADR-0080 ».
5. **Application du sous-réseau** : écrit, il s'applique sans redémarrage du poste : le serveur relit la plage à chaque connexion et à chaque requête, et ferme les connexions ouvertes dont l'adresse sort de la nouvelle plage (ADR-0080 point 2 : refus même avec un jeton valide). Une plage invalide au rechargement revient au repli, jamais à « tout ».
6. **Contrat** (ADR-0008) : requête `getFirstSetup` (état : à faire ou terminé, plage retenue, plages proposées) ; commande `completeFirstSetup` (`allowedSubnet` facultatif : écrit la plage et marque l'assistant terminé ; elle n'écrit ni rôle ni mot de passe). Droit `station:admin`, servies au seul rôle `admin` en `--server` (ADR-0060). Erreurs : codes existants (`invalid_input`, `permission_denied` ; ceux de `setDefaultAccountRole` pour le rôle) ; aucun nouveau code. Pas d'outil MCP pour ces commandes.
7. **Journal** : l'achèvement de l'assistant est écrit au journal ordinaire (logger) avec le sous-réseau retenu, sans mot de passe ; pas au journal de sécurité (ADR-0054 § 8 inchangé).
8. **Preuves exigées** (tests du lot, avant push) : plage publique refusée ; plage qui exclut l'adresse du navigateur refusée ; plage valide appliquée sans redémarrage, connexion ouverte hors plage fermée ; fichier illisible = repli ; commande refusée à tout rôle autre qu'`admin` ; « plus tard » ne marque pas l'assistant terminé ; chaînes de l'écran dans les 10 langues (`check:i18n`).

## Conséquences

- Pas de migration de base : le sous-réseau est dans un fichier du poste, le rôle par défaut dans les réglages existants.
- Le dépôt du fichier est de la config du poste : il suit la sauvegarde du dossier de données ; il ne contient aucun secret.
- Interdit : une plage « tout » ou publique ; un assistant qui change un mot de passe, un rôle ou un droit hors des opérations existantes (`setDefaultAccountRole` pour le rôle) ; décider un droit dans l'écran.
- Lots de code (après acceptation) : domaine pur (validation de la plage, proposition), commande et requête du contrat, lecture au démarrage du serveur, écran web de l'assistant, présélection dans l'écran de création de compte, i18n, docs `MODE_SERVEUR.md`.

## Alternatives écartées

- **Ranger la plage dans `station-server.json`** : exige d'amender ADR-0029 / ADR-0060 (fichier ni lu ni écrit en `--server`). Écarté.
- **Assistant à la console du Pi** : contraire au critère « aucune autre action sur le Pi » (#2776). Écarté.
- **Plage appliquée au prochain redémarrage seulement** : l'organisateur ne voit pas l'effet de son réglage ; risque de croire le réseau fermé. Écarté.
- **Assistant bloquant** : empêche de travailler tant qu'il n'est pas fini. Le repli d'ADR-0080 suffit. Écarté.
