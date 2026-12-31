# ADR-0089 — Import d'un fichier `.chore` dans une prestation artistique (lecteur pur, valeurs déclarées, aucun nom conservé)

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « j'autorise la validation d'ADR », message du 2026-12-17 qui lance l'épique #2302 ; import demandé par le mainteneur : « Oui, je veux cet import. Traite ») ; amendée le 2026-12-31 (import Kata dans une épreuve Kata, difficulté proposée depuis le fichier, import de plusieurs fichiers ; à effet avec le lot S6, [ADR-0125](0125-reglements-artistiques-generiques.md), #3081 ; choix et validation délégués à l'agent par l'utilisateur, en session : « je t autorise de faire les choix a ma place . valide les ADR et PR […] »)
- **Date** : 2026-12-17
- **Tickets** : EA-04 #2307 (import) ; épique #2302 ; s'appuie sur [ADR-0027](0027-choregraphies-document-bibliotheque.md) (§ 1 et § 5, lecteur `.chore`), [ADR-0087](0087-escrime-artistique-domaine-profils.md), [ADR-0088](0088-escrime-artistique-journal-contrat.md), [ADR-0007](0007-format-evenement.md), [ADR-0021](0021-services-plateforme.md), [ADR-0022](0022-fonctions-du-poste-contrat.md)

## Contexte

Les clubs écrivent leurs chorégraphies dans l'Éditeur Chorégraphique ASL-FFE (viickel, GPL-3.0) et
l'échangent en `.chore` (XML UTF-8, racine `ProjetChoregraphique`, sans numéro de version, lecture
tolérante ; format documenté par l'auteur, qui a donné son accord pour que BPM s'en inspire).
Ressaisir titre, catégorie, nombre de phrases et durées à la table de marque est lent et source
d'erreurs. ADR-0027 (Proposée) prévoit une bibliothèque de chorégraphies et un lecteur `.chore` ;
la bibliothèque n'existe pas encore. Le fichier de l'éditeur ne porte **aucune** difficulté de phrase (BPM peut l'ajouter en balise `BpmDifficulte`), aucun score, et des durées en texte libre (`03m:45s`, `250s`). _(Amendé le 2026-12-31 : remplace « Le fichier ne porte **aucune** difficulté de phrase, aucun score, et des durées en texte libre (`03m:45s`, `250s`). »)_

## Décision

1. **Lecteur pur** `src/shared/domain/choreography/choreFile.ts` (ADR-0002, ADR-0027 § 1 et § 5) :
   texte → projet, sans DOM, Node, base ni expression régulière de nettoyage. Lecture tolérante
   comme l'éditeur : élément absent = défaut, inconnu ignoré, entier invalide = 0, booléen vrai pour
   `true`, `1`, `yes`, `oui`. Refus seulement d'un XML mal formé, d'une racine autre que
   `ProjetChoregraphique`, d'une déclaration de type de document (DTD, entités personnalisées : jamais
   étendues) et des fichiers hors limites (4 Mo, profondeur 32, 200 000 éléments).
2. **Catégorie** : celle de l'éditeur, dérivée du nombre de combattants (1 : kata, 2 : duel,
   3 et plus : bataille, ou ensemble si `IsMouvementEnsemble`). Duel, bataille et ensemble donnent
   la `category` de la prestation (ADR-0088) ; kata : prestation sans `category`, sans avertissement dans une épreuve à règlement Kata, avec avertissement dans les autres ; aucun combattant : prestation sans catégorie, avec avertissement. _(Amendé le 2026-12-31 : remplace « kata ou aucun combattant : prestation sans catégorie, avec avertissement. »)_
3. **Durées** : `Duree` et `DureeOposition` (orthographe historique) sont lues en secondes ou
   `mm:ss` ; vide, nulle ou illisible = non déclarée. Elles sont des **valeurs déclarées**, jamais un
   relevé : elles n'entrent dans aucun calcul ni aucune pénalité (ADR-0087 : seules des décisions
   validées modifient la note) ; elles s'affichent à côté des relevés des chronométreurs.
4. **Aucune donnée personnelle dans le journal** (ADR-0007) : noms, prénoms, club et intrigue du
   fichier ne sont pas conservés. Les combattants ne servent qu'à retrouver les tireurs **déjà
   inscrits** dans l'épreuve par numéro de licence (espaces et casse ignorés) ; une licence inconnue
   est comptée, jamais devinée par le nom ni créée. Le journal reçoit les identifiants des tireurs
   retrouvés et des nombres.
5. **Événement** : `ArtisticPerformanceRegistered` porte en option `declared` (`durationMs`,
   `oppositionMs`, `phrases`, `fighters`) ; champ additif, `schemaVersion` reste 1 (ADR-0007) ;
   absent (journaux existants, prestation saisie à la main), il signifie : aucune valeur déclarée.
   Pas de nouvel événement, pas de migration.
6. **Contrat** (ADR-0008, ADR-0021, ADR-0022) : commande `importArtisticChoreography`
   (`competitionId`, `content` en base64, `title` optionnel, `dryRun`), outil MCP
   `import_artistic_choreography`, droit `competition:write` comme `registerArtisticPerformance`.
   Le contenu transite, jamais un chemin. Profil posé requis (`artistic_profile_not_set`) ; fichier
   illisible : `invalid_file` (catalogue existant). La commande rend le titre, la catégorie, les
   valeurs déclarées, les tireurs retrouvés et non retrouvés et des avertissements (`title_missing`,
   `category_unknown`, `kata_unsupported` (fichier kata hors d'une épreuve Kata), `duration_missing`, _(Amendé le 2026-12-31 : remplace « `kata_unsupported`, `duration_missing`, »)_ `fighters_unmatched`,
   `fighters_truncated`). Une prestation par fichier, numéro de passage à la suite ; plusieurs fichiers choisis = une commande par fichier, chacune acceptée ou refusée seule. La difficulté lue ou calculée est rendue comme **proposition**, jamais retenue ni journalisée sans confirmation. _(Amendé le 2026-12-31 : remplace « Une prestation par fichier, numéro de passage à la suite. »)_
7. **Interface** : bouton d'import (un ou plusieurs fichiers choisis par `usePlatform()`, contenu envoyé au contrat) _(Amendé le 2026-12-31 : remplace « bouton d'import (fichier choisi par `usePlatform()`, contenu envoyé au contrat) »)_ ;
   les valeurs déclarées s'affichent dans le panneau du chronométrage. Aucune règle dans l'écran.
8. **Hors lot** : bibliothèque et écriture de `.chore` (ADR-0027), vocabulaire `OptionsMouvements.csv`, comparaison automatique déclaré / relevé. _(Amendé le 2026-12-31 : remplace « vocabulaire `OptionsMouvements.csv`, difficulté des phrases (saisie par le juge, absente du fichier), kata, import par lot de plusieurs fichiers, comparaison automatique déclaré / relevé. »)_

## Conséquences

- Aucune migration ; sauvegardes `.bpm` et journal existants inchangés.
- Coût : 1 opération, 1 champ d'événement optionnel, un lecteur pur réutilisable par ADR-0027.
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
