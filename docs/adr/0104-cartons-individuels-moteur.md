# ADR-0104 — Les cartons des matchs individuels passent par le moteur

- **Statut** : Proposée
- **Date** : 2026-12-22
- **Tickets** : #2187 ; suite annoncée par l'[ADR-0028](0028-cartons-equipe-moteur.md) (question 7)

## Contexte

Les cartons d'équipe et de relais sont des faits du journal (ADR-0028). Ceux des matchs
individuels ne le sont pas : à la fin d'un match, `matchFinish.ts` les envoie à
`recordMatchEvents` avec le motif `unknown`, le groupe 1 et 0 point. L'escalade est perdue et la
feuille ne porte pas le groupe, obligatoire d'après le t.163.

## Décision

1. **Commandes** ([ADR-0008](0008-nommage-contrat.md)), droit `score:write`, outils MCP
   `give_match_card` et `cancel_match_card` :
   - `giveMatchCard { competitionId, matchId, side: 'A' | 'B', reason?, type?, dryRun?,
expectedRevision?, commandId? }` : exactement un de `reason` (type calculé par
     `determineCardType` sur les cartons du tireur dans le match) ou `type` (appareil de piste,
     sans motif) ;
   - `cancelMatchCard`, écran et MCP seulement (ADR-0028 § 1).
2. **Journal** : `MatchCardGiven { matchId, fencerId, cardId, type, reason | null }` et
   `MatchCardCancelled { matchId, cardId }`. Groupe, points et exclusion se recalculent.
3. **Score** : aucun effet automatique (ADR-0028 § 3).
4. **Carton noir** : dans la même transaction, retrait du tireur
   ([ADR-0016](0016-retrait-reintegration-tireur.md), `reason: 'exclusion'`, `blackCard: true`).
   Le traitement des résultats suit le règlement de l'arme : annulés en escrime (o.74.3, o.79.2),
   points des adversaires conservés au Sabre Laser (Livret 2 VIII.7).
5. **Cartons P** : règles de l'ADR-0028 (§ 5 bis) inchangées (élimination directe, escrime
   olympique).
6. **Stockage** : table `match_cards`. Migration : `reason` et `card_group` deviennent
   facultatifs (carton d'appareil sans motif, affiché « groupe à compléter »). Les lignes
   existantes restent telles quelles, sans événement fabriqué.
7. **Chemins** : écran, tablette (`source: 'tablet'`), appareils (`cyrano`, `opp2`, par
   différence des compteurs) et MCP appellent les mêmes commandes, au moment du carton.
   `recordMatchEvents` ne porte plus que touches, sorties et chrono.
   `replaceSimulatedMatchEvents` et l'entraînement ne changent pas.

## Questions à trancher par le mainteneur

1. **Tablette** : elle n'envoie aujourd'hui que la liste des types. Recommandé : envoyer le motif
   avec chaque carton (évolution de `arena_control`). Autre choix : `type` seul, groupe complété
   ensuite par le Directoire technique.
2. **Groupe à compléter** : faut-il une commande dès le premier lot, ou annuler puis redonner le
   carton suffit-il (recommandé) ?
3. **Escalade entre matchs** : limitée au match (recommandé, t.159) ?

## Conséquences

- Le journal grossit d'un événement par carton ; les cartons survivent à un rejeu.
- Une migration et un changement du protocole de la tablette (selon la question 1).
- Lots : domaine ; commandes, journal et migration ; écran ; tablette et appareils.
