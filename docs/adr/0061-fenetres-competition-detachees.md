# ADR-0061 — Une compétition se détache dans sa propre fenêtre, ouverte par `window.open`

- **Statut** : Proposée (prototype)
- **Date** : 2026-12-09
- **Tickets** : à créer (multi-écrans)

## Contexte

Le DT travaille souvent sur un PC à deux ou trois écrans. L'application n'a qu'une fenêtre
(`src/main/mainWindow.ts`) ; les compétitions ouvertes sont des onglets, un état React d'`App.tsx`.
Toute fenêtre ouverte par la page est refusée (`setWindowOpenHandler` → `deny`). Pour suivre deux
épreuves sur deux écrans, il faudrait deux instances, donc deux accès concurrents à la base.

Les données passent déjà par le contrat : chaque abonnement est servi à la page qui l'a demandé
(`ipcAdapter.ts`, `e.sender`). Deux pages de la même application se tiennent donc à jour sans
code de synchronisation.

## Décision

- On garde **une** instance et **une** fenêtre principale : accueil, journée, Club, onglets.
- On ajoute un bouton « Détacher » à gauche de la croix de chaque onglet de compétition. Il
  ouvre la page de l'application sur l'adresse `…#detached=<id>` par `window.open` et retire
  l'onglet **sans fermer** l'épreuve (la saisie distante continue).
- La fenêtre détachée n'affiche que cette épreuve : ni accueil, ni onglets, ni en-tête général.
  Un bandeau porte son titre et « Rattacher à la fenêtre principale ».
  La palette de commandes et la création d'épreuve ne s'y ouvrent pas : la fenêtre ne montre
  jamais une autre épreuve.
- Le main n'autorise `window.open` que pour une page de l'application portant un identifiant
  d'épreuve valide, depuis la fenêtre principale seulement. La fenêtre a le même préload et la
  même sécurité (navigation bloquée, CSP stricte, pas de fenêtre ouverte à son tour).
- Rattacher : la fenêtre détachée l'annonce à la principale par `postMessage`. La principale
  vérifie l'émetteur (`event.source`, une fenêtre qu'elle a ouverte), ferme la fenêtre et rouvre
  l'onglet.
- Une autre épreuve demandée depuis la fenêtre détachée (compétition fille…) s'ouvre dans la
  principale, par le même canal (`postMessage`, message `bpm:open-competition`).
- Fermer la fenêtre détachée vaut la croix de l'onglet : l'épreuve est fermée (saisie distante
  arrêtée).
- Fermer ou recharger la fenêtre principale ferme les fenêtres détachées.
- Ouvrir une épreuve déjà détachée (accueil, palette) met sa fenêtre au premier plan.
- Aucun nouveau canal IPC, aucune nouvelle opération du contrat : `window.open` et `postMessage`
  sont des API web.

## Conséquences

- La fenêtre détachée recharge l'épreuve par le contrat ; l'état local de l'onglet (phase
  affichée, filtres) n'est pas transporté.
- « Enregistrer sous » prend l'épreuve de la dernière fenêtre mise au premier plan.
- La confirmation « modifications non sauvegardées » de la croix ne s'applique pas à la croix de
  la fenêtre détachée (les écritures passent par le contrat et sont enregistrées).
- Reste à faire : mémoriser l'écran et la position de chaque fenêtre, rouvrir les fenêtres au
  démarrage, glisser l'onglet hors de la barre pour le détacher, vérifier le mode serveur dans
  le navigateur (ADR-0060), où rien de ce mécanisme n'est propre à Electron.

## Alternatives écartées

- Plusieurs instances de l'application — deux processus sur la même base SQLCipher, verrous.
- Nouvelle méthode `DesktopServices.openCompetitionWindow` (canal IPC) — `window.open` suffit
  et le main garde la main par `setWindowOpenHandler`.
- Vues multiples dans une fenêtre (`WebContentsView`) — ne couvre pas le multi-écrans.
