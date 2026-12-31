# ADR-0027 — Une chorégraphie est un document versionné de la bibliothèque du poste, compatible `.chore`

- **Statut** : Acceptée (2026-12-24, validée par le mainteneur en session : « Accepter + amender », « Fais les choix pour moi ») ; amendée le même jour (numéro de migration, épreuve artistique livrée par d'autres ADR ; vocabulaire du club : table, trois opérations, sauvegarde — choix délégué par le mainteneur en session, « Continue fais tes choix ») ; amendée le 2026-12-26 (gestes composés par le club, validé par le mainteneur en session : « Oui pour les club » ; à effet avec le lot de #3033 qui le livre) ; amendée le 2026-12-26 (outil sans club ni compétition et vocabulaire du poste, validé par le mainteneur en session, texte des gestes et de l'outil confirmé : « oui, je valide les deux points, pousse et réactive l'auto-merge » ; à effet avec le lot de #3033 qui le livre) ; amendée le 2026-12-26 (modèle FFE d'escrime artistique : vocabulaire et feuille remise au jury, choisi par le mainteneur en session : « Tout ») ; amendée le 2026-12-30 (classeur `.xlsx` au modèle FFE en import et export, trois champs de mouvement, validé par le mainteneur en session : « Valide », gabarit : « Ton fichier en gabarit », quatre tireurs et plus : « Étendre les colonnes ») ; amendée le 2026-12-31 (§ 1 : difficulté, programme et forme facultatifs sur une séquence ; à effet avec le lot S6, [ADR-0125](0125-reglements-artistiques-generiques.md), #3081 ; choix et validation délégués à l'agent par l'utilisateur, en session : « je t autorise de faire les choix a ma place . valide les ADR et PR […] »)
- **Date** : 2026-11-23
- **Tickets** : #2164 (éditeur de chorégraphies, escrime artistique et sabre laser)

## Contexte

Les épreuves chorégraphiées n'ont aucun outil qui relie l'écriture, le règlement et le jury :

- **Escrime artistique** ([règlement national M17 CFEA26][cfea]) : phrases d'armes faites de
  passes (action / réaction), difficulté par phrase (×1 / ×1,1 / ×1,2), temps de combat
  minimum, structure de la chorégraphie remise au jury **en fichier Excel libre**.
- **Sabre laser, épreuve technique** : partition papier de 6 cellules (une forme imposée
  chacune) reliées par des connexions libres ; notation par passe.
- **Éditeur Chorégraphique ASL-FFE** ([viickel][viickel], PyQt6, GPL-3.0) : utilisé par les
  clubs ASL. Modèle à trois niveaux : phrase d'armes → action (un instant T) → mouvement de
  chaque combattant (main droite, main gauche, zone, cible, déplacement, commentaire). Fichier
  `.chore` en XML, rétrocompatible avec sa V1 VB.NET. Vocabulaire dans `OptionsMouvements.csv`.
  Ni action imposée, ni difficulté, ni temps, ni lien avec la compétition.

Une chorégraphie s'écrit en club, des semaines avant l'épreuve, se modifie en entier (on
déplace des phrases, on réordonne des actions) et s'échange par fichier. Aucune requête n'a
besoin de chercher une action précise dans la base.

[cfea]: https://www.ffescrime.fr/wp-content/uploads/2026/02/REGLEMENT-NATIONAL-M17_-CFEA26.pdf
[viickel]: https://github.com/viickel/Editeur-Chor-graphique-ASL-FFE

## Décision

1. **Modèle pur** dans `src/shared/domain/choreography/` ([ADR-0002](0002-couches-et-dependances.md)).
   Il reprend les trois niveaux du `.chore` et ajoute ce qui manque :
   - séquence typée : `phrase` | `cell` (forme imposée) | `connection` | `stage` (jeu) | `salute` ;
   - sur chaque mouvement : rôle dans la passe (`action` / `reaction`), niveau de la technique
     (`simple` / `compound` / `advanced`), référence d'imposé (forme, brique, passe) ;
   - sur chaque mouvement, facultatifs : offensive (`attack` / `feint`), position de parade (1 à 9)
     et sa hauteur (`high` / `low`) _(Amendé le 2026-12-30 : ajout)_ ;
   - temps facultatifs par séquence (début, fin, pause) ;
   - par séquence, facultatifs : difficulté, programme (`technique` / `free`) et, pour une séquence `cell`, forme imposée ; écrits en `BpmDifficulte`, `BpmProgramme`, `BpmForme` (§ 5) _(Amendé le 2026-12-31 : ajout, [ADR-0125](0125-reglements-artistiques-generiques.md))_ ;
   - discipline (`artistic`, `laserTechnical`, `laserChoreography`), format (solo, duel,
     ensemble, bataille ; catégorie déduite du nombre de combattants, règle du `.chore`).
2. **Document versionné** : le modèle est validé par un schéma zod du contrat
   (`ChoreographySchema`, `schemaVersion: 1`). Ajouter un champ optionnel ne change pas de
   version ; une version ancienne se lit telle quelle ([ADR-0025](0025-plan-de-salle-epreuve.md),
   même principe).
3. **Stockage** : table `choreographies` (prochaine migration libre au moment du lot de stockage
   _(Amendé le 2026-12-24 : remplace « migration 51 », prise par le Mode Club)_) — `id`, `club_id` (nullable, lien
   Mode Club), `title`, `discipline`, `document` (JSON texte), `revision`, `created_at`,
   `updated_at`. Une ligne par chorégraphie ; pas de tables par phrase, action ou mouvement.
   Le vocabulaire du club a sa propre table, `choreography_vocabularies` (`club_id` clé, `document`
   JSON texte, `revision`, `updated_at`) : une ligne par club, liste de termes (technique,
   déplacement ou zone), chacun avec un niveau par défaut facultatif (techniques seulement) et un
   geste facultatif (techniques et déplacements, [ADR-0123](0123-choregraphie-simulee-grammaire-gestes.md)).
   _(Amendé le 2026-12-24 : ajout)_ _(Amendé le 2026-12-26 : remplace « chacun avec un niveau par
   défaut facultatif (techniques seulement). » ; le geste est à effet avec le lot de #3033 qui le
   livre)_
   Hors club, le poste a son propre vocabulaire : même table, clé
   vide, sans migration. _(Amendé le 2026-12-26 : ajout ; à effet avec le lot de #3033 qui le livre)_
4. **Opérations du contrat** ([ADR-0008](0008-nommage-contrat.md)), droits `club:read` /
   `club:write`, fonctions du poste sans journal ([ADR-0022](0022-fonctions-du-poste-contrat.md)) :
   `listChoreographies`, `getChoreography`, `createChoreography`, `updateChoreography`
   (document entier, `expectedRevision`, [ADR-0006](0006-expected-revision.md)),
   `deleteChoreography`, `importChoreography`, `exportChoreography`.
   Vocabulaire du club : `getChoreographyVocabulary`, `updateChoreographyVocabulary` (liste
   entière, `expectedRevision`), `importChoreographyVocabulary` (`OptionsMouvements.csv` en
   contenu, ajoute les termes absents). Catalogue du club entier : écriture refusée à un compte
   limité à des armes. _(Amendé le 2026-12-24 : ajout)_ Les trois opérations de vocabulaire
   acceptent l'absence de club (`clubId` nul) : vocabulaire du poste. _(Amendé le 2026-12-26 :
   ajout ; à effet avec le lot de #3033 qui le livre)_
   Le moteur valide le document à chaque écriture (même règle que la formule,
   [ADR-0012](0012-formule-domaine.md)).
5. **Échanges, en contenu et jamais en chemin** ([ADR-0021](0021-services-plateforme.md)) :
   - `.chore` (XML V1/V2) en lecture et en écriture. Lecteur et écrivain purs dans le domaine
     (texte ↔ document, sans DOM ni Node), échappement par fonction, jamais par expression
     régulière de nettoyage. Les champs propres à BPM sont écrits dans des balises que
     l'éditeur viickel ignore ; un aller-retour par lui les perd, sans casser le fichier ;
   - `.bpchoreo` : le document JSON tel quel ;
   - `.xlsx` au modèle FFE « Rédaction des combats » 1.0e, en lecture et en écriture, escrime
     artistique : une feuille par phrase, une ligne par action. L'écriture remplit le classeur FFE
     pris comme gabarit (métadonnées d'auteur retirées) ; au-delà de trois tireurs, le bloc de
     colonnes du troisième est répété. Le format ne porte que offensive, action, cible, défensive,
     position, hauteur et action de jambe : noms en « Nom, Prénom », tout le reste est perdu
     _(Amendé le 2026-12-30 : ajout)_ ;
   - `OptionsMouvements.csv` : importé comme vocabulaire du club ou, hors club, du poste
     _(Amendé le 2026-12-26 : remplace « importé comme vocabulaire du club. » ; à effet avec le lot
     de #3033 qui le livre)_.
6. **Vocabulaire** : le mouvement garde son texte libre. La bibliothèque (vocabulaire par
   défaut selon la discipline : ASL, repris du CSV viickel avec attribution, en sabre laser ;
   modèle FFE en escrime artistique _(Amendé le 2026-12-26 : remplace « vocabulaire ASL par défaut,
   repris du CSV viickel avec attribution »)_, plus le vocabulaire du club ou, hors club, celui du poste) ne fait que
   proposer, porter le niveau par défaut de chaque technique et, pour le vocabulaire du club ou du poste, le geste d'un terme
   ([ADR-0123](0123-choregraphie-simulee-grammaire-gestes.md)). _(Amendé le 2026-12-26 : remplace
   « proposer et porter le niveau par défaut de chaque technique. », et ajoute le vocabulaire du
   poste ; le geste est à effet avec le
   lot de #3033 qui le livre)_
   _(Amendé le 2026-12-26 : ajout)_ En escrime artistique, les listes proposées sont celles du
   modèle FFE « Rédaction des combats en escrime artistique » (actions offensives et défensives,
   cibles, actions de jambe), et le PDF suit ce modèle : par phrase, une ligne par action et, pour
   chaque combattant, Offensive, Cible, Défensive, Action de jambe, avec le sens de l'action à
   deux, et une vignette vue de dessus. La page de garde reprend la fiche technique de performance
   (règlement M17, § 5.12) ; ce que le document ne porte pas reste à remplir à la main.
7. **Contrôles réglementaires** : fonctions pures par discipline et par saison
   (`choreography/rules/`), qui rendent des **avertissements** (difficulté, passes, temps,
   répartition des armes, cellules). Ils n'empêchent jamais d'enregistrer.

## Conséquences

- Deux migrations : bibliothèque, puis vocabulaire du club
  _(Amendé le 2026-12-24 : remplace « Une migration (51) »)_. L'archive `.bpclub` (sauvegarde du club) doit inclure ses chorégraphies
  et son vocabulaire _(Amendé le 2026-12-24 : ajout)_.
- Une chorégraphie n'est **pas** une donnée d'épreuve : pas de journal, pas de serveur distant,
  pas d'outil MCP d'écriture tant que les droits du poste ne sont pas servis.
- **Hors périmètre** : l'épreuve « performance » (feuille de juge, chrono, notes, classement),
  traitée par les ADR [0087](0087-escrime-artistique-domaine-profils.md) à
  [0093](0093-escrime-artistique-affichage-public.md),
  [0097](0097-escrime-artistique-comptes-juges.md) et
  [0098](0098-escrime-artistique-saisie-distante-juges.md). La référence d'une prestation à une
  révision figée d'un document de la bibliothèque (ADR-0087) reste à livrer.
  _(Amendé le 2026-12-24 : remplace « Hors périmètre, ADR à venir : l'épreuve « performance »
  (engagement d'une chorégraphie, copie figée à la clôture, feuille de juge sur tablette, chrono du
  temps de combat, notes et classement). Elle touchera le journal (événements) et le transport
  réseau. »)_
- Le règlement change chaque saison : les contrôles sont datés, pas codés dans l'écran.
- Reprise du vocabulaire viickel : GPL-3.0 des deux côtés, attribution dans le fichier source.

## Alternatives écartées

- **Tables normalisées** (phrases, actions, mouvements) — l'édition réécrit tout le document,
  aucune requête ne porte sur une action, et le format d'échange redevient un document ;
  quatre tables et leurs jointures sans gain.
- **Colonne JSON sur l'épreuve** (comme `arena_plan`) — la chorégraphie existe avant
  l'épreuve et sert à plusieurs ; elle appartient au club, pas à une épreuve.
- **Format `.chore` seul, sans document BPM** — il ne porte ni imposé, ni difficulté, ni temps, hors des balises `Bpm…` que l'éditeur ignore et perd (§ 5) ; étendre ses propres balises sans accord de son auteur casserait la compatibilité dans l'autre sens. _(Amendé le 2026-12-31 : remplace « il ne porte ni imposé, ni difficulté, ni temps ; l'étendre sans accord de son auteur casserait la compatibilité dans l'autre sens. »)_
- **Intégrer l'éditeur viickel tel quel** (Python, Qt) — autre pile, pas de contrat, pas de
  tablettes ; on reprend son modèle et son format, pas son code.
- **Contrôles bloquants** — une chorégraphie en cours d'écriture est toujours hors règlement.
