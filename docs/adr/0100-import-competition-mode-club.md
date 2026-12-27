# ADR-0100 — Le Mode Club importe les statistiques d'un `.bpm` de compétition sur les combats du club

- **Statut** : Acceptée (accord de l'utilisateur en session, 2026-12-19 ; ADR mergée par la PR #2904). Amendée le 2026-12-19 (modale en une page au lieu d'étapes ; tireur inconnu : hors club tant qu'il n'est pas associé ; transaction du moteur au lieu de `runCommand` ; correspondances ignorées non gardées (RGPD) ; validés par l'utilisateur en session). Amendée le 2026-12-27 (salves reprises de `matches`, ADR-0056 ; validé par le mainteneur)
- **Date** : 2026-12-19
- **Tickets** : #2902 ; complète [ADR-0031](0031-zones-de-touche-combats-club.md), [ADR-0055](0055-zones-du-corps-par-touche.md), [ADR-0056](0056-salves-combats-club.md), [ADR-0094](0094-cartons-combats-club.md) ; soumise à [ADR-0011](0011-migrations-schema-3-0.md)

## Contexte

Les statistiques d'un membre du Mode Club (bilan, classement du club, face-à-face, zones, salves,
cartons) viennent de `club_bouts`, les combats de salle. Les combats de compétition n'y figurent pas.

Faits dans le code :

- `openCompetitionFile` (`contractFiles.ts`, `dataFiles.ts`) fusionne un `.bpm` comme **épreuve** de
  la base du poste. Ce n'est pas le besoin : aucune épreuve ne doit être créée.
- `club_bouts` : `session_id`, `member_a_id` et `member_b_id` sont `NOT NULL`. Un adversaire qui
  n'est pas membre n'a pas de représentation.
- Les matchs d'une épreuve (`matches`) portent `fencer_a_id`, `fencer_b_id`, `score_a` / `score_b` en
  texte, `pool_id` / `table_id`, `round` ; les touches sont dans `match_touches` (zone, points).
- Les statistiques sont des fonctions pures sur `ClubBout[]` (`src/shared/utils/clubStats.ts`).
- Dernière migration : 64 (ADR-0094).

## Décision

- **Deux fichiers de données, deux opérations de liste.** Comme `importClubBackup`, les opérations
  qui reçoivent un `.bpm` sont des **fonctions de fichiers de données** (`contractFiles.ts`, droit
  `club:write`, contenu base64, jamais de chemin) : jamais servies sur le réseau, sauf au rôle
  `admin` d'un poste en `--server` (ADR-0021, 0022, 0054). Les opérations de liste et d'annulation
  sont du contrat du club (`contractClub.ts`, `club:read` / `club:write`), servies sur `/api` selon
  ADR-0022. La portée par arme d'ADR-0054 s'y applique : un compte limité à certaines armes est
  refusé (`scope_denied`) pour toute opération qui touche tout le club (aperçu, import, liste et
  annulation des imports, réglage `competition_weight`). Aucun outil MCP :
  - `getClubCompetitionImportPreview` (requête) : reçoit le `.bpm` en base64 (clair ou chiffré, mot de
    passe facultatif), lit une copie temporaire du dossier de la base, supprimée aussitôt, et rend les
    épreuves, les tireurs, les correspondances proposées, les combats retenus et les doublons. Elle
    n'écrit ni dans les épreuves du poste ni dans le club ;
  - `importClubCompetition` (commande) : reçoit le fichier, les épreuves choisies et les
    correspondances validées, écrit dans **une transaction** du moteur (`ctx.db.transaction` : membres créés,
    combats, palmarès et correspondances, tout ou rien ; ni `runCommand` ni journal, ADR-0005) et rend
    le compte rendu (membres touchés, combats ajoutés, ignorés) ; _(Amendé le 2026-12-19 : remplace
    « dans une transaction par `runCommand` (ADR-0005, 0006) » : `runCommand` suppose une épreuve et son journal.)_
  - `listClubCompetitionImports` (requête) et `deleteClubCompetitionImport` (commande) : liste des
    imports du club, annulation d'un import (retire ses combats, son palmarès, sa séance fictive).
- **Erreurs** (ADR-0009) : on réutilise `password_required`, `wrong_password`, `invalid_file`. On
  ajoute, avec leur catégorie, les codes nécessaires du catalogue (`src/shared/api/errors.ts`), puis
  `npm run docs:mcp`.
- **Correspondance tireur ↔ membre** : règle pure dans `src/shared/domain/club/competitionImport.ts`
  (ADR-0002). Licence d'abord, sinon nom et prénom normalisés (casse, accents, ordre), l'année de
  naissance départage. Résultat par tireur : rapproché, ambigu, inconnu. Un cas ambigu
  n'est jamais résolu seul : l'utilisateur associe à un membre, ignore le tireur ou crée le membre.
  Un tireur inconnu reste hors club (adversaire en texte libre) tant que l'utilisateur ne l'associe
  pas : aucune décision n'est exigée pour chaque adversaire. _(Amendé le 2026-12-19 : remplace
  « Un cas ambigu ou inconnu n'est jamais résolu seul ».)_
  Les choix valent pour le reste de l'import ; les associations à un membre sont gardées pour
  l'import suivant, un tireur ignoré ne l'est pas (son nom resterait hors de son combat, RGPD).
  _(Amendé le 2026-12-19 : remplace « Les choix valent pour le reste de l'import et sont gardés pour
  l'import suivant. »)_
- **Conversion des matchs** : règle pure dans `src/shared/domain/club/competitionBouts.ts`. Un match
  est retenu s'il est terminé, a un score numérique et au moins un côté membre. Forfait, abandon,
  annulé, match sans tireur (bye) sont écartés et comptés. Arme, date et catégorie viennent de
  l'épreuve. Zones et zones du corps sont reprises de `match_touches`, les salves de `matches.salves_a` /
  `salves_b`, les cartons des cartons du match, avec les règles de `bodyZones.ts` et
  `boutCards.ts` ; absents, ils restent `NULL`. _(Amendé le 2026-12-27, remplace « salves […]
  repris de `match_touches` » : ADR-0056)_
- **Adversaire hors club** : le combat compte dès qu'un côté est membre. Le côté hors club est gardé
  en nom libre (nom, club, licence), sans `member_id`.
- **Migration 65** (ADR citée dans sa `description`, ADR-0011) :
  - `club_bouts` : `source TEXT` (`club` par défaut, `competition`), `competition_ref TEXT`,
    `source_match_id TEXT`, `phase TEXT`, `opponent_name`, `opponent_club`, `opponent_license`
    (côté hors club) ; `member_a_id` et `member_b_id` deviennent nullables par reconstruction de
    table, avec un `CHECK` : au moins un côté membre ;
  - index unique (`club_id`, `competition_ref`, `source_match_id`) : un ré-import du même fichier
    n'ajoute rien (idempotence) ;
  - `club_sessions.kind TEXT` (`club` par défaut, `competition`) : **une séance fictive par épreuve
    importée**, sans présences, exclue du plan, des présences et de l'assiduité. `club_bouts.session_id`
    reste `NOT NULL` ;
  - `club_competition_imports` : un import = un fichier (nom, empreinte SHA-256, date, épreuves,
    comptes) ; ré-import d'un même fichier signalé, annulation par import ;
  - `club_competition_results` : palmarès (membre, épreuve, import, rang final, nombre de
    participants) ;
  - `club_import_mappings` : correspondances tireur ↔ membre retenues ;
  - `competition_weight` dans les réglages du club (coefficient, `NULL` = désactivée).
- **Statistiques** (règles pures dans `src/shared/domain/club/competitionStats.ts` : filtre de source, clé du face-à-face hors club, pondération ; `clubStats.ts` les appelle, coefficient injecté, ADR-0002) : bilan, face-à-face, zones,
  salves et cartons incluent les combats de compétition ; filtre de source « salle », « compétition »
  ou « tout ». Face-à-face avec un adversaire hors club : clé nom et club. Pondération **optionnelle** du
  classement du club : désactivée par défaut, coefficient réglable.
- **Interface** (ADR-0004, 0021, 0030) : modale d'import en une page (fichier, mot de passe demandé pour une
  archive chiffrée, épreuves, correspondances ; compte rendu en notification) chargée en différé ; _(Amendé le 2026-12-19 : remplace « modale d'import par étapes (fichier et mot de passe, épreuves, correspondances, prévisualisation, compte rendu) ».)_ liste et suppression
  des imports ; réglage de pondération ; filtre de source et badge « compétition » sur les combats ;
  bloc **palmarès** (épreuve, date, rang sur participants) sur la fiche du membre. Tout passe par le
  contrat (`useClubApi`) et `usePlatform()` pour le choix du fichier : aucun `electronAPI`. Textes dans
  les 10 langues, `docs/I18N.md` régénéré.
- **RGPD** : les noms d'adversaires hors club sont conservés avec le combat, et seulement avec lui.
  La suppression d'un import retire ses combats, donc ces noms. La purge d'un membre retire ses combats
  de compétition (y compris le nom de l'adversaire hors club qui s'y trouve), son palmarès et ses
  correspondances. Ils figurent dans la sauvegarde `.bpclub` (copie générique des colonnes ; un
  `.bpclub` antérieur se recharge sans ces colonnes).
- **Côté hors club** : on ne reprend ni zones, ni zones du corps, ni salves, ni cartons du côté hors
  club (`NULL`). Ces colonnes gardent le sens des ADR-0031, 0055, 0056 et 0094 : celles du membre A
  (resp. B). Un combat dont le côté A est hors club n'écrit que le côté B.
- **Journal** : pas d'événement de journal d'épreuve, les combats du club n'y passent pas (ADR-0022,
  ADR-0094). La trace est `club_competition_imports`.

## Conséquences

- Les combats de compétition des membres entrent dans toutes les statistiques du club, sans créer
  d'épreuve dans la base du poste.
- Reconstruction de `club_bouts` : à tester sur une grosse base (`migrationsAdr.test.ts`, migration
  depuis une base 64 avec données).
- Les homonymes et les licences absentes imposent la validation manuelle des cas ambigus.
- Les combats antérieurs et saisis en salle restent `source = 'club'` : pas de rétro-remplissage.
- Un `.bpm` ancien sans `match_touches` ni cartons donne des combats sans zones ni cartons.
- Le palmarès ne vient que des épreuves importées.
- Budget du bundle (`check:bundle-size`) : la modale est chargée en différé.
- Reste à faire (tickets de code, après cette ADR) : migration et dépôt, domaine pur, commandes et
  codes d'erreur, statistiques, interface et i18n, tests (domaine, moteur, migration, `.bpclub`, E2E),
  documentation (`docs/MODE_CLUB.md`, `docs/MODE_CLUB_TECHNIQUE.md`, `docs/API_CONTRACT.md`).

## Alternatives écartées

- **Importer le `.bpm` comme épreuve (`openCompetitionFile`) puis lire ses matchs** : pollue la base
  du poste d'épreuves qui ne sont pas jouées ici.
- **Table `club_competition_bouts` séparée** : duplique les statistiques, les sauvegardes et la
  purge ; chaque calcul lirait deux sources.
- **Seulement les combats entre deux membres** : écarte la plupart des combats de compétition, dont
  l'adversaire est d'un autre club.
- **`session_id` nullable** : touche tous les lecteurs de `club_bouts` ; une séance fictive marquée
  `kind` suffit.
- **Événement du journal `ClubCompetitionImported`** : le journal sert les épreuves, pas les combats
  du club (ADR-0022).
- **Pondération toujours active** : impose un choix de sport au club ; une option laisse le club
  décider.
