# ADR-0072 — Correction d'une feuille de poule signée par tous : déverrouillage explicite au poste

- **Statut** : Acceptée (2026-12-13, variante B retenue par le mainteneur ; PR #2742 fusionnée) ; amendée le 2026-12-13 (validé par le mainteneur, « Corrige » et « Fais tout ») : passage hors journal (remplace « événement journal `PoolSignaturesReset` »), avis interne `pool:signatures_reset`, droit `competition:write`, pas d'outil MCP, `expectedRevision` et `commandId` acceptés pour la forme (choix 5), garde `bracket_exists`, bannière retirée, suite « tour clos » retirée.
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

Un déverrouillage explicite, depuis le poste PC avec le droit de gestion de l'épreuve (*Amendé le 2026-12-13 : remplace « réservé au poste PC » ; le poste qui tient le bail de l'épreuve, ADR-0029, est admis*), permet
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
  migration **non** requise : suppression de lignes hors journal). *Amendé le 2026-12-13 : remplace « à confirmer » (retiré).*
- **Hors journal** (*Amendé le 2026-12-13 : remplace « événement journal `PoolSignaturesReset` »*) : les signatures sont
  des images, hors journal par RGPD (#2159, `signatures.ts`). Pas d'événement journalisé, pas de
  migration.
- *Amendé le 2026-12-13 : remplace « le cache `poolSignaturesCache` est invalidé » par l'avis interne ci-dessous.* Avis interne `pool:signatures_reset` (bus `publishCompetitionEvent`, champ `poolId`) : le serveur
  distant vide son cache `poolSignaturesCache` pour la poule, donc les tablettes se déverrouillent
  et doivent re-signer. Le PC remet son état à zéro (`resetSignedFencerIds`).
- *Amendé le 2026-12-13 : remplace « `pool_signature_updated` est émis » ; pas d'émission `pool_signature_updated` dans ce lot :* les tablettes ouvertes ne se mettent à jour qu'au prochain chargement de la feuille.
- Le PC garde la correction tant que la poule n'est pas re-signée ; le verrou reprend sa
  place une fois tous les tireurs signés à nouveau.

Coût : plus fort. Efface une preuve de signature ; le DT doit faire re-signer les tireurs. Garde
la cohérence entre tablettes et PC.

### Commun aux deux variantes

- Droit : gestion de l'épreuve (`competition:write`, choix 2). *Amendé le 2026-12-13 : remplace « station:admin ou droit de gestion de l'épreuve », « jamais sur le réseau ».* Le refus réseau relève aujourd'hui du bail (`lease_required`, ADR-0029) ; aucune règle de droit de poste n'est ajoutée ici ([ADR-0022](0022-fonctions-du-poste-contrat.md)).
- Modifiable tant que le tableau d'élimination directe n'est pas tiré : refus `bracket_exists` sinon (garde reprise de `addPoolFencer` et `closePoolRound`, *Amendé le 2026-12-13 : remplace « refus si le tour est clos ou si un tableau est généré (ADR-0066) »*).
- Erreur de catalogue si besoin ([ADR-0009](0009-codes-erreur.md)).
- *Amendé le 2026-12-13 : remplace « bannière visible sur le PC tant que le déverrouillage est actif » (retirée : la variante B n'a pas d'état de déverrouillage persistant).*
- Outil MCP : non exposé dans ce lot (choix 4 ci-dessous). *Amendé le 2026-12-13 : remplace « même nom en snake_case si exposé — à décider ».*

## Ordre code / amendement

Le code (`93bbb81`) a été commité avant la validation écrite des amendements (`09bc796`). Ordre accepté par le mainteneur le 2026-12-13 et signalé dans la PR ; ADR-0001 n'est pas réécrit.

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
5. ADR-0008 : `resetPoolSignatures` prend `expectedRevision` et `commandId` pour la forme du contrat. `expectedRevision` contrôlé par la transaction ; `commandId` accepté pour la forme seulement : sans événement au journal, le rejeu n'est pas détecté (ADR-0006). Décision du mainteneur le 2026-12-13 : ajout, pas d'amendement d'ADR-0008.
