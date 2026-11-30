# ADR-0052 — Tour Quest : les adversaires d'un exclu gardent leurs points, à partir des épreuves créées avec la règle

- **Statut** : Acceptée (validée par le mainteneur le 2026-11-30)
- **Date** : 2026-11-30
- **Tickets** : #2351, #2370 (point 2), épique #1948 ; s'appuie sur [ADR-0002](0002-couches-et-dependances.md) (règle pure dans `src/shared/domain`) et [ADR-0028](0028-cartons-equipe-moteur.md) (carton noir en Sabre Laser, Livret 2 VIII.7)

## Contexte

- Livret 2 de l'ASL (Combat sportif, septembre 2026) :
  - formule Quest, VIII.7 : « Si un combattant reçoit un carton noir, il est exclu de la
    compétition et donc du classement général. Les points acquis par ses adversaires sont
    conservés. » ;
  - formule ASL Compétition, IX.8 : même exclusion, sans phrase sur les points des
    adversaires.
- Le domaine annule les matchs d'un exclu pour tous ses adversaires, quelle que soit la
  formule, comme le règlement FIE : `voidsMatchForOpponent` (`src/shared/domain/pools/poolStats.ts`)
  rend `true` pour `EXCLUDED`, et le classement du Tour Quest (`calculateQuestRoundRanking`,
  `poolRanking.ts`) comme les points Quest (`calculateFencerQuestStats`, `questPoints.ts`) passent
  par elle. Dans un Tour Quest, les adversaires d'un exclu perdent donc ce qu'ils ont acquis
  contre lui, contrairement au VIII.7.
- Le classement du Tour Quest n'est pas enregistré : l'écran le recalcule depuis les matchs à
  chaque ouverture. Changer la règle changerait le classement d'une épreuve déjà jouée.
- Arbitrage du mainteneur :
  - 2026-11-27 : Tours Quest seulement ; ASL Compétition et armes FIE inchangées tant que la
    commission ASL n'a pas tranché le IX.8 ;
  - 2026-11-30 : les épreuves déjà enregistrées gardent l'ancien calcul (marqueur posé à la
    création).

## Décision

- **Règle** (domaine, pure) : dans un Tour Quest, un match disputé contre un adversaire exclu
  compte pour le tireur restant : points Quest, victoire, cotation (V4 à V1), touches données et
  reçues. L'exclu reste hors du classement, classé d'office en dernier, comme aujourd'hui. Un
  match annulé par un forfait ou un abandon reste ignoré (règle inchangée).
- **Portée** : le classement du Tour Quest seulement (`calculateQuestRoundRanking`). Le
  classement des poules Sabre Laser (`calculatePoolRankingQuest`, ASL Compétition), celui des
  armes FIE (`calculatePoolRanking`) et `voidsMatchForOpponent` ne changent pas.
- **Marqueur** : réglage d'épreuve `questExcludedKeepsPoints: true`, écrit par la commande
  `createCompetition` à la création de toute épreuve (le réglage est sans effet hors Tour
  Quest). Une épreuve sans ce réglage (créée avant, ou importée d'un fichier qui ne le porte
  pas) garde l'annulation des matchs de l'exclu. Le réglage n'est pas modifiable à l'écran ; une
  épreuve fille d'une scission (`splitCompetition`, `splitOffGroup`) reprend la valeur de son
  épreuve d'origine avec ses réglages.
- Le marqueur est passé en option au calcul (`calculateQuestRoundRanking(pool, cards,
  { excludedKeepsPoints })`) : le domaine ne lit ni la base ni les réglages (ADR-0002).
- Aucune migration de schéma ni de données : le réglage vit dans `settings` (JSON), son absence
  vaut l'ancien calcul.

**Hors de cette décision**

- ASL Compétition (IX.8) : question posée à la commission Sabre Laser de l'ASL ; nouvelle ADR
  si la règle y change.

## Conséquences

- Une épreuve Laser créée après ce changement applique le VIII.7 ; une épreuve existante
  rouverte affiche le même classement qu'avant.
- Tests attendus : Tour Quest avec un exclu, réglage posé (points, victoires et touches des
  adversaires gardés, exclu dernier) et absent (matchs annulés, comme avant) ; poule ASL
  Compétition et poule FIE inchangées avec un exclu ; `createCompetition` pose le réglage ;
  scission : la fille reprend la valeur de l'origine.
- Doc : commentaires de `poolStats.ts` et `questPoints.ts`, guide des formules Sabre Laser.

## Alternatives écartées

- **Nouveau calcul partout** : le classement du Tour Quest d'une épreuve déjà jouée changerait
  à sa réouverture, sans trace.
- **Changer `voidsMatchForOpponent`** : elle sert aussi aux poules ASL Compétition et aux armes
  FIE, que la décision ne touche pas.
