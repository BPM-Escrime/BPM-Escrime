# ADR-0061 — Une compétition se détache dans sa propre fenêtre, ouverte par `window.open`

- **Statut** : Acceptée (2026-12-09, merge de #2610 ; visuel du prototype validé par le mainteneur
  le 2026-12-09) ; amendée le 2026-12-11 par l'[ADR-0067](0067-onglet-salle-etat-temporel-journee.md)
  §6 (l'onglet Salle d'une journée se détache aussi, `#detached-day=<id>` ; validé par le mainteneur
  le 2026-12-11, #2706)
- **Date** : 2026-12-09
- **Tickets** : #2617 (multi-écrans) ; PR #2610 (fonction, documentation), #2615 (budget du bundle)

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
  d'épreuve valide (`#detached=<id>`) ou de journée valide (`#detached-day=<id>`, onglet Salle,
  [ADR-0067](0067-onglet-salle-etat-temporel-journee.md) §6), depuis la fenêtre principale
  seulement. _(Amendé le 2026-12-11, #2706 : remplace « portant un identifiant d'épreuve
  valide »)_ La fenêtre a le même préload et la
  même sécurité (navigation bloquée, CSP stricte, pas de fenêtre ouverte à son tour).
- Rattacher : la fenêtre détachée l'annonce à la principale par `postMessage`. La principale
  vérifie l'émetteur (`event.source`, une fenêtre qu'elle a ouverte), ferme la fenêtre et rouvre
  l'onglet.
- Une autre épreuve demandée depuis la fenêtre détachée (compétition fille…) s'ouvre dans la
  principale, par le même canal (`postMessage`, message `bpm:open-competition`).
- Fermer la fenêtre détachée vaut la croix de l'onglet : l'épreuve est fermée (saisie distante
  arrêtée), après la même confirmation quand l'épreuve est modifiée (`isDirty`) ; « Annuler »
  garde la fenêtre. L'état « modifiée » suit l'épreuve au détachement (adresse `…&dirty=1`) et au
  rattachement (message `bpm:attach-competition`).
- Les fermetures commandées par l'application ne demandent rien : rattacher, épreuve supprimée,
  fenêtre principale fermée, rechargée ou arrêtée (comme l'arrêt de l'application avec des
  onglets modifiés). La principale demande la fermeture à la fenêtre détachée par `postMessage`
  (message `bpm:close-window`, émetteur vérifié : `window.opener`) ; le main détruit les fenêtres
  détachées quand la principale se ferme ou plante.
- Le main mémorise, par épreuve (clé : son identifiant) et par onglet Salle de journée (clé
  `day:<id>`), la place de la fenêtre détachée à sa fermeture : écran, position et taille hors
  agrandissement, agrandie, plein écran. Fichier `<userData>/detached-windows.json` (réglage du
  poste, pas une donnée de l'épreuve ; 100 fenêtres au plus). _(Amendé le 2026-12-11, #2706 :
  remplace « Le main mémorise, par épreuve, la place … 100 épreuves au plus »)_ Au détachement suivant,
  la fenêtre reprend sa place ; une épreuve jamais détachée prend celle de la dernière fenêtre
  détachée, décalée si une fenêtre ouverte l'occupe déjà.
- Place qui n'est plus atteignable (écran débranché, résolution changée) : la fenêtre est ramenée
  entière dans la zone de travail de l'écran qui la recouvre le plus ; si aucun écran ne la
  recouvre, elle est centrée sur l'écran de la fenêtre principale, taille bornée à cet écran.
  Agrandie ou plein écran : sur l'écran retenu.
- Les fenêtres détachées ne sont pas rouvertes au démarrage : les onglets ne le sont pas non plus.
  Détacher de nouveau rouvre la fenêtre à sa place.
- Fermer ou recharger la fenêtre principale ferme les fenêtres détachées.
- Ouvrir une épreuve déjà détachée (accueil, palette) met sa fenêtre au premier plan.
- Aucun nouveau canal IPC, aucune nouvelle opération du contrat : `window.open` et `postMessage`
  sont des API web.

## Conséquences

- La fenêtre détachée recharge l'épreuve par le contrat ; l'état local de l'onglet (phase
  affichée, filtres) n'est pas transporté.
- « Enregistrer sous » prend l'épreuve de la dernière fenêtre mise au premier plan.
- La place des fenêtres est propre au poste et à l'application de bureau ; dans le navigateur
  (mode serveur, ADR-0060), le navigateur la décide.
- Abandonné : glisser l'onglet hors de la barre pour le détacher (le bouton suffit).
- Reste à faire : vérifier le mode serveur dans le navigateur (ADR-0060), où `window.open` et
  `postMessage` ne sont pas propres à Electron.

## Amendement du 2026-12-11 (ADR-0067 §6, #2706)

- L'onglet Salle d'une journée se détache comme une épreuve : `…#detached-day=<id>` (clé
  distincte, même motif d'identifiant), autorisé par le même `setWindowOpenHandler`. La fenêtre
  n'affiche que cet onglet ; rattacher par `bpm:attach-day` ; place mémorisée sous la clé
  `day:<id>`. Lecture seule : sa fermeture ne demande rien et ne rouvre pas l'onglet. Les
  fermetures commandées par l'application (autre journée détachée, principale fermée ou
  rechargée) passent par le message `bpm:close-day-window` (émetteur vérifié : `window.opener`),
  pendant de `bpm:close-window` ; le main la détruit avec les autres fenêtres détachées.

## Alternatives écartées

- Plusieurs instances de l'application — deux processus sur la même base SQLCipher, verrous.
- Nouvelle méthode `DesktopServices.openCompetitionWindow` (canal IPC) — `window.open` suffit
  et le main garde la main par `setWindowOpenHandler`.
- Vues multiples dans une fenêtre (`WebContentsView`) — ne couvre pas le multi-écrans.
- Place mémorisée par l'interface (`localStorage`) — seul le main connaît les écrans ; il place la
  fenêtre à sa création, sans canal IPC.
- Rouvrir au démarrage les fenêtres détachées à l'arrêt — les onglets ne sont pas rouverts, et la
  fenêtre principale ne saurait plus laquelle rattacher.
