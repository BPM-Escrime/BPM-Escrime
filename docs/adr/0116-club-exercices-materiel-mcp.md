# ADR-0116 — Les exercices et le matériel du club sont ouverts à l'agent MCP

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-25, avant le merge)
- **Date** : 2026-12-25
- **Tickets** : #2689 (lot 2) ; complète [ADR-0022](0022-fonctions-du-poste-contrat.md),
  amende [ADR-0085](0085-exercices-propres-au-club.md)

## Contexte

- #2689 : la plupart des opérations du contrat n'ont pas d'outil MCP.
- L'[ADR-0022](0022-fonctions-du-poste-contrat.md) compte `club.*` parmi les fonctions du poste,
  exposées au cas par cas ; l'[ADR-0035](0035-durees-de-match-mcp.md) demande une ADR pour toute
  autre opération du poste exposée au MCP.
- Les opérations du club portent parfois des fichiers intégrés (`data:` : images d'exercice,
  facture PDF) et des noms de membres.

## Décision

- **L'agent lit et écrit les exercices et le matériel du club** : bibliothèque d'exercices,
  matériel, prêts, catégories et marques. Outil = opération en snake_case (ADR-0008), mêmes
  commandes que l'écran (ADR-0005). Écriture sur autorisation ; suppressions marquées
  destructives.
- **Aucun fichier intégré vers l'agent** : les valeurs `data:` sont retirées des réponses de tous
  les outils générés depuis le contrat.
- **Le verrou d'inventaire s'applique à l'agent** ; il ne peut ni le poser ni le lever
  (`setClubInventoryLock` sans outil).
- **Noms** : la liste des prêts donne le nom de l'emprunteur, comme `get_club_session` donne ceux
  des présents. Ni licence, ni date de naissance, ni photo.
- Sans outil : imports de fichiers, membres, entraîneurs, combats, synchronisation, sauvegardes.
  Les outils de séance écrits à la main (#1872) ne changent pas. Toute autre opération
  `club:*` demande encore sa propre ADR.
- Rien ne change pour le réseau (ADR-0022, ADR-0054).
- Garde-fous : `wsLocalRefusal.test.ts` et `club.test.ts` listent ces opérations comme
  exceptions.

## Conséquences

- L'agent peut tenir l'inventaire, suivre les prêts en retard et préparer la bibliothèque
  d'exercices.
- Les noms des emprunteurs, mineurs compris, sont lisibles par l'agent.

## Alternatives écartées

- Exposer tout `club:*` d'un coup : membres et sauvegardes portent des données personnelles.
- Retirer le seul champ de facture : un champ d'image ajouté plus tard passerait.
