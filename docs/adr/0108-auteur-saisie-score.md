# ADR-0108 — L'auteur de la saisie d'un score est lu du journal et affiché sur option

- **Statut** : Acceptée (autorisation générale du mainteneur pour les ADR, 2026-12-24 ; à relire)
- **Date** : 2026-12-24
- **Tickets** : #2477

## Contexte

Le journal porte déjà `source` et `author` de chaque `ScoreRecorded` (ADR-0017). Aucun écran ne
les montre dans les poules ni le tableau. `getMatchHistory` ne sert qu'un match à la fois.

## Décision

- On ajoute la requête `listScoreAuthors({ competitionId })` (`competition:read`, MCP
  `list_score_authors`) : par match, la dernière saisie (`lastScoreAuthors`, pur). Un score effacé
  n'a plus d'auteur : `ScoreCleared`, poule retirée (`PoolsGenerated`), tableau effacé, clos ou
  regénéré (`TableauCleared`, `TableauStageClosed`, `TableauGenerated`, correction qui retire le
  tableau) ; un tableau de groupe n'oublie que ses matchs. Une réintégration
  (`FencerReinstated`) oublie la saisie au statut spécial et les matchs de tableau rouverts.
- Aucun format d'événement, schéma ni événement nouveau. L'événement garde un identifiant
  (ADR-0007) ; le nom est résolu à la lecture.
- Seul l'identifiant de connexion d'un compte de poste client sort ; ni session, ni identifiant
  d'arbitre, ni adresse.
- Libellés : « Serveur » (poste principal), nom du compte (poste client), « Tablette »,
  « Appareil de piste » (Cyrano, OPP2), « Agent » (MCP). Saisie du moteur : rien.
- Le réglage « Afficher l'auteur de la saisie d'un score » (Paramètres → Affichage) est local au
  poste (`localStorage`), décoché par défaut, comme les autres réglages d'affichage.

## Conséquences

- L'écran public, les tablettes et les PDF ne montrent pas l'auteur.
- Tout compte avec `competition:read` (poste client, vue DT) peut lire les identifiants de
  connexion rendus par la requête.
- Matchs par équipes : non couverts.

## Alternatives écartées

- `getMatchHistory` par match — une requête par case.
- Écrire le nom dans l'événement — contraire à l'ADR-0007.
