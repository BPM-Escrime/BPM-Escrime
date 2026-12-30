# ADR-0124 — Sabre laser artistique /20 : éléments annoncés, profil `laser-art-proposal-2026`

- **Statut** : Acceptée (2026-12-29, choix et validation délégués par l'utilisateur : « Fais des choix pour moi, fais au mieux » ; ADR et amendements de 0088 et 0090 validés ensuite : « Oui continue », le 2026-12-30 pour la phrase de durée d'ADR-0090 ; champs de contrat `canDeclareElements`, `criterionStep`, `technicalMax` validés le 2026-12-30 : « Oui »)
- **Date** : 2026-12-29
- **Tickets** : épique #2302 ; complète [ADR-0087](0087-escrime-artistique-domaine-profils.md), [ADR-0088](0088-escrime-artistique-journal-contrat.md), [ADR-0090](0090-escrime-artistique-deliberation-cartons.md)

## Contexte

Une « proposition de jugement SL artistique » (PDF et fiche HTML fournis par l'utilisateur) note sur
20 : éléments techniques annoncés /5, cinq composantes artistiques /15, pénalités. Elle n'est pas un
règlement validé. Les deux documents calculent le /5 différemment : le PDF applique un niveau
d'exécution à une valeur de base annoncée ; la fiche HTML moyenne des phrases notées /4.

## Décision

- **Profil** `laser-art-proposal-2026`, formule `laser_elements_art20`, discipline `laser_artistic`,
  programme `single`. Les profils existants ne changent pas. Toute règle du profil est marquée
  `draft_proposal` : **résultat toujours provisoire** (ADR-0087) ; un règlement validé sera un
  nouveau profil.
- **Technique** (méthode du PDF) : chaque élément est **annoncé avant la prestation** avec une
  valeur de base : mouvement isolé 0,5 ; bloc partiel 1 à 1,5 ; cellule complète 2 ; cellule
  enrichie 2,5 ; enchaînement 2 à 3. Le juge choisit un niveau : 0, 40, 70, 90 ou 100 %. Technique
  = somme des (base × niveau), **plafonnée à 5**. Une déclaration dépassant 5 est permise (le
  nombre de phrases conseillé ne tient pas toujours dans 5 points).
- **Artistique** : composition, musicalité et rythme, interprétation et présence, maîtrise
  corporelle et flow, espace et cohérence visuelle ; chacune de 0 à 3 par pas de 0,5 ; **somme** /15.
- **Note** : note du juge = technique + artistique ; note finale = moyenne du jury − pénalités
  validées, jamais sous 0. Extrêmes retirés si l'épreuve le demande (5 juges). Départage : sans
  pénalité, artistique, technique, jury. `n1` porte la technique, `n2` l'artistique.
- **Bulletin inchangé** : une phrase du bulletin = un élément (`phraseId` = identifiant de
  l'élément, `mark` = niveau en %). Absent ou `null` : incomplet, jamais zéro.
- **Pénalités** (majorité, ADR-0090) : chute légère 0,5 / nette 1 / grave 2 ; perte de contrôle de
  l'arme 0,5 / 1 / 2 ; sortie involontaire 0,5 / 1 ; durée 0,5 / 1 ; mise en danger 1 / 2 ou
  élimination ; autre. La durée est au catalogue : ce profil n'a pas de chronométrage (ADR-0090 § 4 amendé).
- **Contrat** : commande `declareArtisticElements` (remplace la déclaration), droit
  compétition, refusée pour un autre profil (`artistic_elements_unavailable`), dès que la prestation a commencé ou après un premier
  bulletin (`artistic_elements_locked`) ou sur une prestation close. Événement
  `ArtisticElementsDeclared` (identifiants et valeurs ; le libellé est un code de cellule, pas de
  texte libre). `getArtisticState` rend `elements` et `format`.
  `getArtisticState` rend aussi `canDeclareElements` (déclaration encore permise, règle du
  moteur) ; `listArtisticProfiles` rend aussi `criterionStep` (pas des notes) et `technicalMax`
  (plafond technique).
- **Format** (`solo_short`, `solo_long`, `duo`, `group`) : facultatif, porté par la déclaration ;
  sert à afficher les repères (durée, temps martial, nombre de phrases). Aucun contrôle ni pénalité
  automatique.

## Conséquences

- Aucune migration SQL. Jury, clôture, cartons, classement, exports et feuilles réutilisés.
- L'écran public n'affiche ni note ni rang tant que le profil est provisoire (ADR-0093).
- Hors périmètre : commentaire libre par note et appréciation générale (texte libre au journal :
  donnée personnelle possible, décision à part) ; intention artistique.

## Alternatives écartées

- Phrases /4 moyennées (fiche HTML) : ignore la difficulté annoncée.
- Étendre le profil `laser-asl-ffe-2026-2027` : un profil publié ne se modifie pas (ADR-0087).
- Nouveau format de bulletin : le bulletin par phrase suffit.
