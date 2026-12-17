# ADR-0088 — Escrime artistique : état rejoué depuis le journal, groupe de contrat `contractArtistic`, sans migration SQL

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « j'autorise la validation d'ADR », message du 2026-12-17 qui lance l'épique #2302)
- **Date** : 2026-12-17
- **Tickets** : EA-02 #2305, EA-05 #2309, EA-11 #2314, EA-12 #2315 ; suite de [ADR-0087](0087-escrime-artistique-domaine-profils.md) ; s'appuie sur [ADR-0005](0005-journal-un-fait-un-chemin.md), [0006](0006-expected-revision.md), [0007](0007-format-evenement.md), [0008](0008-nommage-contrat.md), [0009](0009-codes-erreur.md), [0017](0017-projections-etat-epreuve.md)

## Contexte

ADR-0087 a posé le calcul pur. Il faut maintenant des données d'épreuve : profil, prestations,
jury, bulletins, pénalités, états. Une prestation n'est pas un match : aucun faux match ni fausse
poule (épique #2302). L'écriture multi-tablettes dépend de #1982 ([ADR-0029](0029-multi-poste-roles-bail.md)) ;
le poste seul et les écrans servis par le poste peuvent avancer dès maintenant.

## Décision

- **Le journal est l'unique stockage** des données artistiques d'une épreuve : pas de table
  `artistic_*`, **aucune migration** (ADR-0011 n'est pas sollicitée). L'état est une projection
  pure `projectArtistic(events)` dans `src/shared/domain/artistic/` ; elle se reconstruit à
  l'identique depuis le journal (ADR-0017). Si un besoin de requête ou de volume l'exige, une
  table de cache viendra par une ADR propre.
- **Événements** (ADR-0007, `schemaVersion: 1`, identifiants et valeurs métier, aucune donnée
  personnelle ; participants et juges par identifiant) :
  `ArtisticProfileSet`, `ArtisticPerformanceRegistered`, `ArtisticJuryComposed`,
  `ArtisticBallotSubmitted`, `ArtisticPenaltyDecided`, `ArtisticPerformanceStatusChanged`.
  Le titre d'une prestation est une donnée d'épreuve (titre puis numéro de passage), pas un nom.
  Le rejeu sportif (`projectCompetition`) les ignore.
- **Un bulletin = un fait** : `(performanceId, program, judgeId)` identifie le bulletin ;
  chaque soumission le remplace en entier et porte `ballotVersion` (1, 2…) attribué par le
  moteur. Les anciennes versions restent au journal (historique, réouverture auditée). Un double
  envoi (`commandId`) n'ajoute rien (ADR-0006). Les notes `null` restent des brouillons (ADR-0087).
- **Contrat** (ADR-0008) : groupe `contractArtistic.ts`. Commandes : `setArtisticProfile`,
  `registerArtisticPerformance`, `composeArtisticJury`, `submitArtisticBallot`,
  `decideArtisticPenalty`, `changeArtisticPerformanceStatus`. Requêtes : `listArtisticProfiles`,
  `getArtisticState` (projection, notes explicables, classement ; calcul par le domaine, jamais
  par l'écran). Outils MCP en snake_case. Droits : saisie des bulletins `score:write` (groupe
  saisie), le reste `competition:write` ; lecture `competition:read`.
- **Règles du moteur** : profil figé dès la première prestation (toute nouvelle pose est refusée) ; jury composé obligatoire avant le premier bulletin ; une configuration que le
  profil refuse (N3) est rejetée (`artistic_config_refused`) ; programme valide pour la
  discipline (laser : `single` ; classique : `technique`, `free`) ; juge du jury composé ;
  plus de bulletin ni de pénalité dès `validated` ; états `planned → called → ready → running →
finished → deliberating → validated → published`, avec `interrupted` depuis `running`,
  retour à `running` ; `withdrawn`, `excluded`, `cancelled` depuis tout état ni publié ni déjà sorti.
  La réouverture d'une prestation validée n'est pas dans ce lot.
- **Transport** : opérations d'épreuve ordinaires ; Socket.IO refuse les commandes jusqu'à
  #1982 (ADR-0020). Pas de nouveau canal IPC.
- **Hors lot** : sélection de la formule de déroulement (#2013, ADR-0036/0037), référence à une
  révision de chorégraphie (ADR-0027), écrans, PDF, publication, signalements des assesseurs.

## Conséquences

- Aucune migration ; sauvegardes `.bpm` et journal existants suffisent.
- Coût : 6 événements, 8 opérations, un module de commandes, des erreurs au catalogue,
  `docs/API_CONTRACT.md` et `docs/MCP.md` régénérés.
- Limite : toute lecture rejoue le journal de l'épreuve ; acceptable (centaines de bulletins).

## Alternatives écartées

- Tables SQL dédiées — migration lourde sans besoin de requête avéré.
- État côté client — contraire à ADR-0005 et ADR-0017.
- Un événement par note — bulletin illisible tant qu'il n'est pas complet ; un fait par bulletin.
