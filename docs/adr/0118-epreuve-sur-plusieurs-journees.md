# ADR-0118 : Épreuve répartie sur plusieurs journées

- **Statut** : Proposée (2026-12-25) — à valider par le mainteneur avant tout code
- **Ticket** : #2703
- **Complète** : [ADR-0011](0011-migrations-schema-3-0.md), [ADR-0067](0067-onglet-salle-etat-temporel-journee.md), [ADR-0079](0079-plan-publie-journee.md), [ADR-0117](0117-archive-evenement-journees.md)

## Contexte

Poules et premier tableau le samedi, fin du tableau le dimanche ; championnat sur trois jours.
`EventDay` porte une date et une épreuve appartient à une journée au plus
(`competitions.event_day_id`). Une épreuve coupée en deux donne deux classements, deux journaux et
deux exports FIE.

## Décision

1. **Une épreuve, plusieurs journées**, coupée à une frontière de tour : tour de poules (`pool:<n>`)
   ou tour de tableau (`T<taille>`). Un tour n'est jamais à cheval sur la nuit (RG-J02).
2. **Stockage** : `competitions.event_day_id` reste la **première** journée (aucune donnée à
   reprendre). Table nouvelle, une ligne par journée suivante :

   ```sql
   CREATE TABLE competition_day_splits (
     competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
     event_day_id   TEXT NOT NULL REFERENCES event_days(id) ON DELETE CASCADE,
     from_round     TEXT NOT NULL,   -- premier tour de cette journée : pool:2, T16…
     scratch_at     TEXT,            -- heure de reprise, au plus tôt
     PRIMARY KEY (competition_id, event_day_id)
   );
   ```

3. **Lecture** : une journée voit les épreuves dont elle est la première journée et celles qui y
   continuent. Les tours d'une épreuve sur une journée vont de son `from_round` au `from_round` de la
   journée suivante. Les journées se suivent dans l'ordre des dates.
4. **Planificateur** : un calcul par date, avec les pistes, heures, arbitres et indisponibilités de
   cette date ; seuls les tours de la date sont planifiés. Heure annoncée et versions publiées
   restent par journée (ADR-0079).
5. **Arbitres, pointage** : inchangés, par journée (ADR-0112, ADR-0114). L'affectation d'une journée
   ne touche que les tours de cette journée.
6. **Un journal, un classement, un export** : rien ne change côté résultats.
7. **Contrat** : commande `setCompetitionDaySplits { competitionId, splits }`, droit
   `station:admin`. Refus si le tour n'existe pas dans la formule, si les dates ne croissent pas ou
   si un tour déplacé est déjà commencé. Codes au catalogue (ADR-0009).
8. **Archive d'événement** : exporter une journée emporte l'épreuve entière et les lignes de
   répartition des journées choisies.

## Options écartées

- Deux épreuves liées : classement, journal et export coupés.
- Événement parent : refonte sans demande avérée ; pourra s'ajouter au-dessus des journées sans
  reprendre ces données.

## Hors périmètre

Convocation des qualifiés du lendemain (RG-J04), tour coupé par la nuit, épreuve par équipes le
lendemain d'un individuel (déjà deux épreuves).
