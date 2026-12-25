# ADR-0120 : Bail par épreuve, précisions avant le lot 5 (postes, déconnexion, redémarrage)

- **Statut** : Proposée — à valider par le mainteneur avant tout code ; acceptée au merge de la PR
- **Date** : 2026-12-25
- **Ticket** : #2456
- **Amendera, à son acceptation** : [ADR-0029](0029-multi-poste-roles-bail.md), « Bail par épreuve »
  et « Opérations du contrat »

## Contexte

L'ADR-0029 décide le bail, les rôles et les opérations ; la règle pure est écrite
(`shared/domain/stations/lease.ts`). Rien n'est branché : tout compte du réseau reçoit
`lease_required` (`wsAccountRefusal`). Quatre points manquent pour écrire le lot.

## Décision

1. **Identité d'un poste** : `stationId` est un identifiant **d'appareil**, tiré une fois et gardé
   par le client (`client-connection.json` ; `localStorage` pour l'application web), envoyé à la
   connexion. Il n'est pas l'identifiant de session : une reconnexion garderait sinon son propre
   bail hors d'atteinte. Ce n'est pas un secret et il n'ouvre aucun droit sans session valide ; un
   identifiant déjà connecté sous un autre compte est refusé.
2. **Fenêtre du poste serveur** : c'est le poste `local`. Il orchestre toute épreuve **libre** sans
   prendre de bail ; dès qu'un autre poste tient le bail, il est refusé comme les autres et le
   récupère par transfert.
3. **Qui peut quoi** :
   - prendre, renouveler, rendre : un compte qui détient une permission d'orchestration sur
     l'épreuve ;
   - transférer, déconnecter : un compte qui gère les baux (`canManageLeases`) ;
   - `listStations` / `onStations` : qui gère les baux voit les postes (appareil, compte, rôles,
     baux, dernier contact) ; les autres reçoivent seulement, pour les épreuves qu'ils voient,
     l'état du bail et l'identifiant du compte qui le tient.
4. **Déconnecter** : opération nouvelle `disconnectStation { stationId }`. Les sessions du poste
   sont révoquées ; ses baux restent, deviennent orphelins en 60 s et se transfèrent.
5. **Redémarrage du serveur** : les baux sont perdus (ADR-0029). Le client qui tenait un bail et
   reçoit `lease_required` au battement le reprend **une fois**, seulement si l'épreuve est libre.

## Options écartées

- Bail en base : contredit l'ADR-0029, et un bail survivrait à un poste disparu.
- `stationId` = session : un DT reconnecté serait refusé par son propre bail.
- Libérer les baux à la déconnexion forcée : un autre poste pourrait orchestrer sans décision du DT.

## Découpage proposé

1. Moteur : baux en mémoire, opérations, `decideAccess` avec le bail réel.
2. Client : prise, battement, reprise, bandeau.
3. Écran « Postes connectés ».
