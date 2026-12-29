# ADR-0088 — Escrime artistique : état rejoué depuis le journal, groupe de contrat `contractArtistic`, sans migration SQL

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « j'autorise la validation d'ADR », message du 2026-12-17 qui lance l'épique #2302) ; amendée le 2026-12-17 (format de l'épreuve lu du journal, écran du poste, et étape suivante permise `nextStatus` donnée par `getArtisticState` ; format validé par le mainteneur : « Format à la création », reste couvert par la validation d'ADR déléguée ci-dessus) ; amendée une seconde fois le 2026-12-17 (feuille de juge du poste, EA-09 #2312 : requête `getArtisticBallot`, annotation `missing`, barème des profils ; demandée par le mainteneur : « Continue avec les écrans tablettes juges », sous la même validation d'ADR déléguée) ; amendée une troisième fois le 2026-12-17 (clôture du bulletin par le juge : événement `ArtisticBallotClosed`, commande `closeArtisticBallot`, EA-09 #2312 ; demandée par le mainteneur : « Continue avec la clôture du bulletin par le juge », sous la même validation d'ADR déléguée) ; amendée une quatrième fois le 2026-12-17 (chronométrage laser, EA-10 #2313 ; demandée par le mainteneur : « Continue avec les vues assesseurs et chronométreurs », sous la même validation d'ADR déléguée ; règles amendées à leur place dans Décision et Conséquences) ; amendée une cinquième fois le 2026-12-17 (valeurs déclarées d'une prestation importée d'un `.chore`, commande `importArtisticChoreography`, [ADR-0089](0089-import-chore-prestation-artistique.md) ; demandée par le mainteneur : « Oui, je veux cet import. Traite », sous la même validation d'ADR déléguée) ; amendée une sixième fois le 2026-12-17 (délibération et cartons, EA-11 #2314, [ADR-0090](0090-escrime-artistique-deliberation-cartons.md) : 4 événements, 5 opérations ; demandée par le mainteneur : « Continue avec la délibération et les cartons », sous la même validation d'ADR déléguée) ; amendée une septième fois le 2026-12-17 (fichiers de résultats CSV et JSON, EA-13 #2316, [ADR-0091](0091-escrime-artistique-fichiers-resultats.md) : 1 requête ; demandée par le mainteneur : « Continue », sous la même validation d'ADR déléguée) ; amendée une huitième fois le 2026-12-17 (requête `getArtisticReport` pour les feuilles imprimées et PDF, [ADR-0092](0092-escrime-artistique-feuilles-pdf.md) ; demandée par le mainteneur : « Fais tout », sous la même validation d'ADR déléguée) ; amendée une neuvième fois le 2026-12-17 (affichage public : route lecture seule `artistic-public`, [ADR-0093](0093-escrime-artistique-affichage-public.md) ; demandée par le mainteneur : « Fais tout », sous la même validation d'ADR déléguée) ; amendée le 2026-12-17 par l'[ADR-0097](0097-escrime-artistique-comptes-juges.md) (liens juge → compte du réseau : champ facultatif `accountIds` de `ArtisticJuryComposed`, entrée `accounts` de `composeArtisticJury` ; validée par le mainteneur : « ADR autorisé ») ; amendée le 2026-12-18 par l'[ADR-0097](0097-escrime-artistique-comptes-juges.md) § 5 (requête `listArtisticJudgeAccounts`, écran de liaison du jury ; validée par le mainteneur : « Amendement. Validé et go, puis merge ») ; amendée le 2026-12-18 par l'[ADR-0097](0097-escrime-artistique-comptes-juges.md) § 7 (requête `getArtisticSeat`, vue du juge sur tablette ; validée par le mainteneur : « Valide § 7, puis merge ») ; amendée le 2026-12-18 par l'[ADR-0098](0098-escrime-artistique-saisie-distante-juges.md) (commande `configureArtisticJuryAccess`, requête `getArtisticJuryAccessStatus`, saisie distante des juges par code ; validée par le mainteneur : « Valide ADR-0098, go ») ; amendée le 2026-12-29 (sabre laser artistique /20, [ADR-0124](0124-sl-artistique-elements-annonces.md) : événement `ArtisticElementsDeclared`, commande `declareArtisticElements`, format à la création ; validée par le mainteneur : « Oui continue »)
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
  `ArtisticBallotSubmitted`, `ArtisticPenaltyDecided`, `ArtisticPerformanceStatusChanged`
  _(Amendé le 2026-12-29 : ajout, [ADR-0124](0124-sl-artistique-elements-annonces.md))_ `ArtisticElementsDeclared` : `performanceId`, `elements` (identifiant, type, cellules 1 à 6, valeur de base), `format` en option ; `schemaVersion` 1.
  _(Amendé le 2026-12-17 : ajout)_ `ArtisticTimeMarked` : `performanceId`, `timekeeperId`, `kind` (`performance_start`, `performance_end`, `opposition_start`, `opposition_stop`), `at` (ms, horloge du moteur), `fighters` (option, 1 à 20, combattants engagés), `schemaVersion` 1. `ArtisticPerformanceRegistered` porte en option `category` (`duel`, `battle`, `ensemble`) ; champ additif, `schemaVersion` reste 1 ; absent (journaux existants, classique), il signifie : aucun contrôle de durée ni d'opposition pour cette prestation. Les relevés sont des faits ajoutés, jamais écrasés : des chronométreurs divergents restent côte à côte.
  _(Amendé le 2026-12-17 : ajout)_ `ArtisticPerformanceRegistered` porte aussi en option `declared` (`durationMs`, `oppositionMs`, `phrases`, `fighters`) : valeurs d'un `.chore` importé (ADR-0089) ; champ additif, `schemaVersion` reste 1 ; absent (journaux existants, saisie à la main), il signifie : aucune valeur déclarée. Aucun nom ni licence n'est journalisé.
  _(Amendé le 2026-12-17 : ajout)_ `ArtisticPenaltyReported`, `ArtisticPenaltyReportRevised`, `ArtisticIncidentDecided`, `ArtisticPerformanceReopened` (ADR-0090) : identifiants, codes fermés et nombres seulement, aucun texte libre ; `schemaVersion` 1.
  _(Amendé le 2026-12-17 : ajout de `ArtisticBallotClosed`, charge `performanceId`, `program`, `judgeId`, `ballotVersion`, `schemaVersion` 1, identifiants seulement)_.
  _(Amendé le 2026-12-17 : ajout)_ Une phrase de `ArtisticBallotSubmitted` porte en option `missing: true` (phrase non jouée, zéro décidé par le juge) ; champ additif, `schemaVersion` reste 1, les journaux existants se rejouent à l'identique, le calcul l'ignore. Absence de `missing` = phrase non annotée (note saisie ou non notée, jamais « manquante »).
  _(Amendé le 2026-12-17 : ajout, [ADR-0097](0097-escrime-artistique-comptes-juges.md))_ `ArtisticJuryComposed` porte en option `accountIds` (juge → identifiant de compte du poste) ; champ additif, `schemaVersion` reste 1 ; absent (jurys existants), aucun lien. Identifiants seulement.
  Le titre d'une prestation est une donnée d'épreuve (titre puis numéro de passage), pas un nom.
  Le rejeu sportif (`projectCompetition`) les ignore.
- **Un bulletin = un fait** : `(performanceId, program, judgeId)` identifie le bulletin ;
  chaque soumission le remplace en entier et porte `ballotVersion` (1, 2…) attribué par le
  moteur. Les anciennes versions restent au journal (historique, réouverture auditée). Un double
  envoi (`commandId`) n'ajoute rien (ADR-0006). Les notes `null` restent des brouillons (ADR-0087).
- **Contrat** (ADR-0008) : groupe `contractArtistic.ts`. Commandes : `setArtisticProfile`,
  `registerArtisticPerformance`, `importArtisticChoreography` _(Amendé le 2026-12-17 : ajout)_, `composeArtisticJury`, `submitArtisticBallot`, `closeArtisticBallot` _(Amendé le 2026-12-17 : ajout)_,
  `markArtisticTime` _(Amendé le 2026-12-17 : ajout)_, `decideArtisticPenalty`, `changeArtisticPerformanceStatus`. Requêtes : `getArtisticTiming` _(Amendé le 2026-12-17 : ajout)_, `listArtisticProfiles` (avec le barème de saisie : coefficients de difficulté, notes maximales _(Amendé le 2026-12-17 : ajout)_),
  `getArtisticBallot` _(Amendé le 2026-12-17 : ajout ; bulletin courant d'un juge, version 0 vide, `competition:read`)_, `getArtisticState` (projection, étape suivante permise de chaque prestation _(Amendé le 2026-12-17 : remplace « `getArtisticState` (projection, »)_, notes explicables, classement ; calcul par le domaine, jamais
  par l'écran). Outils MCP en snake_case. Droits : saisie des bulletins et relevés de temps `score:write` _(Amendé le 2026-12-17 : remplace « saisie des bulletins `score:write` »)_ (groupe
  saisie), le reste `competition:write` _(Amendé le 2026-12-17 : ajout : les signalements de carton des juges `reportArtisticPenalty` et `correctArtisticPenaltyReport` sont aussi `score:write`, saisie des juges, ADR-0090)_ ; lecture `competition:read`, sauf la requête `listArtisticJudgeAccounts` en `competition:write` (ADR-0097 § 5) _(Amendé le 2026-12-18 : remplace « lecture `competition:read`. »)_.
  _(Amendé le 2026-12-17 : ajout)_ `markArtisticTime` (commande de saisie, `score:write`, horloge du moteur seule autorité : aucun instant n'est reçu du client ; séquence validée par chronométreur, refus `artistic_time_mark_invalid` ; `artistic_timing_unavailable` sans profil à chronométrage ou sans catégorie) et `getArtisticTiming` (requête `competition:read` : `serverNow`, relevés par chronométreur, durée, opposition, écarts de règle, propositions de pénalité dérivées, divergence). Une proposition n'est jamais persistée : elle ne devient pénalité que par `decideArtisticPenalty`.
  _(Amendé le 2026-12-17 : ajout)_ Requête `getArtisticResultsFile` (`competition:read`, ADR-0091) : fichier CSV ou JSON des résultats d'une portée, décisions appliquées seulement.
  _(Amendé le 2026-12-18 : ajout)_ Requête `listArtisticJudgeAccounts` (`competition:write`, outil MCP `list_artistic_judge_accounts`, ADR-0097 § 5) : identifiant et nom de connexion des comptes qui voient l'épreuve, pour l'écran de liaison des juges ; ni rôle ni mot de passe.
  _(Amendé le 2026-12-18 : ajout)_ Requête `getArtisticSeat` (`competition:read`, outil MCP `get_artistic_seat`, ADR-0097 § 7) : place de l'appelant dans le jury, sans note ni identifiant de compte.
  _(Amendé le 2026-12-18 : ajout)_ Commande `configureArtisticJuryAccess` (`competition:write`) et requête `getArtisticJuryAccessStatus` (`competition:read`, aucun code) (outils MCP `configure_artistic_jury_access` et `get_artistic_jury_access_status`, ADR-0098) : ouvrent l'espace « Jury » de la saisie distante et rendent une fois un code par juge ; aucun code au journal.
  _(Amendé le 2026-12-17 : ajout)_ Requête `getArtisticReport` (`competition:read`, outil MCP `get_artistic_report`, ADR-0092) : lignes typées du rapport d'une portée, participants nommés, incidents tranchés seulement ; même source que `getArtisticResultsFile`.
  _(Amendé le 2026-12-17 : ajout)_ Affichage public (ADR-0093) : route HTTP de lecture `GET /api/competitions/:id/artistic-public` du serveur distant, vue du domaine `publicViewOf` ; ce n'est pas une opération du contrat (aucun droit, aucune écriture, aucun canal IPC).
  _(Amendé le 2026-12-17 : ajout)_ Délibération (ADR-0090) : commandes `reportArtisticPenalty` et `correctArtisticPenaltyReport` (`score:write`), `decideArtisticIncident` et `reopenArtisticPerformance` (`competition:write`), requête `getArtisticDeliberation` (`competition:read`) ; un signalement n'est jamais une pénalité, seule `decideArtisticIncident` la valide.
  _(Amendé le 2026-12-29 : ajout, [ADR-0124](0124-sl-artistique-elements-annonces.md))_ Commande `declareArtisticElements` (`competition:write`, outil MCP `declare_artistic_elements`) : éléments techniques annoncés avant la prestation.
  _(Amendé le 2026-12-17 : ajout)_ `importArtisticChoreography` (commande `competition:write`, outil MCP `import_artistic_choreography`) : inscrit une prestation depuis un `.chore` (ADR-0089), tireurs retrouvés par licence, valeurs déclarées jamais utilisées dans un calcul.
- **Règles du moteur** : profil figé dès la première prestation (toute nouvelle pose est refusée) ; jury composé obligatoire avant le premier bulletin ; une configuration que le
  profil refuse (N3) est rejetée (`artistic_config_refused`) ; programme valide pour la
  discipline (laser : `single` ; classique : `technique`, `free`) ; juge du jury composé ;
  plus de bulletin ni de pénalité dès `validated` ; états `planned → called → ready → running →
finished → deliberating → validated → published` _(Amendé le 2026-12-17 : ajout : retour `validated → deliberating` par la réouverture, ADR-0090)_, avec `interrupted` depuis `running`,
  retour à `running` ; `withdrawn`, `excluded`, `cancelled` depuis tout état ni publié ni déjà sorti.
  _(Amendé le 2026-12-17 : remplace « La réouverture d'une prestation validée n'est pas dans ce lot. » par : `validated` revient à `deliberating` par `reopenArtisticPerformance` (ADR-0090) ; une prestation publiée ne se rouvre pas.)_
- _(Ajouté le 2026-12-17, lot écran du poste, validé par le mainteneur : « Format à la création »)_
  **Une épreuve est artistique quand son journal porte `ArtisticProfileSet`** : aucun champ de
  format ni migration. À la création, la fenêtre de nouvelle épreuve propose le format (sportif,
  classique FFE v4.1, laser ASL-FFE 2026-2027, sabre laser artistique /20) _(Amendé le 2026-12-29 : remplace « (sportif,
  classique FFE v4.1, laser ASL-FFE 2026-2027) »)_ ; l'écran appelle `createCompetition` (arme laser
  pour le profil laser, à la carte pour le classique) puis `setArtisticProfile`. À l'ouverture,
  l'écran lit `getArtisticState` : profil présent, écran artistique (`ArtisticView`) à la place
  des phases sportives ; sinon écran sportif. L'écran reste un client du contrat : aucun calcul.
- _(Ajouté le 2026-12-17, feuille de juge du poste, EA-09 #2312)_ **La feuille de juge** (`JudgeSheet`)
  est un client du contrat : chaque clic de note envoie le bulletin entier par
  `submitArtisticBallot` (enregistrement immédiat, remplacement versionné), la phrase suivante à
  noter est la première non notée (`nextPhraseToMark`, `src/shared/domain/artistic/judgeSheet.ts`,
  fonctions pures sans calcul de note) ; modifier une phrase passée ne touche pas aux autres ;
  « phrase manquante » = zéro explicite annoté `missing`, après confirmation, annulable ; une note
  non saisie reste `null`. N1, N2, total et complétude sont lus du moteur. Un envoi identique à
  l'état confirmé n'est pas renvoyé et un envoi en cours bloque le suivant (double clic).
- _(Ajouté le 2026-12-17, clôture du bulletin, EA-09 #2312)_ **Clôture** : `closeArtisticBallot`
  (droit `score:write`, comme la saisie) déclare le bulletin d'un juge terminé. Refusée si le
  bulletin est inconnu (`artistic_ballot_not_found`) ou si la note du juge n'est pas complète
  (`artistic_ballot_incomplete`, complétude du domaine) ; refusée une fois la prestation validée,
  publiée ou sortie (`artistic_performance_closed`) ; sans effet si cette version est déjà
  clôturée. La clôture vaut pour la version clôturée seulement : une correction (nouvelle
  `ballotVersion`) rouvre le bulletin, à clôturer de nouveau ; une clôture portant une autre
  version que la courante est ignorée au rejeu. La clôture ne change pas le calcul des notes.
  `getArtisticState` (bulletins reçus) et `getArtisticBallot` rendent `closed`. _(Amendé le 2026-12-17 : remplace « La clôture de délibération et la réouverture motivée d'une prestation restent hors lot. » par : la clôture de délibération (`deliberating → validated`) et la réouverture motivée sont livrées, ADR-0090.)_
- **Transport** : opérations d'épreuve ordinaires ; Socket.IO refuse les commandes jusqu'à
  #1982 (ADR-0020). Pas de nouveau canal IPC.
- **Hors lot** : sélection de la formule de déroulement (#2013, ADR-0036/0037), référence à une
  révision de chorégraphie (ADR-0027), PDF des bulletins phrase par phrase et du rapport d'assesseurs, signalements des assesseurs _(Amendé le 2026-12-17 : remplace « publication » : l'affichage public des résultats publiés est livré, ADR-0093 ; remplace « PDF » : les feuilles PDF de l'épreuve (ordre de passage, classement, notes détaillées, procès-verbal des cartons) sont livrées, ADR-0092)_. _(Amendé le 2026-12-17 : remplace « …, écrans, PDF, … » ; amendé une seconde fois le 2026-12-17 : remplace « l'écran du poste est livré, les écrans des tablettes (juges, assesseurs, délibération) restent hors lot » par : l'écran du poste et la feuille de juge du poste sont livrés ; le transport vers les tablettes (#1982), les vues assesseurs et délibération, la clôture du bulletin par le juge et la réouverture motivée restent hors lot.)_ _(Amendé le 2026-12-17 : remplace « la clôture du bulletin par le juge et la réouverture motivée restent hors lot » par : la réouverture motivée d'une prestation validée et la clôture de délibération restent hors lot ; la clôture du bulletin par le juge est livrée, voir « Clôture ».)_ _(Amendé le 2026-12-17 : ajout : « transport vers les tablettes (#1982) » reste hors lot.)_ _(Amendé le 2026-12-17 : remplace « la réouverture motivée d'une prestation validée et la clôture de délibération restent hors lot » par : la délibération, les cartons et la réouverture d'une prestation validée sont livrés, voir ADR-0090 ; remplace « les vues assesseurs et délibération » par : la vue du chronométreur et la vue de délibération du poste sont livrées, voir « Chronométrage » et ADR-0090 ; les parties « par : … » des deux amendements précédents de cette puce qui disent le contraire sont périmées.)_

## Conséquences

- Aucune migration ; sauvegardes `.bpm` et journal existants suffisent.
- Coût : 13 événements, 25 opérations _(Amendé le 2026-12-29 : remplace « 12 événements, 24 opérations »)_ _(Amendé le 2026-12-18 : remplace « 12 événements, 22 opérations »)_ _(Amendé le 2026-12-18 : remplace « 12 événements, 21 opérations »)_ _(Amendé le 2026-12-18 : remplace « 12 événements, 20 opérations »)_ _(Amendé le 2026-12-17 : remplace « 12 événements, 19 opérations »)_ _(Amendé le 2026-12-17 : remplace « 12 événements, 18 opérations »)_ _(Amendé le 2026-12-17 : remplace « 8 événements, 13 opérations »)_ _(Amendé le 2026-12-17 : remplace « 8 événements, 12 opérations »)_ _(Amendé le 2026-12-17 : remplace « 7 événements, 10 opérations »)_ _(Amendé le 2026-12-17 : remplace « 8 opérations »)_ _(Amendé le 2026-12-17 : remplace « 6 événements, 9 opérations »)_, un module de commandes, des erreurs au catalogue,
  `docs/API_CONTRACT.md` et `docs/MCP.md` régénérés.
- Limite : toute lecture rejoue le journal de l'épreuve ; acceptable (centaines de bulletins). _(Amendé le 2026-12-17 : ajout)_ La feuille de juge écrit un `ArtisticBallotSubmitted` par note (quelques dizaines par juge et par prestation) ; le volume du journal reste acceptable, un regroupement par lot d'envois serait une ADR propre. Chaque envoi remplace le bulletin entier : « un bulletin = un fait » reste vrai, ce n'est pas un événement par note au sens des alternatives écartées.

## Alternatives écartées

- Tables SQL dédiées — migration lourde sans besoin de requête avéré.
- État côté client — contraire à ADR-0005 et ADR-0017.
- Un événement par note — bulletin illisible tant qu'il n'est pas complet ; un fait par bulletin.
