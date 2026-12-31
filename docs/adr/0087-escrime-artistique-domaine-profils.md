# ADR-0087 — Escrime artistique : domaine pur `artistic/`, profils de notation figés, calcul explicable

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « j'autorise la validation d'ADR », message du 2026-12-17 qui lance l'épique #2302) ; amendée le 2026-12-17 (chronométrage laser hors du profil, table `timingRulesOf`, et pénalités chronométrées provisoires, EA-10 #2313 ; demandée par le mainteneur : « Continue avec les vues assesseurs et chronométreurs », sous la même validation d'ADR déléguée) ; amendée le 2026-12-31 (règlement générique `RulesProfile`, [ADR-0125](0125-reglements-artistiques-generiques.md), #3081, amendements A1, A2, A3 et A11 : durées dans le document, formule `weightedSum`, bonus et phrase retirée de la moyenne dans une copie, critères libres ; puis A10 : profils publiés immuables, règlement personnalisé versionné par `revision` ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR », message du 2026-12-31) ; amendée le 2026-12-31 (liste des formules et barème du Kata, [ADR-0125](0125-reglements-artistiques-generiques.md) § 6 ; demandée par l'utilisateur : « oui, code la notation Kata et Chorégraphie r2 » ; validée par délégation de l'utilisateur : « je t autorise de faire les choix a ma place . valide les ADR et PR »)
- **Date** : 2026-12-17
- **Tickets** : épique #2302 ; EA-01 #2304, EA-06 #2310, EA-07 #2308 ; coordination #2164 ([ADR-0027](0027-choregraphies-document-bibliotheque.md)), #2013 ([ADR-0036](0036-formule-v2-arbre-par-phase.md), [ADR-0037](0037-deroule-genere-par-la-formule.md)), #1982 ([ADR-0029](0029-multi-poste-roles-bail.md))

## Contexte

Les rencontres artistiques (escrime artistique classique FFE, sabre laser chorégraphié ASL-FFE) ne
sont pas des matchs : des **prestations** notées par plusieurs juges. Aujourd'hui : Excel
(`Notation Juge.xlsx`, `.xlsm`) et papier. Le règlement laser 2026-2027 (Livret 4, § 3 et 7)
fixe : N1 = notes de phrases pondérées 0,8 / 0,9 / 1 (note sur 10, coefficient 2) ; N2 = items
artistiques sur 10 ; `NFJ = 2×N1 + N2` sur 30 ; `NFP = moyenne des NFJ − P (+ B)` ; pénalités
« à la majorité des juges » ; départage : sans pénalité, meilleur N1, meilleur N2, jury. Le
classique v4.1 (deux programmes Technique et Libre) n'a pas la même formule. Plusieurs points du
classique (agrégation par niveau, retrait des extrêmes, arrondis) ne sont pas confirmés par une
source validée.

Le projet d'**Éditeur Chorégraphique ASL-FFE** (viickel, GPL-3.0) est la référence des clubs ;
son auteur a donné son accord pour que BPM s'en inspire ou en reprenne des éléments.

## Décision

- **Domaine pur** `src/shared/domain/artistic/` ([ADR-0002](0002-couches-et-dependances.md)) :
  types, profils, calculs, classement. Ni React, ni Electron, ni base ; pas d'heure ni de hasard.
  Aucune règle de calcul dans une interface, une macro ou une commande : elles appellent ce domaine.
- **Profil de notation publié ou règlement officiel** = donnée immuable, identifiée et versionnée
  (`classical-ffe-2024-v4.1`, `laser-asl-ffe-2026-2027`) ; un règlement personnalisé (ADR-0125) se
  modifie sous le même identifiant, versionné par `revision`. _(Amendé le 2026-12-31 : remplace
  « **Profil de notation** = donnée immuable, identifiée et versionnée (`classical-ffe-2024-v4.1`,
  `laser-asl-ffe-2026-2027`). Il porte : […] »)_ Un profil publié porte : formule de notation (`scoreFormulaId`), critères et
  échelles, règles de jury, ordre des départages (`tieBreakers`), `allowsN3`, source réglementaire. Distinct de
  `CompetitionSettings.formula` (déroulé, ADR-0036/0037). L'épreuve fige l'identifiant et la
  version à son ouverture ; un profil publié ne se modifie plus (nouvelle version). _(Amendé le 2026-12-17 : ajout)_ Les trois profils publiés ne sont pas modifiés par le chronométrage : leurs règles de durée et d'opposition vivent dans une table distincte par identifiant de profil (`timingRulesOf`) ; un règlement générique `RulesProfile` (ADR-0125) porte les siennes dans son document. _(Amendé le 2026-12-31 : remplace « Les profils ne sont pas modifiés par le chronométrage : les règles de durée et d'opposition vivent dans une table distincte par identifiant de profil (`timingRulesOf`). »)_
- **Formule par profil, jamais par un booléen** : `laser_nfj_2n1_n2` (laser) et
  `classical_two_programs` (classique) sont des formules distinctes ; un `RulesProfile` (ADR-0125)
  choisit la sienne dans une liste fermée : `weightedSum` (Kata, chorégraphie : la pondération est
  une donnée) ou `classicalTwoPrograms` (classique) ; l'état d'une épreuve nomme la première `weighted_sum`, ou `kata_two_runs` pour les deux passages du Kata _(Amendé le 2026-12-31 : ajout)_ _(Amendé le 2026-12-31 : remplace
  « `laser_nfj_2n1_n2` (laser) et `classical_two_programs` (classique) sont des formules
  distinctes ; »)_ ; aucune variante `2×N1 + N2` en classique. **N3 absent des deux profils officiels** ; `allowsN3` est faux ; une
  configuration qui l'active sur un profil qui ne l'autorise pas est refusée par le domaine
  (`assertArtisticConfig`, appelé par chaque fonction de notation d'une prestation des profils publiés ; les fonctions de juge vérifient seulement la formule du profil ; `scoreRulesPerformance` refuse N3 pour tout `RulesProfile`) _(Amendé le 2026-12-31 : remplace « (`assertArtisticConfig`, appelé par chaque fonction de notation d'une prestation ; les fonctions de juge vérifient seulement la formule du profil) »)_. Un profil historique ou personnalisé avec N3 exige une formule
  propre, validée avant d'être ajouté (aucun profil N3 n'est livré ici).
- **N2 laser des profils publiés et des officiels Chorégraphie = moyenne de cinq critères sur 10**
  (histoire, scénographie, espace, harmonie, interprétation) ; une copie personnalisée et le Kata
  choisissent leurs critères (ADR-0125). _(Amendé le 2026-12-31 : remplace « **N2 laser = moyenne de
  cinq critères sur 10** (histoire, scénographie, espace, harmonie, interprétation). »)_ L'ancien 5×2 du classeur n'existe pas comme option. Aucun pas de 0,25 imposé
  (mention barrée dans le livret). Bonification `B` : désactivée dans les profils publiés (`bonusEnabled:
false`) et refusée dans tout officiel, tant qu'une source n'est pas documentée ; un règlement
  personnalisé peut en porter (`bonuses`, ajoutés à la note finale). _(Amendé le 2026-12-31 : remplace
  « Bonification `B` : désactivée par le profil (`bonusEnabled: false`), non appliquée tant qu'une
  source n'est pas documentée. »)_
- **Saisie absente ≠ zéro** : une note est `number | null` ; `null` rend le bulletin
  `incomplete` (brouillon, jamais complété par un zéro implicite). Un zéro explicite est une note.
  Une phrase notée zéro explicitement compte au dénominateur de N1 ; seul un règlement
  personnalisé peut retirer de la moyenne une phrase que le juge déclare non jouée (`missing`,
  `excludeFromMean`), jamais un officiel. _(Amendé le 2026-12-31 : remplace « Une phrase notée zéro
  explicitement compte au dénominateur de N1. »)_
- **Pénalités** : le calcul reçoit des **décisions validées** (points ou élimination), jamais les
  signalements. Le calcul de NFJ ne les lit pas ; seul `NFP` les soustrait, une fois.
- **Résultat explicable** : chaque fonction renvoie le détail (N1, N2, NFJ de chaque juge,
  notes retenues/écartées, pénalités, rang et motif de départage ; les notes brutes sont l'entrée), pas seulement le
  total. Arrondi : aucun intermédiaire ; l'arrondi d'affichage relève de l'interface.
- **Règles non confirmées** : un paramètre dont la source n'est pas validée (retrait des
  extrêmes, agrégation par niveau du classique, échelle des six critères du Libre) est marqué
  `unconfirmed` dans le profil _(Amendé le 2026-12-17 : remplace « est marqué `unconfirmed` dans le profil »)_ (ou, pour le chronométrage, par la constante `TIMING_PENALTY_ROUNDING_UNCONFIRMED` de la table `timingRulesOf`, le profil restant figé) ; tout résultat qui en dépend porte `provisional: true` et ne
  peut être publié comme officiel. Un référent les lève par cas de référence (EA-01).
  _(Amendé le 2026-12-17 : ajout)_ Le chronométrage laser des profils publiés (durées et taux d'opposition du Livret 4, respiration de 5 s, pas de pénalité ; `timingRulesOf`, le classique publié n'en a pas) ne modifie pas le profil. _(Amendé le 2026-12-31 : remplace « Le chronométrage laser (durées et taux d'opposition du Livret 4, respiration de 5 s, pas de pénalité ; `timingRulesOf`, le classique n'en a pas) ne modifie pas le profil. »)_ L'arrondi des pénalités de durée (1 point par 10 s) et d'opposition (1 point par 5 % manquants) n'est pas confirmé : la note finale d'une prestation portant une pénalité décidée depuis une proposition de chronométrage (identifiant `time:…`) est `provisional: true` ; aucun résultat existant ne change.
- **Chorégraphie** : on ne crée pas de second modèle de phrases/actions. Le document de
  chorégraphie reste celui d'ADR-0027 (issu du `.chore` de viickel, attribution et GPL-3.0
  conservées) ; une prestation en référencera une révision figée (lot EA-02/EA-04) ; la difficulté d'une phrase passée au calcul en est une copie d'entrée. Les notes restent des données
  d'épreuve distinctes du document.
- **Suite, par ADR avant code** : schéma SQL, événements du journal, groupe de contrat
  `contractArtistic.ts`, états de prestation, transport multi-tablettes (#1982) feront
  l'objet de l'ADR-0088 avant le lot EA-02. Cette ADR ne crée ni migration, ni opération, ni
  événement.

## Conséquences

- Livré avec cette ADR : profils, moteurs laser et classique, classement, tests chiffrés (fixture
  de l'annexe : N1 = 8,0667, N2 = 8, NFJ = 24,1333), `docs/escrime-artistique/ESCRIME_ARTISTIQUE_REGLES.md`.
- Le classique reste provisoire jusqu'à validation par un référent ; l'interface devra l'afficher.
- Coût : un module de plus dans `src/shared/domain`, sans effet sur le sport, le laser sportif
  ni le Mode Club.

## Alternatives écartées

- Règles dans le moteur ou dans l'interface — contraire à ADR-0002 ; non rejouable hors Electron.
- Reproduire le classeur Excel (N2 = somme 5×2, cartons soustraits à la saisie) — diverge du
  livret officiel et mélange signalement et décision.
- Un booléen « N3 » qui change la formule — la formule appartient au profil, pas à une case.
- Stocker une prestation comme match fictif — faux matchs/poules refusés par l'épique.
