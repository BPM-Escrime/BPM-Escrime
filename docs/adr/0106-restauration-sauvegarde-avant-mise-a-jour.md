# ADR-0106 — Serveur Pi : restauration de la sauvegarde d'avant mise à jour par la console

- **Statut** : Acceptée (merge de la PR #2974, 2026-12-23, par klinnex) ; avant : Proposée ; décidée le 2026-12-23 par Claude sur délégation du mainteneur (« Rédige et décide pour moi », #2776), après ses réponses « Base entière, admin seul » et « Copie datée avant restauration ». Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge). **Signalé en revue** : « base entière » est restreinte par le point 2 (les réglages du poste restent ceux en cours).
- **Date** : 2026-12-23
- **Tickets** : #2776 (épique Raspberry Pi)
- **Complète** : [ADR-0095](0095-image-raspberry-pi-paquet-deb-mises-a-jour.md) § 6 (restauration « par un lot distinct »), [ADR-0096](0096-roles-par-defaut-dernier-administrateur-serveur.md) § 5 (journal avec le compte auteur). Pas d'outil MCP pour ces commandes (règle de l'en-tête d'ADR-0095). S'applique après le merge de la PR #2967 (mise à jour du serveur, `BPM_ESCRIME_IMAGE`, `avant-mise-a-jour/`).

## Contexte

La mise à jour du serveur (ADR-0095 § 5, livrée par la PR #2967) fait une copie datée de la base dans `avant-mise-a-jour/` (les 3 plus récentes). Le retour arrière automatique (§ 6) ne restaure pas les données : une migration de base déjà appliquée par la nouvelle version y reste. Aujourd'hui la copie n'est utilisable que par un shell root, alors que l'épique demande un serveur administrable depuis le web.

Restaurer remplace des données de toute la salle. Deux faits de la base conditionnent la portée :

- les comptes sont **hors base** (`station-accounts.json`) : une restauration ne les touche pas ;
- les réglages du poste sont **dans** la base (table `app_settings` : langue, HTTPS distant, dossiers de l'agent, rôle par défaut des comptes, modèles de formule personnels, historique des durées de match…). Restaurés tels quels, ils reviendraient à leur ancienne valeur sans la ligne de journal d'un vrai changement (ADR-0096 § 2) et contourneraient la règle d'ADR-0030 sur les dossiers.

## Décision

1. **Deux opérations du contrat**, droit `station:admin`, sans outil MCP, nommées selon ADR-0008 : requête `listServerBackups` (nom, `kind` : `update` pour `avant-mise-a-jour/` ou `restore` pour `avant-restauration/`, date, taille) et commande `restoreServerBackup` (entrée : `name`). Réservées à l'image Raspberry Pi (`BPM_ESCRIME_IMAGE=1`) ; ailleurs, `unavailable`, comme `installServerUpdate`.
2. **Portée** : tout le contenu de la base (épreuves, tireurs, salles et leurs appareils, Mode Club…), **sauf `app_settings`**, qui garde ses valeurs en cours : elles sont recopiées dans la base restaurée avant la reprise. Les comptes ne sont pas touchés. Jamais une épreuve seule. Le client ne donne qu'un **nom** de copie, relu dans la liste du serveur : jamais de chemin, jamais de téléversement.
3. **Refus si le serveur est utilisé** : une épreuve servie aux tablettes ou ouverte à la fenêtre (`isCompetitionBusy`, qui ne voit pas les sessions web), un serveur distant actif, une **autre** session de la console ou un poste client connecté, une mise à jour du serveur en attente (dépôt `update/` non vide : l'assistant root ne l'a pas appliqué), ou une copie inutilisable (pas une base valide, schéma plus récent que celui du moteur). _(Amendé le 2026-12-23 : ajoute la mise à jour en attente comme motif de refus ; décidé par Claude sur délégation du mainteneur, « Décide pour moi et va au max ».)_ La session de l'`admin` qui lance la restauration est exclue du contrôle : le code doit pouvoir l'identifier (la liste actuelle des sessions n'a pas d'identifiant, à ajouter). Le refus passe par un code du catalogue (ADR-0009), message en français pour l'opérateur ; aucune donnée n'est touchée.
4. **Copie de sécurité avant tout remplacement** : copie datée de la base courante dans `avant-restauration/` (les 3 plus récentes, même dossier de sauvegarde et même mécanisme que `avant-mise-a-jour/`). Si cette copie échoue, la restauration est refusée et rien n'est remplacé. La rotation des copies se fait après le remplacement et ne supprime jamais la copie choisie. Une restauration erronée reste annulable en restaurant cette copie, listée avec `kind` = `restore` (point 1).
5. **Remplacement et redémarrage** : le moteur (utilisateur `bpm`, sans droit root) ferme la base, remplace le fichier par la copie choisie (écriture temporaire puis renommage, rechiffrée avec la clé du poste), recopie les `app_settings` en cours (point 2), puis **se termine avec un code non nul** que `Restart=on-failure` du service relance (ADR-0095 § 3). Au démarrage, les migrations habituelles s'appliquent. Aucun script root, aucun nouveau canal IPC.
6. **Journal** : l'opération réussie, refusée ou échouée est écrite au journal ordinaire (logger) avec **le compte auteur et le nom de la copie, identifiants seulement** (ADR-0096 § 5). « Échouée » = le remplacement a échoué après la copie de sécurité (le service redémarre sur l'ancien fichier) ; il n'y a pas d'état « annulée » : le bouton « Annuler » de la console n'envoie rien au moteur. _(Amendé le 2026-12-23 : remplace « annulée » par « échouée » et définit le terme ; décidé par Claude sur délégation du mainteneur, « Décide pour moi et va au max ».)_ Un refus hors image est journalisé avec le compte seul. Le journal de sécurité (ADR-0054 § 8) n'est pas étendu : une restauration n'est ni un refus d'accès ni un changement de compte.
7. **Console** : section « Sauvegardes » de la console web (visible seulement sur l'image) : liste datée des copies des deux dossiers, puis une confirmation explicite qui rappelle que les **données de la salle** (épreuves, tireurs, Mode Club…) reviennent à l'état de la copie, que les réglages du poste et les comptes restent ceux d'aujourd'hui, qu'une personne effacée ou anonymisée depuis la copie peut réapparaître, et que la console sera indisponible pendant le redémarrage. Textes traduits dans les 10 langues.

## Alternatives écartées

- **Restaurer une épreuve seule** : l'import d'épreuves existe déjà (fichiers de données, ADR-0022) ; la copie d'avant mise à jour sert à défaire une migration de toute la base.
- **Arrêter les tablettes puis restaurer** : écarté au profit de « Base entière, admin seul » (refus clair, plus sûr en salle).
- **Restaurer aussi `app_settings`** : écarté (point 2) : contourne le journal du rôle par défaut et la règle sur les dossiers.
- **Restaurer par un script root** : élargit la surface root de l'assistant (ADR-0095 § 5) sans besoin, la base appartient à `bpm`.
- **Étendre le journal de sécurité** : demanderait d'amender ADR-0054 § 8, ADR-0080 et ADR-0096 § 5 pour un gain faible.

## Conséquences

- La restauration est un geste de l'`admin`, sans shell ; elle reste réversible par la copie du point 4.
- Le retour arrière du paquet et la restauration des données restent deux gestes distincts : l'un ne déclenche jamais l'autre. La phrase d'ADR-0095 § 6 « le retour arrière ne restaure pas les données » reste telle quelle.
- Les copies sont, comme les sauvegardes automatiques actuelles, des copies de la base : leur protection (droits, chiffrement) et le retour d'une personne effacée (docs/RGPD_TECHNIQUE.md) ne sont pas traités ici, hors l'avertissement du point 7.
- ADR-0095 § 6 (« livrée par un lot distinct, non encore écrit ») est amendée par le lot de code, avec l'accord du mainteneur.
- Tests exigés avec le code : refus (épreuve occupée, serveur distant actif, autre session ou poste client connecté, nom hors liste, copie illisible ou plus récente que le moteur, hors image, rôle autre qu'`admin`) ; session appelante exclue du contrôle ; échec de la copie de sécurité sans aucun remplacement ; copie de sécurité faite avant le remplacement et copie choisie jamais supprimée par la rotation ; `app_settings` et comptes inchangés après restauration ; aucun chemin accepté du client ; aucune opération MCP ; sortie avec code non nul ; compte auteur au journal.
