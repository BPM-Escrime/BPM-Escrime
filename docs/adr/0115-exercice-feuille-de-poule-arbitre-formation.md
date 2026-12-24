# ADR-0115 : Exercice de feuille de poule pour l'arbitre en formation

- **Statut** : Acceptée (2026-12-24, validée par le mainteneur avant le code)
- **Ticket** : #2500

## Contexte

Un arbitre en formation doit remplir à la main la feuille de sa poule, sans toucher aux résultats
officiels. La page de poule de la piste porte déjà les signatures des tireurs.

## Décision

1. **Activation** : `settings.refereeing.trainees`, liste d'identifiants d'arbitres de l'épreuve,
   écrite par `setRefereeingSettings` (champ `trainees`, liste complète ; liste vide : personne).
   Pas de migration. Absent : mode désactivé, rien ne change.
2. **Qui** : l'exercice est proposé sur une poule terminée dont un arbitre, principal ou assistant
   (ADR-0084), est dans la liste. Épreuves individuelles seulement.
3. **Règle** : la correction est pure, dans `src/shared/domain/pools`, à partir des matchs
   officiels et du classement de l'épreuve (Quest en Sabre Laser). Elle ne rend que les cases
   fausses, jamais la réponse.
4. **Notation** : victoire au score maximal `V` (ou `V` suivi du score), victoire sous le maximum
   `W` suivi du score (`W3`), défaite : le score seul. Puis V, TD, TR, indice, rang (ex æquo : même
   rang). Une case d'un match sans résultat joué (abandon, exclusion, forfait) n'est pas notée, ni
   la ligne d'un tireur retiré.
5. **Transport** : `GET /api/arenas/:arenaId/pool-data` ajoute `exercise: true` quand l'exercice
   est proposé. `POST /api/arenas/:arenaId/pool-exercise/check`, sous l'authentification de la
   piste, rend les cases fausses. Lecture seule : aucune écriture, aucun événement, aucun suivi.
6. **Données à jour** : la correction relit les matchs à chaque vérification ; une correction
   officielle efface sur la tablette les signalements précédents.
7. **Saisie** : les réponses restent sur la tablette, jamais sur le serveur. L'exercice est à part
   des signatures et ne les conditionne pas.

## Conséquences

- Aucun impact sur la saisie, la validation ou la suite de l'épreuve.
- Le suivi pédagogique durable reste hors périmètre.
