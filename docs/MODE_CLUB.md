# Mode Club

> Référence technique (code, données, formats) : [MODE_CLUB_TECHNIQUE.md](MODE_CLUB_TECHNIQUE.md).
> Exemples d'exercices : [EXERCICES_CLUB.md](EXERCICES_CLUB.md).

Le Mode Club sert à gérer la vie du club hors compétition : membres pré-enregistrés, séances
libres, combats enchaînés sur les pistes, statistiques par tireur sur une séance, un mois, un
trimestre ou une saison. Plusieurs clubs sont possibles. Les données sont conservées d'une
saison à l'autre.

Accès : bouton **Club** de l'en-tête (logo du club s'il est défini) ou section **Clubs** de
l'accueil. Un parcours guidé accompagne la première ouverture.

### Club de démonstration

Bouton **Simuler un club** (choix des clubs) : crée un **nouveau** club rempli au hasard, pour
découvrir les statistiques ou faire une démonstration sans saisir des mois de données.

- Réglages : nom, période (12 derniers mois par défaut, 366 jours au plus), jours d'ouverture,
  nombre de membres, présence moyenne, combats par présent, arme, pistes, fermeture à Noël
  et l'été, inventaire et prêts, graine (même graine = même club).
- Contenu : membres fictifs (âges variés, quelques arrivées et départs en cours de saison),
  séances closes avec **présents et absents** (assiduité propre à chacun, absences en série),
  combats entre présents (les meilleurs gagnent plus souvent, progression sur l'année,
  zones de touche en Sabre Laser), **bilans de séance** (note, ce qui a marché, à améliorer,
  remarques à quelques tireurs selon leurs combats du jour), matériel et prêts (rendus, en
  retard ou en cours).
- Les autres clubs ne sont pas touchés. **Supprimer le club** efface toute la démonstration.

## 1. Onglets

| Onglet              | Contenu                                                                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Identité**        | Nom, logo, armes du club (cartes : F, E, S, L, A = escrime artistique ; la 1re arme de compétition sert d'arme par défaut), nombre de pistes, QR des pistes. |
| **Membres**         | Annuaire, cartes de membre.                                                                                                                                  |
| **Maîtres d'armes** | Encadrement du club : fonction / diplôme, contact, armes enseignées, notes, archivage.                                                                       |
| **Séances**         | Ouverture du jour, séances préparées (plan de cours, récurrence), séance en cours (pistes, pointage, saisie distante, notes, bilan).                         |
| **Statistiques**    | Classement du club et fiche membre par période et par catégories d'âge.                                                                                      |
| **Exercices**       | Bibliothèque d'exercices **propre à chaque club**, exportable / importable.                                                                                  |
| **Inventaire**      | Matériel du club (masques, armes, vestes…), achats, garanties, états, prêts aux tireurs.                                                                     |

## 2. Membres

- Champs : nom, prénom, licence, sexe, **date de naissance** (ou année seule si importée
  ainsi), latéralité, armes, photo, notes, actif / archivé. La photo se choisit dans la fiche du
  membre, depuis un fichier ou la webcam.
- **Nouveau membre** : fenêtre de création (nom, prénom, licence, date de naissance, latéralité ;
  la catégorie d'âge ne se saisit que sans date de naissance). Le bouton est à droite du titre
  de la carte.
- **Catégorie d'âge** calculée pour la saison en cours (M9 → M20, Seniors, vétérans V1 → V4)
  d'après l'âge atteint l'année de fin de saison (table FFE des catégories). Sans date de
  naissance : catégorie saisie.
- Liste filtrable par catégorie, triable par nom ou par catégorie.
- Menu **Importer** : fichier FFE `.fff` / XML / TXT, **CSV ou Excel `.xlsx`** (choix des
  personnes, dédoublonnage par licence puis nom, membres existants complétés (licence, sexe,
  date de naissance) sans écrasement), ou photos par licence depuis un ZIP.
- Menu **Exporter** : `.fff` (réimportable), **CSV** (séparateur `;`) ou **Excel**, lignes visibles
  (filtres appliqués). Colonnes d'échange en français : Nom, Prénom, Licence, Sexe, Date de
  naissance, Année de naissance, Armes, Latéralité, Catégorie, Actif, Notes. Un CSV / Excel
  contenant une colonne « Nom » est lu avec ces intitulés ; sinon il est traité comme un fichier FFE.
- Archivage (statistiques conservées) ou effacement définitif (RGPD : présences et combats
  compris, voir [RGPD.md](RGPD.md)).

### Cartes de membre et QR des pistes

- Carte : logo, nom, prénom, saison, QR et code en clair (10 caractères).
  Code régénérable (carte perdue : l'ancienne devient invalide).
- **Imprimer les cartes** ouvre la boîte de dialogue d'impression ; l'icône voisine enregistre
  un PDF. Seuls les membres affichés (recherche, filtre) et actifs sont imprimés.
- QR des pistes (2 par feuille A4) : impression ou PDF.

### Maîtres d'armes

- **Ajouter** (à droite du titre) ouvre la fiche vierge ; même fiche pour modifier.
- Fiche : nom, prénom, fonction / diplôme (Maître d'armes, Prévôt, Éducateur…), téléphone,
  e-mail, armes enseignées (vide = toutes), notes, actif / archivé.
- Distincts des membres : pas de carte, pas de pointage, pas de combats ni de statistiques.
- Archivé : plus proposé sur les nouvelles séances, reste affiché sur les séances passées.
- Suppression définitive : retiré de l'encadrement de toutes les séances.

## 3. Séances

| Statut  | Sens                                                           |
| ------- | -------------------------------------------------------------- |
| Prévue  | Préparée à l'avance, démarrée plus tard (**Démarrer**).        |
| Ouverte | En cours ; plusieurs possibles, fermée sur décision explicite. |
| Passée  | Terminée ; combats non terminés annulés. Réouverture possible. |

- Ouverture : date (mini-calendrier), intitulé, **armes** (cartes activables, plusieurs possibles ;
  la 1re arme de compétition est l'**arme principale** : règles de la saisie distante, arme par
  défaut d'un combat),
  **catégories d'âge du cours** (de … à …, bornes incluses), **maîtres d'armes** de la séance
  (cartes activables, plusieurs possibles ; modifiables ensuite dans l'éditeur de séance, copiés
  sur chaque séance d'une série). Affichés avec l'intitulé (« Encadrement : … »).
- Préparation : objectifs, plan de cours (exercices avec durée, famille, consignes, 3 images),
  notes ; export PDF, impression, partage du plan (fichier sans date ni présents).
- **Répéter cette séance** (nouvelle séance préparée) : **Tous les (jours)** (7 = chaque semaine), N fois ou
  jusqu'à une date, 60 séances au plus. Chaque séance de la série a sa propre copie du plan,
  modifiable d'une semaine à l'autre ; l'éditeur montre les plans des autres séances de la
  série (suivi de l'évolution des exercices).
- **Séances sur jours d'ouverture** (bouton de la liste des séances préparées, « Générer des
  séances ») : sélectionner les jours (lun → dim), une ou plusieurs périodes du / au (**Ajouter une
  période** ; 366 jours au plus par période, 10 périodes au plus, 1 000 séances au plus par
  action), intitulé, catégories d'âge et encadrement. Crée une série de séances **préparées**,
  une par date ; une même date n'est créée qu'une fois ; les dates déjà occupées par une séance
  du club sont ignorées (le résultat l'indique). Pas de jours mémorisés : ils se choisissent à
  chaque génération.
- **Fermeture** (même fenêtre, « Supprimer les séances prévues ») : supprime les séances
  **prévues** sur une ou plusieurs périodes (ex. Toussaint et Noël en une seule action), après
  confirmation. Les séances ouvertes ou passées ne sont jamais supprimées.
- Listes des séances préparées et passées filtrables par catégorie d'âge.
- **Séances précédentes** : suppression possible, après confirmation. Les combats de la séance sont
  alors effacés aussi.
- **Plusieurs séances ouvertes** : ouvrir, démarrer ou rouvrir une séance ne ferme pas les
  autres. Une séance reste ouverte jusqu'à **Fermer la séance**. L'onglet Séances affiche
  une séance ouverte à la fois (la plus récente par défaut) ; **Changer de séance** bascule
  vers une autre (ouverte, prévue ou passée) sans rien fermer ; **Toutes les séances**
  revient à la liste (séances ouvertes, ouverture, prévues, passées). La saisie distante
  suit la séance affichée.
- **Gestion des séances** (bouton **Séances prévues : N** ou **Séance du … ouverte** dans l'en-tête du club, visible depuis tous les onglets) : séances
  ouvertes (**Afficher**, **Fermer la séance**), séances prévues par date (**Ouvrir**) et 5
  dernières séances passées (**Rouvrir**). **Préparer une séance** renvoie à l'onglet
  Séances.
- Bilan à la fermeture : note sur 5, ce qui a marché, à améliorer, remarque par tireur présent.

### Pointage

Bouton **Pointage (n)** de la séance en cours : fenêtre listant les membres des catégories du
cours (plage début → fin modifiable, retenue pour la séance), recherche, cartes activables,
**Tout cocher**. Les membres déjà pointés restent visibles hors de la plage.

## 4. Pistes et combats

- Appariement manuel sur chaque piste libre parmi les présents, ou **Scanner** : webcam du
  poste, QR de la piste puis cartes des deux tireurs (pointés présents au passage).
- Score saisi par le maître d'armes, ou sur une tablette arbitre (saisie distante).
- Chaque combat est enregistré avec la séance, la piste, les tireurs, les scores, le vainqueur,
  la durée, la façon dont le score a été saisi et l'heure.
- **Annuler un combat terminé** (bouton corbeille dans les résultats de la séance, séance ouverte ou
  passée, après confirmation) : le combat quitte les résultats et toutes les statistiques des deux
  tireurs (bilan, classement, face-à-face, progression, zones).

### Saisie distante en séance

- **Activer la saisie distante** démarre le serveur du mode entraînement sur l'**interface
  réseau** choisie (mémorisée, partagée avec le mode entraînement), une arène par piste, aux
  règles de l'arme principale de la séance. Séance multi-armes : l'**arme des combats** se choisit
  parmi les armes de la séance (au-dessus des pistes) ; la saisie distante garde l'arme principale.
- **Lobby des pistes** : lien et QR à scanner par les tablettes, qui choisissent une piste
  libre (même lobby que le mode entraînement).
- Les combats lancés depuis le poste sont envoyés à la tablette de leur piste ; le score
  validé revient dans la séance (rafraîchie toutes les 5 secondes).
- **Cartes sur la tablette** : si un combat est déjà sur la piste (scanné ou lancé depuis le
  poste), la tablette ouvre directement la vue arbitre ; sinon elle demande la carte du tireur A
  puis celle du tireur B. Le bouton **Cartes** (en-tête, et vue du combat à côté de Retour /
  Lobby) relance l'identification : caméra arrière de la tablette si la connexion est sécurisée,
  ou code en clair saisi. Chaque carte peut être **passée** :
  - deux cartes reconnues : membres pointés, combat enregistré dans la séance et chargé sur
    la piste (un combat prévu non commencé sur cette piste est annulé) ;
  - une ou aucune carte : combat libre avec les noms connus, **non comptabilisé** ;
  - **Arbitrer sans cartes** : la piste garde son combat libre.
  - **Annuler le combat** (à côté de **Cartes**) : mauvais tireurs, avant le départ du chrono. Le
    combat est annulé (hors statistiques) et la piste redevient libre ; refusé si le combat a commencé.
- **Combats de la séance** (icône historique de l'en-tête de la tablette) : liste des combats terminés
  de la séance reliée ; **Supprimer** annule le combat, qui sort aussi des statistiques des deux
  tireurs.
- Fermer la séance coupe son lien avec les tablettes.

## 5. Statistiques

- Portée : saison sportive (1er septembre → 31 août), trimestre, mois, séance, tout ;
  plage de **catégories d'âge** (classement limité aux membres de ces catégories, séances
  proposées limitées aux cours de ces catégories).
- Par tireur : combats, V / D / nuls, % de victoires, TD / TR / indice, séances,
  progression (jour, mois, trimestre, saison), face-à-face, remarques reçues.
- **Origine des combats** : tous, salle ou compétitions importées (filtre à côté de la portée).
- **Import d'une compétition** (bouton « Importer une compétition », fichier `.bpm`, chiffré ou non) :
  les combats de poule et de tableau où au moins un tireur est membre du club s'ajoutent aux
  statistiques (score, zones de touche et cartons quand le fichier les contient). Les tireurs
  sont rapprochés des membres par licence, puis par nom et année de naissance ; un cas ambigu se règle
  dans la fenêtre (associer, créer un membre, ignorer), un inconnu reste hors club tant qu'on ne
  l'associe pas. Les associations à un membre sont retenues pour les imports suivants ; un tireur
  ignoré ne l'est pas (son nom ne reste jamais hors de son combat). L'adversaire hors club est gardé en texte libre (nom, club, licence)
  et apparaît dans le face-à-face. Une séance fictive est créée par épreuve (hors compte des
  séances). Forfaits, byes et matchs non terminés sont écartés ; épreuves par équipes non
  importables. Réimporter le même fichier ne duplique rien ; un import s'annule depuis la fenêtre.
  La fiche du membre affiche son **palmarès** (rang final). Option : **pondérer** les compétitions
  (coefficient 0,1 à 10) dans le % de victoires du classement. Le retrait d'un membre efface aussi
  ses combats de compétition.
- Sabre Laser : mannequins des touches **portées** et **reçues** par zone (A = 1 pt, B = 3 pts,
  C = 5 pts) sur la fiche membre. Zones relevées par la tablette arbitre seulement ;
  saisie manuelle et combats antérieurs : pas de zones.
- Frise du membre (fiche statistique) : courbe du % de victoires glissant sur les 5 derniers
  combats, au-dessus de la frise des séances (présent : bilan du jour ; absent : cercle creux ;
  remarque du maître d'armes en infobulle).
- Sabre Laser : bouton **Salve** par tireur sur la tablette arbitre (entraînement et Mode Club).
  1er clic : « Fin de salve » clignote, les boutons de touche du tireur saisissent les zones
  (ex. B, A, C, A) sans marquer. 2e clic : seule la zone la plus haute est marquée (ici C), la
  salve est comptée (sur le bouton) et l'animation rejoue les zones saisies, sur la tablette et
  l'écran d'arène (`arena_control` `salve` + `zones`, `match.lastSalve`). Salve vide : annulée.
  Le panneau d'entraînement relève les salves de chaque combat et le total de la séance ; la fiche
  statistique du membre affiche ses salves sur la période choisie (séance comprise) et la moyenne
  par combat.

## 6. Bibliothèque d'exercices

Titre, famille (échauffement, technique, tactique, assauts, physique, retour au calme, autre),
durée, consignes, images, **catégories d'âge visées** (aucune = commun à tous), armes (vide =
toutes ; filtre dans la bibliothèque et le sélecteur d'exercices). Filtre par famille et par
catégorie (une catégorie montre aussi les exercices communs). Dans le plan d'une séance,
**Depuis la bibliothèque** propose les exercices des catégories du cours et les exercices
communs. Export / import de fichier (doublons titre + famille ignorés, dans le club).
**La bibliothèque est propre au club** : un exercice créé ou importé n'est visible que dans
son club. À la mise à jour, chaque club a reçu une copie des exercices existants.

Huit exemples d'exercices complets, à recopier ou adapter, sont réunis dans
[EXERCICES_CLUB.md](EXERCICES_CLUB.md).

### Chorégraphies

**Sans club ni compétition** : bouton **Chorégraphies** de la barre du haut. L'outil montre toute
la bibliothèque du poste et le vocabulaire du poste (distinct de celui d'un club, absent des
sauvegardes `.bpclub` : exporter les fichiers).

Onglet **Chorégraphies** : la bibliothèque du club. Une chorégraphie porte ses informations
(discipline, durées, intrigue), ses combattants et assistants, puis des séquences (phrase d'armes,
cellule, connexion, jeu, salut) saisies en grille : une ligne par action, une colonne par
combattant (main droite, main gauche, zone, cible à partir de 3 combattants, déplacement,
commentaire, rôle, niveau). Case **Mouvement imposé** (forme, brique, passe facultatives), repérée dans la grille et marquée ★ dans le PDF. Chaque phrase propose une difficulté tirée des niveaux : elle n'est retenue que si on la choisit ; en escrime artistique, on choisit aussi le programme (technique ou libre) ; une cellule porte sa forme (F1 à F6). Réglages du plateau : largeur, profondeur et côté du public (devant par défaut, 8 × 6 m). Import et export `.chore` (Éditeur Chorégraphique ASL-FFE) et
`.bpchoreo`. Bouton **PDF** : page de garde (informations, combattants, assistants) puis une page
par séquence. Enregistrer avant de fermer.

En escrime artistique, la saisie propose les termes du modèle FFE « Rédaction des combats » et le PDF suit ce modèle (fiche technique de performance, puis Offensive, Cible, Défensive, Action de jambe par combattant, avec une vignette vue de dessus).

**Excel** (escrime artistique) : import et export `.xlsx` au modèle FFE (version 1.0e), une feuille
par phrase ; Attaque ou Feinte, position de parade (1 à 9) et Haute ou Basse se saisissent aussi
dans l'éditeur. Au-delà de trois tireurs, les colonnes sont prolongées. Le classeur ne porte pas la
main, les commentaires, répliques, niveaux, mouvements imposés, placements ni la description d'une
phrase : garder `.bpchoreo` pour une copie complète. Les feuilles « ex - … » ne sont lues que
s'il n'y en a pas d'autre. Avant l'export,
une fenêtre rappelle ces pertes et demande confirmation. L’éditeur montre aussi les déplacements animés, vus de dessus.

**Dialogues** : champ **Réplique** de chaque combattant, à chaque action (500 caractères au plus).
La simulation l'affiche en bulle au-dessus de celui qui parle (vue de dessus et 3D ; en « ma partie »,
sa propre réplique reste sous la scène) et le PDF sous ses gestes. Sans durée écrite, l'action dure
le temps de lire la réplique. Pour un échange, une action par réplique.

Dans le vocabulaire, une technique ou un déplacement peut reprendre un geste existant, réglé
(hauteur, amplitude, côté, sens) avec aperçu ; la chorégraphie en garde une copie, aussi dans le
`.chore`.
Un bouton « Exemple au hasard » crée un duel complet tiré au hasard, pour donner des idées.
Saisie assistée par un vocabulaire selon la discipline : ASL-FFE en sabre laser, FFE en escrime
artistique (texte libre toujours possible). Difficulté de chaque
phrase d'après les niveaux saisis. Avertissements (saison 2026-2027, sans blocage) : durée et temps
d'opposition du combat chorégraphié ; 6 cellules entre deux saluts pour la partition technique. Pas encore contrôlés : difficulté attendue, nombre de passes,
répartition des armes, escrime artistique classique.

**Vocabulaire du club** (sous la liste) : techniques, déplacements et zones propres au club, ajoutés
aux propositions ; niveau par défaut d'une technique, repris à la saisie ; import
`OptionsMouvements.csv` (ajoute les termes absents).

## 7. Inventaire

Matériel possédé par le club, suivi par **fiche** (un modèle, plusieurs exemplaires) et par
**prêts** à un tireur du club.

Les trois sections (**Inventaire**, **Prêts en cours**, **Matériel prêté par élève**) se plient et se
déplient d'un clic sur leur titre ; état mémorisé sur le poste.

- **Catégories** : les standard (arme, lame, masque, veste, plastron, gant, culotte, câble,
  électrique, sac, autre) plus celles créées par le club (bouton **Catégories** : ajout, renommage,
  suppression). Une catégorie du club apparaît dans les menus de la fiche et du filtre, et est
  propre au club ; elle ne peut pas être supprimée tant qu'une fiche l'utilise.
- **Fiche** : nom, catégorie, arme, marque, modèle, numéro de série, taille, couleur, quantité,
  **date d'achat**, **prix d'achat** (€), fournisseur, référence de facture, **garantie jusqu'au**,
  **état** (neuf, bon, usé, abîmé, hors service), **emplacement** de rangement, notes.
  Contrôles : nom requis, dates AAAA-MM-JJ, garantie non antérieure à l'achat, prix 0 à 10 M€,
  quantité 1 à 999. La **facture** peut être jointe à la fiche en PDF (5 Mo au plus) ; dans la colonne « Facture » de la liste,
  elle s'affiche en bouton qui ouvre l'aperçu d'impression (boîte intégrée : imprimer ou enregistrer en PDF).
- **Ajouter en série** (nouvelle fiche, carte _Ajouter en série_) : N fiches d'un exemplaire chacune
  (1 à 200), nommées `Nom-01`, `Nom-02`… Numérotation reprise après le plus grand suffixe déjà
  présent (`Plastron-07` existe → `Plastron-08`), aucun doublon de nom (casse ignorée), deux
  chiffres minimum. Le numéro de série n'est pas recopié. Tout est créé en une seule fois.
- **Colonnes** (bouton **Colonnes**) : afficher ou masquer chaque colonne du tableau du matériel
  (catégorie, arme, marque, modèle, n° de série, taille, couleur, quantité, état, emplacement,
  achat, fournisseur, facture, garantie, notes). Le nom reste affiché. Choix mémorisé sur le poste.
- **Marques** : catalogue propre au club (bouton **Marques** : ajout, renommage, suppression).
  Le champ Marque de la fiche propose ces marques (saisie libre toujours possible). Renommer une
  marque met à jour les fiches ; suppression refusée tant qu'une fiche la porte.
- **Verrou** (bouton **Verrouiller** / **Déverrouiller**) : inventaire en consultation seule. Tant
  qu'il est verrouillé, aucune fiche, prêt, retour, import, catégorie ou marque ne peut être modifié.
  Consultation et export restent possibles. Le verrou est propre au club.
- **Réformer** retire la fiche des prêts sans l'effacer (historique conservé) ; **Remettre en
  service** l'inverse. Affichage des réformés : carte activable.
- **Prêter** : choix du tireur (membres actifs du club uniquement), quantité (dans la limite des
  disponibles), retour prévu facultatif (date future), état au départ, remarque. La fenêtre affiche
  ce que le tireur détient déjà. Le bouton « Imprimer le contrat de prêt » de chaque prêt produit
  un contrat avec zones de signature du prêteur et de l'emprunteur.
- **Enregistrer le retour** : date de retour (maintenant par défaut), **état au retour**, qui
  devient l'état de la fiche, remarque. Un retour ne peut pas précéder le prêt.
- **Matériel prêté par élève** : prêts en cours regroupés par élève. L'icône imprimante d'une ligne
  produit la fiche PDF de cet élève, avec le logo du club et les encarts de signature du prêteur et
  de l'emprunteur. Menu
  **Par élève** : fiches de tous les élèves (une par page) ou tableau élèves × matériel (PDF, CSV,
  Excel).
- **Prêts en retard** : prêt en cours dont la date de retour prévue est dépassée (badge, compteur).
- **Garanties expirant sous 90 j** : garanties qui expirent dans les 90 jours.
- Compteurs de l'inventaire : **Exemplaires**, **Exemplaires prêtés**, **Valeur d'achat** (prix × quantité, hors réformés),
  **Prêts en retard**, garanties expirant bientôt.
- **Refus** : suppression d'une fiche tant qu'un exemplaire est prêté ; quantité réduite sous le
  nombre prêté ; prêt d'un matériel réformé, d'un tireur archivé ou d'un autre club.
- **Historique** : prêts rendus (repliable). Un prêt rendu peut être supprimé (correction de saisie).
- **Exporter (CSV)** et **Exporter (Excel)** : lignes visibles (filtres appliqués). CSV à séparateur `;` (tableur
  français) ; Excel `.xlsx` une feuille.
- **Importer** (CSV ou Excel) : colonne « Nom » obligatoire, autres colonnes reconnues par leur intitulé
  (sans accents ni casse, ordre libre). Catégorie, arme, état : libellés français. Dates
  AAAA-MM-JJ, jj/mm/aaaa ou date Excel. Prix « 12,5 » ou « 12.5 ». « Réformé » : oui / non.
  Un aperçu indique le nombre de fiches et les lignes en erreur (ignorées) avant l'import ; une fiche
  dont le n° de série existe déjà dans le club est ignorée. 2 000 lignes maximum. Les colonnes
  « Exemplaires prêtés » sont informatives (les prêts ne s'importent pas).
  En-têtes d'échange en français, quelle que soit la langue de l'interface.
- **Effacement RGPD d'un tireur** : son identité est retirée de ses prêts ; un matériel encore
  prêté reste compté (« Tireur effacé »). **Effacement d'un club** : matériel et prêts supprimés.

## 8. Sauvegarde et changement d'ordinateur

- **Sauvegarder le club** (en-tête du club) : fichier `.bpclub` avec tout le club :
  fiche, membres (photos comprises), maîtres d'armes, séances (encadrement compris), présences,
  combats, inventaire, prêts, catégories, marques, et la bibliothèque d'exercices du club.
- **Charger une sauvegarde** (écran de choix du club) : recrée le club à l'identique sur l'autre
  poste. Club déjà présent (même club, déjà chargé) : confirmation, puis ses données sont
  **remplacées** par celles du fichier. Exercices du club : remplacés avec le reste ; une sauvegarde antérieure (bibliothèque du poste) les rattache au club restauré.
  Salle d'une séance inconnue sur ce poste : retirée de la séance. Tout ou rien : en cas de
  problème, rien n'est modifié.
- Fichier refusé s'il n'est pas une sauvegarde de club ou s'il vient d'une version plus récente.
- Données personnelles : le fichier n'est pas chiffré, le conserver en lieu sûr
  (voir [RGPD.md](RGPD.md)).
- **Synchronisation vers un dossier** (bouton **Synchronisation** de l'en-tête) : le club est
  écrit dans un fichier `.bpclub` au nom du club, dans un dossier choisi sur le poste (Google
  Drive, Dropbox…, via leur client de bureau). Reprise automatique toutes les 30 secondes dans
  les deux sens : un changement d'un seul côté l'emporte ; si le fichier **et** le poste ont
  changé depuis la dernière synchro, rien n'est écrasé et deux choix sont proposés (garder le
  fichier / garder ce poste). Plusieurs postes peuvent pointer le même dossier. Dossier absent
  (disque ou Drive non monté) : erreur signalée, rien n'est recréé. Fichier non chiffré
  (voir ci-dessus).

## Détails d'affichage

- Les cases à cocher du Mode Club et de la journée multi-épreuves sont des boutons à bascule
  (« cartes activables »), bleus quand ils sont sélectionnés.
- Dans la préparation d'une séance, la répétition se règle sous l'arme et l'intitulé ; le libellé
  « Nombre de pistes » est au-dessus du champ.
