# ADR-0063 — Appel médical : appel tablette, relais aux postes, chrono de pause blessure, journal

- **Statut** : Proposée, amendée le 2026-12-10 (réponses aux questions 2 et 4 ; questions 1 et 3 ouvertes) ; en attente de la validation du mainteneur avant tout code ; acceptée au merge de sa PR (revue du mainteneur, sans auto-merge)
- **Date** : 2026-12-09
- **Tickets** : #2535 ; liens #386, #2000, #2534, #2456, #2526, #2533. Dépend de l'[ADR-0059](0059-appels-dt-multi-poste.md) (appel DT, encore **Proposée**) dont il reprend le mécanisme

## Contexte

- Il n'existe pas d'appel médical. En cas de blessure, l'arbitre fait appeler le médecin à la voix ou passe par le DT.
- L'appel DT (carton noir, abandon signalé par la tablette ou l'appareil de piste) est décrit par l'[ADR-0059](0059-appels-dt-multi-poste.md) : registre en mémoire du moteur, `listDtCalls` / `onDtCalls`, `acknowledgeDtCall`, relayés aux postes clients. L'ADR-0059 n'est pas acceptée : rien n'est codé à ce jour.
- Un appel médical est une demande d'intervention, comme l'appel DT. Le fait médical (abandon pour blessure) est déjà journalisé par la commande de retrait (`withdrawFencer`, [ADR-0016](0016-retrait-reintegration-tireur.md)).
- Le règlement prévoit une interruption médicale limitée (pause blessure, chrono dédié).
- RGPD : aucun diagnostic ni donnée de santé nominative stockés (cf. `docs/RGPD_TECHNIQUE.md`).

## Décision proposée

### 1. Appel médical = second registre sur le même mécanisme

- Le registre des appels de l'ADR-0059 accueille un `kind` : `dt` ou `medical`. Même règle pure (remplacement par arène, annulation, acquittement idempotent), dans `src/shared/domain/dtCalls/`. Pas de duplication.
- Identifiants seulement : `arenaId`, `matchNumber`, `fencerId`, `side` (`A` / `B`), horodatage, `id`.
- Pas de base, pas de migration ; redémarrage du moteur = registre vidé (comme l'ADR-0059).

### 2. Opérations du contrat (nommage [ADR-0008](0008-nommage-contrat.md))

- `callMedical` (écriture, depuis la tablette ou l'appareil de piste ; `score:write`) : ouvre l'appel sur l'arène, tireur et côté. Remplace l'appel précédent de la même arène.
- `cancelMedicalCall` (`score:write`, annulable par l'arbitre).
- `acknowledgeMedicalCall` (`score:write`) : prise en charge (`taken`, `on_site`, `done`) ; le statut est porté par le registre, pas par le journal.
- `onMedicalCalls` (abonnement) et `listMedicalCalls` (requête) : même forme que ADR-0059 ; diffusion à tous les postes, retrait partout à la fin.
- Le rôle « médical » (page distante `/medical`, authentifiée) est **hors de cette ADR** : il demande une décision de rôle et de droits (ADR-0054). Tant qu'il n'existe pas, la prise en charge se fait depuis les postes avec `score:write`.

### 3. Chrono de pause blessure

- Règle pure dans `src/shared/domain/match/` : durée réglable (défaut réglementaire, à confirmer), état `running` / `ended`, horodatage injecté.
- Le match est suspendu tant que le chrono tourne : état porté par l'appel médical, pas par le score.
- Affichage tablette et écran d'arène ; signal à la fin.

### 4. Journal (ADR-0005, ADR-0007)

- **Registre seul** (réponse à la question 2) : les appels médicaux ne sont pas écrits au journal. Pas de migration, pas de format d'événement à valider. Le registre est en mémoire, comme l'ADR-0059.
- Le fait médical reste celui de `withdrawFencer` (abandon pour blessure), déjà journalisé.
- Issue : reprise du match, ou abandon pour blessure **avec confirmation DT obligatoire** (réponse à la question 4), via la confirmation d'abandon existante (`withdrawFencer`). L'arbitre ne saisit pas l'abandon seul.

### 5. Hors périmètre

- Appareils Cyrano / OPP2 : relais seulement si le protocole le permet ; sinon tablette seule, à documenter plus tard.
- KPI par épreuve (nombre d'appels médicaux) : à ajouter après décision sur le journal.

## Conséquences

- Dépend de l'acceptation de l'ADR-0059 ; ordre de livraison : ADR-0059, puis cette ADR.
- Tests : domaine (remplacement, annulation, chrono), `contractNaming.test.ts`, droits, journal.
- Docs : `docs/API_CONTRACT.md`, `docs/MCP.md` (`npm run docs:mcp`), `docs/ARBITRAGE.md`, `docs/RGPD_TECHNIQUE.md` si des données changent.

## Réponses du mainteneur (2026-12-11, « valide tout avec vos recommandations »)

1. **Durée de la pause blessure** : réglage par épreuve, défaut de **3 minutes**, à vérifier au règlement de l'arme avant le codage (non confirmé en ligne à la date de l'amendement). Le défaut est une valeur de réglage, pas une règle figée.
2. ~~Journal ou registre seul~~ : **répondue, registre seul** (section 4).
3. **Rôle « médical » et page `/medical`** : **ADR distincte**, à écrire quand le rôle sera décidé. Hors de cette ADR ; l'appel reste traité par les postes en `score:write`.
4. ~~Abandon pour blessure~~ : **répondue, confirmation DT obligatoire** (section 4).

## Alternatives écartées

- **Second système d'appel** : duplique l'ADR-0059 et son relais multi-poste.
- **État médical dans le score** : mélange une intervention et un fait sportif.
- **Stockage d'un diagnostic** : hors besoin, contraire au RGPD.
