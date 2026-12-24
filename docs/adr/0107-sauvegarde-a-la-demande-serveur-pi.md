# ADR-0107 — Serveur Pi : sauvegarde à la demande depuis la console

- **Statut** : Proposée ; décidée le 2026-12-24 par Claude sur délégation du mainteneur (« Oui fais ce qui te semble mieux », #2776). Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge)
- **Date** : 2026-12-24
- **Tickets** : #2776 (épique Raspberry Pi, critère « une sauvegarde créée depuis la console se restaure depuis la console »)
- **Complète** : [ADR-0106](0106-restauration-sauvegarde-avant-mise-a-jour.md) (liste et restauration des copies), [ADR-0095](0095-image-raspberry-pi-paquet-deb-mises-a-jour.md) § 5 (copie datée), [ADR-0096](0096-roles-par-defaut-dernier-administrateur-serveur.md) § 5 (journal avec le compte auteur). Pas d'outil MCP (règle de l'en-tête d'ADR-0095). S'applique après le merge

## Contexte

Depuis ADR-0106 la console liste et restaure deux sortes de copies : « avant mise à jour » et « avant restauration ». Toutes deux sont faites **par le serveur**, à l'occasion d'un autre geste. L'`admin` n'a aucun moyen de créer lui-même une sauvegarde de la salle avant une manipulation risquée (tournoi, import, changement de formule), alors que le critère de recette de #2776 parle d'une « sauvegarde créée depuis la console ».

## Décision

1. **Une commande du contrat** `createServerBackup`, nommée selon ADR-0008 (verbe + objet), droit `station:admin`, sans outil MCP, sans entrée, qui retourne `{ name }` (nom de la copie créée). Réservée à l'image Raspberry Pi (`BPM_ESCRIME_IMAGE=1`) comme ADR-0106 § 1 : ailleurs, code `unavailable`.
2. **Copie datée** de la base courante dans `a-la-demande/` du dossier de sauvegarde, même mécanisme et même nommage que `avant-mise-a-jour/` (préfixe propre). **Les 10 plus récentes sont gardées** ; la rotation se fait après l'écriture et ne supprime jamais la copie qui vient d'être créée.
3. **Pas de refus si le serveur est utilisé** : la copie est une lecture de la base, faite par le moteur (`exportToFile`, après `saveAsync`), qui ne touche ni la base ni les tablettes. Seul l'espace disque limite : si l'espace libre est inférieur à **deux fois la taille de la base**, la commande est refusée par le code `backup_no_space` (catégorie `conflict`, message en français), ajouté au catalogue (ADR-0009) puis `npm run docs:mcp`. Aucune copie partielle n'est laissée : en cas d'échec d'écriture le fichier temporaire est supprimé et la commande retourne `internal`.
4. **Liste et restauration inchangées** : `listServerBackups` (ADR-0106 § 1) gagne la sorte `kind: 'manual'` pour `a-la-demande/` ; `restoreServerBackup` accepte ces noms **relus dans la liste du serveur** (jamais un chemin), avec toutes les règles d'ADR-0106 (§ 2 à 7). _(Amende ADR-0106 § 1 : ajoute `manual` aux valeurs de `kind`.)_
5. **Pas de téléchargement ni de dépôt de fichier** : la console ne sort ni n'entre aucune copie (chemin, base64, upload). Un fichier de base hors du serveur échappe au chiffrement du poste et au droit à l'effacement (docs/RGPD_TECHNIQUE.md). Si ce besoin apparaît (copie hors du Pi), il passera par les fichiers de données chiffrés (`.bpm`, ADR-0022) et sa propre ADR.
6. **Journal** : création réussie ou échouée au journal ordinaire (logger), avec **le compte auteur et le nom de la copie, identifiants seulement** (ADR-0096 § 5). Le journal de sécurité (ADR-0054 § 8) n'est pas étendu, comme ADR-0106 § 6.
7. **Console** : dans la section « Sauvegardes » (visible seulement sur l'image), un bouton « Créer une sauvegarde maintenant » sans confirmation (geste sans risque), message de réussite avec la date, erreurs traduites par leur code (jamais le message brut), liste rafraîchie ; textes dans les 10 langues, `npm run docs:i18n`. Guide « Installer un serveur Raspberry Pi » mis à jour (sans numéro d'ADR ni chemin `src/`).

## Alternatives écartées

- **Téléchargement de la copie par le navigateur** : écarté (point 5) : sort la base du chiffrement du poste sans cadre RGPD.
- **Sauvegarde planifiée** : hors besoin du critère de recette ; l'autosave (toutes les 2 minutes) et les copies avant mise à jour couvrent déjà le quotidien.
- **Refuser pendant une épreuve ouverte** : inutile, la copie ne modifie rien ; l'`admin` veut justement sauvegarder avant d'agir en salle.
- **Sans limite de copies** : écarté, la carte SD se remplirait ; 10 couvrent une journée de gestes risqués.

## Conséquences

- Le critère « sauvegarde créée depuis la console, restaurée depuis la console » devient vérifiable de bout en bout (reste à tester sur un Pi réel).
- Une copie manuelle est une copie de la base : mêmes réserves que ADR-0106 (protection des fichiers, retour d'une personne effacée).
- Tests exigés avec le code : création (copie datée dans `a-la-demande/`, nom retourné, relue par `listServerBackups` avec `kind: 'manual'`), rotation à 10 sans supprimer la copie créée, refus faute d'espace (`backup_no_space`, aucune copie laissée), échec d'écriture sans fichier partiel, hors image `unavailable`, rôle autre qu'`admin` refusé, aucune opération MCP, pas de chemin accepté, journal avec compte et nom, restauration d'une copie manuelle de bout en bout, bouton de la console (succès, erreur traduite, liste rafraîchie).
