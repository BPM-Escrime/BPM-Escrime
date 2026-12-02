# ADR-0054 — Les salves des combats du Mode Club sont enregistrées sur le combat (`club_bouts.salves_a` / `salves_b`, migration), et la simulation de club en génère

- **Statut** : Proposée
- **Date** : 2026-12-02
- **Tickets** : #2522

## Contexte

- La tablette arbitre compte les salves d'un tireur (Sabre Laser, entraînement et Mode Club) : `arena_control` `salve`, compteur `salvesA` / `salvesB` sur le combat de l'arène (PR #2523).
- Les combats d'entraînement gardent ce compte dans l'historique de session (`TrainingMatchRecord.salvesA` / `salvesB`, `matchFinish.ts`), sans persistance d'épreuve.
- Les combats du Mode Club sont persistés dans `club_bouts` (migration 51 pour `zones_a` / `zones_b`, ADR-0031). Aucune colonne ne porte le compte de salves : il est perdu à la fin du combat.
- La simulation de club (#2512, `clubSimulation.ts`) produit des combats Sabre Laser avec zones de touche ; elle génère désormais aussi un nombre de salves par tireur.

## Décision proposée

1. **Schéma** : deux colonnes `salves_a` et `salves_b` (`INTEGER`, nullables, absentes = non comptées) ajoutées à `club_bouts` par une migration suivante. Une migration mergée ne se modifie plus (ADR-0011).
2. **Écriture** : le combat club terminé reçoit le compte de la tablette, seulement si comptée (comme `zones_a` / `zones_b`), par la même commande que le score (`clubRepo`, ADR-0005).
3. **Simulation** : les combats simulés Sabre Laser portent `salvesA` / `salvesB` (domaine pur, tirés avec les touches) et les écrivent dans `club_bouts` avec la migration.
4. **Statistiques** : agrégat par tireur du Mode Club (`shared/utils/clubStats.ts`) : nombre de salves donné et reçu, et moyenne par combat. Comme pour les touches par zone, l'agrégat ignore les combats sans compte.

## Ce que cela coûte

- Une migration de plus (schéma du Mode Club) : test `migrationsAdr` exige cette ADR acceptée, citée dans la description de la migration.
- Les combats antérieurs n'ont pas de salves : ils restent « non comptés », pas zéro.
- La simulation n'enregistre les salves qu'après la migration : tant qu'elle n'est pas acceptée, les salves simulées restent dans le plan en mémoire (aperçu).

## Preuves (à compléter à l'acceptation)

- Domaine : `src/shared/domain/clubSimulation/clubSimulation.ts` (`salvesFor`), test `clubSimulation.test.ts` (« salves générées »).
- Tablette : `arena_control` `salve` (`src/main/remote/arenaControl.ts`), test `arenaControl.salve.test.ts`.
