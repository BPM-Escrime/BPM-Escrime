# ADR-0112 — Journée : épreuves de chaque arbitre et pointage unique

- **Statut** : Acceptée — texte validé par le mainteneur le 2026-12-24, avant le merge (« Oui » à « Valides-tu l'ADR-0112 telle quelle, et dois-je pousser la branche vers la PR #2997 ? ») ; amendée le 2026-12-25 par l'[ADR-0118](0118-epreuve-sur-plusieurs-journees.md) (§2 : épreuve répartie sur des journées ; validé par le mainteneur le 2026-12-25 (« Valider et merger », PR #3018), à effet avec le lot qui la livre)
- **Date** : 2026-12-24
- **Tickets** : #2497 (sous-issue de #2496), #2300 point 5
- **S'appuie sur** : [ADR-0014](0014-affectation-arbitres-moteur-unique.md),
  [ADR-0022](0022-fonctions-du-poste-contrat.md),
  [ADR-0068](0068-indisponibilites-datees-journee.md)

## Contexte

Les arbitres de la journée sont recopiés dans toutes les épreuves de leur arme, et leur pointage
se refait dans chaque épreuve.

## Décision

1. `event_day_referees` gagne `present` (NULL, 0, 1) et `competition_ids` (liste JSON).
   **NULL = comportement antérieur** : pointage par épreuve, toutes les épreuves de son arme. Une
   liste choisie ne reçoit pas les épreuves rattachées ensuite.
2. **La journée est la source du pointage** dès que `present` n'est pas NULL : commande
   `setDayRefereeCheckIn`, recopiée dans les fiches liées des épreuves choisies. Un pointage
   corrigé dans une de ces épreuves **sur le poste** (`setRefereeAvailability`, écran ou agent)
   remonte à la journée puis redescend ; la recopie écrit la base sans repasser par une commande :
   pas de boucle. _(Amendé le 2026-12-25, [ADR-0118](0118-epreuve-sur-plusieurs-journees.md) §5 : épreuve répartie : la recopie ne vise que la fiche liée à la journée du jour ; pointer d'avance une autre journée n'y touche pas.)_ Un compte réseau ou l'appel distant ne change que son épreuve : sa portée et son
   bail ne couvrent pas les autres (ADR-0029, ADR-0054).
3. `setDayRefereeCompetitions` : dans une épreuve retirée, affectation en cours ou à venir =
   refus (`referee_busy`), rien n'est écrit ; fiche avec historique gardée, non pointée ; fiche
   sans trace supprimée.
4. Droit `station:admin`, comme les autres opérations de la journée. Hors journal (ADR-0018).
5. Affectations manuelles inchangées (ADR-0014, ADR-0068) : un arbitre occupé, absent ou non
   pointé reste **accepté** ; les avertissements existants ne changent pas, et aucun n'est ajouté
   pour l'absence pointée par la journée. L'affectation automatique écarte déjà les non pointés et
   les occupés.

## Conséquences

- Migration 70 ; les journées existantes gardent leur comportement (colonnes NULL).
- Une épreuve rattachée après le choix des épreuves d'un arbitre s'ajoute à la main.
- Deux opérations du contrat de plus ; l'onglet Journée gagne le pointage et le choix des épreuves.

## Alternatives écartées

- Table de liaison arbitre × épreuve : une liste JSON suffit, lue avec l'arbitre.
- Pointage gardé dans chaque épreuve et recopié de l'une à l'autre : deux sources, risque de boucle.
- Refuser à la main un arbitre absent ou occupé : contraire à l'ADR-0014 et à l'ADR-0068.

## Écarts avec le ticket

« Une absence ou une occupation interdit une nouvelle affectation incompatible » : vrai pour
l'affectation automatique seulement (§5).

## Tests

`src/shared/domain/referees/dayAttendance.test.ts`, `src/main/engine/commands/dayAttendance.test.ts`, `src/database/migrations/dayRefereeAttendance.test.ts`,
`src/renderer/components/EventDayModal.test.tsx`.
