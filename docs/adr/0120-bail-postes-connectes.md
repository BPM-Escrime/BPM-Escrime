# ADR-0120 : Bail par épreuve, précisions avant le lot 5 (postes, déconnexion, redémarrage)

- **Statut** : Proposée — quatre choix validés par le mainteneur le 2026-12-25, avant le code ; acceptée
  au merge de la PR #3020. Les amendements ci-dessous prennent effet avec le lot de code.
- **Date** : 2026-12-25
- **Ticket** : #2456
- **Amende** : [ADR-0029](0029-multi-poste-roles-bail.md) (« Droits », « Comptes », « Bail par
  épreuve », « Opérations du contrat », « Journal », « Sécurité du lien »),
  [ADR-0054](0054-amendement-0029-rbac-granulaire.md) §3, §5, §8 et §9

## Contexte

L'ADR-0029 décide le bail, les rôles et les opérations ; la règle pure est écrite
(`shared/domain/stations/lease.ts`). Rien n'est branché : tout compte du réseau reçoit
`lease_required` (`wsAccountRefusal`). Il manque de quoi écrire le lot sans ouvrir de faille.

## Décision

1. **Titulaire d'un bail** : le couple **(compte, appareil)**. L'appareil est un identifiant tiré
   une fois par le client (`client-connection.json` ; `localStorage` pour l'application web), au
   format UUID, donné à la connexion par mot de passe et lié là à la session : les requêtes ne le
   répètent pas. `local` n'est jamais accepté d'un client. Un autre compte sur le même appareil
   n'hérite pas du bail. Une nouvelle connexion du même couple le retrouve. Le journal garde
   `<compte>@<session>` (ADR-0007) ; « l'appareil est l'identifiant de session » devient faux pour
   le bail seulement.
2. **Poste serveur** : le poste `local` est reconnu à son **transport** (fenêtre par IPC, agent
   MCP, mode sans fenêtre), jamais à un identifiant reçu. Il orchestre toute épreuve **libre** sans
   bail. Dès qu'un poste tient le bail, il est refusé (`lease_required`), agent MCP compris. Il la
   récupère par transfert à `local` : ce bail ne bat pas et ne devient pas orphelin ; il se rend
   par `releaseCompetitionLease`.
3. **Qui peut quoi** :
   - prendre : un compte qui détient, sur l'épreuve, une permission d'orchestration ; renouveler,
     rendre : le titulaire. Ces opérations sont **exemptées** de l'exigence de bail ;
   - transférer, déconnecter, voir tous les postes : un compte qui gère les baux **à la portée
     `station`** ; un rôle limité à des épreuves ne gère que leurs baux et ne déconnecte personne ;
   - un compte `admin` n'est déconnecté que par un `admin` ; `local` ne l'est jamais ;
   - destinataire d'un transfert : un poste connecté dont le compte a la permission
     d'orchestration sur l'épreuve, ou `local` ;
   - contrat : ces opérations déclarent `competition:read` ; la règle ci-dessus est contrôlée par
     le moteur (`permission_denied`, `scope_denied`).
4. **`listStations` / `onStations`** : qui gère les baux voit les postes (appareil, login, rôles,
   baux, dernier contact) ; les autres comptes, pour les épreuves qu'ils voient, l'état du bail et
   le login du titulaire. Ni la Vue DT, ni les juges, ni les téléphones d'arbitre.
5. **Déconnecter** : opération nouvelle `disconnectStation { stationId }`. Les sessions du poste
   sont révoquées et ses baux deviennent **libres** ; le DT les reprend ou les transfère. Le compte
   reste valable : pour l’écarter, on le supprime ou on change son mot de passe.
6. **Redémarrage du serveur** : sessions et baux sont en mémoire, donc perdus. Le client revient au
   poste seul (ADR-0029) ; après une nouvelle connexion, le bail se prend normalement.
7. **Traces** : prise forcée par transfert et déconnexion forcée entrent au journal de sécurité du
   poste (ADR-0054 §8).

## Options écartées

- Bail en base : contredit l'ADR-0029, et un bail survivrait à un poste disparu.
- Titulaire = session : un DT qui se reconnecte serait refusé par son propre bail.
- Titulaire = appareil seul : un autre compte sur l'appareil hériterait du bail.
- Déconnexion qui garde les baux : le poste reviendrait aussitôt avec eux.

## Découpage proposé

1. Moteur : baux en mémoire, opérations, `decideAccess` avec le bail réel.
2. Client : prise, battement, bandeau.
3. Écran « Postes connectés ».
