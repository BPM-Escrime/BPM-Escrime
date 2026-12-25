# ADR-0121 — L'agent MCP prépare les journées et leurs arbitres

- **Statut** : Acceptée (périmètre et contenu choisis par l'agent sur délégation du mainteneur,
  « Fais tout », le 2026-12-25)
- **Date** : 2026-12-25
- **Tickets** : #2689 (lot 4, famille journée) ; complète
  [ADR-0022](0022-fonctions-du-poste-contrat.md)

## Contexte

- #2689 : les opérations `station:admin` de la journée n'ont pas d'outil MCP, sauf quelques
  lectures et les indisponibilités ([ADR-0068](0068-indisponibilites-datees-journee.md),
  [ADR-0079](0079-plan-publie-journee.md)).
- L'[ADR-0035](0035-durees-de-match-mcp.md) demande une ADR pour toute autre opération du poste
  exposée au MCP.

## Décision

- **Lectures** : `list_event_day_referees`, `list_busy_elsewhere`.
- **Écritures, sur autorisation** : `create_event_day`, `update_event_day_details`,
  `assign_competition_to_day`, `register_event_day_referee`, `update_event_day_referee_details`,
  `set_day_referee_check_in`, `set_day_referee_competitions`, `assign_event_day_referees`,
  `sync_event_day_referees`, `set_day_strip_rule`. Mêmes commandes que l'écran (ADR-0005). Celles
  qui remplacent des affectations ou des fiches sont marquées destructives.
- **Aucune licence vers l'agent** : retirée des réponses.
- **Sans outil** : suppressions (`deleteEventDay`, `removeEventDayReferee`), pilotage en direct
  des pistes (`getDayStripBoard`, `assignDayStrip`, `setDayAutoAssign`). Toute autre opération
  `station:*` demande encore sa propre ADR.
- Rien ne change pour le réseau (ADR-0022).
- Garde-fou : `wsLocalRefusal.test.ts` liste ces outils.

## Conséquences

- L'agent peut monter une journée et répartir ses arbitres.
- Les noms et clubs des arbitres sont lisibles par l'agent.
- La fenêtre Journées ouverte relit arbitres et pistes toutes les 10 s ; nom, date et
  rattachements à sa réouverture.

## Alternatives écartées

- Tout `station:*` d'un coup : réglages, données des personnes, secrets.
