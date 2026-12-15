# ADR-0035 — Les durées de match de référence sont lisibles par l'agent MCP

- **Statut** : Proposée ; amendée le 2026-12-08 par l'[ADR-0060](0060-mode-serveur-application-web.md) (exception `--server` ; principe validé par le mainteneur le 2026-12-08, accepté au merge de la PR de l'ADR-0060 ; prend effet avec le lot de l'ADR-0060 qui la livre) ; amendée le 2026-12-15 par l'[ADR-0079](0079-plan-publie-journee.md) §9 (fin estimée retirée du tableau de bord, validé par le mainteneur le 2026-12-15 : `phaseEta` de `server_status` ne renvoie plus au dashboard)
- **Date** : 2026-11-25
- **Tickets** : #1965 (lot 4), #1958 ; complète [ADR-0022](0022-fonctions-du-poste-contrat.md) et [ADR-0033](0033-modeles-de-formule.md)

## Contexte

- #1965 donne une seule source des durées de match : référence (réglage du DT > historique du
  poste ≥ 30 matchs > défaut), ajustée en direct (`shared/domain/durations`). Lots 1 à 3 livrés :
  simulation de formule, heure de fin de phase, indicateurs, écran de réglage, historique.
- Le lot 4 expose ces durées à l'agent MCP (« outil d'état de la salle ») et au planning #1958.
- `getMatchDurations` porte le droit `station:admin`. L'ADR-0022 interdit tout outil MCP aux
  opérations du poste ; seule exception à ce jour : `list_formula_templates` (ADR-0033).
- L'heure de fin de phase est calculée par le serveur distant (`computePhaseEta`, dashboard).
  _(Note du 2026-12-15 : le tableau de bord et le kiosque ne montrent plus de fin estimée depuis
  l'[ADR-0079](0079-plan-publie-journee.md) §9 ; `computePhaseEta` ne sert plus qu'à `server_status`.)_

## Décision

- **Un outil MCP en lecture** : `get_match_durations` (`getMatchDurations`). Seconde exception à la
  règle « station:admin, pas d'outil MCP » : les durées sont des agrégats (médiane, 80ᵉ centile,
  nombre de matchs par clé), sans donnée personnelle, ni secret, ni effet externe.
- `updateMatchDurationSettings`, `recordMatchDurationHistory` et `resetMatchDurationHistory`
  restent réservées à l'écran : l'agent ne règle ni n'efface rien.
- **`server_status`** (outil d'état de la salle, déjà en lecture) ajoute `phaseEta` par serveur
  actif : la fin estimée de la phase en cours, calculée par `computePhaseEta` (lecture locale du
  serveur distant), `null` sans séance ouverte. _(Amendé le 2026-12-15, [ADR-0079](0079-plan-publie-journee.md) §9 : le
  tableau de bord ne montre plus de fin estimée ; remplace « **même calcul que le dashboard**
  (`computePhaseEta`) ».)_
- Toujours refusé sur le WebSocket hors `--server` (ADR-0022) : rien ne change pour le réseau ;
  en `--server`, servi au rôle `admin`. _(Amendé le 2026-12-08, [ADR-0060](0060-mode-serveur-application-web.md) : remplace « Toujours refusé sur le WebSocket (ADR-0022) :
  rien ne change pour le réseau. »)_
- Garde-fou : `wsLocalRefusal.test.ts` liste `getMatchDurations` parmi les exceptions d'ADR.

## Conséquences

- L'agent peut répondre « quand finit la phase ? » et « combien dure une poule d'épée ici ? »
  avec les chiffres de l'écran.
- Toute autre opération du poste exposée au MCP demande encore sa propre ADR.
