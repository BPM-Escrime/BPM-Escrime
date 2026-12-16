# ADR-0051 — On pointe un tireur en compétition par sa carte de membre du Mode Club (`checkInByMemberCard`), lien par la licence, sans migration

- **Statut** : Proposée ; amendée le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) (Mode Club servi au compte qui détient `club:*` ; validé par le mainteneur le même jour, avant le code (choix « Club accordable, granulaire »)) ; amendée le 2026-12-08 par l'[ADR-0060](0060-mode-serveur-application-web.md) (mode serveur : exception `--server` au rôle `admin` ; principe validé par le mainteneur le 2026-12-08, accepté au merge de la PR de l'ADR-0060 ; prend effet avec le lot de l'ADR-0060 qui la livre)
- **Date** : 2026-11-30
- **Tickets** : #2383 ; suite du Mode Club #1872. Complète [ADR-0018](0018-commandes-inscription.md) et
  [ADR-0022](0022-fonctions-du-poste-contrat.md), nommage [ADR-0008](0008-nommage-contrat.md),
  erreurs [ADR-0009](0009-codes-erreur.md)

## Contexte

- Le Mode Club imprime des cartes de membre au format carte bancaire (85,6 × 54 mm,
  `src/shared/utils/pdfExport/clubCardsPdf.ts`, 10 par A4, photo comprise). Le QR porte
  `BPC1:M:<code>` (`src/shared/utils/clubQr.ts`) : 10 caractères hexadécimaux, unique sur le poste
  (`clubRepo.findMemberByCardCode` cherche sans club), régénéré seulement à la demande
  (`regenerateClubCardCode`). Il ne sert aujourd'hui qu'aux combats du club.
- Le pointage d'une épreuve passe par la commande `checkIn` (`src/main/engine/commands/checkIn.ts`) :
  par identifiant ou dossard, statuts spéciaux intouchés (`canToggleCheckIn`), événements
  `FencerCheckedIn` / `FencerCheckedOut`. La tablette d'appel l'appelle par
  `POST /api/checkin/:kind/:id` (`registrationRoutes.ts`, `runRemoteCommand`).
- Le membre du club (`club_members`) et le tireur d'une épreuve (`fencers`) ne sont liés par rien.
  Les deux ont un champ `license` libre, facultatif. `identityKey` (`src/shared/utils/personIdentity.ts`)
  regroupe déjà par licence sans espaces.
- Les opérations du Mode Club ne sont servies sur le réseau qu'au compte qui détient `club:read` ou `club:write`, et, pour les fichiers de données, au rôle `admin` d'un
  poste en `--server` (ADR-0022). _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « ne sont jamais servies sur le réseau (ADR-0022) ».)_ _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code (choix « Club accordable, granulaire ») : remplace « Les opérations du Mode Club ne sont jamais servies sur le réseau, sauf au rôle `admin` d'un poste en `--server` (ADR-0022) » par « Les opérations du Mode Club ne sont servies sur le réseau qu'au compte qui détient `club:read` ou `club:write`, et, pour les fichiers de données, au rôle `admin` d'un poste en `--server` (ADR-0022) ».)_

## Décision

### Lien carte → tireur

- On lie la carte au tireur **par la licence normalisée** : espaces retirés, majuscules. Fonction
  pure `normalizeLicense` dans `src/shared/domain/fencers/`, seule règle de comparaison.
- On n'ajoute **aucune colonne de lien** ni migration : la licence est stable d'une saison à l'autre,
  le code carte aussi. On ne régénère jamais un code carte automatiquement (changement de saison,
  import, restauration) ; seulement par `regenerateClubCardCode`.

### Commande

- On ajoute la commande `checkInByMemberCard` au contrat d'épreuve (`contract.ts`), droit
  `checkin:write` (ADR-0029), outil MCP
  `check_in_by_member_card`.
  - Entrée : `competitionId`, `card` (QR lu `BPC1:M:<code>` ou code seul, normalisé par `parseClubQr` /
    `normalizeCardCode`), `dryRun`, `expectedRevision`, `commandId`.
  - Résolution : membre actif par code → licence normalisée → tireur de l'épreuve de même licence
    normalisée → `checkInFencers(ctx, { fencers: [id], present: true })` **dans la même transaction**
    (`runCommand`). Pas de nouvel événement : `FencerCheckedIn` suffit (ADR-0007).
  - Sortie : `fencerId`, `ref`, `lastName`, `firstName`, `club`, `alreadyPresent`, `revision`. Aucune
    donnée du membre au-delà de ce que l'appel distant montre déjà (pas de photo, ni notes, ni
    date de naissance).
- On ajoute la requête `listCheckInCandidates` (`competitionId`, `lastName`, `firstName`) : tireurs
  de l'épreuve dont nom et prénom normalisés (`normalizeIdentity`) correspondent. Elle **n'écrit rien**.
  Le pointage après choix passe par `checkIn` existant. On ne pointe **jamais** sur le seul nom :
  un résultat = proposition confirmée à l'écran ; plusieurs = liste à choisir ; zéro = message.
- Erreurs (catalogue `errors.ts`, catégorie entre parenthèses) :
  `member_card_unknown` (not_found : code inconnu, QR de piste ou membre archivé),
  `member_license_missing` (rule : membre sans licence), `fencer_not_found` (existant : licence
  absente de l'épreuve), `license_ambiguous` (conflict : plusieurs tireurs de l'épreuve, même
  licence), `fencer_status_locked` (conflict : retiré, exclu ou forfait, `canToggleCheckIn`).
  Les quatre premiers ouvrent le repli par nom à l'écran. Messages de l'écran : clés `apiError.<code>` (ADR-0009).

### Postes

- Poste fixe : lecteur webcam existant (`QrScanner.tsx`) dans l'écran d'appel, puis
  `useBpmClient().checkInByMemberCard`.
- Tablette ou téléphone : page d'appel distante (`checkin.html`), caméra, route
  `POST /api/checkin/card` derrière `checkinGuard`, qui appelle la même commande par
  `runRemoteCommand`. Seul le code de la carte circule ; aucune opération du Mode Club n'est
  servie sur le réseau à un compte qui ne détient pas `club:*` (ADR-0022). _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « servie sur le réseau (ADR-0022
  inchangée). »)_ _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code (choix « Club accordable, granulaire ») : remplace « aucune opération du Mode Club n'est servie sur le réseau hors `--server` (ADR-0022) » par « aucune opération du Mode Club n'est servie sur le réseau à un compte qui ne détient pas `club:*` (ADR-0022) ».)_

### Licence du membre

- Une carte n'est **utilisable en compétition** et le badge **imprimable** qu'avec une licence.
  L'impression d'un badge sans licence est refusée (`member_license_missing`).
- Cartes déjà imprimées d'un membre sans licence : **conservées**. Le code ne change pas ; dès
  que la licence est saisie, la même carte pointe en compétition. Pas de réimpression.
- Édition d'un membre (`registerClubMember` / `updateClubMember`) : licence enregistrée
  normalisée ; facultative (un membre loisir peut ne pas en avoir) ; refus d'une licence déjà
  portée par un autre membre actif du même club (`license_duplicate`, conflict).

### Badge carte d'accès

- On ajoute un gabarit de badge 85,6 × 54 mm, **sans photo** : QR, code en clair, nom et prénom,
  licence. Export vectoriel SVG en millimètres, un fichier par membre (ou ZIP), utilisable par un
  trancheur 3D (relief ou multicolore) comme par une imprimante. Les cartes PDF actuelles restent.
- Photo hors périmètre : jamais dans le QR, jamais sur le badge.

## Conséquences

- Un tireur sans licence dans l'épreuve, ou dont la licence diffère de celle du club (saisie,
  espaces internes autres que blancs), ne se pointe que par le nom.
- La commande lit `club_members` depuis le moteur d'épreuve : premier lien épreuve → Mode Club.
  Le test d'ADR-0022 reste vrai pour `contractClub.ts` : servi au seul compte qui détient `club:*`.
  _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « reste vrai pour `contractClub.ts`. »)_ _(Amendé le 2026-12-15 par l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md), validé par le mainteneur le même jour, avant le code (choix « Club accordable, granulaire ») : remplace « Le test « jamais sur le réseau » d'ADR-0022 reste vrai pour `contractClub.ts`, hors `--server` » par « Le test d'ADR-0022 reste vrai pour `contractClub.ts` : servi au seul compte qui détient `club:*` ».)_
- Lot 1 (#2383) : domaine (`src/shared/domain/fencers/memberCheckIn.ts`), commande et requête
  (`src/main/engine/commands/memberCardCheckIn.ts`), codes d'erreur, outil MCP, bouton « Scanner
  une carte » de l'appel et sa fenêtre (`CardCheckInModal`, repli par nom).
- Reste : page d'appel distante (tablette, `POST /api/checkin/card`), gabarit de badge, validation
  de la licence au Mode Club (`license_duplicate`).
- Génération STL directe : hors lot.

## Alternatives écartées

- **Colonne `fencers.club_member_id`** : migration (ADR-0011), lien perdu à chaque nouvelle épreuve
  ou import FFE ; la licence suffit.
- **Inscription automatique sur le nom** : homonymes, erreur silencieuse.
- **Licence ou photo dans le QR** : donnée personnelle lisible par tout scanner ; carte à
  réimprimer à chaque changement.
- **Licence obligatoire pour tout membre** : bloque les membres loisir et les cartes existantes.
- **Servir le Mode Club sur le réseau pour la tablette** : contraire à ADR-0022 ; seul le code circule.
