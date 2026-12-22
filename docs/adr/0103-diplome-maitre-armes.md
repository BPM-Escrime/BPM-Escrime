# ADR-0103 — Le diplôme du maître d'armes est enregistré sur sa fiche

- **Statut** : Acceptée (accord de l'utilisateur en session, 2026-12-22)
- **Date** : 2026-12-22
- **Tickets** : #2918 ; soumise à [ADR-0011](0011-migrations-schema-3-0.md)

## Contexte

La fiche d'un maître d'armes du Mode Club ne garde aucun justificatif de diplôme.

## Décision

- **Migration 66** : colonne nullable `club_coaches.diploma TEXT`, data URL PDF, JPEG ou PNG,
  5 Mo au plus. Règle dans `shared/utils/clubDiploma` ; toute autre valeur est écartée.
- Écriture par les commandes existantes (`registerClubCoach`, `updateClubCoachDetails`), champ
  `diploma` ; chaîne vide : retiré.
- Comme les factures PDF du matériel, le fichier est dans la base (chiffrée) et suit les
  sauvegardes `.bpclub`. Il disparaît avec la fiche.

## Conséquences

La base grossit avec les diplômes. Donnée personnelle : elle suit la suppression du maître.
