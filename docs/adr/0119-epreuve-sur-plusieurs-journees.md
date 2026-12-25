# ADR-0119 : Épreuve répartie sur plusieurs journées

- **Statut** : Proposée — validée par le mainteneur le 2026-12-25, avant le code (« Valider et merger ») ;
  acceptée au merge de la PR #3018. Les amendements ci-dessous prennent effet avec le lot de code.
- **Date** : 2026-12-25
- **Ticket** : #2703
- **Amende** : ADR-0023 (salle), ADR-0114, [ADR-0067](0067-onglet-salle-etat-temporel-journee.md) §3, §4 et Conséquences, ADR-0069 §2, ADR-0070 §2, [ADR-0079](0079-plan-publie-journee.md) §1, §3 et §9, [ADR-0112](0112-arbitres-journee-epreuves-pointage.md) §2, ADR-0117 §2
- **Complète** : [ADR-0011](0011-migrations-schema-3-0.md), [ADR-0067](0067-onglet-salle-etat-temporel-journee.md), [ADR-0079](0079-plan-publie-journee.md), [ADR-0117](0117-archive-evenement-journees.md)

## Contexte

Poules et premier tableau le samedi, fin du tableau le dimanche ; championnat sur trois jours.
`EventDay` porte une date et une épreuve appartient à une journée au plus
(`competitions.event_day_id`). Une épreuve coupée en deux donne deux classements, deux journaux et
deux exports FIE.

## Décision

1. **Une épreuve, plusieurs journées**, coupée avant un tour de tableau (`T<taille>` ; le premier
   tour du tableau = coupure entre poules et tableau). Un seul tour de poules est modélisé
   (ADR-0067) : pas de coupure entre tours de poules dans ce lot. Un tour n'est jamais à cheval sur
   la nuit (RG-J02). Le ticket parle de « frontière de phase » et laisse RG-J02 à trancher : couper
   au tour, sans exception, est le choix retenu.
2. **Stockage** : `competitions.event_day_id` reste la **première** journée (aucune donnée à
   reprendre). Table nouvelle, une ligne par journée suivante :

   ```sql
   CREATE TABLE competition_day_splits (
     competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
     event_day_id   TEXT NOT NULL REFERENCES event_days(id) ON DELETE CASCADE,
     from_round     TEXT NOT NULL,   -- premier tour de cette journée : T64, T16…
     scratch_at     TEXT,            -- heure de reprise, au plus tôt
     PRIMARY KEY (competition_id, event_day_id)
   );
   ```

3. **Lecture** : une journée voit les épreuves dont elle est la première journée et celles qui y
   continuent. Les tours d'une épreuve sur une journée vont de son `from_round` au `from_round` de la
   journée suivante. Les journées se suivent dans l'ordre des dates.
4. **Planificateur** : un calcul par date, avec les pistes, heures, arbitres et indisponibilités de
   cette date ; seuls les tours de la date sont planifiés.
   Une lecture qui a besoin de la fin d'une épreuve répartie calcule donc aussi sa dernière date. Heure annoncée et versions publiées
   restent par journée (ADR-0079). La fin d'une épreuve (estimée comme annoncée) est celle de sa
   dernière journée : le retard sur la fin compare les deux sur cette journée.
5. **Arbitres, pointage** : la fiche d'arbitre de l'épreuve n'a qu'un lien
   (`referees.day_referee_id`). Il suit la **date du jour** (sinon la première journée) : à
   l'ouverture d'une journée suivante, la fiche est reliée à l'arbitre de cette journée (même
   licence, sinon même nom) et reprend son pointage. Pointer d'avance une autre journée n'y touche
   pas. Amende ADR-0112 §2. L'affectation commune (ADR-0114) ne couvre que les poules : elle reste
   sur la première journée.
6. **Un journal, un classement, un export** : rien ne change côté résultats.
7. **Contrat** : commande `setCompetitionDaySplits { competitionId, splits }`, droit
   `station:admin`. Refus si le tour n'existe pas dans la formule, si les dates ne croissent pas ou
   si un tour déplacé est déjà commencé. Codes au catalogue (ADR-0009).
8. **Archive d'événement** : exporter une journée d'une épreuve répartie emporte l'épreuve entière
   et **toutes** ses journées (la première comprise), avec leurs arbitres, plans et salles.
9. **Alertes et heures annoncées** : début, fin des poules, début du tableau, finale et fin
   viennent chacun de la journée où ils ont lieu. une épreuve dont le tour suivant est sur une journée ultérieure
   n'est pas « Bloquée » (`phase_settled`, ADR-0067 §4). `getAnnouncedSchedule` rend, par bloc,
   l'heure de la version publiée de la journée de ce bloc ; numéro et instant de version sont ceux
   de la journée du jour (ADR-0079 §3 et §9).
10. **Salle** : l'ordre de l'ADR-0023 reste (salle de l'épreuve, puis de la journée, puis par
    défaut) ; seule la deuxième étape lit la journée du jour, sinon la première.
11. **Suppression d'une journée** d'une épreuve répartie (la première comprise) : refusée tant que
    l'épreuve est répartie sur elle. Une panne de piste déclarée pour l'épreuve (ADR-0015) n'est pas datée : elle vaut pour
    toutes ses journées jusqu'à sa levée.

## Options écartées

- Deux épreuves liées : classement, journal et export coupés.
- Événement parent : refonte sans demande avérée ; pourra s'ajouter au-dessus des journées sans
  reprendre ces données.

## Hors périmètre

Convocation des qualifiés du lendemain (RG-J04), tour coupé par la nuit, épreuve par équipes le
lendemain d'un individuel (déjà deux épreuves).
