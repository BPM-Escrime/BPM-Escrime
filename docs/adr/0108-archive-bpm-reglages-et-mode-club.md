# ADR-0108 — Archive `.bpm` : réglages du poste et Mode Club hors de l'ouverture et de l'export d'une épreuve

- **Statut** : Proposée ; décidée le 2026-12-24 par Claude sur délégation du mainteneur (« Oui rédige l'ADR », #2776). Acceptée au merge de sa PR (revue du mainteneur, sans auto-merge)
- **Date** : 2026-12-24
- **Tickets** : #2776 (point ouvert d'[ADR-0107](0107-sauvegarde-a-la-demande-serveur-pi.md) § 5 : « l'ouverture d'une archive écrase les réglages du Pi neuf »)
- **Complète** : [ADR-0022](0022-fonctions-du-poste-contrat.md) (fichiers de données `.bpm` chiffrés), [ADR-0106](0106-restauration-sauvegarde-avant-mise-a-jour.md) § 2 (la restauration garde les `app_settings` en cours). N'amende aucune phrase des ADR acceptées. S'applique après le merge

## Contexte

Un `.bpm` est une copie de la base. Deux constats, vérifiés dans `src/database/competitionArchive.ts` et `src/database/index.ts` :

1. **Ouverture** (`mergeFromFile` → `mergeAttachedDatabase`) : toutes les tables de l'archive sauf `schema_migrations` sont copiées dans la base active en `INSERT OR REPLACE`. `app_settings` en fait partie : langue, HTTPS distant, plage réseau, dossiers de l'agent, rôle par défaut des comptes, modèles de formule personnels, historique des durées de match… prennent la valeur de l'archive. Ouvrir l'archive d'un autre poste (par exemple sur un Raspberry Pi neuf ou configuré) change donc les réglages de ce poste, sans ligne de journal d'un vrai changement. ADR-0106 § 2 a écarté cet effet pour la restauration ; pas pour l'ouverture.
2. **Export d'une seule épreuve** (`exportCompetitionToFile` → `keepOnlyCompetition`) : ne retire que les lignes portant un autre `competition_id`, plus les journées multi-épreuves non rattachées. Les tables sans `competition_id` restent entières : `app_settings`, **toutes les tables du Mode Club** (`club_members`, `club_coaches`, `club_attendance`, `club_bouts`, `club_loans`… : membres, maîtres d'armes, présences) et les salles. Un fichier d'épreuve envoyé à un tiers (même chiffré) emporte donc les données personnelles du club, sans rapport avec l'épreuve (docs/RGPD_TECHNIQUE.md).

Le Mode Club a ses propres sauvegardes et sa propre restauration (`.bpclub`, ADR-0022).

## Décision

1. **L'ouverture d'une archive ne fusionne jamais `app_settings`** : les réglages du poste cible restent ceux du poste, quelle que soit l'archive (ancienne ou récente, épreuve seule ou base entière). Même règle que la restauration (ADR-0106 § 2).
2. **L'ouverture d'une archive ne fusionne pas non plus les tables du Mode Club** (`club_*`, `clubs`) : le Mode Club se sauvegarde et se restaure par `.bpclub`. Cela vaut pour les archives déjà produites, qui en contiennent.
3. **L'export d'une seule épreuve ne contient ni `app_settings` ni table du Mode Club** : ces tables sont vidées dans la copie avant le compactage, comme les autres lignes étrangères à l'épreuve. L'export de **toute la base** (`competitionId` nul) reste une copie complète ; il n'est pas modifié.
4. **Les salles** (`venues`, `venue_strips`) ne changent pas : l'épreuve en référence une (clé étrangère) et l'ouverture continue de les fusionner. Elles ne sont pas des données personnelles ; leur sort fera l'objet d'une ADR si un besoin apparaît.
5. **Aucun changement du contrat** : mêmes opérations, mêmes entrées et sorties ; aucun nouveau code d'erreur. Les écrans et le serveur web ne changent pas. Pas de migration de base.
6. **Journal** : inchangé (ADR-0096 § 5) ; l'ouverture d'une archive ne change plus de réglage, elle n'a donc rien de plus à tracer.

## Alternatives écartées

- **Demander à l'opérateur** (« reprendre aussi les réglages ? ») : écarté : un choix de plus à l'ouverture, et un réglage réseau repris par erreur peut couper l'accès à la console.
- **Fusionner clé par clé** (ne reprendre que les clés absentes) : écarté : règle floue (quelles clés ?), et l'archive d'un poste n'a pas à décider des réglages d'un autre.
- **Ne rien changer à l'export** : écarté : il sort les données du Mode Club avec un fichier d'épreuve, sans nécessité et contre le principe de minimisation.
- **Purger aussi les salles** : écarté : l'épreuve en dépend (clé étrangère `competitions.venue_id`).

## Conséquences

- Ouvrir un `.bpm` sur un Raspberry Pi neuf (ADR-0107 § 5) n'écrase plus ses réglages : la limite (b) signalée par ADR-0107 est levée. La limite (a) (message web de 1 Mo) reste ouverte.
- Un poste de bureau qui s'en servait pour transporter ses réglages ne les reçoit plus à l'ouverture. Aucun autre canal de transport de réglages n'existe ; ce besoin n'est pas traité ici.
- Les archives déjà exportées gardent leurs `app_settings` et leurs tables du Mode Club (elles ne sont pas réécrites), mais l'ouverture les ignore (points 1 et 2). Leur contenu reste à protéger comme avant (mot de passe des archives chiffrées).
- Tests exigés avec le code : ouverture d'une archive dont les réglages diffèrent, ceux du poste inchangés (clés communes, clés propres à l'archive non ajoutées) ; ouverture d'une archive contenant des membres du Mode Club, tables du Mode Club inchangées ; export d'une seule épreuve sans ligne dans `app_settings` ni dans les tables du Mode Club, et avec ses salles, tireurs, poules, matchs et journée intacts ; export de toute la base inchangé ; ouverture d'une archive ancienne (sans changement de schéma) ; la restauration d'ADR-0106 n'est pas touchée.
