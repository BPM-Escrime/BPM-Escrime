# Escrime artistique — guide d'organisation

> Épique [#2302](https://github.com/BPM-Escrime/BPM-Escrime/issues/2302). Deux disciplines, un seul
> écran : **escrime artistique classique FFE** (règlement v4.1, juin 2024) et **sabre laser
> chorégraphié ASL-FFE** (Livret 4, saison 2026-2027). Les règles de calcul sont dans
> [ESCRIME_ARTISTIQUE_REGLES.md](ESCRIME_ARTISTIQUE_REGLES.md) et l'[annexe laser](ANNEXE-NOTATION-SANS-N3.md).

## À lire d'abord : ce qui est officiel, ce qui ne l'est pas

| Discipline               | Profil                    | Statut du calcul                                                                                                               |
| ------------------------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Sabre laser chorégraphié | `laser-asl-ffe-2026-2027` | Officiel. Retrait des notes extrêmes (option) : **provisoire**                                                                 |
| Classique FFE            | `classical-ffe-2024-v4.1` | **Provisoire** : agrégation par niveau, retrait des extrêmes, échelle des six critères et arrondis à confirmer par un référent |

Un résultat provisoire est signalé à l'écran (« calcul provisoire »), dans les PDF et les fichiers. Il
n'est jamais affiché chiffré sur l'écran public. **Ce logiciel ne promet pas la conformité officielle
d'un résultat provisoire** : faites valider les cas litigieux par le référent de la discipline avant
de publier. Les pénalités de durée et d'opposition du laser sont aussi marquées provisoires (arrondis
non confirmés).

N3 (mouvements imposés notés) n'existe dans aucun des deux profils : il est refusé.

## Qui fait quoi

| Rôle                         | Ce qu'il fait                                                                                                            | Où                                       |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| **DT** (Direction technique) | Crée l'épreuve, compose le jury, inscrit les prestations, fait avancer leur état, décide les pénalités, valide et publie | Poste du DT                              |
| **Juge**                     | Note chaque phrase d'armes (laser : puis les cinq critères artistiques), clôture son bulletin, signale les cartons       | Feuille de juge                          |
| **Président du jury**        | Juge comme les autres ; après la clôture de son propre bulletin, voit les notes de ses pairs en délibération             | Feuille de juge, panneau de délibération |
| **Chronométreur**            | Relève début et fin de prestation, début et fin d'opposition (laser)                                                     | Panneau de chronométrage                 |
| **Public**                   | Voit la prestation en cours, la suivante et les résultats **publiés**                                                    | Page de résultats de l'épreuve           |

## Déroulement

1. **Créer l'épreuve.** Nouvelle compétition, champ **Format de l'épreuve** : _Sabre laser
   chorégraphié (ASL-FFE 2026-2027)_ ou _Escrime artistique classique (FFE v4.1)_. Le profil est
   **figé dès la première prestation inscrite** : choisissez-le avant.
2. **Composer le jury.** Section **Jury** : nombre de juges (le Livret 4 laser prévoit 5 à 8 ; l'écran ne l'impose pas). Le président est le
   premier juge. Sur le réseau, chaque juge peut être lié à un compte du poste
   ([comptes et tablettes](#comptes-et-tablettes)).
3. **Inscrire les prestations.** Section **Prestations** : titre ; en laser, catégorie (_Duel_,
   _Bataille_, _Ensemble_) pour activer le chronométrage. Le numéro de passage est attribué à la suite.
   Une chorégraphie `.chore` (Éditeur Chorégraphique ASL-FFE) peut être importée : titre, catégorie,
   durées et nombre de phrases déclarés, tireurs retrouvés par licence. On peut choisir **plusieurs
   fichiers** : une prestation par fichier, un compte rendu par fichier. La difficulté d'une phrase,
   si l'éditeur de chorégraphie de BPM l'a écrite, s'affiche sur la feuille du juge ; le juge choisit
   toujours la sienne. Un **Kata** s'importe avec l'ordre de ses formes et ses connexions, sans
   catégorie ; il se note dans une épreuve de Kata ([règlements génériques](#règlements-génériques-et-personnalisés)).
4. **Faire passer.** L'état avance d'une étape à la fois : _Prévue → Appelée → Prête → En cours →
   Terminée → En délibération → Validée → Publiée_. _Interrompue_ puis reprise est possible en cours de
   prestation ; _Retirée_, _Exclue_ et _Annulée_ sortent la prestation tant qu'elle n'est pas publiée.
5. **Noter.** Voir [Feuille de juge](#feuille-de-juge).
6. **Délibérer.** Voir [Délibération et cartons](#délibération-et-cartons).
7. **Valider, publier.** _Validée_ ferme les corrections ordinaires ; _Publiée_ rend le résultat public
   et exportable en portée « publiés ».
8. **Éditer.** Voir [Résultats, impressions, exports](#résultats-impressions-exports).

## Feuille de juge

- Un **clic sur une note enregistre la phrase** et passe à la suivante.
- **Modifier une phrase passée** : bouton _Modifier_ ; seule cette phrase change, puis la feuille
  revient à la prochaine phrase non notée (_Revenir à la phrase à noter_).
- **Phrase manquante** : confirme un **zéro explicite** (annulable). Une phrase simplement non notée
  n'est jamais un zéro : le bulletin reste incomplet et n'a pas de note finale.
- Difficulté : _Simple_, _Complexe_, _Avancée_ (coefficients 0,8 / 0,9 / 1).
- Laser : cinq critères artistiques notés de 0 à 10 (histoire, scénographie, espace scénique,
  harmonie, interprétation). Classique : programmes _technique_ et _libre_, six critères au libre.
- **Clôturer mon bulletin** : refusé si le bulletin est incomplet ; une correction ultérieure le rouvre
  et demande une nouvelle clôture. Le bulletin clôturé porte un numéro de version.

Laser : `N1` = moyenne des notes de phrases pondérées, `N2` = moyenne des cinq critères sur 10,
`NFJ = 2 × N1 + N2` sur 30. Aucun arrondi intermédiaire.

## Deux programmes (classique, Kata) : les passages

Chaque prestation passe deux fois (technique et libre, ou passage 1 et passage 2). Le DT appelle, lance et
termine **chaque passage** ; l'état de la prestation suit tout seul, et la délibération s'ouvre quand les
deux passages sont finis. Un seul passage à la fois par prestation ;
_Interrompre_ le suspend, _En cours_ le reprend. La feuille du juge ouvre la prestation
et le programme du passage en cours ; l'écran public suit aussi le passage.

**Ordre de passage** : le même pour les deux programmes, ou un ordre propre à un programme (liste
_Programme_). Un passage déjà appelé garde son numéro. La feuille imprimée donne l'ordre des prestations,
pas celui de chaque programme.

## Chronométrage (laser)

Le chronométreur relève début et fin de prestation, début et fin d'opposition. L'heure est celle du
poste, jamais celle de la tablette. Les limites de durée et le taux d'opposition minimal dépendent de
la catégorie et sont rappelés à l'écran. Plusieurs chronométreurs peuvent relever : si leurs relevés
divergent, l'écran l'indique et **le DT tranche**. Un dépassement propose une pénalité (_Décider −n pt_) :
rien n'est déduit tant que le DT ne l'a pas décidée.

**Corriger une erreur** : _Annuler le dernier relevé_ (une « Fin » appuyée trop tôt : le chrono reprend
depuis son départ) ou _Remettre à zéro_ (deux clics). Le journal garde tout. **Saisie à la main** (après
remise à zéro) : durée et opposition lues sur un chronomètre, `M:SS` ou secondes, retenues telles
quelles, sans les 5 s de respiration. Une pénalité déjà décidée ne change pas ; la remettre à 0 passe pour l’instant par le contrat
(`decideArtisticPenalty`, même `decisionId`), pas par l’écran.

## Délibération et cartons

- Un juge **signale un carton** (couleur, motif du profil, phrase d'armes ou « hors phrase », instant
  m:ss). Un signalement **ne déduit aucun point**.
- Les signalements d'une même phrase et d'un même motif forment un **incident**. Le seuil est la
  majorité stricte des juges (laser) ou la moitié (classique). Sous le seuil, l'incident ne peut pas être
  accepté, il peut être rejeté.
- **Ouvrir un vote** (DT, ou président du jury connecté par code) demande l'avis des juges sur un incident,
  même sans signalement : chacun répond _pour_, _contre_ ou _abstention_, et sa dernière voix remplace la
  précédente et son signalement. Le seuil compte les juges qui ont signalé ou voté pour. Un juge ne voit
  que sa voix ; le président et la Direction voient le décompte, après avoir voté s'ils sont juges. La décision clôt le vote ; rouvrir un vote
  efface les voix. Un incident accepté se rejette avant d'être remis au vote. Le DT porte la voix d'un juge
  sans tablette en le choisissant dans la liste « Juge ».
- L'autorité (DT) **accepte ou rejette** chaque incident. Seules les décisions acceptées deviennent des
  pénalités validées. Motif libre : les points sont fixés par le DT.
- Tant qu'un juge n'a pas clôturé ses bulletins, il ne voit pas les notes de ses pairs. En
  délibération, les notes individuelles ne sont montrées au réseau qu'au président, après clôture du sien.
- **Rouvrir la délibération** d'une prestation validée exige un motif (_erreur d'un juge_, _erreur de
  saisie_, _réclamation_, _autre_). Une prestation publiée ne se rouvre pas.

## Résultats, impressions, exports

| Besoin                    | Action                                                                                                                                                                       |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Classement et note finale | Section **Classement** : rang, moyenne, pénalités, note finale, départage                                                                                                    |
| Feuilles papier / PDF     | **Impressions** : ordre de passage, classement, notes détaillées par juge, procès-verbal des cartons, bulletin d'un juge (choisir le juge) ; _Imprimer_ ou _Exporter en PDF_ |
| Fichiers                  | **Exports** : classement (CSV), détail par juge (CSV), résultats (JSON)                                                                                                      |
| Portée                    | _Validées et publiées_ (défaut) ou _Publiées seulement_                                                                                                                      |
| Public                    | Page de résultats de l'épreuve (`/competition/<id>/results` sur le serveur distant) : prestation en cours, suivante, résultats publiés                                       |

Règles de classement : une prestation incomplète ou éliminée n'est pas classée ; en laser, le départage
suit, dans l'ordre : absence de pénalité, meilleur N1, meilleur N2, puis décision du jury (« décision du
jury requise » à l'écran). Les fichiers n'utilisent que les **décisions** appliquées.

L'écran public ne montre jamais : un bulletin, un nom de juge, un signalement, un vote, une note provisoire.

**Projecteur.** Adresse `/competition/:id/ecran`, à copier dans la saisie distante, carte « Affichage public ».
En haut, la prestation en cours, ou la dernière note publiée jusqu'au prochain départ ; en bas, les résultats
publiés par pages de 10. Une note provisoire s'y lit « Provisoire », sans chiffre ni rang.

## Comptes et tablettes

Le poste du DT fait tout. Sur le réseau (mode Client-Serveur, [MODE_SERVEUR.md](../MODE_SERVEUR.md)), un
juge se connecte avec **son compte** :

1. Créez un compte par juge, avec un rôle donnant le droit de **saisie** (rôle _assistant_, ou un rôle
   personnalisé avec le droit de saisie sabre laser sur l'épreuve).
2. **Composez le jury avec les liens juge → compte** (opération `composeArtisticJury`, paramètre
   `accounts`) : un compte par juge, un juge par compte. Il n'y a pas encore d'écran pour les poser ;
   passez par le MCP ou l'API du contrat.
3. Un compte lié n'écrit, ne clôt et ne lit **que le bulletin de son juge**. Un juge sans compte lié n'est
   saisissable que depuis le poste du DT. Un compte de la Direction technique lié à un juge saisit pour
   ce juge seulement.
4. Hors Direction technique, un compte ne voit que **sa propre note** : ni les notes des autres juges, ni
   la note finale et le classement avant la validation de la prestation.

Décision : [ADR-0097](../adr/0097-escrime-artistique-comptes-juges.md).

**Pas encore livré** : la page de saisie dédiée aux tablettes (la feuille de juge du poste, servie par
l'application web du poste, [ADR-0060](../adr/0060-mode-serveur-application-web.md), s'en charge) ; les
chronométreurs ne sont pas liés à un compte ; la reprise et les conflits de saisie entre plusieurs
tablettes sont garantis par la révision du journal, sans essai terrain.

## Juges sur téléphone ou tablette, sans compte

Le juré n'a pas besoin d'un compte BPM : la saisie distante du poste du DT sert une page dédiée.

1. Démarrez la **saisie distante** de l'épreuve, composez le jury.
2. Dans l'écran de la saisie distante, volet **Jury artistique**, cliquez **Ouvrir l'accès par code** :
   un code de 10 signes par juge s'affiche, **une seule fois**. Remettez-le au juré (le serveur n'en garde
   que l'empreinte, en mémoire ; rien au journal). Un président qui ne note pas reçoit aussi un code.
3. Le juré ouvre l'adresse `/jury/` du volet (QR code possible), saisit son code et note **sa feuille**
   seulement. Les notes de ses pairs ne lui sont jamais montrées ; les envois sont rejoués sans doublon.
4. **Fermer l'accès**, recomposer le jury, régénérer les codes ou arrêter la saisie distante invalide les
   codes et ferme les pages ouvertes. Les codes ne survivent pas à un redémarrage du serveur.

5. **Président du jury** : une fois sa feuille ouverte, il voit aussi le panneau « Délibération »
   (incidents de cartons ; notes des pairs seulement après la clôture de ses bulletins) **ouvre un
   vote** et **accepte ou rejette** les incidents. La décision est journalisée à son nom (`jury:<juge>`). La **validation finale** et
   la **réouverture** restent au DT sur le poste ; un juré qui n'est pas président n'a pas ce panneau.
   Un président **qui ne note pas** n'a pas de feuille et ne compte pas dans le seuil : il voit les notes
   de chaque juge dès que ce juge a clos tous ses bulletins, et la note finale quand tous les ont clos.
6. **Jury nommé et présence** : l'onglet **Appairage** nomme chaque juge par un arbitre inscrit à l'épreuve
   et signale les jurés **connectés**. Le nom reste sur ce poste : ni journal, ni tablette, ni public.

Décisions : [ADR-0098](../adr/0098-escrime-artistique-saisie-distante-juges.md),
[ADR-0127](../adr/0127-conduite-epreuve-artistique.md) § 8. Les chronométreurs sur
téléphone ne sont pas livrés.

## Plan de secours

| Panne                              | Que faire                                                                                                                                                                             |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Réseau Wi-Fi coupé                 | Le DT saisit au poste : les bulletins papier des juges se reportent à la feuille de juge du poste (le poste local saisit pour n'importe quel juge). Aucun accès Internet n'est requis |
| Tablette d'un juge perdue          | Retirer ou changer le compte du juge dans l'écran des comptes ; ses bulletins restent au journal                                                                                      |
| Poste redémarré                    | Rien n'est perdu : l'état est rejoué depuis le journal de l'épreuve                                                                                                                   |
| Résultat contesté après validation | _Rouvrir la délibération_ avec un motif, corriger, valider de nouveau                                                                                                                 |
| Besoin d'un justificatif           | Exporter les PDF (_PV des cartons_, _Notes détaillées par juge_, _Bulletin d'un juge_) et le JSON des résultats                                                                       |
| Doute sur un calcul                | Comparer aux [cas de référence](ESCRIME_ARTISTIQUE_REGLES.md#cas-de-référence-ea-01-2304) ; contacter le référent de la discipline                                                    |

## Limites connues

- Règles classiques et arrondis des pénalités de durée/opposition **à confirmer** par un référent
  (voir [ESCRIME_ARTISTIQUE_REGLES.md](ESCRIME_ARTISTIQUE_REGLES.md)). Le lien de chaque constante à un
  article, une page et une version du règlement, et un cas chiffré validé par départage, restent à fournir.
- Pas de retour de test terrain signé par un référent : ce guide ne vaut pas validation officielle.
- Audio, restauration, logistique, billetterie et SACEM sont hors périmètre.

## Pour aller plus loin

- Décisions : [ADR-0087](../adr/0087-escrime-artistique-domaine-profils.md) (domaine, profils),
  [0088](../adr/0088-escrime-artistique-journal-contrat.md) (journal, contrat),
  [0089](../adr/0089-import-chore-prestation-artistique.md) (`.chore`),
  [0090](../adr/0090-escrime-artistique-deliberation-cartons.md) (délibération),
  [0091](../adr/0091-escrime-artistique-fichiers-resultats.md) (fichiers),
  [0092](../adr/0092-escrime-artistique-feuilles-pdf.md) (feuilles),
  [0093](../adr/0093-escrime-artistique-affichage-public.md) (écran public),
  [0097](../adr/0097-escrime-artistique-comptes-juges.md) (comptes et confidentialité).
- Opérations du contrat : [API_CONTRACT.md](../API_CONTRACT.md) et [MCP.md](../MCP.md) (`*_artistic_*`).

## Règlements génériques et personnalisés

_Paramètres → Règlements artistiques_ liste les officiels au format générique (Kata Laser 26-27,
Kata Laser 26-27 avec connexions, Chorégraphie Laser 26-27, Escrime Artistique FFE v4.1 r2), en lecture seule, et les règlements du poste.
Dupliquer un officiel donne une copie modifiable ; l'échange entre postes se fait par fichier `.choreg`.
Aucun nom de personne dans un règlement : il est copié dans chaque épreuve qui l'utilise.

À la création, le champ **Format de l'épreuve** propose les deux Kata, la Chorégraphie Laser 26-27 r2, le
classique r2 et les règlements personnalisés que BPM sait noter de bout en bout. L'épreuve garde sa propre copie, avec le nom
et la révision affichés à l'écran et sur les feuilles PDF : modifier ou supprimer le règlement ensuite n'y
change rien.

**Chorégraphie Laser 26-27 r2** : le juge choisit la difficulté de la phrase, puis un niveau (Faible,
Correct, Bon) pour les actions, les mouvements et la gestuelle ; la phrase s'enregistre au troisième
choix. N1 est sur 20, N2 (cinq critères) sur 10. Le chronométrage propose les pénalités de durée et
d'opposition de la catégorie ; le montant vient de l'écart relevé, un second relevé retenu remplace le
premier. Barème sans article validé : les résultats restent provisoires, l'écran public n'affiche ni note
ni rang. L'ancien _Sabre laser chorégraphié (ASL-FFE 2026-2027)_ reste disponible.

**Kata Laser 26-27** : deux passages, une cellule à la fois, à enregistrer par _Valider la cellule_.

- Passage 1 (technique, 75 points) : chaque passe est sans faute, fautive (chaque appui compte une
  faute) ou manquée. _Passes restantes sans faute_ remplit le reste.
- Passage 2 (engagement, 25 points) : trois critères par cellule. Avec le règlement _avec connexions_,
  chaque connexion déclarée se note 2, 1, 0, −1 ou _Non évalué_ (ne compte pas).
- La note sur 100 est ramenée sur 20. Pénalités et cartons s'affichent sur 20 : l'oubli de salut
  (10 sur 100) y vaut 2.
- L'ordre des formes et les connexions viennent du fichier `.chore`. Sans fichier, ou si une forme
  manque ou se répète : ordre du règlement, aucune connexion à noter. Pas de saisie à la main.
- Aucune durée connue : ni catégorie, ni chronométrage. Une copie avec une borne de durée est refusée.
- Le Livret 5 n'est pas validé : résultats provisoires, l'écran public n'affiche ni note ni rang.

Décision : [ADR-0125](../adr/0125-reglements-artistiques-generiques.md).

## Sabre laser artistique /20 (proposition 2026)

Format « Sabre laser artistique /20 » à la création de l'épreuve. Après inscription d'une prestation :
choisir la prestation, déclarer les éléments annoncés (type, cellules, valeur de base), puis noter.
La déclaration est figée dès que la prestation
commence ou au premier bulletin. Pas de chronométrage : un écart de durée se signale par un carton « durée ».
Élément non exécuté : « Phrase
manquante » (zéro annoté, après confirmation). Le juge choisit un niveau par élément et une note sur 3
par composante. Le résultat reste provisoire : l'écran public n'affiche ni note ni rang.
