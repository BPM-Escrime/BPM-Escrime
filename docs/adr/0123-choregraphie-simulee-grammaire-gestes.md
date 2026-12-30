# ADR-0123 — La simulation d'une chorégraphie est calculée par une grammaire de gestes pure

- **Statut** : Acceptée (2026-12-26, validée par le mainteneur en session : « Passe l'ADR-0123 en « Acceptée » ») ; amendée le 2026-12-29 (dialogues en bulles, texte validé par le mainteneur en session : « Oui ») ; amendée le même jour (positions déduites arrêtées au bord du plateau, validé par le mainteneur en session : « Oui ») ; amendée le même jour (figurants et décor, texte validé par le mainteneur en session : « Oui ») ; amendée le 2026-12-30 (apparence des combattants, des lames et du plateau, aplat du sol, texte validé par le mainteneur en session : « Je valide », puis « Oui, aplat ») ; amendée le même jour (noms du décor et des figurants en 3D, texte validé par le mainteneur en session : « Je valide ») ; amendée le 2026-12-30 (échange `.xlsx` en escrime artistique, validé par le mainteneur en session : « Valide »)
- **Date** : 2026-12-26
- **Tickets** : #3033 (simulation 3D) ; complète [ADR-0027](0027-choregraphies-document-bibliotheque.md)

## Contexte

- L'éditeur ([ADR-0027](0027-choregraphies-document-bibliotheque.md)) écrit qui fait quoi, en texte
  libre : technique et zone par main, cible, déplacement. Il n'a ni position, ni durée par action.
- #3033 demande de voir la chorégraphie jouée par des mannequins, à deux, trois combattants ou plus.
- Le vocabulaire par défaut compte une soixantaine de techniques et une quarantaine de
  déplacements (`vocabulary.ts`) ; chaque club en ajoute. Une animation dessinée à la main par terme
  ne suit pas, et n'aide pas à vérifier que la lame arrive quelque part.

## Décision

### Gestes en données

- On décrit chaque geste en **données**, pas en code ni en fichier 3D : un identifiant stable
  (`cut`, `thrust`, `parry`, `orbit`, `volte`, `lunge`…), des paramètres (hauteur, côté, sens,
  amplitude) et une suite de 2 à 12 temps (par défaut trois : préparation, contact, retour). Chaque temps place la main et la
  pointe sur des **repères** relatifs au corps (« épaule, devant, haut ») ou à l'adversaire
  (« zone visée »), jamais sur des coordonnées absolues.
- La correspondance « libellé → geste et paramètres » est une table propre à la simulation, dans
  `scene/`. Elle couvre les libellés par défaut. Un libellé sans geste, ni dans la table ni au
  vocabulaire du club ou du poste, n'a pas de geste.

### Les gestes composés par un club ou par le poste

- Un club, ou le poste hors club, compose un geste en partant d'un geste existant, qu'il règle (hauteur, côté, sens,
  amplitude), ou en plaçant **la main et la pointe** sur des repères, temps par temps,
  avec l'inclinaison, la flexion et la rotation du buste. Un déplacement se compose de même avec
  les pieds, le bassin et la rotation du corps. L'aperçu 3D suit la saisie.
- **Aucun code 3D par geste** : le moteur interpole entre les temps et calcule coude, genou et
  épaule (cinématique inverse), dans des limites d'articulation. Un temps hors de portée est ramené
  à la limite et signalé. La mesure, le contact et le sillage s'appliquent sans réglage.
- Le geste est rangé avec son terme dans le vocabulaire du club ou du
  poste (ADR-0027 § 3 et § 6, amendés),
  validé par le schéma, enregistré par `updateChoreographyVocabulary`.
- À l'enregistrement, le document garde une **copie** des gestes de ce vocabulaire qu'il emploie (champ
  facultatif `gestures`, balise `Bpm…` dans le `.chore`). La copie l'emporte : une chorégraphie
  échangée se joue ailleurs, et changer un geste du vocabulaire ne la modifie pas sans demande.
- Ce qui ne s'écrit pas avec ces repères (porté, contact au sol à plusieurs) reste sans geste.
- _(Amendé le 2026-12-26 : ordre de livraison et format, validés par le mainteneur en session
  (« Régler un geste existant »).)_ Le lot 6 livre le **réglage d'un geste existant** ; les temps
  placés à la main, repère par repère, viennent ensuite. Un terme de technique ou de déplacement
  du vocabulaire porte alors `gesture` = `base` (libellé par défaut qui a un geste), `height`
  (cm entiers, −60 à 60), `side` (1, ou −1 : côté opposé), `sense` (1, ou −1 : sens inverse),
  `amplitude` (0,2 à 1). La copie du document est `gestures`, liste de `kind`, `label`, `gesture`,
  écrite dans le `.chore` en balises `BpmGestures`. Les noms de champs et les centimètres entiers
  ont été précisés à l'écriture du lot et signalés au mainteneur.

- _(Amendé le 2026-12-26 : temps placés à la main. Saisie par listes nommées et livraison
  « techniques puis pieds » validées par le mainteneur en session ; noms, valeurs et bornes
  précisés à l'écriture et signalés.)_ `gesture` d'une technique accepte `keys`, de 1 à 10 temps
  entre les deux gardes, qui remplacent ceux de `base` : `at` (pour cent entier 1 à 99, croissant),
  `hand` et `tip` = `height` (`knee`, `hip`, `chest`, `shoulder`, `head`, `above`), `side`
  (`left`, `center`, `right`), `reach` (`body`, `front`, `extended`), `tip` pouvant valoir `target`
  (zone visée, un seul temps par geste, qui en fait une frappe au moment de ce temps ; la parade, la
  touche masquée et les vignettes suivent ce moment) ; buste facultatif `lean`
  (`none`, `forward`, `back`), `crouch` (`none`, `slight`, `deep`), `twist` (`none`, `left`,
  `right`). Le réglage (hauteur, côté, sens, amplitude) s'applique ensuite. Dans le `.chore` :
  `BpmTemps` sous le geste. Les déplacements placés à la main viennent dans un second lot.
- _(Amendé le 2026-12-26 : second lot, déplacements ; même saisie par listes nommées, validée par
  le mainteneur en session ; noms, valeurs et bornes précisés à l'écriture et signalés.)_ `gesture`
  d'un déplacement accepte `steps`, de 1 à 10 temps depuis le départ, qui remplacent ceux de
  `base` : `at` (pour cent entier 1 à 100, croissant), `advance` (`farBack`, `back`, `none`,
  `forward`, `farForward`), `side` (`left`, `none`, `right`), `turn` (`none`, `left`, `right`,
  `half`, `fullLeft`, `fullRight`), `level` (`jump`, `none`, `slight`, `deep`), `stance`
  (`narrow`, `guard`, `wide`). `half` tourne dans le sens
  du temps tourné précédent, sinon suivant, sinon à gauche. Sans temps à 100, la dernière place est
  tenue, pieds en garde. Le
  réglage s'applique ensuite. Dans le `.chore` : `BpmAppuis` sous le geste.

### Le moteur résout, il ne joue pas

- On calcule dans `src/shared/domain/choreography/scene/`, pur
  ([ADR-0002](0002-couches-et-dependances.md)) : `(document, instant) → squelettes et lames` en
  points 3D. Même document et même instant, mêmes points. Ni three.js, ni React, ni horloge.
- **La mesure** : pour une frappe, le moteur ajuste le pas et le buste, dans des bornes, pour que
  la lame atteigne la zone de la cible. Au-delà des bornes, il ne triche pas : avertissement
  « hors de mesure ».
- **La réaction répond à l'action** : une parade n'est pas une pose fixe. Sa lame est placée sur
  la trajectoire de la lame qu'elle arrête ; le point de rencontre est le **contact**.
- **Le sillage** : la surface balayée par chaque lame est comparée au corps (capsules) des
  combattants non visés. Croisement : « la lame de 1 traverse 3 à la phrase 4 ». C'est une aide à
  la relecture, **pas un contrôle de sécurité**, et l'écran le dit.
- **L'angle du public** : depuis le bord de scène déclaré « public », le moteur signale une touche
  masquée par un corps.
- _(Amendé le 2026-12-29 : bord du plateau, après un retour de bêta-test ; règle proposée en session
  et validée par le mainteneur (« Oui »).)_ Une position **déduite** d'un déplacement s'arrête au
  bord du plateau. Une position **écrite** (`start`, `position`) est gardée telle quelle, même dehors ;
  le combattant qui part de dehors ne s'éloigne pas davantage.
- **Chaque pose dit son origine** : écrite, déduite ou inconnue. Un terme sans geste donne un
  mannequin translucide avec le libellé ; il n'est jamais remplacé par un geste voisin.
- Tous les avertissements sont non bloquants (ADR-0027 § 7).

### Un outil autonome

- On ouvre l'éditeur et la simulation depuis l'accueil et le menu, **sans compétition ni club**
  (entrée « Chorégraphies »). L'onglet du Mode Club reste et montre le même écran, filtré sur le
  club.
- Hors club, on crée avec `clubId` nul et on liste toute la bibliothèque : opérations existantes,
  droits `club:read` / `club:write` inchangés. L'écran reste dans l'interface
  ([ADR-0004](0004-features-couche-interface.md)).
- On échange par fichier : `.bpchoreo` (format de BPM, gestes copiés compris) et `.chore`
  (ADR-0027 § 5), et `.xlsx` au modèle FFE en escrime artistique _(Amendé le 2026-12-30 : ajout)_.

### Une seule projection, plusieurs vues

- On affiche les mêmes points partout : 3D orbitale, **ma partie** (à travers les yeux du
  combattant N), vue de dessus avec traces des déplacements, et **planche imprimable** (une
  vignette de dessus par action, dans le PDF existant).
- La 3D est une projection en perspective calculée dans `scene/`, pure, et dessinée en SVG, sans
  bibliothèque 3D ni WebGL : des segments et des disques, triés par profondeur, l'aplat du sol
  (polygone SVG), et du texte posé par-dessus (bulles et noms) ; _(Amendé le 2026-12-30, voir
  « Apparence » : remplace « des segments et des disques, triés par profondeur ; ».)_ _(Amendé le
  2026-12-30, validé par le mainteneur en session (« Je valide ») : remplace « des segments et des
  disques, triés par profondeur, et l'aplat du sol (polygone SVG) ».)_ le composant ne
  contient aucune règle. _(Amendé le 2026-12-26, validé par le mainteneur en session (« 3D maison
  en SVG ») : remplace « repli SVG sans WebGL » et « On confine `three` au composant d'affichage,
  chargé à la demande. Il dessine des segments et des capsules ; il ne contient aucune règle. »)_
- **Battre la mesure** : à la répétition, une touche du clavier frappée à chaque action écrit les
  durées.

### Document et vocabulaire

- On ajoute au document des champs facultatifs, `schemaVersion` inchangé : `stage` (largeur,
  profondeur, côté public), `start` et `weapons` par combattant, `durationMs` par action,
  `position` par mouvement, et la copie `gestures`. Une valeur écrite l'emporte sur la valeur déduite.
- _(Amendé le 2026-12-26 : contenu des champs. Validés par le mainteneur en session (« Je
  valide ») : centimètres, origine au centre, degrés, champs ci-dessous, listes, durée entière.
  Précisés à l'écriture du lot et signalés au mainteneur : sens des axes, zéro et sens de l'angle,
  bornes.)_
  Distances en centimètres entiers, origine au centre de la scène, x vers la droite et y vers le
  fond vus du devant ; angle en degrés entiers de 0 à 359, 0 vers +x, sens direct vu de dessus.
  `stage` = `widthCm`, `depthCm`, `audience` (`front` devant, `back` fond, `left`, `right`) ;
  `start` et `position` = `xCm`, `yCm`, `facingDeg` ; `weapons` = `right` et `left`, chacune parmi
  `none`, `saber`, `staffSaber` (sabre double), `sword`, `dagger`, `staff`, `other` ;
  `durationMs` = entier positif ou nul. Bornes : tailles de 1 à 10 000 cm, coordonnées de −10 000
  à 10 000 cm, durée d'une heure au plus. La copie `gestures` est définie avec le lot 6 (voir « Les
  gestes composés »).
- _(Amendé le 2026-12-29 : dialogues, demandés par le mainteneur en session (« ajouter si il y a
  du dialogue entre les combattant.. et donc avoir des bulle de texte ») ; nom, borne et durée
  précisés à l'écriture, texte validé par le mainteneur en session
  (« Oui ») le 2026-12-29.)_ `speech` par mouvement : réplique dite pendant l'action,
  500 caractères au plus, balise `BpmReplique`. La simulation la montre en bulle au-dessus du
  combattant, le temps de l'action (quatre lignes au plus, texte entier sous la scène ; en « ma
  partie », sa propre réplique n'est que sous la scène) et le PDF sous ses gestes. Sans
  `durationMs`, une action dure le temps de lire sa réplique la plus longue (60 ms par caractère,
  entre 1 et 10 s).
- _(Amendé le 2026-12-29 : figurants et décor, retour de bêta-test ; texte validé par le mainteneur
  en session (« Oui »).)_ Champs facultatifs, `schemaVersion` inchangé, mêmes repères et bornes que
  la scène. `assistants[].position` = `xCm`, `yCm`, `facingDeg` ; balise `BpmDepart` sous
  `Assistant`. `decor` : 30 éléments au plus, `label` (100 caractères au plus), `xCm`, `yCm`,
  `widthCm`, `depthCm` (rectangle aligné au plateau) ; balises `BpmDecors` / `Decor`. Figurants et
  décor sont fixes. Ils apparaissent en vue de dessus, en 3D et sur les vignettes du PDF. Ils ne
  comptent ni dans les avertissements ni dans la catégorie. L'éditeur ASL-FFE ignore ces balises ;
  un aller-retour par lui les perd.
- _(Amendé le 2026-12-30 : noms en 3D ; texte validé par le mainteneur en session (« Je valide »).)_
  En 3D, le nom d'un décor et d'un figurant est écrit à sa place, par-dessus la scène, sans tri par
  profondeur.
- _(Amendé le 2026-12-30 : apparence, demandée par le mainteneur en session (« rend customisable
  le rendu 3d ( couleur des combatant ) type d arme . couleur de la lame etc.. ») ; texte validé
  par le mainteneur en session (« Je valide », puis « Oui, aplat ») le 2026-12-30.)_
  **Apparence.** Champs facultatifs, `schemaVersion` inchangé, couleurs « #rrggbb ». Par
  combattant `look` = `suit` (tenue), `mask`, `bladeRight`, `bladeLeft`, `glow` (lame lumineuse,
  oui ou non) ; sur la scène `stage.backdrop` (fond) et `stage.floor` (sol, dessiné en aplat).
  Balises `BpmApparence` sous `Combattant` et `BpmAmbiance` sous `BpmScene` ; l'éditeur ASL-FFE les
  ignore, un aller-retour par lui les perd. Sans valeur, le rendu par défaut. Ces couleurs
  s'appliquent en 3D, en vue de dessus et sur les vignettes du PDF. Chaque arme du champ `weapons`
  a son propre dessin.
- Dans le `.chore`, ces champs vont dans des balises `Bpm…` (ADR-0027 § 5).
- Aucune migration (documents JSON), aucune opération **nouvelle** du contrat, aucun événement du
  journal.
- L'emplacement des zones 1 à 6 sur le corps est **non confirmé** : la table est marquée comme
  telle et la simulation l'affiche jusqu'à validation par un référent.

## Conséquences

- Une chorégraphie sans club n'est dans aucune archive `.bpclub` : on la sauvegarde par fichier ou
  avec la base du poste.
- La vue 3D reste schématique : intention, distance et placement, pas la qualité du geste.
- La résolution de mesure et de contact est géométrique : ni physique, ni équilibre du corps.
- Une version antérieure à ces champs les efface si elle réenregistre le document (le schéma
  écarte les clés inconnues).
- Aucune dépendance 3D : le budget du bundle ne change pas. _(Amendé le 2026-12-26 : remplace
  « `three` pèse sur le budget total du bundle : on mesure avant le lot 4 ; relever un budget
  demande l'accord du mainteneur. » ; mesuré : 2,2 Mo pour 0,3 Mo de marge. Validé par le mainteneur en
  session : « 3D maison en SVG ».)_
- Lots (#3033) : 1. champs et `.chore` ; 2. squelette, pas et vue de dessus ; 3. gestes, mesure,
  contact ; 4. 3D et « ma partie » ; 5. sillage, angle du public, planche PDF ; 6. éditeur
  de gestes du club ; 7. outil autonome (livrable avant les lots 1 à 6).

## Alternatives écartées

- Un clip d'animation par terme (fichiers glTF, capture de mouvement) — des dizaines de clips à
  produire, encore autant pour les termes ajoutés ensuite, et la lame ne s'adapte pas à la cible.
- Animation codée dans le composant 3D — non testable ; la planche PDF la
  réécrirait.
- Moteur physique — lourd, non déterministe d'une machine à l'autre, inutile pour un plan.
- Génération de vidéo par un service d'IA — réseau, données des combattants envoyées hors du
  poste, résultat non reproductible.
