# ADR-0087 — Escrime artistique : domaine pur `artistic/`, profils de notation figés, calcul explicable

- **Statut** : Acceptée (2026-12-17, validation déléguée par le mainteneur : « j'autorise la validation d'ADR », message du 2026-12-17 qui lance l'épique #2302) ; amendée le 2026-12-17 (profil laser : `timing` et règles non confirmées de pénalité, EA-10 #2313 ; demandée par le mainteneur : « Continue avec les vues assesseurs et chronométreurs », sous la même validation d'ADR déléguée)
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
- **Profil de notation** = donnée immuable, identifiée et versionnée (`classical-ffe-2024-v4.1`,
  `laser-asl-ffe-2026-2027`). Il porte : formule de notation (`scoreFormulaId`), critères et
  échelles, règles de jury, ordre des départages (`tieBreakers`), `allowsN3`, source réglementaire. Distinct de
  `CompetitionSettings.formula` (déroulé, ADR-0036/0037). L'épreuve fige l'identifiant à son ouverture _(Amendé le 2026-12-17 : remplace « L'épreuve fige l'identifiant et la version à son ouverture »)_ : le journal ne porte que `profileId` (ADR-0088), la version est un repère de documentation ; un profil dont une règle de calcul change reçoit un nouvel identifiant, jamais une nouvelle version sous le même identifiant ; un profil publié ne se modifie plus (nouvelle version). _(Amendé le 2026-12-17 : ajout)_ Le profil laser passe en version `2` : ajout de `timing` et des règles non confirmées de pénalité, sans changement d'échelle, de coefficient ni de formule ; aucun résultat existant ne change (seule une pénalité `time:…`, nouvelle, est provisoire).
- **Formule par profil, jamais par un booléen** : `laser_nfj_2n1_n2` (laser) et
  `classical_two_programs` (classique) sont des formules distinctes ; aucune variante
  `2×N1 + N2` en classique. **N3 absent des deux profils officiels** ; `allowsN3` est faux ; une
  configuration qui l'active sur un profil qui ne l'autorise pas est refusée par le domaine
  (`assertArtisticConfig`, appelé par chaque fonction de notation d'une prestation ; les fonctions de juge vérifient seulement la formule du profil). Un profil historique ou personnalisé avec N3 exige une formule
  propre, validée avant d'être ajouté (aucun profil N3 n'est livré ici).
- **N2 laser = moyenne de cinq critères sur 10** (histoire, scénographie, espace, harmonie,
  interprétation). L'ancien 5×2 du classeur n'existe pas comme option. Aucun pas de 0,25 imposé
  (mention barrée dans le livret). Bonification `B` : désactivée par le profil (`bonusEnabled:
false`), non appliquée tant qu'une source n'est pas documentée.
- **Saisie absente ≠ zéro** : une note est `number | null` ; `null` rend le bulletin
  `incomplete` (brouillon, jamais complété par un zéro implicite). Un zéro explicite est une note.
  Une phrase notée zéro explicitement compte au dénominateur de N1.
- **Pénalités** : le calcul reçoit des **décisions validées** (points ou élimination), jamais les
  signalements. Le calcul de NFJ ne les lit pas ; seul `NFP` les soustrait, une fois.
- **Résultat explicable** : chaque fonction renvoie le détail (N1, N2, NFJ de chaque juge,
  notes retenues/écartées, pénalités, rang et motif de départage ; les notes brutes sont l'entrée), pas seulement le
  total. Arrondi : aucun intermédiaire ; l'arrondi d'affichage relève de l'interface.
- **Règles non confirmées** : un paramètre dont la source n'est pas validée (retrait des
  extrêmes, agrégation par niveau du classique, échelle des six critères du Libre) est marqué
  `unconfirmed` dans le profil ; tout résultat qui en dépend porte `provisional: true` et ne
  peut être publié comme officiel. Un référent les lève par cas de référence (EA-01).
  _(Amendé le 2026-12-17 : ajout)_ Le profil laser (version `2`) porte `timing` (durées et taux d'opposition du Livret 4, respiration de 5 s, pas de pénalité) ; l'arrondi des pénalités de durée (1 point par 10 s) et d'opposition (1 point par 5 % manquants) n'est pas confirmé : `duration_penalty_rounding` et `opposition_penalty_rounding`, résultat provisoire : la note finale d'une prestation portant une pénalité décidée depuis une proposition de chronométrage (identifiant `time:…`) est `provisional: true`. Le classique n'a pas de `timing` (`null`).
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
