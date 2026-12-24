# ADR-0108 — Archive `.bpm` : réglages du poste hors de l'ouverture, Mode Club hors de l'export d'une épreuve

- **Statut** : Proposée. Option « réglages seuls + export d'épreuve sans Mode Club » choisie par le mainteneur le 2026-12-24 (réponse à la question sur le Mode Club) ; le texte reste à valider avant le code. Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge)
- **Date** : 2026-12-24
- **Tickets** : #2776 (point ouvert d'[ADR-0107](0107-sauvegarde-a-la-demande-serveur-pi.md) § 5 (b) : « l'ouverture d'une archive écrase les réglages du Pi neuf »)
- **Complète** : [ADR-0021](0021-services-plateforme.md) (fichiers de données), [ADR-0022](0022-fonctions-du-poste-contrat.md) (opérations du contrat), [ADR-0106](0106-restauration-sauvegarde-avant-mise-a-jour.md) § 2 (la restauration garde les `app_settings` en cours). **Amende ADR-0107** § 5 (b) et ses Conséquences (voir « Amendement » ci-dessous)

## Contexte

Un `.bpm` est une copie de la base. Deux constats, vérifiés dans `src/database/competitionArchive.ts` et `src/database/index.ts` :

1. **Ouverture** (`mergeFromFile` → `mergeAttachedDatabase`) : toutes les tables de l'archive sauf `schema_migrations` sont copiées dans la base active en `INSERT OR REPLACE`. `app_settings` en fait partie : langue, HTTPS distant, interface d'écoute, dossiers de l'agent, rôle par défaut des comptes, modèles de formule personnels, historique des durées de match… prennent la valeur de l'archive. Ouvrir l'archive d'un autre poste (par exemple sur un Raspberry Pi neuf ou déjà configuré) change donc les réglages de ce poste. ADR-0106 § 2 écarte cet effet pour la restauration ; pas l'ouverture. Seuls Fichier → Ouvrir et l'import par le contrat (`openCompetitionFile`) passent par cette fusion ; la sauvegarde automatique, « Enregistrer » et « Enregistrer sous » **écrivent** des archives.
2. **Export d'une seule épreuve** (`exportCompetitionToFile` → `keepOnlyCompetition`) : retire les lignes d'une autre épreuve (`competition_id`, poules, matchs, signatures, cartons, journées non rattachées), mais garde les tables sans lien avec l'épreuve : `app_settings`, **toutes les tables du Mode Club** (`club_*`, `clubs` : membres, maîtres d'armes, présences, prêts…) et les salles. Un fichier d'épreuve envoyé à un tiers, même chiffré, emporte donc les données personnelles du club et les réglages du poste, sans rapport avec l'épreuve (docs/RGPD_TECHNIQUE.md).

Le Mode Club a sa propre sauvegarde `.bpclub` ; mais la sauvegarde automatique et « Enregistrer » écrivent **toute la base**, et rouvrir une de ces copies après une perte de base **rend aujourd'hui** le Mode Club : cette récupération doit rester possible.

## Décision

1. **L'ouverture d'une archive ne fusionne jamais `app_settings`** : les réglages du poste cible restent ceux du poste, quelle que soit l'archive (ancienne ou récente, épreuve seule ou base entière). Même règle que la restauration (ADR-0106 § 2). Les clés propres à l'archive ne sont pas ajoutées non plus.
2. **Le Mode Club reste fusionné à l'ouverture** (comportement inchangé) : rouvrir une copie de toute la base après une perte de base rend le Mode Club, comme avant.
3. **L'export d'une seule épreuve ne contient ni `app_settings` ni table du Mode Club** (`club_*` et `clubs`, toutes, y compris les futures) : ces tables sont vidées dans la copie avant le compactage, comme les autres lignes étrangères à l'épreuve. Cela vaut pour tout appelant de `exportCompetitionToFile` (export d'une épreuve, sauvegarde d'une épreuve dans son dossier dédié). **L'export de toute la base** (`competitionId` nul : « Enregistrer » (Ctrl+S), « Enregistrer sous » quand aucune épreuve n'est affichée, sauvegarde automatique de la base entière, archive chiffrée complète) reste une copie complète et n'est pas modifié ; « Enregistrer sous » avec une épreuve affichée exporte cette épreuve seule, donc purgée.
4. **Les salles** (`venues`, `venue_strips`) ne changent pas : l'épreuve en référence une (clé étrangère) et l'ouverture continue de les fusionner. Limite connue, non traitée ici : la fusion peut ajouter une seconde salle par défaut ou remplacer les appareils d'une salle de même identifiant ; ADR à part si le besoin se confirme.
5. **Aucun changement du contrat** : mêmes opérations, mêmes entrées et sorties ; aucun nouveau code d'erreur ni migration de base. Les écrans et le serveur web ne changent pas.
6. **Journal** : inchangé (ADR-0096 § 5). L'ouverture d'une archive ne change plus de réglage.

## Amendement d'ADR-0107 (en place, à valider avant le code ; prend effet avec le lot de code)

- § 5 : « (b) la fusion d'une archive copie toutes les tables sauf `schema_migrations`, donc `app_settings` y compris : l'import semble écraser les réglages du Pi neuf, à vérifier (ADR-0106 § 2 évite cet effet pour la restauration) » est **remplacé par** « (b) levée par l'ADR-0108 : l'ouverture d'une archive ne fusionne plus `app_settings` ; les réglages du Pi neuf restent les siens ».
- Conséquences : « avec les deux limites du point 5 (taille de message, réglages) » est **remplacé par** « avec la limite de taille de message du point 5 ; l'import ne touche plus aux réglages (ADR-0108) ».

## Alternatives écartées

- **Ignorer aussi le Mode Club à l'ouverture** : écarté : rouvrir une sauvegarde complète après une perte de base ne rendrait plus le club ; sans `.bpclub` fait à part, il serait perdu.
- **Ne rien changer à l'export** : écarté : il sort les données personnelles du club et les réglages avec un fichier d'épreuve, contre la minimisation.
- **Demander à l'opérateur à l'ouverture** (« reprendre aussi les réglages ? ») : écarté : un choix de plus, et un réglage réseau repris par erreur peut couper l'accès à la console.
- **Fusionner les réglages clé par clé** : écarté : règle floue, l'archive d'un poste n'a pas à décider des réglages d'un autre.
- **Purger aussi les salles** : écarté : l'épreuve en dépend.

## Conséquences

- Ouvrir un `.bpm` sur un Raspberry Pi neuf n'écrase plus ses réglages. La limite de taille de message web (ADR-0107 § 5 (a)) reste ouverte.
- Les réglages de l'application ne suivent plus les archives, y compris les modèles de formule personnels et les durées de match : après une perte de base, rouvrir une copie ne les rend plus. À signaler au mainteneur ; hors de cette décision.
- Les réglages d'interface se transportent autrement : par Paramètres → Système → Sauvegarde des paramètres (Exporter / Importer JSON, docs/SAUVEGARDER.md) : ce canal reprend les réglages d'interface (langue, thème, logos…), pas les réglages propres à l'image (HTTPS distant, interface d'écoute, dossiers de l'agent, rôle par défaut, durées), qui se règlent de nouveau sur le nouveau poste.
- Les archives déjà exportées gardent leurs `app_settings` et leur Mode Club (elles ne sont pas réécrites) ; l'ouverture ignore leurs réglages. Leur contenu reste à protéger comme avant (mot de passe des archives chiffrées).
- Documentation à corriger avec le code : docs/SERVEUR_RASPBERRY_PI.md (l'ouverture ne remplace plus les réglages), docs/SAUVEGARDER.md (base entière = club inclus, épreuve seule = club exclu ; réglages du poste gardés, Mode Club fusionné à l'ouverture), TROUBLESHOOTING.md à la racine (repartir d'une base vide puis rouvrir : les réglages ne reviennent pas).
- Tests exigés avec le code :
  - ouverture d'une archive dont les réglages diffèrent : ceux du poste inchangés, clés communes comme clés propres à l'archive ;
  - ouverture d'une archive contenant des membres du Mode Club : membres fusionnés comme avant ;
  - export d'une seule épreuve sans ligne dans `app_settings` ni dans aucune table `club_*` / `clubs`, avec un garde-fou qui échoue si une future table `club_*` n'est pas vidée, et avec ses salles, tireurs, poules, matchs et journée intacts ; nom d'un membre du club absent des octets du fichier ;
  - export de toute la base inchangé (réglages et Mode Club présents) ; « Enregistrer sous » avec une épreuve affichée purgé, sans épreuve complet ; sauvegarde automatique d'un dossier dédié sans réglages ni club ;
  - salles toujours fusionnées à l'ouverture ;
  - parcours par le contrat (`getCompetitionFile`, `getEncryptedCompetitionFile`, `openCompetitionFile`) sur une base SQLCipher ;
  - archive antérieure à `app_settings` ou aux tables du Mode Club : ouverture sans erreur ;
  - la restauration d'ADR-0106 n'est pas touchée.
