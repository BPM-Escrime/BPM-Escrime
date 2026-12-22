# ADR-0083 — Abandon pendant un tour de poules d'un tireur issu d'une phase antérieure : classé dernier des tireurs de la phase (réglage `abandonLast`)

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-15). Amende l'[ADR-0043](0043-rapieres-briques-generiques.md) (F4d) et l'[ADR-0048](0048-entrees-directes-tableau-preliminaire.md) (« Classement final »), amendements écrits avec le lot de code ; amendée le 2026-12-15 (export HTML du Centre d'export hors de la règle, écart antérieur, #2823 ; page publique, #2824 ; validé par le mainteneur le 2026-12-15) ; amendée le 2026-12-16 (écart du Centre d'export fermé : CSV, JSON et HTML des résultats sur le classement final de l'écran, #2823 ; validé par le mainteneur le 2026-12-16) ; amendée le 2026-12-22 (écart de la page publique et du kiosque fermé, #2824 ; validé par le mainteneur le 2026-12-22).
- **Date** : 2026-12-15
- **Tickets** : #2816, #1948 ; précise [ADR-0043](0043-rapieres-briques-generiques.md) (F4d, classement final générique), [ADR-0048](0048-entrees-directes-tableau-preliminaire.md) (classement final « par phase atteinte ») ; s'appuie sur [ADR-0002](0002-couches-et-dependances.md), [ADR-0016](0016-retrait-reintegration-tireur.md), [ADR-0036](0036-formule-v2-arbre-par-phase.md), [ADR-0037](0037-deroule-genere-par-la-formule.md) (Q5), [ADR-0041](0041-controles-structure-mode-expert.md), [ADR-0047](0047-modeles-federaux-selection.md), [ADR-0082](0082-entrees-par-numero-de-serie.md)

## Contexte

- RS FFE 2025-2026, « Formule de l'épreuve nationale » : « Un tireur issu de l'épreuve
  qualificative qui abandonnerait pendant le tour de poules sera classé à la dernière place du
  classement de l'épreuve nationale. » La phrase figure en fleuret 19.2.1 (hommes M17 / M20,
  nationale de 98) et 23.2 (hommes seniors), en épée 19.2 (nationale de 96), 23.2 (hommes
  seniors) et 27.2 (vétérans hommes, avec qualificative au-delà de 84 engagés). Elle n'est pas
  en fleuret 19.1.1 (dames M17), cité par le ticket.
- Lecture retenue par le mainteneur le 2026-12-15 : « classement de l'épreuve nationale » est le
  classement des tireurs entrés dans la nationale, pas celui de toute la compétition. Le RS
  nomme partout deux épreuves (« Formule de l'épreuve qualificative », « Formule de l'épreuve
  nationale ») ; la puce qui précède dit « selon les résultats de cette dernière » pour la
  qualificative ; l'ensemble y est « la compétition » (9.1.2 : « seconde phase de la
  compétition »). Le tireur passe donc derrière tous les tireurs de la nationale, devant les
  éliminés de la qualificative.
- Déclencheur retenu par le mainteneur le 2026-12-15 : abandon en cours de poule (statut
  `ABANDONED` posé par `withdrawFencer`, ADR-0016, après le début d'un de ses matchs). Ne sont
  pas concernés : le forfait, le médical à l'appel (motif DNS), l'exclusion (au bas sans rang,
  F4d), l'abandon au tableau.
- Aujourd'hui (mesuré sur le modèle 23.2) : un forfait, un abandon ou un exclu du tour est mis
  à la fin du classement du tour (`appendForfeitFencers`), dans l'ordre des poules, puis
  `rankAfterStages` (Q5) place les tireurs de la nationale devant les éliminés des phases
  d'avant. Un abandon est donc déjà derrière les éliminés des poules de la nationale, mais
  mêlé aux forfaits et aux abandons des entrées directes, dans l'ordre des poules : un tireur
  issu de la qualificative peut finir devant une entrée directe forfait.
- En 19.2, tous les tireurs de la nationale viennent de la qualificative (32 des poules,
  64 du tableau) ; en 23.2 et en vétérans, une partie entre directement (numéro de série,
  classement FFE).
- Modèles livrés qui portent la mention « non géré » : fleuret 19.2.1, épée 19.2 et 23.2. Le
  fleuret 23.2 et l'épée vétérans 27.2 n'ont pas encore de modèle.

## Décision

**Réglage de la phase**

- On ajoute à une phase de poules (`kind: 'pool'`) le réglage facultatif `abandonLast: boolean`
  : un tireur issu d'une phase antérieure qui abandonne pendant ce tour de poules est classé à
  la dernière place des tireurs de cette phase.
- Absent ou `false` : classement inchangé (épreuves existantes, modèles non fédéraux).
- Refusé (`invalid_settings`, remarque `invalid_abandon_last`) sur un tour de poules sans
  phase de combat avant lui dans sa liste de phases (premier tour de la formule, d'une branche
  de scission ou d'une épreuve fille) : aucun tireur n'y vient d'une phase antérieure de cette
  liste. Refusé en relais (`team_brick_unsupported`) : le classement n'est pas celui de
  tireurs.

**Tireurs concernés**

- Issu d'une phase antérieure : tireur des poules du tour qui a joué une phase d'avant (tour de
  poules ou tableau arrêté clos). Les entrées `from: <phase>` (les 32 directs de 19.2, les X de
  23.2) et les qualifiés de la phase précédente le sont ; une entrée `from: 'initial'` (numéro
  de série ou places de l'ordre d'entrée) ne l'est pas : elle ne joue aucune phase avant la
  sienne (ADR-0048, ADR-0082).
- Abandon pendant le tour : retrait pour abandon posé dans les poules du tour (statut
  `ABANDONED` du tireur dans sa poule, écrit par `withdrawFencer` en poule seulement, pas au
  tableau), statut courant toujours `ABANDONED`, motif autre que DNS.
- Une réintégration (`reinstateFencer`, ADR-0016) rend le statut : le tireur n'est plus
  concerné, le classement se recalcule.

**Place au classement final**

- Les tireurs concernés sont placés juste après le dernier autre tireur entré dans la phase
  (éliminés des poules, forfaits et abandons non concernés compris), devant les éliminés des
  phases d'avant (tableau arrêté, poules de la qualificative : Q5 inchangé).
- Plusieurs tireurs concernés : dans l'ordre d'entrée de la phase (le classement de la
  qualificative, d'après lequel ils ont été placés dans les poules), une place chacun, sans ex
  aequo.
- Un exclu reste au bas sans rang (F4d), derrière eux ; les rangs sont renumérotés comme
  aujourd'hui.

**Une seule règle, dans le domaine** (ADR-0002, F4d)

- Une fonction pure de `shared/domain` calcule les tireurs concernés (formule, poules du tour,
  entrées, statut courant) et une autre les place ; `originFinalRanking` l'applique. C'est le
  passage commun de l'écran (`resultsRanking`) et du moteur (`resultsData`) : classement à
  l'écran, PDF, CSV et FFF de l'écran des résultats ; FFF, XML (profils `ffe` et `fie`,
  ADR-0076), PDF et CSV du moteur, publication GREG / FTP et outils MCP qui lisent les résultats
  suivent la même règle ; l'export XML de l'écran aussi, construit par le moteur (`getResultsXml`,
  ADR-0076) ; le Centre d'export aussi (CSV, JSON et HTML des résultats), sur le classement final
  de l'écran des résultats (#2823). _(Amendé le 2026-12-15 ; validé par le mainteneur :
  remplace « classement à l'écran, PDF, CSV, FFF, XML (profils `ffe` et `fie`, ADR-0076),
  publication GREG / FTP et outils MCP qui lisent les résultats suivent la même règle. » ;
  amendé le 2026-12-16, validé par le mainteneur : remplace « L'export HTML du Centre d'export
  part du classement brut des poules et ne la suit pas : écart antérieur (il ne suit déjà ni Q5
  ni l'ADR-0039), hors de cette ADR, #2823. »)_
- Le statut écrit dans les exports ne change pas (abandon : `A` dans le XML `ffe`, motif
  médical dans le profil `fie`) ; seul le rang change.
- Le classement du tour de poules (qualification, affichage du tour) ne change pas : la règle
  porte sur le classement final seulement.

**Formule, écran, MCP, modèles**

- Les contrôles de formule (`formulaV2Issues`, `teamFormulaIssues`) valident le réglage ;
  l'éditeur de formule le propose sur la carte d'une phase de poules précédée d'une phase de
  combat (mode expert, comme les entrées directes, ADR-0041), pas en relais. Le verrou S6 ne s'applique pas : le réglage ne touche que le classement final, qui
  se recalcule.
- `updateCompetitionFormula` et `getCompetitionFormula` le portent ; description du contrat et
  `docs/MCP.md` (`npm run docs:mcp`).
- Les modèles FFE fleuret 19.2.1, épée 19.2 et épée 23.2 posent `abandonLast: true` sur la phase
  `nationale` ; leur référence remplace « non géré » par la règle (ADR-0083). Les futurs modèles
  fleuret 23.2 et épée vétérans 27.2 la poseront aussi. `docs/FORMULES.md` suit.

**Amendements écrits avec le lot de code**

- [ADR-0043](0043-rapieres-briques-generiques.md), F4d, « Classement final générique » : « le
  tableau, puis les non-qualifiés dans l'ordre des poules » reçoit l'exception de cette ADR.
- [ADR-0048](0048-entrees-directes-tableau-preliminaire.md), « Classement final » : un tireur
  entré par une entrée `from: <phase>` qui abandonne pendant le tour d'une phase à
  `abandonLast` suit cette ADR.

## Conséquences

- Pas de migration de schéma, pas de nouvel événement : la formule vit dans les réglages de
  l'épreuve, le retrait garde ses événements (ADR-0016), le classement final est calculé.
- Une épreuve en cours ou terminée qui reçoit le réglage (modèle appliqué, formule modifiée)
  voit son classement final recalculé ; les résultats déjà publiés ne bougent pas tant qu'ils
  ne sont pas republiés.
- La page publique et le kiosque (`publicFinalResults`,
  `src/main/remote/routes/resultsRoutes.ts`) suivent cette règle et Q5 (ADR-0037) : ils passent
  par `originFinalRanking`, comme `resultsData`.
  _(Amendé le 2026-12-22 : remplace « Écart existant, hors de cette ADR : la page publique et le
  kiosque (`publicFinalResults`, `src/main/remote/routes/resultsRoutes.ts`) appellent
  `finalRanking` sur le classement de l'état sans `originFinalRanking` ; ils ne suivent déjà pas
  Q5 (ADR-0037). Ticket #2824. », écart fermé par #2824.)_
- Tests attendus : domaine (tireurs concernés : entrée `initial` exclue, entrée `from: <phase>`
  et qualifiés inclus, forfait, DNS, exclusion et abandon au tableau exclus ; placement après
  les forfaits et abandons d'entrées directes, devant les éliminés d'avant ; plusieurs abandons
  dans l'ordre d'entrée ; réglage absent : inchangé ; refus du réglage) ; moteur (épreuve 23.2
  de bout en bout : abandon d'un X et d'une entrée FIE, classement de `resultsData`, FFF et XML
  `ffe` / `fie`) ; MCP (`update_competition_formula`, résultats) ; éditeur ; modèles.

## Alternatives écartées

- **Dernier de toute la compétition (derrière les éliminés de la qualificative)** : le RS dit
  « classement de l'épreuve nationale », pas « de la compétition » ; le tireur finirait derrière
  des tireurs qu'il a devancés pour se qualifier. Écarté par le mainteneur.
- **Règle appliquée à tout abandon, sans réglage** : le RS la limite à certaines formules et aux
  tireurs issus de la qualificative ; une épreuve régionale garde le classement générique.
- **Ex aequo à la dernière place** : le RS dit « la dernière place » au singulier ; l'ordre
  d'entrée départage sans perte de points pour les autres.
- **Règle dans le classement du tour de poules** : elle changerait la qualification et
  l'affichage du tour, que le RS ne vise pas.
- **Déclencheur élargi au forfait ou au médical à l'appel** : écarté par le mainteneur (abandon
  en cours de poule seulement).
