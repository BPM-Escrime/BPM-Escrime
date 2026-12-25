# ADR-0114 — Arbitres d'une journée : résolution commune de plusieurs épreuves

- **Statut** : Acceptée (2026-12-24, validée par le mainteneur avant le code) ; amendée le 2026-12-25 par l'[ADR-0119](0119-epreuve-sur-plusieurs-journees.md) (Périmètre : épreuve répartie sur des journées ; validé par le mainteneur le 2026-12-25 (« Valider et merger », PR #3018), à effet avec le lot qui la livre)
- **Date** : 2026-12-24
- **Tickets** : #2427 (suite de #1959)

## Contexte

Chaque épreuve affecte ses arbitres de son côté et écarte ceux déjà pris ailleurs
([ADR-0014](0014-affectation-arbitres-moteur-unique.md), `listBusyElsewhere`). L'épreuve servie en premier
garde les meilleurs : une répartition sans manque peut exister sans être trouvée.

## Décision

- **Créneau commun** : les épreuves de la journée **cochées par le DT**. Aucune heure n'est lue.
- **Périmètre** : les poules (principaux, puis assistants selon le réglage des rôles de chaque
  épreuve, [ADR-0084](0084-arbitres-multiples-roles.md)). Le tableau n'est pas couvert. _(Amendé le 2026-12-25, [ADR-0119](0119-epreuve-sur-plusieurs-journees.md) §5 : épreuve répartie : la commande ne l'affecte que sur sa première journée, qui seule a des poules.)_
- **Commande** `assignEventDayReferees` ([ADR-0008](0008-nommage-contrat.md)) :
  `{ dayId, competitionIds, replace?, lockedMatchIds?, dryRun }`, droit `station:admin`, une
  seule transaction ([ADR-0005](0005-journal-un-fait-un-chemin.md)). Elle écrit les arbitres de
  poule comme `assignReferees`, sans nouveau format d'événement.
- **Un seul moteur** ([ADR-0014](0014-affectation-arbitres-moteur-unique.md)) : un seul appariement
  (`solveRefereeMatching`) sur tous les créneaux. Un arbitre est la même personne d'une épreuve à
  l'autre par son lien avec l'arbitre de journée ; il n'est candidat que pour les épreuves où il
  est lié.
- **Enchaînement** : faute d'arbitres, un arbitre peut enchaîner des poules d'une même épreuve,
  jamais de deux épreuves cochées : la poule reste sans arbitre et le manque est expliqué.
- **Neutralité par créneau** : chaque poule garde les critères de son épreuve
  (`MatchingSlot.neutrality`, qui remplace pour ce créneau la règle de l'appel).
- **Équilibrage** : actif si une des épreuves cochées le demande.
- **Gardés** : les affectations des poules non remplacées et les matchs verrouillés ; leurs
  arbitres ne sont pas repris ailleurs. Les arbitres occupés dans une épreuve non cochée de la
  journée et les absents (RG-A04) restent écartés.
- **Diagnostic** : les manques nomment l'épreuve, les poules, les arbitres possibles et les
  conflits.
- **Écran** : bouton dans la Journée, aperçu (`dryRun`) puis écriture.

## Conséquences

- La règle pure va dans `shared/domain/referees` ; le moteur lit les épreuves et écrit.
- Aucune migration.
- L'ordre d'ouverture des épreuves ne change plus le résultat d'une affectation commune.

## Alternatives écartées

- **Créneau déduit des heures prévues ou du planning** (#1958) : données souvent absentes.
- **Neutralité la plus stricte appliquée à toutes** : manques déclarés à tort.
- **Enchaîner `assignReferees` épreuve par épreuve** : c'est le problème actuel.
