# ADR-0102 — Le plan de cours se partage en message par le webhook du poste

- **Statut** : Acceptée (accord de l'utilisateur en session, 2026-12-22)
- **Date** : 2026-12-22
- **Tickets** : #2918 ; soumise à [ADR-0022](0022-fonctions-du-poste-contrat.md) et [ADR-0008](0008-nommage-contrat.md)

## Contexte

Le Mode Club n'offrait que des fichiers (PDF, JSON) pour partager un plan de cours. Le poste sait
déjà écrire à un webhook (`testRemoteWebhook`), hors de la CSP de l'écran.

## Décision

- Commande `sendRemoteWebhookMessage { url, text }`, droit `remote:admin`, envoi par le port
  `ctx.remote.admin` avec les mêmes contrôles d'URL que le test (https, hôte public).
- L'écran compose le texte (`planAsMessage`, `shared/utils/clubPlan`), 1900 caractères au plus,
  et passe l'URL réglée dans les paramètres. Ni présents, ni bilan, ni nom de membre.
- Aucune écriture en base, aucun événement de journal.

## Conséquences

Le message part vers un service tiers, à la demande de l'utilisateur seulement.
