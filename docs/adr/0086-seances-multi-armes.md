# ADR-0086 — Une séance du Mode Club peut porter plusieurs armes (`club_sessions.weapons`, migration 63)

- **Statut** : Acceptée (2026-12-16, validation déléguée par le mainteneur : « je t'autorise à valider les ADR », message du 2026-12-16 qui lance le traitement de #1872)
- **Date** : 2026-12-16
- **Tickets** : Mode Club #1872 (retours du 20/11, point 6) ; complète [ADR-0022](0022-fonctions-du-poste-contrat.md), soumise à [ADR-0011](0011-migrations-schema-3-0.md)

## Contexte

`club_sessions.weapon` ne porte qu'**une** arme (fleuret, épée, sabre, sabre laser, ou « A » =
escrime artistique). Une séance de club réunit souvent plusieurs armes sur la même soirée.
Demande des utilisateurs (#1872, 20/11) : pouvoir en sélectionner plusieurs. Le club, les
membres, les maîtres d'armes et les exercices ont déjà une liste d'armes (`weapons`, codes séparés
par des virgules ou JSON).

## Décision

- **Migration 63** : colonne `club_sessions.weapons TEXT` (codes `F,E,S,L,A` séparés par des
  virgules, comme `clubs.weapons`). Reprise : `weapons = weapon` quand `weapon` est renseignée.
- **`weapon` reste, comme arme principale** : `ClubSession.weapon` est dérivée de `weapons` à
  l'écriture, jamais fixée seule. La liste est normalisée dans l'ordre F, E, S, L, A (doublons retirés, l'ordre saisi n'est pas gardé). C'est la première arme de compétition de la liste ; la liste
  réduite à « A » donne `A` ; liste vide, pas d'arme. Tout ce qui lit une arme unique (règles de
  la saisie distante, arme par défaut d'un combat, tablettes) continue de lire `weapon`. Les
  libellés d'affichage de la séance (menu, en-tête, plan PDF) montrent la liste entière,
  « Fleuret + Épée » (`sessionWeaponsLabel`, repli sur `weapon` pour une séance sans liste).
- **Contrat** (ADR-0008) : `weapons` (au plus 5 codes valides, sans doublon) s'ajoute à l'entrée des
  séances (`planClubSession`, `planClubSessionSeries`, `generateClubSessions`,
  `updateClubSessionDetails`) et à `ClubSession`. `weapon` reste accepté en entrée : il équivaut
  à `weapons: [weapon]` ; si les deux sont donnés, `weapons` l'emporte. Pas de nouvelle opération.
- **Combat** : `createClubBout` accepte `weapon` (arme de compétition) ; refusée si absente des
  `weapons` de la séance, par défaut l'arme principale. Une séance sans arme n'impose aucune
  restriction : toute arme de compétition y est acceptée (même règle que les filtres). La saisie distante garde **l'arme
  principale** de la séance (une session de tablettes n'a qu'une arme).
- **Filtres et statistiques par arme** : une séance est retenue pour l'arme X si ses `weapons`
  contiennent X ; une séance sans arme l'est toujours (comportement actuel).
- **Sauvegardes `.bpclub`, synchronisation, partage** : copie générique des colonnes ; une
  sauvegarde antérieure (sans colonne `weapons`) se recharge avec `weapon` seule (liste
  reconstruite à la lecture). Une séance multi-armes fait l'aller-retour sans perte.

## Conséquences

- Les séances existantes gardent leur arme, lue comme liste d'un élément.
- Une séance « fleuret + épée » étiquette ses combats par arme, ses statistiques se filtrent par
  arme sans double comptage.
- Limite assumée : la saisie distante d'une séance multi-armes utilise l'arme principale.
- Coût : migration 63, `clubRepo`, contrat, `clubShare`, planificateur, ouverture de séance,
  pointage, étiquettes, plan PDF, `docs/MODE_CLUB.md`, `docs/MODE_CLUB_TECHNIQUE.md`,
  `docs/API_CONTRACT.md`.

## Alternatives écartées

- **Une séance par arme** : casse le pointage et le bilan d'une même soirée.
- **Table `club_session_weapons`** : une jointure de plus pour une liste de cinq codes, alors que
  les autres listes d'armes du Mode Club sont déjà des colonnes.
- **Supprimer `weapon`** : toutes les règles de la saisie distante et les tablettes la lisent.
