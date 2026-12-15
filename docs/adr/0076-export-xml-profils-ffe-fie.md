# ADR-0076 — L'export XML des résultats a deux profils, `ffe` (forme actuelle) et `fie` (conforme au XSD FIE 3.3), produits par le même écrivain

- **Statut** : Acceptée (validée par le mainteneur le 2026-12-14) ; amendée le 2026-12-14 (`pool_heads` : indice jamais négatif ; listes des phases : `Q` et `N` du profil `ffe`, tireur sorti en `N` ; exemptés du tour de poules listés par le seul profil `fie`, statut de `<Tireurs>` lu sur la liste courante par le profil `fie` ; coût de la branche de profil en conséquence ; validé par le mainteneur) ; amendée le 2026-12-15 (tous les tours de poules : un `TourDePoules` par tour, décision 6 ; profil `ffe` changé pour plusieurs tours et pour l'export du menu ; numérotation à la suite ; tableau arrêté suivi d'un tour de poules non écrit par l'écran ; validé par le mainteneur le 2026-12-15) ; amendée le 2026-12-15 (XML de l'écran construit par le moteur, requête `getResultsXml`, décision 5 ; tableau arrêté écrit par le moteur, décision 6 ; validé par le mainteneur le 2026-12-15)
- **Date** : 2026-12-14
- **Tickets** : #1957 ; complète l'[ADR-0046](0046-toutes-les-places-equipes-export.md) (export XML à une `SuiteDeTableaux` par tableau), sans la modifier

## Contexte

- Un seul écrivain produit le XML des résultats : `exportResultsXMLFFE` et `exportTeamResultsXMLFFE` (`src/shared/utils/multiFormatExport.ts`), avec `suitesXml` (`xmlTableauSuites.ts`). Il est appelé par :
  - le moteur (`resultsXml`, `teamResultsXml`, réunis par `competitionResultsXml`, `exportResults.ts`), pour `export_results` (format `xml`) et `publishResults` (GREG, FTP) ;
  - l'écran des résultats (`ResultsView.tsx`), `useExport.ts` et l'écran des équipes (`TeamManagerView.tsx`, `exportTeamResultsXMLFFE`).
- Sa forme suit l'export d'Engarde et de BellePoule accepté par l'extranet de la FFE. L'ADR-0046 la fixe et la compare à l'export réel de Tarbes.
- Le schéma FIE de la grammaire 3.3 et sa spécification sont dans le dépôt depuis #2781 : `docs/fie/competitionSchema-v20.xsd`, `docs/fie/XML_Specifications_FIE_2019.docx`. Un fichier de résultats FIE de mai 2026 porte toujours `Version="3.3"`. Aucune version plus récente n'est publiée. La FFE ne publie aucun schéma.
- Un export individuel de `dev` passé à `xmllint --schema` est invalide (commentaire de #1957 du 2026-12-14) :
  - attributs propres à BellePoule refusés : `Couleur`, `Appel`, `Scratch`, `Debut`, `Niveau`, `ScoreAleatoire`, `Label`… sur la racine ; `Region`, `Ranking`, `Exporte`, `Presence`, `Departement`, `RangPoules` sur `Tireur` ; `Arme`, `Statut`… sur `Arbitre` ; `PhaseEnCours` sur `Phases` ;
  - obligatoires absents : `Domaine` sur la racine ; `NbQualifiesParPoule` et `NbQualifiesParIndice` sur `TourDePoules` ; `ID` sur `PhaseDeTableaux` ;
  - éléments refusés : `<Equipes/>` dans une épreuve individuelle, `<Pointage/>`, `<ClassementGeneral>` ;
  - `ScoreMax` refusé sur `TourDePoules` et `PhaseDeTableaux` ;
  - dans `<Match>`, les `Arbitre` doivent précéder les `Tireur`.
- Les fichiers de la FFE ne passent pas ce schéma non plus. L'extrait de l'extranet `EH_M17-equipe-extrait.xml` porte `Region`, `Departement` et `Type`, et n'a pas de `Version`. Les attributs que le schéma refuse font donc partie de la forme attendue par la chaîne fédérale.
- Les codes d'issue diffèrent. Notre export écrit `A`, `F`, `E`, codes de BellePoule. La spécification FIE (§7.2.10) donne `DNS` (n'a pas commencé), `DNF` (n'a pas fini, raison technique), `MED` (n'a pas fini, raison médicale), `EXC` (exclusion).
- BPM enregistre déjà la distinction DNS / DNF (#1256, [ADR-0016](0016-retrait-reintegration-tireur.md)) : le motif `dns` (`exclusionReason`) est posé par `checkInForfeitReason` quand le tireur n'a commencé aucun match, et `isDns` le lit (`src/shared/utils/forfeit.ts`). Tout autre forfait ou sortie médicale reste un DNF. Le statut `ABANDONED` s'affiche « Médical » (`MED`), comme dans le CSV.
- La règle de qualification `pool_heads` prend `count` qualifiés au total, rang de poule par rang de poule ([ADR-0043](0043-rapieres-briques-generiques.md), `getAdvancementCount`, `src/shared/domain/ranking/advancement.ts`). Avec trois poules et `count` = 4 : le premier de chaque poule, puis le meilleur deuxième au classement général.

## Décision

1. On garde **un seul écrivain**, avec deux **profils**, `XmlProfile = 'ffe' | 'fie'`. `exportResultsXMLFFE` et `exportTeamResultsXMLFFE` reçoivent un nouvel argument facultatif, placé en dernier, `options?: { profile?: XmlProfile }`. Sans profil, l'écrivain produit le profil `ffe`.
2. Le profil **`ffe`** est la sortie d'aujourd'hui de l'écrivain, octet pour octet, pour une épreuve à un seul tour de poules ; avec plusieurs tours, il suit la décision 6, comme l'export du menu **Exporter**, qui écrit désormais les poules du tour courant. L'ADR-0046 continue de la régir. Ses tests actuels, plus un instantané complet par cas de référence, la figent. _(Amendé le 2026-12-15 : remplace « Le profil **`ffe`** est la sortie d'aujourd'hui, octet pour octet. »)_
3. Le profil **`fie`** produit un fichier valide contre `docs/fie/competitionSchema-v20.xsd`. Il reprend les mêmes calculs (rangs, poules, suites de tableaux, exempts, rôles, horaires) et n'en change que l'écriture, hors les exemptés du tour de poules et le statut de `<Tireurs>` (plus bas) : _(Amendé le 2026-12-14 : remplace « et n'en change que l'écriture : »)_
   - il n'écrit que les attributs et les éléments que le schéma autorise, dans l'ordre de ses séquences. Dans `<Match>` : `Arbitre`, puis `Tireur` (ou `Equipe`, puis `Assaut`). Dans `<Poule>` : `Tireur`, `Arbitre`, `Match` ;
   - il n'écrit ni `ScoreMax`, ni `PhaseEnCours`, ni `<Pointage/>`, ni `<ClassementGeneral>`, ni `<Equipes/>` dans une épreuve individuelle ;
   - il écrit les attributs obligatoires :
     - `Domaine` : celui de l'en-tête fédéral (`settings.federal.domain`), sinon `C` (entre clubs) ;
     - `NbQualifiesParPoule` et `NbQualifiesParIndice`, d'après la règle de qualification du tour et le nombre de poules :
       - `pool_winner` : `1` par poule, `0` à l'indice ;
       - `pool_heads` : par poule, le nombre de rangs de poule pris en entier (`count` divisé par le nombre de poules, arrondi en dessous) ; à l'indice, le nombre réel de qualifiés du tour, ex aequo à la barre compris ([ADR-0040](0040-ex-aequo-a-la-barre.md)), moins ces qualifiés par poule, jamais moins de `0`. Trois poules et `count` = 4, sans ex aequo : `1` et `1`. Quatre poules, `count` = 8 et cinq qualifiés réels seulement (sorties) : `2` et `0`. _(Amendé le 2026-12-14 : remplace « moins ces qualifiés par poule. Trois poules et `count` = 4, sans ex aequo : `1` et `1` ; », cas des qualifiés réels moins nombreux que la règle.)_ ;
       - `percentage`, `fixed_count`, `fixed_bracket`, `all` : `0` par poule ; à l'indice, le nombre réel de qualifiés du tour, ex aequo à la barre compris ;
       - dernier tour d'une formule sans suite : `0` et `0` ;
       - les exemptés du tour ne comptent ni dans l'un ni dans l'autre ;
       - ce partage est une règle de domaine : une fonction pure de `src/shared/domain/ranking`, à côté de `getAdvancementCount`, que l'écrivain appelle ([ADR-0002](0002-couches-et-dependances.md)) ;
     - l'`ID` de chaque `PhaseDeTableaux` ;
   - un attribut entier (`Classement`, `RangFinal`, `RangInitial`…) dont la valeur est inconnue est omis, jamais écrit vide. Exemple : le rang d'un tireur exclu par carton noir (#1418) ;
   - les issues (d'un match, et du tireur dans la liste `<Tireurs>`) s'écrivent avec les codes de la spécification, d'après le motif déjà enregistré (ADR-0016), sans nouvelle règle :
     - motif `dns` (`isDns`), forfait ou sortie médicale avant tout match commencé → `DNS` ;
     - forfait après un match commencé → `DNF` ;
     - abandon (`ABANDONED`, match clos par abandon) après un match commencé → `MED`, comme le CSV ;
     - exclusion → `EXC` ;
   - un tireur classé normalement n'a pas de statut dans `<Tireurs>` ;
   - dans `<Tireurs>`, le profil `fie` lit le statut et le motif du tireur sur la liste courante (`fencers`), comme le classement final ; le profil `ffe` garde l'instantané du classement des poules, comme aujourd'hui. Un qualifié qui abandonne au tableau y est `MED` en `fie` et reste `Q` en `ffe`. _(Ajouté le 2026-12-14.)_
   - les listes de tireurs des phases gardent les `Q` et `N` du profil `ffe` ; un tireur sorti (`A`, `E`, `F` en `ffe`) y est `N`. _(Amendé le 2026-12-14 : remplace « les listes de tireurs des phases gardent `Q`, `N` et `X` (exempté de la phase). »)_
   - les exemptés du tour de poules, tireurs du tableau absents des poules (entrées directes d'une phase, [ADR-0036](0036-formule-v2-arbre-par-phase.md)), sont listés par le profil `fie` : dans `<Tireurs>`, en `X` (exempté de la phase) dans la liste du tour de poules, et dans la liste du tableau. Le profil `ffe` ne les liste pas, comme aujourd'hui. _(Ajouté le 2026-12-14.)_
4. On valide le profil `fie` **en test**. Un test Vitest passe la sortie des cas de référence de #1957 au schéma `docs/fie/competitionSchema-v20.xsd`, avec `xmllint-wasm` (MIT, version 5.3.0) en devDependency. Le test tourne donc en CI et sur tout poste, sans outil système. Un fichier invalide fait échouer le test, avec la ligne et l'élément en cause.
5. Le **choix du profil** :
   - l'écran des résultats (menu **Exporter** et centre d'export) et l'écran des équipes proposent « XML (FIE) » à côté de « XML (FFE) » ;
   - l'outil MCP `export_results` gagne le format `xml-fie`. Le format `xml` reste le profil `ffe` ;
   - `publishResults` (GREG, FTP) publie toujours le profil `ffe` ;
   - l'écran n'écrit plus le XML lui-même. L'écran des résultats (bouton, menu **Exporter**, centre d'export) et l'écran des équipes le demandent au moteur par la requête `getResultsXml` (entrée `{ competitionId, profile }`, sortie `{ content }`, texte UTF-8, jamais de chemin, [ADR-0021](0021-services-plateforme.md) ; droit `competition:read` ; sans outil MCP, `export_results` couvre ce besoin). Le moteur sert le même fichier que `export_results` et `publishResults` (`competitionResultsXml`) : horaires (`Date`, `Heure`), arbitres et tous les tours lus en base. L'interface n'appelle plus `exportResultsXMLFFE` ni `exportTeamResultsXMLFFE`. _(Ajouté le 2026-12-15.)_
6. **Tous les tours de poules** (#1957) _(Ajouté le 2026-12-15.)_ : les deux profils écrivent un `TourDePoules` par tour de poules joué, dans l'ordre des tours. Les tours clos viennent de l'historique des tours de la session (`poolHistory`), le tour courant de ses poules. L'écrivain reçoit les tours clos par `options.previousPoolRounds` ; sans eux, il n'écrit que le tour courant, comme avant.
   - un seul tour : sortie de l'écrivain inchangée, octet pour octet, dans les deux profils (instantanés) ;
   - profil `ffe` : `PhaseID` 2 pour le premier tour, puis un de plus par tour, `ID="Tour n° N"` ; le tableau et le classement général prennent les deux numéros suivants, et `PhaseEnCours` le numéro de la phase en cours. C'est la forme d'un fichier BellePoule à deux tours de poules (Challenge des Titans 2025, `ID="Tour n° 1"` et `"Tour n° 2"`), aux numéros près : BellePoule saute un numéro entre deux tours (2 puis 4) pour ses phases internes, BPM les numérote à la suite (choix du mainteneur, 2026-12-15) ;
   - profil `fie` : `PhaseID` et `ID` 1 pour le premier tour, puis un de plus par tour, le tableau à la suite ; `PhaseSuivanteDesQualifies` désigne le tour suivant, ou le tableau après le dernier tour ;
   - liste d'un tour clos : `RangFinal`, le rang de clôture du tour (tour seul ou cumul, `closingRanking`, [ADR-0036](0036-formule-v2-arbre-par-phase.md)) ; statut `Q` pour un tireur présent au tour suivant, sinon `N` (profil `ffe` : sa sortie `A`, `E` ou `F` si le tireur est sorti). Le dernier tour garde les règles d'avant (rang du classement général des poules, statut du tireur) ;
   - `NbQualifiesParPoule` et `NbQualifiesParIndice` d'un tour clos : règle de qualification de ce tour dans la formule, qualifiés réels = ses tireurs présents au tour suivant (décision 3, même partage `poolQualifierSplit`) ;
   - les exemptés du tour de poules (profil `fie`) restent listés dans le dernier tour, celui qui précède le tableau ;
   - tableau arrêté clos entre deux tours ([ADR-0037](0037-deroule-genere-par-la-formule.md)) : écrit par le moteur en `PhaseDeTableaux` quand aucun tableau n'est en cours, sauf quand un tour de poules écrit le suit (`xmlTableauMatches`, domaine), sans quoi le dernier tour le désignerait comme sa suite ; la publication GREG et FTP l'écrit donc aussi ; _(Amendé le 2026-12-15 : remplace « écrit comme avant, c'est-à-dire en `PhaseDeTableaux` par l'écran quand aucun tableau n'est en cours (`resultsTableauMatches`, ADR-0037), jamais par le moteur ; l'écran ne l'écrit pas non plus quand un tour de poules écrit le suit (`xmlTableauMatches`, domaine), sans quoi le dernier tour le désignerait comme sa suite ; »)_ ses entrants comptent comme qualifiés du tour qui le précède (`tableauStageEntrantIds`, domaine), y compris ceux qu'il a éliminés ;
   - un seul chemin : le moteur (`competitionResultsXml`) écrit le fichier de l'écran (décision 5), d'`export_results` et de `publishResults`. L'export du menu Exporter, qui n'écrivait aucune poule, écrit désormais les poules du tour courant, même pour une épreuve à un seul tour. _(Amendé le 2026-12-15 : remplace « écran (résultats, menu Exporter, centre d'export) et moteur (`export_results`, `publishResults`) passent les mêmes tours à l'écrivain. »)_

## Conséquences

- La chaîne fédérale française ne voit aucun changement de forme : l'export fédéral, GREG et l'import de BPM lisent les mêmes éléments qu'aujourd'hui. Le contenu change : avec plusieurs tours, le profil `ffe` écrit chaque tour (décision 6), comme un fichier BellePoule ; l'export de l'écran est le fichier du moteur, poules du tour courant, horaires et arbitres compris, même pour une épreuve à un seul tour (décision 5) ; une épreuve à tableau arrêté publie ce tableau (décision 6). _(Amendé le 2026-12-15 : remplace « La chaîne fédérale française ne voit aucun changement pour une épreuve à un seul tour de poules, hors l'export du menu **Exporter**, qui écrit désormais les poules (décision 6). L'export fédéral, GREG et l'import de BPM gardent la forme qu'ils lisent aujourd'hui ; avec plusieurs tours, le profil `ffe` écrit chaque tour (décision 6), comme un fichier BellePoule. », qui remplaçait « La chaîne fédérale française ne voit aucun changement. L'export fédéral, GREG et l'import de BPM gardent la forme qu'ils lisent aujourd'hui. »)_
- Un seul chemin pour le fichier (décision 5) : l'écran exporte ce que le moteur publie, horaires et arbitres des matchs compris. Une épreuve à tableau arrêté publie ce tableau sur GREG et FTP tant qu'aucun tableau ni tour de poules ne le suit (décision 6). _(Ajouté le 2026-12-15.)_
- Un organisateur peut remettre un fichier conforme à la FIE ou à un logiciel qui valide le schéma (Ophardt, FencingTime, Atlas…), sans écrivain parallèle à maintenir.
- Une évolution du calcul (tous les tours de poules, numérotation des phases tirée de la formule, #2366, #2428) sert les deux profils à la fois. Tous les tours de poules et leur numérotation : décision 6 _(ajouté le 2026-12-15)_. Le profil `fie` reste vérifié par le schéma à chaque changement.
- Coût :
  - une branche de profil dans l'écrivain, limitée à l'écriture des attributs, à l'ordre des éléments, aux exemptés du tour de poules que seul le profil `fie` liste et au statut de `<Tireurs>` qu'il lit sur la liste courante (décision 3) ; _(Amendé le 2026-12-14 : remplace « une branche de profil dans l'écrivain, limitée à l'écriture des attributs et à l'ordre des éléments ; »)_
  - une devDependency (`xmllint-wasm`), à déclarer au registre public avec le `npmDepsHash` de `flake.nix` à jour ;
  - de nouveaux libellés d'interface (« XML (FIE) »), dans les 10 langues, avec `docs/I18N.md` régénéré ;
  - `docs/FORMATS_TECHNIQUE.md` et `docs/MCP.md` (`npm run docs:mcp`) à mettre à jour.
- Le renommage de `exportResultsXMLFFE`, devenu trompeur, est hors de cette ADR. Son seul appelant est le moteur (`competitionResultsXml`, décision 5). _(Amendé le 2026-12-15 : remplace « Les appelants restent inchangés. »)_
- Lots :
  - **A** : option de profil, règles du profil `fie`, instantanés `ffe`, test de validation XSD ;
  - **B** : entrée « XML (FIE) » de l'écran des résultats et de l'écran des équipes, format `xml-fie` de `export_results` (sans `rankingFilter`, comme `xml`, ADR-0043), documentation.
- Interdit : écrire dans le profil `ffe` une règle propre au schéma FIE (ordre, codes `DNS`/`MED`/`EXC`, suppression d'attributs) sans nouvelle décision.

## Alternatives écartées

- **Rendre l'écrivain actuel strictement conforme au XSD** — il retirerait des attributs que les fichiers de la FFE portent eux-mêmes (`Region`, `Departement`…), et la publication GREG en dépend peut-être. On ne change pas un format accepté par l'extranet sans fichier réel qui montre l'effet.
- **Un écrivain FIE séparé** — il dupliquerait le calcul des rangs, des poules et des suites. Les deux sorties divergeraient à chaque correction. Ce qui distingue le profil `fie` relève de l'écriture, pas du calcul, hors les deux lectures de la décision 3 (exemptés du tour de poules, statut de `<Tireurs>` sur la liste courante). _(Amendé le 2026-12-14 : remplace « Ce qui distingue le profil `fie` relève de l'écriture, pas du calcul. »)_
- **Un modèle d'export neutre et un écrivain par format** (proposition 1 de #1957) — c'est la cible à terme. Il demande de réécrire `exportResultsXMLFFE`, `exportTeamResultsXMLFFE` et l'export FFF d'un coup, sans gain pour le profil `fie`. Les deux profils pourront y migrer plus tard sans changer leur sortie.
- **Valider avec `xmllint` du système** — absent des postes Windows et macOS, et à installer sur le runner de CI. Le test ne tournerait pas partout.
- **Écrire `DNF` pour un abandon** — BPM ne distingue pas l'abandon technique de l'abandon médical. Le statut `ABANDONED` s'affiche déjà `MED` (CSV, « Médical »).
- **Calculer DNS / DNF dans l'écrivain** — la distinction est déjà enregistrée (motif `dns`, ADR-0016). La recalculer donnerait deux réponses pour un même tireur.
