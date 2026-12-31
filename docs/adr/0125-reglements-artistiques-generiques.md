# ADR-0125 — Règlements artistiques et techniques : profil générique en données, bibliothèque du poste, format `.choreg`

- **Statut** : Acceptée (2026-12-31 ; choix délégués par l'utilisateur à l'agent, qui a tranché les amendements et questions listés plus bas ; message de session du 2026-12-31 : « va jusqu au bout. je t autorise de faire les choix a ma place . valide les ADR et PR et auto merge sur dev »). Aucune valeur réglementaire n'est validée par cette acceptation.
- **Date** : 2026-12-31
- **Tickets** : #3081 ; épique #2302 ; complète [ADR-0027](0027-choregraphies-document-bibliotheque.md), [ADR-0087](0087-escrime-artistique-domaine-profils.md), [ADR-0088](0088-escrime-artistique-journal-contrat.md), [ADR-0089](0089-import-chore-prestation-artistique.md)

## Contexte

#3081 demande une refonte Kata, Chorégraphie et Classique. Sa suite (ordres de passage, appairage,
conduite, résultats, exports, tablettes, formules, plan en 5 lots, critères d'acceptation) est
annoncée « dans le commentaire ci-dessous » ; ce commentaire n'existe pas. Cette ADR ne traite que
le **socle** : règlement, stockage, échange, lecteur `.chore`.

État du code :

- Trois profils figés (`profiles.ts:13`, `:32`, `:52`), pas deux : #3081 ignore
  `laser-art-proposal-2026` ([ADR-0124](0124-sl-artistique-elements-annonces.md)).
- Le règlement est éclaté : barème dans `profiles.ts`, durées dans `timing.ts` (table par
  identifiant), cartons et seuils dans `incidents.ts` (par formule), formule dans
  `performanceScore.ts`. Aucun Kata noté.
- Le journal ne garde que `profileId` (`artisticState.ts:225`), pas la version, alors
  qu'ADR-0087 la dit figée. Sans effet tant que chaque profil est en version `1`.
- Deux lecteurs `.chore` : `parseChoreFile` (`choreFile.ts:232`, import d'épreuve) et
  `readChoreography` (`choreDocument.ts:355`, bibliothèque), sur le même `parseXmlTree`.
- Le journal ne fige pas la version du profil : écart antérieur à cette ADR, à corriger à part.
- Dernière migration : 72. #3081 ne cite aucun numéro.

## Décision

1. **Modèle.** On décrit un règlement par un document `RulesProfile` (`schemaVersion: 1`) :
   identité, catégories, durées et opposition, unités notées, composantes et critères, jury,
   combinaison (dont la formule `weighted_sum`), catalogue des motifs de carton, pénalités fixes,
   bonus, départage. Types et invariants purs dans `src/shared/domain/artistic/rules/` (ADR-0002),
   schéma zod strict dans le contrat, validé par le moteur à chaque écriture.
   - `bonuses[]` non vide et `excludeFromMean` ne sont acceptés que dans un règlement personnalisé.
   - Le règlement porte son catalogue de motifs (ADR-0090 § 4) ; l'officiel classique garde `other`
     seul. Seuils de décision et règle des couleurs : ADR-0090 § 2 et § 3, inchangés.
   - Composantes et critères sont libres en Kata et dans une copie ; l'officiel Chorégraphie garde le
     N2 en moyenne de cinq critères sur 10.
   - On reprend les invariants croisés de #3081 § 3.5 (identifiants uniques, cohérence mode /
     unités / formule, somme des poids, départage terminé par la décision du jury).
   - Le document est une **donnée** : formules, agrégations et effets sont choisis dans des listes
     fermées, codées et testées. Jamais d'expression saisie ni évaluée.
   - Aucun mode n'offre N3 ; `2×N1 + N2` est refusé en classique (ADR-0087).
   - Une règle sans source validée figure dans `unconfirmedRules` : résultat provisoire (ADR-0087).
     Dupliquer ou importer un règlement garde cette liste. Seul un référent la lève, par cas de
     référence (ADR-0087), dans un officiel : le moteur refuse une modification qui en retire une
     entrée.
2. **Épreuves existantes.** Les trois identifiants publiés gardent leurs constantes et leurs
   fonctions de calcul. Le nouveau moteur ne lit que `RulesProfile`. Un test rejoue des journaux
   d'aujourd'hui et compare note, rang et statut provisoire.
3. **Règlements officiels.** Ils sont des constantes figées du dépôt (`builtin: true`), jamais des
   lignes de la base : pas de synchronisation au démarrage, ni modification ni suppression possible.
   Une nouvelle saison ou une valeur corrigée = un nouvel identifiant ; les anciens restent.
   - Identifiants nouveaux pour Kata, Chorégraphie et Classique au format générique :
     `kata-laser-2026-2027`, `choreo-laser-2026-2027-r2`, `classical-ffe-v4.1-r2`. On ne réemploie
     pas `classical-ffe-2024-v4.1` comme le propose #3081 : ses valeurs changeraient.
   - Un officiel n'est livré que si chaque valeur est rattachée à un article ou listée dans
     `unconfirmedRules`.
   - Kata : le Livret 5 n'est cité nulle part dans le dépôt ; le règlement est **entièrement
     provisoire** jusqu'à validation par un référent.
   - Chorégraphie : valeurs de #3081 (retrait des extrêmes dès 4 juges, tranches de pénalité
     entamées), toutes deux dans `unconfirmedRules`. Les profils publiés gardent les leurs (5 juges,
     tranches entières).
   - `laser-art-proposal-2026` est conservé et reste proposé à la création, non duplicable : ses
     éléments annoncés sont hors du modèle générique.
4. **Bibliothèque du poste.** Table `rules_profiles`, prochaine migration libre au moment du lot
   (73 à ce jour) :

   ```sql
   CREATE TABLE rules_profiles (
     id         TEXT PRIMARY KEY,
     name       TEXT NOT NULL,
     document   TEXT NOT NULL,      -- JSON RulesProfile
     revision   INTEGER NOT NULL,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   ```

   Elle ne contient que les règlements personnalisés. Ce n'est pas une donnée d'épreuve : pas de
   journal (ADR-0022), et le nom évite `artistic_*` (ADR-0088). Chaque enregistrement augmente
   `revision`.

5. **Gel dans l'épreuve.** `setArtisticProfile` copie le règlement personnalisé entier dans
   `ArtisticProfileSet`, champ facultatif `rules` (`schemaVersion` 1 ; absent : profil du
   catalogue, ADR-0007, ADR-0088). Les libellés sont bornés et l'écran avertit : pas de nom de
   personne. L'épreuve se rejoue et s'ouvre sur un autre poste sans la bibliothèque.
   Modifier ou supprimer un règlement de la bibliothèque ne change **aucune** épreuve ; pour le
   reprendre, on repose le profil, avant la première prestation seulement (ADR-0088).
6. **Contrat** (ADR-0008, `contractRules.ts`) : `getRulesProfile`, `duplicateRulesProfile`,
   `updateRulesProfile` (document entier, `expectedRevision`, ADR-0006), `deleteRulesProfile`,
   `importRulesProfile`, `exportRulesProfile` ; droit `station:admin` (ADR-0022), sans outil MCP
   dans ce socle. La bibliothèque se lit par `listRulesProfiles`, même droit ;
   `listArtisticProfiles` (`competition:read`) rend les profils publiés et les officiels génériques, pas la bibliothèque. La
   fenêtre de nouvelle épreuve propose les deux ; sans le droit `station:admin`, les officiels
   seulement. Écrire un officiel est refusé par le moteur.
7. **Format `.choreg`** : JSON UTF-8 `{ "format": "bpm-choreg", "schemaVersion": 1, "profile": … }`,
   256 Ko au plus, en contenu et jamais en chemin (ADR-0021). Version inconnue, champ inconnu ou
   invariant violé : `invalid_file`, rien n'est écrit. Un import crée toujours un règlement
   personnalisé avec un nouvel identifiant : il n'écrase rien, ni officiel, ni copie locale.
8. **Un seul lecteur `.chore`.** L’import d’épreuve lit par `readChoreography`, projeté en `ChoreProject`,
   à résultat identique (tests existants inchangés). `choreFile.ts` reste le point
   d'entrée pur (texte → projet) d'ADR-0089 § 1 ; l'analyse XML et ses limites peuvent passer dans un
   module interne du même dossier pour éviter un import circulaire. ADR-0089 § 1 n'est pas amendée.
9. **Champs ajoutés au `.chore`**, facultatifs, en balises `Bpm…` (ADR-0027 § 5) :
   - `BpmDifficulte` et `BpmProgramme` (`technique` / `free`) sur la séquence. Sans
     `BpmDifficulte`, la difficulté est **proposée** par `phraseDifficulty` (`rules/index.ts:29`),
     jamais retenue ni journalisée sans confirmation. Un champ d'événement pour la garder passerait
     par un amendement.
   - `BpmForme` sur une séquence `cell`. L'ordre des formes est celui des séquences `cell` ; une
     connexion déclarée est une séquence `connection` placée entre deux cellules. Pas de
     `<PartitionKata>` : elle dirait deux fois la même chose.
   - Pas de `<Discipline>` : `BpmDiscipline` existe (`laserTechnical` = Kata). `Categorie` n'est
     pas relue : l'éditeur ASL-FFE y écrit déjà un libellé dérivé (`choreDocument.ts:63`, `:530`),
     les valeurs `solo` / `duo` de #3081 entreraient en conflit avec lui.
10. **Lots du socle**, une PR chacun :

    | Lot | Contenu                                                                   | Préalable |
    | --- | ------------------------------------------------------------------------- | --------- |
    | S1  | Lecteur `.chore` unique (§ 8)                                             | aucun     |
    | S2  | `RulesProfile`, invariants, moteur pur, test de non-régression (§ 1, § 2) | cette ADR |
    | S3  | Migration, contrat, `.choreg` (§ 4, § 6, § 7)                             | S2        |
    | S4  | Section « Règlements » de `SettingsModal`                                 | S3        |
    | S5  | Officiels génériques, gel dans l'épreuve, création d'épreuve (§ 3, § 5)   | S3        |
    | S6  | Champs `.chore` (§ 9), import Kata et import de plusieurs fichiers        | S1, S5    |

    S5 ne propose le Kata à la création qu'une fois sa saisie livrée (hors socle).

11. **Hors socle** : la suite de #3081 manque ; ADR à venir quand elle sera publiée : participants, ordres de passage,
    appairage, conduite, vote collégial, tablettes, corrections, départage manuel, exports.

## Amendements et décisions (2026-12-31)

Amendements faits à leur place, dans la même PR :

| N°  | ADR            | Objet                                                                                      |
| --- | -------------- | ------------------------------------------------------------------------------------------ |
| A1  | 0087, 0088     | Durées et opposition dans `RulesProfile` ; `timingRulesOf` pour les trois profils publiés  |
| A2  | 0087           | Formule `weighted_sum`                                                                     |
| A3  | 0087           | Bonus et `excludeFromMean`, règlement personnalisé seulement (Q5)                          |
| A4  | 0088           | Programmes `run1`, `run2` du Kata                                                          |
| A5  | 0088, 0007     | Champ facultatif `rules` de `ArtisticProfileSet`, libellés bornés                          |
| A6  | 0089, 0027     | Kata, difficulté proposée et import de plusieurs fichiers ; champs facultatifs de séquence |
| A8  | 0088           | Officiels génériques et bibliothèque dans la fenêtre de nouvelle épreuve                   |
| A9  | 0090 § 4, § 10 | Catalogue de motifs porté par le règlement                                                 |
| A10 | 0087           | Immuabilité réservée aux profils publiés et officiels ; copie versionnée par `revision`    |
| A11 | 0087           | N2 à cinq critères réservé au profil publié et aux officiels Chorégraphie                  |

**A7 refusé** : une copie ne lève pas une règle provisoire ; ADR-0087 reste telle quelle.

Demandes de #3081 non retenues, les ADR acceptées restant en vigueur : réemploi d'un identifiant
publié (0087) ; changement de règlement après la première prestation et table `artistic_*` (0088) ;
`<Categorie>` redéfinie (0027 § 5) ; commandes en majuscules (0008).

## Conséquences

- Une migration, un groupe de contrat, un format de fichier, un champ d'événement
  facultatif.
- Deux moteurs de calcul coexistent : les trois profils publiés d'un côté, `RulesProfile` de
  l'autre. C'est le prix d'un recalcul identique des archives.
- Un règlement personnalisé reste sous la responsabilité de l'organisateur ; l'écran et les feuilles
  affichent son nom et sa révision, jamais « Officiel ». La liste
  `unconfirmedRules` d'un `.choreg` écrit hors de BPM n'est pas vérifiable : elle engage son auteur.
- La sauvegarde d'une épreuve suffit à la rejouer ; la bibliothèque s'échange par `.choreg`.
- Kata, et tout résultat issu d'une règle de `unconfirmedRules`, restent provisoires : ni publiés comme
  officiels, ni levés par l'organisateur dans BPM.
- Une version de BPM antérieure à S5 ne sait pas noter une épreuve à règlement personnalisé.

## Alternatives écartées

- Officiels copiés dans la base au démarrage (#3081) — deux sources, synchronisation à maintenir,
  lignes modifiables hors du moteur.
- Épreuve reliée à la bibliothèque par identifiant seul — une édition changerait des notes passées
  et l'archive ne s'ouvrirait pas sur un autre poste.
- Convertir les trois profils publiés au nouveau format — risque sur des résultats archivés, sans
  gain pour l'utilisateur.
- Formules libres saisies par l'utilisateur — exécution de code et résultat non vérifiable.
- Étendre `CompetitionSettings` — réglage plat, contraire à l'ADR-0012 ; le journal porte l'épreuve.
