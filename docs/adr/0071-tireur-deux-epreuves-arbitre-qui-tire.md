# ADR-0071 — Tireur inscrit dans deux épreuves du jour, arbitre qui tire : identité commune, alertes du plan, arbitre retiré pendant sa poule

- **Statut** : Proposée. Principes validés par le mainteneur le 2026-12-12 (réponses ci-dessous),
  avant le code ; acceptée au merge de la PR de #2701 (revue du mainteneur)
  _(Amendé le 2026-12-24, validé par le mainteneur : §4, l'écran passe par `assignReferees`,
  #2975.)_
- **Date** : 2026-12-12
- **Tickets** : #2701 ; s'appuie sur l'[ADR-0068](0068-indisponibilites-datees-journee.md)
  (fenêtres d'indisponibilité des arbitres), l'[ADR-0069](0069-vue-plan-salle-journee.md) (plan
  de la journée, alertes) et l'[ADR-0014](0014-affectation-arbitres-moteur-unique.md) (affectation
  des arbitres) ; lié à #1958, #2427

## Contexte

- Un tireur s'inscrit souvent dans deux épreuves du même jour (M15 et M17, individuel et
  équipes). Un arbitre peut tirer lui-même dans une épreuve de la journée.
- Le planificateur (`planDay`) ne connaît que des effectifs : il peut placer les poules d'un même
  tireur en même temps sur deux pistes. L'affectation des arbitres peut donner une poule à un
  arbitre pendant la sienne.
- Aucune donnée ne relie deux inscriptions d'une même personne : chaque épreuve a ses propres
  fiches de tireurs et d'arbitres.

## Décision

### 1. Identité d'une personne entre deux épreuves (réponses 1 et 2)

- Règle pure, seule pour tireurs et arbitres (`shared/domain/fencers/personIdentity.ts`) :
  - **même licence** (espaces retirés, casse ignorée) → même personne ;
  - deux licences présentes et différentes → personnes différentes ;
  - sinon (au moins une licence absente) : même nom, même prénom (casse, accents, espaces,
    tirets et apostrophes ignorés : « Le Roux » = « LEROUX », « Jean-Luc » = « Jean Luc ») **et** même date de naissance, les trois connus des deux côtés.
- **Arbitre qui tire** : lien automatique par la même règle, entre l'arbitre de la journée et les
  tireurs des épreuves de la journée. Aucune date de naissance n'est enregistrée pour un arbitre
  (ni de journée, ni d'épreuve) : en pratique, le lien passe par la **licence** ; sans licence,
  pas de lien (prudence : un homonyme ne retire pas un arbitre).
- Pas de schéma, pas de saisie, pas de migration.
- Tireurs considérés : ceux d'une épreuve individuelle de la journée, non retirés (abandon,
  forfait, exclusion). Les épreuves par équipes restent hors du planificateur (ADR-0067).

### 2. Créneaux d'un tireur, lus dans le plan de la journée

- **Créneau de poule** (certain) : le bloc de sa poule si les poules de l'épreuve sont tirées ;
  sinon, tout le tour de poules de l'épreuve (du premier début à la dernière fin).
- **Créneau de tableau** (conditionnel) : tant qu'il peut encore entrer ou rester au tableau (ni
  retiré ni éliminé en poules, ni battu dans un match du tableau déjà décidé, même avant la
  clôture du tour), du début du premier tour au dernier tour planifié de l'épreuve.
- Un créneau déjà fini (fin ≤ maintenant) ne compte plus.

### 3. Tireur commun à deux épreuves : alerte seulement (réponse 3)

- Le plan **ne change pas** : pas de contrainte nouvelle dans `planDay`.
- Alerte `fencer_overlap` du plan (champ `plan.alerts` de `getDayTimeline`, ADR-0069 §2) quand
  deux créneaux d'une même personne dans deux épreuves se chevauchent, repos entre deux tours
  compris (`dayRestMinutes`) : nom affiché (« T. Roux »), les deux épreuves et leurs blocs, début
  du chevauchement, `certain` (deux créneaux de poule) ou non (un créneau de tableau).
- Écart assumé au critère du ticket « le planificateur ne place pas deux blocs simultanés pour
  un même tireur » : choix du mainteneur (réponse 3), le DT tranche sur l'alerte.

### 4. Arbitre qui tire : retiré pendant sa poule et 20 min avant (réponse 4)

- **Poules (dur)** : fenêtre d'indisponibilité `[début du créneau de poule − 20 min, fin[`,
  motif `fencing`, **calculée** à chaque lecture (jamais écrite en base).
- Elle s'ajoute aux fenêtres de l'ADR-0068 pour les trois lecteurs, par la même règle :
  - le planificateur (capacité de l'arme, charge des arbitres) ;
  - l'affectation automatique et à la main (`assignReferees`, `assignReferee`) : arbitre écarté,
    avertissement « tire en … à HH:MM » (heure de son créneau de tireur) ;
  - l'affectation de l'écran (`RefereeManager`) passe par `assignReferees` : même règle ; sa
    mention de présence (`listRefereeAbsences`) donne la fenêtre, échauffement compris, et son
    motif : « Indisponible HH:MM–HH:MM (tire) » ; _(Amendé le 2026-12-24, validé par le
    mainteneur, #2975 : remplace « l'affectation de l'écran (`listRefereeAbsences`) : arbitre
    écarté par la même règle ; sa mention de présence donne la fenêtre, échauffement compris, et
    son motif : « Indisponible HH:MM–HH:MM (tire) » ; ».)_
  - l'écran de la journée (alerte `referee_fencing`).
- Le créneau de poule vient du plan, qui dépend de la capacité : **deux passes** du planificateur
  dans `dayPlanOf`, la première pour les créneaux, la seconde (avec les fenêtres `fencing`) fait
  foi. Un seul résultat servi : `estimatedEnd`, `plan` et `getMatchSchedule` lisent la seconde
  (ADR-0069 §2, ADR-0070 §1). Les créneaux de l'arbitre qui tire sont ceux de la première passe,
  pour les quatre lecteurs (capacité et charge, affectation, `listRefereeAbsences`, alerte) :
  mêmes heures partout, même si la seconde passe décale sa poule.
- **Tableau (souple)** : pas de retrait ; alerte `referee_fencing` non certaine tant qu'il peut
  encore tirer au tableau.

### 5. Contrat

- Pas d'opération nouvelle. `getDayTimeline` sert les deux nouvelles alertes dans `plan.alerts` ;
  `listRefereeAbsences` sert aussi les fenêtres `fencing` (motif en sortie seulement, refusé à
  l'écriture : `addDayUnavailability` garde ses motifs).
- Données personnelles : le nom d'un tireur (initiale du prénom, nom) dans une alerte, sur le poste
  du DT et l'outil MCP local `get_day_timeline`, qui lisent déjà les tireurs (`list_fencers`).
  Jamais sur le réseau (`station:admin`, ADR-0022).

### 6. Amendements des ADR acceptées (validés par le mainteneur le 2026-12-12, après un premier contrôle ADR du code de #2701, avant tout push)

- [ADR-0067](0067-onglet-salle-etat-temporel-journee.md) §2 : nom court dans les deux alertes,
  aussi pour l'outil MCP local `get_day_timeline` ; Conséquences : une ou deux passes du
  planificateur par lecture.
- [ADR-0068](0068-indisponibilites-datees-journee.md) §1 : motif `fencing`, lecture seule.
- [ADR-0069](0069-vue-plan-salle-journee.md) §2 : alertes `fencer_overlap` et `referee_fencing` ;
  §3 : charge des arbitres avec les créneaux des arbitres qui tirent (nouveaux faits lus par le
  moteur) ; Conséquences : seconde passe.
- [ADR-0070](0070-heure-prevue-par-match.md) §2 (en revue) : texte aligné sur les deux passes.

## Conséquences

- Les heures estimées tiennent compte des arbitres qui tirent ; les fins estimées peuvent reculer.
- Deux passes du planificateur par lecture de la journée : coût doublé, sans écriture.
- Écran : deux libellés d'alerte de plus dans la vue Plan (10 langues).

## Réponses du mainteneur (2026-12-12)

1. Identité d'un tireur : licence, sinon nom + prénom + date de naissance.
2. Lien arbitre ↔ tireur : automatique, même règle, sans schéma ni saisie.
3. Tireur commun à deux épreuves : alerte seulement, le plan ne change pas.
4. Arbitre qui tire : indisponible pendant sa poule (sa poule si tirée, sinon tout le tour) et
   20 min avant, dur ; au tableau, alerte souple tant qu'il est qualifié.
5. Amendements (après le premier contrôle ADR) : nom court autorisé dans les deux alertes, MCP
   local compris (ADR-0067) ; deux passes du planificateur (ADR-0067, ADR-0070) ; motif `fencing`
   (ADR-0068) et deux alertes (ADR-0069).

## Alternatives écartées

- Déclaration manuelle du lien arbitre ↔ tireur : exacte, mais colonne, migration et commande.
- Poules disjointes imposées au planificateur, ou épreuves en série : écartées par le mainteneur
  (réponse 3).
- Fenêtres `fencing` écrites en base : elles suivraient mal le recalage du plan.
