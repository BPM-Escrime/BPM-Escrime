# ADR-0072 — Correction d'une feuille de poule signée par tous : déverrouillage explicite au poste

- **Statut** : Acceptée ; amendée le 2026-12-13 (statut rétabli après fusion de la PR #2742, validé par le mainteneur ; suites non livrées dans ce lot)
- **Date** : 2026-12-13
- **Tickets** : (à créer, cas de Colmar : point marqué en mort subite impossible à rajouter)

## Contexte

- Quand tous les tireurs d'une poule ont signé la feuille (tablette, #2159), la poule se verrouille.
  - Moteur : `signPoolSheet` refuse une signature supplémentaire (`signatures_locked`,
    `src/main/engine/commands/signatures.ts:52-53`). Les signatures sont une pièce jointe hors
    journal : elles ne changent ni score ni classement.
  - Tablette : `src/remote/pool.html:748-753`, bouton figé.
  - Poste PC : `isSignedLocked` (`src/renderer/hooks/poolView/usePoolViewState.ts:241-246`) rend
    `isLocked` vrai. Ce drapeau désactive la saisie des scores (`PoolScoreMatrix.tsx:214`,
    `PoolMatchList.tsx:321`, `usePoolViewInput.ts:381,507`).
  - Le moteur n'applique pas ce verrou aux scores : `recordScore` n'interroge pas les signatures.
    Le blocage est donc purement d'interface.
- Cas réel : un point de mort subite (6 pts) saisi sur la tablette après signature ; le DT ne peut
  pas corriger le score sur le PC. Aucun moyen légitime de corriger sans bricolage.
- Il existe déjà un déverrouillage explicite pour la poule figée après tirage du tableau :
  `tableauFreeze.correcting` (#1996, `usePoolViewState.ts:244-245`). Le verrou de signature n'a pas
  d'équivalent.
- Contrainte : toute correction de score passe par une commande du contrat, journalisée
  ([ADR-0005](0005-journal-un-fait-un-chemin.md), [ADR-0006](0006-expected-revision.md)). Une
  décision sur la règle de verrouillage relève de cette ADR.

## Décision

Un déverrouillage explicite, réservé au poste PC avec le droit de gestion de l'épreuve, permet
de corriger une poule signée. Deux variantes, à trancher par le mainteneur.

### Variante A — levée d'affichage seule (non retenue)

- Une commande `unlockPoolSheet` (verbe + objet, [ADR-0008](0008-nommage-contrat.md)) lève le
  verrou **sur le PC** pour une poule donnée. Les signatures restent en place.
- Événement journal `PoolSheetUnlocked` (au passé, identifiants seulement,
  [ADR-0007](0007-format-evenement.md)). Pas de migration : l'état de verrouillage est dérivé
  (`session_state` ou projection, [ADR-0017](0017-projections-etat-epreuve.md)).
- Le drapeau `isSignedLocked` devient faux tant que le déverrouillage n'est pas refermé
  (`lockPoolSheet`, ou fin de la saisie). Le déverrouillage est remis à zéro à la clôture du tour.
- Les tablettes restent verrouillées : aucune signature n'est effacée. Le PC peut corriger, mais
  la feuille signée reste la feuille signée (preuve papier conservée).
- Pour un score corrigé, la feuille ne se re-signe pas tant qu'on ne l'efface pas : à l'équipe de
  décider (variante B si nécessaire).

Coût : faible. Ne règle pas le cas où la feuille signée ne correspond plus au résultat.

### Variante B — effacement des signatures (retenue)

- Une commande `resetPoolSignatures` efface les signatures de la poule (table des signatures,
  migration **non** requise : suppression de lignes hors journal).
- **Hors journal** (remplace « événement journal `PoolSignaturesReset` ») : les signatures sont
  des images, hors journal par RGPD (#2159, `signatures.ts`). Pas d'événement journalisé, pas de
  migration.
- Avis interne `pool:signatures_reset` (bus `publishCompetitionEvent`, champ `poolId`) : le serveur
  distant vide son cache `poolSignaturesCache` pour la poule, donc les tablettes se déverrouillent
  et doivent re-signer. Le PC remet son état à zéro (`resetSignedFencerIds`).
- Les tablettes ouvertes ne se mettent à jour qu'au prochain chargement de la feuille (pas de
  push temps réel dans ce lot).
- Le PC garde la correction tant que la poule n'est pas re-signée ; le verrou reprend sa
  place une fois tous les tireurs signés à nouveau.

Coût : plus fort. Efface une preuve de signature ; le DT doit faire re-signer les tireurs. Garde
la cohérence entre tablettes et PC.

### Commun aux deux variantes

- Droit : gestion de l'épreuve (`competition:write`, choix 2), jamais sur le réseau
  ([ADR-0022](0022-fonctions-du-poste-contrat.md)).
- Suite, **non livrée dans ce lot** : refus si le tour est clos ou si un tableau est généré (même règle que la préparation,
  [ADR-0066](0066-preparation-poules-figee-au-lancement.md)). Seuls `pool_not_found` et `pool_not_signed` sont contrôlés.
- Erreur de catalogue si besoin ([ADR-0009](0009-codes-erreur.md)).
- Suite, **non livrée dans ce lot** : bannière visible sur le PC tant que le déverrouillage est actif.
- Outil MCP : non exposé dans ce lot (choix 4 ci-dessous).

## Conséquences

- Variante A : le journal garde la trace de la correction ; la signature reste opposable.
- Variante B : cohérence des signatures ; la preuve de la signature initiale est perdue, sauf si
  elle est journalisée à part.
- Dans les deux cas, le verrou reste une règle d'interface ; l'engine ne bloque pas les scores.
  Cette ADR ne le change pas (un contrôle moteur sur `recordScore` serait une décision séparée).
- Aucun code avant validation du mainteneur (variante retenue, `CLAUDE.md`).

## Choix retenus (2026-12-13)

1. **Variante B** retenue par le mainteneur : effacement des signatures.
2. Droit : gestion de l'épreuve (`competition:write`), tranché par le mainteneur le 2026-12-13.
3. Pas de contrôle moteur sur `recordScore` dans cette ADR : décision séparée, non prise.
4. Outil MCP : non exposé dans un premier temps (écriture sur autorisation seulement).
5. ADR-0008 : `resetPoolSignatures` prend `expectedRevision` et `commandId` pour la forme du contrat. Contrôlé par la transaction comme les autres commandes ; aucun événement ajouté (ADR-0006). Décision du mainteneur le 2026-12-13 : ajout, pas d'amendement d'ADR-0008.
