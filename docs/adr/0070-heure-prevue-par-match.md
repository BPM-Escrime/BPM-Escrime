# ADR-0070 — Heure prévue de chaque match : requête `getMatchSchedule`, même appel du planificateur que l'onglet Salle, écran du DT seul

- **Statut** : Proposée. Principes validés par le mainteneur le 2026-12-12 (réponses ci-dessous), avant le code ; acceptée au merge de la PR de #2473 (revue du mainteneur) _(Amendé le 2026-12-15, validé par le mainteneur après le contrôle ADR du lot 1 de #2702 : les épingles du plan publié lues par `getMatchSchedule`, §2 — [ADR-0079](0079-plan-publie-journee.md).)_ ; amendée le 2026-12-25 par l'[ADR-0118](0118-epreuve-sur-plusieurs-journees.md) (§2 : épreuve répartie sur des journées ; validé par le mainteneur le 2026-12-25 (« Valider et merger », PR #3018), à effet avec le lot qui la livre)
- **Date** : 2026-12-12
- **Tickets** : #2473 ; s'appuie sur l'[ADR-0067](0067-onglet-salle-etat-temporel-journee.md)
  (planificateur recalé, `getDayTimeline`) et l'[ADR-0069](0069-vue-plan-salle-journee.md) (plan
  de la journée, blocs par piste) ; renvoie à #2702 (plan publié, convocations, écrans publics)

## Contexte

- Le planificateur de journée place des **blocs** : une poule, un tour de tableau (ADR-0069 §2).
  L'onglet Salle les montre ; l'écran d'une épreuve ne sait pas à quelle heure aura lieu un match
  donné.
- #2473 demande une heure prévue sur chaque match, calculée depuis les durées de référence (#1965)
  et les pistes, recalée en direct.
- Le mainteneur ne veut pas encore diffuser ces heures (écrans publics, tablettes, PDF) : elles
  restent une aide au DT tant que l'estimation n'a pas été éprouvée en salle (#2702).

## Décision

### 1. Règle : l'heure d'un match se déduit du bloc qui le contient (réponse 3)

- Règle pure dans `shared/domain/dayTimeline` (ADR-0002), à partir des blocs du plan de la journée
  (le **même appel** du planificateur que `estimatedEnd` et le champ `plan`, ADR-0067
  Conséquences, ADR-0069 §2) et des matchs de l'épreuve.
- **Poule** (bloc `<épreuve>:pool:<n>`, n-ième poule par numéro) : ses matchs non réglés, dans
  l'ordre des matchs de la poule ; le k-ième (k = 0, 1…) **de sa série** est prévu à début du
  bloc + k × durée unitaire de poule. Une poule ordinaire a une seule série ; une poule dédoublée
  en a une par piste ([ADR-0074](0074-poule-dedoublee.md) §2, §6 ; _aligné le 2026-12-12, validé
  par le mainteneur avant le code de #2714 : remplace « le k-ième (k = 0, 1…) est prévu à début
  du bloc + k × durée unitaire de poule »_).
- **Tour de tableau** (bloc `<épreuve>:T<N>` ; la petite finale va avec la finale) : ses matchs
  réels non joués (exempts exclus), dans l'ordre du tableau ; ils se partagent les pistes du bloc
  par vagues : le k-ième est prévu à début du bloc + ⌊k ÷ largeur⌋ × durée unitaire de tableau.
  Largeur : pistes du bloc, sinon arbitres qu'il occupe (bloc commencé sans piste connue,
  ADR-0069 §3), au moins 1.
- Recalage en direct : un bloc commencé part de maintenant (ADR-0067 §3), un match réglé sort de
  la liste. Un match **en cours** (poule : statut « en cours » ; tableau : score commencé, pas de
  vainqueur) garde son rang (il occupe la piste) mais n'a pas d'heure prévue.
- Pas d'heure pour un match sans bloc (épreuve terminée, par équipes, sans piste, tableau des
  places hors du tableau principal) : l'écran n'affiche rien.

### 2. Contrat : requête `getMatchSchedule` (réponse 4)

- Nouvelle requête du contrat (`contractStation.ts`) : entrée `{ competitionId }`, sortie
  `{ dayId: string | null, now, matches: Record<matchId, ISO> }`. Nommage ADR-0008 (`get…`).
- Le moteur lit les mêmes faits que `getDayTimeline` pour la journée de l'épreuve _(amendé le 2026-12-25, [ADR-0118](0118-epreuve-sur-plusieurs-journees.md) §4, validé par le mainteneur le 2026-12-25 (« Valider et merger », PR #3018) : épreuve répartie : la journée du jour, sinon la première ; `dayId` est le sien)_ (un seul
  chemin de lecture, partagé), appelle le planificateur une fois (deux passes quand un arbitre
  de la journée tire, [ADR-0071](0071-tireur-deux-epreuves-arbitre-qui-tire.md) §4 : la seconde, seule servie, est la même que celle de
  `getDayTimeline`), puis la règle du §1 pour l'épreuve demandée.
- Droit `station:admin` : **jamais sur le réseau** (`WS_READ_PERMISSIONS`), pas d'outil MCP
  (ADR-0022 : aucune exception nouvelle). `getMatchSchedule` n'écrit rien et n'a ni journal, ni
  table, ni migration propres ; il lit les épingles du plan publié (migration 60,
  [ADR-0079](0079-plan-publie-journee.md) §4). _(Amendé le 2026-12-15, validé par le mainteneur
  après le contrôle ADR du lot 1 de #2702 : remplace « Pas d'écriture, pas de journal, pas de
  migration. ».)_
- Épreuve inconnue : `competition_not_found`. Épreuve hors journée : `dayId` null, `matches` vide
  (réponse 2).

### 3. Écran du DT seul (réponse 1)

- L'heure prévue s'affiche, en « ≈ HH:MM », sur la liste des matchs de poule et les cartes du
  tableau de l'écran de l'épreuve ; seulement pour un match ni joué ni en cours.
- Relue toutes les 30 s et au retour sur la fenêtre (le calcul porte sur la journée entière ;
  l'onglet Salle reste à 5 s).
- Rien sur le réseau ni à l'impression : écrans publics, tablettes d'arbitre, feuilles de poule,
  PDF et convocations restent à #2702.

## Conséquences

- Une opération de plus dans le contrat du poste : `contractStation.ts`, `docs/API_CONTRACT.md`,
  liste des refus réseau (`wsLocalRefusal.test.ts`).
- Le moteur factorise la lecture des faits de la journée entre `getDayTimeline` et
  `getMatchSchedule` : les deux donnent la même estimation pour un même instant.
- L'heure reste approchée (ADR-0067 Conséquences, ADR-0069) : un tour de poules, ordonnancement
  par liste, durée unitaire moyenne.
- Tests : domaine (règle du §1 : ordre de poule, vagues du tableau, en cours, réglés, recalage) ;
  moteur (`getMatchSchedule` par le contrat, hors journée, épreuve inconnue, même instant que
  `getDayTimeline`) ; écran (liste des matchs de poule, carte du tableau).

## Réponses du mainteneur (2026-12-12, avant le code)

1. **Affichage** : écran du DT seul (liste des matchs de poule, cartes du tableau). Écrans
   publics, tablettes et PDF : #2702.
2. **Épreuves** : celles d'une journée ; une épreuve hors journée n'affiche rien.
3. **Granularité** : heure par match (ordre de la poule ; vagues du tableau), recalée en direct.
4. **Contrat** : nouvelle requête `getMatchSchedule`, droit `station:admin`.

## Alternatives écartées

- Étendre `getDayTimeline` — les heures de tous les matchs de la journée relues toutes les 5 s
  par l'onglet Salle, et l'écran d'une épreuve devrait lire la journée entière.
- Heure du bloc seulement — tous les matchs d'une poule à la même heure : peu utile au DT.
- Planifier aussi une épreuve hors journée — deuxième source de pistes à définir ; reporté.
- Droit `competition:read` — servirait les heures sur le réseau (tablettes) : contraire à la
  réponse 1.
