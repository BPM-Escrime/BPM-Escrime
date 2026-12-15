# ADR-0059 — Appels du DT relayés aux postes clients et acquittés depuis tout poste

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-15, après les réponses du
  2026-12-11) ; droits écrits en permissions du catalogue de l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md),
  acceptée depuis (§2 ci-dessous, réponse 1). Lot de code de #2534 livré : §1 à §3 en vigueur,
  transition close (§5), ADR-0029 amendée sur place (§ « Droits »). _(Amendé le 2026-12-15 :
  remplace « Proposée (en attente de la validation du mainteneur avant tout code) », puis, avec
  le lot de #2534, « Jusqu'au lot de code de #2534, le contrat et l'écran restent tels que le
  décrit le Contexte (§5, transition). L'amendement de l'ADR-0029 (droits) s'écrit sur place avec
  ce lot. ».)_ Amendée le 2026-12-08 par l'[ADR-0060](0060-mode-serveur-application-web.md) (mode serveur : exception `--server` au rôle `admin` ; principe validé par le mainteneur le 2026-12-08, accepté au merge de la PR de l'ADR-0060 ; prend effet avec le lot de l'ADR-0060 qui la livre)
- **Date** : 2026-12-07
- **Tickets** : #2534 ; liens #2456, #2526, #2533, #2535. Amende l'[ADR-0029](0029-multi-poste-roles-bail.md) (droits) et précise l'[ADR-0022](0022-fonctions-du-poste-contrat.md) (fonctions du poste)

## Contexte

Faits, à la date de l'ADR :

- L'appel du DT (carton noir, abandon signalé par la tablette ou l'appareil de piste) arrive à
  l'écran par l'abonnement `onRemoteActivity` (`kind: 'dt_call'`, `'dt_call_cancelled'`) et
  s'acquitte par la commande `acknowledgeDtCall` (`contractRemote.ts`). Émetteurs :
  `arenaControl.ts`, `matchFinish.ts`, `routes/matchRoutes.ts`. Acquittement :
  `RemoteScoreServer.acknowledgeDTCall` émet `arena:{id}:dt_call_ack` à la tablette.
- Ces deux opérations sont en `remote:admin` : fonction du poste, jamais servie sur le réseau
  hors `--server` (ADR-0022) _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « jamais servie sur le réseau (ADR-0022) ».)_ et jamais relayée par le poste client (`relayed()`, `ipcAdapter.ts`, ADR-0029). Un
  poste client ne voit donc aucun appel et ne peut pas l'acquitter.
- L'état « appels en cours » n'existe que dans l'écran du poste serveur (`DTCallNotification`,
  `useState`). Un écran ouvert après l'appel, ou rechargé, le perd.
- L'avis porte `fencerName` : un nom, sur un avis de l'écran local.
- Le carton noir et l'abandon, eux, sont déjà des faits journalisés par leurs commandes
  (`giveCard`, `withdrawFencer`…). L'appel n'est qu'une demande d'intervention.

## Décision

### 1. L'appel du DT n'est plus une fonction du poste, mais une donnée de l'épreuve

- Le moteur tient le registre des appels en cours, **en mémoire** (`src/main/engine/commands/dtCalls.ts`),
  par épreuve et par arène. Règle pure dans `src/shared/domain/dtCalls/` (heure injectée,
  ADR-0002) : un nouvel appel sur une arène remplace le précédent ; annulation et acquittement le
  retirent ; acquitter un appel absent ne fait rien (idempotent, deux postes peuvent cliquer en
  même temps).
- Pas de journal (ADR-0005) : un appel n'est pas un fait de la compétition. Pas de base, pas de
  migration : un redémarrage du moteur vide le registre, comme le bail (ADR-0029).
- Les émetteurs du serveur distant (`arenaControl`, `matchFinish`, `matchRoutes`) alimentent ce
  registre au lieu d'émettre directement l'avis `dt_call`.

### 2. Opérations du contrat (nommage [ADR-0008](0008-nommage-contrat.md))

- `listDtCalls` (requête, `competitionId`) : appels en cours de l'épreuve. Un poste qui arrive
  après l'appel relit l'état, pas seulement l'événement.
- `onDtCalls` (abonnement, `competitionId` facultatif) : `{ change: 'raised' | 'cancelled' |
'acknowledged', call }`. `call` porte des identifiants seulement : `arenaId`, `arenaNumber`,
  `matchNumber`, `competitionId`, `reason`, `fencerId`, horodatage, `id` de l'appel. **Plus de
  `fencerName`** : l'écran le résout dans l'épreuve qu'il a déjà.
- `acknowledgeDtCall` garde son nom et son entrée (`competitionId`, `arenaId`). Il retire l'appel
  du registre, prévient la tablette (`dt_call_ack`, inchangé) et publie `acknowledged` à tous les
  postes.
- Droits (amendement de l'ADR-0029, § « Droits ») :
  - `listDtCalls`, `onDtCalls` : `score:write` sur l'épreuve, soit le groupe OU
    `score:write_pool` | `score:write_tableau` | `score:write_sabre_laser` de l'ADR-0054 (§5 ;
    `GROUPE_SAISIE` dans le code). Ce sont des lectures, mais réservées à qui saisit la piste ;
    `decideAccess` applique la portée du compte. Pas servies aux sockets sans compte (Vue DT
    publique, `WS_READ_PERMISSIONS` inchangé).
  - `acknowledgeDtCall` : `remote:admin` → `score:write`, même groupe OU (saisie de la piste,
    sans bail). Elle rejoint la liste des commandes `score:write` de l'ADR-0029.
    _(Amendé le 2026-12-15, ADR-0054 acceptée : `score:write` s'écrit en groupe OU du catalogue ;
    remplace « `score:write` sur l'épreuve. » et « `remote:admin` → `score:write` (saisie de la
    piste, sans bail). ».)_
- Ces trois opérations ne sont plus dans `STATION_PERMISSIONS` : `relayed()` les envoie au
  serveur depuis un poste client, sans code propre au relais. Pas de nouveau canal IPC ni
  d'événement socket parallèle.
- `onRemoteActivity` perd `dt_call` et `dt_call_cancelled`.
- Outils MCP : générés pour `listDtCalls` et `acknowledgeDtCall` (`list_dt_calls`,
  `acknowledge_dt_call`), en écriture sur autorisation comme les autres `score:write`.

### 3. Écran

- `DTCallNotification` lit `listDtCalls` au montage et à la reconnexion, puis applique
  `onDtCalls`, par `useBpmClient()` (plus par `useRemoteApi`). Même composant sur le poste serveur
  et le poste client.
- Alerte sonore : une seule par `id` d'appel et par écran (ensemble des `id` déjà sonnés) ; rien
  à la relecture d'un appel déjà connu.
- Actions liées (rapport de carton noir, confirmation d'abandon) : inchangées, par leurs
  commandes, relayées comme toute commande d'épreuve.

### 4. Hors périmètre

- Appel médical (#2535), déconnexion de tablette, erreur de synchro : même modèle, ADR ou
  amendement à part quand ils seront traités.

### 5. Transition _(Ajouté le 2026-12-15, à l'acceptation)_

- Jusqu'à la livraison du lot de code de #2534, le contrat et l'écran restent tels que le
  décrit le Contexte : `acknowledgeDtCall` en `remote:admin`, ni `listDtCalls` ni `onDtCalls` ;
  l'écran reçoit l'appel et son annulation par `onRemoteActivity` (`dt_call`,
  `dt_call_cancelled`). Ce lot livre les §1 à §3 ensemble, retire le test de transition
  (`dtCallsTransition.test.ts`) et réécrit les cas `onRemoteActivity` de
  `DTCallNotification.test.tsx` sur `listDtCalls` / `onDtCalls`.
- Transition close le 2026-12-15 par le lot de #2534 : `dtCallsTransition.test.ts` retiré,
  `DTCallNotification.test.tsx` réécrit sur `listDtCalls` / `onDtCalls`. _(Ajouté le 2026-12-15,
  #2534.)_

## Conséquences

- Un DT sur un poste client voit et acquitte les appels ; l'acquittement retire l'appel partout.
- Tests : domaine (remplacement, annulation, acquittement idempotent) ; `contractNaming.test.ts`
  (liste `score:write`) ; `wsAdapter` (refus sans compte, refus hors portée) ; relais
  (`relayed('acknowledgeDtCall') === true`) ; composant (pas de double son, relecture).
- `npm run docs:mcp` (deux outils), `docs/API_CONTRACT.md`, `docs/ARBITRAGE.md`.
- Coût : un registre de plus en mémoire du moteur ; `fencerName` à résoudre dans l'écran.

## Réponses du mainteneur (2026-12-11, « valide tout avec vos recommandations »)

1. **Droit** : `score:write` (cette ADR). Pas de droit dédié. _(Amendé le 2026-12-15 : l'ADR-0054,
   acceptée depuis, écrit `score:write` en groupe OU de permissions du catalogue (son §5) ; remplace
   « l'[ADR-0054](0054-amendement-0029-rbac-granulaire.md) reste proposée et n'est pas un
   prérequis ».)_
2. **Pointage** : `checkIn` ne voit pas les appels. Ajouter une lecture plus tard seulement si un besoin apparaît.
3. **`fencerName`** : identifiants seulement dans l'avis ; l'écran résout le nom dans l'épreuve qu'il a déjà.

Ces réponses lèvent les questions ouvertes. Validation du mainteneur le 2026-12-15 (« Valide
l'ADR 0059 »). _(Amendé le 2026-12-15 : remplace « l'ADR s'accepte au merge de sa PR ».)_

## Alternatives écartées

- **Relayer `onRemoteActivity` tel quel** : il est en `remote:admin` et porte des avis du poste
  (logo, note du kiosque, conflit d'adresse IP) ; l'ouvrir au réseau élargirait trop la surface.
- **Événement socket dédié aux postes clients** : second chemin, interdit par l'ADR-0020 et
  l'ADR-0029 (un seul transport, le contrat).
- **État des appels dans l'écran seulement** : un poste arrivé après l'appel ne le voit pas.
- **Appels en base** : migration pour une donnée éphémère ; le registre suit le bail.
