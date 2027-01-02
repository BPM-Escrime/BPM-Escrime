# ADR-0127 — Conduite d'une épreuve artistique : onglets, participants, ordres de passage, jury, vote, départage

- **Statut** : Acceptée (2027-01-01), lot C1 livré ; texte validé par l'utilisateur : « Valide tout », réponse à la question « ADR-0127 […] Tu valides ? » : ADR-0127, ADR-0125 § 11 et B1 à B11 acceptés, B12 reporté, B13 à B20 refusés ; amendée le 2027-01-01 (§ Lots : C1 à C3 ne se limitent pas à l'interface, la règle « peut-on corriger » vit dans le domaine ; texte avant/après validé par l'utilisateur : « Valide ») ; amendée le 2027-01-01 (§ 3 : titre d'un solo, lot C2 livré ; texte avant/après validé par l'utilisateur : « Valide ») ; lot C3 livré ; amendée le 2027-01-01 (§ 10 : mesure sur la page `/jury/` ; texte avant/après validé par l'utilisateur : « Amender : /jury/ seul ») ; lot C4 livré ; amendée le 2027-01-01 (§ 12 : un départage reste corrigeable avant publication ; texte avant/après validé par l'utilisateur : « Valide ») ; lot C5 livré ; amendée le 2027-01-01 (§ 5 : droit, aucune prestation prévue, numéros égaux ; texte validé par l'utilisateur : « Valide les trois ») ; lot C6 livré ; amendée le 2027-01-01 (§ 10 : signalements rendus ; texte avant/après validé par l'utilisateur : « Valide ») ; lot C7 livré ; amendée le 2027-01-01 (§ 4 : cinq précisions sur la déclaration ; texte validé par l'utilisateur : « Valide les cinq ») ; lot C8 livré ; amendée le 2027-01-01 (§ 8 : liens juge → arbitre et lecture de `referees` ; texte validé par l'utilisateur : « Valide tout ») ; lot C9 livré ; amendée le 2027-01-01 (§ 11 : rejet, réouverture, président qui ne note pas, code de refus ; validée par l'utilisateur : « Valide les cinq ») ; amendée le 2027-01-01 (§ 11 : décompte après sa propre voix ; validée par l'utilisateur : « Après sa voix ») ; amendée le 2027-01-01 (§ 11 : voix avant d'accepter ; décompte masqué après un vote clos sans sa voix ; validée par l'utilisateur : « Valide ») ; amendée le 2027-01-01 (§ 11 : le poste local voit toujours le décompte ; validée par l'utilisateur : « Valide ») ; lot C10 livré ; amendée le 2027-01-01 (§ 6 : ordre entre programmes, un passage à la fois, prestation menée en entier, état entre les passages, ordre sans `program`, refus ; validée par l'utilisateur : « Valide les neuf ») ; lot C11 livré ; amendée le 2027-01-02 (Contexte : suite de #3081 publiée depuis, [ADR-0128](0128-exports-ecran-public-artistique.md), amendement D9, lot E2 ; validée par l'utilisateur : « Valide tout », ADR-0128, D0 à D9) ; amendée le 2027-01-02 (§ 14 : formats, liste des tireurs et `.bpm`, [ADR-0128](0128-exports-ecran-public-artistique.md) § 3, amendement D1, lot E4 ; validée par l'utilisateur : « Valide tout », ADR-0128, D0 à D9)
- **Date** : 2027-01-01
- **Tickets** : #3081 (hors socle) ; épique #2302 ; suite de [ADR-0125](0125-reglements-artistiques-generiques.md) § 11 ; s'appuie sur [ADR-0087](0087-escrime-artistique-domaine-profils.md) à [ADR-0093](0093-escrime-artistique-affichage-public.md), [ADR-0097](0097-escrime-artistique-comptes-juges.md), [ADR-0098](0098-escrime-artistique-saisie-distante-juges.md)

## Contexte

ADR-0125 § 11 (amendé avec cette ADR) renvoie ici tout ce qui n'est pas le règlement. Le corps de #3081 décrit les onglets,
la création et les participants (§ 4.1 à 4.3) et trace le flux du jour J (§ 2.4). La suite annoncée
« dans le commentaire ci-dessous » n'était pas publiée à la rédaction ; elle l'est depuis, en commentaire
de #3081 : § 4.8 et § 7 traités par l'[ADR-0128](0128-exports-ecran-public-artistique.md) _(Amendé le 2027-01-02 : remplace
« n'a jamais été publiée »)_. Ordres de passage, appairage, conduite et
tablettes sont donc **conçus ici**, sans texte de l'auteur, à partir du § 2.

Déjà livré, non redécidé :

| Sujet        | État du code                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| Création     | Règlement choisi à la création (`NewCompetitionModal.tsx:434`), puis `setArtisticProfile` (`useCompetitionTabs.ts:113`) |
| Conduite     | 12 états, une étape à la fois (`artisticState.ts:92`) ; chronométreurs multiples, horloge du moteur (ADR-0088)          |
| Appairage    | Un code par juge, 10 signes (`juryAccess.ts:34`), QR de l'adresse seule ; ou compte lié (ADR-0097)                      |
| Tablettes    | Feuille du juge, Kata compris ; le président tranche les incidents (`ArtisticJudgeView.tsx:144`)                        |
| Corrections  | Bulletin versionné, réouverture motivée d'une prestation validée (ADR-0090 § 7)                                         |
| Écran public | En cours, suivante, résultats publiés ; jamais de note provisoire (`publicView.ts:48`)                                  |
| Exports      | CSV, CSV détaillé, JSON, quatre feuilles PDF (ADR-0091, 0092)                                                           |

Ce qui manque :

- L'écran est une page empilée (`ArtisticView.tsx`), sans les tireurs de l'épreuve : il inscrit toujours
  une prestation sans participant (`ArtisticView.tsx:240`).
- L'ordre de passage ne se change plus après l'inscription ; une épreuve à deux programmes n'a qu'un
  ordre et qu'un état par prestation.
- Un juge sur tablette a le droit de signaler un carton (ADR-0098 § 4) mais aucun bouton pour le faire :
  le catalogue des motifs ne sort que de `getArtisticDeliberation`, réservée au président.
- Une égalité dit « au jury de trancher » (`juryRequired`) sans moyen d'enregistrer son choix.

## Décision

**Entrée en vigueur** : chaque point de cette décision prend effet avec la PR du lot qui le livre
(§ Lots), preuve de code comprise. D'ici là il n'est pas en vigueur : le comportement actuel reste.

On garde le journal comme seul stockage : **aucune migration** dans cette ADR. B1 à B11 sont acceptés ;
chacun s'écrit à sa place dans la PR du lot qui le livre, et la phrase en vigueur s'applique jusque-là.
Un point marqué **(suspendu : Bn)** attend ce lot ; B12 est reporté : son point reste non décidé. Tout
événement ou opération nouveau est aussi un ajout daté à ADR-0088 (B1).

1. **Onglets.** On découpe l'écran du poste en sept onglets, dans l'ordre de #3081 § 4.1 :
   Compétition, Participants, Ordres de passage, Appairage, Conduite, Résultats, Journal. Pas d'onglet
   Exports : fichiers et feuilles restent près du classement (ADR-0091 § 7, ADR-0092 § 6), dans Résultats.
   - On réutilise l'étape `PhaseStep` (`competition/PhaseStep.tsx`) et le registre des phases
     (`phaseRegistry.ts`) dans une barre propre, `ArtisticNav` : les étapes sportives (poules, tableau,
     formule) n'y entrent pas. `ArtisticGate` ne change pas.
   - Ordres de passage s'ouvre dès une prestation inscrite, Conduite aussi ; les autres onglets sont
     toujours ouverts. Un onglet fermé dit pourquoi.
   - Journal lit `getCompetitionEvents`, événements artistiques seulement, lecture seule, avec les noms
     résolus à l'affichage. Les notes y suivent ADR-0097 § 3.
2. **Création.** Le nombre de juges choisi à la création compose le jury (`J1`…`Jn`) par
   `composeArtisticJury`, après `setArtisticProfile` ; l'option « le président note aussi » dit si le
   président est dans `judgeIds`. Le règlement ne se change qu'avant la première prestation (ADR-0088).
   Niveau (régional, national) et catégorie d'épreuve ne sont pas enregistrés : la taille du jury est un
   repère hors calcul (ADR-0125 § 3) et la catégorie est celle de chaque prestation.
3. **Participants.** On inscrit les tireurs par les opérations existantes (`registerFencers`,
   `updateFencerDetails`, `listFencers`) et les lecteurs d'import existants (`ImportModal`), puis les
   prestations avec leurs `fencerIds`.
   - Kata et solo : une action inscrit une prestation par tireur coché. Son titre est « Kata » (Kata) ou
     « Solo » (solo, dans la langue du poste) et son numéro, jamais un nom (ADR-0088) _(Amendé le
     2027-01-01 : remplace « Son titre est « Kata » et son numéro, jamais un nom (ADR-0088) »)_ ; l'écran du poste affiche le nom à côté.
   - Une équipe est une prestation : son titre est le nom de l'équipe. On n'ouvre pas les tables
     `teams`, réservées aux épreuves par équipes (ADR-0024).
   - Un effectif hors des bornes de la catégorie est un avertissement, pas un refus
     (`category_limits`, ADR-0125 § 3).
   - Forfait et abandon : `withdrawn` ; exclusion : `excluded` ; erreur d'inscription : `cancelled`. Une
     prestation ne se supprime pas du journal.
   - Capitaine, assistants et figurants ne sont pas enregistrés ; les tireurs absents ne sont pas
     créés depuis un fichier (B16, B17 : refusé).
4. **Déclaration.** _(Amendé le 2027-01-01 : remplace « Déclaration (suspendu : B5, B6). » ; B5 et B6 écrits avec le lot C7.)_ Commande `declareArtisticChoreography` `{ performanceId,
declared, fencerIds? }`, événement `ArtisticChoreographyDeclared` de même charge (`fencerIds` : tireurs de l'épreuve, sinon
   `fencer_not_found` _(Amendé le 2027-01-01 : ajout)_) : remplace en
   entier les valeurs déclarées (phrases, difficultés, programmes, ordre des formes, connexions).
   - `importArtisticChoreography` reçoit `performanceId` facultatif : le fichier met alors à jour cette
     prestation par le même événement, tireurs retrouvés par licence compris. Absent : inscription,
     comme aujourd'hui. `fencerIds` absent de l'événement : participants inchangés. Les tireurs retrouvés par
     licence remplacent les participants ; aucun retrouvé, participants inchangés. Fichier rattaché :
     titre, catégorie et numéro de la prestation sont gardés _(Amendé le 2027-01-01 : ajout)_.
   - Refusé dès `running` ou au premier bulletin, ou une fois la prestation sortie _(Amendé le 2027-01-01 : ajout)_
     (`artistic_elements_locked`, message élargi) : une connexion ouvre
     une note, la feuille ne change pas sous la main du juge.
   - `unregisterFencers` refuse un tireur d'une prestation non sortie (`fencer_in_performance`) _(Amendé le 2027-01-01 : ajout)_.
5. **Ordre de passage.** Commandes `setArtisticRunningOrder` `{ performanceIds }` et
   `drawArtisticRunningOrder` (`competition:write`) _(Amendé le 2027-01-01 : ajout)_ ; un seul événement, `ArtisticRunningOrderSet { performanceIds }`.
   - La liste nomme chaque prestation `planned`, une fois et elle seule, sinon `artistic_order_invalid` (nouveau code, ADR-0009). Sans prestation `planned`, les deux commandes
     sont refusées (`artistic_order_invalid`) _(Amendé le 2027-01-01 : ajout)_. Ces
     prestations se partagent, dans l'ordre de la liste, les numéros qu'elles occupaient : une
     prestation appelée garde le sien. À numéro égal, l'ordre de la liste départage _(Amendé le
     2027-01-01 : ajout)_.
   - Le tirage est fait par le moteur, hasard injecté (ADR-0002) ; le journal garde l'ordre obtenu, le
     rejeu ne retire jamais.
6. **Passages** _(Amendé le 2027-01-01 : remplace « Passages (suspendu : B2, B3, B4) » ; B2, B3 et B4 écrits avec le lot C10.)_**.** Dans un règlement à deux programmes, un **passage** est le
   couple (prestation, programme). Commande `changeArtisticPassageStatus`, événement
   `ArtisticPassageStatusChanged { performanceId, program, status }`, états `called`, `running`,
   `interrupted`, `finished`.
   - Sans cet événement, l'état de la prestation vaut pour ses deux programmes (journaux existants).
   - Dès le premier, les états de `called` à `finished` de la prestation s'en déduisent :
     `called` à l'appel du premier passage, `running` ensuite, y compris entre ses passages et quand
     un passage est interrompu _(Amendé le 2027-01-01 : remplace « `running` ensuite, »)_, `finished`
     quand les deux sont finis.
     `changeArtisticPerformanceStatus` ne garde alors que la suite et les sorties.
   - _(Amendé le 2027-01-01 : ajout)_ Un seul passage à la fois par prestation. Une prestation
     appelée en entier, par `changeArtisticPerformanceStatus`, reste menée en entier. Sinon
     `artistic_status_refused`.
   - _(Amendé le 2027-01-01 : ajout)_ Programme hors du règlement, ou règlement à un seul programme :
     `artistic_program_invalid`.
   - _(Amendé le 2027-01-01 : ajout)_ Tous les passages du premier programme précèdent ceux du second.
   - `ArtisticRunningOrderSet` porte en option `program` : ordre de ce programme, prestations dont ce
     passage n'est pas appelé. Absent : ordre de la prestation, qui vaut pour les deux.
     _(Amendé le 2027-01-01 : ajout)_ L'ordre d'un programme nomme chaque prestation dont ce passage
     n'est pas appelé, et elle seule ; sinon `artistic_order_invalid`. Un ordre sans `program` posé
     après un ordre propre à un programme vaut pour les deux.
   - Écran public et feuille du juge suivent le passage en cours, pas la prestation.
7. **Conduite.** L'onglet réunit la prestation en cours, l'étape suivante (`nextStatus`), le
   chronométrage, les bulletins reçus et clos, la délibération. Aucun raccourci ne saute une étape.
   On ne pilote pas la phrase courante depuis la table : chaque juge avance à son rythme
   (`nextPhraseToMark`), et une phrase imposée écrirait au journal un fait qui ne change aucune note.
   _Chronométrage par passage_ (Kata, classique) **(suspendu : B12)** : `program` facultatif sur les trois événements
   de temps ; absent : programme `single`.
8. **Jury nommé et présence.** `composeArtisticJury` reçoit `referees` (juge → arbitre inscrit à
   l'épreuve), `ArtisticJuryComposed` porte en option `refereeIds` ; absent : juge sans nom. Le nom est
   résolu par l'écran du poste seul : ni journal, ni tablette, ni public.
   `getArtisticJuryAccessStatus` rend en plus `connectedJudgeIds`, lu des sockets ouverts, jamais
   journalisé. _(Amendé le 2027-01-01 : ajout)_ Un arbitre par juge, un juge par arbitre ; doublon :
   `artistic_jury_link_invalid` ; juge hors jury : `artistic_judge_not_in_jury`. `getArtisticState` rend
   `referees` au poste local seul.
   - Président qui ne note pas _(Amendé le 2027-01-01 : remplace « Président qui ne note pas (suspendu : B7) » ; B7 écrit avec le lot C8.)_ : il reçoit un code, sans feuille de notes ; il ne
     compte pas dans le seuil. _(Amendé le 2027-01-01 : ajout)_ Il n'est pas lié à un arbitre.
9. **Appairage.** On garde le code de 10 signes et le QR de l'adresse seule (B13, B14 : refusé). Le code s'affiche en deux groupes de cinq : la saisie ignore déjà espaces et tirets
   (`juryAccess.ts:62`).
10. **Tablette du juge.** Sur la page `/jury/`, à 768 × 1024, la feuille d'une phrase ou d'une cellule tient sans défilement. _(Amendé le 2027-01-01 : remplace « À 768 × 1024, la feuille d'une phrase ou d'une cellule tient sans défilement. »)_
    Hors ligne, rien n'est gardé (B15 : refusé).
    - Le juge signale un carton depuis sa feuille, par `reportArtisticPenalty`. Le barème d'un profil
      (`listArtisticProfiles`, `profile.definition`) porte en plus ses motifs (`reasons`) ;
      `getArtisticBallot` rend les signalements non retirés de ce juge pour ce programme
      (`reports`), pour les retirer _(Amendé le 2027-01-01 : remplace « `getArtisticBallot` rend les
      signalements de ce juge (`reports`), pour les retirer. »)_.
11. **Vote collégial** _(Amendé le 2027-01-01 : remplace « Vote collégial (suspendu : B8, B9, B10) » ; B8, B9 et B10 écrits avec le lot C9.)_**.** Un vote sert à recueillir l'avis des juges sur un
    **incident** ; il ne crée pas une seconde voie de pénalité.
    - `openArtisticVote` `{ performanceId, program, phraseId, reason }` (Direction, ou président du jury
      par code), événement `ArtisticVoteOpened`. L'incident existe alors, même sans signalement. Un vote
      ne s'ouvre pas sur un incident accepté : on le rejette d'abord (`artistic_vote_refused`, aussi sans vote ouvert pour une voix _(Amendé le 2027-01-01 : ajout)_).
      Rouvrir un vote efface les voix, et le rejet s'il y en a un : l'incident est de nouveau à décider
      _(Amendé le 2027-01-01 : remplace « Rouvrir un vote efface les voix. »)_. Un président qui ne note pas ouvre un
      vote et en voit le décompte, mais ne vote pas _(Amendé le 2027-01-01 : ajout)_.
    - `castArtisticVote` `{ performanceId, incidentId, judgeId, choice }` (`for`, `against`, `abstain`),
      événement `ArtisticVoteCast`. La dernière voix d'un juge remplace la précédente et prime sur son
      signalement.
    - Le seuil (ADR-0090 § 3) compte les juges qui ont signalé ou voté pour. Abstention, voix contre et
      juge muet ne comptent pas pour.
    - `decideArtisticIncident` clôt le vote : l'accepter exige toujours le seuil, le rejeter vaut
      annulation : les voix sont effacées, l'incident reste rejeté _(Amendé le 2027-01-01 : remplace « le rejeter vaut
      annulation. »)_. Pas de commande de clôture. Plus de voix après la décision.
    - Un juge ne voit que sa voix ; le président et la Direction voient le décompte ; un président
      qui note, ou un compte de la Direction lié à un juge, ne le voit qu'après sa propre voix
      _(Amendé le 2027-01-01 : remplace « le président et la Direction voient le décompte. »)_. Le poste local voit toujours le décompte, même quand il
      déclare regarder comme un juge _(Amendé le 2027-01-01 : ajout)_. Un juge connecté donne sa voix avant
      d'accepter l'incident ; pour un vote clos sans sa voix, le décompte lui reste masqué, même après
      la décision _(Amendé le 2027-01-01 : ajout)_.
12. **Départage.** Commande `decideArtisticTie` `{ performanceIds, authorityId }`
    (`competition:write`), événement `ArtisticTieDecided`, ordre voulu par le jury.
    - La liste est exactement un groupe que la cascade du règlement laisse ex aequo (`juryRequired` avant toute décision), de prestations validées, aucune publiée _(Amendé le 2027-01-01 : remplace « La liste est exactement un groupe d'ex aequo `juryRequired` de prestations validées, aucune publiée »)_ ;
      sinon `artistic_tie_invalid` (nouveau code). Une décision remplace toute décision qui partage une prestation.
    - Le calcul l'applique après la cascade du règlement, et seulement si toutes les prestations encore
      à égalité y figurent : une note corrigée ou un nouvel ex aequo la rend sans effet, sans erreur. Motif
      `jury`, prévu par `TIE_REASONS` ; `juryRequired` retombe à faux.
13. **Corrections.** Rien de nouveau : réouverture motivée, bulletin corrigé (nouvelle version), nouvelle
    clôture. L'onglet Résultats enchaîne ces gestes. Pas de `CORRECT_SCORE` (ADR-0008). Une prestation publiée
    ne se rouvre pas (B20 : refusé) : on publie après le délai de réclamation.
14. **Exports.** L'onglet Résultats garde fichiers et feuilles existants près du classement. L'ADR-0128 y
    ajoute ses formats, la liste des tireurs et le `.bpm`. _(Amendé le 2027-01-02 : ajout, [ADR-0128](0128-exports-ecran-public-artistique.md) § 3)_ Une feuille `ballot` s'ajoute :
    bulletin d'un juge, phrase par phrase ou cellule par cellule _(Amendé le 2027-01-01 : remplace
    « cellule par cellule (suspendu : B11). » ; B11 écrit avec le lot C11.)_.

## Amendements nécessaires

Chaque amendement s'écrit à sa place dans la PR du lot qui le livre, après accord (ADR-0001).

### Acceptés (B12 reporté)

| N°  | ADR                             | Phrase en vigueur                                                                                                                                                                                                                                                                                                                                   | Phrase proposée                                                                                                                                                                                                                                                                               | Coût                                                    | Avis                     |
| --- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------ |
| B1  | 0088                            | « Coût : 15 événements, 27 opérations »                                                                                                                                                                                                                                                                                                             | Listes et compte complétés à chaque lot ; au terme : 21 événements, 34 opérations                                                                                                                                                                                                             | Ajouts seuls, aucun journal existant touché             | Accepter                 |
| B2  | 0088                            | « états `planned → called → ready → running → finished → deliberating → validated → published` »                                                                                                                                                                                                                                                    | Ajout : « à deux programmes, les états de `called` à `finished` se déduisent des passages dès le premier `ArtisticPassageStatusChanged` »                                                                                                                                                     | Un second automate                                      | Accepter                 |
| B3  | 0093 § 1                        | « `current` = première prestation, par ordre de passage, appelée, prête, en cours ou interrompue »                                                                                                                                                                                                                                                  | Ajout : « à deux programmes, celle dont un passage est appelé, en cours ou interrompu » ; `next` : premier passage non appelé                                                                                                                                                                 | Sans lui, l'écran montre la mauvaise prestation         | Accepter avec B2         |
| B4  | 0097 § 7                        | « celle en cours, sinon la première terminée, prête puis appelée »                                                                                                                                                                                                                                                                                  | Ajout : « à deux programmes, celle dont le passage est en cours, et ce programme »                                                                                                                                                                                                            | Faible                                                  | Accepter avec B2         |
| B5  | 0089 § 8, § 5                   | « **Hors lot** : […] saisie à la main de l'ordre des formes et des connexions d'un Kata. » ; « Pas de nouvel événement, pas de migration. »                                                                                                                                                                                                         | Retirer cette exclusion ; la saisie à la main est une valeur déclarée (§ 3) ; « un seul événement de plus, `ArtisticChoreographyDeclared` ; pas de migration »                                                                                                                                | 1 commande, 1 événement                                 | Accepter                 |
| B6  | 0089 § 6                        | « Une prestation par fichier, numéro de passage à la suite. »                                                                                                                                                                                                                                                                                       | Ajout : « ou, avec `performanceId`, mise à jour de cette prestation avant qu'elle commence »                                                                                                                                                                                                  | 1 champ facultatif                                      | Accepter                 |
| B7  | 0098 § 2, 0097 § 3              | « le serveur tire un code par juge du jury » ; « qu'au compte lié au **président** du jury, après la clôture de ses propres bulletins » ; 0090 § 8 : « tant que ce juge n'a pas clos ses bulletins, les notes de ses pairs sont masquées » ; 0098 § 5 : « les notes des pairs ne se voient qu'une fois les bulletins du président clos »            | « par juge du jury, et un pour le président s'il ne note pas » ; un président par code qui ne note pas n'a aucun bulletin à clore : il voit les notes des juges qui ont clos les leurs                                                                                                        | Accès neuf, sans note à influencer ; revue de sécurité  | Accepter                 |
| B8  | 0090 § 2, § 3                   | « une décision sans signalement actif ne déduit rien » ; « classique, moitié des juges arrondie au supérieur ; laser, Kata compris […], majorité stricte » ; « **Incident** : signalements d'un même programme, d'une même phrase (ou hors phrase) et d'un même motif » ; « le retrait de tous les signalements annule la déduction »               | « sans signalement actif ni voix pour » ; ajout : « sont comptés les juges qui ont signalé ou voté pour, la voix primant sur le signalement » ; « un vote ouvert crée l'incident sans signalement » ; « le retrait de tous les signalements annule la déduction s'il n'y a aucune voix pour » | 2 commandes, 2 événements ; § 1 reste vrai              | Accepter                 |
| B9  | 0098 § 4                        | « le juré **président du jury** (`presidentId`) y ajoute `getArtisticDeliberation` et `decideArtisticIncident` (11 opérations) » ; 0020 : « 9 opérations de saisie de sa feuille d'une liste blanche (11 pour le président du jury […]) » ; 0097 § 2 : « le président du jury y ajoute la lecture de la délibération et la décision des incidents » | `castArtisticVote` pour tout juré ; `openArtisticVote` pour le président (13 opérations)                                                                                                                                                                                                      | Liste blanche élargie, moteur seul juge                 | Accepter avec B8         |
| B10 | 0097 § 3                        | « les autres champs et événements sont inchangés »                                                                                                                                                                                                                                                                                                  | « le journal brut retire aussi `choice` des voix des autres juges »                                                                                                                                                                                                                           | Un cas de plus dans `redactArtisticEvents`              | Accepter avec B8         |
| B11 | 0092 § 3, § 7 ; 0088 ; 0091 § 8 | « quatre sortes » ; « **Hors lot** : bulletins phrase par phrase » ; « PDF des bulletins phrase par phrase » ; « PDF de la fiche de prestation, des bulletins et du rapport d'assesseurs »                                                                                                                                                          | « cinq sortes », ajout de `ballot` ; l'exclusion tombe ; 0088 et 0091 : les bulletins sortent de leurs exclusions                                                                                                                                                                             | Rapport enrichi, même filtre par juge                   | Accepter                 |
| B12 | 0125 § 6, 0088                  | « aucune borne de durée ni opposition, car le chronométrage par passage n'existe pas » ; « une prestation de Kata n'a pas de catégorie : toute catégorie y est refusée […], donc aucun chronométrage »                                                                                                                                              | Bornes admises par passage ; le chronométrage ne dépend plus de la catégorie en Kata                                                                                                                                                                                                          | Trois événements étendus ; aucune borne sourcée en Kata | Reporter : pas de source |

### Refusés : la règle en vigueur reste

| N°  | ADR           | Phrase en vigueur                                                                                            | Demande de #3081                               | Pourquoi refuser                                                                                                                               |
| --- | ------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| B13 | 0098 § 2      | « un code par juge du jury (10 caractères d'un alphabet sans ambiguïté, aléa du serveur) »                   | 6 caractères                                   | De 50 à 30 bits, chaque essai testé contre tous les juges, pour quatre frappes de moins                                                        |
| B14 | 0098 § 3, § 8 | « Le code n'est jamais dans une URL. »                                                                       | QR portant le code                             | Historique du navigateur ; une photo du QR suffit à noter à la place du juge                                                                   |
| B15 | 0097 § 7      | « **Aucun brouillon persistant** : ni stockage local ni file d'attente »                                     | Outbox hors ligne                              | Notes confidentielles laissées sur un appareil personnel ; un envoi tardif écraserait une correction faite au poste                            |
| B16 | 0089 § 4      | « une licence inconnue est comptée, jamais devinée par le nom ni créée »                                     | Inscrire les absents                           | L'onglet Participants les inscrit en deux gestes, sous contrôle de la Direction ; rendre les noms du fichier les donnerait aussi à l'agent MCP |
| B17 | 0089 § 4      | « noms, prénoms, club et intrigue du fichier ne sont pas conservés »                                         | Équipe, capitaine, assistants pré-remplis      | Aucun effet sur la note ; demanderait une table de personnes non inscrites                                                                     |
| B18 | 0090 § 1      | « Seule une décision d'incident acceptée (`ArtisticIncidentDecided`) ajoute une pénalité validée »           | Carton direct du président, Kata « sans vote » | Le vote (§ 11) donne au président un moyen rapide sans contourner le jury ; la Direction garde `decideArtisticPenalty`                         |
| B19 | 0090 § 2, § 3 | « couleurs différentes : la plus basse » ; « classique, moitié des juges […] ; laser, […] majorité stricte » | Arbitrage président, seuil réglable            | Le montant vient du motif, pas de la couleur : rien à arbitrer. Un seuil réglable contredit le Livret 4                                        |
| B20 | 0090 § 7      | « une prestation publiée ne se rouvre pas (`artistic_reopen_refused`) »                                      | Aucune (§ 2.3 : réouverture d'une « validée ») | Un résultat rendu public ne change pas en silence                                                                                              |

## Lots

Une PR par lot, dans cet ordre. Aucun n'a de migration.

| Lot | Contenu                                                             | Préalable                   | Commandes                                             | Événements                               |
| --- | ------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------- | ---------------------------------------- |
| C1  | Onglets, Conduite, Résultats avec exports, Journal (§ 1, § 7, § 13) | **aucun**                   | —                                                     | —                                        |
| C2  | Participants et nombre de juges à la création (§ 2, § 3)            | **aucun** ; après C1        | —                                                     | —                                        |
| C3  | Tablette sans défilement, code en deux groupes (§ 9, § 10)          | **aucun**                   | —                                                     | —                                        |
| C4  | Départage du jury (§ 12)                                            | cette ADR, B1               | `decideArtisticTie`                                   | `ArtisticTieDecided`                     |
| C5  | Ordre de passage (§ 5)                                              | cette ADR, B1               | `setArtisticRunningOrder`, `drawArtisticRunningOrder` | `ArtisticRunningOrderSet`                |
| C6  | Carton signalé depuis la tablette (§ 10)                            | cette ADR, B1               | — (champs `reasons`, `reports`)                       | —                                        |
| C7  | Déclaration à la main, `.chore` rattaché (§ 4)                      | B1, B5, B6 ; C2             | `declareArtisticChoreography`                         | `ArtisticChoreographyDeclared`           |
| C8  | Jury nommé, présence, président qui ne note pas (§ 8)               | B1, B7                      | — (champs `referees`, `connectedJudgeIds`)            | — (champ `refereeIds`)                   |
| C9  | Vote collégial (§ 11)                                               | B1, B8, B9, B10 ; C6        | `openArtisticVote`, `castArtisticVote`                | `ArtisticVoteOpened`, `ArtisticVoteCast` |
| C10 | Passages et ordre par programme (§ 6)                               | B1, B2, B3, B4 ; C5         | `changeArtisticPassageStatus`                         | `ArtisticPassageStatusChanged`           |
| C11 | Feuille `ballot` (§ 14)                                             | B11                         | —                                                     | —                                        |
| C12 | Chronométrage par passage (§ 7)                                     | B12 ; C10 ; bornes sourcées | — (champ `program`)                                   | — (champ `program`)                      |

C1, C2 et C3 n'ajoutent ni opération, ni événement, ni règle de décision : ils appellent les opérations
existantes. ADR-0001
n'exige pas d'ADR pour eux. _(Amendé le 2027-01-01 : remplace « C1, C2 et C3 ne touchent que l'interface
et n'appellent que des opérations existantes : ADR-0001 n'exige pas d'ADR pour eux. »)_ Les autres suivent leurs préalables.

## Conséquences

- Six événements, sept opérations. Un journal ancien se rejoue à l'identique : chaque champ nouveau est
  facultatif, et son absence a un sens fixé ici (ADR-0007). Une version antérieure de BPM ignore les
  événements nouveaux : elle affiche l'ordre d'inscription et les égalités non tranchées.
- Les nouvelles commandes restent au poste pour un compte du réseau, sauf `castArtisticVote` (saisie),
  tant que le bail n'est pas livré ([ADR-0120](0120-bail-postes-connectes.md)).
- Le Kata et la Chorégraphie générique restent provisoires (ADR-0125) : l'écran public continue d'y
  taire notes et rangs, même publiés.
- Si l'auteur de #3081 publie sa suite, ses écarts se posent en amendements de cette ADR.

## Alternatives écartées

- **Ajouter les étapes artistiques à `CompetitionNav`** : ses props décrivent poules, tableau et Quest.
- **Vote qui produit sa propre pénalité** : deux voies pour un même carton, donc deux déductions possibles.
- **Une prestation par passage** : deux notes partielles à réunir, contraire à la formule du règlement.
- **Ordre de passage non journalisé** : il ne se rejouerait pas et l'archive le perdrait.
- **Noms des juges dans `judgeIds`** : donnée personnelle dans le journal (ADR-0007).
