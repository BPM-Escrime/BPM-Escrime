# ADR-0106 — Serveur Pi : restauration de la sauvegarde d'avant mise à jour par la console

- **Statut** : Proposée ; décidée le 2026-12-23 par Claude sur délégation du mainteneur (« Rédige et décide pour moi », #2776), après ses réponses « Base entière, admin seul » et « Copie datée avant restauration ». Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge).
- **Date** : 2026-12-23
- **Tickets** : #2776 (épique Raspberry Pi)
- **Complète** : [ADR-0095](0095-image-raspberry-pi-paquet-deb-mises-a-jour.md) § 6 (restauration « par un lot distinct »), [ADR-0096](0096-roles-par-defaut-dernier-administrateur-serveur.md) § 5 (journal avec le compte auteur). Pas d'outil MCP pour ces commandes (règle de l'en-tête d'ADR-0095). S'applique après le merge de la PR #2967 (mise à jour du serveur, `BPM_ESCRIME_IMAGE`, `avant-mise-a-jour/`).

## Contexte

La mise à jour du serveur (ADR-0095 § 5, livrée par la PR #2967) fait une copie datée de la base dans `avant-mise-a-jour/` (les 3 plus récentes). Le retour arrière automatique (§ 6) ne restaure pas les données : une migration de base déjà appliquée par la nouvelle version reste en place. Aujourd'hui la copie n'est utilisable que par un shell root, alors que l'épique demande un serveur administrable depuis le web.

Restaurer remplace **toute la base** du serveur : épreuves, tireurs, salles et leurs appareils. Les comptes (`station-accounts.json`) sont hors base et ne changent pas. Les réglages du poste (table `app_settings` : langue, HTTPS distant, dossiers de l'agent, rôle par défaut des comptes…) sont **dans** la base : sans précaution, une restauration les ramènerait à leur ancienne valeur, sans la ligne de journal d'un vrai changement (ADR-0096 § 2) et en contournant la règle de ADR-0030 sur les dossiers. La décision porte donc sur la portée, les garde-fous et le redémarrage.

## Décision

1. **Deux opérations du contrat**, droit `station:admin`, sans outil MCP, nommées selon ADR-0008 : requête `listServerBackups` (nom, `kind` : `update` pour `avant-mise-a-jour/` ou `restore` pour `avant-restauration/`, date, taille des copies présentes) et commande `restoreServerBackup` (entrée : `name`). Réservées à l'image Raspberry Pi (`BPM_ESCRIME_IMAGE=1`) ; ailleurs, `unavailable`, comme `installServerUpdate`.
2. **Portée : la base entière, copies des deux dossiers**, jamais une épreuve seule. Le client ne donne qu'un **nom** de copie, relu dans la liste du serveur : jamais de chemin, jamais de téléversement.
3. **Refus si le serveur est utilisé** : une épreuve servie aux tablettes ou ouverte à la fenêtre (`isCompetitionBusy`, qui ne voit pas les sessions web ; le code ajoute le contrôle des autres sessions, par la liste des sessions du serveur), un serveur distant actif, une **autre** session de la console ou un poste client connecté (la session de l'`admin` qui lance la restauration est exclue) ou une copie illisible (pas une base valide, version de schéma plus récente que celle du moteur). Le refus passe par un code du catalogue (ADR-0009), message en français pour l'opérateur ; aucune donnée n'est touchée.
4. **Copie de sécurité avant tout remplacement** : copie datée de la base courante dans `avant-restauration/` (les 3 plus récentes, même dossier de sauvegarde et même mécanisme que `avant-mise-a-jour/`). La rotation se fait après le remplacement et ne supprime jamais la copie choisie. Si elle échoue, la restauration est refusée et rien n'est remplacé : une restauration erronée reste annulable en restaurant cette copie, listée avec `kind` = `restore` (point 1).
5. **Remplacement et redémarrage** : le moteur (utilisateur `bpm`, sans droit root) ferme la base, remplace le fichier de base par la copie choisie (écriture temporaire puis renommage, rechiffrée avec la clé du poste). **Les réglages du poste ne sont jamais restaurés** : les valeurs de `app_settings` en cours sont recopiées dans la base restaurée avant la reprise, et les comptes ne sont pas touchés ; les salles et leurs appareils reviennent avec la base, puis se termine avec un code non nul que `Restart=on-failure` du service relance (ADR-0095 § 3). Au démarrage, les migrations habituelles s'appliquent. Aucun script root, aucun nouveau canal IPC.
6. **Journal** : l'opération réussie, annulée ou refusée est écrite au journal ordinaire (logger) avec **le compte auteur et le nom de la copie, identifiants seulement** (ADR-0096 § 5). Le journal de sécurité (ADR-0054 § 8) n'est pas étendu : une restauration n'est ni un refus d'accès ni un changement de compte.
7. **Console** : section « Sauvegardes d'avant mise à jour » de la console web (visible seulement sur l'image) : liste datée, puis une confirmation explicite qui rappelle que **toute** la base actuelle sera remplacée et que la console sera indisponible pendant le redémarrage. Textes traduits dans les 10 langues.

## Alternatives écartées

- **Restaurer une épreuve seule** : l'import d'épreuves existe déjà (fichiers de données, ADR-0022) ; la copie d'avant mise à jour sert à défaire une migration de **toute** la base.
- **Arrêter les tablettes puis restaurer** : écarté au profit de « Base entière, admin seul » (refus clair, plus sûr en salle).
- **Restaurer par un script root** : élargit la surface root de l'assistant (ADR-0095 § 5) sans besoin, la base appartient à `bpm`.
- **Étendre le journal de sécurité** : demanderait d'amender ADR-0054 § 8, ADR-0080 et ADR-0096 § 5 pour un gain faible.

## Conséquences

- La restauration est un geste de l'`admin`, sans shell ; elle reste réversible par la copie de l'étape 4.
- Le retour arrière du paquet et la restauration des données restent deux gestes distincts : l'un ne déclenche jamais l'autre (ADR-0095 § 6 inchangé).
- Les copies sont, comme les sauvegardes automatiques actuelles, des copies de la base : leur protection (droits, chiffrement) n'est pas décidée ici.
- Tests exigés avec le code : refus (épreuve occupée, serveur distant actif, autre session ou poste client connecté, nom hors liste, copie illisible ou plus récente que le moteur, hors image, rôle autre qu'`admin`), échec de la copie de sécurité sans aucun remplacement, copie de sécurité faite avant le remplacement et copie choisie jamais supprimée par la rotation, réglages du poste inchangés après restauration, aucun chemin accepté du client, aucune opération MCP, sortie avec code non nul, compte auteur au journal.
- ADR-0095 § 6 (« livrée par un lot distinct, non encore écrit ») est amendée par le lot de code, avec l'accord du mainteneur.
