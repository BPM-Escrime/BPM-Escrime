# ADR-0041 — Contrôles de structure de la formule (S1 à S6) en direct, mode expert de l'éditeur

- **Statut** : Acceptée (validée par le mainteneur le 2026-11-26) ; amendée le 2026-11-27 (S6 : qualification menant à une phase commencée verrouillée, validé par le mainteneur) ; amendée le 2026-11-27 (S6 : qualification sortant d'un tour de poules clos verrouillée, validé par le mainteneur) ; amendée le 2026-11-27 (S6 : mode d'un tableau tiré verrouillé, verrou aussi par les réglages plats, validé par le mainteneur) ; amendée le 2026-11-28 (S6 : avancement d'une épreuve par équipes lu dans les rencontres d'équipe, validé par le mainteneur) ; amendée le 2026-11-28 (S6 : mode de tirage d'un tableau tiré verrouillé, ADR-0045 ; validé par le mainteneur) ; amendée le 2026-11-28 (S6 : borne `placesUpTo` d'un tableau tiré verrouillée, ADR-0046 ; validé par le mainteneur) ; amendée le 2026-11-29 (S2, S3 et S4 avec les entrées directes et l'effectif cible, ADR-0048 ; validé par le mainteneur) ; amendée le 2026-11-29 (S2 réécrit avec le tableau qui suit un tableau arrêté ; validé par le mainteneur) ; amendée le 2026-11-29 (S6 : `entries` et `target` d'une phase commencée verrouillés, ADR-0048 ; validé par le mainteneur) ; amendée le 2026-12-12 (S6 : classement de clôture `ranking` d'un tour de poules clos verrouillé ; mode expert : classement par cumul des tours, [ADR-0036](0036-formule-v2-arbre-par-phase.md), #2735 ; validé par le mainteneur) ; amendée le 2026-12-12 (S6 : `stripsPerPool` d'un tour de poules tiré verrouillé, ADR-0074 §1 ; validé par le mainteneur avant le code de #2714) ; amendée le 2026-12-14 (avertissement de la simulation : tour de poules impossible à répartir, poules approchées ; #2677 ; validé par le mainteneur le 2026-12-14) ; amendée le 2026-12-14 (consolante `plate` figée une fois le tableau tiré, ADR-0078 ; validé par le mainteneur) ; amendée le 2026-12-15 (mode expert : répartition par niveau et par rang, [ADR-0081](0081-poules-de-niveau-par-rang.md) ; validé par le mainteneur)
- **Date** : 2026-11-26
- **Tickets** : #2013 (étape F, lot F2 ; questions Q17, S1 à S6), #1948, #2735 (classement par cumul des tours), #2677 (tour de poules impossible dans la simulation) ; précise [ADR-0036](0036-formule-v2-arbre-par-phase.md) (grammaire de la frise), [ADR-0032](0032-formule-interface-unique-apercu.md) (éditeur unique, aperçu), [ADR-0012](0012-formule-domaine.md) (validation)

## Contexte

- Le domaine juge la formule (`formulaV2Issues`) ; le moteur refuse une formule fautive à
  l'écriture (`writeFormula`, `invalid_settings`). L'écran ne montre ce refus qu'à
  l'enregistrement, par une notification ; seule la scission affiche ses erreurs en direct.
- État des contrôles de #2013 : S2 fait ; S1 et S5 partiels (dernière phase non retirable,
  une phase par branche) ; S3, S4 et S6 absents. Avertissements : exempts > 50 % fait ; poules
  de moins de 4 (seuil actuel : 3), moins de 4 qualifiés absent, plus de 3 tours affiché
  seulement dans l'ancien onglet.
- L'éditeur n'a pas de niveaux : scission, Tour Quest et tableau arrêté sont proposés à tous.
  Le réglage d'épreuve `expertMode` ne règle que pistes et arbitres.
- Arbitrage du 2026-11-26 : contrôles en direct sur la phase fautive ; mode expert selon le
  tableau de #2013, préférence du poste (Q17).

## Décision

**Contrôles de structure, dans le domaine**

- `formulaV2Issues(formula, scope, progress?)` rend des remarques **situées** :
  `{ code, phase, message }` (`phase` : clé de la frise, `pool-0`, `tableau`, `split`…, ou
  `null` pour la formule entière), bloquantes. Le moteur les applique comme aujourd'hui
  (`invalid_settings`), l'écran les affiche sur la carte de la phase, le MCP les reçoit dans
  le message de refus.
  - **S1** : au moins une phase de combat (tour de poules, Tour Quest ou tableau) dans la
    formule et dans chaque branche.
  - **S2** : tableau arrêté suivi d'un tour de poules, d'une scission ou d'un tableau (ADR-0048),
    tableau complet jamais suivi, place de la scission. _(Amendé le 2026-11-29 : remplace
    « inchangé (tableau arrêté suivi, tableau complet jamais suivi, place de la scission) ».)_
  - **S3** : quand la règle de qualification fixe un nombre (`fixed_count`, `fixed_bracket`,
    `take` d'une branche), ce nombre suffit à la phase suivante : au moins `sizeMin` pour un
    tour de poules, au moins 2 pour un tableau, plus de `stopAt` pour un tableau arrêté. Un
    pourcentage dépend de l'effectif : avertissement de la simulation, pas de blocage. Le nombre
    d'entrants d'une phase compte ses entrées directes, et un effectif cible (`target`) doit être
    atteignable et compatible avec la phase (S3, S4 ; ADR-0048, _amendé le 2026-11-29 : ajoute
    les entrées directes et l'effectif cible_).
  - **S4** : ce nombre est compatible avec la phase suivante : il se répartit en poules de
    `sizeMin` à `sizeMax` ; la somme des `take` d'une scission par rang reste sous l'effectif
    connu.
  - **S5** : chaque branche se termine par une phase qui classe (tour de poules ou tableau
    complet), jamais par un tableau arrêté.
  - **S6** : avec `progress` (tours joués, tableau tiré, étapes closes, scission faite, lu dans
    l'état de session par le moteur et par l'écran ; pour une épreuve par équipes, dans les
    rencontres d'équipe tirées, poules et tableau, par le même calcul côté moteur et côté écran,
    [ADR-0024](0024-tableaux-separes-equipes-moteur.md), [ADR-0044](0044-equipes-formule-v2.md) ;
    _amendé le 2026-11-28 : remplace « lu dans l'état de session par le moteur et par l'écran) »_),
    une phase commencée ne se retire pas, ne
    change pas de nature, et rien ne s'insère avant elle ; la règle de qualification qui sort
    d'un tour de poules clos (`closePoolRound`), ou qui mène à une phase commencée, ne change
    plus ; le mode d'un tableau tiré (petite finale, « toutes les places » et sa borne `placesUpTo`, [ADR-0046](0046-toutes-les-places-equipes-export.md), mode de tirage, [ADR-0045](0045-tirage-du-tableau.md), consolante `plate`, [ADR-0078](0078-consolante.md) ; _amendé le 2026-12-14 : remplace « mode de tirage, [ADR-0045](0045-tirage-du-tableau.md)) non plus » par la même liste suivie de la consolante_) non plus, ni les entrées directes
    (`entries`) et l'effectif cible (`target`) d'une phase commencée
    ([ADR-0048](0048-entrees-directes-tableau-preliminaire.md) ; _amendé le 2026-11-29 : ajoute
    `entries` et `target`_), ni le classement de clôture (`ranking`,
    [ADR-0036](0036-formule-v2-arbre-par-phase.md)) d'un tour de poules clos, ou du dernier tour
    une fois la phase suivante commencée, tableau tiré ou scission faite (_amendé le 2026-12-12, #2735 : remplace « et l'effectif cible (`target`) d'une phase commencée (ADR-0048). Ses autres réglages », ajoute le classement de clôture `ranking`_), ni les pistes par poule (`stripsPerPool`) d'un tour de poules tiré
    ([ADR-0074](0074-poule-dedoublee.md) §1 ; _amendé le 2026-12-12 : ajoute `stripsPerPool`_). Ses autres
    réglages restent soumis aux règles actuelles (Q15), par la formule comme par les réglages
    plats (`updateCompetitionSettings`). _(Amendé le 2026-11-27 :
    remplace « Ses réglages restent soumis aux règles actuelles (Q15). » ; le classement final
    relit la formule, la coupe doit rester celle du tirage. Amendé à nouveau le 2026-11-27 :
    remplace « la règle de qualification qui mène à une phase commencée ne change plus » ; les
    éliminés d'un tour clos sont fixés dès la clôture. Un tableau arrêté clos n'est pas
    concerné. Amendé une troisième fois le 2026-11-27 : remplace « ne change plus. Ses autres réglages
    restent soumis aux règles actuelles (Q15). » ; le mode d'un tableau tiré suit l'ADR-0043 (F4b :
    modifiable tant que le tableau n'est pas tiré, pour toutes les épreuves), et les réglages
    plats ne contournent pas le verrou. Amendé le 2026-11-28 : remplace « (petite finale, « toutes les
    places ») » ; le mode de tirage de l'ADR-0045 est un mode du tableau. Amendé le 2026-11-28 (ADR-0046) : remplace
    « « toutes les places », mode de tirage » ; la borne des places tirées est un mode du tableau.)_
- **Avertissements**, non bloquants, rendus par la simulation (`simulateFormula`) et affichés
  dans l'aperçu : plus de la moitié d'exempts au premier tour du tableau, poules de moins de 4,
  moins de 4 qualifiés, plus de 3 tours de poules, tour de poules impossible à répartir.
  _(Amendé le 2026-12-14, #2677 : remplace « moins de 4 qualifiés, plus de 3 tours de poules. ».)_
- **Tour de poules impossible à répartir** _(ajouté le 2026-12-14, #2677)_ : l'effectif
  simulé d'un tour de poules après le premier est inférieur à `sizeMin`, ou ne se répartit pas
  en poules de `sizeMin` à `sizeMax` (même règle que S4 et que l'écran de l'épreuve,
  `poolRoundBlock`, qui bloque alors le tirage de ce tour). C'est le cas d'un effectif plus
  petit que celui prévu par le modèle (par exemple 32 tireurs, tous entrés directement dans une
  nationale en poules de 7), ou sans aucun tireur (tous entrés directement plus loin : la phase
  est montrée non jouée, et l'avertissement est donné). Le premier tour n'est pas concerné : il se tire toujours, en poule
  unique au besoin (FIE o.118.4). La simulation :
  - avertit que ce tour ne pourra pas être tiré ;
  - approche les poules sans dépasser `sizeMax` : le plus petit nombre de poules de
    `sizeMax` au plus, de tailles égales à un près (32 en poules de 7 : 7-7-6-6-6), et une poule
    unique sous `sizeMin`. Le nombre de matchs et la durée restent plausibles ; la formule n'est
    pas changée.

**Écran**

- L'éditeur juge la formule à chaque changement par les mêmes fonctions ; une remarque
  bloquante s'affiche sur la carte de sa phase (ou en tête pour la formule entière) et grise
  « Enregistrer ». Le refus du moteur reste le dernier rempart.

**Mode expert de l'éditeur (Q17)**

- Préférence du poste `formulaExpert` (réglages du poste, `updateStationSettings`), éteinte
  par défaut. Elle ne change que ce que l'éditeur propose ; une formule reste valide quel que
  soit le mode.
- Niveau simple : tours de poules, tableau complet, réglages courants (taille des poules,
  scores, durées, qualification, petite finale).
- Mode expert, en plus : scission, Tour Quest, tableau arrêté, réglages avancés (ex aequo à la
  barre, répartition et classement par cumul des tours, ordre des matchs, répartition par
  niveau et par rang, barème à zones).
  _(Amendé le 2026-12-12 : remplace « répartition par cumul des tours », #2735.)_ _(Amendé le
  2026-12-15 : remplace « ordre des matchs, barème à zones) » par « ordre des matchs, répartition par niveau et par rang, barème à zones) », [ADR-0081](0081-poules-de-niveau-par-rang.md).)_
- Une formule ouverte qui contient une brique ou un réglage expert rallume le mode expert pour
  cette édition, sans changer la préférence.
- Le réglage d'épreuve `expertMode` (pistes, arbitres) reste distinct.

## Conséquences

- Lot F2 : domaine (S1, S3 à S6, remarques situées), simulation (avertissements), éditeur
  (affichage en direct, mode expert), réglage du poste, MCP (messages). Pas de migration, pas
  d'événement.
- Le message de refus du moteur change de forme (une ligne par remarque, clé de phase) : la
  référence MCP est régénérée (`npm run docs:mcp`).
- Chaque PR en draft, sans auto-merge (ticket `refactor`).

## Alternatives écartées

- **Contrôles à l'enregistrement seulement** : l'organisateur découvre l'erreur après coup,
  sans savoir quelle phase corriger.
- **Fusion avec `expertMode` de l'épreuve** : mêle pistes, arbitres et formule ; contraire à
  Q17 (préférence du poste).
- **Pas de niveaux** : l'éditeur montre d'emblée scission, Tour Quest et tableau arrêté, rares
  et sources d'erreurs pour un club.
