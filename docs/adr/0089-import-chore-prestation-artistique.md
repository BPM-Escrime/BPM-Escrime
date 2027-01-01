# ADR-0089 — Import d'un fichier `.chore` dans une prestation artistique (lecteur pur, valeurs déclarées, aucun nom conservé)

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « j'autorise la validation d'ADR », message du 2026-12-17 qui lance l'épique #2302 ; import demandé par le mainteneur : « Oui, je veux cet import. Traite ») ; amendée le 2026-12-31 (A6 de l'[ADR-0125](0125-reglements-artistiques-generiques.md), lot S6 : Kata, difficulté et programme des phrases, import de plusieurs fichiers ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR », message du 2026-12-31) ; amendée le 2026-12-31 (§ 2 : une catégorie absente du règlement de l'épreuve est laissée vide, [ADR-0088](0088-escrime-artistique-journal-contrat.md), [ADR-0125](0125-reglements-artistiques-generiques.md) § 6 ; demandée par l'utilisateur : « oui, code la notation Kata et Chorégraphie r2 » ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») ; amendée le 2026-12-31 (§ 2, § 3, § 6, § 7 et § 8 : le Kata importé se note, [ADR-0125](0125-reglements-artistiques-generiques.md) § 6 ; demandée par l'utilisateur : « oui, code la notation Kata et Chorégraphie r2 » ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») ; amendée le 2026-12-31 (§ 2 : un fichier sans combattant ne donne pas `category_unknown` pour un Kata ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR ») ; amendée le 2027-01-01 (§ 3, § 5, § 6 et § 8 : saisie à la main et `.chore` rattaché à une prestation inscrite, [ADR-0127](0127-conduite-epreuve-artistique.md) § 4, amendements B5 et B6, lot C7 ; validée par l'utilisateur : « Valide tout ») ; amendée le 2027-01-01 (§ 2 et § 6 : fichier rattaché ; texte validé par l'utilisateur : « Valide »)
- **Date** : 2026-12-17
- **Tickets** : EA-04 #2307 (import) ; épique #2302 ; s'appuie sur [ADR-0027](0027-choregraphies-document-bibliotheque.md) (§ 1 et § 5, lecteur `.chore`), [ADR-0087](0087-escrime-artistique-domaine-profils.md), [ADR-0088](0088-escrime-artistique-journal-contrat.md), [ADR-0007](0007-format-evenement.md), [ADR-0021](0021-services-plateforme.md), [ADR-0022](0022-fonctions-du-poste-contrat.md)

## Contexte

Les clubs écrivent leurs chorégraphies dans l'Éditeur Chorégraphique ASL-FFE (viickel, GPL-3.0) et
l'échangent en `.chore` (XML UTF-8, racine `ProjetChoregraphique`, sans numéro de version, lecture
tolérante ; format documenté par l'auteur, qui a donné son accord pour que BPM s'en inspire).
Ressaisir titre, catégorie, nombre de phrases et durées à la table de marque est lent et source
d'erreurs. ADR-0027 (Proposée) prévoit une bibliothèque de chorégraphies et un lecteur `.chore` ;
la bibliothèque n'existe pas encore. Le fichier de cet éditeur ne porte **aucune** difficulté de phrase, aucun
score, et des durées en texte libre (`03m:45s`, `250s`) ; BPM peut y ajouter la difficulté en balise
`BpmDifficulte` (ADR-0125 § 9). _(Amendé le 2026-12-31 : remplace « Le fichier ne porte **aucune**
difficulté de phrase, aucun score, et des durées en texte libre (`03m:45s`, `250s`). »)_

## Décision

1. **Lecteur pur** `src/shared/domain/choreography/choreFile.ts` (ADR-0002, ADR-0027 § 1 et § 5) :
   texte → projet, sans DOM, Node, base ni expression régulière de nettoyage. Lecture tolérante
   comme l'éditeur : élément absent = défaut, inconnu ignoré, entier invalide = 0, booléen vrai pour
   `true`, `1`, `yes`, `oui`. Refus seulement d'un XML mal formé, d'une racine autre que
   `ProjetChoregraphique`, d'une déclaration de type de document (DTD, entités personnalisées : jamais
   étendues) et des fichiers hors limites (4 Mo, profondeur 32, 200 000 éléments).
2. **Catégorie** : celle de l'éditeur, dérivée du nombre de combattants (1 : kata, 2 : duel,
   3 et plus : bataille, ou ensemble si `IsMouvementEnsemble`). Duel, bataille et ensemble donnent
   la `category` de la prestation (ADR-0088) si le règlement de l'épreuve la porte ; absente du
   règlement, elle est laissée vide, avec l'avertissement `category_unknown`. _(Amendé le 2026-12-31 :
   remplace « Duel, bataille et ensemble donnent la `category` de la prestation (ADR-0088) »)_
   Sauf fichier rattaché à une prestation (`performanceId`) : la catégorie est gardée, sans avertissement `category_unknown`, même sans combattant _(Amendé le 2027-01-01 : ajout)_.
   Aucun combattant, hors Kata : prestation sans catégorie, avec
   l'avertissement `category_unknown`. _(Amendé le 2026-12-31 : remplace « Aucun combattant :
   prestation sans catégorie, avec l'avertissement `category_unknown`. » ; dans une épreuve de Kata ou
   pour un fichier `laserTechnical`, l'absence de combattant ne donne pas cet avertissement)_ Est un **Kata** le fichier de discipline `laserTechnical`, ou
   celui d'un seul combattant importé dans une épreuve de chorégraphie laser : prestation sans
   catégorie, ordre des formes et connexions déclarés gardés (§ 5), avertissement `kata_not_scored` :
   le règlement de l'épreuve ne note pas le Kata. Dans une épreuve de Kata, tout fichier donne une
   prestation sans catégorie et sans cet avertissement ; si ses cellules ne donnent pas chaque forme du
   règlement une seule fois, l'avertissement `forms_unusable` dit que ni l'ordre ni les connexions ne
   servent à la feuille du juge. _(Amendé le 2026-12-31 : remplace « avertissement `kata_not_scored`
   tant que BPM ne note pas le Kata (ADR-0125 § 6). »)_ Un seul combattant dans une épreuve classique ou
   de sabre laser artistique est un solo : sans catégorie, sans avertissement. _(Amendé le
   2026-12-31 : remplace « kata ou aucun combattant : prestation sans catégorie, avec
   avertissement. »)_
3. **Durées** : `Duree` et `DureeOposition` (orthographe historique) sont lues en secondes ou
   `mm:ss` ; vide, nulle ou illisible = non déclarée. Elles sont des **valeurs déclarées**, jamais un
   relevé : elles n'entrent dans aucun calcul ni aucune pénalité (ADR-0087 : seules des décisions
   validées modifient la note) ; elles s'affichent à côté des relevés des chronométreurs.
   _(Amendé le 2026-12-31 : ajout)_ La difficulté et le programme d'une phrase, l'ordre des formes et
   les connexions d'un Kata sont aussi des valeurs déclarées, sous la même règle. La difficulté
   déclarée s'affiche sur la feuille du juge, qui choisit la sienne : elle n'est jamais posée à sa
   place. L'ordre des formes range les cellules de la feuille, sans effet sur la note. Seule exception
   au « aucun calcul » : une connexion déclarée ouvre sa note, si le règlement note les connexions
   (ADR-0125 § 1) ; ses points restent ceux du juge. _(Amendé le 2027-01-01 : ajout,
   [ADR-0127](0127-conduite-epreuve-artistique.md) § 4)_ La saisie à la main est une valeur déclarée,
   sous la même règle. _(Amendé le 2026-12-31 : ajout)_ Une difficulté non écrite reste non déclarée : l'import ne la déduit pas.
4. **Aucune donnée personnelle dans le journal** (ADR-0007) : noms, prénoms, club et intrigue du
   fichier ne sont pas conservés. Les combattants ne servent qu'à retrouver les tireurs **déjà
   inscrits** dans l'épreuve par numéro de licence (espaces et casse ignorés) ; une licence inconnue
   est comptée, jamais devinée par le nom ni créée. Le journal reçoit les identifiants des tireurs
   retrouvés, des nombres, des codes de listes fermées et des booléens (§ 5). _(Amendé le 2026-12-31 :
   remplace « Le journal reçoit les identifiants des tireurs retrouvés et des nombres. »)_
5. **Événement** : `ArtisticPerformanceRegistered` porte en option `declared` (`durationMs`,
   `oppositionMs`, `phrases`, `fighters`) ; champ additif, `schemaVersion` reste 1 (ADR-0007) ;
   absent (journaux existants, prestation saisie à la main), il signifie : aucune valeur déclarée.
   _(Amendé le 2026-12-31 : ajout)_ `declared` porte aussi en option `phraseList` (par phrase d'armes :
   `difficulty` `simple`, `complex` ou `advanced`, `program` `technique` ou `free`, `null` si non
   écrit) et `cells` (par cellule : `form` `F1` à `F6` ou `null`, `connected` si une connexion la
   sépare de la suivante) ; 200 éléments au plus chacun, codes de listes fermées, aucun texte libre ;
   absents : le fichier n'en porte pas.
   Un seul événement de plus, `ArtisticChoreographyDeclared` ([ADR-0127](0127-conduite-epreuve-artistique.md)
   § 4) ; pas de migration. _(Amendé le 2027-01-01 : remplace « Pas de nouvel événement, pas de
   migration. »)_
6. **Contrat** (ADR-0008, ADR-0021, ADR-0022) : commande `importArtisticChoreography`
   (`competitionId`, `content` en base64, `title` optionnel — refusé avec `performanceId` (`invalid_input`) _(Amendé le 2027-01-01 : ajout)_, `dryRun`), outil MCP
   `import_artistic_choreography`, droit `competition:write` comme `registerArtisticPerformance`.
   Le contenu transite, jamais un chemin. Profil posé requis (`artistic_profile_not_set`) ; fichier
   illisible : `invalid_file` (catalogue existant). La commande rend le titre, la catégorie, les
   valeurs déclarées, les tireurs retrouvés et non retrouvés et des avertissements (`title_missing`,
   `category_unknown`, `kata_not_scored`, `forms_unusable`, `duration_missing`, `fighters_unmatched`,
   `fighters_truncated`) _(Amendé le 2026-12-31 : ajout de `forms_unusable`)_ _(Amendé le 2026-12-31 : remplace « `kata_unsupported` »)_. Une prestation par
   fichier, numéro de passage à la suite, ou, avec `performanceId`, mise à jour de cette prestation
   avant qu'elle commence _(Amendé le 2027-01-01 : ajout, [ADR-0127](0127-conduite-epreuve-artistique.md) § 4)_. _(Amendé le 2026-12-31 : ajout)_ Plusieurs fichiers : une
   commande par fichier, dans l'ordre choisi ; un fichier refusé n'annule pas les autres.
7. **Interface** : bouton d'import (un ou plusieurs fichiers choisis par `usePlatform()`, contenu
   envoyé au contrat ; pour plusieurs, un compte rendu par fichier) ; les durées déclarées s'affichent
   dans le panneau du chronométrage, la difficulté sur la feuille du juge, les formes d'un Kata sur la
   ligne de la prestation et sur la feuille du juge _(Amendé le 2026-12-31 : ajout de la feuille)_. Aucune règle dans l'écran. _(Amendé le 2026-12-31 : remplace « bouton
   d'import (fichier choisi par `usePlatform()`, contenu envoyé au contrat) ; les valeurs déclarées
   s'affichent dans le panneau du chronométrage. »)_
8. **Hors lot** : bibliothèque et écriture de `.chore` (ADR-0027), vocabulaire `OptionsMouvements.csv`,
   comparaison automatique déclaré / relevé. _(Amendé le 2027-01-01 : remplace « comparaison
   automatique déclaré / relevé, saisie à la main de l'ordre des formes et des connexions d'un
   Kata. »)_ _(Amendé le 2026-12-31 : remplace « notation du Kata, comparaison automatique déclaré /
   relevé. »)_ _(Amendé le 2026-12-31 : remplace
   « difficulté des phrases (saisie par le juge, absente du fichier), kata, import par lot de
   plusieurs fichiers, comparaison automatique déclaré / relevé. »)_

## Conséquences

- Aucune migration ; sauvegardes `.bpm` et journal existants inchangés.
- Coût : 1 opération, 1 champ d'événement optionnel (étendu par deux listes facultatives) _(Amendé le
  2026-12-31 : remplace « 1 champ d'événement optionnel »)_, un lecteur pur réutilisable par ADR-0027.
- Limite : le lecteur ne valide pas le schéma `chore.xsd` ; la lecture tolérante accepte des
  fichiers partiels, signalés par des avertissements plutôt que refusés.
- Risque accepté : le texte libre des durées peut échapper au format reconnu ; la durée reste alors
  non déclarée (avertissement `duration_missing`), la prestation est inscrite.

## Alternatives écartées

- **Conserver noms, club et intrigue** : donnée personnelle sans besoin d'épreuve, interdite par
  ADR-0007.
- **Créer les tireurs absents** : inscrit des personnes sans contrôle du DT ; l'inscription a son
  circuit (ADR-0022).
- **Deviner par le nom** : homonymes, erreurs d'inscription ; la licence est l'identifiant fédéral.
- **Reporter les durées déclarées dans la note ou la pénalité** : une durée annoncée n'est pas une
  durée mesurée (ADR-0087, ADR-0088).
- **Attendre la bibliothèque d'ADR-0027** : le lecteur est indépendant ; il y sera réutilisé.
