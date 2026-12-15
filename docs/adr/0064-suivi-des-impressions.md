# ADR-0064 — Les impressions des poules et du tableau sont journalisées avec l'empreinte du document

- **Statut** : Acceptée (2026-12-10, merge de #2619 ; validée par le mainteneur le 2026-12-10) ;
  amendée le 2026-12-13 (aides au remplissage hors empreinte : cases de touches et cases à remplir
  de la feuille de poule, #2726 ; validé par le mainteneur le 2026-12-13. Le code de #2726, écrit
  avant, est mis en conformité par cet amendement et n'est poussé qu'après sa validation) ;
  amendée le 2026-12-15 (droit de `recordPrint` : groupe OU de `competition:write`, au lieu de
  « comme les autres commandes de `competition:write` » ; validé par le mainteneur le 2026-12-15) ;
  amendée le 2026-12-15 (heure annoncée du plan publié imprimée sur la feuille de poule, la
  feuille de match et l'arbre, dans l'empreinte, [ADR-0079](0079-plan-publie-journee.md) §9 ;
  validé par le mainteneur le 2026-12-15, avant le code du lot 2 de #2702)
- **Date** : 2026-12-09
- **Tickets** : #2603 (suivi des impressions), #2602 (bouton d'impression commun)

## Contexte

En mode « déconnecté » (sans tablettes ni appareils de piste), les feuilles de poule et de match
partent sur papier à l'envoi arbitre. L'équipe informatique doit savoir ce qui a déjà été imprimé
pour une étape précise : les poules d'un tour, les matchs d'un tour du tableau, l'arbre.

- Rien n'est enregistré aujourd'hui. L'impression et le PDF passent par les services de
  plateforme ([ADR-0021](0021-services-plateforme.md), [ADR-0030](0030-services-de-bureau.md)) :
  fonctions du poste, sans trace dans l'épreuve.
- Plusieurs postes travaillent sur la même épreuve ([ADR-0029](0029-multi-poste-roles-bail.md),
  [ADR-0060](0060-mode-serveur-application-web.md)) : une marque gardée sur le seul poste qui
  imprime ne sert pas à l'équipe.
- Une impression ne vaut que pour le document **tel qu'il a été imprimé**. Rejouer les poules,
  déplacer un tireur, changer l'arbitre ou la piste d'un match rend la feuille imprimée caduque.
  L'identifiant de la poule ou du match ne suffit pas : un match du tableau garde son
  identifiant quand ses tireurs arrivent du tour précédent.

## Décision

### Empreinte du document

- On calcule une **empreinte** par document imprimable, par une fonction pure du domaine
  (`src/shared/domain/printing/printFingerprint.ts`, [ADR-0002](0002-couches-et-dependances.md)).
- Documents suivis (`PrintedDocumentKind`) :
  - `poolSheet` : une feuille de poule, clé = identifiant de la poule ;
  - `tableauMatchSheet` : une feuille de match du tableau, clé = identifiant du match ;
  - `tableauTree` : l'arbre entier d'un tableau, clé = identifiant du tableau (groupe ou
    `main`).
- L'empreinte porte sur ce que la feuille imprime pour l'arbitre :
  - feuille de poule : identifiants des tireurs et leur ordre, ordre des matchs, arbitres,
    piste, date et heure annoncées de la poule par le plan publié
    ([ADR-0079](0079-plan-publie-journee.md) §9 ; en blanc sans version publiée) ; _(Amendé le
    2026-12-15, ADR-0079 §9 : remplace « piste ; ».)_
  - feuille de match : identifiants des tireurs, piste, code du match, tour et place, heure
    annoncée du tour (ADR-0079 §9 ; en blanc sans version publiée). L'arbitre est laissé en blanc
    sur la feuille : hors empreinte. _(Amendé le 2026-12-15, ADR-0079 §9 : remplace « L'arbitre
    et l'heure sont laissés en blanc sur la feuille : hors empreinte. »)_
  - arbre : heure annoncée de chaque tour en en-tête (ADR-0079 §9), dans l'empreinte, avec les
    scores, les vainqueurs et les arbitres (ci-dessous). _(Ajouté le 2026-12-15, ADR-0079 §9.)_
  - Une republication qui change l'heure annoncée d'une feuille déjà imprimée la signale « à
    réimprimer ». _(Ajouté le 2026-12-15, ADR-0079 §9.)_
  - aides au remplissage, hors empreinte (amendement du 2026-12-13, #2726) : cases de touches à
    cocher de 1 au score maximum (feuille de poule et feuille de match) ; cases blanches à
    remplir à la main. Sur la feuille de poule, le nombre de cases suit le score maximum des
    matchs de la poule, le même pour la feuille seule et pour l'impression groupée. La date et
    l'heure de la feuille de poule ne sont plus des aides au remplissage : ce sont celles du plan
    publié, dans l'empreinte (ci-dessus). _(Amendé le 2026-12-15, ADR-0079 §9 : remplace « Sur la
    feuille de poule, la date et l'heure sont toujours laissées en blanc ; le nombre de cases
    suit ».)_
- Elle **ne porte pas** sur les scores saisis après coup. Exception : l'empreinte de l'arbre
  porte sur les scores, les vainqueurs et les arbitres, qu'il affiche.
- L'empreinte est une chaîne opaque (hachage non cryptographique, base 36), calculée sur des
  identifiants, des nombres et l'instant de l'heure annoncée : aucun nom, aucune donnée
  personnelle. _(Amendé le 2026-12-15, ADR-0079 §9 : remplace « calculée sur des identifiants et
  des nombres ».)_

### Commande, événement, requête

- On enregistre une impression par la commande du contrat **`recordPrint`**
  ([ADR-0005](0005-journal-un-fait-un-chemin.md), [ADR-0008](0008-nommage-contrat.md)) :
  entrée `competitionId`, `output` (`print` ou `pdf`), `documents` (liste de
  `{ kind, key, fingerprint }`, de 1 à 500). Une impression de plus de 500 documents (grand
  tableau avec places) est envoyée par tranches de 500, un appel par tranche.
- La commande écrit **un** événement du journal **`DocumentPrinted`**
  ([ADR-0007](0007-format-evenement.md)), charge `{ output, documents }` : identifiants et
  empreintes seulement. L'auteur, la source et l'heure sont ceux du journal.
- Droit : **`competition:write`** (bail du poste, [ADR-0029](0029-multi-poste-roles-bail.md)).
  `recordPrint` ne change pas la structure de l'épreuve : elle n'entre pas dans la liste fermée
  de `structure:write`. Au découpage du lot 3 ([ADR-0054](0054-amendement-0029-rbac-granulaire.md)),
  elle déclare le groupe OU de l'ancien droit `competition:write` : `competition:create`,
  `competition:rename`, `competition:delete`, `formula:edit`, `pools:draw`, `pools:edit_order`,
  `pools:close`, `tableau:generate`, `tableau:edit_seeding`, `tableau:close_round`. Un retrait
  porte sur une permission de ce groupe. C'est un élargissement assumé : le droit reste celui de
  `competition:write` d'avant le lot 3, il n'en ajoute aucun.
  _(Amendé le 2026-12-15 : phrase réécrite ci-dessus (remplace « elle suit les droits d'orchestration de l'épreuve, comme les autres commandes de `competition:write`. »). Validé par le mainteneur le 2026-12-15.)_
- On lit les impressions par la requête **`listPrints`** (`competition:read`) : pour chaque
  couple `(kind, key, fingerprint)`, la dernière impression et le dernier export PDF (heure,
  auteur, source).
- L'écran déduit l'état d'un document de son empreinte courante :
  - **imprimé** : une impression (ou un PDF) porte l'empreinte courante ;
  - **modifié** : une impression existe pour la clé, aucune avec l'empreinte courante ;
  - **nouveau** : aucune impression pour la clé.
- L'état est rafraîchi au signal `journal:appended` ([ADR-0010](0010-bus-evenements.md)) : un
  poste client voit les impressions des autres postes.
- Pas d'outil MCP pour `recordPrint` (l'agent n'imprime pas). `listPrints` est exposé à l'agent
  sous `list_prints`.

### Boîte d'impression du document

- Chaque document suivi s'imprime par **une** boîte : la boîte d'impression intégrée du bureau
  (`PrintDialog`, [ADR-0030](0030-services-de-bureau.md)) reçoit en tête de ses réglages les
  choix du document : poules (« 1-2;4-5 », vide = toutes), tours du tableau, format de l'arbre.
  L'aperçu suit ces choix. « Imprimer » et « Enregistrer en PDF » sont dans cette boîte : plus
  d'entrée de menu séparée pour le PDF.
- La boîte rend la sortie faite (`print` ou `pdf`) ; l'écran l'enregistre par `recordPrint`.
  Une boîte fermée sans sortie n'enregistre rien.
- Les choix par défaut suivent l'avancement de l'épreuve (règle pure,
  `src/shared/domain/printing/printSelection.ts`) : documents qui restent à jouer, puis, si une
  partie est déjà imprimée à jour, seulement les nouveaux ou modifiés.
- Hors bureau (navigateur), mêmes choix, puis `PlatformServices.print`
  ([ADR-0021](0021-services-plateforme.md), inchangé).

### Projection

- `DocumentPrinted` ne change pas l'état de l'épreuve. Le rejeu du journal
  ([ADR-0017](0017-projections-etat-epreuve.md)) le lit sans effet.

## Conséquences

- Le journal reçoit un événement par impression (une impression de 40 feuilles = 1 événement) ;
  au-delà de 500 documents, un événement par tranche de 500 (1 201 feuilles = 3 événements).
- Un document réimprimé à l'identique ne change rien à son état ; un document revenu à son
  contenu imprimé (déplacement annulé) redevient « imprimé ».
- L'écran ne bloque jamais l'impression sur `recordPrint` : un refus (droit, bail) laisse le
  document imprimé et non marqué, avec un avertissement.
- On n'enregistre que ce qui est sorti : la boîte intégrée rend la sortie, ou rien quand elle
  est fermée. Deux cas sont réputés imprimés, faute de retour : la boîte du système (« Boîte de
  dialogue système… ») et l'impression du navigateur. `PlatformServices.print` garde sa
  signature ([ADR-0021](0021-services-plateforme.md)).
- Le signal `journal:appended` fait relire l'état de l'épreuve par l'écran ; une impression
  provoque donc une relecture, comme toute commande.
- Le PV de tirage ([ADR-0045](0045-tirage-du-tableau.md)) n'est pas suivi. Les feuilles de
  vague ([ADR-0043](0043-rapieres-briques-generiques.md)) et le tableau par équipes ne le sont
  pas non plus : hors périmètre de cette ADR.

## Alternatives écartées

- Marque gardée dans le poste (`localStorage`) — invisible depuis les autres postes, perdue à
  l'ouverture d'un `.bpm`, sans auteur ni heure.
- Marque rattachée à la génération (`PoolsGenerated`, `TableauGenerated`) — un tireur déplacé,
  un arbitre ou une piste changés ne rendraient pas la feuille caduque.
- Table dédiée (migration) — le journal porte déjà auteur, source et heure ; aucune migration
  n'est nécessaire ([ADR-0011](0011-migrations-schema-3-0.md)).
- Droit `score:write` — réservé à la saisie de la piste (`contractNaming.test.ts`).
- Droit `structure:write` — liste fermée des commandes qui changent la structure
  ([ADR-0029](0029-multi-poste-roles-bail.md)) ; une impression ne la change pas.
- `PlatformServices.print` qui rend `false` à l'annulation — change la signature d'ADR-0021 ;
  la boîte du document connaît déjà la sortie.
- Menu « Imprimer ▾ » (impression, PDF, nouvelles seulement) — trop de clics : un bouton par
  document, les choix et le PDF dans la boîte d'impression.
