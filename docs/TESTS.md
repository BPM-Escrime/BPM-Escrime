# Tests opérationnels

> ⚠️ Fichier **généré** par `npm run docs:tests` (`scripts/generate-tests-doc.js`).
> Ne pas éditer à la main : modifier le script pour la partie fixe, les fichiers
> de test pour l'inventaire. Régénéré par la CI à chaque push sur `dev`
> (commit `🔖 Dev Build`) : ne pas le committer dans les PR (évite les conflits).

## Contrôles qualité en CI

Workflow réutilisable `.github/workflows/quality.yml` (`workflow_call`), appelé par
`.github/workflows/pr-quality.yml` (PR vers `dev`, à rendre requis dans la
protection de branche), `build-dev.yml` (push sur `dev`) et `build.yml`
(push sur `main`). Les builds par plateforme dépendent de ce job. Le job `nix-build` (mêmes déclencheurs) build le paquet
Nix de `flake.nix`. Ce n'est pas une dépendance des builds par plateforme.

| Étape | Commande | Échoue si |
|---|---|---|
| Typage | `npm run type-check` | erreur TypeScript (`tsc --noEmit`, mode strict) |
| i18n | `npm run check:i18n` | clé manquante / en trop vs `fr.json`, ou vs `src/remote/i18n/fr.js` pour les pages distantes (paramètres `{{x}}` compris) ; avertit sans échouer des libellés > 1,6x le français (`scripts/check-i18n-completeness.js`) |
| Clés i18n inutilisées | `npm run find:unused-i18n` (`-- --check` : échec s'il en reste ; contrôlé aussi par `src/renderer/locales/unusedKeys.test.ts`) | clé de `fr.json` sans référence dans `src/` (pluriels, préfixes dynamiques, `errors.<code>` et `pdfT` pris en compte) ; `-- --write` la retire des 10 locales (#2219) |
| Doc i18n | `npm run check:i18n-doc` | `docs/I18N.md` pas à jour, ou clé `data-i18n` d'une page distante absente de `src/remote/i18n.js` |
| Doc Socket.IO | `npm run check:socket-doc` | `docs/SOCKET_EVENTS.md` pas à jour, ou événement émis par une page sans écouteur serveur |
| Doc MCP | dans `npm run test:run` (`src/main/mcp/mcpDoc.test.ts`) ; seul : `npm run check:mcp-doc` | référence des outils de `docs/MCP.md` pas à jour vs leurs schémas (`npm run docs:mcp` pour régénérer, #1880) |
| Cliquet qualité | `npm run check:quality` | hausse du nombre de textes JSX en dur, `any`, `console.*`, `style={{…}}` (#1157), `fontSize` en px (#1156), locale `'fr'` en dur (#1160), messages d'erreur serveur en clair (#1159), emoji en tête de texte d’interface ou de libellé de locale, ou emoji dans les pages distantes `src/remote` (#1532), ou couleur hexadécimale en dur dans les pages distantes `src/remote` (hors `tokens.css`, #1538), sonde de débogage `DIAGNOSTIC` / `remote:diag` restée dans `src` (#1773), fichiers de `src/main`, `src/shared` ou `src/database` qui importent `src/renderer` (`rendererImports`) ou `src/features` (`featuresImports`), canaux `ipcMain.handle` / `ipcMain.on` de `src/main` (`ipcChannels`, ADR-0005 et 0018) ou canal absent de la liste autorisée `ipcChannelAllowlist` (ADR-0030, #2432), écritures directes en base (`…db….createX(`, `updateX`, `setX`…) dans `src/main/remote` et `src/main/mcp` (`directDbWrites`, #2134, #2151), désactivation de `react-hooks/exhaustive-deps` sans raison après « -- » (`depsUnjustified`, #2201), nom de fichier proposé en dur hors `exportFileName` (`rawFileName`, #2635), accessibilité RGAA (#2471) : champ sans étiquette (`unlabeledField`), `<th>` sans `scope` (`thWithoutScope`), bouton sans nom des pages distantes (`remoteUnnamedButton`), texte sous 12 px (`tinyFont`), ou fichier source > 1500 lignes (exceptions plafonnées, #1155) vs `scripts/quality-baseline.json` ; en CI, une baisse non verrouillée échoue aussi (`--update` pour verrouiller, #1895) |
| Lint (erreurs) | `npm run lint:errors` (`eslint . --quiet`) | erreur ESLint : import d'une couche interdite (`src/main`, `src/shared`, `src/database` → `src/renderer` ou `src/features` ; `src/shared/domain` → React, Electron, Node, base ; dans le domaine, `Date.now`, `new Date()`, `Math.random`, `window`, `document`, `localStorage` interdits ; #1979, `docs/adr/0002`), `alert`/`confirm`, E/S fs synchrone dans le serveur distant (#1776), accès à `electronAPI` (`window.electronAPI`, `globalThis.electronAPI`, déstructuration, transtypage) dans `src/renderer`, `src/features` et `src/shared`, hors `src/shared/platform`, `src/shared/types`, `src/renderer/api` et les tests (`no-restricted-syntax`, ADR-0030, #2252). Les avertissements n'échouent pas |
| E2E (PR) | job `e2e` : `npx playwright install --with-deps chromium` puis `xvfb-run -a npm run test:e2e` (build compris) | un test Playwright échoue : interface dans le navigateur (`chromium`) ou application Electron réelle (`electron`) ; rapport `playwright-report` en artefact (#2045) |
| Build Nix | `nix build .#default` (job `nix-build`) | le paquet `flake.nix` ne build pas : `npmDepsHash` périmé vs `package-lock.json`, dépendance native cassée, etc. |
| Tests unitaires | `npm run test:run` | un test Vitest échoue |
| Budget bundle | `npm run build:renderer` + `node scripts/check-bundle-size.js` | JS renderer : initial > 2,85 MiB, un chunk à la demande > 1.25 MiB, total > 12,1 MiB, aucun chunk à la demande, ou vue DT (`dist/remote/dt/dt.js`, ADR-0020) > 2.25 MiB, ou application web (`dist/web/web.js`, absente, entrée > 2.6 MiB ou total > 12.7 MiB, ADR-0060) (`scripts/check-bundle-size.js`) |

Hors CI (manuel) : `npm run lint` (avertissements compris), `npm run format:check`, `npm run test:coverage`. Débordements de libellés dans les dix langues à 1024×768 (#1543) :
`npm run check:i18n-visual` (`scripts/capture-i18n.js`, Electron, après `npm run build` ;
`xvfb-run -a` sous Linux ; `-- --pseudo` pour la pseudo-localisation) : échoue si un écran clé
défile horizontalement, rogne un libellé sans ellipse ni infobulle, coupe un mot sur deux lignes
ou sort de la fenêtre ; captures + `report.json` dans `test-results/i18n-captures`. Simulateur d'appareil de piste Cyrano : `npm run cyrano:sim` (`scripts/cyrano-simulator.js`, voir `docs/CYRANO.md`).

Sécurité : `.github/workflows/codeql.yml` (CodeQL JS/TS, PR vers `dev` + hebdo) et `security.yml` (`npm audit --omit=dev` non bloquant + SBOM CycloneDX), Dependabot (`.github/dependabot.yml`).

Revue ADR : `.github/workflows/adr-review.yml` (lundi 6 h UTC, non bloquant) publie `scripts/adr-review-report.js` en commentaire de l'issue « Revue ADR hebdomadaire » (label `revue-adr`) : références du cliquet relevées, fichiers garde-fous modifiés, migrations et ADR citée, lignes apparues à vérifier (`eslint-disable`, `any`, écritures directes en base dans `src/main/remote` et `src/main/mcp`, canaux IPC, `window.electronAPI`).

Site de documentation : `.github/workflows/docs-site.yml`, job `check` sur les PR qui touchent la doc (non requis par le ruleset). Échoue si un guide (pages `demarrer/` et `guides/` de `website/pages.mjs`) contient un numéro d'issue, une référence ADR, un chemin `src/` ou un build en dur (`npm run check:docs`, `scripts/check-docs.mjs` ; `-- --labels` liste aussi les textes en gras absents de l'interface, pour information), si `ROADMAP.md` n'a pas été régénéré depuis `website/roadmap.json` (`npm run check:roadmap`), si une page publiée n'a pas d'adresse (`node website/prepare.mjs --strict`) ou si la construction Zensical stricte signale un lien ou une ancre cassé. Sur `dev` et `main`, le job `deploy` relit l'avancement de la feuille de route sur GitHub (`npm run docs:roadmap`, aussi chaque jour) et publie le site (mike).

Image Raspberry Pi : `.github/workflows/pi-image.yml` (appelé par `build.yml` après la release stable, ou à la main), contrôlé par `src/main/station/piImageWorkflow.test.ts` (tag stable seul, somme SHA-256 du `.deb`, pi-gen épinglé par SHA, droits minimaux).

Revue de code automatique : `.github/workflows/claude-code-review.yml` sur les PR.

## Tests unitaires — Vitest

- Config : `vitest.config.ts` — `globals: true`, environnement `node` par défaut.
- Fichiers : `src/**/*.{test,spec}.{ts,tsx}`, co-localisés avec le code testé.
- Composants / hooks React : pragma `// @vitest-environment jsdom` en tête de fichier.
- Couverture (`npm run test:coverage`, v8) : `src/**/*.ts` hors `src/main`,
  `src/renderer`, `src/remote`.

```bash
npm test                 # watch
npm run test:run         # exécution unique (CI)
npx vitest run src/shared/utils/poolCalculations.test.ts   # un fichier
```

## Tests E2E — Playwright

- Config : `playwright.config.ts` — `testDir: ./e2e`, deux projets (#2045) :
  - `chromium` : l'interface servie par `npm run dev:renderer` (Webpack, port **8066**), dans le
    navigateur, sans `window.electronAPI` (accueil, fenêtres, accessibilité axe, débordements i18n) ;
  - `electron` : l'application construite (`dist/`), lancée par `_electron.launch` avec un profil
    vierge (`e2e/electron/app.ts`) — parcours qui écrivent en base : créer, rouvrir, supprimer une
    épreuve ; tireurs, pointage, poules, saisie d'un score. Ignorés sans build ou sans écran.
- Audit axe écran par écran (`e2e/electron/a11y.spec.ts`, WCAG 2.1 A/AA, #2471) : accueil, nouvelle
  compétition, appel, préparation, poules, classement, tableau, résultats, Paramètres, Mode Club. Cliquet
  `e2e/a11y-baseline.json` (nœuds en violation par écran et par règle, ne peut que baisser) ; verrouiller
  un gain : `A11Y_BASELINE_UPDATE=1`. Règle maison `bpm-disabled-reason` (#2638) : bouton désactivé dont
  la raison n'est pas lisible au clavier et au lecteur d'écran (`disabled` hors action en cours, ou
  `aria-disabled` sans `aria-describedby`) ; le bouton inactif qui dit pourquoi : `disabledReason` de
  `Button` / `ReasonButton` / `TipButton`.
- Audit axe des pages distantes dans Chromium (`e2e/electron/a11y-remote.spec.ts`, #2638) : tablette
  d'arbitre (liste, match, fin), arène, poule, public, kiosk, pointage… servies par l'application réelle,
  contrastes compris. Cliquet `e2e/a11y-remote-baseline.json`, même fonctionnement
  (`e2e/support/axeRatchet.ts`) ; `A11Y_DEBUG=1` liste les nœuds en violation.
- `pretest:e2e` construit l'application (`npm run build`) ; sous Linux sans écran : `xvfb-run -a`.
- `E2E_ALL_BROWSERS=1` ajoute Firefox, WebKit, Mobile Chrome, Mobile Safari ; 2 retries et 1 worker en CI.
- Navigateur : `npx playwright install chromium` (version attendue par Playwright).
- **CI** : job `e2e` des PR (`.github/workflows/e2e.yml`, appelé par `pr-quality.yml`) : Chromium installé, build, `xvfb-run -a` ; rapport HTML en artefact si échec (#2045).
- Quelques scénarios appellent `test.skip()` si l'état requis (compétition existante, tableau…) est absent.

```bash
xvfb-run -a npm run test:e2e                      # navigateur + Electron (Linux sans écran)
npm run test:e2e -- --project=chromium            # interface seule
E2E_ALL_BROWSERS=1 npm run test:e2e               # tous navigateurs
npm run e2e:debug                                 # mode debug
```

## Simulateur et benchmarks

- `src/shared/utils/tournamentSimulator.ts` : joue une compétition complète
  (poules → tableau → classement) avec des scores aléatoires valides, déterministe
  pour une graine donnée. Testé de bout en bout (200 tireurs) dans
  `tournamentSimulator.test.ts`.
- `npm run bench` (`vitest bench`, fichiers `*.bench.ts`) : classement de poules,
  placement / création / classement de tableau, tournoi complet. **Non exécuté en CI**
  (mesures trop bruitées sur les runners partagés) : lancer avant/après une
  optimisation.

## Maintenir cette documentation

1. Ajouter / modifier un test.
2. Ne pas committer `docs/TESTS.md` : la CI `build-dev.yml` le régénère au push sur
   `dev` (`npm run docs:tests` reste utilisable en local pour consulter l'inventaire).

## Synthèse

| Domaine | Fichiers | Tests |
|---|---:|---:|
| `src/shared/utils/` | 96 | 1028 |
| `src/shared/services/` | 5 | 34 |
| Feature `analytics` (`src/features/analytics/`) | 3 | 13 |
| Feature `dayRoom` (`src/features/dayRoom/`) | 2 | 29 |
| Feature `matchAuditLog` (`src/features/matchAuditLog/`) | 1 | 9 |
| Feature `matchSchedule` (`src/features/matchSchedule/`) | 1 | 9 |
| Feature `pdfTemplates` (`src/features/pdfTemplates/`) | 1 | 9 |
| Feature `penalties` (`src/features/penalties/`) | 3 | 36 |
| Feature `teamEntry` (`src/features/teamEntry/`) | 5 | 26 |
| Feature `teams` (`src/features/teams/`) | 1 | 7 |
| `src/database/` | 49 | 417 |
| `src/main/` | 307 | 3236 |
| `src/renderer/services/` | 15 | 62 |
| `src/renderer/hooks/` | 72 | 393 |
| `src/renderer/components/` | 265 | 1885 |
| E2E Playwright (`e2e/`) | 32 | 78 |
| `src/remote/` | 79 | 624 |
| `src/renderer/api/` | 11 | 63 |
| `src/renderer/contexts/` | 1 | 9 |
| `src/renderer/dt/` | 2 | 7 |
| `src/renderer/formulaDraftReaders.test.ts/` | 1 | 1 |
| `src/renderer/jury/` | 2 | 9 |
| `src/renderer/locales/` | 2 | 11 |
| `src/renderer/plateEngineOnly.test.ts/` | 1 | 3 |
| `src/renderer/resultsXmlEngineOnly.test.ts/` | 1 | 3 |
| `src/renderer/styles/` | 6 | 29 |
| `src/renderer/utils/` | 2 | 4 |
| `src/renderer/web/` | 3 | 4 |
| `src/shared/api/` | 9 | 54 |
| `src/shared/domain/` | 228 | 2797 |
| `src/shared/platform/` | 3 | 33 |
| `src/shared/types/` | 1 | 1 |
| `src/web/` | 2 | 9 |
| **Total** | **1212** | **10932** |

Unitaires : 1180 fichiers, 10854 tests. E2E : 32 fichiers, 78 tests (comptage statique ; `it.each` / `describe.each` comptent pour 1).

## Inventaire détaillé

### `src/shared/utils/`

<details>
<summary><code>src/shared/utils/actionableError.test.ts</code> — 3 tests</summary>

- **classifyError**
  - %s -\> %s _(each)_
  - chaque cause a une clé i18n errors.hint\_\*
- **actionableMessage**
  - compose base et conseil

</details>

<details>
<summary><code>src/shared/utils/birthDate.test.ts</code> — 7 tests</summary>

- **birthYearOf**
  - né un 1er janvier : même année en minuit UTC (base) et en minuit local (saisie)
  - né un 31 décembre : pas d’année suivante à l’est de Greenwich
  - absente ou invalide → null
- **localDayDate : catégorie sans décalage de fuseau (docs/adr/0039)**
  - %s : né un 1er janvier, épreuve un 1er septembre (minuit UTC en base) _(each)_
- **localToday : jour local, jamais le jour UTC**
  - Paris, 1er septembre à 00:30 (31 août 22:30 UTC) : 1er septembre
  - New York, 31 août à 23:30 (1er septembre 03:30 UTC) : 31 août
  - sans argument : maintenant, format AAAA-MM-JJ

</details>

<details>
<summary><code>src/shared/utils/categoriesM23Plus35.test.ts</code> — 11 tests</summary>

- **catégories M23 et +35 (docs/adr/0050)**
  - représentation : U23 et V35, valeurs existantes inchangées, ordre d’affichage
  - catégorie d’épreuve seulement : le tireur garde une tranche d’âge
  - en-tête fédéral « Categorie » et nom de fichier : M23 / U23, +35 / V35
  - aller-retour export XML → import : M23 et +35 relus à l’identique
  - libellés : court (PDF, liste des tireurs) et traduit, dans les 10 langues
  - scores par défaut : M23 comme les seniors, +35 comme les vétérans
  - export FFF : M23 → m23, +35 → veteran
  - publication GREG : M23 et +35 non publiables, refus explicite
  - durées de match : clé au code, repli sur la clé sans catégorie
  - filtre du classement : M23 entre M20 et Senior, +35 avant V1
  - modèles « bpm » : déclinaisons U23 et V35 ajoutées, existants inchangés

</details>

<details>
<summary><code>src/shared/utils/categoryLabel.test.ts</code> — 4 tests</summary>

- **categoryLabel (#931)**
  - traduit les codes en libellés officiels
  - laisse un code inconnu tel quel
- **weaponLabel / genderLabel**
  - traduit les codes arme et genre
  - laisse un code inconnu tel quel

</details>

<details>
<summary><code>src/shared/utils/clubAge.test.ts</code> — 9 tests</summary>

- **catégories d’âge (#1872)**
  - jeunes et vétérans : âge atteint l’année de fin de saison (table FFE, #2665)
  - membre : date, puis année de naissance, sinon catégorie saisie
  - codes reconnus, listes nettoyées et ordonnées
  - plages : bornes incluses, dans les deux sens, ouvertes
  - exercices : aucune catégorie = commun à tous
  - tri par catégorie puis nom, inconnues à la fin
- **séances récurrentes (#1872)**
  - jours d’ouverture : dates de la période tombant les jours choisis
  - tous les N jours, N fois ou jusqu’à une date (incluse)
  - bornes : 60 séances au plus, pas invalide = une seule date, date invalide = aucune

</details>

<details>
<summary><code>src/shared/utils/clubDiploma.test.ts</code> — 2 tests</summary>

- **diplôme du maître d’armes (#2918)**
  - PDF, JPEG et PNG acceptés ; le reste refusé
- **taille du diplôme (ADR-0103)**
  - 5 Mo acceptés, au-delà refusé

</details>

<details>
<summary><code>src/shared/utils/clubImport.test.ts</code> — 3 tests</summary>

- **import des membres du club (#1872)**
  - tireurs → membres : licence, sexe, année de naissance ; lignes vides ignorées
  - dédoublonne par licence puis nom (accents/casse), complète sans écraser
  - statut par ligne, dans l’ordre du fichier

</details>

<details>
<summary><code>src/shared/utils/clubInventory.test.ts</code> — 21 tests</summary>

- **normalizeItemInput**
  - exige un nom
  - applique les valeurs par défaut et nettoie le texte
  - borne la quantité et arrondit le prix
  - refuse un prix négatif ou absurde
  - refuse une date mal formée
  - refuse une garantie qui finit avant l’achat
  - ignore une arme inconnue
- **dates et retards**
  - localIsoDate formate en AAAA-MM-JJ local
  - addDays gère les fins de mois
  - un prêt est en retard après l’échéance, jamais une fois rendu
  - alerte garantie : expire dans les 90 jours, pas si déjà expirée
- **computeInventorySummary**
  - compte hors réformés, valeur et prêts
- **toCsv**
  - séparateur ;, BOM, virgule décimale et échappement
- **seriesNames (ajout en série)**
  - numérote sur deux chiffres à partir de 01
  - reprend après le plus grand suffixe existant, sans doublon (casse ignorée)
  - ignore un suffixe déjà saisi dans le nom de base
  - élargit la numérotation au-delà de 99
  - échappe les caractères spéciaux du nom
  - refuse un nom vide
- **échéance des prêts (#1872)**
  - J-7 alerte, J-3 orangé, dépassé rouge ; rendu ou sans date : rien
  - compte les prêts en alerte pour la pastille du club

</details>

<details>
<summary><code>src/shared/utils/clubInventoryIO.test.ts</code> — 11 tests</summary>

- **parseDelimited**
  - lit le CSV « ; » avec guillemets, retours ligne et BOM
  - détecte la virgule si c’est le séparateur
  - ignore les lignes vides
- **toIsoDate**
  - accepte ISO, dd/mm/aaaa et numéro de série Excel
- **itemsToRows / rowsToItems**
  - aller-retour sans perte des champs utiles
  - accepte les libellés français, les codes internes et les colonnes dans un ordre quelconque
  - signale les lignes invalides sans bloquer les autres
  - refuse un fichier sans colonne Nom
  - convertit les dates Excel numériques des colonnes de date
- **catégories du club dans l’échange**
  - écrit le nom de la catégorie propre et la relit vers sa clé
  - une catégorie inconnue retombe sur « Autre »

</details>

<details>
<summary><code>src/shared/utils/clubLoanContract.test.ts</code> — 7 tests</summary>

- **clubLoanContract**
  - échappe les données saisies
  - produit la fiche avec emprunteur, matériel, dates et zones de signature
  - affiche « — » quand la date de retour est absente
- **armes des exercices**
  - garde les codes valides, sans doublon, dans l ordre canonique
- **facture PDF**
  - accepte un PDF base64 et refuse le reste
- **contrat de prêt groupé (#1872)**
  - regroupe les prêts en cours du même tireur, même jour, même échéance
  - un seul contrat liste tout le matériel, emprunteur une fois

</details>

<details>
<summary><code>src/shared/utils/clubLoanSummary.test.ts</code> — 5 tests</summary>

- **clubLoanSummary**
  - regroupe les prêts en cours par élève trié, effacés en dernier
  - construit le tableau élèves × types
  - ajoute les zones de signature sur chaque fiche
  - affiche le logo du club, refuse une source non image
  - échappe le HTML des fiches

</details>

<details>
<summary><code>src/shared/utils/clubMemberStatsRows.test.ts</code> — 6 tests</summary>

- **statistiques détaillées d’un membre en lignes (#1872)**
  - identité, période et bilan
  - sans zone, carton ni combat détaillé : seules les sections renseignées apparaissent
  - zones du corps : déduction des zones A/B/C et lignes non nulles seulement
  - codes retirés (avant-bras, cuisse, pied) : gardés dans l’historique (ADR-0058)
  - salves et cartons : seulement si des combats les ont relevés
  - combats, assiduité, face-à-face, progression et remarques

</details>

<details>
<summary><code>src/shared/utils/clubMembersExport.test.ts</code> — 2 tests</summary>

- **exportClubMembersToFFF**
  - écrit en-tête et lignes FFF
  - se réimporte (nom, licence, sexe, date)

</details>

<details>
<summary><code>src/shared/utils/clubMembersIO.test.ts</code> — 12 tests</summary>

- **membersToRows**
  - écrit les en-têtes français et les valeurs lisibles
  - laisse vides les champs absents
- **aller-retour CSV**
  - se relit à l’identique (nom, licence, sexe, dates, armes, notes)
- **rowsToMembers**
  - reconnaît les colonnes sans accents, ni casse, dans un ordre libre
  - accepte l'année seule, et refuse les années hors plage
  - accepte les sexes et latéralités en libellés français
  - marque archivé un membre dont Actif vaut Non
  - ignore les lignes sans nom ni prénom
  - refuse un fichier sans colonne Nom
  - refuse un fichier vide
- **isMemberTable**
  - reconnaît une table avec une colonne Nom
  - ne prend pas pour une table un fichier FFF ni une table sans Nom

</details>

<details>
<summary><code>src/shared/utils/clubPlan.test.ts</code> — 5 tests</summary>

- **plan de cours et bilan (#1872)**
  - plan : titre requis, durée bornée, consignes multilignes, chevrons retirés
  - durée totale et format
  - bilan : note 1..5, textes nettoyés, vide → undefined
- **planAsMessage (ADR-0102)**
  - plan seul : ni présents, ni ressentis, ni noms de membres
  - tronqué à la limite

</details>

<details>
<summary><code>src/shared/utils/clubQr.test.ts</code> — 3 tests</summary>

- **QR Mode Club (#1872)**
  - membre : aller-retour, casse tolérée
  - piste : aller-retour, bornes 1..99
  - rejette tout autre contenu

</details>

<details>
<summary><code>src/shared/utils/clubScanFlow.test.ts</code> — 5 tests</summary>

- **scan webcam : piste puis 2 cartes (#1872)**
  - piste puis tireurs → complet
  - ordre libre : tireurs puis piste
  - erreurs : piste hors séance, même tireur deux fois
  - troisième carte : remplace le second tireur ; nouvelle piste : change la piste
  - anti-répétition du même QR

</details>

<details>
<summary><code>src/shared/utils/clubShare.test.ts</code> — 4 tests</summary>

- **partage Mode Club (#1872)**
  - exercices : aller-retour, images conservées, entrées invalides ignorées
  - erreurs : JSON invalide, mauvais format, vide
  - plan : sans date ni cases cochées, arme et images conservées
  - noms de fichiers

</details>

<details>
<summary><code>src/shared/utils/clubStats.test.ts</code> — 19 tests</summary>

- **Mode Club : périodes (#1872)**
  - valide les dates ISO
  - jour, mois, trimestre, année
  - saison sportive septembre → août
  - rejette une date invalide
- **Mode Club : statistiques (#1872)**
  - V/D/nul, touches, indice, séances
  - durée moyenne : combats terminés chronométrés seulement
  - membre sans combat : zéros
  - vainqueur explicite prime sur le score
  - classement : % victoires puis indice
  - face-à-face trié par nombre de combats
  - progression par trimestre, chronologique
  - progression par saison : un seul groupe
  - winnerFromScore
- **Mode Club : zones de touche Sabre Laser (docs/adr/0031)**
  - portées et reçues par zone, côté A ou B, zones inconnues et autres lettres ignorées
- **Mode Club : zones du corps (docs/adr/0055)**
  - touches portées / reçues par zone du corps, côté A ou B, indépendantes du score
- **Mode Club : salves (docs/adr/0056)**
  - salves du membre côté A ou B, combats comptés seulement, score inchangé
- **Mode Club : salves sans effet sur le bilan (docs/adr/0056)**
  - victoires, défaites, indice et touches identiques avec ou sans salves
- **localIsoDate (docs/adr/0057)**
  - jour local, quel que soit le fuseau du poste
- **Mode Club : cartons (docs/adr/0094)**
  - cartons du membre côté A ou B, combats relevés seulement, score inchangé

</details>

<details>
<summary><code>src/shared/utils/clubWeapon.test.ts</code> — 5 tests</summary>

- **normalizeSessionWeapons**
  - ordre canonique, sans doublon ni code inconnu
  - accepte une chaîne « F,E » et refuse le reste
- **primarySessionWeapon**
  - 1re arme de compétition, sinon « A », sinon rien
- **sessionCoversWeapon**
  - séance sans arme ou sans filtre : toujours retenue
  - séance multi-armes : retenue si elle contient l’arme

</details>

<details>
<summary><code>src/shared/utils/countries.test.ts</code> — 8 tests</summary>

- **countries**
  - codes uniques et bien formés
  - drapeau emoji depuis code CIO ou ISO2
  - nom localisé et repli sur le code
  - liste triée avec drapeaux
  - formatNationality
- **countries - drapeaux SVG et recherche**
  - flagIso depuis CIO ou ISO2
  - un SVG embarqué existe pour chaque pays
  - findCountryIndex : premier pays commençant par la saisie

</details>

<details>
<summary><code>src/shared/utils/customRankingCalculator.test.ts</code> — 19 tests</summary>

- **resolveAdvancement**
  - mode all — advances everyone
  - mode fixed\_count — advances exact count
  - mode percentage — rounds correctly
  - mode fixed\_bracket — rounds down to power of 2
  - mode fixed\_bracket — minimum is 2
  - excludes forfeit/abandoned from eligible pool
  - fixed\_count does not exceed eligible count
- **simulateFormula**
  - simulates a pool-only formula
  - simulates pool + DE formula
  - returns correct pool count for 32 fencers (5-7 per pool)
  - calculates match count as n\*(n-1)/2 per pool
  - warns when pool size is below 3
  - returns empty simulation for 0 fencers
  - computes bracket size as next power of 2
  - warns when too many byes
  - includes classification phase without match count
  - tableau sans petite finale : tireurs − 1 (exempts non comptés)
  - petite finale : tableau de 8 → 8 matchs, durée comprise
  - toutes les places : tableau de 16 → 32 matchs ; borne 8 → 20 (15, 3e place, places 5-8)

</details>

<details>
<summary><code>src/shared/utils/departments.test.ts</code> — 3 tests</summary>

- **departments**
  - codes uniques, Corse et outre-mer inclus
  - normalise la saisie
  - nom et libellé

</details>

<details>
<summary><code>src/shared/utils/detachedCompetition.test.ts</code> — 10 tests</summary>

- **detachedCompetition**
  - construit puis relit l’adresse de la fenêtre détachée
  - remplace le fragment et la requête de la fenêtre principale
  - fenêtre principale : aucune épreuve
  - refuse un identifiant hors format
  - reconnaît les messages de la fenêtre détachée
  - épreuve modifiée : portée par l’adresse de la fenêtre détachée
  - messages : état « modifiée » au rattachement, fermeture demandée par la principale
  - option de window.open : une fenêtre (popup), sans taille ni position imposées
  - origine file:// opaque : cible « \* »
  - onglet Salle d’une journée (ADR-0067) : adresse, clé de fenêtre, messages

</details>

<details>
<summary><code>src/shared/utils/epreuveTag.test.ts</code> — 4 tests</summary>

- **epreuveTagOf**
  - catégorie jeune et sexe : M11 F, M13 H
  - seniors mixtes : Senior M
  - vétérans et +35
  - élément absent omis

</details>

<details>
<summary><code>src/shared/utils/errorLogger.test.ts</code> — 6 tests</summary>

- **logError / getErrorLogs**
  - persiste une erreur avec message et stack
  - accepte une chaîne en entrée (sans stack)
- **logWarning / logInfo**
  - enregistre les niveaux warn et info
- **clearErrorLogs**
  - supprime tous les logs
- **exportLogs**
  - exporte un JSON parsable
- **trim à 100 entrées**
  - ne conserve que les 100 dernières

</details>

<details>
<summary><code>src/shared/utils/escapeHtml.test.ts</code> — 4 tests</summary>

- **escapeHtml (src/shared/utils)**
  - échappe & \< \> " ' et \`
  - null et undefined donnent une chaîne vide, 0 reste 0
  - même résultat que escHtml de src/remote/common.js
  - aucune copie locale dans app.js, bookToc.ts, clubLoanContract.ts

</details>

<details>
<summary><code>src/shared/utils/eventDay.test.ts</code> — 9 tests</summary>

- **eventDay (#1714)**
  - parse et sérialise les armes
  - autorise selon les armes (vide = toutes)
  - nom complet
  - statut commun libre / occupé
  - détecte les conflits sur toute la journée
  - pas de conflit pour deux poules successives sur la même piste
  - occupé ailleurs : ignore l’épreuve courante
- **noms d’arbitres importés des épreuves (#1872)**
  - rapproche les homonymes sans accents, casse ni ordre
  - découpe « Prénom Nom » et « NOM Prénom »

</details>

<details>
<summary><code>src/shared/utils/fencerDetailPdfExport.cards.test.ts</code> — 1 test</summary>

- **exportFencerDetailPDF : cartons**
  - motif nul : « groupe à compléter »

</details>

<details>
<summary><code>src/shared/utils/fencerExport.test.ts</code> — 31 tests</summary>

- **exportFencersToFFF**
  - commence par l’en-tête FFF;WIN;COMPETITION puis la ligne de compétition
  - met le nom en majuscules et convertit le genre
  - formate la date de naissance en D/M/AAAA comme la spécification
  - numérote la position dans la liste pour chaque tireur
  - laisse la date vide si absente
- **exportFencersToFFF — Windows-1252 (en-tête WIN)**
  - encodé en octets cp1252 : é = 0xE9 (jamais la paire UTF-8 C3 A9)
  - aller-retour : l’import BPM relit les accents du fichier encodé
- **exportFencersToTXT**
  - inclut le titre souligné quand fourni
  - indique le nombre de tireurs
  - gère la liste vide
  - affiche le nom en majuscules et l’année de naissance
  - affiche le classement préfixé de # ou un tiret
  - clôt la liste par une ligne de fin
- **exportFencersToFFF — département (#1504)**
  - écrit le département après le classement
- **exportResultsToFFF (forme de l’export Engarde)**
  - écrit l’en-tête FFF;WIN;competition;organisateur;individuel puis la ligne de compétition
  - écrit section 1 à 6 champs (dossard vide), FIE « ,, », national, rang sans statut
  - ne met aucun statut T / P en fin de ligne, tableau ou poules
  - fins de ligne CRLF, comme les exports Engarde (liste, résultats, équipes)
  - section 2 (FIE) : « ,, » et non vide
  - épreuve mixte : sexe X (comme BellePoule)
  - catégorie de la ligne 2 : code FFE en minuscules (m17, senior, v2…)
  - U15 et U17 ne sont plus confondues sous « cadet »
  - relu par l’import BPM : nom, naissance, licence, club conservés
  - trie par rang, met les rangs vides en dernier et omet les exclus
- **exportFilteredResultsToFFF : FFF d’un classement filtré (docs/adr/0043, F4d, #2734)**
  - en-tête au sexe et à la catégorie retenus ; lignes identiques au FFF complet hors rang
  - niveau et HANDI : en-tête inchangé
  - classement exportable : au moins un tireur non exclu
- **exportTeamResultsToFFF (#1949)**
  - suit la forme Engarde : en-tête par\_equipes, tireurs, puis ligne d’équipe sans tireur
- **encodeFFFWin1252**
  - encode les accents en cp1252 (é = 0xE9, € = 0x80)
  - remplace les caractères hors cp1252 par ?
- **tireur-binôme : listes et résultats FFF sans membres (docs/adr/0043, F4c)**
  - liste FFF, liste TXT et résultats FFF : le nom d’équipe seul

</details>

<details>
<summary><code>src/shared/utils/fencerStatsCalculator.test.ts</code> — 20 tests</summary>

- **FencerStatsCalculator.calculateFencerPoolStats**
  - **Calcul des victoires et défaites**
    - compte correctement les victoires
    - compte correctement les défaites
    - calcule le ratio de victoire
  - **Calcul des touches**
    - compte les touches données et reçues
    - gère le tireur comme fencerB
  - **Filtrage des matchs**
    - ignore les matchs non terminés
    - ignore les matchs où le tireur ne participe pas
  - **Cas spéciaux (abandon, forfait, exclusion)**
    - gère l'abandon (adversaire gagne)
    - gère le forfait adversaire (victoire automatique)
  - **Stats vides**
    - retourne des stats à zéro si pas de matchs
- **FencerStatsCalculator.calculateStatsBatch**
  - calcule les stats pour tous les tireurs
  - retourne une Map vide si pas de tireurs
- **FencerStatsCalculator.calculateFencerQuestStats**
  - **Calcul des points Quest**
    - attribue 4 pts Quest pour écart \>= 8
    - attribue 3 pts Quest pour écart 6-7
    - attribue 2 pts Quest pour écart 4-5
    - attribue 1 pt Quest pour écart \<= 3
  - **Cumul des points Quest**
    - cumule les points de plusieurs victoires
    - ne compte pas les défaites
  - **Stats vides**
    - retourne 0 si pas de matchs
    - retourne 0 si que des défaites

</details>

<details>
<summary><code>src/shared/utils/fileNames.test.ts</code> — 13 tests</summary>

- **fileNamePart**
  - %j → %j _(each)_
  - null, undefined, nombre
  - NFD (macOS) → NFC
  - ascii : accents et ligatures translittérés, le reste retiré
- **exportFileName**
  - morceaux joints par « \_ », vides ignorés
  - titre sans caractère valide → morceaux restants, sinon repli
  - nom réservé de Windows %s → suffixe \_ _(each)_
  - nom qui contient un nom réservé : inchangé
  - base de ${MAX\_BASE\_CHARS} caractères au plus, sans séparateur final
  - ${MAX\_NAME\_BYTES} octets UTF-8 au plus, coupe sur un caractère entier
  - ascii : nom envoyé sur un serveur
  - aucun titre ne produit de nom invalide
- **fileTimestamp / fileDate**
  - heure locale, sans « : »

</details>

<details>
<summary><code>src/shared/utils/fileParser.test.ts</code> — 57 tests</summary>

- **parseSimpleTXTFile**
  - fichier vide → success=false, erreur
  - fichier avec seulement des lignes vides → success=false
  - ligne header (nom/prenom) ignorée en position 0
  - header contenant "club" ignoré
  - 2 tireurs séparés par ;
  - 2 tireurs séparés par virgule
  - séparateur tabulation
  - extraction gender M
  - extraction gender F
  - gender H interprété comme MALE
  - gender absent → MIXED par défaut
  - lastName toujours en majuscules
  - status NOT\_CHECKED\_IN par défaut
  - warning si aucun tireur trouvé
  - nationalité FRA par défaut
  - BOM UTF-8 supprimé correctement
- **parseFFEFile**
  - fichier vide → success=false, erreur
  - format standard NOM;PRENOM;SEXE;DATE;NATION;LIGUE;CLUB;LICENCE;CLASSEMENT
  - BOM UTF-8 supprimé
  - date ISO AAAA-MM-JJ lue comme 15 mars 1995 (#2395)
  - date JJ/MM/AAAA toujours lue correctement (#2395)
  - ligne malformée (moins de 2 champs) ignorée avec warning
  - gender F détecté
  - gender M détecté
  - tireur complet avec toutes les colonnes
  - plusieurs tireurs
  - status NOT\_CHECKED\_IN par défaut
  - lastName toujours en majuscules
- **parseXMLFile**
  - XML vide → success=false
  - XML sans balises Tireur → success=false
  - catégorie du tireur lue si le fichier la porte (docs/adr/0039)
  - un tireur complet
  - tireur féminin détecté
  - plusieurs tireurs
  - tireur sans Nom ou Prenom ignoré
  - status NOT\_CHECKED\_IN par défaut
  - nation FRA par défaut si absente
- **issue #906 — import .fff**
  - aller-retour avec seulement nom/prénom
  - nom contenant « nom » / « x » (pas pris pour un en-tête)
  - fichier sans en-tête : premier tireur conservé
  - club contenant une virgule : champs non décalés
  - département : aller-retour export/import FFF (#1504)
  - département : lu après le classement, nationalité non confondue (#1504)
  - fichier FFE réel (Windows-1252, lignes de métadonnées)
  - decodeTextFile garde l’UTF-8 valide
  - .fff ouvert via « Importer XML » → parseur FFE
- **issue #906 — lignes .fff avec champs omis**
  - tireur conservé : %s _(each)_
  - section personnelle incomplète : club et licence non décalés
- **parseXMLFile — #1504 (arbitres, département, latéralité)**
  - normalise le département 095 → 95 et 5 → 05
  - lit la latéralité
  - lit les arbitres du bloc \<Arbitres\> (références de poule ignorées)
  - pas de bloc \<Arbitres\> → referees absent
- **parseXMLFile — classement d'entrée : Ranking (.cotcot BellePoule 4) et Classement**
  - .cotcot BellePoule 4 : Ranking seul est lu
  - XML extranet : Classement seul est lu
  - Engarde : Classement et Ranking identiques, même valeur
  - .cotcot après compétition : Classement est la place finale, Ranking le classement d'entrée
  - Ranking à 0 (sans classement d'entrée) : la place finale n'est pas prise pour un classement

</details>

<details>
<summary><code>src/shared/utils/fileParser/federalImport.test.ts</code> — 19 tests</summary>

- **decodeXmlEntities**
  - décode les entités nommées et numériques en un seul passage
- **parseXMLFile (#1938)**
  - décode les entités, lit la date de naissance
  - date de naissance : jj.mm.aaaa, jj/mm/aaaa ou ISO ; date impossible ignorée
  - reconstitue les équipes depuis l'attribut Equipe (section \<Equipes/\> vide)
  - utilise le nom de la section \<Equipes\> quand Equipe référence un ID
  - lit le rang d’entrée de l’équipe (Classement) quand le fichier le porte (docs/adr/0044)
- **parseCompetitionHeader**
  - lit les valeurs brutes et les fait correspondre au formulaire
  - reconnaît une épreuve par équipes
  - ignore le DOCTYPE et signale les valeurs inconnues
  - normalise dates et heures
- **guessFieldsFromFileName**
  - lit arme / sexe / catégorie du nom de fichier de l'extranet
- **buildFederalImport**
  - classe les fichiers du .zip
  - fusionne xml / fff / txt sans doublon ni incohérence
  - signale les écarts xml / fff, la source choisie fait foi
  - signale un fichier d'arbitres vide sans bloquer
  - réduit les équipes aux tireurs retenus
  - sans XML : tireurs du FFF, champs devinés depuis le nom de fichier
- **encodages des fichiers réels**
  - XML annoncé ISO-8859-1 mais écrit en UTF-8 : décodé en UTF-8
  - XML réellement en ISO-8859-1 : repli Windows-1252

</details>

<details>
<summary><code>src/shared/utils/fileParser/fencerTemplate.test.ts</code> — 3 tests</summary>

- **buildFencerImportTemplate**
  - commence par un BOM UTF-8 et contient les colonnes attendues
  - est relu par le parseur d'import avec tous les champs de l'exemple
  - relit un champ entre guillemets contenant un séparateur (cas Excel)

</details>

<details>
<summary><code>src/shared/utils/fileParser/rankingParser.test.ts</code> — 4 tests</summary>

- **import de classement CSV à en-têtes (#1025)**
  - détecte l'en-tête quel que soit l'ordre des colonnes
  - affecte le classement par nom + prénom, sans accents ni casse
  - identifie en priorité par numéro de licence
  - ignore les lignes sans classement valide

</details>

<details>
<summary><code>src/shared/utils/fileParser/veteranGroups.test.ts</code> — 5 tests</summary>

- **catégories vétérans regroupées (#2684)**
  - codes des Challenges des Titans : V1-V2 → V1, V34 → V3, VET dames → +35
  - catégorie la plus jeune, sans casse, accents ni espaces
  - « VET » : +35 pour les dames, V1 sinon
  - codes simples inchangés, codes inconnus toujours signalés
  - le libellé du fichier reste dans les données fédérales (restitué à l’export XML)

</details>

<details>
<summary><code>src/shared/utils/gregLevel.test.ts</code> — 10 tests</summary>

- **niveau GREG (#1328)**
  - garde les 7 codes de l’ancien BPM - Escrime, « Autre » par défaut
  - envoie le niveau choisi dans le champ niveau du formulaire
  - envoie « Autre » tant qu’aucun niveau n’est choisi
- **levelFromFederalDomain (#1328)**
  - propose le niveau d’après le Domaine de l’extranet
  - retombe sur « Autre » pour I, C, \* et les valeurs inconnues
  - ne propose rien sans Domaine
- **niveau à l’import (#1328)**
  - lit l’attribut Niveau d’un fichier BPM - Escrime
  - propose le niveau d’après Domaine quand Niveau est absent
  - n’invente rien sans Niveau ni Domaine
- **export XML : attribut Niveau (#1328)**
  - écrit « X » par défaut et le niveau choisi sinon

</details>

<details>
<summary><code>src/shared/utils/gregPublication.test.ts</code> — 11 tests</summary>

- **buildGregFields (#1328)**
  - traduit une compétition individuelle en champs GREG
  - bascule sur les équipes, le sexe féminin et le statut terminé
  - mixte = H comme dans l'ancien BPM - Escrime
  - refuse une compétition sans lieu (le serveur l'exige)
  - refuse les armes et catégories sans code GREG
  - mappe les catégories jeunes sur leur code M\<âge\>
- **gregFileName (#1328)**
  - produit un nom sûr avec extension .xml
- **toNativeRootTag (#1328)**
  - passe au pluriel pour les équipes
  - laisse le XML individuel intact
- **isGregUrl (#1331)**
  - reconnaît les adresses escrime-info.com comme l'ancien BPM - Escrime
  - laisse passer les autres serveurs

</details>

<details>
<summary><code>src/shared/utils/handedness.test.ts</code> — 4 tests</summary>

- **needsLeftHandedSwap (#1439)**
  - gaucher A contre droitier B : inversion
  - gaucher B contre droitier A : déjà à gauche
  - deux gauchers ou deux droitiers : placement de l’appel
  - armes non olympiques : jamais

</details>

<details>
<summary><code>src/shared/utils/i18nCsv.test.ts</code> — 5 tests</summary>

- **i18n CSV (#1079)**
  - exporte key, fr, langue avec échappement CSV et BOM
  - aller-retour : parse ce qu’il exporte
  - accepte le point-virgule (Excel FR) et les retours à la ligne dans une cellule
  - applique les traductions, garde l’ordre de la référence, ignore cellules vides et clés inconnues
  - refuse un CSV sans en-tête attendu

</details>

<details>
<summary><code>src/shared/utils/inkSaving.test.ts</code> — 6 tests</summary>

- **applyInkSaving**
  - insère la feuille avant \</head\> sans retirer de contenu
  - préfixe le style quand il n’y a pas de \<head\>
  - est idempotent
  - retire les fonds et ramène le texte en noir
- **réglage inkSaving**
  - est désactivé par défaut
  - n’accepte que un booléen

</details>

<details>
<summary><code>src/shared/utils/inlineScoreInput.test.ts</code> — 31 tests</summary>

- **parseInlineScoreInput**
  - vide
  - score numérique
  - V = score max (insensible à la casse)
  - V sans score max = invalide
  - W+chiffre = victoire au score indiqué (#2484)
  - formats invalides
- **resolveInlineSubmit : règlement t.38.1**
  - W5 contre 5 : égalité au score max refusée
  - V contre 5 : refusé, sans fenêtre de départage
  - W4 contre 4 : victoire à égalité sous le max acceptée
  - W4 contre 2 : victoire 4-2 enregistrée, sans vainqueur imposé (#2484)
  - W4 dans la case miroir (inversée), contre 2 déjà saisi : victoire 2-4
  - W3 contre 4 : refusé, le vainqueur doit avoir le score le plus haut
  - W saisi en premier puis adversaire plus haut : refusé
  - W5 (score max) contre 2 : équivaut à V
  - W4 contre 4 sans départage par victoire : égalité refusée
  - W4 contre 2 sans départage par victoire : victoire au score acceptée
  - Sabre Laser : W contre un score différent refusé (W réservé à l’égalité)
  - Sabre Laser : W15 contre 15 désigne le vainqueur
  - Sabre Laser : égalité au max acceptée avec vainqueur
  - Sabre Laser : égalité sans vainqueur → départage, jamais de match nul
  - Sabre Laser : V refusé
- **isInlineScoreComplete**
  - max 5 : tout chiffre et V sont complets
  - max 15 : « 1 » attend un second chiffre
  - incomplet : W seul, vide, sans max, V au laser
- **inlineCellText / victoryLabel**
  - victoire au max = V, sous le max ou à égalité = W, sinon le score
  - Sabre Laser : victoire au score, W seulement à égalité
  - affichage : V seul au max, V+score sinon, toujours V+score au laser
- **winMarkError (fenêtres de score, #3098)**
  - accepte W4 contre 2 et contre 4
  - refuse W4 contre 5
  - Sabre Laser : W réservé à l’égalité
  - score modifié depuis le W : marque ignorée

</details>

<details>
<summary><code>src/shared/utils/localeFormat.test.ts</code> — 12 tests</summary>

- **formats selon la langue active (#1160)**
  - français par défaut
  - anglais : date jour/mois, point décimal
  - allemand : date à points, virgule décimale
  - cantonais (zh-HK) : date et heure localisées
  - langue inconnue : étiquette transmise telle quelle
  - italien : it-IT
  - portugais : pt-PT, russe : ru-RU
- **pluriels (Intl.PluralRules, #1160)**
  - 0 / 1 / 2 en français (0 est singulier) et en anglais
  - cantonais : une seule forme
  - clés candidates : catégorie, puis \_other, puis la clé nue
- **formatDay : jour enregistré, sans décalage de fuseau**
  - %s : épreuve du 1er septembre, naissance du 1er janvier _(each)_
  - langue active ou imposée ; vide si absente ou invalide

</details>

<details>
<summary><code>src/shared/utils/matchReplay.test.ts</code> — 7 tests</summary>

- **buildMatchReplay (#1074)**
  - trie par horodatage et calcule le temps écoulé
  - score\_change fait foi : les touches ne sont pas recomptées
  - score final seul : le score progresse avec les touches puis se recale
  - sans score\_change : cumule touches et sorties d’arène (points à l’adversaire)
  - accumule les cartons par côté sans muter les images précédentes
  - journal vide → aucune image
- **formatReplayOffset**
  - mm:ss

</details>

<details>
<summary><code>src/shared/utils/miniCalendar.test.ts</code> — 5 tests</summary>

- **mini-calendrier (#1872)**
  - novembre 2026 : commence le lundi 26 octobre, 6 semaines
  - mois commençant un lundi (juin 2026)
  - février bissextile
  - navigation entre années
  - libellés localisés

</details>

<details>
<summary><code>src/shared/utils/multiFormatExport.test.ts</code> — 69 tests</summary>

- **exportRankingCSV**
  - includes header row
  - uses semicolon as separator
  - assigns sequential rank numbers
  - marks FORFAIT fencer with F
  - marks EXCLUDED fencer with X
  - marks ABANDONED fencer with MED (médical, #1256)
  - normal fencer has empty status cell
  - outputs Excel formula when includeFormulas=true
  - outputs numeric index when includeFormulas=false
  - handles empty ranking list
- **exportResultsXMLFFE**
  - produces valid XML declaration
  - includes competition title
  - includes fencer data
  - avant les poules : tous les inscrits dans \<Tireurs\>, comme BellePoule (#2719)
  - sans liste d’appel fournie : \<Tireurs\> vide, jamais les inscrits bruts (ADR-0039)
  - après les poules : seul le classement des poules, non classés exclus (ADR-0039)
  - date de naissance : jour enregistré, quel que soit le fuseau
  - escapes XML special chars in title
  - uses final rank from finalResults when available
  - uses CompetitionIndividuelle root tag
  - uses CompetitionParEquipes root tag for team events (#1949)
  - includes pool phase when pools provided
  - inclut les exempts du 1er tour dans leurs cases (#1328)
  - includes elimination bracket when tableauMatches provided
  - publie les arbitres des poules et du tableau (#1328)
  - statut %s écrit %s _(each)_
  - forfait à l’appel (dns) : absent (#2719)
  - **carton noir (#1418)**
    - rang vide (NULL) pour le carton noir, les suivants remontent
    - poules seules : les ex aequo du classement des poules sont gardés (ADR-0043, F4d)
    - exclusion simple : sans rang, les suivants remontent (FIE o.74, ADR-0043 amendée, F4d)
- **exportDetailedStatsCSV**
  - includes competition title in header
  - includes VMoy and DMoy columns
  - calculates average correctly (3V 1D → 75%)
  - handles zero matches without division error
- **describeMatchEvent**
  - describes touch event with zone and points
  - describes card event without exclusion
  - describes card event with exclusion
  - describes voluntary arena exit
  - describes non-voluntary arena exit
  - describes score\_change with scores and referee
  - returns empty string for unknown event type
- **exportMatchTimelineJSON**
  - produces valid JSON
  - includes title and event count
  - includes competition name when provided
  - sets competitionName to null when omitted
  - includes exportedAt ISO timestamp
- **exportResultsHTML**
  - returns valid HTML structure
  - includes competition title
  - includes ranking table headers
  - renders fencer row in final results
  - renders pool ranking row
  - classement final complet : non-qualifié listé, exclu sans rang « - » (docs/adr/0043 F4d, #2823)
  - textes échappés : balise dans un nom ou un titre écrite comme du texte
- **export pour la fédération (#1949)**
  - calcule la saison sportive septembre → août
  - saison et date de l’épreuve : jour enregistré, quel que soit le fuseau
  - sans données fédérales : ID vide (jamais l’identifiant interne), saison calculée
  - aller-retour import → export : ID, saison, domaine et valeurs brutes restitués
  - équipes : racine CompetitionParEquipes, nom fédéral, tireurs imbriqués, classement
- **exportResultsXMLFFE — FIE 3.3 (#1957)**
  - porte Version="3.3" à la racine
  - exporte la latéralité G pour un gaucher, D sinon
  - exporte le score cible réel du tableau (maxScore), 15 par défaut
  - un exempt produit deux \<Tireur\>, le second vide
  - ajoute Date et Heure au match à partir de startTime
  - withTableauMaxScore : score cible posé sur les matchs qui n’en ont pas, ScoreMax écrit
  - **statuts abandon / forfait / exclusion en tableau (#1957, lot 2)**
    - %s du tireur A : « %s », adversaire « V » _(each)_
    - statut du tireur B : le code va au bon côté, même si son score est le plus haut
    - sans statut spécial (ou tireur inconnu du match) : V / D selon le score
- **tireur-binôme : exports fédéraux et CSV sans membres (docs/adr/0043, F4c)**
  - XML FFE : le binôme est exporté sous son nom, sans ses membres
  - CSV du classement et CSV des statistiques : sans membres

</details>

<details>
<summary><code>src/shared/utils/pdfExport/announcedTime.test.ts</code> — 3 tests</summary>

- **date et heure annoncées**
  - jj/mm/aaaa et HH:MM en heure locale
  - tronquée à la minute, sans « ≈ »
  - absente ou illisible : vide (case blanche)

</details>

<details>
<summary><code>src/shared/utils/pdfExport/appelPdf.test.ts</code> — 9 tests</summary>

- **feuille d'appel (#2718)**
  - affiche le titre de l'épreuve dans l'en-tête
  - applique le modèle « Appel » : titre, couleurs, éléments masqués
  - ignore le modèle d'un autre document
  - l'ordre du modèle range les éléments
  - échappe le titre et les données des tireurs
  - colonne Niveau : libellé de la formule selon le niveau du tireur (ADR-0043)
  - modèle « Appel » : en-tête, séparateur, liste, pied de page
- **impression directe de l'appel (#2718)**
  - imprime la feuille avec le titre de l'épreuve
  - refuse une liste vide

</details>

<details>
<summary><code>src/shared/utils/pdfExport/artisticBlankPdf.test.ts</code> — 14 tests</summary>

- **feuille papier du juge**
  - une par prestation, chacune avec son en-tête, son juge et sa signature
  - une prestation choisie : elle seule ; sortie depuis : aucune feuille
  - sans prestation : une seule feuille, prestation à écrire, même sans aucune inscrite
  - phrases puis critères, maximum de chaque note, cases vides
  - grille de phrase : une colonne par critère ; élément : niveau en %, sans difficulté
  - Kata : cellules et passes, puis critères et connexion par cellule
  - Kata sans connexion notée : pas de colonne
  - deux programmes : même feuille, chaque programme avec son numéro, son juge et sa signature
  - ni total, ni N1, ni N2 à remplir : les seuls tableaux et lignes sont ceux du juge
  - aucune note ni donnée saisie, même si le rapport en porte ; ni mention, ni portée
  - aucune règle dans le générateur : sans règlement fourni, rien à noter
  - règlement : nom et révision sur chaque feuille ; logo du poste ; tout texte échappé
  - impression et PDF : même feuille, nom proposé
  - jamais dans le dossier complet, qui garde ses quatre feuilles

</details>

<details>
<summary><code>src/shared/utils/pdfExport/artisticPdf.test.ts</code> — 47 tests</summary>

- **feuilles artistiques**
  - échappe titres et épreuve, jamais de balise injectée
  - classement : rang, note finale, mention provisoire
  - mention provisoire sur toutes les feuilles de notes, jamais sur l’ordre
  - Kata : un tableau par passage, nom traduit, note de l’autre passage en tiret
  - aucun arrondi caché : deux décimales à l’affichage, valeur du calcul intacte
  - ordre de passage : trié par passage, sans note
  - ordre de passage : état traduit par l’écran, échappé, jamais le code ; aucune portée annoncée (docs/adr/0092 § 5)
  - ordre de passage à deux programmes : une liste par programme, nommée, dans l’ordre du rapport (docs/adr/0128 § 6)
  - ordre de passage : une seule liste sans titre à un programme, ses en-têtes même vide
  - détail : note écartée et incomplète signalées, absent = tiret
  - PV : incident tranché avec libellé du motif, temps m:ss
  - PV vide : message
  - profil /20 (ADR-0124) : feuille classement réutilisée, technique et artistique
  - nom de fichier assaini
  - A12 : règlement personnalisé, nom, révision et libellés sur ses feuilles, échappés
  - Chorégraphie r2 : N1 /20, N2 /10, pénalité de durée décidée au procès-verbal
  - PV : les pénalités de durée décidées viennent après les incidents
  - officiel générique : nom sans révision ; profil publié : aucune ligne ajoutée
- **feuille « bulletin » (docs/adr/0092 § 3, 0127 § 14)**
  - une ligne par phrase, puis les critères et le total ; absent = tiret, manquante signalée
  - un seul juge : rien de ses pairs, ni carton, ni note finale de la prestation
  - note écartée et bulletin incomplet signalés
  - règlement à grille de phrase : une colonne par critère, la note en est la somme rendue
  - éléments annoncés : nom de l’élément et niveau en %, sans difficulté
  - Kata, passage 1 : une ligne par cellule, une colonne par passe
  - Kata, passage 2 : critères et connexion ; non évalué, pas encore notée, rien à noter
  - juge non choisi ou absent du rapport : aucun bulletin
  - mention provisoire, règlement, portée ; toute donnée échappée, sans libellés aussi
  - export : le nom proposé porte le numéro du juge
  - nom de fichier : porte le juge
- **HTML et logo (docs/adr/0128 § 5)**
  - %s : logo du poste, s’il existe _(each)_
  - %s : même générateur, page autonome, rien à charger ni à exécuter _(each)_
  - noms complets compris : document du DT
- **fiche d’une prestation (docs/adr/0092 § 3, 0128 § 7)**
  - une prestation seule, avec son rang dans la portée ; sans rang : un tiret
  - option : sans choix, toutes les prestations, feuille inchangée, sans rang
  - secret des notes : rien de plus que la feuille \`detail\`, le rang excepté
  - prestation absente du rapport : aucune note d’une autre
  - la fiche garde le titre et le nom de fichier de \`detail\`
  - les autres feuilles ignorent le choix
- **dossier complet (docs/adr/0092 § 3, 0128 § 7)**
  - réunit ordre, classement, notes détaillées et procès-verbal, dans cet ordre, tels quels
  - assembleur commun : page de garde, sommaire des quatre feuilles, une page chacune ; jamais un bulletin
  - PDF : le sommaire porte les numéros de page comptés par le bureau
  - page de garde : le titre de l’épreuve
  - impression et HTML : sommaire sans numéros de page, même avec le compteur actif
  - l’ordre de passage vient de son rapport, les notes de la portée choisie
  - page de garde : un logo qui n’est pas une image intégrée est ignoré, rien du réseau
  - libellé du dossier : clé \`pdf.\*\` (docs/adr/0092 § 5)
  - nom proposé : dossier et épreuve, selon la sortie

</details>

<details>
<summary><code>src/shared/utils/pdfExport/blackCardReportPdf.test.ts</code> — 2 tests</summary>

- **generateBlackCardReportHTML (#1829, annexe 14 FFE)**
  - une page par tireur exclu, champs pré-remplis et échappés
  - motifs de l’arme à cocher, cumul et autre ; source du journal (#2190)

</details>

<details>
<summary><code>src/shared/utils/pdfExport/bookCover.test.ts</code> — 2 tests</summary>

- **bookCoverLines (page de garde du dossier)**
  - date, lieu, organisateur et horaires de l’épreuve
  - informations absentes omises ; heure héritée lue sur le champ daté

</details>

<details>
<summary><code>src/shared/utils/pdfExport/bookPdf.test.ts</code> — 8 tests</summary>

- **countSectionPages**
  - sans bureau (navigateur) : undefined
  - préload sans comptage : undefined
  - une valeur par section, dans l’ordre
  - un échec ou une exception : undefined
- **exportBookPDF**
  - avec comptage : sommaire sur la page de garde, sections à partir de la page 2
  - sommaire long : page de garde de 2 pages comptée, numéros décalés
  - sans comptage : sommaire sans numéros, PDF produit quand même
  - sans donnée : erreur explicite

</details>

<details>
<summary><code>src/shared/utils/pdfExport/bookToc.test.ts</code> — 6 tests</summary>

- **bookToc**
  - pages de départ après la page de garde (sommaire compris)
  - échappe le HTML
  - sommaire avec numéros de page
  - page de garde : informations de l’épreuve, sommaire sur la même page
  - sans comptage : pas de numéros
  - ordre et inclusion des sections

</details>

<details>
<summary><code>src/shared/utils/pdfExport/bracketTreeFull.test.ts</code> — 9 tests</summary>

- **arbre entier (#2602)**
  - tableau principal puis tableaux de classement, une page chacun
  - A4 : tableau de 32 découpé en tuiles ; A3 : une seule page
  - aucun match : erreur
- **arbre : heure annoncée de chaque tour en en-tête**
  - nom du tour suivi de HH:MM locale, à la minute, sans « ≈ »
  - sans version publiée : en-têtes sans heure, comme avant
  - grand tableau découpé en tuiles : même en-tête
- **arbre : rang d’entrée et club**
  - %s, tableau de %i : rang devant le nom, club imprimé et échappé _(each)_
  - exempté : sur sa branche avec rang et club, sans mention ni case d’en face
  - tours suivants : pas de rang

</details>

<details>
<summary><code>src/shared/utils/pdfExport/choreographyPdf.test.ts</code> — 14 tests</summary>

- **chorégraphie PDF**
  - suit la langue : libellés repris de ceux de l’écran
  - page de garde puis une page par séquence, textes échappés
  - nom proposé assaini, sans dossier (ADR-0021)
- **escrime artistique : modèle FFE (docs/adr/0027 § 6)**
  - colonnes Offensive, Cible, Défensive, Action de jambe, sens et vignette
  - mouvement imposé marqué, référence échappée (%s) _(each)_
  - vignette : têtes vues de dessus, aux points de la scène au milieu de l’action
  - à trois : la cible est nommée, le commentaire reste, pas de flèche
  - sabre laser : une vignette de dessus par action
  - fiche technique en page de garde, champs absents vides
- **réplique dans le PDF (docs/adr/0123)**
  - sous les gestes, échappée : %s _(each)_
- **tableau sabre laser au format ASL-FFE**
  - 8 actions par tableau, réplique dans le bloc de son combattant
- **figurants et décor sur les vignettes (docs/adr/0123)**
  - %s _(each)_
- **apparence sur les vignettes (docs/adr/0123)**
  - tenue, masque, lames, fond et sol choisis
  - lame gauche, et un dessin propre à chaque arme

</details>

<details>
<summary><code>src/shared/utils/pdfExport/clubCardsPdf.test.ts</code> — 6 tests</summary>

- **cartes de membre (#1872)**
  - 10 cartes par page, nom en majuscules, code en clair
  - échappe les textes, refuse logo/QR non data:image
  - QR réels : payload BPC1:M:\<code\>
  - photo du membre sur la carte (data:image seulement)
- **QR des pistes (#1872)**
  - bornes 0..99
  - 2 pistes par page, titre, payload BPC1:A:n, nom échappé

</details>

<details>
<summary><code>src/shared/utils/pdfExport/clubPlanPdf.test.ts</code> — 5 tests</summary>

- **plan de cours PDF (#1872)**
  - en-tête, déroulé chronologique, durée totale, cases à cocher
  - heure de début : horaires réels
  - textes échappés, logo non data:image refusé, plan vide
  - sans intitulé : titre « Plan de cours »
  - images des exercices sous les consignes

</details>

<details>
<summary><code>src/shared/utils/pdfExport/clubStatsPdf.test.ts</code> — 3 tests</summary>

- **stats du club en PDF (#1872)**
  - classement : rang, nom, indice signé, textes échappés
  - classement vide : message, pas de tableau
  - fiche membre : bilan, progression, face-à-face, remarques

</details>

<details>
<summary><code>src/shared/utils/pdfExport/fileNames.test.ts</code> — 4 tests</summary>

- **noms des PDF**
  - poule, tour et épreuve, accents conservés
  - caractères interdits et morceaux vides retirés
  - nom borné à 120 caractères
  - tours du tableau en abrégé

</details>

<details>
<summary><code>src/shared/utils/pdfExport/fullCompetitionBook.announced.test.ts</code> — 3 tests</summary>

- **dossier complet : heure annoncée (ADR-0079 §9, #2813)**
  - feuille de poule du tour courant : date et heure du bloc de sa poule
  - feuille de match du tableau principal : heure du tour ; consolante : case blanche
  - sans version publiée : aucune heure

</details>

<details>
<summary><code>src/shared/utils/pdfExport/fullCompetitionPdf.test.ts</code> — 8 tests</summary>

- **exportPoolsAndTableauxNoSignaturePDF – modèles (#1712)**
  - les feuilles de poule gardent leur contenu avec le modèle poule
  - heure annoncée : poule du tour courant et tableau principal, consolante en blanc (ADR-0079 §9, #2813)
  - aucun repère OCR dans l’export sans signature
- **modèle PDF d’un autre type ignoré (#1712)**
  - poule : un modèle « classement » ne vide pas la grille
  - tableau : un modèle « classement » ne vide pas les feuilles de match
  - poule : titre personnalisé d’un modèle « classement » ignoré
- **exportFullCompetitionPDF – coins OCR (#1712)**
  - pas de cadre OCR fixe répété sur toutes les pages du dossier
  - classement provisoire : origine du classement général imprimée (#2746)

</details>

<details>
<summary><code>src/shared/utils/pdfExport/pdfColumnWidths.test.ts</code> — 6 tests</summary>

- **Largeur des colonnes (#2475)**
  - columnWidth : entier de 5 à 120 mm, sinon automatique
  - templateColumnWidths : largeurs valides du modèle de ce type seulement
  - poule : largeur sur l’en-tête de la colonne
  - tableau : largeur du modèle sur la colonne, défaut sinon
  - classements : général, final et équipes
  - withWidth : chaque en-tête de la colonne (Quest : deux)

</details>

<details>
<summary><code>src/shared/utils/pdfExport/pdfColumns.test.ts</code> — 11 tests</summary>

- **Colonnes du modèle PDF (#2475)**
  - sans choix de colonnes : poule inchangée, tableau avec rang d’entrée et club
  - tableau : rang d’entrée de chaque tireur dans sa colonne, vide sans rang
  - poule : colonnes choisies dans l’ordre du modèle, colonnes de l’écran ignorées
  - poule : pas de colonne touches, même dans un ancien modèle qui la cochait (#2536)
  - poule : tireur et matrice réordonnables, imprimés même décochés (#2726)
  - poule : statistiques décochées par défaut, tireur et matrice en tête (#2726)
  - poule : éditeur sans colonne touches
  - tableau : ordre choisi, club en colonne, touches 1 … 15
  - tableau : le nom reste imprimé même décoché, à sa place
  - modèle antérieur : colonne nouvelle ajoutée masquée ; autre type ignoré
  - touchMarksCount : entier de 1 à 45

</details>

<details>
<summary><code>src/shared/utils/pdfExport/pdfI18n.test.ts</code> — 6 tests</summary>

- **pdfT**
  - sans traducteur : texte français, paramètres interpolés, lang fr
  - avec traducteur : langue active ; clé absente → repli français
  - chaque appel du code a sa clé dans fr.json, avec le même texte
  - liste d’appel : année de naissance sans décalage de fuseau (né un 1er janvier)
  - liste d’appel : colonne nationalité avec drapeau
  - PDF en anglais : aucun libellé français dans la liste d’appel et le classement

</details>

<details>
<summary><code>src/shared/utils/pdfExport/poolPdf.test.ts</code> — 40 tests</summary>

- **generatePoolHTML – options export (#932)**
  - feuille vierge sans choix du modèle : tireur, matrice et signature seulement (#2726)
  - statistiques choisies dans le modèle laissées en blanc sur une feuille vierge (#2726)
  - dès un match fini : statistiques de l’écran, toutes à défaut
  - masque V, V/M, TD, TR, Ind et Rg avec hideStatColumns
  - conserve les colonnes non statistiques (club) avec hideStatColumns
  - applique le format paysage
- **generatePoolHTML – piste dans l'en-tête (#1653, #2726)**
  - affiche le numéro de piste sans saisie distante (pas de QR)
  - piste de la poule à défaut de celle des QR ; sinon ligne à remplir
  - place le QR tout à gauche de l'en-tête (#2943)
  - affiche le QR avec le numéro quand la saisie distante est active
- **generatePoolHTML – en-tête de la feuille arbitre (#2726)**
  - ni « Grille de poule », ni « Grille des scores », ni décompte des matchs joués
  - « Poule 1 » en toutes lettres en haut à droite (P = piste, ambigu), même taille que la piste
  - épreuve au centre, tour et poule dessous ; pas de bandeau en double
  - sans épreuve : poule en titre
  - bandeau de l’épreuve si le modèle masque l’en-tête
  - date et heure à remplir, arbitres un par ligne
  - date et heure annoncées : jj/mm/aaaa HH:MM locales, à la minute, sans « ≈ »
  - sans version publiée (null ou absent) : case blanche, comme avant
  - impression groupée : début annoncé de chaque poule par son identifiant
  - sans date ni arbitre : lignes à remplir
- **generatePoolHTML – matchs à jouer (#2726)**
  - M1 en gros, un tireur par ligne avec son numéro dans la poule
  - ordre et numéros M… des matchs selon leur numéro, comme l’empreinte (ADR-0064)
  - touches à cocher de 1 au score maximum de la poule
  - poule de 7 et plus : feuille resserrée pour tenir sur une page
  - matrice à cases carrées, côté selon la taille de la poule
  - 2 colonnes en portrait, 3 en paysage
- **generatePoolHTML – économie d'encre (#2726)**
  - diagonale grise et repères OCR noirs gardés ; numéro du tireur sans fond
- **generatePoolHTML – repères OCR (#1712)**
  - pas de cadre OCR bas-droit sans QR (export complet)
  - cadre OCR et QR présents sur une feuille avec QR
- **exportMultiplePoolsToPDF – un seul PDF (#1413)**
  - nom explicite « Poules\_Tour-N\_\<épreuve\>.pdf », caractères interdits retirés (#2601)
  - toutes les poules dans un seul fichier, une seule boîte de dialogue
- **printMultiplePoolsHTML – une seule fenêtre (#1413)**
  - toutes les feuilles dans un seul appel d'impression
- **generatePoolHTML – couleurs du modèle (#992)**
  - la surcharge de couleurs suit le CSS de base (sinon écrasée)
  - couleur invalide ignorée (injection CSS)
- **generatePoolHTML – cartons (#1829, t.124.3.e)**
  - sans carton : pas de section
  - cartons P inscrits à part des cartons de faute
  - modèle personnalisé sans la section : cartons quand même imprimés
- **generatePoolHTML – poule dédoublée (docs/adr/0074 §7)**
  - un bloc par piste en tête, QR de chacune, piste de chaque match
  - feuille papier sans saisie distante : « Pistes 4-5 » en tête, sans QR
  - poule ordinaire : pas de piste par match

</details>

<details>
<summary><code>src/shared/utils/pdfExport/printHtml.test.ts</code> — 6 tests</summary>

- **impression via la boîte intégrée (#1214)**
  - printHTML transmet le HTML à file.printHtml
  - printHTML : annulation = pas d’erreur, échec = erreur
  - classement intermédiaire : imprime le HTML du classement
  - classement général : origine tirée de la formule imprimée (#2746)
  - résultats finaux : imprime le HTML des résultats
  - rapières : imprime le tableau de classement

</details>

<details>
<summary><code>src/shared/utils/pdfExport/rankingPdf.columns.test.ts</code> — 10 tests</summary>

- **Colonnes des PDF de classement (#2475)**
  - sans choix : classement général = colonnes de l’écran, ordre fixe
  - sans choix : classement final inchangé
  - classement général : ordre du modèle, colonnes de l’écran ignorées, « Éliminé en » absent
  - classement final : seulement les colonnes qu’il connaît, dans l’ordre du modèle
  - nom toujours imprimé, même décoché
  - Quest : deux colonnes en Sabre Laser seulement
  - données saisies échappées
  - sexe en toutes lettres : Homme, Dame, vide si mixte ou inconnu
  - sexe masqué par défaut, proposé à la fin d’un ancien modèle
  - modèle de poule ignoré par les classements

</details>

<details>
<summary><code>src/shared/utils/pdfExport/refereeCommentsPdf.test.ts</code> — 2 tests</summary>

- **generateRefereeCommentsHTML (#989)**
  - une page par arbitre commenté, textes échappés
  - message si aucun commentaire

</details>

<details>
<summary><code>src/shared/utils/pdfExport/resultsPdf.test.ts</code> — 5 tests</summary>

- **generateResultsHTML**
  - affiche le classement sans modèle
  - affiche le classement avec le modèle « ranking » (feuille vide avant)
  - masque la table si l’élément est masqué dans le modèle
  - **origine du classement (#2740)**
    - élément « ranking-origin » après la table, sans modèle comme avec le modèle par défaut
    - masqué dans le modèle : absent ; sans ligne : absent

</details>

<details>
<summary><code>src/shared/utils/pdfExport/statsCharts.test.ts</code> — 4 tests</summary>

- **touchZoneFigure**
  - mannequin SVG : zone la plus touchée en foncé, zone vide en gris
- **statsCharts**
  - les 2 corps : touches données puis reçues
  - touches par match : une ligne par match joué, noms échappés
  - résumé par club : tri alphabétique, « sans club » en dernier, totaux

</details>

<details>
<summary><code>src/shared/utils/pdfExport/tableauPdf.cards.test.ts</code> — 8 tests</summary>

- **matchCardsCellHTML (#1829)**
  - cartons de faute (avec leur nombre) puis cartons P à part
  - un seul groupe quand il n’y a que des cartons de faute ou que des cartons P
  - sans carton : chaîne vide
- **feuille de match de tableau : colonne « Cartons » (#1829)**
  - cartons de A et de B sur leur ligne, entre score et signature
  - sans carton enregistré : cases vides (à remplir à la main)
- **feuille de poule et feuille de match : mêmes libellés (#1829)**
  - une seule section « Cartons » sur la feuille de poule
  - feuille de poule : jaune P d’avant le 2026-12-09 lisible (t.163, ADR-0028 § 5 bis)
  - le décompte d’un tireur se lit de la même façon sur les deux feuilles

</details>

<details>
<summary><code>src/shared/utils/pdfExport/tableauPdf.pisteQr.test.ts</code> — 7 tests</summary>

- **feuilles de match : QR d’arbitrage de la piste (#2495)**
  - saisie distante active : QR de chaque piste dans son en-tête, sans réglage du modèle
  - serveur arrêté : aucun QR
  - matchs non assignés : pas de QR, même avec d’autres pistes
  - piste sur plusieurs pages : QR répété sur l’en-tête « suite »
  - matchs de placement : QR de leur piste
  - colonne \`qr\` du modèle imprimée (#2537) : pas de QR en double dans l’en-tête
  - URL du QR : accès arbitre de la piste sur l’adresse configurée, sans secret

</details>

<details>
<summary><code>src/shared/utils/pdfExport/tableauPdf.qr.test.ts</code> — 6 tests</summary>

- **feuille de match de tableau : colonne « QR de saisie » (#2537)**
  - absente par défaut : aucune cellule QR
  - visible : un QR par match, fusionné sur les deux lignes de tireurs
  - match sans piste : cellule vide, jamais de QR factice
  - la position suit l’ordre de la colonne (avant le nom)
- **buildTableauStripQrs (#2537)**
  - sans serveur distant : aucun QR
  - un QR par match assigné à une piste, rien pour les matchs sans piste

</details>

<details>
<summary><code>src/shared/utils/pdfExport/tableauPdf.strips.test.ts</code> — 7 tests</summary>

- **generateTableauHTML – saut de page au changement de piste (#2494)**
  - par défaut : une page par piste (comportement historique)
  - option cochée explicitement : identique au défaut
  - option décochée : la piste 6 suit la piste 5 sur la même page
  - option décochée : pas de page vide quand la frontière tombe sur un changement de piste
  - option décochée : ordre par piste conservé, non assignés à la fin
  - sans piste (mono-flux) : option sans effet
  - feuille jamais coupée, en-tête de piste lié à sa première feuille

</details>

<details>
<summary><code>src/shared/utils/pdfExport/tableauPdf.test.ts</code> — 9 tests</summary>

- **generateTableauHTML – heure annoncée du tour (docs/adr/0079 §9, docs/adr/0064)**
  - heure annoncée du tour : HH:MM locale à la place de la case blanche
  - sans version publiée (null ou absent) : case blanche à remplir, comme avant
  - une heure par tour : chaque feuille porte celle de son tour
- **generateTableauHTML – feuilles d’arbitrage**
  - par défaut : sous-titre et pastille de l’élimination directe
  - options : sous-titre, pastille et libellé de tour personnalisés (feuilles de vague)
  - flux continu (feuilles de vague, #1441) : pas de saut de page forcé entre pages de feuilles
  - feuilles seules (vagues rapières, #1441) : ni bandeau titre ni pied de page
  - #2491 : catégorie et sexe de l’épreuve dans l’en-tête de chaque page
  - #2491 : sans étiquette, pas d’élément d’épreuve

</details>

<details>
<summary><code>src/shared/utils/pdfExport/teamPdf.template.test.ts</code> — 13 tests</summary>

- **PDF d’équipes et modèles PDF (#2475)**
  - sans modèle : en-tête, barre, corps, pied ; classement rang, équipe, club, tireurs
  - chaque document suit le modèle de son type : titre, couleurs, logo
  - modèle d’un autre type ignoré
  - sections masquées et ordre du modèle
  - classement : colonnes du modèle connues des équipes, dans l’ordre, équipe toujours imprimée
  - classements individuels : colonne « tireurs » ignorée
  - données saisies échappées (titre du modèle, logo)
  - **score cible des relais (colonne « Cible »)**
    - poules : cible de chaque relais, palier figé dans la rencontre
    - palier figé dans les relais, pas celui de la règle générale (ADR-0044)
    - cible de la rencontre au dernier relais : palier × titulaires² (ADR-0044)
    - tableau : cible avec le modèle Tableau
    - absente si non cochée, sans règle, en arène, en mode points ou avec le modèle d’un autre document
    - feuilles individuelles : colonne ignorée

</details>

<details>
<summary><code>src/shared/utils/pdfExport/teamPdf.test.ts</code> — 15 tests</summary>

- **teamPdf**
  - groupTeamPools : regroupe par numéro de poule
  - classement final : vainqueur, finaliste, demi-finalistes 3e ex æquo
  - classement final provisoire tant que la finale n’est pas jouée
  - sans tableau : ordre de poule
  - HTML poules : classement, score, relais, échappement
  - HTML poules format arène : poules A/B, points cumulés
  - HTML tableau : tours, exempt et matchs
  - HTML classement : rangs et tireurs titulaires
  - HTML classement : classement de l’état rendu tel quel, jamais recalculé (ADR-0044)
  - export : passe par savePDF (dialogue + impression HTML)
  - export sans rencontre : erreur explicite
  - dossier équipes : sommaire + sections choisies dans l ordre
  - dossier équipes sans donnée : erreur explicite
- **PDF du tableau d’équipes : petite finale et tableaux de classement (docs/adr/0046)**
  - petite finale (case t1-1) imprimée après la finale
  - tableaux de classement titrés par leurs places, rencontres et exempts

</details>

<details>
<summary><code>src/shared/utils/personIdentity.test.ts</code> — 3 tests</summary>

- **personIdentity (#1880)**
  - accents, casse et espaces ignorés
  - licence prioritaire, sinon nom + prénom + naissance
  - import : doublon par nom + prénom ou par licence

</details>

<details>
<summary><code>src/shared/utils/poolCalculations.test.ts</code> — 54 tests</summary>

- **generatePoolMatchOrder**
  - should generate correct match order for pool of 3 fencers
  - should generate correct match order for pool of 4 fencers
  - should generate correct match order for pool of 5 fencers
  - should generate correct match order for pool of 6 fencers
  - should generate correct match order for pool of 7 fencers
  - should generate correct match order for pool of 8 fencers
  - should generate correct count for non-standard pool sizes
  - should not have duplicate matches
  - should not have consecutive bouts for same fencer (pools 5-10)
  - should cover all fencer pairs exactly once (pools 2-10)
- **calculateFencerPoolStats**
  - should calculate stats correctly for a winner
  - should calculate stats correctly for a loser
  - should ignore unfinished matches
  - should return zero stats when no matches played
  - devrait conserver les matchs déjà disputés contre un tireur déclaré forfait (#1144)
- **calculatePoolRanking**
  - should rank fencers by victory ratio
  - should rank by ratio, not absolute victories — same wins but different match counts
  - should rank by indice (TD-TR) when V/M ratio is tied — règle officielle FIE/FFE
  - should rank active fencer first and append excluded/forfeit/abandoned at the end
- **calculateOverallRanking**
  - départage les égalités de V/M par l’indice puis par TD (#910)
  - classe ex aequo en cas d’égalité parfaite V/M, indice et TD
  - l’indice prime sur les points Quest hors Sabre Laser (#944)
  - classe les forfaits/abandons/exclus en dernier (#944)
- **formatRatio**
  - should format perfect ratio
  - should format zero ratio
  - should format ratio with 3 decimal places
- **formatIndex**
  - should format positive index
  - should format negative index
  - should format zero index
- **classement Quest (Sabre Laser)**
  - départage par Q/M et non par le total de points Quest
  - départage par indice avant les victoires par cotation
  - départage par victoires par cotation à Q/M et indice égaux
  - classement de poule : indice avant les cartons
- **forfait en cours de poule (Sabre Laser)**
  - conserve les matchs disputés et le match du forfait, ignore les matchs annulés
  - armes olympiques : match du forfait annulé, matchs déjà disputés conservés (#1144)
  - armes olympiques : le forfait est classé en fin de poule
  - DNS : forfait déclaré à l'appel (motif dns) ≠ DNF (#1256)
  - classe le forfait sur ses matchs disputés dans la poule
  - place le forfait en fin de classement général (non qualifié pour le tableau)
- **isMatchVoidedByForfeit (#1144)**
  - match terminé normal : non annulé
  - forfait ou abandon saisi sur un score : annulé
  - match non terminé : jamais annulé
  - **abandon signalé par l appareil, statut du tireur (#2000, FIE o.74)**
    - statut inchangé : combat normal, non annulé
    - statut ABANDONED : combat annulé
    - classement : V+1 et touches comptées tant que le statut est inchangé, rien une fois ABANDONED
- **distributeFencersGroupedByLevel (rapières, #1441)**
  - regroupe les mêmes niveaux dans les mêmes poules (tailles équilibrées)
  - séparation club : clubs alternés à niveau égal
- **distributeFencersToPoolsSerpentine — classement déplaçable**
  - club avant classement : échange avec le rang voisin pour éviter le conflit
  - quota BPM - Escrime : club plus nombreux que les poules → ⌈N/poules⌉ par poule toléré
  - classement en rang 1 : échanges au plus proche classement → quotas club respectés
  - têtes de poule jamais déplacées (premier chapeau)
  - nation vide : pas de conflit entre tireurs sans nationalité
  - club après classement : club de 4 sur 3 poules, une poule à 2 tolérée (k mod P)
  - club après classement : échange avec le rang voisin (+1)

</details>

<details>
<summary><code>src/shared/utils/poolCorrectionImpact.test.ts</code> — 7 tests</summary>

- **arePoolsFrozenByTableau (#1996)**
  - figées dès qu’un tableau ou une consolante existe
- **computePoolCorrectionImpact (#1996)**
  - aucun changement : tableau intact
  - têtes de série inversées : tableau obsolète, sans entrant ni sortant
  - qualification : e entre, d sort
  - rangs du tirage lus sur le tableau, pas sur le classement courant
  - matchs joués comptés (tableau + consolantes), exempts exclus
  - tireur exclu après tirage : pas compté parmi les qualifiés corrigés

</details>

<details>
<summary><code>src/shared/utils/poolOptimizer.test.ts</code> — 6 tests</summary>

- **countConflicts / minConflicts**
  - compte les tireurs en trop par poule
  - ignore les valeurs vides
- **optimizePoolConflicts**
  - atteint le minimum en conservant la taille des poules
  - préfère l'échange entre tireurs au classement le plus proche
  - ne sacrifie pas le critère prioritaire au profit du suivant
  - ne modifie pas l'entrée et ne fait rien sans critère

</details>

<details>
<summary><code>src/shared/utils/poolStrips.test.ts</code> — 4 tests</summary>

- **computePoolStrips**
  - attribue les pistes dans l’ordre des poules
  - respecte les pistes imposées et saute les pistes prises
  - ignore les poules au-delà du nombre de pistes
- **computePoolStrips – poule dédoublée (docs/adr/0074)**
  - toutes ses pistes sont prises : la poule suivante prend la première libre après

</details>

<details>
<summary><code>src/shared/utils/postTournamentReport.test.ts</code> — 2 tests</summary>

- **rapport post-tournoi**
  - buildReportExtras : classement final prioritaire + décompte poules/tableau
  - liste tous les tireurs (pas de top 5), par club, échappe le HTML

</details>

<details>
<summary><code>src/shared/utils/pseudoLocale.test.ts</code> — 6 tests</summary>

- **pseudoLocalize**
  - accentue les lettres et encadre la chaîne
  - préserve les paramètres {{nom}}
  - allonge la chaîne d'environ 40 %
  - laisse intacts chiffres, accents et symboles
- **isPseudoLocaleEnabled**
  - vrai uniquement si le drapeau vaut "1"
  - faux si le stockage lève une exception

</details>

<details>
<summary><code>src/shared/utils/rankingOriginText.test.ts</code> — 4 tests</summary>

- **rankingOriginTexts**
  - repli français identique à fr.json
  - phrases du cumul (#2735) : tours 1 à N, critères
  - %s : toutes les clés présentes, paramètres interpolés _(each)_
  - anglais : aucune phrase française

</details>

<details>
<summary><code>src/shared/utils/refereeStats.test.ts</code> — 12 tests</summary>

- **computeRefereeMatchStats**
  - compte matchs de poule terminés et en attente
  - compte matchs de tableau, ignore les exempts, crédite chaque arbitre en mode expert
  - trie par total décroissant puis nom
- **getRefereePresence (#1016)**
  - non pointé si indisponible
  - pointé tant qu’aucun match n’est généré
  - occupé avec un match assigné non terminé
  - libre quand ses matchs sont terminés
  - occupé quand la limite d’assignations est atteinte
- **propagatePoolReferee (#977)**
  - assigne le principal aux matchs sans arbitre
  - remplace l'ancien principal mais conserve une assignation manuelle
  - retire l'ancien principal quand la poule n'a plus d'arbitre
- **poolMatchesWithReferee – poule dédoublée (docs/adr/0074 §5)**
  - repli sur l’arbitre de la série du match

</details>

<details>
<summary><code>src/shared/utils/simulatedMatchEvents.test.ts</code> — 4 tests</summary>

- **decomposeLaserScore**
  - somme des zones = score
- **simulateMatchEvents**
  - Sabre Laser : touches par zone cohérentes avec le score
  - arme classique : pas de zones, durée et horodatages dans le match
  - cartons générés avec motif (rng forcé)

</details>

<details>
<summary><code>src/shared/utils/simulationEntries.test.ts</code> — 9 tests</summary>

- **tour de poules impossible à répartir (docs/adr/0041, amendée le 2026-12-14)**
  - tour 2 sous sizeMin : avertissement, poule unique approchée
  - matchs et durée plausibles : mêmes que pour une poule de 5 réalisable
  - avertissement non bloquant : aucune remarque de formule, « Enregistrer » reste actif
  - la formule n’est pas changée
  - premier tour sous sizeMin : poule unique, sans avertissement
  - tour 2 sans tireur (tous entrés directement plus loin) : non joué, avertissement
- **entrées directes bornées aux présents (docs/adr/0048)**
  - rang d’entrée au-delà de l’effectif : 1 à 16 avec 10 tireurs donnent 10
  - entrée \`from: 'initial'\` sans \`to\` : jusqu’au dernier inscrit
  - entrée \`from: \<phase\>\` sans \`to\` : jusqu’au dernier classé de la phase

</details>

<details>
<summary><code>src/shared/utils/simulationPlate.test.ts</code> — 3 tests</summary>

- **plateMatchCount (docs/adr/0078)**
  - perdants du premier tour effectif : tireurs − moitié du tableau
  - éliminés des poules, ou les deux ; moins de 2 entrants : aucun match
- **simulation : la consolante compte (docs/adr/0078)**
  - décompte et durée du tableau augmentés des matchs de la consolante

</details>

<details>
<summary><code>src/shared/utils/tableCalculations.test.ts</code> — 41 tests</summary>

- **calculateTableSize**
  - retourne 2 pour 2 tireurs
  - retourne la puissance de 2 immédiatement supérieure
  - retourne la valeur exacte si déjà une puissance de 2
  - gère 1 tireur (cas limite)
- **calculateByeCount**
  - aucun exempt pour un tableau plein
  - calcule correctement les exempts
- **getSeedPosition**
  - seed 1 est toujours à la position 0
  - seed 2 est toujours à la dernière position
  - seed 1 et 2 ont des positions bien définies
- **generateSeedingChart**
  - retourne un tableau de la bonne taille
  - contient chaque seed exactement une fois (#1080)
  - suit le placement FIE (1-8, 5-4, 3-6, 7-2)
  - chaque paire du premier tour totalise tableSize + 1
  - refuse une taille qui n’est pas une puissance de 2
  - seed 1 est à la position 0
- **placeFencersInTable**
  - place les tireurs selon leur classement pool
  - remplit avec null pour les exempts
  - place le maximum de tireurs possible
- **createDirectEliminationTable**
  - crée un tableau de 8 (8 tireurs)
  - crée un tableau de 8 pour 5 tireurs avec byes
  - le tableau a un ID unique
  - les nœuds bye avec un tireur ont un gagnant automatique
  - les nœuds avec deux tireurs ont un match créé
  - la structure du tableau est complète (tous les tours créés)
  - utilise le nom et firstPlace fournis
  - isComplete est false à la création
- **getRoundName**
  - retourne "Finale" pour round=1 en français
  - retourne "Final" pour round=1 en anglais
  - retourne "Demi-finales" pour round=2
  - retourne "Quarts de finale" pour round=4
  - retourne un nom générique pour une valeur inconnue
- **countRemainingMatches**
  - retourne 0 pour un tableau sans matchs
  - compte les matchs non-terminés (hors byes)
- **canTableStart**
  - retourne true pour un tableau plein
  - retourne true pour un tableau avec byes
- **findNodeById**
  - trouve un nœud existant
  - retourne undefined si introuvable
- **findNodeByMatch**
  - trouve un nœud via son match
  - retourne undefined pour un matchId inconnu
- **getMatchesInRound**
  - retourne les matchs du premier tour (hors byes)
  - retourne un tableau vide pour un tour sans matchs créés

</details>

<details>
<summary><code>src/shared/utils/tournamentSimulator.test.ts</code> — 5 tests</summary>

- **createRng**
  - est déterministe pour une graine donnée
- **simulateTournament**
  - joue un tournoi complet de 200 tireurs (poules → tableau → classement)
  - est reproductible : même graine → même vainqueur
  - tient pour %i tireurs _(each)_
  - refuse moins de 4 tireurs

</details>

<details>
<summary><code>src/shared/utils/trainingThemes.test.ts</code> — 5 tests</summary>

- **trainingThemes (#1500)**
  - liste fermée, Mousquetaires inclus
  - sombre : défaut partout (pas de thème arbitre, kiosk prédéfini)
  - chaque thème hors sombre change kiosk et tablette arbitre
  - Mousquetaires : piste en thème personnalisé
  - carte du match arbitre (#1808) : suit le thème choisi, pas le thème du téléphone

</details>

<details>
<summary><code>src/shared/utils/xmlProfiles.test.ts</code> — 33 tests</summary>

- **XML, profil ffe : sortie inchangée (ADR-0076)**
  - ${name} : instantané
  - équipes : instantané
- **XML, profil fie : valide contre le XSD FIE 3.3 (ADR-0076)**
  - ${name} : aucune erreur de schéma
  - équipes : aucune erreur de schéma
  - le validateur rejette l’export ffe (preuve que le test valide vraiment)
- **XML, profil fie : règles de l’ADR-0076**
  - racine : Version, Domaine fédéral, sinon C ; ni attribut BellePoule ni \<Equipes/\>
  - arme hors FIE (Sabre Laser) : X
  - issues : DNS (motif dns), DNF (forfait après un match), MED (abandon), EXC (carton noir)
  - carton noir : Classement et RangFinal omis, jamais vides
  - \<Match\> : Arbitre avant Tireur
  - NbQualifiesParPoule / NbQualifiesParIndice : formule sans suite 0 et 0 ; sans règle, tous à l’indice
  - NbQualifiesParPoule / NbQualifiesParIndice : tableau pas encore tiré, par poule d’après la règle
  - NbQualifiesParPoule / NbQualifiesParIndice : d’après la règle de la formule
  - exemptés du tour : hors des qualifiés, X dans la liste du tour, listés au tableau
  - listes des phases : Q, N et X seulement
  - listes des phases : Q et N du profil ffe gardés, sortis en N
  - abandon au tableau, \<Tireurs\> : MED en fie (liste courante), Q en ffe (instantané)
  - tireur classé normalement : pas de statut dans \<Tireurs\>
  - exclusion, issue d’un match : EXC en poule et au tableau
  - abandon avec motif dns (avant tout match commencé) : DNS
  - mêmes calculs que le profil ffe, équipes : suites, rencontres, horaires
  - mêmes calculs que le profil ffe : classements, poules, scores, horaires, rôles, suites
  - exempt de tableau : deux \<Tireur\>, celui de l’exempt vide
  - équipes : ni Place ni Cote sur \<Equipe\>, ni TailleMinimaleEquipe
- **XML : un TourDePoules par tour de poules (#1957)**
  - profil ffe : tours numérotés, tableau et classement général à la suite
  - tour clos : qualifiés au tour suivant en Q, les autres en N ; rang de clôture du tour
  - profil fie : phases 1, 2 puis tableau 3 ; qualifiés du tour 1 d’après sa règle
  - tableau arrêté entre deux tours : ses entrants sont qualifiés du tour qui le précède
  - profil ffe, tours sans tableau : PhaseEnCours au dernier tour
  - tour clos classé par cumul (ADR-0036) : RangFinal du cumul, pas du tour seul
  - profil ffe, tour clos : un tireur sorti garde sa sortie (A, E, F), pas N
  - profil fie, plusieurs tours : exemptés du tour listés au dernier tour seulement
  - un seul tour : sortie inchangée sans tours clos ou avec une liste vide

</details>

<details>
<summary><code>src/shared/utils/xmlTableauSuites.test.ts</code> — 12 tests</summary>

- **XML d’équipes : structure de l’export réel de Tarbes (ADR-0046)**
  - 26 équipes, places 1 à 16 : huit suites, tailles, destinations et exempts identiques
  - \<Phases\>, PhaseDeTableaux et \<Equipe REF RangInitial RangFinal\>
  - rencontre : deux \<Equipe REF Score Statut Place Cote\>, un \<Assaut\> par relais, cumul des touches
  - exempt : \<Equipe REF Statut="V" Place\> face à une \<Equipe/\> vide
  - aucun \<TourDePoules\> : le tour de poules d’équipes n’est pas exporté (ADR-0046, #2366), même après des poules
  - sans tableau : pas de \<Phases\> (épreuve sans tableau tiré)
- **XML individuel : une suite par tableau (ADR-0046)**
  - petite finale : suite « Match pour la 3e place », plus de tableau A3
  - toutes les places, 16 tireurs : tableaux de classement dans l’ordre de création, comme l’export réel
  - barrages : premier tableau de la suite principale, de taille double, perdants tirés
  - layoutSuites : lettres A… Z puis AA
- **code court d’une rencontre d’équipes : lettre de suite de l’export XML (#2476)**
  - ${n} équipes${placesUpTo ? \`, places jusqu’à ${placesUpTo}\` : ''}
  - principal de 8 : Q1…Q4, D1, D2, F, petite finale en suite propre

</details>

### `src/shared/services/`

<details>
<summary><code>src/shared/services/keyValueStore.test.ts</code> — 2 tests</summary>

- **keyValueStore (#2203)**
  - localStorage du navigateur par défaut
  - stockage injecté : le code partagé écrit dedans, pas dans localStorage

</details>

<details>
<summary><code>src/shared/services/logger.test.ts</code> — 7 tests</summary>

- **logger - enregistrement**
  - enregistre une entrée par appel
  - conserve l’erreur passée à error()
- **logger - filtrage par niveau minimal**
  - ignore les niveaux inférieurs au minimum
- **logger - getEntries**
  - filtre par niveau seuil
  - filtre par catégorie
- **logger - clear / export**
  - vide les entrées
  - exporte un JSON parsable des entrées

</details>

<details>
<summary><code>src/shared/services/notificationService.test.ts</code> — 9 tests</summary>

- **NotificationService - payloads**
  - notifyMatchStarting construit titre/corps/piste
  - notifyMatchCompleted indique le vainqueur (meilleur score)
  - notifyCompetitionStarted / Ended référencent le titre
  - notifyFencerLate inclut le délai
  - respecte la désactivation d’un évènement
- **NotificationService - isWebhookUrlSafe**
  - accepte une URL https publique
  - refuse le http
  - refuse localhost et les IP privées
  - refuse une URL invalide

</details>

<details>
<summary><code>src/shared/services/performanceService.test.ts</code> — 7 tests</summary>

- **calculateVirtualListState**
  - démarre à 0 en haut de liste
  - décale start/offset selon le scroll et l’overscan
  - borne endIndex au dernier élément
- **debounce**
  - ne déclenche qu’après le délai et une seule fois
  - transmet les arguments du dernier appel
  - cancel() abandonne l’appel en attente
  - flush() exécute immédiatement, une seule fois

</details>

<details>
<summary><code>src/shared/services/refereeManager.test.ts</code> — 9 tests</summary>

- **RefereeManager**
  - **constructeur**
    - filtre les arbitres unavailable
    - config par défaut appliquée
    - config partielle fusionne avec defaults
  - **recordExternalAssignment**
    - cumule les matchs d’un arbitre
    - arbitre inconnu ou indisponible : ignoré
  - **getRefereeStats**
    - retourne 0 matchs pour un arbitre non assigné
    - compte les matchs après assignation
  - **generateRotationReport**
    - rapport vide si aucun arbitre
    - rapport contient toutes les infos

</details>

### Feature `analytics` (`src/features/analytics/`)

<details>
<summary><code>src/features/analytics/hooks/useAnalyticsStore.test.tsx</code> — 4 tests</summary>

- **loadFencerStats**
  - charge les stats via le service
  - retourne une liste vide sans API (pas d’erreur)
- **loadCompetitionMetrics**
  - charge les métriques agrégées
- **clearError**
  - efface l’erreur

</details>

<details>
<summary><code>src/features/analytics/services/analyticsService.test.ts</code> — 5 tests</summary>

- **getCompetitionStats**
  - retourne une structure vide sans electronAPI
  - passe par la requête getCompetitionStats ; palmarès converti en tireurs
- **getCompetitionMetrics**
  - dérive totalFencers et completedMatches de getCompetitionStats
- **getCompetitionFencerStats / getFencerCompetitionStats**
  - retournent des valeurs vides sans electronAPI
  - passent par le contrat d’API

</details>

<details>
<summary><code>src/features/analytics/services/scheduleBaseline.test.ts</code> — 4 tests</summary>

- **scheduleBaseline**
  - fin planifiée par phase, repli sur la 1re estimation
  - écart final mémorisé puis effacé
  - JSON corrompu : valeurs vides
  - fin de compétition projetée conservée après génération du tableau (#1817)

</details>

### Feature `dayRoom` (`src/features/dayRoom/`)

<details>
<summary><code>src/features/dayRoom/DayResourcesView.test.tsx</code> — 6 tests</summary>

- **DayResourcesView**
  - affecte par assignReferee après un essai
  - match : assignReferee vise matchId ; avertissement confirmé : affecté
  - salle : colonne appareil ; refus : colonne absente
  - poule dédoublée : la piste est passée à assignReferee ; sans salle : pas de colonne
  - tableau des arbitres : nom, club, état, occupation, matchs et dernier passage
  - avertissement refusé : rien n’est écrit

</details>

<details>
<summary><code>src/features/dayRoom/DayRoomView.test.tsx</code> — 23 tests</summary>

- **DayRoomView**
  - sélecteur : la vue « Ressources » affiche arbitres et pistes
  - une ligne par épreuve : arme, début annoncé, pastille rouge et ses motifs en texte
  - phase et avancement, fin estimée, pastille à icône et texte
  - sans horaire : pastille grise, pas de fin estimée ; jamais de vert
  - un clic sur le titre ouvre l’épreuve
  - journée illisible : message d’erreur annoncé
  - vue Plan (docs/adr/0069) : sélecteur, heures des phases, alertes en toutes lettres
  - vue Plan : Gantt par piste, blocs commencés distingués, fenêtres grisées, charge des arbitres
  - vue Plan : tours commencés sans piste connue sur des lignes « piste inconnue »
  - plan publié : pastilles orange « en retard » et bleue « à l’heure », ≈ fin estimée et fin annoncée
  - couleurs des pastilles : orange pour le retard, bleu « à l’heure », jamais de vert (ADR-0079 §7, ADR-0067 §4)
  - plan publié : bandeau « Publier » quand un bloc à venir s’écarte du seuil, pas en dessous
  - plan publié : bloc absent de la version « non publié » ; retard du tour de poules, le plus grand de ses blocs
  - plan non publié : « Plan non publié » et publication de la version 1
  - publier : convocations déplacées listées (avancées en tête), confirmation, relance avec confirmMoves
  - publier : plan publié entre-temps (day\_plan\_stale), message et relecture
  - déplacer par le formulaire (piste + heure) : pistes consécutives, décalage affiché avec sa cause
  - heures à la minute, sans arrondi : 15 h 10 min 50 s s’affiche 15:10 (ADR-0079 §7)
  - bloc déjà annoncé : confirmation dans l’application avant le déplacement ; refus : rien n’est envoyé
  - bloc déplacé : épingle (icône et texte), position annoncée, « Libérer » rend le bloc au planificateur
  - glisser-déposer d’un bloc à venir vers une autre piste et heure (pointeur)
  - moveStrips : pistes consécutives bornées à la salle
  - relue toutes les 5 s et au retour sur la fenêtre

</details>

### Feature `matchAuditLog` (`src/features/matchAuditLog/`)

<details>
<summary><code>src/features/matchAuditLog/hooks/useMatchAuditStore.test.tsx</code> — 9 tests</summary>

- **loadMatchTimeline**
  - charge les entrées et positionne activeMatchId
  - positionne une erreur en cas d’échec
- **loadCompetitionTimeline**
  - charge les entrées et positionne activeCompetitionId
- **loadCompetitionTimeline - erreur**
  - positionne une erreur en cas d’échec
  - positionne un message générique si l’erreur n’est pas une Error
- **setFilterTypes / clearError / reset**
  - met à jour les filtres
  - clearError remet l’erreur à null
  - reset réinitialise tout
  - reset ne touche pas aux filtres actifs

</details>

### Feature `matchSchedule` (`src/features/matchSchedule/`)

<details>
<summary><code>src/features/matchSchedule/MatchSchedule.test.tsx</code> — 9 tests</summary>

- **MatchScheduleProvider (docs/adr/0070 §3)**
  - liste des matchs de poule : heure prévue sur le prochain match et les matchs à venir
  - liste des matchs de poule : rien sur un match en cours, même avec une heure relue
  - carte du tableau : heure dans le bandeau, badges décalés
  - carte du tableau : rien sur un match %s, même avec une heure relue _(each)_
  - sans fournisseur ou sans heure : rien
  - relue toutes les 30 s et au retour sur la fenêtre
- **format « ≈ HH:MM » (docs/adr/0070 §3)**
  - chaque langue affiche « ≈ {{time}} »
  - heure sur 24 h, HH:MM, dans chaque langue (zh-HK compris)
- **écran du DT seul (docs/adr/0070 §3)**
  - ni impression (PDF) ni réseau (pages distantes, serveur distant) ne lisent l’heure prévue

</details>

### Feature `pdfTemplates` (`src/features/pdfTemplates/`)

<details>
<summary><code>src/features/pdfTemplates/hooks/usePdfTemplateStore.test.tsx</code> — 9 tests</summary>

- **usePdfTemplateStore**
  - fournit des modèles par défaut pour les 3 types
  - setTemplate remplace le modèle d’un type
  - resetTemplate restaure le modèle par défaut
  - importTemplate cible le bon type via docType
  - resetTemplate restaure indépendamment pool et tableau
  - setTemplate n'affecte que le type ciblé, les deux autres restent par défaut
- **modèle « Appel » (#2718)**
  - existe par défaut
  - un enregistrement antérieur sans « Appel » est complété, les autres modèles gardés
  - modèle « Classement » enregistré avant #2740 : origine ajoutée, visible, après la table

</details>

### Feature `penalties` (`src/features/penalties/`)

<details>
<summary><code>src/features/penalties/hooks/usePenaltyStore.test.tsx</code> — 8 tests</summary>

- **addPenalty / removePenalty**
  - ajoute une pénalité avec scoreImpact issu de la config
  - supprime une pénalité par id
- **getFencerHistory**
  - compte les cartons par type et déduit l’exclusion
  - isole les pénalités par tireur
- **shouldExcludeFencer**
  - exclut après 2 cartons jaunes
  - exclut immédiatement sur carton noir
- **getNextCardType**
  - jaune par défaut, rouge après le seuil de jaunes
- **calculateScoreImpact / updateConfig**
  - reflète la config courante

</details>

<details>
<summary><code>src/features/penalties/penalties.test.ts</code> — 20 tests</summary>

- **CardGroup progression – Sabre Laser**
  - **GROUP\_1: Blanc → Jaune → Jaune (pas d'exclusion)**
    - premier carton GROUP\_1 → WHITE
    - deuxième carton GROUP\_1 → YELLOW
    - troisième carton GROUP\_1 → toujours YELLOW (pas de BLACK)
  - **GROUP\_2: Jaune → Rouge**
    - premier carton GROUP\_2 → YELLOW (+1 point)
    - deuxième carton GROUP\_2 → RED (+1 point)
  - **GROUP\_3: Rouge → Exclusion (BLACK)**
    - premier carton GROUP\_3 → RED
    - deuxième carton GROUP\_3 → BLACK (exclusion)
  - **GROUP\_4: Exclusion immédiate**
    - premier carton REFUSAL → BLACK direct
    - premier carton CHEATING → BLACK direct
    - BLACK GROUP\_4 même avec historique GROUP\_4
  - **Groupes indépendants par match**
    - cartons GROUP\_1 ne font pas monter GROUP\_2
    - cartons GROUP\_3 ne font pas monter GROUP\_4
    - cartons d'autres groupes ignorés pour GROUP\_2
- **isFencerExcluded**
  - retourne true si un carton BLACK avec exclusion
  - retourne false sans carton noir
- **penaltyUtils**
  - getPenaltyDescription retourne une chaîne non vide pour chaque raison
  - getPenaltyColor retourne des codes hex valides
  - validatePenalty valide une pénalité complète
  - validatePenalty invalide si fencerId manquant
  - getCardTypeLabel retourne le bon label français

</details>

<details>
<summary><code>src/features/penalties/utils/penaltyUtils.test.ts</code> — 8 tests</summary>

- **getPenaltyDescription**
  - traduit chaque motif connu
- **getPenaltyColor**
  - retourne une couleur par type de carton
- **getCardTypeLabel**
  - libellé français par type
- **validatePenalty**
  - valide une pénalité complète
  - liste les champs requis manquants
  - exige fencerId
- **getImpactDescription**
  - jaune = avertissement, noir = exclusion
  - rouge = retrait de touches avec accord pluriel

</details>

### Feature `teamEntry` (`src/features/teamEntry/`)

<details>
<summary><code>src/features/teamEntry/TeamEntryComponents.test.tsx</code> — 2 tests</summary>

- **Tour en vagues et entrée en équipes : composants (#1118, ADR-0043)**
  - barre des vagues : lancement, vague incomplète, fin anticipée
  - fenêtre d'import : équipes cochées par défaut, sélection transmise (#1211)

</details>

<details>
<summary><code>src/features/teamEntry/TeamRankingPanel.test.tsx</code> — 6 tests</summary>

- **TeamRankingPanel : filtres**
  - filtres de la formule des rapières : catégorie, sexe, niveau et HANDI
  - niveau : équipes seules, rangs depuis 1 ; HANDI cumulable
  - PDF : classement filtré, critères dans le sous-titre
  - impression : classement filtré, critères dans le sous-titre
  - filtre sans équipe : export et impression inactifs, raison donnée (#2638)
  - filtres de la formule : seuls ceux-là sont proposés

</details>

<details>
<summary><code>src/features/teamEntry/teamImport.test.ts</code> — 14 tests</summary>

- **teamImport (#1211)**
  - parseDelimited gère BOM, guillemets et CRLF
  - parseBirthDate lit JJ/MM/AAAA, ISO et série Excel
  - catégorie selon l’âge atteint dans l’année de fin de saison (table FFE, #2665)
  - parseImportGender reconnaît homme/femme et variantes
  - parseTeamImport lit le sexe en R et W
  - parseTeamImport lit D/E/Q, T/U/V et Y, ignore l’en-tête et les lignes incomplètes
- **teamImport : club de l’équipe (#1441)**
  - club des deux tireurs (colonnes S et X) : distincts joints par « / », identiques une seule fois
- **buildTeamImportTemplate (modèle d'import des équipes)**
  - commence par un BOM, reprend les 25 colonnes de l'export d'inscriptions, puis « niveau »
  - est relu par l'import : une équipe d'exemple, colonnes correctement placées
  - un modèle sans ligne d'exemple ne produit aucune équipe
- **niveau des équipes (colonne Z, niveaux de la formule, ADR-0043)**
  - libellé des niveaux de la formule, sans majuscules ni accents, ou rang
  - absent, inconnu ou rang hors liste : premier niveau
  - niveaux par défaut : code ou libellé traduit
  - le modèle porte le premier niveau en exemple, relu par l’import

</details>

<details>
<summary><code>src/features/teamEntry/teamRankingPdf.test.ts</code> — 3 tests</summary>

- **generateTeamRankingHTML**
  - aligne les colonnes selon leur nature quand des colonnes sont masquées (#1279)
  - garde la mise en page par défaut sans kinds
  - reprend le style du classement après poules et colore l'indice (#1279)

</details>

<details>
<summary><code>src/features/teamEntry/useTeamImport.test.tsx</code> — 1 test</summary>

- **useTeamImport : import des équipes (#1211)**
  - ouvre la fenêtre de sélection puis ajoute toutes les équipes en un lot

</details>

### Feature `teams` (`src/features/teams/`)

<details>
<summary><code>src/features/teams/hooks/useTeamStore.test.tsx</code> — 7 tests</summary>

- **addTeam / updateTeam / removeTeam**
  - ajoute une équipe
  - met à jour puis supprime une équipe
- **createMatch**
  - crée un match entre deux équipes existantes
  - lève une erreur si une équipe est introuvable
- **updateBoutScore**
  - désigne le vainqueur et incrémente le score d’équipe
- **finishMatch**
  - marque le match terminé et le vainqueur
- **generatePools**
  - répartit les équipes en poules selon la taille

</details>

### `src/database/`

<details>
<summary><code>src/database/bpmSnapshot.test.ts</code> — 5 tests</summary>

- **.bpm snapshot (DatabaseManager réel)**
  - restitue à l’identique le contenu de chaque table de la compétition
  - n’embarque aucune donnée d’une autre compétition
  - ré-import remplace l’état existant : aucun match obsolète ne subsiste
  - **entrée en équipes (ADR-0043, F4c) : membres, niveau, handicap**
    - .bpm en clair : members, level et handicap identiques après réimport
    - .bpm chiffré : members, level et handicap identiques après déchiffrement et réimport

</details>

<details>
<summary><code>src/database/competitionArchive.test.ts</code> — 14 tests</summary>

- **competitionArchive (#1117)**
  - keepOnlyCompetition ne garde que la compétition demandée
  - keepOnlyCompetition ne garde que la journée de la compétition (#1714)
  - mergeAttachedDatabase importe la compétition et remplace l'état existant
  - mergeAttachedDatabase purge les orphelins au lieu d'échouer (FOREIGN KEY)
  - keepOnlyCompetition retire poules et matchs des autres compétitions
  - keepOnlyCompetition : cartons des autres épreuves retirés, sans clé étrangère (ADR-0104)
  - archive .bpm d’une épreuve d’avant la formule unique : réglages recopiés tels quels, sans conversion (ADR-0036, 2026-11-30)
  - **réglages du poste et Mode Club (ADR-0108)**
    - l'ouverture ne fusionne pas app\_settings : réglages du poste inchangés (§ 1)
    - les règlements artistiques du poste ne sortent ni n’entrent (docs/adr/0125 § 4)
    - le vocabulaire de chorégraphie du poste ne sort ni n’entre
    - l'ouverture fusionne toujours le Mode Club et les salles (§ 2, § 4)
    - archive d'avant app\_settings et le Mode Club : ouverture sans erreur
    - l'export d'une épreuve sans réglages ni Mode Club, salles et épreuve intactes (§ 3)
    - garde-fou : une future table club\_\* est vidée par l’export, sans changer le code (§ 3)

</details>

<details>
<summary><code>src/database/database.test.ts</code> — 35 tests</summary>

- **DatabaseManager**
  - **initialize (open)**
    - crée une Database et configure les pragmas
    - configure busy\_timeout et synchronous NORMAL (#1007)
    - lance runMigrations après ouverture
    - isOpen() retourne true après open()
    - isOpen() retourne false avant open()
  - **createCompetition**
    - insère une compétition et retourne un objet avec id
    - utilise un id fourni si présent
    - persiste isTeamEvent (#1087)
  - **getFencer**
    - retourne null si le tireur n'est pas trouvé
    - retourne un objet Fencer si trouvé
  - **addFencer : texte normalisé (#1147)**
    - retire \< \> et caractères de contrôle des champs texte avant insertion
  - **createMatch**
    - insère un match avec les champs requis
  - **updateMatch**
    - appelle prepare avec score\_a pour scoreA
    - appelle prepare avec score\_b pour scoreB
    - appelle prepare avec status pour status
  - **getPoolsByPhase**
    - retourne un tableau vide si aucune poule
    - retourne un tableau de poules si des poules existent
  - **cartons des relais par équipes (#1086)**
    - createTeamBoutCard stocke le carton sérialisé, getTeamBoutCards le restitue
  - **syncPoolSnapshot (#905)**
    - recrée phase et poule absentes de la base puis insère tireurs et matchs
    - ne recrée pas une poule déjà présente
  - **Validation – ID invalide**
    - saveSessionState lance ValidationError pour ID vide
    - getSessionState lance ValidationError pour ID vide
    - clearSessionState lance ValidationError pour ID vide
    - saveSessionState lance ValidationError pour ID \> 255 chars
  - **close**
    - ferme la DB et isOpen() retourne false
- **DatabaseManager — historique tableau (#927)**
  - journalise une nouvelle saisie de score tableau
  - ne journalise pas si le score est inchangé
  - ne journalise pas un match sans score
  - conserve la marque d’abandon déjà en base quand le renderer réenregistre le match
  - abandonne les marques si le score ou le vainqueur change
  - respecte une marque explicitement remise à false
- **safeJsonParse (#1007)**
  - parse un JSON valide
  - retourne le repli sur JSON corrompu sans lever
  - retourne le repli sur null / vide
- **cache de statements borné (#1007)**
  - ne dépasse pas la taille max et réutilise les statements

</details>

<details>
<summary><code>src/database/databaseEncryption.test.ts</code> — 4 tests</summary>

- **DatabaseManager chiffré (#1882)**
  - migration en clair puis ouverture chiffrée avec migrations
  - export / sauvegarde auto depuis une base chiffrée : copie en clair lisible
  - fusion d’un .bpm en clair dans une base chiffrée (ouverture d’une sauvegarde)
  - archive d'une épreuve : ni réglages ni Mode Club ; ouverture : réglages du poste gardés, club fusionné (ADR-0108)

</details>

<details>
<summary><code>src/database/encryption.test.ts</code> — 7 tests</summary>

- **chiffrement au repos (SQLCipher, #1882)**
  - une base créée avec clé ne contient pas la donnée en clair
  - une base en clair existante est migrée en place et reste lisible avec la clé
  - une mauvaise clé est refusée sans modifier le fichier
  - une base chiffrée sans clé est refusée
  - sans clé, une base en clair reste ouverte en clair (fichiers importés)
  - une migration interrompue laisse un ancien fichier en clair qui est écrasé au démarrage suivant
  - migration : la base d’origine est intacte si la vérification échoue

</details>

<details>
<summary><code>src/database/eventArchive.test.ts</code> — 11 tests</summary>

- **archive d’un événement**
  - contient les journées choisies, leurs épreuves et leur salle, sans le reste du poste
  - salle déjà présente gardée ; salle ajoutée sans seconde salle par défaut
  - épreuve et arbitres du poste absents du fichier gardés ; même licence : celui du fichier
  - contenu des épreuves, plan, indisponibilités, règles de pistes et appareils
  - journée remplacée ; pistes et appareils de la salle du poste gardés
  - arbitre du poste gardé : ses indisponibilités aussi
  - chorégraphies hors du fichier ; journée sans salle : la salle par défaut la suit
  - pointage des arbitres de journée repris tel quel
  - une transaction : une ouverture qui échoue ne laisse rien
  - épreuve répartie (ADR-0119 §8) : toutes ses journées partent avec l’une d’elles
  - répartition d’une épreuve du poste absente du fichier : gardée (ADR-0117 §4)

</details>

<details>
<summary><code>src/database/layerImports.test.ts</code> — 2 tests</summary>

- **src/database : couche de persistance**
  - n’importe pas src/main (ADR-0002)
  - le dépôt du club simulé ne lit que shared/types (ADR-0002, database ──▶ shared/types)

</details>

<details>
<summary><code>src/database/migrations/choreography.test.ts</code> — 2 tests</summary>

- **migration 68 : bibliothèque de chorégraphies**
  - part de la version 67 : données gardées, table et index créés
- **migration 69 : vocabulaire du club**
  - part de la version 68 : chorégraphies gardées, table créée

</details>

<details>
<summary><code>src/database/migrations/clubBodyZones.test.ts</code> — 2 tests</summary>

- **migration 56 : zones du corps des combats du club**
  - base 55 : combat existant gardé, zones du corps nulles, puis écrites
  - rejouée sans erreur (colonnes déjà présentes)

</details>

<details>
<summary><code>src/database/migrations/clubBoutZones.test.ts</code> — 2 tests</summary>

- **migration 51 : zones de touche des combats du club**
  - base 50 : combat existant gardé, zones nulles, puis écrites
  - rejouée sans erreur (colonnes déjà présentes)

</details>

<details>
<summary><code>src/database/migrations/clubCards.test.ts</code> — 2 tests</summary>

- **migration 64 : cartons des combats du club**
  - base 63 : combat existant gardé, cartons nuls, puis écrites
  - rejouée sans erreur (colonnes déjà présentes)

</details>

<details>
<summary><code>src/database/migrations/clubCompetitionImport.test.ts</code> — 7 tests</summary>

- **migration 65 : import d'une compétition (Mode Club)**
  - cite ADR-0100 dans sa description
  - base 64 : combat de salle gardé avec ses colonnes, source « club »
  - reconstruction sur une grosse base 64 : tous les combats gardés avec leurs colonnes
  - un côté hors club est accepté, deux côtés hors club refusés (CHECK)
  - séance : kind « club » par défaut, « competition » possible
  - idempotence : même (club, épreuve, match) refusé, autre épreuve accepté
  - tables d’import créées, palmarès unique par membre et épreuve

</details>

<details>
<summary><code>src/database/migrations/clubDiploma.test.ts</code> — 1 test</summary>

- **migration 66 : diplôme du maître d’armes**
  - ajoute la colonne et garde les fiches

</details>

<details>
<summary><code>src/database/migrations/clubExercisesClub.test.ts</code> — 5 tests</summary>

- **migration 62 : exercices propres au club**
  - deux clubs : chacun reçoit tous les exercices, le premier garde les identifiants
  - index par club créé, migration rejouable
  - un seul club : exercices rattachés tels quels
  - exercices sans aucun club : le club par défaut est créé et les reçoit
  - ni exercice ni club : rien n’est créé

</details>

<details>
<summary><code>src/database/migrations/clubSalves.test.ts</code> — 2 tests</summary>

- **migration 57 : salves des combats du club**
  - base 56 : combat existant gardé, salves nulles, puis écrites
  - rejouée sans erreur (colonnes déjà présentes)

</details>

<details>
<summary><code>src/database/migrations/clubSessionWeapons.test.ts</code> — 2 tests</summary>

- **migration 63 : séances multi-armes**
  - séance existante : la liste reprend l’arme, sans arme reste vide
  - rejouable : colonne déjà présente, liste déjà écrite gardée

</details>

<details>
<summary><code>src/database/migrations/dayPlan.test.ts</code> — 4 tests</summary>

- **migration 60 : plan publié de la journée**
  - base à la version 59 : journées gardées, versions et blocs déplacés rattachés
  - version unique par journée ; un bloc déplacé au plus une fois
  - idempotente : rejouée sans erreur ni perte
  - journée supprimée : ses versions et ses blocs déplacés partent, ceux des autres restent

</details>

<details>
<summary><code>src/database/migrations/dayRefereeAttendance.test.ts</code> — 1 test</summary>

- **migration 70 : arbitres de la journée**
  - part de la version 69 : arbitre gardé, pointage et épreuves à NULL

</details>

<details>
<summary><code>src/database/migrations/daySplitsMigration.test.ts</code> — 1 test</summary>

- **migration 72 : épreuve sur plusieurs journées**
  - part de la version 71 : épreuve et première journée gardées, table vide

</details>

<details>
<summary><code>src/database/migrations/dayUnavailability.test.ts</code> — 4 tests</summary>

- **migration 59 : indisponibilités datées de la journée**
  - base à la version 58 : journée et arbitre gardés, fenêtres rattachées
  - idempotente : rejouée sans erreur ni perte
  - arbitre de journée supprimé : ses fenêtres partent, celles des pistes restent
  - journée supprimée : toutes ses fenêtres partent

</details>

<details>
<summary><code>src/database/migrations/fencerCategory.test.ts</code> — 2 tests</summary>

- **migration 53 : catégorie du tireur**
  - base 52 : tireur existant gardé, catégorie nulle, puis écrite
  - rejouée sans erreur (colonne déjà présente)

</details>

<details>
<summary><code>src/database/migrations/fencerTeamEntry.test.ts</code> — 3 tests</summary>

- **migration 54 : entrée en équipes (binômes)**
  - cite l’ADR-0043 dans sa description
  - base 53 : tireur existant gardé, colonnes nulles, puis écrites
  - rejouée sans erreur (colonnes déjà présentes)

</details>

<details>
<summary><code>src/database/migrations/matchCardsNullable.test.ts</code> — 3 tests</summary>

- **migration 67 : match\_cards sans motif ni groupe**
  - description : cite l’ADR-0104 (ADR-0011)
  - avant : refus ; après : lignes gardées dans l’ordre, motif et groupe nuls acceptés
  - index conservés ; plus de clé étrangère : carton d’un match hors base (ADR-0104)

</details>

<details>
<summary><code>src/database/migrations/migrationsAdr.test.ts</code> — 2 tests</summary>

- **migrations et ADR (ADR-0011)**
  - les versions se suivent sans trou ni doublon
  - la migration %i cite une ADR acceptée _(each)_

</details>

<details>
<summary><code>src/database/migrations/refereeAssignments.test.ts</code> — 7 tests</summary>

- **migration 61 : arbitres avec leur rôle**
  - cite l’ADR-0084 et le ticket
  - poules de l’état de session : premier P, suivants A ; poule dédoublée : un P par piste
  - poules en base : referee\_ids (JSON valide), sinon referee\_id ; dédoublée par ses matchs
  - matchs de tableau de l’état de session : principal en P, secondaires en A dans l’ordre
  - tableaux arrêtés clos (stageHistory) : P et A repris ; identifiant partagé : tableau en cours, puis étape la plus récente
  - JSON invalide, arbitre ou épreuve inconnus : ignorés ; reprise rejouable
  - contraintes : un rôle par arbitre, un P par piste, un V, rôle P / A / V

</details>

<details>
<summary><code>src/database/migrations/rulesProfiles.test.ts</code> — 1 test</summary>

- **migration 73 : règlements artistiques du poste**
  - part de la version 72 : colonnes de l’ADR, table vide, chorégraphies gardées

</details>

<details>
<summary><code>src/database/migrations/salvesMigration.test.ts</code> — 2 tests</summary>

- **migration 71 : salves des matchs d’épreuve**
  - base 70 : match existant gardé, salves nulles, puis écrites
  - rejouée sans erreur (colonnes déjà présentes)

</details>

<details>
<summary><code>src/database/migrations/stripDevices.test.ts</code> — 3 tests</summary>

- **migration 47 : appareils de piste sur la salle**
  - sans salle : salle par défaut créée, pistes reprises et normalisées
  - journée → salle de la journée, épreuve sans journée → salle par défaut, rien d’écrasé
  - cyrano\_pistes vide : aucune salle créée

</details>

<details>
<summary><code>src/database/migrations/stripPlans.test.ts</code> — 3 tests</summary>

- **migration 50 : plan des pistes par épreuve**
  - base 49 : piste de départ reprise de session\_state, valeurs invalides ignorées
  - base vierge : table créée, vide, valeurs par défaut
  - rejouée sur une base déjà migrée : sans effet

</details>

<details>
<summary><code>src/database/migrations/teamMatchCardsNullable.test.ts</code> — 4 tests</summary>

- **migration 49 : team\_match\_cards.team\_id nullable**
  - avant : team\_id NOT NULL refuse le carton P
  - cartons E déjà en base recopiés dans leur ordre ; carton P à team\_id NULL accepté
  - clés étrangères conservées : équipe inconnue refusée, cascade sur la rencontre
  - base vierge : toutes les migrations s’appliquent, table vide et nullable

</details>

<details>
<summary><code>src/database/migrations/teamMatchCardsReason.test.ts</code> — 5 tests</summary>

- **migration 58 : team\_match\_cards.reason nullable**
  - description : cite l’ADR-0028 (ADR-0011)
  - avant : reason NOT NULL refuse le carton E sans motif
  - cartons E et P recopiés dans leur ordre, motifs gardés ; motif null accepté ensuite
  - clés étrangères conservées : équipe inconnue refusée, cascade sur la rencontre
  - base vierge : la migration s’applique sur une table vide

</details>

<details>
<summary><code>src/database/migrations/teamRanking.test.ts</code> — 3 tests</summary>

- **migration 55 : rang d’entrée d’une équipe**
  - cite l’ADR-0044 dans sa description
  - base 54 : équipe existante gardée, rang nul, sans valeur par défaut, puis écrit
  - rejouable : colonne déjà présente

</details>

<details>
<summary><code>src/database/repos/clubBackupRepo.test.ts</code> — 12 tests</summary>

- **ClubBackupRepo (sauvegarde / chargement d’un club)**
  - recharge tout le club sur un autre poste (via le fichier .bpclub)
  - diplôme du maître d’armes gardé au rechargement (ADR-0103)
  - salves des combats gardées au rechargement (docs/adr/0056)
  - cartons des combats gardés au rechargement (docs/adr/0094)
  - séance multi-armes : aller-retour .bpclub sans perte (docs/adr/0086)
  - sauvegarde antérieure sans colonne weapons : liste reconstruite de weapon (docs/adr/0086)
  - club simulé : séance écrite avec weapon et weapons \[weapon\] (docs/adr/0086)
  - séance archivée : statut conservé par le fichier .bpclub (docs/adr/0057)
  - club déjà présent : refus sans remplacement, remplacement sans doublon
  - exercices : seuls ceux du club sont exportés (docs/adr/0085)
  - ancienne sauvegarde (exercices sans club\_id) : rattachés au club, identifiant pris = copie
  - refuse un fichier qui n’est pas une sauvegarde de club

</details>

<details>
<summary><code>src/database/repos/clubCompetitionRepo.test.ts</code> — 18 tests</summary>

- **import d’une compétition dans le club (docs/adr/0100)**
  - aller-retour .bpclub : combats, palmarès, imports et correspondances conservés
  - .bpm sans touches ni cartons : combats sans zones ni cartons (NULL, ADR-0094)
  - cartons : chaîne vide si aucun carton dans une épreuve qui en a ; zones du corps et salves NULL (ADR-0094)
  - salves du match écrites sur le combat du membre, pas du côté hors club (ADR-0056)
  - catégorie de l’épreuve gardée dans le palmarès (ADR-0100)
  - purge RGPD d’un membre : combats, palmarès et correspondances retirés (ADR-0100)
  - séance fictive obligatoire : un combat sans séance est refusé (session\_id NOT NULL)
  - l’import n’écrit aucun événement de journal
  - .bpclub antérieur (sans les tables d’import) : se recharge
  - lit l’épreuve du .bpm : tireurs, poule et tableau, touches, cartons
  - écrit les combats retenus, avec séance fictive et palmarès
  - idempotent : même fichier = rien d’écrit ; même épreuve d’un autre fichier = doublons
  - correspondances gardées pour l’import suivant
  - annulation : combats, séance fictive, palmarès et import retirés
  - suppression d’un membre : ses combats de compétition, son palmarès et ses choix partent
  - listBouts : filtre de source salle / compétition
  - pondération : coefficient borné, désactivable
  - combat de compétition non modifiable par la saisie de salle

</details>

<details>
<summary><code>src/database/repos/clubInventoryRepo.test.ts</code> — 27 tests</summary>

- **ClubInventoryRepo (inventaire du club)**
  - ajout en série : fiches unitaires numérotées, sans doublon ni n° de série recopié
  - crée une fiche complète avec achat, garantie et emplacement
  - refuse une fiche sans nom ou avec une date invalide
  - prête des exemplaires et décompte les disponibles
  - refuse un prêt au-delà des disponibles
  - refuse le prêt à un tireur d’un autre club ou archivé, et le matériel réformé
  - refuse une échéance passée
  - rend un prêt : état mis à jour sur le matériel, disponibilité rétablie
  - refuse un retour antérieur au prêt
  - signale les prêts en retard tant qu’ils ne sont pas rendus
  - liste les prêts d’un tireur et les filtre par statut
  - empêche de réduire la quantité sous le nombre prêté
  - met à jour partiellement sans perdre les autres champs
  - réforme sans supprimer : disparaît du prêt, reste dans l’historique
  - supprimer du matériel prêté est refusé ; une fois rendu, la fiche et son historique partent
  - supprime un prêt rendu, pas un prêt en cours
  - effacement RGPD d’un tireur : son prêt reste compté, sans identité
  - effacement d’un club : matériel et prêts supprimés
  - import en lot : ignore les n° de série déjà présents ou répétés dans le fichier
  - **catégories du club**
    - crée, liste avec le nombre de fiches, renomme
    - refuse un nom vide ou déjà pris, sans tenir compte de la casse
    - refuse de supprimer une catégorie utilisée, supprime une catégorie libre
    - une fiche ne peut utiliser qu’une catégorie de son propre club
    - la suppression du club efface ses catégories
  - **verrou et marques**
    - inventaire verrouillé : consultation oui, toute modification refusée
    - déverrouillé : les modifications reviennent
    - catalogue de marques : doublon refusé, renommage propagé aux fiches, suppression si libre

</details>

<details>
<summary><code>src/database/repos/clubRepo.test.ts</code> — 61 tests</summary>

- **ClubRepo (#1872)**
  - **membres**
    - crée, normalise et liste par nom
    - import en lot : création, complément, doublons
    - surnom : enregistré, effacé par une chaîne vide (ADR-0034)
    - photo : validée, effaçable, import par licence
    - nom requis
    - archive : masqué par défaut, visible avec includeInactive
    - suppression RGPD : combats et présences effacés
  - **cartes et identité du club**
    - code carte unique à la création, retrouvé par code (actifs)
    - régénération : ancienne carte invalide
    - code non modifiable via updateMember
    - nom + logo + pistes du club, logo validé, null efface
    - migration 26 : codes générés pour les membres existants
  - **préparation et bilan des séances**
    - heure de début optionnelle : HH:MM valide, sinon absente ; effacée sur null
    - séance préparée : plan, objectifs, démarrage, une seule ouverte
    - bilan de séance et remarques par tireur
  - **maîtres d'armes**
    - diplôme : écrit, relu, retiré par une chaîne vide (ADR-0103)
    - CRUD, archivage, encadrement des séances
  - **bibliothèque d’exercices**
    - CRUD, tri par famille, import sans doublon
    - propre au club : un autre club ne la voit pas, import et doublons par club (ADR-0085)
    - supprimer le club supprime ses exercices seulement
    - plan de séance : images et famille conservées
  - **plusieurs clubs**
    - membres, séances et combats cloisonnés par club ; résumé pour l’accueil
    - suppression d’un club : toutes ses données, pas celles des autres
    - arme du club : par défaut des nouvelles séances, remplaçable
    - création : nom requis, club inconnu refusé
    - migration 28 : le club unique devient « club-default »
    - migration 28 sans données : aucun club créé
  - **anniversaires proches (#2681)**
    - listClubs : prénoms des membres actifs à ± 3 jours, pas les archivés ni sans date
  - **séances**
    - crée avec pistes bornées, date validée
    - liste filtrée par plage, plus récente d’abord
    - pointage idempotent, dépointage
    - changer la date répercute sur les combats
    - fermeture : combats en cours annulés, création refusée
    - réouverture possible alors qu’une autre séance est ouverte
    - suppression : combats et présences effacés
  - **combats**
    - contrôles à la création
    - cycle : départ, score en cours, fin
    - zones de touche (docs/adr/0031) : lettres A/B/C gardées, conservées sans nouvelles zones
    - zones du corps (docs/adr/0055) : lettres B A M J C P T R gardées, indépendantes du score
    - salves (docs/adr/0056) : comptes gardés, saisie sans salves conservée, score inchangé
    - cartons (docs/adr/0094) : lettres gardées, vide = aucun, saisie sans cartons conservée
    - correction après coup + vainqueur explicite
    - piste occupée : second combat refusé, libérée une fois terminé
    - annulé : non terminable
    - filtres : membre, plage, arme, terminés seuls par défaut
    - suppression
  - **armes du club (#1872)**
    - garde la liste (ordre canonique, artistique inclus) ; arme par défaut = 1re arme de compétition
    - sans arme de compétition : pas d’arme par défaut
  - **séances multi-armes (ADR-0086)**
    - liste canonique, arme principale = 1re arme de compétition
    - \`weapon\` seule équivaut à une liste d’un élément ; \`weapons\` l’emporte
    - sans arme donnée : l’arme par défaut du club
    - séance antérieure à la migration 63 : liste reprise de \`weapon\`
    - séance sans arme : le combat accepte toute arme (docs/adr/0086)
    - le combat porte une arme de la séance, par défaut la principale
  - **catégories d’âge et séances récurrentes**
    - date de naissance : année déduite, date invalide ignorée
    - séance : catégories du cours (codes reconnus), effaçables
    - série : une séance préparée par date, plan copié sans cases cochées
    - exercice : catégories visées (vide = commun à tous)
    - jours d’ouverture : séances préparées, dates occupées ignorées, fermeture
    - plusieurs périodes : dates fusionnées, fermetures sur chaque période
    - jours d’ouverture : entrées invalides refusées

</details>

<details>
<summary><code>src/database/repos/competitionFencerCount.test.ts</code> — 1 test</summary>

- décompte par compétition, tireurs non chargés

</details>

<details>
<summary><code>src/database/repos/eventDayRepo.test.ts</code> — 8 tests</summary>

- **EventDayRepo (#1714)**
  - crée une journée et rattache des épreuves
  - borne le nombre de pistes
  - reporte les arbitres selon leur arme, sans doublon
  - reprend une fiche homonyme existante et répercute les modifications
  - importe les arbitres des épreuves : homonymes fusionnés, armes cumulées (#1872)
  - n'agit pas sur une épreuve hors journée
  - voit les occupations (poule non terminée, match de tableau en cours) sur la journée
  - délie les fiches quand on supprime arbitre, rattachement ou journée

</details>

<details>
<summary><code>src/database/repos/eventLogRepo.test.ts</code> — 7 tests</summary>

- **EventLogRepo (#1980)**
  - révision par épreuve, croissante ; identifiants d’événement et de commande
  - commande déjà inscrite : détectée (idempotence)
  - sans identifiant de commande : un par ajout, commun à ses événements
  - resynchronisation : seulement les événements après la révision connue
  - historique d’un match : chaque modification, auteur, source
  - même révision deux fois : refusée (unicité épreuve + révision)
- **migration 46 : journal de la 45 repris (#1980, ADR-0007)**
  - lignes recopiées : event\_id neuf, command\_id par ajout, schema\_version 1

</details>

<details>
<summary><code>src/database/repos/fencerRepo.test.ts</code> — 2 tests</summary>

- **FencerRepo.getFencerHistory : bye de tableau**
  - exclut le bye (fencer\_b absent) de l’historique
  - garde les matchs réels où le tireur est absent côté A

</details>

<details>
<summary><code>src/database/repos/organisationRepo.test.ts</code> — 3 tests</summary>

- **OrganisationRepo (#1817)**
  - journalise et relit les événements par compétition
  - renvoie l’horodatage des matchs de la compétition
  - stats arbitres : appels DT et repos moyen entre affectations

</details>

<details>
<summary><code>src/database/repos/privacyRepo.test.ts</code> — 20 tests</summary>

- **identityKey / scrubIdentityInJson**
  - regroupe par licence, sinon par nom sans accents
  - remplace l'identité des tireurs visés à toute profondeur, sans muter
- **PrivacyRepo (#1882)**
  - retrouve une personne dans toutes les compétitions et le club (licence)
  - exporte toutes les données de la personne (accès / portabilité)
  - anonymise : identité remplacée partout, résultats conservés
  - efface la personne de toutes les compétitions et du club
  - liste les compétitions et membres au-delà de la durée de conservation
  - anonymise une compétition échue, qui sort de la liste des candidats
  - anonymisation : commentaires d’arbitre nettoyés (auteur, libellé, noms) (#1882)
  - membre sans licence : pas rattaché à un homonyme d’une autre date de naissance (#1882)
  - competitionIdsOf : compétitions de la personne (#1882)
  - supprime une compétition sans laisser de données orphelines
  - supprime une épreuve par équipes, clés étrangères actives
  - **équipe : membres, niveau, HANDI (docs/adr/0043)**
    - les membres, le niveau et le marqueur HANDI sont lus et mis à jour
    - un tireur individuel n’a ni membres, ni niveau, ni marqueur
    - l’export de la personne emporte les membres de l’équipe
    - un membre nommé retrouve l’équipe qui le porte
    - l’anonymisation efface les membres du tireur et de la session
    - l’effacement emporte les membres du tireur et de la session
    - la suppression du tireur supprime ses membres

</details>

<details>
<summary><code>src/database/repos/refereeRepo.test.ts</code> — 1 test</summary>

- **RefereeRepo.getMatchesWithReferees**
  - ne plante pas et renvoie poules + tableau de la compétition

</details>

<details>
<summary><code>src/database/repos/rowMappers.test.ts</code> — 3 tests</summary>

- **rowMappers**
  - healMatchStatus : scores complets → terminé
  - healMatchStatus : en cours sans score → non commencé
  - rowToReferee : découpe nom / prénom

</details>

<details>
<summary><code>src/database/repos/signatureRepo.test.ts</code> — 4 tests</summary>

- **SignatureRepo**
  - enregistre une signature de poule (upsert)
  - mappe les lignes en camelCase
  - ne requête pas sans identifiants de match
  - requête par lot avec placeholders

</details>

<details>
<summary><code>src/database/repos/stripRuleRepo.test.ts</code> — 3 tests</summary>

- **StripRuleRepo (#1878)**
  - réservation enregistrée, relue, retirée par la règle par défaut
  - affectation automatique par journée
  - suppression de la journée : réservations supprimées

</details>

<details>
<summary><code>src/database/repos/touchStats.test.ts</code> — 4 tests</summary>

- **Touches données / reçues par zone**
  - compte les touches reçues des adversaires, par zone, hors touches annulées
  - durées moyennes : total, victoires et défaites, sur les seuls matchs chronométrés
  - replaceSimulatedMatchEvents remplace puis efface les seuls événements simulés
  - getCardsByMatchIds : cartons de plusieurs matchs en ordre chronologique (feuilles, #1829)

</details>

<details>
<summary><code>src/database/restoreCopy.test.ts</code> — 4 tests</summary>

- **replaceWithPlainCopy**
  - rend le contenu de la copie, garde les réglages en cours, rechiffre à la réouverture
  - copie d’une version plus ancienne du schéma : acceptée (les migrations s’appliquent au démarrage)
  - copie plus récente que le moteur : refus, base ouverte et intacte
  - copie illisible ou sans réglages : refus, base intacte

</details>

<details>
<summary><code>src/database/validation.test.ts</code> — 88 tests</summary>

- **ValidationError**
  - est une instance de Error
  - expose le champ optionnel
  - fonctionne sans champ
- **validateId**
  - accepte un ID valide
  - rejette une chaîne vide
  - rejette une chaîne blanche
  - rejette un ID \> 255 caractères
  - accepte exactement 255 caractères
  - utilise le nom de champ par défaut "ID"
  - inclut le fieldName fourni dans le message
- **validateRequiredString**
  - accepte une chaîne valide
  - rejette une chaîne vide
  - rejette une chaîne uniquement blanche
  - rejette une chaîne dépassant maxLength
  - accepte une chaîne égale à maxLength
  - utilise maxLength=255 par défaut
- **validateOptionalString**
  - accepte undefined
  - accepte une chaîne valide
  - rejette une chaîne trop longue
  - accepte null (traité comme undefined)
- **validateNumber**
  - accepte un nombre dans la plage
  - rejette NaN
  - rejette un nombre inférieur au min
  - rejette un nombre supérieur au max
  - accepte la valeur min
  - accepte la valeur max
  - fonctionne sans max
- **validateOptionalNumber**
  - accepte undefined
  - accepte null (traité comme undefined)
  - valide si présent
- **validateDate**
  - accepte une Date valide
  - rejette une Date invalide
  - rejette une chaîne
- **validateOptionalDate**
  - accepte undefined
  - valide si présent
- **validateEnum**
  - accepte une valeur valide
  - rejette une valeur hors de la liste
  - inclut les valeurs valides dans le message
- **validateOptionalEnum**
  - accepte undefined
  - valide si présent
- **validateArray**
  - accepte un tableau valide
  - accepte un tableau vide
  - rejette un non-tableau
  - rejette un tableau dépassant maxLength
  - accepte un tableau égal à maxLength
- **validateCompetitionSettings**
  - accepte des settings valides
  - rejette un defaultPoolMaxScore \> 15
  - rejette un poolRounds hors plage
  - rejette un minTeamSize \< 1
- **validateCompetitionData**
  - accepte des données valides
  - rejette un titre vide
  - rejette une date invalide
  - rejette une arme inconnue
  - rejette une URL invalide
  - accepte une URL valide
  - rejette une couleur invalide
  - accepte une couleur hex valide
- **validateFencerData**
  - accepte des données valides
  - rejette un ref à 0
  - rejette un lastName vide
  - rejette une nationalité invalide
  - accepte une nationalité 2 lettres
  - rejette une date de naissance dans le futur
  - équipe (docs/adr/0043) : membres, niveau, marqueur HANDI
- **validateMatchData**
  - accepte des données valides
  - rejette un maxScore de 0
  - rejette endTime \<= startTime
  - accepte startTime \< endTime
  - rejette un statut inconnu
- **validatePoolData**
  - accepte des données valides
  - rejette un numéro de poule à 0
  - rejette un phaseId vide
  - rejette un tableau de tireurs \> 20
  - rejette un tireur sans id dans le tableau
- **validateSessionState**
  - accepte un objet valide vide
  - rejette null
  - rejette une chaîne
  - valide currentPhase si présent
  - rejette uiState non-objet
- **sanitizeString**
  - supprime les espaces en début et fin
  - supprime les balises \< et \>
  - conserve les caractères normaux
- **sanitizeText (#1147)**
  - retire \< et \> mais garde les noms usuels
  - remplace les caractères de contrôle par des espaces et réduit les espaces
  - null et undefined donnent une chaîne vide
- **sanitizeId**
  - conserve lettres, chiffres, tirets et underscores
  - supprime les caractères spéciaux
  - trim avant de filtrer

</details>

### `src/main/`

<details>
<summary><code>src/main/adminPasswordCommand.test.ts</code> — 8 tests</summary>

- **--init-admin-password / --reset-admin-password (ADR-0075)**
  - premier démarrage : le mot de passe est affiché une fois, sur la sortie standard seulement
  - démarrages suivants : rien affiché, rien changé, code 0
  - réinitialisation : nouveau mot de passe affiché une fois, différent, ancien refusé
  - réinitialisation refusée : code 1, message sans mot de passe, rien d’affiché sur out
  - source aléatoire réelle : deux appareils ne partagent pas de mot de passe (ADR-0075 § 2)
  - hors image : refusé, aucun compte créé (ADR-0060 : pas de compte initial hors --server)
  - options de la ligne de commande : implique --headless, sans serveur
  - main.ts : la commande passe avant la base, sur la sortie standard seule

</details>

<details>
<summary><code>src/main/appLifecycle.test.ts</code> — 4 tests</summary>

- **shutdownDb**
  - checkpoint puis ferme une base ouverte
  - ne fait rien si la base est déjà fermée
- **handleAllWindowsClosed**
  - macOS : la base reste ouverte et l’app ne quitte pas
  - Windows / Linux : ferme la base puis quitte

</details>

<details>
<summary><code>src/main/autoUpdater.test.ts</code> — 13 tests</summary>

- **AutoUpdater : mise à jour automatique au démarrage (ADR-0077)**
  - attente de la version installée : oubliée au démarrage, installeur supprimé
  - Windows, réglage actif : le contrôle de démarrage télécharge et installe, sans fenêtre
  - réglage désactivé : bannière seule, aucun téléchargement
  - réglage relu à chaque contrôle : activé après la construction, appliqué au démarrage
  - contrôle périodique : jamais d’installation
  - sans « Vérifier automatiquement » : aucun contrôle de démarrage
  - réactiver « Vérifier automatiquement » en cours de session : pas un démarrage
  - retour de canal (dev → stable) : jamais installé sans question
  - hors Windows : réglage sans effet
  - empreinte invalide ou installeur refusé : aucune boîte, rien envoyé à la fenêtre
  - téléchargement en échec : aucune boîte ni erreur envoyée à la fenêtre, trace au journal
  - **mise à jour déjà téléchargée**
    - réglage désactivé : elle s’installe quand même (comportement de #2773)
    - installeur déjà lancé : le contrôle de démarrage n’en lance pas un second

</details>

<details>
<summary><code>src/main/autosaveBackup.test.ts</code> — 12 tests</summary>

- **runBackupAutosave**
  - écrit la base complète dans le dossier global
  - utilise le dossier global réglé par l’utilisateur
  - une épreuve avec un dossier propre sur le poste est copiée seule dans ce dossier (ADR-0030)
  - l’ancien settings.backupDir de l’épreuve n’est plus lu
  - un échec sur une compétition n’empêche pas les autres
- **competitionAutosaveName**
  - assainit le titre et ajoute un suffixe d’id
  - titre vide → « competition »
- **runBackupAutosave — sauvegardes quotidiennes (--server)**
  - copie du jour, une seule par jour, 7 gardées
  - rien hors --server
- **autosaveOptionsFor**
  - rotation quotidienne en --server seulement
- **sauvegarde avant mise à jour du serveur (ADR-0095 § 5 et 6)**
  - copie datée, jamais écrasée par l’autosave ; les 3 plus récentes gardées
  - export en échec : rien de partiel, erreur remontée

</details>

<details>
<summary><code>src/main/backupSettings.test.ts</code> — 12 tests</summary>

- **sanitizeBackupDir**
  - accepte un chemin absolu et le normalise
  - refuse vide, relatif, octet nul ou non-texte
- **dossier par défaut**
  - vaut \<Documents\>/BPM - Escrime sans réglage
  - un réglage invalide dans le fichier retombe sur le défaut
  - fichier corrompu : pas d’exception, défaut
- **réglage utilisateur**
  - écrit puis relit le dossier choisi
  - réinitialiser (réglage vide) rétablit le défaut
  - le nom de la sauvegarde automatique est fixe
- **dossier propre d’une épreuve (docs/adr/0030)**
  - table épreuve → dossier : fixée, relue, retirée ; dossier du poste gardé
  - entrée invalide du fichier (relative) ignorée à la lecture
- **reprise de settings.backupDir (docs/adr/0030)**
  - dossier existant repris, absent ignoré, puis plus jamais refaite
  - un dossier déjà réglé sur le poste n’est pas remplacé ; dossier du poste gardé

</details>

<details>
<summary><code>src/main/bpmCrypto.test.ts</code> — 4 tests</summary>

- **bpmCrypto**
  - chiffre puis déchiffre à l’identique
  - refuse un mauvais mot de passe et un fichier altéré
  - refuse un mot de passe trop court
  - chiffre un fichier en place et le détecte

</details>

<details>
<summary><code>src/main/certManager.test.ts</code> — 4 tests</summary>

- **certManager**
  - ensureCert : un certificat trop long (ancien 10 ans) est régénéré (iOS, #polling HTTPS)
  - buildAltNames : localhost, loopback et IPv4 externes uniquement
  - ensureCert génère un certificat avec SAN réels, puis le réutilise
  - ensureCert : deux appels simultanés au premier démarrage, un seul certificat (#1982)

</details>

<details>
<summary><code>src/main/choreographyXlsx.test.ts</code> — 9 tests</summary>

- **classeur de chorégraphie**
  - lit les feuilles d’exemple du modèle FFE
  - fait l’aller-retour à %i tireur(s) _(each)_
  - réexporte les exemples sans perte
  - garde Tutorial, listes et menus, et prolonge au-delà de 30 actions et 3 tireurs
  - refuse un classeur sans feuille au modèle
  - garde offensive et position dans le .chore
  - écrit une feuille par phrase d’armes, même vide, et aucune pour le salut ou le jeu
  - ignore une position hors de 1 à 9, en .xlsx comme en .chore
  - gabarit sans métadonnée d’auteur ni réglage d’imprimante

</details>

<details>
<summary><code>src/main/cliArgs.test.ts</code> — 13 tests</summary>

- **parseCliArgs**
  - sans option : mode fenêtré
  - --server : serveur du poste pour cette exécution, implique --headless
  - BPM\_ESCRIME\_SERVER=1 équivaut à --server
  - --remote : serveur distant au lancement, implique --headless
  - --headless
  - BPM\_ESCRIME\_HEADLESS=1
  - arguments inconnus ignorés
  - --batch-import \<manifeste\> implique --headless
  - --batch-import=\<manifeste\>
  - --mcp : serveur MCP activé pour cette exécution, port facultatif
  - --mcp-print-config implique --headless
  - --mcp-new-token : régénère puis affiche la configuration
  - --batch-import sans valeur : ignoré

</details>

<details>
<summary><code>src/main/client/clientConnection.test.ts</code> — 13 tests</summary>

- se connecte sans avertissement ; relaie lecture et saisie au nom du compte
- un poste client saisit un score de poule, le poste serveur le voit
- abonnement relayé : événements de l’épreuve du serveur
- abonnements identiques partagés : un seul sur le serveur, remis à chacun (#2727)
- coupure du transport : reconnexion, abonnements rouverts
- identifiants faux refusés ; mot de passe jamais retenu
- compte supprimé sur le serveur : poste client déconnecté, sans reprise
- première connexion : empreinte à confirmer, identique à celle du poste serveur
- épinglage : un autre certificat que celui retenu est refusé par TLS
- empreinte différente de celle retenue : connexion refusée
- **poste client : adresses et routage (docs/adr/0029, lot 4)**
  - adresse : origine http(s) seulement, https par défaut, sans identifiants
  - HTTP hors boucle locale : à accepter explicitement, avant tout envoi
  - relais : opérations d’épreuve vers le serveur, fonctions du poste en local

</details>

<details>
<summary><code>src/main/clubBackups.test.ts</code> — 8 tests</summary>

- **backupsToRemove**
  - garde les 2 plus récentes et supprime les plus anciennes
  - ignore les fichiers qui ne sont pas des sauvegardes
- **clubBackupFileName**
  - produit un nom horodaté trié chronologiquement
- **sauvegardes sur disque**
  - rotation : la 3e sauvegarde supprime la plus ancienne
  - liste vide tant qu’aucune sauvegarde n’existe
  - restaure une sauvegarde en remplaçant le club
  - refuse un identifiant de fichier hors format (pas de chemin arbitraire)
  - refuse la restauration d’une sauvegarde d’un autre club

</details>

<details>
<summary><code>src/main/clubPort.test.ts</code> — 6 tests</summary>

- **clubPort (#1872, docs/adr/0022)**
  - score de la tablette → combat club terminé (saisie arbitre), autres matchs ignorés
  - zones de la tablette gardées en Sabre Laser seulement (docs/adr/0031)
  - zones du corps de la tablette passées au combat (docs/adr/0055)
  - salves de la tablette gardées en Sabre Laser, si comptées (docs/adr/0056)
  - cartons de la tablette gardés, toute arme ; aucun carton : listes vides (docs/adr/0094)
  - combat annulé : score ignoré

</details>

<details>
<summary><code>src/main/clubSync.test.ts</code> — 19 tests</summary>

- **decideSync**
  - ne fait rien quand rien n a changé
  - écrit le club quand le fichier n'existe pas
  - écrit quand seul le poste a changé
  - reprend le fichier quand seul le fichier a changé
  - signale un conflit quand les deux côtés ont changé
  - signale un conflit à la première synchro si le club existe déjà et le fichier aussi
  - importe à la première synchro sur un poste qui ne connaît pas le club
  - ne ressuscite pas un club supprimé localement si le fichier n'a pas changé
  - ne fait rien si le club et le fichier sont absents
- **clubSyncFileName**
  - assainit le nom et ajoute un fragment d identifiant
  - retombe sur « club » pour un nom vide
- **ClubSyncService (dossier réel, base simulée)**
  - active la synchro : écrit le fichier et enregistre l'état de référence
  - ne réécrit ni ne reprend rien quand rien n a changé
  - reprend un fichier modifié sur un autre poste
  - écrit le fichier quand ce poste a changé
  - signale un conflit sans rien écraser quand les deux côtés ont changé
  - résout un conflit en gardant ce poste
  - signale une erreur si le dossier de synchro a disparu, sans le recréer
  - désactiver retire le réglage et laisse le fichier en place

</details>

<details>
<summary><code>src/main/cyrano/codec.test.ts</code> — 28 tests</summary>

- **parseCyrano — trames de la spécification**
  - HELLO / NEXT / PREV
  - INFO incomplet sans DISP : chrono, état et données appareil
  - INFO après DISP vide
  - INFO complet
  - INFO en attente sans match
  - DISP abrégé, espaces parasites retirés
  - EFP1 et carton P (EFP1.1)
  - rejette les trames invalides
  - valeurs hors domaine ignorées
- **buildCyrano**
  - HELLO conforme à la spécification
  - champs obligatoires présents même vides
  - aller-retour sur une trame complète
  - EFP1 omet le carton P, EFP1.1 le transmet
  - nettoie \| et % et tronque
  - zone droite vide mais gauche présente
  - sanitizeField
- **noms et nations**
  - translittération
  - convention olympique
  - nation sur 3 caractères
  - source du champ nation
- **fin de match (ACK / NAK)**
  - cas de la spécification
  - issue par tireur A / B : insensible à l’inversion droite/gauche
- **DISP depuis un match**
  - construit les champs et respecte les longueurs
  - armes hors protocole
- **splitCyranoFrames (datagrammes Saint-George SG32)**
  - une trame seule est rendue telle quelle
  - deux INFO collés : deux trames, dans l’ordre, la dernière lisible
  - EFP1 collé à EFP1.1
- **chrono du DISP selon la version du protocole**
  - EFP1.1 : centièmes transmis ; EFP1 : retirés (ajout de la version 1.1)

</details>

<details>
<summary><code>src/main/cyrano/cyranoReplay.test.ts</code> — 7 tests</summary>

- **parseCyranoLog (format de formatCyranoLog)**
  - relit les six trames avec sens, adresse, piste et rejet
  - ignore et compte les lignes vides ou illisibles
- **sélection et calendrier**
  - liste les pistes des trames IN
  - ne garde que les trames IN valides de la piste demandée
  - sans piste : toutes les trames IN sauf les illisibles (OUT écartées)
  - respecte le rythme d’origine, divisé par --speed
  - refuse une vitesse nulle, négative ou non numérique

</details>

<details>
<summary><code>src/main/cyrano/deviceState.test.ts</code> — 4 tests</summary>

- **deviceState (#1720)**
  - Id UUID : le préfixe de 8 caractères qui circule dans les trames
  - parseCyranoStopwatch : m:ss et m:ss.cc
- **cartons P EFP1.1 (#1829)**
  - champ 12 → compteurs rouge / noir P ; jaune P (1) ignoré, t.124 d’août 2026 (ADR-0028 § 5 bis)
  - compteurs → champ 12 du DISP (0, 2 ou 4, niveau le plus haut ; jamais 1, jaune P, #2214)

</details>

<details>
<summary><code>src/main/cyrano/driver.test.ts</code> — 11 tests</summary>

- **Conversion Cyrano → état normalisé**
  - INFO complet : état, chrono en secondes, priorité, type, relais, côtés
  - états, statuts et cartons P (0 à 5)
  - INFO minimal : champs absents omis (pas de priorité inventée)
- **Conversion affichage → DISP**
  - individuel : chrono m:ss, cartons, carton P (rouge = 2, noir = 4)
  - équipes : Type=T, Round = n° du relais, phase / poule / match omis
  - chrono : m:ss, centièmes sous 10 s, arrondi
- **CyranoPisteDriver**
  - INFO / NEXT / PREV → entrées numérotées par piste, liaison jointe
  - jaune P montré (champ 12 = 1) : pas un carton, tracé une fois tant qu’il est montré (ADR-0028 § 5 bis)
  - commandes → DISP / DISP vide / ACK / NAK, épreuve transmise
  - identifiant tronqué à 8 caractères, liaison et statuts relayés, dispose
- **PisteHub + ArenaInputGate**
  - entrée de séquence déjà vue : rejetée avant l’arène, tracée

</details>

<details>
<summary><code>src/main/cyrano/e2e.test.ts</code> — 6 tests</summary>

- **Cyrano bout en bout : UDP réel, appareil simulé (#1829)**
  - DISP reçu par UDP : tireurs, n° de poule et de match
  - BEGIN, touches et cartons : l’arène suit l’appareil
  - VALIDATE → ACK par UDP → match terminé
  - PREV émis par l’appareil : le match terminé revient pour correction, scores et cartons conservés
  - égalité sans priorité : NAK, match non terminé
  - repos de l’appareil : une tablette qui ouvre le match ne remet pas le score à 0 (#1999)

</details>

<details>
<summary><code>src/main/cyrano/e2eTeam.test.ts</code> — 11 tests</summary>

- DISP Type=T reçu par UDP : relais 1 (ordre FIE), tireurs du relais, nation = équipe
- relais 1 : touches de l’appareil → score du relais sur l’arène équipe, rien en base
- VALIDATE → ACK → relais enregistré par recordRelayScore, relais 2 affiché aux cumuls
- relais 2 : BEGIN sans remise à zéro, remplaçant demandé (RESERVE), pas encore pris en compte
- VALIDATE → relais 3 ; remplaçant par substituteTeamFencer ; PREV → relais 2 rouvert
- relais 2 réenregistré puis relais 3 à 9 : rencontre terminée, journal rejoué sans écart
- relais 9 terminé à 45-45 sans priorité : NAK, rien d’enregistré
- priorité à gauche puis VALIDATE : ACK, rencontre décidée pour l’équipe B, rejeu sans écart
- END au palier + 1 sans rouge : NAK, rien d’enregistré, appareil ramené au palier
- rouge de l’appareil → giveRelayCard (cyrano), END au palier + 1 → ACK (t.41.1)
- cartons en base après redémarrage (#2182) : arène rouverte, rejeu sans écart

</details>

<details>
<summary><code>src/main/cyrano/matchCoords.test.ts</code> — 5 tests</summary>

- **resolveCyranoCoords (#1720)**
  - poule : numéro de la poule (pas le dernier segment de son UUID) et numéro du match
  - tableau : A\<taille\> et position + 1, depuis l’id \`\<taille\>-\<position\>\`
  - tableau : tour et position lus en base (id composite) si l’id ne les porte pas
  - base indisponible : valeurs par défaut, sans exception
  - Phase (spéc. § 3) : tour de poules en cours, tableau = dernier tour de poules + 1

</details>

<details>
<summary><code>src/main/cyrano/pisteHub.test.ts</code> — 59 tests</summary>

- **PisteHub — mode appareil maître (#1720)**
  - DISP du match chargé : Id tronqués à 8 caractères, arme, n° de poule et de match
  - sous-piste (#2300) : son match ni son effacement ne passent sur l’appareil de la piste
  - INFO actif : score et cartons de l’appareil appliqués à l’arène malgré la troncature des Id
  - carton P montré en poule individuelle : non enregistré, tracé une fois ; au tableau : enregistré (t.124.1, ADR-0028 § 5 bis)
  - inversion droite/gauche : A à gauche de l’appareil, résultats non intervertis
  - chrono : F → update\_timer (en marche), H → pause\_timer, diffusés avec source device
  - appareil au repos sans le match (redémarrage, reconnexion) → DISP renvoyé
  - INFO au repos (W) : scores ignorés
  - END valide : ACK, résultat de l’appareil enregistré, pas de DISP du match terminé
  - END envoyé directement (score dans la même trame, sans INFO préalable) : score final retenu
  - END invalide (égalité sans priorité) → NAK, match non clos
  - END dont le score est refusé par recordScore → NAK, match non clos (ADR-0005)
  - END ou INFO d’un autre match (BAD MATCH) → NAK, arène inchangée
  - NEXT pendant un match non terminé : refusé, DISP du match courant renvoyé
  - NEXT après ACK : match suivant chargé et envoyé
  - correction de score depuis la tablette → DISP avec les scores corrigés
  - mises à jour de la tablette : jamais marquées source device
  - sabre laser : champ arme vide dans le DISP
  - END à égalité avec priorité : vainqueur = tireur prioritaire, inversion comprise
  - END à égalité, A à gauche après inversion, priorité à droite → B
  - END sur abandon : l’adversaire gagne même mené au score, le DT décide du retrait
  - END sur exclusion (statut E) : exclusion par le moteur avec le score, rien d’écrit en direct (#2151)
  - END sur abandon : aucune exclusion automatique, le DT est sollicité
  - END sur exclusion : exclusion marquée sur le tireur exclu
  - journal des scores : auteur « device » pour l’appareil, « referee » pour la tablette
  - BAD MATCH : alerte exposée pour le panneau, levée quand l’appareil affiche le bon match
  - sabre laser : affichage seul — INFO ignorés, END refusé, NEXT sans effet
  - **PREV — touche PREVIOUS de l’appareil (#1829)**
    - match terminé sur abandon ou exclusion : le DISP du match rappelé porte le statut (R5 / L5)
    - après ACK : match rappelé, DISP avec scores et cartons, correction réenregistrée
    - après NEXT : le match suivant non commencé cède la place au match rappelé
    - combat en cours : refusé, DISP du match courant renvoyé
    - rien à rappeler : refusé sans changer l’arène
    - afficheur : PREV sans effet
  - **actions de secours depuis le poste (#1829)**
    - ACK forcé envoyé à la piste
    - NEXT du poste : mêmes garde-fous que la touche de l’appareil
    - PREV du poste : rappel du match terminé pour correction (maître seulement)
    - état P de l’appareil (minute de repos) : repos publié sur l’arène, levé à la reprise (#1829)
    - bandeau appareil : mode et liaison publiés sur l’arène
    - PREV émis par l’appareil : rappel du match terminé, comme le bouton du poste
    - resynchronisation : match de l’arène renvoyé, alerte levée
    - piste inconnue : refus
  - **modes par piste (#1829)**
    - afficheur : DISP reçu, INFO ignorés, END refusé (NAK), NEXT sans effet
    - afficheur partageant l’arène du maître : reçoit aussi les scores de la tablette
    - manuel : aucun DISP envoyé, INFO ignorés, END refusé, resynchronisation refusée
    - retour de manuel vers maître : DISP du match courant renvoyé
    - appareil hors ligne : bascule en manuel (plus de DISP), retour en ligne : DISP renvoyé
    - BAD MATCH : notification au DT à la première alerte seulement
    - reprise : match en cours sauvegardé repris avec son score au redémarrage de la séance
    - reprise : match déjà terminé en base non repris
    - mode hors liste : repli sur maître
  - **verrou des cartons et chrono sauvegardé (#1829)**
    - maître en ligne : carton ajouté par la tablette refusé et tablette resynchronisée
    - maître en ligne : retrait et remplacement d’un carton refusés, tablette resynchronisée
    - maître en ligne : la tablette ne peut que retirer des points
    - piste OPP2 : liaison d’arène marquée « opp2 », source des cartons (ADR-0104)
    - card\_history : les fautes du match sont rendues à la tablette (ADR-0104)
    - card\_given de la tablette : un carton par message ; rien à l’entraînement (ADR-0104)
    - piste en manuel (ou appareil hors ligne) : la tablette ajoute librement
    - minute de repos de l’appareil (état P) : le décompte du repos n’écrase pas le chrono du combat
    - reset\_scores : chrono mémorisé du match effacé, en mémoire et en base

</details>

<details>
<summary><code>src/main/cyrano/pisteHubRouting.test.ts</code> — 9 tests</summary>

- **PisteHub — pistes partagées entre épreuves (#1878)**
  - la piste suit l’épreuve de son affectation : DISP avec l’arme et l’épreuve du match
  - INFO de l’appareil appliqué à l’épreuve suivie, jamais à l’autre
  - piste prise : l’autre épreuve affectée à la même piste attend la fin, puis prend la main
  - liaison appareil (bandeau, verrou tablette) : publiée sur l’arène de l’épreuve suivie
  - aucune affectation : la piste reste sur sa dernière épreuve, rien n’est envoyé
  - une seule épreuve ouverte : comportement inchangé (serveur unique)
  - **piste passée en manuel par une épreuve (docs/adr/0023)**
    - l’épreuve en manuel ne reçoit ni DISP ni scores ; l’autre épreuve garde l’appareil
    - seule épreuve sur la piste : mode manuel, scores ignorés, fin refusée
    - retour en appareil : le match courant est renvoyé

</details>

<details>
<summary><code>src/main/cyrano/server.test.ts</code> — 16 tests</summary>

- **CyranoServer**
  - interface d’écoute : adresse IP ou vide, refus sinon (#1829)
  - start(port) écoute sur le port demandé, sans piste configurée
  - HELLO au démarrage, INFO/NEXT reçus, DISP/ACK envoyés
  - ignore les IP non déclarées et les trames illisibles
  - supervision : en ligne → incertain → hors ligne
  - journal borné
  - version imposée par piste
- **Interface d’écoute et datagrammes Saint-George**
  - sous-réseau de l’interface locale
  - deux INFO dans un datagramme : deux trames traitées, la dernière retenue
  - interface choisie : reçoit aussi les datagrammes adressés à une autre IP locale (broadcast)
  - interface choisie : IP inconnues d’un autre réseau ignorées sans trace
- **détection de la version du protocole (piste en auto)**
  - appareil jamais entendu : HELLO alterné EFP1.1 / EFP1, puis la version entendue
  - version imposée : jamais d’alternance
- **appareil sans HELLO (Saint-George, ADR-0038)**
  - ni au démarrage, ni au battement, ni derrière un affichage : seul le DISP part
- **envoi des HELLO choisi au démarrage (ADR-0038)**
  - device : selon la déclaration ; always : à tous ; never : à aucun
- **champ Compe**
  - DISP d’une épreuve : repris par les HELLO, ACK et NAK suivants de la piste

</details>

<details>
<summary><code>src/main/cyrano/simulatorDevice.test.ts</code> — 18 tests</summary>

- **Appareil Cyrano simulé — télécommande WSG (SG31 / SG32)**
  - expose toutes les commandes de la télécommande
  - temps écoulé : GO refusé, PAUSE puis reprise en période 2 sans perdre score ni cartons
  - RESET remet le temps de la période sans effacer tireurs, score ni cartons
  - RESET pendant la minute de repos l’écourte (période inchangée)
  - CLOCK ±1 s arrête le chrono ; RESET ±1 min change la durée de la période
  - 0:0 et CARDS RESET ; ∨ jaune / ∨ rouge retirent les cartons
  - cartons P par côté (champ 12 EFP1.1) : montée 0 à 5, descente, INFO, CARDS RESET (#2001)
  - carton P absent des trames en EFP1 (champ 12 propre à EFP1.1)
  - DISP d’un match repris (PREV) : carton P installé, puis corrigé par un DISP en cours de match
  - bloc PC : abandon, expulsion, réserve, médical dans la trame INFO
  - priorité tirée au sort, P RESET, arme
  - VALIDATE → E ; NEXT bloqué tant que le match n’est pas acquitté ; RAZ efface tout
  - NAK : fin refusée, l’appareil revient en halte ; correction puis VALIDATE acceptés (spéc. § 4)
  - DISP d’un match repris (PREV) : scores et cartons installés
- **Appareil Cyrano simulé — équipes (Type=T, #1829)**
  - DISP Type=T : relais 1 installé, type T et Round renvoyés dans l’INFO
  - ROUND ∧∨ bloqués en équipes : le relais est fixé par le logiciel
  - fin de relais : ACK → W, DISP du relais suivant avec les cumuls, BEGIN sans remise à zéro
  - RESERVE : champ 11 = R dans la zone du tireur, effacé au relais suivant

</details>

<details>
<summary><code>src/main/dbKey.test.ts</code> — 6 tests</summary>

- **clé de la base (SQLCipher, #1882)**
  - crée une clé de 256 bits au premier lancement, stockée chiffrée
  - relit la même clé aux lancements suivants
  - trousseau indisponible : pas de clé (base en clair signalée par l’appelant)
  - fichier de clé illisible : erreur, aucune nouvelle clé générée
  - base chiffrée sans fichier de clé : erreur, pas de nouvelle clé
  - clé du trousseau renouvelée : même clé de base, fichier rechiffré (#1988)

</details>

<details>
<summary><code>src/main/demoScreensLayout.test.ts</code> — 5 tests</summary>

- **demoScreens**
  - liste arènes, tablette arbitre et affichage du tournoi
  - borne le nombre d’écrans d’arène entre 1 et 2
- **tileLayout**
  - vide si aucun écran
  - une fenêtre occupe toute la zone
  - mosaïque 2 colonnes

</details>

<details>
<summary><code>src/main/detachedWindowPlacement.test.ts</code> — 12 tests</summary>

- **fitPlacement**
  - écran toujours là : place rendue telle quelle
  - second écran débranché : centrée sur l’écran de la fenêtre principale
  - écran débranché, fenêtre plus grande que l’écran restant : taille bornée à cet écran
  - écran plus petit (résolution changée) : taille bornée, fenêtre entière
  - fenêtre à cheval : ramenée entière sur l’écran qui la recouvre le plus
  - agrandie ou plein écran : sur l’écran retenu, même s’il a changé
- **clampToArea / cascade**
  - borne la taille puis la position
  - décale une fenêtre qui tomberait sur une fenêtre détachée ouverte
- **createPlacementStore**
  - mémorise par épreuve, relu au démarrage suivant
  - épreuve jamais détachée : place de la dernière fenêtre détachée
  - ${MAX\_PLACEMENTS} épreuves au plus : les plus anciennes oubliées
  - fichier illisible ou place invalide : place par défaut

</details>

<details>
<summary><code>src/main/devicesPort.test.ts</code> — 5 tests</summary>

- sans épreuve suivie : appareils de la salle par défaut, tables par protocole
- épreuves suivies : salles de l’épreuve du panneau puis des épreuves en saisie distante
- démarrage et arrêt : PisteHub branché tant qu’un pilote tourne ; interface invalide refusée
- manualStripsOf : réglage de l’épreuve normalisé
- pilotage de la salle : salle pilotée chargée après les épreuves, liaison par protocole

</details>

<details>
<summary><code>src/main/diagnosticReport.test.ts</code> — 4 tests</summary>

- **buildDiagnosticReport (#1326)**
  - ne garde que la liste blanche de champs
  - sérialise la date en ISO et conserve les versions
- **diagnosticFileName (#1326)**
  - produit un nom de fichier horodaté sans caractères interdits
- **diagnosticReportFile (#1326)**
  - nom proposé horodaté et JSON indenté terminé par un saut de ligne

</details>

<details>
<summary><code>src/main/diskMeasure.test.ts</code> — 2 tests</summary>

- **measureDisk (ADR-0095 § 10)**
  - dossier existant : volume mesuré, pourcentage cohérent
  - dossier introuvable : null, pas d’exception

</details>

<details>
<summary><code>src/main/engine/api/contractApi.test.ts</code> — 11 tests</summary>

- **contrat d’API (#1981)**
  - entrée invalide : même erreur en IPC et en MCP
  - erreur métier : code du domaine conservé
  - opération inconnue ou abonnement appelé en commande : refusés
  - checkIn par IPC : pointe, prévient l’écran ; même résultat par MCP
  - requête de cartons : même résultat en IPC et en MCP (#2689)
  - outils MCP générés pour chaque opération marquée mcp, sans doublon
  - abonnement : événements filtrés par épreuve, désabonnement
- **journal par épreuve (#1980)**
  - commande : événements au journal (identifiants, source), révision rendue et diffusée
  - dryRun ou rien à faire : ni événement ni révision
  - révision attendue périmée : refus revision\_conflict avec les événements manquants
  - getCompetitionEvents / getMatchHistory : lecture du journal

</details>

<details>
<summary><code>src/main/engine/api/dtCallsAccess.test.ts</code> — 5 tests</summary>

- **appels du DT : droits et relais (ADR-0059 §2)**
  - %s : groupe OU de saisie, hors des fonctions du poste, relayé _(each)_
  - outils MCP générés pour la lecture et l’acquittement
  - %s : refusé à un socket sans compte (vue DT publique) _(each)_
  - compte : DT d’épreuve et assistant sur leur épreuve, sans bail ; pointage refusé
  - portée du compte : épreuve non désignée refusée, abonnement sans épreuve refusé

</details>

<details>
<summary><code>src/main/engine/api/invokeSync.test.ts</code> — 4 tests</summary>

- commande d’épreuve : réglages par défaut du moteur, puis inscription journalisée
- fonction du poste (journée) : exécutée sans journal
- entrée invalide ou requête : refus du contrat, rien d’écrit
- transaction englobante : un échec annule les commandes déjà passées

</details>

<details>
<summary><code>src/main/engine/api/ipcAdapter.clientRefusal.test.ts</code> — 6 tests</summary>

- **adaptateur IPC : fonctions du poste sur un poste client (#2725)**
  - fonctions du poste à épreuve : jamais relayées (ADR-0029)
  - poste client connecté : épreuve du serveur → unavailable, avec sa raison
  - poste client : identifiant inconnu du serveur aussi → competition\_not\_found (ADR-0030)
  - poste client : serveur injoignable → competition\_not\_found inchangé
  - poste seul : épreuve absente → competition\_not\_found inchangé
  - poste client : épreuve présente en local → exécutée

</details>

<details>
<summary><code>src/main/engine/api/ipcAdapter.test.ts</code> — 2 tests</summary>

- **adaptateur IPC : abonnements relayés (#2727)**
  - désabonnement pendant l’ouverture : abonnement fermé dès la réponse du serveur
  - abonnement ouvert : fermé au désabonnement, une seule fois

</details>

<details>
<summary><code>src/main/engine/api/listScoreAuthors.test.ts</code> — 1 test</summary>

- **listScoreAuthors (#2477, docs/adr/0109)**
  - dernière saisie par match ; poste client : identifiant du compte, jamais la session

</details>

<details>
<summary><code>src/main/engine/api/runCommand.test.ts</code> — 8 tests</summary>

- révision à jour : écrit, rend la révision avant et après
- révision périmée : refus revision\_conflict, rien d’écrit
- erreur après une écriture : tout est annulé (journal compris)
- commande asynchrone : refusée, aucune écriture validée
- sans révision attendue : pas de contrôle, la commande écrit
- événements d’une commande : même commandId, fourni par l’appelant
- sans commandId : un identifiant généré par commande
- commande rejouée (même commandId) : refusée, rien de réécrit (idempotence)

</details>

<details>
<summary><code>src/main/engine/api/wsAdapter.test.ts</code> — 24 tests</summary>

- refuse une poignée de main sans jeton valide
- sert une requête de lecture de l’épreuve du serveur
- Vue DT : pas le poste local, ni referees du jury artistique ni refereeIds du journal (ADR-0127 § 8)
- Vue DT : décompte d’un vote artistique, jamais la voix d’un juge au journal (ADR-0127 § 11)
- refuse commandes, autres épreuves et entrées sans épreuve (permission\_denied)
- même erreur que l’IPC : opération inconnue, entrée invalide
- retire licence et date de naissance, masque les noms selon le réglage RGPD
- abonnement : événements de l’épreuve, désabonnement, libération à la déconnexion
- wsRefusal : seuls les droits de lecture passent
- ne voit que les épreuves de ses portées (ADR-0029, amendée le 2026-12-15)
- l'avancement des épreuves est filtré comme la liste
- %s est refusé à un compte à portée limitée (lecture sans épreuve) _(each)_
- sans épreuve désignée (portée station), voit toutes les épreuves de la journée
- pointe dans ses épreuves, au journal au nom du compte (source station)
- refuse hors portée, l’orchestration sans bail et les fonctions du poste
- plafond des abonnements : 20 sans compte, celui d’une application avec compte (#2727)
- compte supprimé : appel refusé, socket fermé
- wsAccountRefusal : bail exigé pour la structure (DT d’épreuve), poste jamais servi
- wsAccountRefusal : rôles, portées et retraits du compte v2 pèsent (ADR-0054 §§ 2-4)
- refus d’un compte consigné au journal de sécurité, sans entrée ni nom (ADR-0054 § 8)
- refus lease\_required consigné au journal de sécurité (ADR-0054 § 8)
- avis de toutes les épreuves : épreuve créée sur le serveur reçue par le client (#2720)
- avis d’une épreuve hors des portées du compte : jamais relayé
- wsAccountRefusal : lecture sans épreuve servie, commande sans épreuve refusée (#2720)

</details>

<details>
<summary><code>src/main/engine/api/wsCallerAddress.test.ts</code> — 1 test</summary>

- **adresse de l'appelant (ADR-0099 § 3)**
  - accountContext reçoit l'adresse du socket du compte

</details>

<details>
<summary><code>src/main/engine/api/wsLocalRefusal.test.ts</code> — 18 tests</summary>

- **wsRefusal : opérations %s\*** _(each)_
  - le contrat compte des opérations de ce groupe
  - aucun droit du groupe n’est servi sur le réseau
  - %s est refusé (permission\_denied) _(each)_
  - %s est refusé à un compte, même admin (permission\_denied) _(each)_
  - %s est servi à un compte qui détient club:\* _(each)_
  - %s est refusé à un compte sans club:\* _(each)_
- **comptes et rôles : servis à qui détient station:manage\_accounts (ADR-0054 § 7)**
  - le contrat compte ces opérations, jamais en outil MCP
  - %s : refusé sans le droit, servi avec lui _(each)_
- **opérations du poste : pas d’outil MCP**
  - aucune opération club:\*, station:\* ou remote:\* n’est exposée à l’agent, sauf exception d’ADR
- **STATION\_PERMISSIONS (pas de journal, pas de réseau)**
  - couvre exactement les droits club:, station: et remote: du contrat
- **Mode Club limité à des armes (ADR-0054 § 3)**
  - lit les listes de ses armes : le droit est accordé
  - refuse une écriture dans une autre arme
  - refuse un élève sans arme (= toutes) et une opération sur tout le club
  - classement : une arme visible exigée
  - sans portée d’arme : toutes les armes
  - filtre les lectures
  - toutes ses armes retirées : plus aucune opération du Club, par identifiant comprise
  - portées d’épreuve et d’arme : les armes ne limitent pas les épreuves

</details>

<details>
<summary><code>src/main/engine/api/wsRoleMatrix.test.ts</code> — 2 tests</summary>

- **matrice des rôles système sur le socket d’un compte (ADR-0054 § 2)**
  - %s _(each)_
- **bail : permissions d’orchestration (ADR-0054 § 3)**
  - %s exige le bail : %s _(each)_

</details>

<details>
<summary><code>src/main/engine/api/wsServerMode.test.ts</code> — 20 tests</summary>

- **--server : fonctions du poste au rôle admin (ADR-0060)**
  - admin accède aux fonctions du poste (listStationAccounts, getStationSettings)
  - admin limité à une portée : fonctions du poste refusées même en --server
  - les autres rôles restent refusés (fonctions du poste)
  - hors --server : admin toujours refusé (ADR-0029)
  - %s refusé même à admin en --server _(each)_
  - chemins, réglage du serveur et poste client : tous dans la liste constante
  - getResolvedSetting sur agentFolders refusé ; sur les autres clés, admin passe
  - liste constante : tous les refus ci-dessus y figurent
  - mise à jour automatique au démarrage : refusée sur le réseau (ADR-0077)
- **espace disque du serveur à la console web (ADR-0095 § 10)**
  - getServerDiskUsage : servie à admin en --server, refusée aux autres rôles et hors --server
- **mise à jour du serveur à la console web (ADR-0095 § 5)**
  - %s : servie à admin en --server, refusée aux autres rôles et hors --server _(each)_
- **sauvegardes du serveur à la console web (ADR-0106 § 1)**
  - %s : servie à admin en --server, refusée aux autres rôles et hors --server _(each)_
- **assistant de premier démarrage à la console web (docs/adr/0099 § 6)**
  - %s : servie à admin en --server, refusée à tout autre rôle et hors --server _(each)_
- **--server : toute fonction du poste non refusée passe au rôle admin**
  - le contrat compte des fonctions du poste admises
  - %s : servie à admin en --server _(each)_
- **sorties : champs de chemin retirés sur le réseau**
  - getStationSettings : agentFolders retiré, le reste conservé
  - updateStationSettings : agentFolders retiré aussi (réponse de la modification)
  - autres opérations et erreurs : sortie inchangée
- **Mode Club en --server : fichiers de données au seul rôle admin (ADR-0054 § 1)**
  - %s : refusé à dayDirector, servi à admin _(each)_
  - getClub : servi à dayDirector, même en --server

</details>

<details>
<summary><code>src/main/engine/commands/arenaPlan.test.ts</code> — 5 tests</summary>

- aucun plan : null
- saveArenaPlan puis getArenaPlan : plan relu à l’identique ; null l’efface
- dryRun : rien n’est écrit
- le plan survit aux écritures de l’état de session et des réglages
- plan invalide ou épreuve inconnue refusés

</details>

<details>
<summary><code>src/main/engine/commands/artistic.test.ts</code> — 55 tests</summary>

- profils listés, N3 absent
- éléments annoncés : déclarés, notés /20, figés au premier bulletin (ADR-0124)
- éléments annoncés : clôture, carton, feuilles et exports réutilisés (ADR-0124)
- éléments annoncés : refus selon le profil et l’état de la prestation (ADR-0124)
- refuse N3, profil inconnu et prestation sans profil
- laser : bulletins, note finale, pénalité décidée, classement
- bulletin : version incrémentée, brouillon ≠ zéro, juge hors jury et programme refusés
- profil figé après la première prestation ; états une étape à la fois ; validée = fermée
- sans jury composé, aucun bulletin
- profil : même repose refusée après la première prestation
- dryRun n’écrit rien ; le rejeu sportif ignore les événements artistiques
- numéro de passage attribué à la suite, étape suivante donnée par le moteur
- prestation interrompue : étape suivante = reprise
- bulletin relu : version 0 vide, phrases et annotation « manquante » conservées
- profils : barème de saisie exposé
- annotation « manquante » : même note finale qu’un zéro simple
- clôture du bulletin : refusée si inconnu ou incomplet, versionnée, rouverte par une correction
- clôture refusée pour une prestation publiée, retirée, exclue ou annulée ; la note ne bouge pas
- signalement : 0 point tant que non décidé ; seuil laser = majorité
- rejet : aucune déduction ; motif libre exige des points
- refus : juge hors jury, motif inconnu, correction d’un autre juge, incident inconnu
- retrait d’un signalement : sous le seuil, pas de seconde pénalité au changement de couleur
- prestation validée : signalement refusé ; réouverture seulement depuis validée
- indépendance : un juge sans bulletin clos ne voit pas les notes des pairs ; journal sans texte
- rejeu identique, dryRun sans écriture, décision manuelle sur identifiant d’incident refusée
- seconde décision : remplace la première ; rejet permis sous le seuil ; catalogue prime sur l’entrée
- prestation fermée (validée, publiée, retirée, exclue, annulée) : signalement, correction et décision refusés
- réouverture : seuls les 4 motifs fermés sont admis ; canReopen suit l’état
- pénalités de durée : hors catalogue, décidées par decideArtisticPenalty (time:) ; décision de carton non défaite par un retrait ultérieur
- rapport typé : participants nommés, incidents tranchés seulement, portée respectée
- fichier de résultats : portée publiée sans prestation non publiée, pénalités décidées, rejeu identique
- deux épreuves ne fusionnent pas leur classement
- participants nommés par le moteur dans le CSV et le JSON
- rapport typé : mêmes lignes que le fichier JSON, participants nommés, incident tranché issu du catalogue
- **chronométrage laser (#2313)**
  - relevés sur l’horloge du moteur : durée, opposition, chrono qui survit à un rafraîchissement
  - séquence refusée, sans catégorie ou profil sans chronométrage refusés
  - profil classique même avec catégorie : refusé ; un « at » envoyé par le client est ignoré
  - annulation : « last » retire le dernier relevé, « all » remet à zéro, le journal garde tout
  - saisie à la main : retenue telle quelle, mêmes contrôles, refusée avec relevés actifs
  - corrections refusées sans chronométrage ou sur une prestation retirée
  - corrections : dryRun sans écriture, journal conservé, rejeu sportif inchangé
  - saisie à la main en bataille : sans contrôle des combattants, divergence calculée
  - relevés divergents conservés côte à côte, jamais écrasés
  - combattants engagés : bornes 1 et 20 acceptées, 0 et 21 refusées ; le rejeu sportif ignore les relevés
  - simulation (dryRun) et prestation sortie : rien n’est écrit
- **import d’un .chore (docs/adr/0089)**
  - inscrit la prestation : titre, catégorie, valeurs déclarées, tireur retrouvé par licence
  - ni tireur créé, ni note, ni pénalité, ni proposition modifiés ; passe à la suite
  - valeurs déclarées hors règle (10 s) : ni proposition, ni pénalité, ni violation
  - aucun nom ni licence du fichier n’entre dans le journal
  - Kata, difficulté, programme : déclarés dans l’état, sans note ; codes seuls au journal
  - solo dans une épreuve classique : inscrit sans avertissement de Kata
  - plusieurs fichiers : une prestation par fichier, à la suite ; un refus n’annule pas les autres
  - simulation : rien n’est écrit ; titre de remplacement
  - fichier illisible : invalid\_file ; profil requis
  - rejeu identique et ignoré par le rejeu sportif

</details>

<details>
<summary><code>src/main/engine/commands/artisticAccounts.test.ts</code> — 32 tests</summary>

- lie les juges aux comptes, refuse doublon et juge étranger
- un compte écrit et clôt son bulletin, jamais celui d’un autre juge
- juge sans lien et compte non lié : seul le poste local saisit pour lui
- signalement de carton : au nom de son juge seulement
- chorégraphie déclarée (ADR-0127 § 4) : lue par un juge lié, sans nom ; écriture réservée au poste
- jury nommé (ADR-0127 § 8) : aucun compte du réseau ne reçoit l’arbitre d’un juge par l’état, ni un nom par le journal
- journal brut : refereeIds retiré pour tout compte, même révoqué ; poste local et reste inchangés (ADR-0097 § 3)
- compte lié : ne lit que ses propres signalements (ADR-0127 § 10)
- charge du journal : identifiants de compte seulement, jamais le login
- Direction technique liée à un juge : saisit pour lui, jamais pour un autre
- Direction technique : la portée compte, une autre épreuve ne donne pas la vue complète
- classique : les moyennes de chaque programme sont masquées avant validation
- Kata : un juge lié lit ses seules notes, ni moyenne ni note finale avant validation
- chronométreurs : non liés, le relevé reste au droit de saisie seul (ADR-0097 § 4)
- le droit de saisie reste exigé par le transport : la liaison n’accorde rien
- un jury sans lien (composé avant l’ADR-0097) se rejoue et reste saisissable du poste
- écran de liaison : liste les comptes qui voient l’épreuve, sans ceux d’une autre épreuve (ADR-0097 § 5)
- écran de liaison : jamais servi à un compte du réseau sans bail, ni au compte de saisie ni au public
- écran de liaison : vide sans compte du réseau, et épreuve inconnue refusée
- place dans le jury : poste, juge lié, président, Direction liée ou non, compte sans lien (ADR-0097 § 7)
- **confidentialité des notes individuelles**
  - état : poste et Direction voient tout, un juge lié sa note, un compte non lié aucune
  - état : ni note finale ni classement avant validation (le pair se déduirait), puis visibles
  - journal brut : le bulletin d’un autre juge perd ses notes, pas le sien
  - extrêmes retirés : un juge ne voit que les siens dans « dropped »
  - Direction technique : un compte dont tous les droits d’épreuve sont retirés est un compte ordinaire
  - rapport : un compte sans lien ne voit aucun juge, le DT tous
  - ordre de passage : aucune note, à aucun lecteur, avant comme après validation (ADR-0128 § 6)
  - fichier de résultats publiés : permis à un compte lié
  - rapport et fichier de résultats non publiés refusés au juge, permis au DT
  - bulletins du rapport : chaque lecteur a les siens seuls, ni carton signalé ni voix (ADR-0127 § 14)
  - délibération : le viewerJudgeId d’un compte est ignoré, seul le président clos voit ses pairs
  - le poste local garde la règle de l’ADR-0090 (juge clos voit ses pairs)

</details>

<details>
<summary><code>src/main/engine/commands/artisticChoreo.test.ts</code> — 9 tests</summary>

- proposée à la création, barème de saisie rendu par le contrat
- bulletins, durée, carton, délibération, feuilles, public, autre poste
- pénalité à formule : écart exigé, second relevé remplaçant, zéro annule
- écart relevé mais non décidé : absent du rapport et du procès-verbal
- critère hors niveau ou absent : bulletin incomplet, clôture refusée
- catégorie absente d’une copie du règlement : inscription refusée
- import \`.chore\` : catégorie absente du règlement laissée vide, \`category\_unknown\`
- copie personnalisée : libellé propre d’une pénalité à formule au rapport
- profil publié : \`marks\` ignoré, décision du chronométrage inchangée

</details>

<details>
<summary><code>src/main/engine/commands/artisticDeclaration.test.ts</code> — 14 tests</summary>

- droit de composer l’épreuve ; refus au catalogue, message élargi
- un fait de même charge que la commande, sans texte libre ; essai : rien n’est écrit
- remplace en entier les valeurs déclarées
- participants : absents, inchangés ; tireur étranger à l’épreuve, refusé
- valeurs hors listes fermées ou hors bornes : refusées par le contrat
- permise prévue, appelée et prête ; refusée dès \`running\`, à la main comme par fichier
- refusée au premier bulletin et sur une prestation sortie, essai compris
- .chore rattaché : même événement, tireurs par licence ; titre, catégorie et numéro gardés
- .chore rattaché sans tireur retrouvé : participants inchangés
- .chore rattaché : essai, fichier illisible, titre ou prestation inconnue refusés
- sans performanceId : inscription, comme avant
- Kata : une connexion saisie à la main ouvre sa note
- valeurs déclarées à la main : ni note, ni pénalité
- désinscription refusée pour un tireur d’une prestation non sortie, permise ensuite

</details>

<details>
<summary><code>src/main/engine/commands/artisticFiles.test.ts</code> — 6 tests</summary>

- **classeur des résultats (docs/adr/0128 § 4)**
  - %s et %s : mêmes lignes _(each)_
  - feuille nommée « Resultats »
  - nombres natifs, textes en ligne, aucune formule ; note absente : aucune valeur
  - portée « published » : ni prestation ni note validée seulement
- **.bpm d’une épreuve artistique (docs/adr/0128 § 3)**
  - règlement et journal compris, rouverts à l’identique ; rien d’une autre épreuve
- **.bpm et secret des notes (docs/adr/0097 § 3)**
  - %s : voix et refereeIds compris, servi à l’admin en --server _(each)_

</details>

<details>
<summary><code>src/main/engine/commands/artisticJuryCode.test.ts</code> — 20 tests</summary>

- son bulletin passe, au nom de son seul juge ; celui d’un autre est refusé
- chorégraphie déclarée (ADR-0127 § 4) : vue dans l’état, identifiants seulement
- ne lit que ses propres signalements (ADR-0127 § 10)
- ne voit jamais les notes des pairs ; le poste les voit
- les événements joints à un conflit de révision sont expurgés des notes des pairs
- ni note finale ni moyennes avant validation ; président : pairs visibles seulement après sa clôture
- président : voit et tranche les incidents, autorité journalisée imposée ; un autre juré est refusé (ADR-0098 §§ 4-5)
- autorité journalisée = jury:\<président\>, jamais la valeur envoyée
- compte lié et code coexistent pour un même juge (ADR-0098 § 7)
- sa place : juge lié (président ou non), jamais « poste »
- juge retiré du jury (recomposition) : accès révoqué
- acteur tablette sans marque jury: : comportement inchangé (poste, aucune restriction)
- tablette sans marque : lit la délibération et garde l’autorité déclarée (ADR-0098 § 5)
- statut : serveur arrêté, puis ouvert ; jamais de code
- ouvrir rend un code par juge du jury, une seule fois ; rouvrir sans régénérer n’en tire pas
- aucun code au journal de l’épreuve
- fermer : plus d’accès, aucun code rendu
- simulation (dryRun) : rien n’est ouvert
- recomposer le jury invalide les codes
- jury non composé ou serveur arrêté : refus

</details>

<details>
<summary><code>src/main/engine/commands/artisticKata.test.ts</code> — 9 tests</summary>

- les deux règlements proposés à la création, barème rendu par le contrat
- import, deux passages, connexions, cartons, rapport, fichiers, public, autre poste
- formes inutilisables : ordre du règlement, avertissement, aucune connexion à noter
- bulletin partiel enregistré, clôture refusée ; phrases reçues écartées
- toute catégorie refusée, rien n’est écrit ; autre programme refusé
- sans chronométrage : ni limite, ni pénalité de durée
- quatre sorties de l’espace : la dernière est acceptée, à 0 point au rapport
- cellules des pairs effacées pour un juge du réseau (docs/adr/0097)
- une épreuve de Chorégraphie ne journalise jamais de cellules

</details>

<details>
<summary><code>src/main/engine/commands/artisticMultiClient.test.ts</code> — 7 tests</summary>

- retransmission d’un bulletin (même commandId) : sans effet, une seule note au journal
- retransmission d’un signalement de carton : jamais de double carton
- deux tablettes, même révision attendue : la seconde reçoit un conflit sans notes des pairs, puis renvoie
- deux juges sans révision attendue : les deux bulletins sont conservés, indépendants
- même juge, deux tablettes : la seconde écriture est une version suivante, visible au journal
- accès révoqué : un compte supprimé ne saisit plus, même lié à un juge
- reprise : le journal exporté seul reconstitue notes et classement, sans la base

</details>

<details>
<summary><code>src/main/engine/commands/artisticNamedJury.test.ts</code> — 11 tests</summary>

- journalise l’identifiant de l’arbitre, jamais son nom ni sa licence ; l’état le rend au poste
- absent ou vide : juges sans nom, charge inchangée ; recomposer sans referees retire les noms
- refus, simulation comprise, sans rien écrire : arbitre non inscrit, juge hors jury, doublons
- la tablette du juré ne reçoit ni arbitre ni nom
- sans bulletin à clore : notes des seuls juges clos, note finale une fois tous clos
- deux programmes : un seul bulletin clos ne suffit pas
- viewerJudgeId déclaré ignoré ; l’état ne lui donne aucune note
- président qui note : règle inchangée, rien avant sa propre clôture même si un pair a clos
- sans feuille de notes : ni bulletin ni signalement ; les autres jurés restent refusés
- hors du seuil : compté sur les juges seuls ; il tranche, autorité à son nom
- sa place : président ; président remplacé, son accès est révoqué

</details>

<details>
<summary><code>src/main/engine/commands/artisticOrder.test.ts</code> — 8 tests</summary>

- droit de composer l’épreuve ; refus au catalogue
- un fait au journal, identifiants seulement ; numéros partagés dans l’ordre de la liste
- une prestation appelée garde son numéro et ne se nomme plus
- refus : liste vide, incomplète, inconnue, en double ou prestation sortie
- tirage : hasard injecté, même événement, ordre obtenu au journal
- tirage par le contrat : hasard du moteur, jamais retiré à la lecture
- tirage sans prestation prévue : refusé
- rapport « order » : ordre fixé, état du moment, participants nommés, ni carton tranché ; jamais un fichier (docs/adr/0128 § 6)

</details>

<details>
<summary><code>src/main/engine/commands/artisticParticipants.test.ts</code> — 5 tests</summary>

- jury au président non noteur accepté tel quel, hors de judgeIds
- tireurs inscrits, modifiés et listés par les opérations existantes
- effectif hors bornes : inscription acceptée, bornes rendues à l’écran
- sorties : la prestation reste au journal et à l’état
- import .chore : aucun tireur créé

</details>

<details>
<summary><code>src/main/engine/commands/artisticPassages.test.ts</code> — 11 tests</summary>

- droit de composer l’épreuve ; un fait, identifiants et codes seulement ; simulation muette
- rapport « order » : une liste par programme, état du passage, aucune note (docs/adr/0128 § 6)
- états du passage seuls : ni « prête », ni délibération, ni sortie
- refus sans rien écrire : saut d’étape, programme hors règlement, prestation inconnue
- règlement à un seul programme : aucun passage, aucun ordre par programme
- état de la prestation déduit ; sa commande ne garde que la suite et les sorties
- ordre d’un programme : chaque prestation dont ce passage n’est pas appelé, elle seule
- tirage d’un programme : hasard injecté, même événement
- public : suit le passage, sans programme, état ni juge
- compte, juré par code, Vue DT : même passage lu, aucune note avec lui
- réseau : la conduite reste au poste (ADR-0127, Conséquences)

</details>

<details>
<summary><code>src/main/engine/commands/artisticReports.test.ts</code> — 3 tests</summary>

- chaque profil porte les motifs que la délibération donne au président
- règlement personnalisé : \`profile.definition\` porte ses motifs et ses libellés
- rendus sans bulletin, par programme ; un signalement retiré disparaît

</details>

<details>
<summary><code>src/main/engine/commands/artisticRules.test.ts</code> — 10 tests</summary>

- A5 : règlement personnalisé copié en entier, avec sa révision ; officiel par identifiant
- A5 : règlement modifié puis supprimé dans la bibliothèque, l’épreuve ne change pas
- avant la première prestation, reposer le profil reprend la dernière révision
- le journal seul rejoue l’épreuve sur un autre poste, sans la bibliothèque
- bout en bout : bulletins, carton du règlement, délibération, rapport, fichier
- profil publié : le rapport ne porte aucun règlement
- bulletin hors pas ou hors barème : incomplet, clôture refusée
- A4 : \`run1\` et \`run2\` admis par le contrat, refusés hors Kata
- A8 : règlement qui dépasse la saisie refusé, rien n’est écrit
- retrait des extrêmes refusé si le règlement ne le permet pas

</details>

<details>
<summary><code>src/main/engine/commands/artisticTie.test.ts</code> — 6 tests</summary>

- droit de composer l’épreuve (\`competition:write\`)
- un fait au journal, identifiants seulement ; classement dans l’ordre du jury
- refus : liste incomplète, trop large, inconnue, en double ou sans égalité
- refus : une prestation pas encore validée, ou déjà publiée
- une décision remplace la précédente qui partage une prestation
- note corrigée : la décision est sans effet, sans erreur

</details>

<details>
<summary><code>src/main/engine/commands/artisticVote.test.ts</code> — 31 tests</summary>

- crée l’incident sans signalement : un fait, identifiants et codes seulement
- hors phrase : même incident que le signalement hors phrase
- refus, simulation comprise, sans rien écrire : programme, motif, prestation
- pas sur un incident accepté : on le rejette d’abord
- rouvrir efface les voix
- par code : le président du jury seul, qu’il note ou non
- la dernière voix d’un juge remplace la précédente
- comptent : signalement ou voix pour ; ni contre, ni abstention, ni juge muet
- la voix prime sur le signalement
- voix pour seules : acceptée au seuil, déduite une fois ; jamais avant la décision
- poste local : décompte même en regardant comme un juge ; procès-verbal : signalants seuls
- état : vote attendu pour le juge qui lit et n’a pas voté, pour lui seul
- signalements tous retirés : la déduction reste avec une voix pour, tombe sans
- plus de voix après la décision, ni sans vote ouvert ; rejeter annule le vote
- juges du jury seuls : ni inconnu, ni président qui ne note pas
- simulation : rien au journal ; choix fermé
- prestation validée : ni ouverture, ni voix ; le vote n’est plus proposé au juge
- règlement générique : motif du vote gardé au calcul, cellule d’un Kata
- rejeu : le journal seul redonne le même vote
- écriture : chacun pour son juge, par compte ou par code, Direction comprise
- bulletin : votes ouverts avec sa seule voix, vus de tout programme, retirés à la décision
- journal brut et événements joints à un conflit : sa voix seule hors du poste local
- accès révoqué : aucune voix lue, même sans bulletin au journal
- délibération : décompte au président et à la Direction seuls, jamais qui a voté quoi
- président qui note, compte Direction lié à un juge : décompte après leur propre voix
- vote clos sans leur voix : le décompte reste masqué
- Direction sans juge, président qui ne note pas : décompte sans voter
- accepter ne sert pas de sonde : voix d’abord, seuil atteint ou non ; rejeter reste permis
- le seuil ne trahit pas les voix à un compte sans décompte
- ni l’état, ni le rapport, ni le fichier de résultats ne portent une voix
- réseau : la voix est une saisie, l’ouverture reste au poste (ADR-0127, Conséquences)

</details>

<details>
<summary><code>src/main/engine/commands/barrage.test.ts</code> — 21 tests</summary>

- coupe du tour (2 ex aequo) : simulation, barrage\_pending, generateBarrage, score, coupe relancée
- tableau (3 ex aequo, égalité absolue tirée au sort), réouverture par clearScore
- ADR-0007 : BarrageGenerated et BarrageCompleted au passé en PascalCase, charges en identifiants et nombres
- relance (replace) après un retrait pendant un barrage à 3 : barrage à 2, le premier remplacé ; clos : replace refusé
- barrage ouvert devenu inutile (amendée le 2026-11-30) : relance refusée, coupe sans lui, barrage effacé de l’état et de la projection
- nouveau tirage des poules (PoolsGenerated, amendée le 2026-11-30) : barrage encore exigé gardé, devenu inutile effacé
- clôture du tour (PoolRoundClosed, amendée le 2026-11-30) : barrage devenu inutile effacé, un autre barrage se lance ensuite
- borne d’une entrée directe (mixte A, o.86.2) : préliminaire refusé avant le barrage, ordre gardé
- refus : aucun barrage en attente ; formule d’équipe ; MCP generate\_barrage
- tablettes : la poule de barrage part au serveur distant, matchs marqués, 5 touches
- sans « barrage » : épreuve rejouée comme avant (tous les ex aequo passent)
- entrée à la borne réglée « initial\_ranking » : ex aequo départagés par le rang d’entrée, sans barrage
- tableau composé par l’écran après le barrage : coupe avec l’ordre du barrage acceptée, coupe sans lui refusée (ADR-0040, même fonction et mêmes entrées)
- borne d’une entrée sans « ties », ex aequo à cheval : coupe par position, inchangée
- borne d’une entrée en barrage, 3 ex aequo : poule de barrage tous contre tous, ordre appliqué à l’entrée
- « barrage » réglé et coupe nette : ni barrage, ni refus
- match de barrage : abandon, forfait, exclusion refusés (unsupported\_format)
- mixte A : l’ordre du barrage sert au tableau principal après le préliminaire et à un nouveau tirage ; plus de réouverture
- borne calculée d’une entrée qui complète l’effectif (fill, docs/adr/0082) : barrage d’entrée reconstruit d’après le journal
- entrée fill et coupe de la même source en barrage : le barrage de coupe n’est pas pris pour un barrage d’entrée (docs/adr/0082)
- deux barrages : un seul en cours ; la borne d’entrée close reste à côté du barrage de coupe

</details>

<details>
<summary><code>src/main/engine/commands/choreography.test.ts</code> — 21 tests</summary>

- crée, liste, remplace avec la révision attendue, supprime
- refuse un document invalide à chaque écriture
- révision lue et écrite dans la même transaction (ADR-0006)
- restauration .bpclub : document invalide refusé, rien n’est écrit
- portée d’arme : les lectures ne montrent que les armes du compte
- aucune écriture au journal (ADR-0022)
- exporte puis réimporte en %s _(each)_
- exporte puis réimporte en xlsx : noms et colonnes FFE gardés, le reste perdu
- xlsx : escrime artistique seulement
- classeur illisible : invalid\_file, rien d’écrit
- position de parade : de 1 à 9
- fichier illisible : invalid\_file
- club : sauvegarde, restauration, suppression
- vocabulaire du club : révision, import CSV, sauvegarde et suppression
- hors club : vocabulaire du poste, distinct du club et absent de sa sauvegarde
- vocabulaire : aucune écriture au journal, révision lue et écrite dans la transaction
- vocabulaire : remplacement d’un club présent, document illisible refusé
- **droits**
  - export : commande en lecture, servie avec club:read seul à un compte limité à des armes
  - import de fichier : refusé à un compte limité à des armes (arme dans le contenu)
  - vocabulaire : catalogue du club, écriture refusée à un compte limité à des armes
  - portée d’arme : la discipline du document fait l’arme

</details>

<details>
<summary><code>src/main/engine/commands/club.test.ts</code> — 28 tests</summary>

- crée, relit, modifie et supprime un club
- inscrit, modifie, archive et efface un membre
- carte : retrouve le membre par son code, le code régénéré invalide l’ancien
- import en lot : créés puis doublons ignorés
- licence normalisée et unique parmi les membres actifs (ADR-0051)
- entrée hors bornes : invalid\_input ; refus du dépôt : club\_refused avec son message
- diplôme écrit et retiré par les commandes (ADR-0103)
- maîtres d’armes : ajout, archivage, suppression
- séance : préparée, ouverte, pointage, remarque, fermée
- archivage d’une séance préparée : désarchivée, elle redevient préparée
- archivage : rien au journal (ADR-0022, docs/adr/0057)
- séries, jours d’ouverture et fermeture du club
- séances multi-armes : séries et jours d’ouverture copient la liste, 5 armes au plus (ADR-0086)
- fil d’un membre filtré par arme : séance multi-armes retenue si elle couvre l’arme (ADR-0086)
- séance fermée : un combat y est refusé (club\_refused)
- combat : création, score, fin, classement et fiche du membre
- exercices : propres au club — création, import sans doublon, suppression (ADR-0085)
- séance multi-armes : arme principale, combat par arme, filtre (ADR-0086)
- matériel : fiche, série, prêt, retour, suppression
- catégories, marques, verrou et import
- sans port : état inactif, autres opérations « unavailable »
- tablettes : état, envoi du combat, liaison de la séance, libération
- synchro et sauvegardes passent par le port
- une erreur du port est rendue en club\_refused avec son message
- onClubSynced : relaie la reprise du fichier ou la sauvegarde restaurée
- **Mode Club : jamais sur le réseau (docs/adr/0022)**
  - le contrat déclare les opérations du club
  - outils MCP : exercices, matériel, séances, chorégraphies lues (docs/adr/0116, 0122)
- **erreurs du Mode Club**
  - refus du dépôt : club\_refused avec son message ; panne SQLite : erreur interne

</details>

<details>
<summary><code>src/main/engine/commands/clubCompetitionImport.test.ts</code> — 10 tests</summary>

- **getClubCompetitionImportPreview / importClubCompetition (ADR-0100)**
  - aperçu : épreuves, tireurs rapprochés, combats retenus ; rien n’est écrit
  - import : combats, palmarès, mémorisation ; ré-import du même fichier sans effet
  - membre créé avec l’import : même transaction, rien d’écrit si l’import échoue
  - cas ambigu : refusé sans choix explicite, accepté avec (ADR-0100)
  - classement du club : le coefficient enregistré pondère les combats de compétition
  - un choix vaut pour toutes les épreuves du fichier (ADR-0100)
  - opérations du contrat de l’import : aucun outil MCP (ADR-0100)
  - annulation par deleteClubCompetitionImport
  - archive chiffrée : mot de passe requis, faux, puis bon
  - fichier invalide, aucune épreuve choisie, club inconnu : refusés

</details>

<details>
<summary><code>src/main/engine/commands/clubSimulation.test.ts</code> — 6 tests</summary>

- Sabre Laser : salves simulées écrites sur les combats, lues par les statistiques (docs/adr/0056)
- écrit un club complet lisible par les statistiques
- même graine, mêmes volumes
- refuse une période sans jour d’ouverture
- refuse une période de plus de 366 jours, sans rien écrire
- n’écrit rien au journal (ADR-0022)

</details>

<details>
<summary><code>src/main/engine/commands/competitionFormula.test.ts</code> — 38 tests</summary>

- liste : fournis puis personnels, standard du contexte
- liste avec une arme sans catégorie : standard Senior en tête, pas celui des M9 (docs/adr/0033, #2684)
- enregistrer une copie, la retrouver, la supprimer ; un modèle fourni est refusé
- formule hors bornes refusée à l’entrée
- liste avec « federal » : classement de suggestTemplates, score et raisons (docs/adr/0047)
- liste avec « title » : motif cherché dans le titre (Championnat=FFE) ; sans « federal », standard en tête (docs/adr/0047, G4)
- liste sans « federal » : standard en tête, score et raisons sur chaque modèle
- un modèle personnel plus précis reste après les fournis (docs/adr/0033)
- liste avec « federal.level » (Niveau GREG, sans Domaine) : standard en tête, modèles FFE déclassés (docs/adr/0047, #2677)
- en-tête fédéral hors schéma refusé à l’entrée
- enregistrer une copie d’un modèle fédéral : personnel, sans « validation »
- appliquer un modèle fédéral : formule et origine écrites, état standard (docs/adr/0047)
- appliquer un modèle fédéral par équipes : relais, tirage et places gardés
- MCP : liste en lecture, aucun outil d’écriture des modèles
- lecture : frise, briques autorisées, état libre sans origine
- appliquer le standard : état standard ; modifier : adaptée avec l’écart
- tout ou rien : une opération refusée n’écrit rien
- modèle incompatible ou inconnu refusé
- createCompetition avec un modèle : Tournoi des rapières, arme « Autre »
- outils MCP de la formule d’une épreuve
- updateCompetitionFormula écrit formula et les réglages plats du 1er tour
- tour en vagues (docs/adr/0043) : ordre « waves », poules de 2 à 10, au-delà refusé
- arme « Autre » : tour en vagues de 2 à 10 aussi, ordre gardé dans les réglages plats
- tieBreakByVictory : posé et retiré par le contrat, lu par la formule (docs/adr/0043, F4e)
- tieBreakByVictory non booléen : refus invalid\_settings, rien d’écrit
- bornes du tour 2 refusées
- réglages plats écrits sans formula : reportés dans la formule (ADR-0036 amendée), ou formule retirée pour la structure
- modèle appliqué ou choisi à la création : formula enregistrée
- S3 : refus invalid\_settings, une remarque par ligne avec la clé de la phase
- S4 : l’effectif connu borne la somme des parts d’une scission par rang
- S6 : tour clos (closePoolRound), la qualification qui en sort est verrouillée dès la clôture
- S6 : updateCompetitionSettings ne contourne pas le verrou du tour clos
- ADR-0043 F4b : petite finale et « toutes les places » modifiables jusqu’au tirage du tableau
- S6 : après un tour joué, la phase commencée ne se retire plus
- **modèles « bpm » retirés en G0 (docs/adr/0047, « Les modèles « bpm » ne changent pas »)**
  - connus : 2 tours et poules seules des équipes relais FIE, épée, fleuret, sabre et Sabre Laser (#2370)
  - épreuve d’origine retirée : « Standard » tant que la formule est celle du modèle, « Adaptée » si elle diffère
  - jamais proposés : absents de la liste, avec ou sans contexte
  - jamais appliqués : formula\_template\_not\_found, comme pour un identifiant inconnu

</details>

<details>
<summary><code>src/main/engine/commands/competitionProgress.test.ts</code> — 6 tests</summary>

- base vide : aucune ligne
- épreuve jamais ouverte : non commencée, sans compte
- une écriture de l’état de session est relue : la phase suit (cache invalidé)
- **progressInputOf — entrée de la règle tirée de l’état projeté**
  - tableaux de groupe et consolantes de groupe lus, équipes transmises
  - pas d’état : entrée absente
  - révision inchangée : pas de nouvelle projection de l’état (cache)

</details>

<details>
<summary><code>src/main/engine/commands/competitionSetup.test.ts</code> — 14 tests</summary>

- createCompetition : défauts du moteur, réglages choisis fusionnés, clé inconnue et valeur invalide refusées
- createCompetition : réglage questExcludedKeepsPoints posé à toute création, même demandé à faux (docs/adr/0052)
- createCompetition : catégories M23 et +35 enregistrées, relues, scores par défaut (docs/adr/0050)
- createCompetition : formule v2 écrite pour toute arme, sans customFormula ; même formule, mêmes réglages (ADR-0036, 2026-11-30)
- createCompetition « Autre » avec customFormula dans le patch (défauts de l’écran) : formule v2 écrite, ancien format effacé (ADR-0036, 2026-11-30)
- createCompetition : Sabre Laser individuel et par équipes créés (score max 25)
- Sabre Laser créé avec l’ancien repli 5 / 21 (#2174 → #2205) : lu 25 / 25 (#2208)
- escrime olympique inchangée : poule à 5, 6-2 refusé, formule au-delà de 15 refusée
- updateCompetitionDetails : titre, date, lieu ; entrée stricte
- couleur de l’épreuve (#2683) : #RRGGBB normalisée à la création et à la modification, le reste refusé
- updateCompetitionSettings : fusion, serveur distant prévenu, arme figée après le tirage
- deleteCompetition : saisie distante arrêtée, épreuve supprimée
- getCompetition et listCompetitions : dates ISO, réglages, nombre de tireurs
- formule validée à chaque écriture (docs/adr/0012) ; réglage ancien hors bornes toléré

</details>

<details>
<summary><code>src/main/engine/commands/competitionState.test.ts</code> — 5 tests</summary>

- **competitionState : phase relue (docs/adr/0073)**
  - formule sans suite, dernier tour réglé : résultats ; un match ouvert : poules
  - poules retirées : plus de déduction
  - formule avec tableau : jamais déduite
  - sans les réglages de l’épreuve : pas de déduction
  - épreuve par équipes : teamPhase seule

</details>

<details>
<summary><code>src/main/engine/commands/dataFiles.test.ts</code> — 18 tests</summary>

- getCompetitionFile rend une base SQLite autonome, rouverte par openCompetitionFile
- archive chiffrée : mot de passe requis, faux, puis bon ; mot de passe trop court refusé
- toute la base chiffrée (competitionId nul) ; fichier qui n’est pas une sauvegarde : invalid\_file
- contenu qui n’est pas du base64 : invalid\_input
- getEventFile rend les épreuves de la journée, rouvertes par openCompetitionFile
- chiffré ; mot de passe court refusé ; journée inconnue
- getDayReplayFile : JSON anonymisé, sans épreuve terminée : vide
- export puis réimport : mise à jour par licence, ajout sinon ; statut jamais importé
- équipe (docs/adr/0043) : membres, niveau et marqueur HANDI suivent le tireur
- archive invalide : invalid\_file ; épreuve inconnue : competition\_not\_found
- export puis import : photo appliquée au tireur de même licence
- sauvegarde .bpclub : les chorégraphies sont validées et restaurées
- sauvegarde .bpclub rechargée ; club déjà présent : club\_exists, sauf replace
- photos du club par licence
- grille → classeur en base64, relu à l’identique
- droits : club:read pour le tableur, station:admin pour le diagnostic, jamais sur le réseau
- cellule d’un autre type ou trop de colonnes : invalid\_input
- épreuve seule et archive chiffrée sans réglages ni club ; ouverture : réglages du poste gardés, club fusionné

</details>

<details>
<summary><code>src/main/engine/commands/dayAttendance.test.ts</code> — 15 tests</summary>

- cinq épreuves, deux choisies : présent dans ces deux seulement
- pointage unique puis correction dans une épreuve : synchronisés
- épreuve ajoutée après le pointage : la fiche le reprend
- sans pointage de journée : chaque épreuve garde le sien
- retrait : historique gardé non pointé ; hors journée et journée inconnue refusés
- affectation en cours dans une épreuve retirée : refus, rien n’est écrit
- épreuve rattachée après le choix : pas ajoutée à la liste
- match de tableau à jouer dans une épreuve retirée : refus
- match à jouer du %s dans une épreuve retirée : refus _(each)_
- fiche gardée dans une épreuve retirée : ni pointée par la journée, ni source
- pointage et choix des épreuves : rien au journal (docs/adr/0112 §4)
- absent au pointage de journée : affectation manuelle acceptée, sans avertissement ; rien au journal
- pointage venu du réseau (%s) : son épreuve seulement _(each)_
- épreuve déjà retirée, arbitre réaffecté à la main : la liste reste modifiable
- correction sur le poste (%s) : remonte à la journée _(each)_

</details>

<details>
<summary><code>src/main/engine/commands/dayPlan.test.ts</code> — 24 tests</summary>

- première publication : version 1, auteur, blocs et heures des épreuves ; lue et listée
- version attendue périmée : day\_plan\_stale, rien de publié
- bloc déplacé après publication : confirmation exigée, puis version 2 et pistes appliquées
- déplacement : bloc inconnu, pistes hors salle, nombre de pistes d’une poule refusés
- piste prise : déplacement jamais refusé, décalage rendu avec sa cause
- retrait d’une épingle ; épingle d’un bloc commencé effacée à la publication
- getDayTimeline : pastilles orange / bleue au seuil dayLateMinutes, heures annoncées des blocs
- sans journal (ADR-0079 §2, §5) : déplacer, libérer, publier et donner les pistes n’écrivent aucun événement
- épingle : brouillon, onglet Salle et heure prévue des matchs changent, pas l’heure annoncée
- getDayTimeline sert l’alerte pin\_shifted du bloc décalé
- refus d’une attribution de pistes : toute la publication est annulée
- bloc commencé jamais publié : annoncé à son début réel, premier score saisi du journal
- getDayTimeline, son champ plan et getMatchSchedule lisent le plan publié sans rien écrire (ADR-0067 §2, ADR-0069 §2, ADR-0070 §2)
- poste local : auteur null ; version demandée, sinon la dernière ; null sans version
- le serveur détient le plan : cinq opérations du poste (station:admin), jamais relayées
- bloc disparu : son épingle est effacée à la publication suivante
- poule commencée : garde ses pistes ; la convocation suit la feuille, heure annoncée gardée
- aux mêmes conditions que la commande de l’épreuve : publier et déplacer seulement depuis le poste serveur (bail, #2456)
- journée supprimée : versions et blocs déplacés partent avec elle
- horaire annoncé d’une épreuve (ADR-0079 §3, §9) : null sans version, puis blocs et heures de la dernière version, sans auteur
- horaire annoncé : lecture de l’épreuve (competition:read), servie au poste client et aux comptes
- publication : le serveur distant des épreuves du plan est prévenu une fois, après l’écriture (ADR-0079 §9)
- publication : sans serveur distant (MCP, tests) ou si la notification échoue, la publication réussit
- journée inconnue : event\_day\_not\_found

</details>

<details>
<summary><code>src/main/engine/commands/daySplits.test.ts</code> — 24 tests</summary>

- §2, §3 : la journée suivante voit l’épreuve, la première reste la sienne
- §4 : une planification par date, fin = celle de la dernière journée
- §7 : refus (dates, formule, hors journée) et annulation
- §9 : heure annoncée de chaque bloc, de la version de sa journée
- §10 : la salle suit la journée du jour
- §11 : journée d’une épreuve répartie ni supprimée, ni quittée, ni désordonnée
- §5 : la fiche d’arbitre suit la date ; synchroniser d’avance n’y touche pas
- §4 : retard compté sur la dernière journée ; §9 : version de la journée du jour
- §9 : journée sans version, ses jalons sont inconnus
- ADR-0070 §2 : heures des matchs de la journée du jour, sinon la première
- §7 : un tour commencé ne change pas de journée
- §5 : repli sur le nom, et pointage repris de la journée
- §5 : même licence, nom différent
- §5 : affectation commune sur la première journée seulement
- §9 : pas « Bloquée » quand la suite est une journée ultérieure
- §11 : une panne de piste de l’épreuve vaut pour toutes ses journées
- §4 : vue Plan et pastille sur la dernière journée, première non publiée
- §9 : qualifiés attendus, pas l’effectif ; un tour de poules à venir reste signalé
- ADR-0079 §9 : le réseau suit la même réunion des journées
- §4 : reprise sans heure, la fin reste à la date de la journée suivante
- §9 : la veille, l’onglet de la journée suivante n’est pas « Bloquée » non plus
- §3 : pistes en direct, seuls les tours de la journée sont proposés
- ADR-0022 : la répartition n’écrit rien au journal
- §3 : occupation des pistes, seuls les tours de la journée

</details>

<details>
<summary><code>src/main/engine/commands/dayTimeline.test.ts</code> — 25 tests</summary>

- fin de chaque match : sa première saisie au journal ; sans saisie, épreuve écartée
- journée inconnue : event\_day\_not\_found
- épreuve à venir : horaire annoncé, fin estimée, pastille grise
- poules réglées sans suite depuis le seuil : rouge « phase finie non enchaînée »
- formule sans tableau : dernier tour réglé = terminée, pas de « suite non lancée »
- dernière activité : événement du journal plus récent que la session
- planificateur : arbitres de la journée par arme et réservations des pistes lus
- planificateur : durées de référence du poste lues
- vue Plan (docs/adr/0069) : blocs, heures des phases, charge des arbitres ; instants ISO
- vue Plan : pistes et fenêtres servies ; alerte « aucune piste » rattachée à son épreuve
- vue Plan par le contrat (getDayTimeline, outil MCP get\_day\_timeline) ; rien de planifiable
- repos entre deux tours : réglage du poste dayRestMinutes (docs/adr/0069 §4)
- état projeté relu tant que la révision n’a pas changé
- seuil et activation : réglages du poste
- saisie distante : piste libre et match chargé, depuis leur première observation
- épreuve inconnue : competition\_not\_found ; hors journée : aucune heure
- poule commencée : heures déduites du bloc du plan de getDayTimeline, au même instant
- poule sans principal : arbitre libre et rattaché proposé ; affecté, il est en match
- match de tableau en cours : cible matchId ; club et armes servis, jamais la licence
- poule dédoublée : une cible par piste ; match terminé compté, non terminé ignoré
- poule dédoublée : principal sur une piste, cible sur l’autre seulement
- consolante en cours : cible matchId
- journée avec salle : day.venueId servi
- fenêtres lues par le moteur : arbitre en pause, piste hors service
- match hors tableau racine et consolantes (classement) : aucune cible

</details>

<details>
<summary><code>src/main/engine/commands/dayUnavailability.test.ts</code> — 11 tests</summary>

- ajoute, liste et retire une fenêtre de piste ; pas d’événement au journal
- refus : journée inconnue, arbitre hors du groupe, piste hors de la salle, fin avant début, motif
- instant avec décalage horaire : ramené en UTC
- présence : arrivée et départ remplacés, pauses gardées
- arbitre ou journée supprimés : leurs fenêtres partent avec eux
- base sans clés étrangères : le dépôt supprime lui-même les fenêtres (docs/adr/0068 §2)
- clé : arbitre de l’épreuve lié à l’arbitre de journée ; vide hors journée
- fenêtre de piste, arrivée des arbitres et piste hors service retardent la fin
- arbitre « toutes armes » compté pour l’arme de l’épreuve
- affectation automatique : un arbitre pas encore arrivé n’est pas proposé
- départ avant la fin estimée de la poule : écarté ; à la main, signalé sans bloquer

</details>

<details>
<summary><code>src/main/engine/commands/devices.test.ts</code> — 10 tests</summary>

- setStripDevice : piste créée au besoin, appareil relu, retiré par null ; pilotes rechargés
- salle inconnue : venue\_not\_found ; Cyrano sans adresse refusé par le schéma
- saveVenue garde les appareils des pistes envoyées sans deviceConfig
- salle propre → salle de la journée → salle par défaut
- manualStrips par updateCompetitionSettings : pistes marquées pour cette épreuve seulement
- démarrage : port renvoyé, appareils rechargés pour l’épreuve ; déjà démarré : même port
- envoi des HELLO choisi au démarrage (ADR-0038) ; valeur inconnue refusée
- refus du pilote : device\_refused (message pour l’opérateur)
- état, routes, options, secours
- sans pilote (tests, MCP) : unavailable ; la déclaration reste possible

</details>

<details>
<summary><code>src/main/engine/commands/devicesControl.test.ts</code> — 7 tests</summary>

- grille : protocole, liaison, BAD MATCH, piste occupée, dernier envoi ; salle chargée dans les pilotes
- envoi en masse : verdict par piste, piste manuelle de l’épreuve libre, aucun journal
- « toutes » les pistes déclarées ; arme seule fusionnée ; remise à blanc ; rien à envoyer refusé
- piste inconnue du pilote au moment de l’envoi : indisponible
- setStripDevices : pistes citées seulement, libellé gardé si absent, pistes créées
- export puis import dans une autre salle ; essai à blanc ; erreurs ligne par ligne
- import de l’ancien export du panneau Cyrano

</details>

<details>
<summary><code>src/main/engine/commands/directEntries.test.ts</code> — 36 tests</summary>

- exemptés, 16 premiers des poules, préliminaire jusqu’à 32, tableau de 64 en trois blocs
- séries 2 et 1 entrées aux tours 2 et 3, en tête du serpentin
- 32 directs et 64 qualifiés par le tableau réunis en 96, placés selon la qualificative
- tour suivant : qualifiés = cible − entrées directes présentes
- tableau : entrées directes en tête, puis les meilleurs des poules jusqu’à la cible
- outils MCP générés : entries et target portés par update\_competition\_formula
- serials, count et fill : décrits par l’outil MCP, enregistrés par updateCompetitionFormula et par l’outil
- abandonLast : décrit par l’outil MCP, enregistré par updateCompetitionFormula et par l’outil, refusé au premier tour (ADR-0083)
- updateCompetitionFormula : entrées par la clé de la phase, verrou S6, équipes refusées
- score maximum et petite finale du second tableau ; effectif cible verrouillé (S6)
- figé au premier tirage, pas recalculé par un nouveau tirage, rendu par getCompetitionState
- départage au hasard du moteur ; non classés à la suite ; figé, rendu par getCompetitionState
- épreuve sans entrée directe, tous non classés : poules tirées sur l’ordre figé, réutilisé au retirage
- classés : serpentin sur le classement, ex aequo dans l’ordre figé
- premier lancement par composition : l’ordre de l’écran est figé ; un retirage redonne ses poules
- ordre de l’écran incompatible ou différent de l’ordre figé : invalid\_composition, rien d’écrit
- ex aequo à cheval sur la borne d’une plage initial : chaque tireur joue le tour 1 ou entre directement, une fois
- entrée initial ajoutée après le tirage du tour 1 : lit l’ordre figé au tour 1, stable
- épreuve sans entrée directe : mêmes poules au même hasard, entryOrder ajouté à l’état seul
- épreuve sans poules : skipPools ne fige rien, le tableau fige son ordre d’entrée
- épreuve sans poules, ex aequo et non classés : entryOrder suit la graine du tableau, un seul départage
- épreuve sans poules, tirage manuel : entryOrder = ordre d’entrée issu de la saisie
- **modèle 23.2 à pleine échelle (nationale de 96)**
  - 5 du top 64 FIE : X = 96 − 21 − 64 = 11, nationale de 96 = 21 directs + 11 + 64 du tableau
  - 20 du top 64 FIE : seuls 16 entrent, les 4 autres jouent la qualificative, X = 0
- **même forme à petite échelle (2 FIE, 2 FFE, X, tableau arrêté à 8, nationale de 20)**
  - n FIE présents = 2 : X = 20 − 4 − 8 = 8, ex aequo à la borne (rang 7, 2 places sur 6) départagés par le classement initial
  - moins de FIE que la place prévue : 0 FIE, X = 20 − 2 − 8 = 10 (les 4 premières places de FFE ne comptent pas)
  - plus de FIE que la place prévue : 5 FIE, 2 entrent ; les 3 autres jouent la qualificative
  - forfait d’une entrée directe (FIE) : X augmente d’un (9), la nationale reste à 20
  - forfait d’un FIE après la clôture du tableau qualificatif : X fixé à la coupe, un tireur de moins
  - classement final : un entrant serials et un entrant fill éliminés à la nationale, devant les éliminés du tableau qualificatif et de la qualificative
  - forfait d’un des premiers FFE : X augmente d’un aussi
  - **abandon pendant les poules de la nationale d’un tireur issu de la qualificative (abandonLast, ADR-0083)**
    - classés aux deux dernières places de la nationale (ordre d’entrée), derrière forfait et abandon des entrées directes, devant les éliminés d’avant ; FFF et XML ffe / fie suivent
    - classement du tour et qualification inchangés par le réglage : seul le classement final bouge
    - réglage posé après les retraits, épreuve terminée : classement final recalculé
    - réglage absent : classement générique (retraits de la nationale ensemble, dans l’ordre des poules)
    - réintégré avant la fin du tour : plus classé dernier

</details>

<details>
<summary><code>src/main/engine/commands/dtCalls.test.ts</code> — 6 tests</summary>

- **appels du DT par le contrat (ADR-0059)**
  - un appel levé par la tablette se relit par listDtCalls, identifiants seulement
  - onDtCalls : levé, annulé, acquitté ; filtré par épreuve
  - acquitter deux fois, ou un appel absent : rien ne change, un seul avis
  - un nouvel appel sur la même arène remplace le précédent
  - serveur d’entraînement ou sans épreuve : pas d’appel
  - acquitter n’écrit rien au journal : révision inchangée, aucune diffusion (ADR-0005)

</details>

<details>
<summary><code>src/main/engine/commands/eventDay.test.ts</code> — 5 tests</summary>

- **opérations de la journée (#1714)**
  - importe les arbitres des épreuves puis synchronise toutes les épreuves (#1872)
  - rattacher importe et synchronise la journée, détacher non
  - vue d’ensemble : statut commun et conflits
  - occupé ailleurs : vide hors journée, sinon autres épreuves seulement
  - réservation et affectation automatique : écrites par la commande (#2134)

</details>

<details>
<summary><code>src/main/engine/commands/eventDayReferees.test.ts</code> — 19 tests</summary>

- trouve la répartition complète que l’ordre des épreuves ferait manquer
- jamais le même arbitre sur deux épreuves : manque expliqué
- aperçu : rien n’est écrit
- une seule épreuve cochée : arbitre pris dans l’autre écarté
- épreuve hors de la journée : refusée
- même résultat quel que soit l’ordre des épreuves cochées
- manque : nomme l’arbitre possible retenu par l’autre épreuve
- remplacement : un arbitre gardé faute de remplaçant n’est pas posé ailleurs
- neutralité de chaque épreuve appliquée à ses poules
- assistants selon le réglage de chaque épreuve
- arbitre absent ou non lié à l’épreuve : pas candidat
- remplacement : un assistant gardé avec sa poule n’est pas posé ailleurs
- poule déjà pourvue gardée, son arbitre pas repris dans l’autre épreuve
- match verrouillé : son arbitre lui reste, et pas ailleurs
- équilibrage demandé par une seule épreuve : appliqué à l’ensemble
- arbitre pas encore arrivé (RG-A04) : écarté de la résolution commune
- poule dédoublée à moitié pourvue : ses arbitres restent réservés
- conflit de neutralité : nommé sur l’épreuve et la poule
- écriture en échec sur la seconde épreuve : rien n’est écrit sur la première

</details>

<details>
<summary><code>src/main/engine/commands/exportResultsArtistic.test.ts</code> — 6 tests</summary>

- export\_results %s : refusé, rien d’écrit _(each)_
- getResultsXml %s : refusé _(each)_
- publishResults %s : refusé, rien d’envoyé _(each)_
- le fichier de résultats artistique reste disponible
- Sabre Laser sans profil : XML écrit, servi et déposé
- une épreuve artistique voisine ne la bloque pas

</details>

<details>
<summary><code>src/main/engine/commands/exportResultsBook.test.ts</code> — 4 tests</summary>

- deux tours joués : appel et poules par tour, classement provisoire et final
- heure annoncée du plan publié : poule 1 du tour courant seulement (ADR-0079 §9, #2813)
- tour suivant jamais tiré : ni feuille d’appel ni poule en double
- refuse le filtre du classement, et sans rendu PDF

</details>

<details>
<summary><code>src/main/engine/commands/exportResultsPoolsOnly.test.ts</code> — 9 tests</summary>

- deux tours de poules : refusé avant la fin du dernier tour, puis fff et html
- formule avec tableau : poules terminées, tableau non tiré → toujours refusé
- épreuve mixte, sans rankingFilters : FFF par sexe, en-tête F, rangs depuis 1
- catégorie, niveau, HANDI : seulement s’ils sont dans rankingFilters de la formule
- lignes FFF des tireurs inchangées, rang filtré ; PDF filtré, titre suivi des critères
- refus : xml, csv, épreuve non mixte, valeur inconnue, aucun classé
- dernier tour réglé : « résultats » relue, jamais écrite ; un score effacé la ramène aux poules
- formule avec tableau : poules réglées, phase relue « poules »
- dernier match réglé par un retrait : « résultats » ; tireur réintégré : retour aux poules

</details>

<details>
<summary><code>src/main/engine/commands/exportXmlTableau.test.ts</code> — 4 tests</summary>

- statut %s : perdant « %s », adversaire « V » _(each)_
- victoire normale : V / D selon le score, sans statut spécial
- ScoreMax : le score cible de l’épreuve (10), pas le 15 par défaut
- Date et Heure : l’heure de début enregistrée du match de tableau

</details>

<details>
<summary><code>src/main/engine/commands/fencers.test.ts</code> — 7 tests</summary>

- registerFencers : inscrit, statut pointé admis, doublons signalés
- updateFencerDetails : identité seulement, champ effacé par null
- catégorie du tireur (docs/adr/0039) : inscrite, modifiée, effacée, refusée hors codes
- équipe (docs/adr/0043) : membres, niveau, HANDI ; catégorie et sexe déduits des membres
- équipe sans date de naissance : catégorie et sexe inchangés
- setFencerRankings et unregisterFencers : avant le tirage seulement
- listFencers : ordre des dossards, dates ISO

</details>

<details>
<summary><code>src/main/engine/commands/finalRankingEngine.test.ts</code> — 3 tests</summary>

- resultsData : tableau, non-qualifiés dans l’ordre des poules, exclus au bas sans rang
- exports FFF et HTML : même classement, exclus absents du FFF
- XML (GREG) : mêmes rangs, exclus sans classement

</details>

<details>
<summary><code>src/main/engine/commands/formulaLegacyRead.test.ts</code> — 4 tests</summary>

- %s : relue à l’identique, puis formule enregistrée à la 1re écriture _(each)_
- arme « Autre » d’avant, poules tirées : formule enregistrée, ancienne clé figée réécrite telle quelle
- arme « Autre » avec sa seule formule : vue v1 de getCompetitionFormula dérivée d’elle, pas le défaut
- arène Sabre Laser créée sans modèle : pas de formule construite (ADR-0044)

</details>

<details>
<summary><code>src/main/engine/commands/groupTableaux.test.ts</code> — 8 tests</summary>

- groupe exigé avec le réglage, refusé sans ; groupe inconnu
- épreuve à deux groupes jouée par les commandes, rejouée sans écart
- retirer le tableau d’un groupe laisse l’autre ; rejeu et reconstruction
- placement de l’écran admis pour un groupe, identifiants préfixés
- « toutes les places » par groupe : tableaux de classement préfixés, rejeu sans écart
- reprise : tableau tiré à la racine avant les groupes, déplacé dans le groupe de ses tireurs
- affichage : état de l’écran, résultats, vue du tableau et page publique lisent tous les tableaux
- nouveau tirage des poules : tableaux des groupes retirés

</details>

<details>
<summary><code>src/main/engine/commands/matchCards.test.ts</code> — 16 tests</summary>

- motif : escalade sur le match, groupe enregistré, MatchCardGiven sans nom
- type d’appareil : motif et groupe absents
- dryRun : rien d’écrit
- noir : tireur retiré dans la même commande ; second noir refusé sans écriture
- carton P : tableau accepté, poule refusée
- refus : motif et type ensemble ou absents, match d’une autre épreuve
- annulation par la tablette : dernier carton du tireur seulement (§ 8)
- annulation : Directoire technique, MatchCardCancelled
- aucun effet sur le score ; les cartons survivent à un rejeu
- noir avec score, tireur déjà retiré : carton et score enregistrés, retrait gardé
- match hors base (consolante, classement) : noir et cartons enregistrés (ADR-0104 § 6)
- phase supprimée : cartons des matchs de poule purgés (ADR-0104 § 6)
- poules remplacées ou tous les tireurs supprimés : cartons purgés (ADR-0104 § 6)
- barrage : noir enregistré et tireur retiré, sans score (ADR-0104 § 4, ADR-0049)
- consolante (plate, ADR-0078) : carton enregistré
- outils MCP

</details>

<details>
<summary><code>src/main/engine/commands/matchCodes.test.ts</code> — 2 tests</summary>

- list\_matches : chaque match de tableau porte son code, les poules aucun
- stables après un résultat

</details>

<details>
<summary><code>src/main/engine/commands/matchDurations.test.ts</code> — 4 tests</summary>

- sans donnée : valeurs par défaut (poule d’épée 3:30, tableau de sabre 8:00)
- réglage du DT : l’emporte, puis retiré ; changement de piste enregistré
- refuse une durée hors bornes (schéma)
- historique : épreuve sans match mesuré, épreuve inconnue refusée, réinitialisation

</details>

<details>
<summary><code>src/main/engine/commands/memberCardCheckIn.test.ts</code> — 8 tests</summary>

- **checkInByMemberCard (docs/adr/0051)**
  - QR lu → licence normalisée → tireur pointé présent
  - code seul accepté ; dryRun n’écrit rien
  - déjà présent : signalé, rien réécrit
  - refus nommés
- **listCheckInCandidates (docs/adr/0051)**
  - nom et prénom sans accents ni casse ; n’écrit rien
- **checkInByMemberCard : journal et transaction (ADR-0006, 0007, 0051)**
  - dans la transaction de runCommand ; seul événement FencerCheckedIn ; sortie sans donnée du membre
  - expectedRevision périmée : revision\_conflict, rien écrit ; commandId rejoué refusé
- **contrat (ADR-0008, 0009, 0051)**
  - droits, sortie stricte, catégories des codes

</details>

<details>
<summary><code>src/main/engine/commands/multiRound.test.ts</code> — 26 tests</summary>

- tour clos : la préparation figée du tour s’efface (docs/adr/0066)
- tour 2 : tireurs pointés, serpentin sur la place au tour 1, réglages du tour 2
- tour 2 : réparti sur le classement du tour 1, pas sur le rang relu en base
- tour 2 : tireurs non pointés écartés, poules lancées, replace refusé sans lui
- tableau après deux tours : les survivants du tour 2, sur son classement
- export XML après deux tours : un TourDePoules par tour, qualifiés du tour 1 en Q (#1957)
- scission après deux tours : poules du tour 2 tirées par le moteur, puis scission
- arbitres du tour courant : poules du tour 2
- 3e tour « cumulative » : serpentin sur le classement cumulé, pas sur le tour 2 seul
- 3e tour « previous\_round » (défaut) : serpentin sur le tour 2 seul
- cumul : classement général et entrée au tableau sur tous les tours, éliminés du tour 1 derrière
- défaut : classement du tour 2 seul (comportement actuel)
- réglage changé dans la formule, tour 2 joué : classement général recalculé (#2737)
- autre réglage de la formule : classement de la session inchangé (#2737)
- classement final (export) : éliminés des poules dans l’ordre du cumul
- rejeu (rebuildCompetitionState) : score faussé hors commande, classement cumulé recalculé
- scission par rang après un tour 2 classé par cumul : les premiers du cumul
- export XML : les entrants du tableau arrêté sont qualifiés du tour 1, éliminés compris (#1957)
- export XML : tableau arrêté clos, tour suivant pas encore tiré : écrit par le moteur (ADR-0076 décision 6)
- export XML : tableau arrêté clos, arbitres P, A et V relus dans la table (docs/adr/0084 §8)
- export XML : tableau arrêté clos d’une épreuve migrée, arbitres de la session repris par la migration 61 (docs/adr/0084 §2, §8)
- étape close : plus de préparation figée, tour suivant à préparer (docs/adr/0066)
- tour suivant tiré par le moteur sur le rang d’entrée au tableau
- plus de tableau après le tableau arrêté : les tours de poules terminent l’épreuve
- outil MCP close\_tableau\_stage : clôture du tableau arrêté ouverte à l’agent (ADR-0042)
- %s : tirage sans composition, tableau et arbitres refusés _(each)_

</details>

<details>
<summary><code>src/main/engine/commands/passivityCards.test.ts</code> — 9 tests</summary>

- rouge P (sans touche), puis noir P (t.124 d’août 2026) : rencontre décidée au score, même commandId, rejeu
- pas de carton P à 44:44 (t.124.3) : score affiché (liveScore) ou relais enregistrés
- noir P à égalité de score : meilleur classement (rang du tableau), rencontre suivante formée
- rencontre tirée jusqu’au bout : noir P accepté sans changer le résultat, ou qui décide l’égalité de poule
- Sabre Laser (relais ou arène) : unsupported\_format, rien d’écrit
- annulation : jamais l’appareil, rouge P ; noir P refusé ; rejeu
- jaune P d’avant le 2026-12-09 : lu, rejoué sans écart, hors de la suite ; carton suivant rouge P (ADR-0028 § 5 bis)
- dépôt : cartons E et cartons P de la même table lus séparément (même milliseconde)
- outil MCP give\_passivity\_card (écriture sportive)

</details>

<details>
<summary><code>src/main/engine/commands/plate.test.ts</code> — 16 tests</summary>

- pool : créée au tirage avec les 4 éliminés ; la phase Résultats l’attend
- firstRound : créée à la fin du premier tour, avec petite finale
- réintégration au premier tour : admise avant le premier match de la consolante, refusée après
- both : perdants du premier tour puis éliminés des poules
- score corrigé et annulé dans la consolante ; abandon : l’adversaire passe
- score maximum du tableau ; forfait : l’adversaire passe
- arbitre et piste d’un match de la consolante (assignMatches)
- arbitre changé sur un match de la consolante (assignReferee : tablette, MCP)
- rejeu : consolante non jouée jetée du cache, signalée puis recréée (ADR-0017 §1)
- rejeu : rebuildCompetitionState retrouve la consolante
- rejeu : consolante jouée jetée du cache, recréée avec ses scores (ADR-0017 §1)
- classement officiel, XML et .fff identiques avec et sans consolante
- forme, tableau arrêté, toutes les places, poules avant ; S6 une fois tiré
- tableau arrêté : consolante refusée sur lui et sur le tableau qui le suit
- tableau direct (sans poule) : entrants pool refusés, firstRound admis
- consolante du groupe : identifiants préfixés, entrants du groupe, classement à part

</details>

<details>
<summary><code>src/main/engine/commands/poolHeads.test.ts</code> — 8 tests</summary>

- 2 poules, 4 qualifiés : A1, B1, A2, B2, donc A1–B2 et B1–A2
- le tableau tiré garde ces 4 qualifiés, sans composition
- plus de poules que de qualifiés : la formule est refusée (S4), avec la phase en cause
- formule « têtes de poule » 4 : les 4 demi-finalistes, croisement
- mode hérité « semis » (clé de session rapieres) : même sortie, sans formule
- tableau tiré : changer la qualification du tour est refusé (invalid\_settings), le reste passe
- la formule décide ensuite
- simulation : rien n’est effacé

</details>

<details>
<summary><code>src/main/engine/commands/poolPreparation.test.ts</code> — 7 tests</summary>

- avec composition : réglages de l’écran au journal et dans l’état, tels quels
- sans composition : réglages du tirage du moteur enregistrés
- sans composition ni critères : critères par défaut du tirage enregistrés
- composition sans réglages : rien d’enregistré (réglages inconnus)
- relance : les réglages du tour sont remplacés
- poules sautées : plus de préparation figée
- **projectCompetition : PoolsGenerated sans réglages (docs/adr/0066)**
  - ancien événement rejoué sans écart : tour identique, réglages absents

</details>

<details>
<summary><code>src/main/engine/commands/poolRefereesPreparation.test.ts</code> — 15 tests</summary>

- écrits au lancement sur la poule et ses matchs, en session et en base
- relance avec la composition : les arbitres sont conservés
- arbitre non neutre : écrit et signalé dans refereeConflicts
- arbitre pas encore arrivé (docs/adr/0068) : motifs de refereeConflicts inchangés, écrit sans refus
- arbitre occupé sur une autre épreuve de la journée : écrit et signalé busy\_elsewhere (amendement)
- arbitre inconnu : referee\_not\_found, rien d’écrit
- sans plafond : trois arbitres acceptés, ordre conservé (P, A, A) (ADR-0053, 0084 §4 amendées)
- onze arbitres sur une poule : acceptés, sans plafond
- journal inchangé : PoolsGenerated ne porte pas les arbitres
- deux arbitres, le principal passe sur les matchs
- composition « referees » avec rôle ; les deux formes refusées ; doublon : referee\_already\_assigned (docs/adr/0084 §5-6)
- composition sans dryRun : invalid\_composition, rien d’écrit
- aperçu identique au résultat sur les mêmes poules lancées, sans écriture
- poule à arbitre prévu gardée (sauf replace), les autres proposées
- arbitre occupé sur une autre épreuve de la journée : écarté de l’aperçu

</details>

<details>
<summary><code>src/main/engine/commands/poolWaves.test.ts</code> — 10 tests</summary>

- le tirage suit l’ordre des vagues, launchPoolWave lance une vague, journal PoolWaveLaunched
- épreuve sans tour en vagues : commandes refusées
- vagues arrêtées : tour terminé sans les matchs non joués, puis reprises
- reconstruction : l’état des vagues est réaligné sur le journal (clé waves)
- tablettes : le moteur pousse la vague active (lancée, arrêtée, reprise, tirage)
- vagues classiques : poules de 11 à 15 tirées avec la table fixe
- un nouveau tirage remet les vagues à zéro
- ordre « waves\_classic » : table fixe des poules de 10, vagues lues sur les matchs
- poules de 2 : admises pour un tour en vagues, refusées sinon
- ancienne clé rapieres.launchedWave lue comme alias de waves ; journal mêlant anciens et nouveaux événements, sans écart

</details>

<details>
<summary><code>src/main/engine/commands/poolsByRank.test.ts</code> — 15 tests</summary>

- une poule par bloc de rangs consécutifs, meilleurs en poule 1, plus grandes en tête
- serpentin (sans réglage) : poules mêlées, pas de blocs
- séparation reçue ignorée ; préparation enregistrée : classement seul (ADR-0066)
- entrées directes en tête : la poule 1 réunit les entrants directs (ADR-0048)
- 3ᵉ tour « cumulative » : blocs pris dans le classement cumulé (ADR-0036 Q4)
- classement du tour : calcul habituel sur tous les tireurs du tour
- plus de poules que de tireurs : refusé en amont du tirage (invalid\_pool\_count)
- lu au tirage : un tour tiré ne bouge pas ; « Repréparer » applique le réglage
- après un tableau arrêté : blocs pris sur le rang d’entrée au tableau (ADR-0037 Q5)
- qualification et tableau : calcul habituel après un tour par rang
- par phase atteinte, comme d’habitude : tableau, puis éliminés du tour 1
- updateCompetitionFormula : byRank au 2ᵉ tour, null le retire ; refusé au premier tour
- outil MCP update\_competition\_formula : byRank décrit
- premier tour de la branche admis ; fille tirée en blocs sur le rang hérité
- fille : sa propre formule garde byRank au premier tour (updateCompetitionFormula)

</details>

<details>
<summary><code>src/main/engine/commands/prints.test.ts</code> — 11 tests</summary>

- un événement DocumentPrinted par impression, identifiants et empreintes seulement
- listPrints : dernière impression et dernier PDF par empreinte
- listPrints : la plus récente d’une même empreinte, avec son auteur et sa source
- rejeu : sans effet sur l’état, journal toujours complet après le premier fait
- refus : épreuve inconnue, liste vide
- expectedRevision périmée : revision\_conflict, rien écrit
- dryRun : nombre de documents rendu, rien écrit (ADR-0008)
- borne : 500 documents acceptés, 501 refusés
- sorties strictes (ADR-0008) : une clé inconnue ne traverse pas la sortie
- droits : recordPrint en competition:write, listPrints en lecture, seul listPrints exposé au MCP
- **docs/API\_CONTRACT.md (ADR-0008 : nouvelle opération documentée dans la même PR)**
  - recordPrint, listPrints et DocumentPrinted y figurent

</details>

<details>
<summary><code>src/main/engine/commands/privacy.test.ts</code> — 8 tests</summary>

- **applyRetention**
  - anonymise par défaut, supprime sur demande
  - restreint à la sélection
  - ignore une compétition ouverte, compacte la base après purge (#1882)
- **opérations RGPD du contrat**
  - enregistre et applique les réglages (noms abrégés à chaud)
  - entrées non fiables refusées par le schéma, requête tronquée à 100 caractères
  - compétition ouverte : anonymisation et effacement refusés (#1882)
  - effacement : base compactée ensuite (#1882)
  - conservation par le contrat : seuls les identifiants listés sont traités

</details>

<details>
<summary><code>src/main/engine/commands/publishResults.test.ts</code> — 16 tests</summary>

- construit le XML depuis la base et l’envoie avec les champs du formulaire
- avant les poules : les inscrits partent dans \<Tireurs\> (#2719)
- épreuve par équipes : \<Equipes\> et leurs tireurs, racine CompetitionParEquipes (#2719)
- une adresse escrime-info.com saisie comme dépôt part vers GREG, sans identifiants
- épreuve sans lieu : not\_publishable, rien n’est envoyé
- échec du serveur : publication\_failed, message pour l’opérateur
- dépose le XML à l’adresse indiquée avec les identifiants
- URL refusée %s : invalid\_url, rien n’est envoyé _(each)_
- échec réseau : publication\_failed, mot de passe masqué et jamais logué
- mot de passe trop long : invalid\_input, sans écho de la valeur
- sans port de publication (MCP, tests) : unavailable
- épreuve inconnue : competition\_not\_found
- droit du poste, pas d’outil MCP, refusé sur le réseau, pas de journal
- rend les poules écrites en base tant que l’état n’en a pas
- vide sans préparation en base, ou quand l’état a ses poules
- SM11 : tour 1 clos, tour 2 non tiré → pas les poules du tour 1 en base

</details>

<details>
<summary><code>src/main/engine/commands/questBrick.test.ts</code> — 11 tests</summary>

- Tour Quest → Tableau sans poules : formule enregistrée (zéro tour accepté), questConfig absent
- réglages du Tour Quest par la commande de formule : brique mise à jour, formule gardée
- réglage du Tour Quest écrit à plat (onglet Propriétés) : reporté dans la brique, formule gardée
- Sabre Laser d’avant (questConfig, sans formule) : Tour Quest relu, puis dans la brique à la 1re écriture
- onglet Formule des Propriétés (FormulaDraft) : Tour Quest lu dans la brique enregistrée
- réglage de structure sans rapport (tableau retiré) : formule retirée, Tour Quest gardé à la relecture
- changement d’arme (Sabre Laser → épée) : formule retirée, questConfig non écrit
- **Tour Quest par la brique (domaine)**
  - questConfigOf : brique de la formule, quelle que soit l’arme ; sans brique : rien
  - withFlatSettings : réglages du Tour Quest reportés dans la brique ; l’ajouter ou le retirer reste une structure
  - bornes du Tour Quest jugées dans la formule (qualifiés ≥ 2, combats ≥ 1)
  - questPhaseSettings : champs modifiables seulement

</details>

<details>
<summary><code>src/main/engine/commands/rapieresBricks.test.ts</code> — 6 tests</summary>

- modèle bpm/C/rapieres : tirage sans composition par niveau, vagues, tableau
- modèle bpm/C/rapieres en « toutes les places » (#2013, F4g) : vagues → tableau → classement complet, tout par le moteur
- mode spécial plus écrit : création et modification refusées
- épreuve enregistrée en mode spécial : pilotée par le moteur, niveau lu dans la session
- formule modifiée avant le tirage : le mode spécial est effacé, les briques gardées
- ordre classique réglé dans la formule, ancienne épreuve comprise (waves\_classic, F4e)

</details>

<details>
<summary><code>src/main/engine/commands/rapieresLegacyReplay.test.ts</code> — 1 test</summary>

- **rapières enregistrées : catégorie figée à la borne vétéran (#2665)**
  - année moyenne 1987,5 en 2026-2027 : SENIOR, comme avant

</details>

<details>
<summary><code>src/main/engine/commands/refereeAutoRoles.test.ts</code> — 28 tests</summary>

- écrits par le contrat et relus, affectations de poule lues par leur table
- P puis A et V selon le réglage, écrits dans la table, principal en session et en base
- jamais deux rencontres simultanées : arbitres en nombre insuffisant, rôles manquants signalés
- tour %i puis %i : finale et petite finale simultanées (#2931) _(each)_
- petite finale : assistant et vidéo selon le réglage à partir des demies (#2931)
- sans replace : matchs déjà arbitrés gardés, leurs arbitres occupés sur le tour
- dryRun : rien d’écrit ; tour inconnu : match\_not\_found
- contrat : round exigé avec tableauRound, et seulement avec lui
- réglage assistant.pools : P et A par poule, quatre arbitres distincts
- sans réglage : principaux seulement
- maxRefereesPerPool ignoré ; maxRefereesPerMatch ≥ 2 : assistant dans tout le tableau, jamais écrit
- replace : un match sans principal trouvé perd ses anciens arbitres ; chaque arbitre sur un quart au plus
- sans replace : un match qui a déjà son principal n’est pas complété d’un assistant
- arbitre occupé sur une autre épreuve de la journée, ou absent : dans aucun rôle
- tableaux des groupes : le tour de chaque groupe, un seul créneau
- un principal et un assistant par piste, écrits avec leur piste
- onze arbitres acceptés, dans l’ordre : P puis dix A
- poule : le principal du match verrouillé devient celui de la poule, tenu nulle part ailleurs
- poule : les arbitres d’un second match verrouillé restent les siens
- poule : A du match verrouillé gardé, y compris hérité de sa poule
- poule : même arbitre verrouillé sur deux poules, principal des deux
- poule : arbitre verrouillé non pointé, gardé pour sa poule seulement
- replace : une poule terminée garde son arbitre
- manques : créneaux sans principal en identifiants
- tableau : match verrouillé gardé, ses arbitres occupés sur le tour
- tableau : A et V du match verrouillé gardés et occupés sur le tour
- tableau : consolations et consolante du même tour affectées
- composition et lockedMatchIds : refusés ensemble (les poules provisoires n’ont pas de match)

</details>

<details>
<summary><code>src/main/engine/commands/refereeFencing.test.ts</code> — 9 tests</summary>

- plan (contrat) : alerte tireur commun et alerte arbitre qui tire, nom court
- listRefereeAbsences : créneau de poule de l’arbitre, 20 min avant, motif fencing
- affectation automatique : l’arbitre qui tire n’est pas proposé ; à la main : signalé
- écarté aussi par sa présence (pas encore arrivé) : motif « présence », pas « tire en »
- sans licence ni date de naissance : pas de lien (homonyme gardé)
- à la main sur un match : même avertissement
- tireur retiré ou épreuve par équipes : pas considéré
- motif fencing : servi en lecture, refusé à l’écriture (addDayUnavailability)
- battu au tableau, tour pas encore clos : plus d’alerte de tableau (docs/adr/0071 §2)

</details>

<details>
<summary><code>src/main/engine/commands/refereeRoles.test.ts</code> — 9 tests</summary>

- assignMatches : poule P + A, match de tableau P + A + V ; relus après rechargement
- assignReferee : rôle A et V, déplacement, vidéo déjà posée refusée, poule sans V
- un arbitre jamais deux rôles sur une rencontre : refus, rien d’écrit
- match de poule : affectation propre, puis null le ramène aux arbitres de sa poule
- nouveau tableau tiré : les arbitres de l’ancien ne restent pas en base
- matches\[\].refereeId (compatibilité) : remplace le principal, garde A et V
- sur chaque piste son P puis ses A, relus après rechargement ; chaque match a ceux de sa piste ; XML (ADR-0084 §1, §8 amendés)
- referees \[P s0, A s0, P s1, A s1\] relus par piste ; un arbitre sur deux pistes refusé
- rôles enregistrés dans l’ordre P, A, V ; match de poule hérité de sa poule

</details>

<details>
<summary><code>src/main/engine/commands/refereeing.test.ts</code> — 7 tests</summary>

- fusionne côté moteur sans toucher aux autres réglages de l’épreuve
- dryRun : rien d’écrit
- neutralité de nation lue dans les réglages : arbitre français écarté
- par le contrat : sortie validée, outil MCP « assign\_referees »
- arbitre non neutre accepté et signalé ; null retire l’arbitre
- arbitre d’un match (#2151) : ce match seulement, en session et en base
- poule ou arbitre inconnus : erreurs codées

</details>

<details>
<summary><code>src/main/engine/commands/referees.test.ts</code> — 4 tests</summary>

- registerReferees : non pointés, doublons signalés ; listReferees
- updateRefereeDetails, setRefereeAvailability, unregisterReferee
- addRefereeComment (#2159) : commentaire relu par listRefereeComments, arbitre exigé
- unregisterReferee : refusé pour l’arbitre d’un match en cours

</details>

<details>
<summary><code>src/main/engine/commands/remote.test.ts</code> — 35 tests</summary>

- **cycle de vie du serveur**
  - démarre, rend l’adresse, puis arrête (commandes asynchrones, sans journal)
  - refuse un double démarrage et un port pris, avec le port en donnée
  - arrêt d’un serveur absent : remote\_not\_running
  - rechargement : serveur absent refusé, port hors bornes refusé par le schéma
  - empreinte du certificat et diagnostic du pare-feu
  - sans port du poste (MCP, tests) : unavailable
- **session et pistes**
  - session : démarrage, lecture, nombre de pistes, arrêt
  - serveur sans session : getRemoteSession rend null
  - pistes et rencontres d’équipe
  - signature d’un match : piste absente refusée
  - vague active : mémorisée par le port, même serveur arrêté
- **synchro d’affichage : l’écran pousse son état, aucun fait écrit**
  - chaque poussée appelle la méthode du serveur, sans toucher au journal
  - fin ou remise à zéro d’un match, serveur absent : rien à prévenir
  - un score hors bornes est refusé par le schéma
- **mots de passe, inscription, pointage, espace formateurs**
  - mot de passe de piste : trop court → weak\_password, piste inconnue → remote\_refused
  - configureCheckin et configureTrainerSpace : ouverture et mot de passe, ensemble ou séparés
  - serveur absent : toutes ces opérations refusent par remote\_not\_running
- **thèmes, kiosque, fond d’écran**
  - thème de l’épreuve, d’une piste et d’un type d’écran
  - inversion rouge/vert d’un seul écran, sans journal
  - un thème invalide est refusé par le schéma
  - kiosque et fond d’écran
- **note d’organisation et avis**
  - setOrgNote et clearOrgNote : serveur prévenu, avis publié à l’écran
  - une note aux champs inconnus est refusée
  - onRemoteActivity : filtre par épreuve, livre les avis sans épreuve à tous
  - onRemoteClients relaie la liste des clients du serveur émetteur
- **clients connectés**
  - serveur arrêté : aucun client
  - liste, commandes, nom, identification, mode kiosque
  - une commande inconnue est refusée par le schéma
  - commande sur un serveur arrêté : remote\_not\_running
- **réglages valables pour tous les serveurs**
  - webhook poussé à chaque serveur actif
  - test du webhook : succès, URL refusée, échec du service
  - logo et synthèse vocale : validés puis confiés au port
- **accès multi-points et message au webhook (ADR-0101, ADR-0102)**
  - setRemoteMultiAccess relayé au serveur, sans journal
  - sendRemoteWebhookMessage passe par le port, sans serveur ni base
- **setRemoteClientSwapped : documentation du contrat (ADR-0008)**
  - docs/API\_CONTRACT.md liste l’opération

</details>

<details>
<summary><code>src/main/engine/commands/replay.test.ts</code> — 9 tests</summary>

- épreuve complète : appel, poules, abandon, annulation, retrait et réintégration, tableau
- « toutes les places » : tableaux de classement à identifiants déterministes
- tours multiples : tour clos archivé, éliminés, tour 2
- écart détecté : score modifié hors commande, tableau retiré hors journal
- journal sans tirage : incomplet, seuls les statuts sont comparés
- état conforme : rien à faire
- score de poule et statut modifiés hors commande : dryRun puis réparation
- décision du tableau effacée hors commande : vainqueur rendu, tableau propagé
- écart de structure : rendu, non corrigé

</details>

<details>
<summary><code>src/main/engine/commands/replayFormats.test.ts</code> — 4 tests</summary>

- tableaux séparés, deux groupes : poules, tableau de chaque groupe, retrait, sans écart
- épreuve séparée : groupe extrait, tableau joué dans chaque épreuve, sans écart
- relais FIE : poule, retrait et réintégration, remplaçant, tableau jusqu’à la finale, sans écart
- arène Sabre Laser : calendrier de 8 équipes, tableau jusqu’à la finale, sans écart

</details>

<details>
<summary><code>src/main/engine/commands/reports.test.ts</code> — 4 tests</summary>

- getCompetitionStats : matchs de poule, durée moyenne, palmarès
- listScoreAudit : historique des scores de l’épreuve
- listRefereeComments : tous, ou ceux d’un arbitre
- getTableauSignatures : signatures des matchs demandés

</details>

<details>
<summary><code>src/main/engine/commands/rulesProfiles.test.ts</code> — 15 tests</summary>

- duplique un officiel ou une copie : personnalisé, nouvel identifiant, règles gardées
- liste : officiels puis personnalisés, sans document ; la table n’a que les personnalisés
- règlement non notable : scorable false, consultable, exportable, jamais posé (§ 6)
- la bibliothèque n’apparaît pas dans listArtisticProfiles (competition:read)
- A10 : chaque enregistrement augmente revision sous le même identifiant
- révision lue et écrite dans la même transaction (ADR-0006)
- écrire un officiel ou un profil publié : refusé par le moteur
- mise à jour refusée : copie déclarée officielle, règle non confirmée retirée, document invalide
- supprime ; identifiant inconnu : rules\_profile\_not\_found, lecture nulle
- exporte en contenu, sans chemin, et relit : nouvel identifiant, rien d’écrasé
- import d’un officiel exporté : personnalisé, l’officiel ne change pas
- import refusé : invalid\_file, rien n’est écrit
- pas de journal ; les écrans sont prévenus de chaque écriture
- **contrat (§ 6)**
  - sept opérations, droit station:admin seul, sans outil MCP
  - réseau : jamais hors --server ; en --server, au seul rôle admin

</details>

<details>
<summary><code>src/main/engine/commands/season.test.ts</code> — 2 tests</summary>

- includeInSeason : classement calculé par le moteur, reversement sans doublon
- excludeFromSeason et resetSeason

</details>

<details>
<summary><code>src/main/engine/commands/settings.test.ts</code> — 8 tests</summary>

- valeurs par défaut, validation, reprise douce des valeurs localStorage
- dossiers de l’agent : chemins absolus seulement
- la salle par défaut fournit ses pistes à la journée, au club et à resolveSetting
- une seule salle par défaut
- pistes des journées et clubs → salle par défaut
- aucune piste déclarée : aucune salle créée
- **fichiers écrits par l’agent**
  - dossier hors périmètre refusé, lien vers l’extérieur compris
  - pas d’écrasement sans accord ; remplacement atomique

</details>

<details>
<summary><code>src/main/engine/commands/signatures.test.ts</code> — 16 tests</summary>

- matchs terminés exigés, puis feuille verrouillée une fois signée par tous
- tireur hors poule, image non PNG : refus
- match de poule refusé, match inconnu refusé
- efface les signatures de la poule : feuille de nouveau signable
- feuille sans signature : pool\_not\_signed
- poule en session seule : signée, donc remise à zéro (même recherche que signPoolSheet)
- poule inconnue : pool\_not\_found
- pas d’outil MCP (choix 4 de l’ADR)
- hors journal : la révision de l’épreuve ne bouge pas
- publie l’avis pool:signatures\_reset avec la poule
- verrou : après remise à zéro et nouvelle signature complète, la feuille se reverrouille
- expectedRevision périmée : revision\_conflict, rien d’effacé
- droit : gestion de l’épreuve (groupe OU de competition:\*), pas le score
- tableau tiré : refus bracket\_exists, signatures conservées
- docs/API\_CONTRACT.md liste l’opération
- remise à zéro : aucun avis de feuille mise à jour sur le canal de l’écran (pas de pool\_signature\_updated, ADR-0072)

</details>

<details>
<summary><code>src/main/engine/commands/simulation.test.ts</code> — 5 tests</summary>

- remplace touches, cartons et durée ; null efface ; rien au journal
- match absent : found faux ; épreuve inconnue ou entrée invalide refusées
- remplace touches, sorties et chrono d’un bloc ; les cartons du match restent (ADR-0104)
- match pas en base : found faux, rien d’écrit
- enregistre les salves du match, puis les efface quand elles sont absentes

</details>

<details>
<summary><code>src/main/engine/commands/splitCompetition.test.ts</code> — 20 tests</summary>

- outil MCP split\_competition, droit competition:rename (ADR-0054 amendé, validé le 2026-12-15)
- qualification du tour appliquée : les non-qualifiés restent classés dans l’origine
- par rang : une fille par branche, tireurs copiés, journaux, historique, rejeu
- écart d’historique réparé par la reconstruction (projection du journal)
- par sexe, branche « poules puis tableau » : appel, tireurs pointés, rang d’entrée
- par catégorie : catégorie de la fille quand la branche n’en a qu’une
- par catégorie : plusieurs catégories dans la branche → la plus jeune (V3 + V4 → V3)
- split\_value\_missing : tireur sans catégorie ; la simulation le liste sans refuser
- refus : sans scission, poules non terminées, branche manuelle inconnue
- échec au milieu : tout est annulé (ni fille, ni tireurs, ni marque, ni journal)
- clôture sans nouveau tour, puis restants répartis par rang d’entrée au tableau
- manuelle : affectations de l’écran, classement d’entrée dans la simulation
- compétition couplée (toutes les branches restent) : refus, tableaux séparés
- ancienne compétition couplée (réglage seul, sans formule) : refus
- une branche restée, l’autre partie : formule refusée (pas de mélange)
- par sexe, toutes les branches partent : deux filles, aucun groupe extrait par sexe
- qualifiés du deuxième tour dans l’ordre de son classement
- la fille tire selon le mode de sa branche : graine, aperçu rejouable, journal, rang d’entrée
- barrage ouvert devenu inutile effacé par la scission, barrage encore exigé gardé (docs/adr/0049, amendée le 2026-11-30)
- fille de scission : reprend le réglage questExcludedKeepsPoints de l’origine (docs/adr/0052)

</details>

<details>
<summary><code>src/main/engine/commands/splitOff.test.ts</code> — 8 tests</summary>

- crée l’épreuve séparée en une commande, journalise les deux faits, rejoue sans écart
- après l’extraction : le groupe n’a plus de tableau ici, l’épreuve séparée tire le sien
- refus : sans tableaux séparés, groupe inconnu, déjà extrait, tableau tiré ; dryRun
- échec au milieu : tout est annulé (ni épreuve, ni tireurs, ni marque, ni journal)
- rebuildCompetitionState : marque et classement importé rendus d’après le journal
- outil MCP split\_off\_group (écriture)
- barrage ouvert devenu inutile effacé par l’extraction, barrage encore exigé gardé (docs/adr/0049, amendée le 2026-11-30)
- épreuve extraite : reprend le réglage questExcludedKeepsPoints de l’origine (docs/adr/0052)

</details>

<details>
<summary><code>src/main/engine/commands/splitPool.test.ts</code> — 14 tests</summary>

- composition « strips » : ordre en créneaux, piste de chaque match en session et en base
- journal : PoolsGenerated porte « strips », rejoué à l’identique
- refus : plus de ⌊n ÷ 2⌋ pistes, pistes en double, plus de 4 pistes
- composition « refereeIds » : un arbitre par piste, au plus le nombre de pistes (ADR-0053 amendée)
- tour en vagues : poule dédoublée refusée au tirage (docs/adr/0074 §1)
- tirage du moteur : pistes par poule de la formule, consécutives, poule après poule
- les matchs suivent leur série ; un autre nombre est refusé (« Repréparer »)
- arbitres : un par piste, dans l’ordre des pistes ; plus que de pistes refusé
- piste exigée ; arbitre de sa série ; même arbitre sur deux pistes refusé ; pas de trou
- deux arbitres distincts, chacun sur sa piste
- aperçu de la préparation (composition « strips », dryRun) : N créneaux, identique au résultat après le lancement (ADR-0053)
- neutralité sur tous les tireurs de la poule, pas seulement ceux d’une piste
- un seul arbitre : la première piste, avertissement pour l’autre
- occupation des pistes 4 et 5 ; chaque arbitre sur sa piste

</details>

<details>
<summary><code>src/main/engine/commands/sport.test.ts</code> — 36 tests</summary>

- poules → arbitres → scores → tableau → classement final → exports
- régénérer des poules jouées exige replace
- correction d’un match de tableau refusée si le tour suivant est joué
- formats non pris en charge : erreur explicite
- pas assez de tireurs pointés
- 3 tireurs pointés : poule unique de 3 (#2666)
- 2 qualifiés : tableau de 2, finale directe, classement final (#2666)
- abandon en poule : statut du tireur, ses autres matchs perdus, écarté du tableau
- Sabre Laser : score max 25 par défaut en poule et au tableau, réglable (#2208)
- tableau terminé : phase Résultats
- deux saisies du même match (docs/adr/0029) : la dernière l’emporte, le journal garde les deux
- journal de l’épreuve (#1980) : scores, poule terminée, tableau, auteur et source
- révision : une sauvegarde de l’écran sur un état périmé est refusée
- export : dossier hors périmètre refusé, pas d’écrasement par défaut
- tours multiples : score du tour courant, tour terminé figé
- rapières : score de poule admis
- équipes : refusé
- toutes les places : barrages, tableaux de classement, classement complet
- projection du moteur avec la révision du journal ; null avant ouverture
- composition telle quelle, journal PoolsGenerated, bornes de taille conservées
- tour 2 : historique gardé ; rapières admises, vagues remises à zéro
- composition invalide ou épreuve par équipes : refus, rien d’écrit
- tireur en retard : un match contre chacun, poule rouverte, PoolFencerAdded
- qualifiés et éliminés, tour archivé avec son appel, tour 2 tiré par composition
- « toutes les places » : placement tel quel, TableauGenerated, jouable jusqu’au bout
- « toutes les places » sans placement (#2013, F4g) : tableau de l’écran, classement complet
- placement invalide ou tableaux séparés sans groupe : refus
- sans correction : refusée ; avec motif : tableau gardé, journal des scores et du journal
- tableau à refaire : retiré avec la correction ; statut spécial refusé
- poule : match remis à jouer, classement recalculé, ScoreCleared
- tableau : match rouvert tant que le tour suivant n’est pas joué ; poules figées
- poule : piste et arbitres (principal propagé aux matchs) ; match de tableau : piste et arbitre
- adjustRanking : ordre du DT, classements de poule alignés, RankingAdjusted
- skipPools puis tableau ; clearTableau retire le tableau
- **validation des scores de poule (identique à l’écran)**
  - score max, égalité, vainqueur contraire
  - statut spécial au perdant, priorité marquée

</details>

<details>
<summary><code>src/main/engine/commands/station.test.ts</code> — 55 tests</summary>

- lit les valeurs par défaut, modifie puis relit
- feuilles de match : matchs déjà saisis exclus par défaut, réglage du poste (#2493)
- mode expert de l’éditeur de formule : éteint par défaut, préférence du poste (ADR-0041)
- mode développeur (#2378) : éteint par défaut, préférence du poste, valeur invalide refusée
- pastille rouge de l’onglet Salle (#2706) : allumée, 10 min par défaut, seuil 1–120
- repos entre deux tours de la vue Plan (#1958, docs/adr/0069 §4) : 10 min par défaut, 0–60
- animation de la salve (Club / Entraînement) : activée par défaut, éteinte, valeur invalide refusée
- refuse une clé inconnue ou les dossiers de l’agent (schéma), une valeur invalide (dépôt)
- résout le nombre de pistes : journée, sinon salle par défaut
- reprise des réglages localStorage : « missing » ne remplace pas, « write » écrit
- dossiers de l’agent : défauts du poste, retrait
- getServerDiskUsage : volume du dossier de données, avertissement à 80 % (ADR-0095 § 10)
- installServerUpdate : le compte auteur (identifiant seulement) est transmis au moteur (ADR-0096 § 5)
- restoreServerBackup : nom, compte et SESSION de l’appelant transmis au moteur (ADR-0106 § 3 et 6)
- dossier de sauvegarde : lu, puis remis au défaut (#2134)
- setBackupDir (docs/adr/0030) : dossier existant enregistré ; absent ou relatif refusé
- setBackupDir : dossier en lecture seule refusé
- dossier propre d’une épreuve : réglage du poste, lu, fixé, retiré (docs/adr/0030)
- dossier propre d’une épreuve : refus dir\_not\_found, competition\_not\_found
- le champ settings.backupDir sort de updateCompetitionSettings (schéma)
- addAgentFolder (docs/adr/0030) : dossier existant ajouté une fois ; absent refusé
- onStationSettingsChanged : relaie les changements de paramètres, pas les autres
- crée, renomme, désigne par défaut et supprime
- refus du dépôt rendus en station\_refused, message gardé
- enregistre, remplace par identifiant, supprime
- deux sauvegardes concurrentes ne s’écrasent pas ; thème invalide refusé
- sans port du poste : unavailable
- crée, modifie, rattache des épreuves, supprime
- arbitres de la journée : inscription, armes, vue d’ensemble, report dans les épreuves
- occupation des pistes : une entrée par piste de la salle, toutes libres au départ
- pistes en temps réel : tableau sans serveur ouvert, réservation, affectation automatique
- retrouve une personne par nom ou licence, exporte ses données
- anonymise : la personne n’est plus retrouvée, l’autre reste
- efface ; une épreuve ouverte ou servie refuse l’anonymisation et l’effacement
- réglages : enregistrés dans le dossier du poste, assainis
- conservation : candidats échus, application aux seuls identifiants listés
- sans port du poste : réglages indisponibles, droits des personnes fonctionnent
- état, réglages, jeton, journal : par le port du serveur
- bibliothèque : vide, puis enregistrée dans logos.json sans doublon d’id
- logo qui n’est pas une image, ou plus de 20 logos : invalid\_input
- logo actif : ancien logo.dat repris en base une fois, puis supprimé
- désactivée par défaut, activée puis désactivée
- entrée invalide : invalid\_input ; hors poste : unavailable
- système par défaut, manuel normalisé et enregistré, essai par le port
- adresse invalide ou avec identifiants : station\_refused, réglage inchangé
- contenu JSON en base64, nom horodaté, liste blanche de champs
- **assistant de premier démarrage (docs/adr/0099 § 8)**
  - état initial : à faire, plages proposées ; « plus tard » (aucun appel) ne marque rien
  - plage publique refusée, plage qui exclut le navigateur refusée, saisie invalide refusée
  - plage valide : écrite, assistant terminé, journal sans secret
  - sans plage : termine l’assistant et garde le repli
  - n'écrit ni rôle ni mot de passe, ni journal de sécurité ; journal ordinaire sans secret (§§ 6, 7)
  - sans adresse d’appelant (hors réseau) : plage refusée
- **contrat du poste**
  - 108 opérations (dont 7 des règlements artistiques, docs/adr/0125, 2 de la journée, docs/adr/0112, 1 d’affectation commune, docs/adr/0114, 4 du mode Client-Serveur, 6 du poste client et 5 du plan publié, ADR-0079, et 2 d’épreuve sur plusieurs journées, docs/adr/0119), chacune avec son gestionnaire ; comptes et rôles : station:manage\_accounts, tous avec un gestionnaire
- **listPlaceSuggestions (docs/adr/0026)**
  - texte nettoyé transmis au port, langue par défaut fr
  - texte trop court : refus du contrat ; poste sans service : indisponible

</details>

<details>
<summary><code>src/main/engine/commands/stationAccounts.test.ts</code> — 6 tests</summary>

- créer, lister, modifier, supprimer : jamais le mot de passe, rien au journal
- refus du moteur : login\_taken, weak\_password, account\_not\_found, rôle hors contrat
- sans port du poste (MCP, tests) : unavailable
- rôles, attributions et refus : rien au journal de l’épreuve (ADR-0054 § 7)
- état et réglages par le port \`ctx.station.server\`, rien au journal
- entrée hors contrat refusée ; sans port du poste : unavailable

</details>

<details>
<summary><code>src/main/engine/commands/stationAccountsRoles.test.ts</code> — 27 tests</summary>

- **rôles personnalisés (ADR-0054 § 2)**
  - créer, lister, modifier, supprimer ; stockés avec les comptes
  - listRoles : les 8 rôles système et leurs permissions, en lecture (matrice de l’écran)
  - une écriture de compte conserve les rôles du fichier
  - refus : permission du poste, inconnue, nom pris, rôle porté
  - listPermissions : catalogue, accordable ou non
- **comptes : rôles, portées, attributions**
  - liste de rôles : permissions du rôle personnalisé, portée du compte
  - attribution : datée, signée, remplacée par la suivante ; refus de portée et de permission du poste
- **anti-escalade à l’écriture (ADR-0054 § 2)**
  - rôle personnalisé : seulement des permissions détenues
  - création de compte : rôle et portée inclus dans les siens
  - modifier, supprimer, changer le mot de passe : jamais un compte plus puissant
  - attribution : permission détenue sur la portée, pas au-delà
  - attribution faite par un compte du réseau : \`by\` = identifiant de l'appelant, \`at\` daté
  - rôle personnalisé avec un rôle système : les portées demandées sont conservées
  - ligne \`changed\` : permission et portée de l’attribution demandée
  - portée sans effet pour les rôles : refusée à l’écriture (ADR-0054 § 3)
  - compte initial et mot de passe initial consignés (ADR-0054 § 8)
  - mise à jour : le moteur impose aussi l’arène à un compte arbitre (ADR-0029)
  - appelant inconnu : refus
- **journal de sécurité (ADR-0054 § 8)**
  - changements consignés, sans nom ni identifiant de connexion ; lecture par listStationAudit
  - sans journal : indisponible
- **anti-escalade : mises à jour et rôles partagés (ADR-0054 § 2)**
  - la gestion des baux ne se transmet pas : dayDirector ni attribué ni géré sans les baux (ADR-0029)
  - les portées hors épreuve d’un compte restent contrôlées quand on change ses épreuves
  - modifier un rôle ne l’étend pas à des comptes plus larges que le gestionnaire
  - les rôles système ne se modifient ni ne se suppriment
  - refus de l’anti-escalade consignés au journal de sécurité, sans nom
  - refus consigné avec la permission et la portée demandées (ADR-0054 § 8)
- **compte admin du mode --server sur un poste de bureau (ADR-0060)**
  - le poste local le voit et peut le gérer ; un compte du réseau ne le voit pas

</details>

<details>
<summary><code>src/main/engine/commands/stationDefaultRole.test.ts</code> — 15 tests</summary>

- **defaultAccountRole (ADR-0096 § 2)**
  - valeur initiale : assistant
  - un rôle système autre que admin est accepté, et lu ensuite
  - admin refusé, valeur inchangée
  - rôle inconnu refusé ; rôle personnalisé sans droit du poste accepté
  - droit station:manage\_accounts pour lire et régler
  - rôle personnalisé portant un droit du poste : refusé
  - refus du réglage : une ligne au journal de sécurité (ADR-0054 § 8)
  - seul le magasin des comptes écrit station-accounts.json (aucun contournement par réglage ou import)
  - rôle par défaut supprimé ou devenu puissant : relu comme assistant
  - station:admin et remote:admin ne vont jamais dans un rôle personnalisé
  - la commande des réglages du poste ne porte pas la clé : pas de contournement des règles du rôle par défaut
  - changement écrit au journal ordinaire (logger), identifiant seulement
  - ne crée aucun compte et ne change aucun compte existant
- **rôles système : preuves exigées (ADR-0096 § 6)**
  - referee : ni gestion des comptes, ni droits du poste
  - checkIn : ne saisit aucun score

</details>

<details>
<summary><code>src/main/engine/commands/strips.test.ts</code> — 13 tests</summary>

- plan par défaut sans ligne ; épreuve inconnue refusée
- setStripStart : écrit, journalise, signale ; même valeur : rien
- setStripAvailability : panne puis remise en service, journal et rejeu sans écart
- rejeu : un plan changé hors commande est un écart
- eventDayId : la panne vaut pour toutes les épreuves de la journée, un commandId
- journée : une runCommand par épreuve, journal:appended pour chacune, commandId repris
- journée : rejouer le même commandId ne réécrit rien (command\_already\_applied)
- journée : une épreuve en échec au milieu → aucune écriture, aucun événement
- journée : expectedRevision refusé (une révision par épreuve)
- refus : journée inconnue, ni ou les deux identifiants, piste hors bornes
- outils MCP : lecture du plan, écriture par la même commande
- serveur distant : reçoit le plan relu après la commande (écran ou MCP)
- suppression de l’épreuve et archive .bpm : parcours générique de competition\_id

</details>

<details>
<summary><code>src/main/engine/commands/tableauDraw.test.ts</code> — 13 tests</summary>

- paires : graine tirée, emplacements par paire, seedA/seedB = rang d’entrée, état et journal
- paires bornées (ADR-0045 amendée) : drawHeads placés, paires jusqu’à drawUpTo, strict au-delà
- bornes sans tirage par paires : formule refusée (invalid\_settings)
- aperçu puis tirage avec la graine de l’aperçu : même tableau ; même graine, même tirage
- graine hors bornes refusée par le contrat
- refus de la composition de l’écran : mode autre que strict (invalid\_composition)
- strict sans formule : tableau identique au placement strict (épreuve existante)
- clearTableau efface le tirage ; un nouveau tirage tire une nouvelle graine
- tableaux séparés : tirage rangé avec le tableau du groupe
- journal : un tirage différent de l’état est un écart (tableau\_draw)
- S6 : draw verrouillé une fois le tableau tiré
- skipPools range par rang puis par nom ; fencerIds ne sert qu’à choisir
- strict compris : ex aequo et non classés tirés avec la graine ; composition refusée

</details>

<details>
<summary><code>src/main/engine/commands/tableauManualDraw.test.ts</code> — 5 tests</summary>

- par paires : aperçu avec blocs, manualOrder appliqué, journal et état manual sans graine, projection
- refus invalid\_draw : sortie de paire, oubli, doublon, avec seed ; rien d’écrit
- refus invalid\_draw : manualOrder avec une composition de l’écran (strict après poules) ; rien d’écrit
- tableau au rang d’entrée : ex aequo et non classés rangés par le DT, mentions gardées
- Rejouer avec cette graine : même tirage ; matchs joués : bracket\_has\_scores sans replace

</details>

<details>
<summary><code>src/main/engine/commands/tableauPlacesUpTo.test.ts</code> — 3 tests</summary>

- 32 tireurs, places jusqu’à 8 : tableau 5-8 seul, classement complet par tour puis rang d’entrée
- sans borne : tous les tableaux de classement (épreuve existante rejouée à l’identique)
- S6 : placesUpTo verrouillé une fois le tableau tiré ; refus invalid\_settings des valeurs

</details>

<details>
<summary><code>src/main/engine/commands/tableauSkeleton.test.ts</code> — 16 tests</summary>

- 34 pointés, 80 % qualifiés : 27 (26 à 29), 32 sûr, 5 exempts, 11 matchs
- taille figée quand l’effectif tombe ; relancer la remplace ; suppression
- rejeu : la demande perdue de l’état est reprise du journal
- rejeu de la suppression : le squelette revenu dans l’état est retiré
- effectif qui dépasse la taille figée : taille gardée, taille attendue signalée
- plusieurs tours enchaînés : 34, puis 80 %, puis 50 %
- ex aequo départagés : pas de marge haute
- dernier tour clos : effectif réel du classement, min = max
- refus : entrées directes, effectif cible, vainqueurs de poule, sans élimination
- non pointés exclus de l’estimation
- dernière poule close : effectif réel ; poule en cours : fourchette
- demandé avant les poules : le journal reste complet (ADR-0017)
- refus : tableaux séparés réglés ou prévus par la formule
- arme « Autre » sans formule enregistrée : la qualification ancienne est appliquée
- tableau construit : le squelette n’est plus servi, la création est refusée
- refus : équipes, aucun pointé, tableaux séparés

</details>

<details>
<summary><code>src/main/engine/commands/tableauStage.test.ts</code> — 5 tests</summary>

- demies jouées : finalistes au tour suivant par rang d’entrée, demi-finalistes éliminés
- refus : demie non jouée, ou formule sans tableau arrêté
- tours après l’arrêt : score refusé, écran comme tablettes (ADR-0037)
- pilotage hors écran (MCP) : plusieurs tours de poules plus refusés (ADR-0042)
- publication du moteur (GREG / FTP) : restants, éliminés du tableau, puis des poules

</details>

<details>
<summary><code>src/main/engine/commands/teamAllPlaces.test.ts</code> — 10 tests</summary>

- 8 équipes : tableau 5-8 créé à la fin des quarts, identifiants -c5, journal et projection
- placesUpTo 4 : petite finale seule, perdants des quarts 5e à 8e, rangs distincts par place d’entrée (FIE o.98.3)
- 5 équipes (exempts) : une seule perdante des quarts, exempte dans son tableau, 5e
- réouverture d’un quart : demi-finale et tableau 5-8 retirés ; refusée si une rencontre de classement est jouée
- rencontre de classement : remplaçant et cartons par les mêmes commandes, rejeu sans écart
- sans « toutes les places » : ni tableau de classement ni champ \`table\` (épreuve existante)
- replace + seed : même tirage refait, tableau, classement, relais et cartons du tableau effacés, poules intactes, rejeu sans écart ; sans replace : bracket\_has\_scores
- équipe retirée (%s) sur une rencontre du tableau : replace refusé (team\_withdrawn), dryRun compris, rien n’est effacé _(each)_
- équipe retirée en poule seulement : replace accepté, tableau refait
- allPlaces et placesUpTo acceptés ; stopAt refusé ; placesUpTo figé une fois le tableau tiré

</details>

<details>
<summary><code>src/main/engine/commands/teamCards.test.ts</code> — 14 tests</summary>

- jaune puis rouge (t.165), palier + 1 seulement avec le rouge (t.41.1), état, rejeu
- entrée : exactement un de reason/type ; motif hors arme, relais inconnu, type d’appareil
- carton après le END du dernier relais : accepté tant que la rencontre suivante n’a pas commencé
- armes olympiques : tireur exclu, rencontre perdue, équipe exclue sous le même commandId
- Sabre Laser : noir individuel, tireur retiré seulement (Livret 2 VIII.7, XII « A venir »)
- withdrawTeam (o.99.7.a) : rencontre perdue, équipe retirée ; tableau : rencontre suivante créée
- escalade E, noir accepté, équipe hors rencontre, annulation, rejeu
- motif (#2184) : escalade late\_designation, type choisi null ; ancien événement sans motif
- carton E hors arène refusé ; withdrawTeam en arène refusé
- annulation d’un rouge : escalade recalculée, palier de nouveau strict
- épreuve antérieure : cartons en table sans événement, pas de faux écart
- give\_team\_card, give\_relay\_card, cancel\_\*, withdraw\_team (écriture sportive)
- relais : dernier carton du tireur seulement, pas après la fin de la rencontre
- carton E : la tablette annule le dernier de l’équipe seulement

</details>

<details>
<summary><code>src/main/engine/commands/teamEntry.test.ts</code> — 7 tests</summary>

- individuelle par défaut ; équipes de 2 avec libellés ; retour à l’individuelle
- entrée %j refusée _(each)_
- répartition du tour : serpentin par défaut, « par niveau » réglable, valeur inconnue refusée
- aucun par défaut ; critères réglables, vides ou null : retirés
- critères %j refusés _(each)_
- « par niveau » : équipes de même niveau regroupées, les plus faibles dans la 1re poule
- serpentin (défaut) : niveaux mélangés, tirage inchangé

</details>

<details>
<summary><code>src/main/engine/commands/teamRelayCount.test.ts</code> — 4 tests</summary>

- contrat : relayCount admis à 2 titulaires ; refusé à 3 titulaires en fleuret (o.99.3)
- poule : 2 relais A1–B1 puis A2–B2, palier 2, cible 4 ; saisie relais par relais
- tableau : 2 relais à 3 touches, cible 6 ; rencontre terminée au dernier relais
- règle par défaut inchangée : sans relayCount, titulaires² relais (4 à 2 titulaires)

</details>

<details>
<summary><code>src/main/engine/commands/teamRelays.test.ts</code> — 14 tests</summary>

- 9 relais : score de chaque relais, cumul calculé, vainqueur, journal, rejeu sans écart
- refus : ordre des relais, relais terminé, palier, rencontre inconnue ; égalité en poule admise
- épreuve individuelle refusée ; recordScore et generateTableau nomment la commande d’équipe
- réouverture du dernier relais : score gardé, rencontre en cours, nouvel enregistrement
- remplaçant : relais non terminés du tireur sortant ; un seul par équipe et par rencontre
- le remplaçant sort, le tireur remplacé revient à sa place, une fois ; journal et rejeu
- retour : seul le tireur remplacé revient (invalid\_composition sinon)
- remplacement définitif : journal porte final, retour refusé
- final facultatif, faux par défaut : absent du journal
- placement, demi-finales, finale créée après les deux demi-finales, rejeu sans écart
- remplacement du tableau tant qu’aucun relais n’est joué ; refus : titulaires manquants
- 5 équipes sans poules : exemptés, rencontre du 2e tour formée d’emblée
- relais écrit hors moteur (version antérieure) sur une rencontre du journal : écart rendu
- outils MCP des relais et du tableau d’équipes (écriture sportive)

</details>

<details>
<summary><code>src/main/engine/commands/teams.test.ts</code> — 9 tests</summary>

- inscrit, compose et supprime sans journal
- refus : épreuve individuelle, équipe inconnue, tireur d’une autre épreuve ou d’une autre équipe
- relais FIE : poule unique, rencontres et relais déterministes, journal, rejeu sans écart
- composition figée après le tirage ; nouveau tirage par « replace » tant qu’aucun relais n’est joué
- arène Sabre Laser : calendrier figé de 8 équipes, plafond 5 ; refus hors 8 ou 12
- refus : titulaires manquants, moins de 2 équipes, épreuve individuelle ; generatePools nomme la commande d’équipe
- écarts : relais retiré ou rencontre hors journal signalés
- outil MCP generate\_team\_pools (écriture sportive)
- rencontres de l’ancien écran (UUID) lues dans le bloc « teams », journal incomplet sans écart

</details>

<details>
<summary><code>src/main/engine/commands/teamsFederalImport.test.ts</code> — 4 tests</summary>

- rang d’entrée : somme des classements des titulaires du fichier ; équipe incomplète au nom
- sans formule d’équipe : poule unique tous contre tous dans l’ordre des noms, rejeu identique
- formule « individuelle » enregistrée (sans general.teamMatch) : même poule unique
- formule d’équipe : 2 poules de 4 en serpentin au rang d’entrée importé, tableau, rejeu

</details>

<details>
<summary><code>src/main/engine/commands/teamsFormula.test.ts</code> — 67 tests</summary>

- registerTeam : rang facultatif, rendu par la commande et le bloc « teams »
- updateTeam : nom, club, rang (null le retire), sans journal ; refus après le tirage
- outil MCP update\_team (inscription)
- noir P à égalité de score en poule : rang d’entrée (rang saisi), pas le nom
- noir P en poule sans rang saisi : somme des classements des titulaires
- formule d’équipe : poules de la taille du tour, serpentin au rang d’entrée, journal, rejeu
- generateTeamPools et generateTeamTableau lisent leurs phases par phaseSettings (ADR-0036)
- formule « individuelle » enregistrée (sans general.teamMatch) : poule unique par nom, à l’identique
- poolCount : nombre de poules demandé (formule d’équipe) ; trop de poules refusé ; sans formule d’équipe, poule unique gardée
- tableau seul : pas de poules (no\_pools) ; tableau placé au rang d’entrée
- qualification du tour vers le tableau : nombre, coupe à la barre (ADR-0040)
- formule avec tour de poules : tableau refusé avant le tirage des poules
- relais créés avec la règle de leur phase ; rencontre figée si la formule change
- épée à 3 titulaires : palier par phase, ordre FIE dans chaque phase
- ordre FIE imposé à 3 titulaires en épée, fleuret, sabre : rotation refusée (invalid\_team\_match)
- tableau sans poule tiré : composition et inscription figées (ADR-0024 amendée, ADR-0044)
- remplaçants contrôlés par le moteur à l’inscription (assignTeamFencer)
- remplaçants contrôlés au remplacement (substituteTeamFencer) : règle de la phase
- perdants des demi-finales en petite finale ; rouvrir une demi-finale la retire
- épreuve sans formule d’équipe : même résultat que l’écran (computeTeamFinalRanking)
- formule d’équipe : petite finale, puis équipes éliminées à l’issue des poules
- updateCompetitionFormula : règle de rencontre posée depuis les réglages, réglages plats écrits
- refus : brique non admise (team\_brick\_unsupported), effectif d’équipes (S3)
- arène Sabre Laser : formule d’un modèle fixe, non modifiable (unsupported\_format)
- arène Sabre Laser : un réglage de structure ne retire pas la formule figée (ADR-0036 amendée, ADR-0044)
- épreuve individuelle : teamMatch (général et de phase) retiré à l’écriture, aucun réglage d’équipe dérivé
- épreuve devenue individuelle : règle de rencontre retirée de la formule enregistrée
- pose general.teamMatch depuis les réglages ; garde celle de la formule écrite
- rotation à 3 titulaires en épée refusée (invalid\_team\_match), rien d’écrit
- brique Tour Quest refusée pour une épreuve par équipes (team\_brick\_unsupported)
- formule valide acceptée ; effectif d’équipes jugé (S3) comme par updateCompetitionFormula
- réglage de structure (poolRounds, hasDirectElimination) : refusé, la formule d’équipe reste
- réglage reporté : formule gardée avec sa règle de rencontre, jugée par les contrôles d’équipe
- remarque déjà présente dans la formule enregistrée : un autre réglage plat reste écrit
- changement d’arme avant le tirage : la formule d’équipe est retirée (ADR-0044, ADR-0036)
- formule « individuelle » à 2 tours qui deviendrait formule d’équipe au report : contrôles d’équipe, refus
- formule sans règle de rencontre (épreuve existante) : un réglage plat reporté pose la règle (ADR-0044)
- formule sans règle de rencontre (épreuve existante) : réglage de structure écrit, formule relue
- poules d’équipes tirées : type d’épreuve, formule à la carte, classement d’entrée, désinscription refusés
- tableau d’équipes tiré sans poule : arme figée
- formule d’équipe palier 4, 3 titulaires : cible 36 ; score\_above\_max au-delà
- relais FIE : formule enregistrée avec general.teamMatch, tirée par la formule
- formule créée jugée par les contrôles d’équipe : 2 tours de poules refusés ; modèles « équipes » sans 2 tours ni poules seules
- arène Sabre Laser, épreuve individuelle : pas de règle de rencontre posée
- choix du 2e remplaçant ; non-remplaçant refusé ; un seul remplaçant par rencontre ; rejeu
- sans inFencerId : le premier remplaçant (comme avant)
- qualification qui coupe : classement d’entrée coupé avant le tirage, tableau tiré ensuite
- tableau sans poule : rang d’entrée, avant et après le tirage
- tableau sans poule : à égalité, le noir P donne la rencontre à la meilleure tête de série, pas au nom
- coupe après les poules : équipe coupée après le tableau, petite finale
- tableau seul : classement du tableau placé au rang d’entrée
- tableau d’équipes tiré : petite finale figée au tirage (updateCompetitionFormula refusé)
- tableau d’équipes tiré : petite finale figée aussi par updateCompetitionSettings (réglage plat, settings.formula)
- poules d’équipes tirées : une écriture plate qui retire le tour est refusée (formule à la carte figée, S6)
- poules d’équipes tirées : le tour de poules ne se retire plus
- poules jouées et tableau tiré : la qualification du tour ne change plus
- tableau sans poule par paires : graine, emplacements par paire, ordre d’entrée gardé, journal et état
- tableau sans poule par paires borné : drawHeads placés (o.102.1), paires ensuite
- tirage manuel : manualOrder appliqué, journal et état manual sans graine, projection sans écart
- tirage manuel refusé : sortie de paire, oubli, avec une graine (invalid\_draw)
- règle ffe (RS FFE 9.2.1) : total des trois meilleurs numéros, remplaçants compris ; ex aequo tirés avec la graine
- règle entered (FIE) : pas de rang calculé, équipes sans rang saisi tirées au sort
- règle ffe aux poules : serpentin au total FFE ; ex aequo tirés par le hasard injecté (sans hasard : au nom)
- règle ffe, generateTeamPools : équipes à total et meilleur numéro égaux placées au serpentin par le hasard injecté (ADR-0044)
- sans poule : rang effectif égal et sans rang tirés au sort avec la graine, pas au nom
- après des poules, strict : placement au classement de poule, inchangé
- S6 : draw du tableau d’équipes verrouillé une fois tiré

</details>

<details>
<summary><code>src/main/engine/commands/ties.test.ts</code> — 15 tests</summary>

- tableau, réglage absent : tous les ex aequo passent ; la simulation les signale
- tableau : « ties » de la commande prime ; départage au rang d’entrée, quota tenu
- tirage non strict (ADR-0045) : même coupe, mêmes ex aequo à la barre, mêmes qualifiés
- tableau : réglage de la formule « initial\_ranking » appliqué sans champ
- tour de poules : simulation, réglage de la formule, « ties » qui prime, PoolRoundClosed
- « barrage » : barrage\_pending tant que le barrage n’est pas joué (docs/adr/0049), rien d’écrit
- scission par rang : simulation, réglage de la branche, « ties » qui prime, GroupSplitOff
- scission : « barrage » en attente (barrage\_pending), aucune fille créée
- scission par rang avec barrage joué : l’ordre du barrage fait la coupe (docs/adr/0049)
- 2e tour : rang d’entrée = place au tour précédent, pas le classement initial
- scission après deux tours : rang d’entrée = place au tour précédent
- classement final du tableau : coupe figée par le tableau tiré, pas par la formule
- « draw » (F1c) : tirage au sort par le moteur au moment de la coupe, figé par l’événement
- « draw » : tableau et scission tirés au sort par le moteur, quota tenu
- MCP : même champ « ties » sur les outils de coupe (ADR-0008)

</details>

<details>
<summary><code>src/main/engine/commands/training.test.ts</code> — 16 tests</summary>

- **serveur d’entraînement**
  - démarre, rend l’adresse, puis arrête
  - refuse un double démarrage (training\_already\_started)
  - refus du port rendu sous son code, port hors bornes refusé par le schéma
  - arrêt d’un serveur absent : training\_not\_started
  - hors du poste Electron (pas de port) : unavailable
- **session**
  - démarre la session avec les règles libres, puis l’arrête
  - accepte la clé bodyZones (#2559) et la transmet au serveur
  - refus du serveur (session déjà active) : remote\_refused, message gardé
  - entrées bornées : pistes, arme et règles inconnues refusées
  - session, arènes et historique du serveur démarré
- **serveur arrêté**
  - historique, arènes et session vides (comme l’ancien canal)
  - session, thème et démo refusés : training\_not\_started
- **thème et démo**
  - applique le thème %s _(each)_
  - refuse un thème inconnu ou personnalisé (invalid\_theme), avant l’état du serveur
  - ouvre les écrans de démo et rend leur nombre
- **onTrainingActivity**
  - relaie le match fini jusqu’à la désinscription

</details>

<details>
<summary><code>src/main/engine/commands/withdrawal.test.ts</code> — 9 tests</summary>

- à l’appel : forfait DNS, journal, puis réintégration
- en poules : matchs non disputés perdus, simulation sans écriture, réintégration
- instantané écrit par l’écran d’avant le lot N (même format) : relu par reinstateFencer
- au tableau : exclusion sur carton noir, l’adversaire passe ; réintégration bornée
- adversaire pas encore connu au tableau : match\_not\_ready
- recordScore avec statut du perdant : ScoreRecorded et FencerWithdrawn sous une commande
- recordScore : exclusion sur carton noir, motif black\_card
- tireur inconnu : refus
- épreuve par équipes (docs/adr/0024, §3) : statut et motif, journal sans match, pas d’instantané

</details>

<details>
<summary><code>src/main/eventLoopMonitor.test.ts</code> — 3 tests</summary>

- **EventLoopMonitor (#1154)**
  - snapshot vide avant toute mesure
  - détecte un blocage synchrone et se remet à zéro
  - start/stop idempotents

</details>

<details>
<summary><code>src/main/federalFiles.test.ts</code> — 3 tests</summary>

- **unpackFederalFiles**
  - décode chaque fichier du .zip avec son propre encodage
  - accepte des fichiers isolés et ignore les extensions inconnues
  - refuse un fichier texte trop volumineux

</details>

<details>
<summary><code>src/main/ipc/dbHandlers.test.ts</code> — 1 test</summary>

- **bus d’événements db (#1298)**
  - emitCompetitionEvent publie sur le bus du contrat, plus sur un canal IPC (ADR-0010)

</details>

<details>
<summary><code>src/main/ipc/fileHandlers.test.ts</code> — 6 tests</summary>

- **registerFileHandlers (#1341)**
  - enregistre les canaux file:\* et dialog:\*
  - refuse d’écrire un chemin non autorisé par une boîte de dialogue (#1146)
  - écrit des octets (fichier de données rendu par le contrat, ADR-0021) ou du texte
  - dialog:openFile texte : fichier lu en texte par le main, chemin autorisé en lecture (ADR-0021)
  - dialog:openFile binaire : octets bruts, option retirée du dialogue natif
  - dialog:pickDirectory (docs/adr/0030) : chemin rendu, null si annulé, rien d’autre

</details>

<details>
<summary><code>src/main/ipc/ipcChannelAllowlist.test.ts</code> — 3 tests</summary>

- **liste autorisée des canaux IPC (#2432, ADR-0030)**
  - refuse un canal inconnu même si un autre disparaît (nombre inchangé)
  - accepte les canaux de la liste, enregistrés plusieurs fois ou non
  - src/main : chaque canal est dans la liste, et la liste ne garde aucun canal retiré

</details>

<details>
<summary><code>src/main/ipc/privacyHandlers.test.ts</code> — 1 test</summary>

- **RGPD côté main**
  - archive chiffrée du menu : nom et contenu base64 envoyés à l’écran, aucun canal ipcMain

</details>

<details>
<summary><code>src/main/ipc/validation.test.ts</code> — 2 tests</summary>

- **validation IPC (#1774)**
  - validateUUID accepte un UUID, refuse le reste
  - validateMatchData exige numéro et score max positifs

</details>

<details>
<summary><code>src/main/ipc/windowPrintHandlers.test.ts</code> — 5 tests</summary>

- **rendu PDF isolé (#1880)**
  - seuls le HTML temporaire et les data: URL sont chargés
- **registerWindowPrintHandlers (#1341)**
  - enregistre les canaux fenêtre / impression / shell
  - shell:openExternal : https uniquement
  - file:printHtmlToPDF : refuse un chemin non choisi par une boîte de dialogue (ADR-0021, #2432)
  - sans fenêtre : setSize et print sont sans effet

</details>

<details>
<summary><code>src/main/mainWindow.detached.test.ts</code> — 15 tests</summary>

- **createMainWindow : fenêtres de compétition détachées (ADR-0061)**
  - autorise la page de l’application sur une épreuve, avec le même préload
  - refuse toute autre fenêtre : page sans épreuve, identifiant invalide, autre origine
  - la fenêtre détachée n’ouvre aucune fenêtre à son tour
  - navigation hors de l’application bloquée dans la fenêtre détachée
  - CSP stricte pour la fenêtre détachée, comme pour la principale
  - fermer la fenêtre principale ferme les fenêtres détachées, sans confirmation
  - onglet Salle d’une journée (ADR-0067) : autorisé, place mémorisée sous day:\<id\>
  - plantage de la page principale (rechargée) : fenêtres détachées fermées
  - fermeture : écran, position, taille et agrandissement mémorisés pour l’épreuve
  - détacher de nouveau : la fenêtre reprend sa place, agrandie
  - second écran débranché : fenêtre centrée sur l’écran de la fenêtre principale
  - deuxième fenêtre au même endroit : décalée
  - plein écran : mémorisé à la fermeture, rendu au détachement suivant
  - places mémorisées : aucune fenêtre détachée rouverte au démarrage
  - épreuve sans place mémorisée : taille par défaut

</details>

<details>
<summary><code>src/main/mainWindowRef.test.ts</code> — 2 tests</summary>

- **mainWindowRef**
  - renvoie null par défaut puis la fenêtre définie
  - renvoie null si la fenêtre est détruite

</details>

<details>
<summary><code>src/main/mcp/mcpClubContractTools.test.ts</code> — 6 tests</summary>

- ajout puis lecture, sans la facture
- prêts : le nom de l’emprunteur, ni licence ni date de naissance ni photo
- inventaire verrouillé : écriture refusée
- **outils MCP du lot 2 (#2689)**
  - verrou d’inventaire et imports : aucun outil
  - suppressions signalées destructives
  - fichiers intégrés retirés des résultats, le reste intact

</details>

<details>
<summary><code>src/main/mcp/mcpClubSessionTools.test.ts</code> — 3 tests</summary>

- **séances du club par l’agent**
  - série, archivage, annulation ; aucune remarque par tireur
  - fiche et chorégraphies lisibles ; aucune écriture de chorégraphie
  - chorégraphie lue sans licence

</details>

<details>
<summary><code>src/main/mcp/mcpClubTools.test.ts</code> — 11 tests</summary>

- sont déclarés en lecture et en écriture
- liste les clubs et refuse un club inconnu
- crée une séance ouverte, puis la prépare si planned est vrai
- valide la date, l’arme et les pistes à la création
- dryRun décrit sans écrire
- ouvre une séance préparée, puis refuse de la rouvrir sans la fermer
- ferme une séance, annule ses combats en cours et la délie du serveur d’entraînement
- pointe et dépointe les membres ; refuse un membre d’un autre club
- met à jour le bilan et les notes ; refuse une mise à jour vide
- refuse les écritures quand l’écriture n’est pas autorisée
- liste les séances avec filtres de période et de statut

</details>

<details>
<summary><code>src/main/mcp/mcpCompetitionTools.test.ts</code> — 8 tests</summary>

- update\_competition\_details : modifie l’épreuve, prévient l’écran, rien au journal
- tireurs : identité par l’agent, auteur « agent » ; lecture de l’état et des statistiques
- arbitres : pointage, commentaire du formateur relu
- erreur métier rendue à l’agent avec son code
- **assistant de premier démarrage du serveur (docs/adr/0099 § 6)**
  - aucun outil MCP pour getFirstSetup ni completeFirstSetup
- **outils MCP du lot 1 (#2689)**
  - commandes en écriture, requêtes en lecture
  - désinscriptions signalées destructives à l’agent
  - opérations écartées : aucun outil

</details>

<details>
<summary><code>src/main/mcp/mcpController.test.ts</code> — 2 tests</summary>

- **contrôleur MCP**
  - désactivé par défaut ; --mcp l’active sans toucher aux réglages enregistrés
  - jeton illisible : serveur non démarré, erreur token\_unreadable, puis régénération

</details>

<details>
<summary><code>src/main/mcp/mcpCoverage.test.ts</code> — 3 tests</summary>

- **couverture MCP du contrat (#2689)**
  - opération sans outil : exclusion motivée ou reste à traiter
  - listes à jour : ni opération disparue, ni opération pourvue d’un outil, ni doublon
  - opération couverte : l’outil écrit à la main existe

</details>

<details>
<summary><code>src/main/mcp/mcpDoc.test.ts</code> — 2 tests</summary>

- **docs/MCP.md**
  - chaque outil : titre, description, schéma objet, nom unique
  - référence des outils générée depuis les schémas (npm run docs:mcp)

</details>

<details>
<summary><code>src/main/mcp/mcpDomain.test.ts</code> — 1 test</summary>

- **writeDomain : horaire annoncé republié (docs/adr/0079 §9)**
  - prévient le serveur actif de chaque épreuve du plan, ignore les autres

</details>

<details>
<summary><code>src/main/mcp/mcpEventDayTools.test.ts</code> — 5 tests</summary>

- **journée préparée par l’agent**
  - journée, arbitre, pointage et réservation ; aucune licence rendue
  - suppressions et pilotage en direct sans outil
  - les écritures qui remplacent sont marquées destructives
  - refus : journée inconnue sans écriture partielle, nom vide, date libre
  - rattacher une épreuve garde licence et club de sa fiche

</details>

<details>
<summary><code>src/main/mcp/mcpExtraTools.test.ts</code> — 21 tests</summary>

- sans écriture : outils de lecture seulement, écritures refusées
- noms d’outils uniques, outils destructifs annotés
- poules → scores → tableau → classement final → export, écran prévenu
- régénérer des poules jouées exige replace
- contrôle et résultat sans écriture ni notification
- import hors des dossiers accessibles refusé, sans révéler si le fichier existe
- import\_referees : épreuve (gestion des arbitres activée) puis rejoué sans doublon
- import\_referees : journée avec armes, reportés dans les épreuves de ces armes
- start / stop\_remote\_server passent par le serveur distant de l’application
- assign\_referees : pas d’arbitre du club d’un tireur, poule signalée sans arbitre (ADR-0014)
- arènes du serveur distant sans écran : poules, sinon pistes de la salle, sinon 1
- delete\_competition : titre exact exigé
- salle par défaut → pistes ; réglages sans secret ni dossiers de l’agent
- classeur Excel et cotcot lus comme à l’écran
- TXT séparé par des espaces lu comme à l’écran ; fichier sans tireur signalé
- import\_day : un fichier manquant fait échouer l’import sans rien écrire
- manifeste de import\_day, chemins relatifs au manifeste, rejouable
- get\_match\_durations : références par défaut (poule d’épée 3:30, tableau de sabre 8:00)
- server\_status : fin estimée de la phase si une séance est ouverte, sinon null
- **salles : pilotes des appareils relus, comme à l’écran (ADR-0022, ADR-0023)**
  - upsert\_venue et set\_default\_venue
- **accès du jury : jamais ouvert par l’agent (ADR-0022)**
  - configure\_artistic\_jury\_access ne rend aucun code

</details>

<details>
<summary><code>src/main/mcp/mcpRemoteControl.test.ts</code> — 2 tests</summary>

- **serveur distant par le contrat**
  - démarre avec l’interface et le HTTPS du poste
  - arrête ; non démarré : false ; panne : remonte

</details>

<details>
<summary><code>src/main/mcp/mcpServer.test.ts</code> — 10 tests</summary>

- **handleMcpMessage**
  - initialize : version négociée, capacité outils
  - notification : pas de réponse
  - tools/list : outils en lecture uniquement
  - tools/call : données sans date de naissance ni licence
  - tools/call : argument manquant ou compétition inconnue → isError
  - méthode ou outil inconnu → erreur JSON-RPC
- **sécurité**
  - jeton comparé exactement
  - Host / Origin limités à la boucle locale
- **McpServer (HTTP réel)**
  - 401 sans jeton, 200 avec, 403 hors boucle locale
  - lots JSON-RPC : 20 messages au plus, traités l’un après l’autre

</details>

<details>
<summary><code>src/main/mcp/mcpSettings.test.ts</code> — 4 tests</summary>

- **mcpSettings (#1880)**
  - désactivé par défaut, port validé
  - jeton chiffré, stable, renouvelable
- **jeton illisible (#1880)**
  - autre trousseau : jamais remplacé en silence, régénération explicite
  - fichier corrompu : erreur, pas de nouveau jeton

</details>

<details>
<summary><code>src/main/mcp/mcpStripStatusTools.test.ts</code> — 5 tests</summary>

- **pistes et écrans lus par l’agent**
  - arènes : ni mot de passe, ni motif, ni licence, ni naissance, ni photo
  - écrans connectés : ni adresse IP ni navigateur
  - appareils : état lu, adresses des appareils lisibles
  - serveur d’entraînement : refusé
  - aucune écriture sur le serveur distant ni sur les appareils

</details>

<details>
<summary><code>src/main/mcp/mcpWriteTools.test.ts</code> — 6 tests</summary>

- **outils d’écriture MCP**
  - écriture non autorisée : outil refusé et absent de tools/list
  - create\_competition : dryRun sans écriture, puis création avec réglages par défaut
  - create\_competition : Sabre Laser et arme « Autre » acceptés, templateId transmis (docs/adr/0033)
  - check\_in : pointe par id ou dossard, laisse les abandons
  - import\_fencers : doublons ignorés, dryRun, chemin et extension contrôlés
- **import\_day (#1880)**
  - crée la journée et ses épreuves, puis ne duplique rien au second passage

</details>

<details>
<summary><code>src/main/mcp/plugin.test.ts</code> — 4 tests</summary>

- **plugin bpm-escrime**
  - manifestes : plugin, marketplace, serveur MCP local à jeton
  - userConfig : jeton sensible, repli sur les variables d'environnement (#1947)
  - commandes : description en en-tête
  - outils cités dans la skill et les commandes : tous publiés

</details>

<details>
<summary><code>src/main/mdns/lanAnnouncer.test.ts</code> — 6 tests</summary>

- **annonce mDNS du poste serveur (docs/adr/0029, lot 6)**
  - un service par serveur en marche, retiré à l’arrêt ; machine, port, protocole seulement
  - découverte : adresse IPv4, protocole annoncé, doublons fusionnés
  - multicast indisponible : ni annonce ni découverte, sans exception
  - vrai mDNS sur cette machine : un poste annoncé est trouvé
- **serveur annoncé (docs/adr/0029)**
  - mode Client-Serveur en marche seulement, sur le port écouté
- **écran du poste client : CSP fermée au réseau (docs/adr/0029, lot 4)**
  - index.html : ni connexion ni ressource hors de l’application

</details>

<details>
<summary><code>src/main/menu.test.ts</code> — 7 tests</summary>

- **createMenu (#1341)**
  - construit un menu avec plusieurs sections
  - Ctrl+S force la sauvegarde et notifie le renderer
  - échec de sauvegarde : signale autosave:failed
  - aucun raccourci en double dans le menu (Ctrl+Maj+I)
  - Phase suivante : Ctrl+→ affiché, laissé à l’écran (pas de double saut)
  - Affichage : « Chorégraphies », sans épreuve ni club (ADR-0123)
  - Compétition : pas d’entrée « Ajouter un arbitre » (jamais branchée sur l’écran)

</details>

<details>
<summary><code>src/main/menuActions.test.ts</code> — 7 tests</summary>

- **createMenuActions (#1341)**
  - handleExport relaie le format au renderer
  - showAbout prévient le renderer
  - « Enregistrer sous » exporte la compétition courante, nom de fichier assaini
  - « Enregistrer sous » propose le dossier de sauvegarde de l’épreuve, sinon celui du poste (ADR-0030)
  - sans compétition courante : export global, nom daté
  - poste client : épreuve du serveur → indication, ni export ni base locale (#2725)
  - poste client sans épreuve affichée : base locale enregistrée, comme un poste seul

</details>

<details>
<summary><code>src/main/opp2/driver.test.ts</code> — 12 tests</summary>

- **pilote OPP2 (#1960)**
  - démarrage : BPM - Escrime annoncé (retenu), appareil en ligne via apparatus/connection
  - état, score, chrono, lampes, cartons P, médical → état complet
  - doublon QoS 1 écarté ; redémarrage (seq plus petit, ts plus récent) accepté
  - END + état E : une seule fin proposée ; NEXT / PREV ; piste inconnue relevée
  - affichage : software/fencers, match, score, clock ; Id attendus dans l’état ; ACK / NAK
  - cartons P repris : software/uw2f (ordinal 0, 2 ou 4, comme le DISP Cyrano), absent sans carton P
  - jaune P reçu (p\_card 1, t.124 de décembre 2025) : pas un carton, tracé (ADR-0028 § 5 bis)
  - créneau : software/record retenu, épreuve du dernier affichage ; wantsRecord
  - inversion gaucher par l’arbitre : apparatus/fencers échange les Id
  - reprise après coupure : états retenus relus au démarrage
- **plusieurs protocoles (#1960)**
  - créneau : seul le pilote OPP2 le demande
  - chaque piste routée vers son pilote ; Id tronqué selon le protocole de la piste

</details>

<details>
<summary><code>src/main/opp2/e2e.test.ts</code> — 6 tests</summary>

- **OPP2 bout en bout : broker MQTT réel, appareil simulé (#1960)**
  - affichage reçu par l’appareil : tireurs (Id complets), arme, poule et match
  - software/record : créneau de la poule, sans résultat ni match actif
  - assaut et touches : l’arène suit l’appareil
  - END valide → ACK, match terminé ; NEXT → match suivant
  - END à égalité sans priorité → NAK, match non terminé
  - coupure : hors ligne (dernière volonté) ; retour : état repris des messages retenus

</details>

<details>
<summary><code>src/main/opp2/e2eTeam.test.ts</code> — 10 tests</summary>

- relais 1 à 3 : END → ACK, relais enregistré par le moteur (source opp2), relais suivant affiché
- PREV avant le début du relais 4 : relais 3 rouvert par reopenRelay, puis réenregistré
- END au-delà du palier du relais : NAK, rien d’enregistré
- relais 4 à 9 : rencontre terminée par le moteur, journal rejoué sans écart
- relais 9 terminé à 45-45 sans priorité : NAK, rien d’enregistré
- priorité à droite : ACK, rencontre décidée pour l’équipe A (source opp2), rejeu sans écart
- END au palier + 1 sans rouge : NAK, rien d’enregistré
- rouge de l’appareil → giveRelayCard (opp2), END au palier + 1 → ACK (t.41.1)
- cartons en base après redémarrage (#2182) : arène rouverte, rejeu sans écart
- noir P de l’appareil (p\_card 4) avec la fin du relais : ACK, rencontre décidée (C4)

</details>

<details>
<summary><code>src/main/opp2/mqttBroker.test.ts</code> — 5 tests</summary>

- **broker MQTT intégré (#1960)**
  - messages retenus livrés à l’abonnement, réseau et interne
  - dernière volonté publiée sur coupure brutale, pas sur DISCONNECT
  - authentification et droit de publication par rôle
  - règle par défaut (main.ts) : software/\* réservé au logiciel, will compris
  - paquet invalide : connexion coupée

</details>

<details>
<summary><code>src/main/opp2/mqttPacket.test.ts</code> — 5 tests</summary>

- **paquets MQTT 3.1.1 (#1960)**
  - CONNECT avec dernière volonté et identifiants : aller-retour
  - PUBLISH QoS 1 retenu : aller-retour
  - flux morcelé puis groupé
  - paquet trop volumineux ou type inconnu : erreur de protocole
  - jokers + et #

</details>

<details>
<summary><code>src/main/opp2/simulatorDevice.test.ts</code> — 2 tests</summary>

- **appareil OPP2 simulé (scripts/lib/opp2Device.js)**
  - match reçu (fencers + match + uw2f), touches, END → ACK, NEXT
  - créneau software/record noté ; débranchement → hors ligne

</details>

<details>
<summary><code>src/main/pathAuthorization.test.ts</code> — 14 tests</summary>

- **chemins autorisés (#1146)**
  - refuse un chemin jamais choisi par dialogue
  - accepte un chemin autorisé, refuse l’autre sens
  - refuse chemins relatifs et octet nul
  - autorisation expirée
  - refuse extensions exécutables en écriture
  - contrôle l’extension attendue en lecture
  - refuse un lien symbolique
- **limites ZIP (#1146)**
  - noms d’entrée dangereux
  - ne renvoie que des noms sûrs (JSZip neutralise déjà ../)
  - refuse trop d’entrées
  - refuse une bombe (entrée trop grosse décompressée)
  - refuse un fichier trop gros avant lecture
- **validation fencers.json (#1146)**
  - accepte une liste valide
  - refuse non-tableau, éléments mal formés, champs trop longs

</details>

<details>
<summary><code>src/main/pdfPageCount.test.ts</code> — 3 tests</summary>

- **countPdfPages**
  - compte les pages et ignore /Pages
  - 0 si aucun objet page
- **registerCountPagesHandler**
  - enregistre file:countHtmlPages et compte les pages du rendu

</details>

<details>
<summary><code>src/main/pdfPreview.test.ts</code> — 5 tests</summary>

- **previewPdf (#1214)**
  - écrit un PDF temporaire, l’ouvre dans la fenêtre interne et le supprime à la fermeture
  - repli sur le lecteur externe si la fenêtre ne peut pas s’ouvrir
  - repli sur le lecteur externe si le chargement échoue
  - repli externe : le PDF n’est pas supprimé à la fermeture de la fenêtre ratée
  - erreur de rendu : échec sans fichier résiduel

</details>

<details>
<summary><code>src/main/pendingUpdate.test.ts</code> — 7 tests</summary>

- **pendingUpdate**
  - relit un JSON valide
  - rejette un chemin hors du dossier privé
  - accepte un fichier dans le répertoire de téléchargement choisi (et lui seul)
  - rejette un traversal de chemin
  - rejette un JSON falsifié (champs manquants / invalide)
  - rejette des droits trop larges
  - nom aléatoire sans traversal

</details>

<details>
<summary><code>src/main/piste/arenaInputGate.test.ts</code> — 9 tests</summary>

- **ArenaInputGate**
  - séquence croissante admise, trame en double ou désordonnée rejetée et tracée
  - les entrées de la tablette passent sans contrôle
  - séquences indépendantes par source (pilote + piste) et par arène
  - séquence non numérique rejetée
  - forget : un appareil redémarré reprend sa numérotation
  - forgetPiste : la piste repart à zéro quel que soit son pilote (#1960)
  - journal des rejets borné
  - fromInput : entrée de pilote → entrée de barrière
  - rejet journalisé (logger.warn)

</details>

<details>
<summary><code>src/main/piste/pisteRecord.test.ts</code> — 4 tests</summary>

- **buildPisteRecord : code court (#2476)**
  - tableau : « Tableau de 8 · Q3 »
  - sans code : libellé inchangé
- **buildPisteRecord : poule dédoublée (docs/adr/0074 §8)**
  - un créneau par série : \`pool:\<poule\>:\<piste\>\`
  - poule ordinaire : créneau inchangé

</details>

<details>
<summary><code>src/main/piste/pisteState.test.ts</code> — 7 tests</summary>

- **pisteState**
  - resolveSide : Id tronqué (pilote) ou complet ; inconnu ou ambigu → null
  - mapPisteSides : droite/gauche → A/B, inversion comprise
  - sideCards : jaune, rouges, puis cartons P au niveau montré (rouge P → noir P, t.124 d’août 2026, ADR-0028 § 5 bis)
  - sideCards : poule individuelle, aucun carton P (t.124.1 : élimination directe seulement)
  - cardCounts : cartons d’arène → compteurs à afficher ; jaune P d’avant le 2026-12-09 non renvoyé
  - cartons P : aller-retour arène → appareil → arène stable (#2214)
  - isActiveState : assaut, halte, pause

</details>

<details>
<summary><code>src/main/piste/stripControl.test.ts</code> — 7 tests</summary>

- **affichage libre Cyrano**
  - DISP : arme, noms translittérés et tronqués, nations sur 3 caractères, sans Id
- **StripControl**
  - Cyrano : DISP puis HELLO, piste gardée, INFO qui reflète l’envoi = reçu
  - Cyrano : appareil en plein combat = refusé ; sans INFO = sans réponse
  - Cyrano : INFO au repos qui ne reflète pas l’envoi = affichage différent au délai
  - OPP2 : fencers + match publiés sans Id ; écho apparatus/fencers = reçu
  - OPP2 : appareil en combat = refusé ; piste inconnue ou pilote arrêté : pas d’envoi
- **PisteHub : affichage libre gardé sur une piste libre**
  - retour en ligne sans épreuve : pas de remise à blanc si la piste est pilotée par la salle

</details>

<details>
<summary><code>src/main/piste/teamRelayPiste.test.ts</code> — 39 tests</summary>

- rencontre assignée : DISP Type=T du relais 1, tireurs du relais, nation = équipe
- rencontre de tableau : phase du tableau, A\<tour\>, position + 1
- compétition internationale : nation = pays du tireur
- état reçu : score cumulé → score du relais, cartons reportés au relais, chrono, sans écho
- cartons cumulés sur la rencontre : le DISP d’un relais reprend ceux déjà reçus par chaque tireur
- inversion droite / gauche : équipe A suivie par Id, pas par position
- fin d’un relais intermédiaire : toujours correcte, ACK puis DISP du relais suivant avec les cumuls
- relais intermédiaire avec abandon ou exclusion : fin toujours correcte (spéc. § 4), ACK et DT prévenu
- relais suivant : score du relais = cumul − relais terminés ; END répété (ACK perdu) → nouvel ACK
- cumul inférieur aux relais terminés : ignoré, cumul de l’arène renvoyé à l’appareil
- cumul au-delà du palier du relais ou de l’objectif : ignoré, tracé, cumul de l’arène renvoyé
- BAD MATCH : tireurs d’un autre relais → alerte ; END → NAK
- appareil au repos sans le relais en cours → DISP du relais
- arme laser : affichage seul (END → NAK) ; format arène laser : non raccordé
- rencontre terminée encore assignée : l’arène individuelle N reçoit les entrées
- rencontre retirée de l’arène : affichage vide
- **cartons de l’appareil par giveRelayCard (docs/adr/0028, lot C3)**
  - END au palier + 1 sans rouge : NAK ; rouge montré → enregistré avant le contrôle, ACK (t.41.1)
  - rouge de l’autre côté : pas de dépassement pour l’équipe sanctionnée (NAK)
  - carton refusé par le moteur : tracé une fois, fin du relais décidée normalement (ACK)
- **cartons P de l’appareil par givePassivityCard (docs/adr/0028, lot C4)**
  - jaune P ignoré ; rouge P à l’état reçu ; noir P avec la fin du relais : ACK, rencontre décidée au score
  - jaune P d’avant le 2026-12-09 déjà en base : hors de la suite, rouge P montré = rouge P enregistré (ADR-0028 § 5 bis)
  - noir P montré d’emblée : rouge P tout de suite, noir P à la fin du relais
  - noir P au dernier relais à égalité (poule) : ACK au lieu de NAK, rencontre décidée au classement
- **remplaçant (R11 / L11 = R)**
  - accepté : le remplaçant prend la place du tireur dans ses relais suivants
  - annulé pendant le relais : aucun remplacement
  - refusé : équipe sans remplaçant, remplaçant déjà utilisé (code du catalogue, tracé)
- **NEXT / PREV dans la rencontre**
  - NEXT pendant un relais : refusé, relais en cours renvoyé
  - PREV avant le début du relais suivant : relais précédent rouvert par le moteur avec son score
  - PREV après la fin de la rencontre : dernier relais rouvert, rencontre recalculée par le moteur
  - PREV refusé une fois le relais en cours commencé
  - afficheur : NEXT / PREV ignorés, END → NAK
- **dernier relais : règles de fin individuelles**
  - END après une rencontre terminée hors de ce poste (aucun ACK donné) : NAK
  - égalité sans priorité : NAK
  - priorité à égalité (t.41.5) : ACK, rencontre décidée pour le prioritaire
  - victoire / défaite imposée à égalité, sans priorité : NAK, rien d’enregistré
  - priorité sans égalité : ignorée, vainqueur au cumul
  - victoire au cumul : ACK, rencontre terminée par le moteur, affichage vide
- **verrou appareil maître sur la tablette équipe**
  - maître et en ligne : ajout de touche, cartons, relais suivant, remise à zéro refusés ; retrait permis
  - afficheur ou appareil absent : tablette libre

</details>

<details>
<summary><code>src/main/placeSearch.test.ts</code> — 4 tests</summary>

- **createPlaceSearch**
  - Photon répond : pas d’appel à la Géoplateforme, réponse gardée
  - Photon en panne → Géoplateforme
  - hors ligne → unavailable, rien de gardé
  - en-têtes valides pour fetch (ASCII) : sinon tout appel échoue, « pas de connexion »

</details>

<details>
<summary><code>src/main/platformImports.test.ts</code> — 7 tests</summary>

- **src/shared/platform : réservé à l’interface (ADR-0030)**
  - src/main ne l’importe pas
  - src/shared/domain ne l’importe pas
  - les modules purs du dossier PDF lus par le moteur ne l’importent pas
  - imports indirects : src/main n’atteint pas la plateforme
  - imports indirects : src/shared/domain n’atteint pas la plateforme
  - src/main n’appelle ni savePDF ni printHTML
  - le contrôle reconnaît un import de la plateforme

</details>

<details>
<summary><code>src/main/preload.menu.test.ts</code> — 1 test</summary>

- **préload : abonnements du menu natif (ADR-0030)**
  - plus d’onMenuAddReferee (amendement du 2026-12-13), les autres restent

</details>

<details>
<summary><code>src/main/preloadApi/dbReady.test.ts</code> — 1 test</summary>

- **whenDbReady (préload)**
  - attend db:ready, puis se résout tout de suite pour un appel tardif

</details>

<details>
<summary><code>src/main/preloadApi/subscribe.test.ts</code> — 3 tests</summary>

- **subscribe (préload)**
  - transmet les arguments sans l'événement Electron
  - pas de double écouteur après deux abonnements suivis de deux désabonnements
  - le désabonnement ne retire que son propre écouteur

</details>

<details>
<summary><code>src/main/printDialog.test.ts</code> — 21 tests</summary>

- **parsePageRanges (#1214)**
  - vide = toutes les pages
  - page seule et plage
  - trie et fusionne les plages qui se touchent
  - rejette %s _(each)_
  - format printToPDF
- **normalizePrintSettings (#1214)**
  - valeurs par défaut pour une entrée invalide
  - borne copies et échelle, rejette énumérations et plages inconnues
  - conserve des réglages valides
- **options Electron (#1214)**
  - printToPDF : échelle en fraction, marges en pouces
  - printToPDF : le document décide du format tant que rien n’est imposé
  - print : silencieux, imprimante, pages 0-indexées
  - print : imprimante par défaut et toutes les pages sans clés superflues
- **handlers print:\* (#1214)**
  - liste les imprimantes, \[\] en cas d’erreur
  - aperçu : PDF en mémoire avec les réglages normalisés
  - applyPageOverride : règle insérée avant \</head\>, HTML inchangé en auto (#1653)
  - refuse un HTML vide ou non textuel
  - impression : envoie les options et remonte les échecs
- **enregistrement PDF (#1214)**
  - nom de fichier sans caractère interdit
  - rend avec les réglages puis écrit au chemin choisi
  - annulation du dialogue : rien n’est rendu ni écrit
  - erreur d’écriture remontée, HTML vide refusé

</details>

<details>
<summary><code>src/main/privacySettings.test.ts</code> — 3 tests</summary>

- **privacySettings**
  - ignore les valeurs invalides
  - persiste dans userData, défaut si absent ou corrompu
  - calcule la date limite (0 = illimitée)

</details>

<details>
<summary><code>src/main/proxySettings.test.ts</code> — 8 tests</summary>

- **normalizeProxyServer**
  - hôte:port → http implicite
  - schémas acceptés
  - refuse identifiants, chemin, port absent/invalide, schéma inconnu
- **normalizeBypass**
  - nettoie la liste
- **sanitizeProxySettings / toElectronProxyConfig**
  - modes système et direct
  - manuel : serveur + exclusions, machine locale toujours en direct
  - manuel sans serveur valide ou mode inconnu → null
- **persistance**
  - défaut système ; relit ce qui est écrit ; fichier corrompu → défaut

</details>

<details>
<summary><code>src/main/publication/ftpUpload.test.ts</code> — 12 tests</summary>

- **parseRemoteUrl (#1331)**
  - accepte ftp et ftps, avec port et dossier décodé
  - accepte http et https pour un dépôt HTTP PUT
  - refuse les autres schémas, les URL sans hôte et les identifiants dans l'URL
- **parseFtpRequest (#1331)**
  - accepte une requête bien formée
  - refuse un nom de fichier, un XML, une URL ou des identifiants invalides
- **publishRemote en FTP/FTPS (#1331)**
  - se connecte, va dans le dossier, dépose le fichier puis ferme
  - n'envoie pas d'identifiant vide et ne change pas de dossier à la racine
  - ferme toujours la connexion et remonte l'erreur, sans le mot de passe
- **publishRemote en HTTP PUT (#1331)**
  - envoie le XML en PUT vers \<dossier\>/\<fichier\> avec authentification Basic
  - sans identifiant complet, n'envoie pas d'en-tête Authorization
  - remonte le code HTTP en cas d'échec, sans le mot de passe
- **publishRemote : URL refusée (#1331)**
  - ne se connecte pas si le schéma est refusé

</details>

<details>
<summary><code>src/main/publication/gregUpload.test.ts</code> — 8 tests</summary>

- **parseGregRequest (#1328)**
  - accepte une requête bien formée
  - refuse un nom de fichier qui sort du dossier attendu
  - refuse un champ inconnu ou manquant
  - ignore les champs supplémentaires (jamais transmis)
  - refuse un XML vide ou une requête non objet
- **publishToGreg (#1328)**
  - envoie le fichier puis valide le formulaire, dans cet ordre
  - s'arrête à la première étape en erreur HTTP
  - remonte une erreur réseau sans lever d'exception

</details>

<details>
<summary><code>src/main/remote/activeWave.test.ts</code> — 4 tests</summary>

- **applyActiveWave**
  - réapplique la vague mémorisée (y compris aucune vague lancée = liste vide)
  - vagues terminées : fermeture des poules réappliquée au redémarrage (#1118)
  - rien de mémorisé (hors rapières) : serveur laissé sans filtre
  - setActiveWave sans serveur : mémorisé ; avec serveur : appliqué ; non-tableau = null

</details>

<details>
<summary><code>src/main/remote/announced.test.ts</code> — 9 tests</summary>

- **readSessionAnnounced**
  - lit la dernière version publiée de l’épreuve, sans auteur
  - null sans version, hors journée, sans session ou en entraînement
  - une lecture qui échoue ne donne aucune heure plutôt qu’une heure fausse
- **arenaAnnounced : bloc en cours ou suivant de la piste**
  - piste 2 : sa poule, puis le tour de 16, puis rien de plus tôt que le bloc suivant
  - piste 1 : la finale (index 2) quand tout le reste est passé
  - null : plus de bloc, piste sans bloc, sans horaire, sans numéro
  - un bloc d’une autre épreuve n’apparaît pas (piste 4 appartient à c2)
- **announcedPoolOfFencer : poule annoncée du tireur**
  - numéro, pistes et début du bloc de sa poule
  - null : sans horaire, tireur hors poule, poule sans bloc publié, lecture en échec

</details>

<details>
<summary><code>src/main/remote/arenaBroadcast.test.ts</code> — 11 tests</summary>

- **arenaLeftHanded**
  - gaucher A contre droitier B : A rouge
  - droitier A ou deux gauchers : placement de l’appel (A vert)
  - arme non olympique ou pas de match : rien
- **arenaTimerSeconds**
  - match de la consolante (ADR-0078) : durée du tableau ; match de poule : durée des poules
- **broadcastArenaUpdate : heure annoncée de la piste (docs/adr/0079 §9)**
  - le bloc annoncé de l’arène part dans chaque mise à jour, pour la tablette et l’écran public
  - sans version publiée : announced vaut null (rien à afficher)
- **phase du match transmise aux écrans (#2846)**
  - tableau : taille du tour ; poule : numéro connu de la session
  - GET /api/arenas/:id : le match en cours porte sa phase, le mot de passe reste secret
  - Socket.IO : la mise à jour part avec la phase
- **combat interrompu : état diffusé sans motif (docs/adr/0105)**
  - API des arènes : \`interrupted\`, ni motif ni combat interrompu
  - diffusion en direct : booléen, puis interruption oubliée quand le combat change

</details>

<details>
<summary><code>src/main/remote/arenaCards.test.ts</code> — 10 tests</summary>

- appareil : seuls les nouveaux cartons sont enregistrés ; P ignoré en poule
- carton P d’appareil au tableau : enregistré des deux côtés (ADR-0104 § 5)
- match hors base (consolante) : carton d’appareil enregistré (ADR-0104 § 6)
- fautes du match par côté et par groupe, pour une tablette rafraîchie (ADR-0104)
- OPP2 : journalisé « opp2 » ; tablette : « tablet »
- tablette : même commandId rejoué (file hors ligne), un seul carton
- correction par l’arbitre : dernier carton du tireur, puis le précédent (§ 8)
- card\_cancel : réglage coupé ou match terminé, rien d’annulé (§ 8)
- carton P : la paire est annulée (§ 8)
- card\_cancel : appareil de piste maître en ligne, rien d’annulé (§ 8)

</details>

<details>
<summary><code>src/main/remote/arenaControl.bodyZones.test.ts</code> — 1 test</summary>

- **arena\_control update\_score : zones du corps**
  - garde les zones envoyées juste après le score (même milliseconde)

</details>

<details>
<summary><code>src/main/remote/arenaControl.changeReferee.test.ts</code> — 3 tests</summary>

- **arena\_control change\_referee (#2151)**
  - commande acceptée : arène et session en mémoire suivent, base laissée au moteur
  - commande refusée : rien ne change
  - entraînement : pas d’épreuve, l’arène seule change

</details>

<details>
<summary><code>src/main/remote/arenaControl.clock.test.ts</code> — 2 tests</summary>

- **arena\_control chrono (#1829)**
  - pause : chrono gardé avec le match et persisté
  - en marche : au plus une écriture toutes les 15 s

</details>

<details>
<summary><code>src/main/remote/arenaControl.dtCall.test.ts</code> — 2 tests</summary>

- **arena\_control : appel du DT (ADR-0059 §1)**
  - dt\_call lève l’appel sans fenêtre principale ; dt\_cancel le retire
  - matériel ou autre : motif au DT, combat interrompu jusqu’à la reprise (ADR-0105)

</details>

<details>
<summary><code>src/main/remote/arenaControl.dtCallWindow.test.ts</code> — 1 test</summary>

- **appel du DT hors de onRemoteActivity (ADR-0059 §2)**
  - levé, annulé, abandon de l’appareil, acquitté : onDtCalls seul

</details>

<details>
<summary><code>src/main/remote/arenaControl.prev.test.ts</code> — 2 tests</summary>

- **arena\_control prev (#2001)**
  - renvoie le succès au demandeur
  - renvoie le motif du refus

</details>

<details>
<summary><code>src/main/remote/arenaControl.salve.test.ts</code> — 8 tests</summary>

- **arena\_control salve**
  - compte une salve pour le tireur A et la renvoie aux tablettes
  - garde les zones saisies (A/B/C seulement) pour l’écran d’arène
  - ne change pas le score
  - refusé en compétition, réglage éteint
  - compté en compétition Sabre Laser quand le réglage est allumé
  - refusé en compétition d’une autre arme, même réglage allumé
  - refusé avant le départ du match (docs/adr/0056)
  - refusé après la fin du match et pour un tireur inconnu

</details>

<details>
<summary><code>src/main/remote/arenaControl.selectMatch.test.ts</code> — 5 tests</summary>

- **arena\_control select\_match (#1882)**
  - reprend fencerA / fencerB / referee de la session
- **arena\_control select\_match, appareil maître (#1999)**
  - rouvrir le match en cours garde score et cartons, et recale la tablette
  - mode manuel ou appareil hors ligne : sélection habituelle
- **arena\_control select\_match, sous-pistes (#2300)**
  - match préchargé sur la piste : la piste passe au suivant, pas les autres pistes
  - match ouvert ou lancé sur la piste : jamais remplacé

</details>

<details>
<summary><code>src/main/remote/arenaOps.barrage.test.ts</code> — 2 tests</summary>

- **getScoreLimit : barrage (docs/adr/0049)**
  - match de barrage : 5 touches, quel que soit le score des poules
  - match de poule ordinaire : score des poules

</details>

<details>
<summary><code>src/main/remote/arenaOps.sabreBreak.test.ts</code> — 2 tests</summary>

- **pause sabre à 8 touches (#2001)**
  - émet sabre\_break une fois en franchissant 8 au sabre en tableau à 15
  - pas de pause hors sabre, hors tableau, ou limite différente de 15

</details>

<details>
<summary><code>src/main/remote/arenaRules.test.ts</code> — 7 tests</summary>

- **arenaMatchRules**
  - sans match : rien
  - score limite : tableau 15, poule 5, sans limite = 0 (JSON)
  - barrage des ex aequo (docs/adr/0049) : 5 touches du match, même si les poules sont en 4
  - barrage : durée du tour de poules coupé portée par le match (timerDuration)
  - noir P : rangs du tirage du tableau en cours dès M15, au tableau seulement
- **code court du match de tableau (#2476)**
  - match de tableau : code lu sur l’épreuve
  - poule, barrage des ex aequo ou code inconnu : aucun

</details>

<details>
<summary><code>src/main/remote/arenaSlots.test.ts</code> — 15 tests</summary>

- **sous-pistes des rapières (#1118)**
  - identifiants : piste de base et détection
  - copie de la piste : numéro, mot de passe, poule, état vierge
  - attribution : piste puis sous-pistes, stable par tablette, piste occupée sautée
  - préférence pour la sous-piste actuelle, plafond par piste
  - libération : seules les sous-pistes sans match en cours
  - matchs pris par les autres sous-pistes (terminés exclus)
  - match seulement préchargé (ni ouvert, ni chrono lancé) : pas pris
- **sous-pistes hors vagues : poule partagée par plusieurs tablettes (#2300)**
  - une seule tablette : la piste, comme avant
  - deuxième tablette pendant un match : sous-piste, le match de la piste continue
  - tablette absente : sa remplaçante reprend la piste et son match
  - piste libérée : la tablette de la sous-piste y revient, sous-piste vide supprimée
  - sous-piste au match ouvert : gardée, même piste libre et tablette déconnectée
  - piste inconnue ou pleine
  - arène occupée : match ouvert ou lancé, non terminé
  - sous-pistes pour une piste de poule seulement (ni tableau, ni entraînement)

</details>

<details>
<summary><code>src/main/remote/auth.test.ts</code> — 14 tests</summary>

- **parseCookies**
  - décode les paires et ignore les parties malformées
  - readCookie : un seul cookie, parties malformées ignorées
  - ignore les noms qui viseraient le prototype
- **mots de passe scrypt**
  - hash salé, vérification à temps constant
  - variante asynchrone équivalente (#1154)
  - refuse un mot de passe trop court, accepte le vide (suppression)
- **jetons de session**
  - valides jusqu’à expiration, puis supprimés
  - plafond par portée : évince les plus anciens
  - purge des jetons expirés
- **LoginGuard**
  - 5 tentatives par IP et par minute
  - blocage exponentiel après 5 échecs, alerte opérateur, levé par un succès
- **MinuteRateLimiter**
  - limite par clé sur une minute
- **LoginGuard : verrou fixe de --server (ADR-0080 point 4)**
  - 5 échecs puis 15 minutes exactement, sans croissance exponentielle
  - clé de verrou distincte de l’adresse : la limite par minute reste par adresse

</details>

<details>
<summary><code>src/main/remote/clubArena.test.ts</code> — 13 tests</summary>

- **saisie distante Mode Club (#1872)**
  - identifiant de match club
  - match d’arène aux noms des membres
  - envoi : arène libre, occupée, sans serveur
  - libération : match d’entraînement libre remis si pas en cours
- **cartes scannées sur la tablette arbitre (#1872)**
  - sans séance reliée : refusé
  - annulation avant départ : combat annulé, piste libre ; refusée si commencé
  - historique : combats terminés listés, annulation limitée à la séance
  - deux cartes : présents pointés, combat enregistré et placé sur la piste
  - une carte passée : combat libre non enregistré, nom connu affiché
  - erreurs : carte inconnue, même tireur, piste occupée ou absente
  - piste occupée : vue arbitre directe ; combat libre par défaut : lecture des cartes
- **liste des présents sur la tablette arbitre**
  - présents du club, triés, sans code de carte
  - tireur choisi : code de sa carte s’il est présent

</details>

<details>
<summary><code>src/main/remote/csp.test.ts</code> — 10 tests</summary>

- **CSP pages distantes (#1149)**
  - nonce aléatoire base64 de 16 octets
  - addNonces marque script et style, sans doublon
  - politique : script-src sans unsafe-inline, objets et base verrouillés
  - img-src : seul le logo de l’overlay ouvre une origine de plus (#2847)
  - overlayLogoOrigin : origine http(s) seule, le reste est écarté
  - applyPageCsp : le logo ne vaut que pour la page overlay
  - sendHtmlPage pose en-tête et nonce cohérents
  - %s : aucun handler inline ni javascript: _(each)_
  - app.js sans handler inline
  - chaque data-click statique cible une fonction définie dans la page

</details>

<details>
<summary><code>src/main/remote/cyranoLock.test.ts</code> — 5 tests</summary>

- **cyranoLock (#1829)**
  - isCyranoMasterOnline : maître et en ligne seulement
  - isDeviceSocket : pseudo-socket \`cyrano:\<piste\>\` du PisteHub
  - addsCard : ajout détecté par type, retrait et réordonnancement permis
  - changesCards : tout ajout ou retrait est vu, l’ordre non
  - lockedScore : la tablette ne fait que retirer des points

</details>

<details>
<summary><code>src/main/remote/dayStripBoard.test.ts</code> — 9 tests</summary>

- **dayStripBoard — pistes libérées d’une journée (#1878)**
  - occupation et propositions : une piste libre reçoit le travail en attente
  - réservation : piste de finale réservée au tableau de 8 d’une épreuve
  - piste occupée ou travail inconnu : refus
  - affectation automatique : une proposition par piste libre, jamais deux fois la même
  - aucune saisie distante ouverte : tableau hors ligne, sans proposition
- **dayStripBoard — poule dédoublée déplacée en entier (docs/adr/0074 §8)**
  - la piste choisie et la suivante si elle est libre
  - suivante prise : pistes consécutives avec la précédente
  - pas assez de pistes libres : refus, rien ne bouge
  - affectation automatique : la poule prend deux pistes

</details>

<details>
<summary><code>src/main/remote/dayStripService.test.ts</code> — 4 tests</summary>

- **dayStripService (#1878)**
  - tableau des pistes : occupée, libre avec proposition
  - arènes de la journée : épreuve de chaque arène, serveur sans session ignoré (#2706)
  - affectation : piste hors salle ou réservée refusée, piste libre acceptée
  - affectation automatique : la piste libre est prise sans clic

</details>

<details>
<summary><code>src/main/remote/demoMode.test.ts</code> — 13 tests</summary>

- **touchPoints**
  - compte 1 point par touche hors Laser
  - Laser : zone tirée parmi les zones autorisées (1, 3 ou 5 points)
- **decideDemoAction**
  - démarre un match prêt
  - ne fait rien hors match en cours (arène terminée ou libre)
  - termine dès qu’un tireur atteint la limite
  - marque un point du côté tiré au sort quand le tirage passe le seuil
- **DemoPlayer**
  - génère des matchs avec deux tireurs fictifs et des identifiants uniques
  - joue un match complet de bout en bout jusqu’à la limite
  - Laser restreint à la zone C : chaque touche vaut 5 points
  - ignore les arènes sans match
  - pilote l’arbitrage à intervalle régulier et s’arrête sur demande
- **DemoPlayer + poules**
  - enregistre le score final dans la poule à la fin du match
- **DemoPlayer chrono**
  - diffuse le temps restant des matchs en cours

</details>

<details>
<summary><code>src/main/remote/demoTournament.test.ts</code> — 6 tests</summary>

- **bracketSeedOrder**
  - place 1 et 2 aux extrémités du tableau
- **DemoTournament**
  - distribue chaque duel de poule une seule fois, puis passe au classement
  - matrice : duels en cours signalés jusqu’au score
  - enchaîne classement → tableau → classement final → nouveau tournoi
  - ignore un score inconnu
  - classement de poule : V/M puis indice

</details>

<details>
<summary><code>src/main/remote/dtView.test.ts</code> — 11 tests</summary>

- fermé par défaut : connexion refusée, statut
- mot de passe faux refusé ; juste : cookie, puis /api servi
- débit limité par IP : 429 au-delà de 60 requêtes par minute
- page /dt/ : coquille en mémoire avec CSP ; épreuve donnée une fois connecté
- session non démarrée : rien n’est servi
- fermeture ou nouveau mot de passe : vues déconnectées, jeton invalidé
- jeton de session valide d’un compte refusé à la poignée de main de /api
- serveur arrêté : statut éteint, réglage refusé
- ouvrir exige un mot de passe robuste ; dryRun sans effet
- **limites des sockets de /api (docs/adr/0020, serveur du mode Client-Serveur)**
  - plafond par IP du réseau : refus au-delà, place rendue à la déconnexion
  - boucle locale non plafonnée

</details>

<details>
<summary><code>src/main/remote/fencerSchedule.test.ts</code> — 11 tests</summary>

- **buildFencerSchedule : poule annoncée (docs/adr/0079 §9)**
  - null par défaut : sans version publiée, aucune heure
  - reprend la poule annoncée telle quelle, sans rien calculer
- **buildFencerSchedule (#1078)**
  - liste les matchs du tireur avec scores de son point de vue
  - donne le prochain match, sa piste et le nombre de matchs avant
  - marque le match en cours sur une piste
  - piste inconnue si la poule n’est assignée à aucune arène
  - null pour un tireur sans match
  - **tableau (#1078)**
    - sépare poules et tableau, tableau trié par tour
    - prochain match de tableau : piste assignée au match
    - piste du match en cours prioritaire sur la piste prévue
    - piste prévue de la poule quand aucune arène ne la joue encore (#1078)

</details>

<details>
<summary><code>src/main/remote/finishByEngine.test.ts</code> — 7 tests</summary>

- tablette, fin d’arène : score écrit par recordScore, journal sans écart
- tablette, fin d’arène : les salves comptées sont écrites sur le match (ADR-0056)
- feuille de poule, match absent de la session : 409 match\_not\_found, rien d’écrit
- tablette, fin d’arène refusée par une règle : 409, match non terminé, rien d’écrit
- fin d’arène refusée par le moteur après le contrôle : 409 à la tablette, arène en cours, rien d’écrit
- **appareil de piste Cyrano (maître)**
  - END valide : ACK, score écrit par le moteur (source cyrano), journal sans écart
  - END d’un match absent de la session : NAK, rien d’écrit, match non terminé

</details>

<details>
<summary><code>src/main/remote/firewallCheck.test.ts</code> — 17 tests</summary>

- **analyzeFirewall**
  - autorise le port quand une règle Allow couvre le profil actif
  - signale l'absence de règle quand le défaut est Block
  - signale un réseau Public même avec une règle ouverte pour Private seulement
  - une règle Block prime sur une règle Allow
  - accepte une plage de ports et une règle par programme
  - ignore une règle visant un autre programme
  - profil désactivé : pas de blocage
  - défaut Allow : entrées autorisées
  - sans réseau actif ou sans profil lisible : constat dédié
  - DomainAuthenticated est traité comme le profil Domaine
- **parseFirewallOutput**
  - accepte les objets seuls (ConvertTo-Json ne met pas de tableau pour un élément)
  - sortie vide ou invalide : erreur « unreadable » sans exception
- **détail des échecs de lecture**
  - erreur fatale PowerShell : le message est remonté tel quel
  - texte parasite avant le JSON : le JSON est quand même lu
  - sortie sans JSON : le début de la sortie est joint au détail
- **runFirewallCheck**
  - hors Windows : non pris en charge, aucune commande lancée
  - le script est en lecture seule (aucune commande de modification)

</details>

<details>
<summary><code>src/main/remote/htmlLoader.test.ts</code> — 3 tests</summary>

- **htmlLoader**
  - inlineSocketIoClient remplace la balise sans interpréter les motifs \`$&\`
  - inlineSocketIoClient laisse le HTML intact sans balise connue
  - loadRemoteHtmlFiles ne charge que des pages connues et injecte le client

</details>

<details>
<summary><code>src/main/remote/i18nBundle.test.ts</code> — 6 tests</summary>

- **i18n des pages distantes découpé par langue (#1213)**
  - /i18n.js = langues puis moteur ; T() traduit dans la langue configurée
  - chaque langue a les mêmes clés que le français
  - modules js/ extraits des pages servis en /js/\<nom\>.js (#1401)
  - src/remote/js/kioskAnnounced.js et announced.js sont bien servis, kioskEta.js a disparu
  - tokens.css servi et styles.css sans couleur hexadécimale en dur (#1538)
  - fichiers communs : absents ignorés, i18n.js concaténé

</details>

<details>
<summary><code>src/main/remote/juryAccess.test.ts</code> — 21 tests</summary>

- fermé par défaut : connexion refusée, statut
- code faux refusé ; code juste : cookie lié au juge, statut, /api servi
- liste blanche : les 13 opérations (10 du juré, 3 du président), et seulement elles
- président : voit la délibération et tranche ; l’autre juré est refusé par le moteur (ADR-0098 § 4)
- liste blanche : toute autre opération, ou autre épreuve, est refusée
- vote : voix à tout juré pour lui seul, ouverture au président seul (ADR-0098 § 4, 0127 § 11)
- écrit au nom de son juge seulement ; journal : auteur jury:\<juge\>, aucune note des pairs lue
- un code faux répété bloque l’IP (LoginGuard), même avec le bon code ensuite
- cookie de 8 h ; débit limité par IP : 429 au-delà de 60 requêtes par minute
- aucun code dans les journaux de logs
- page /jury/ : coquille en mémoire avec CSP
- il reçoit un code, entre, et lit la délibération : seules les notes des juges clos
- président noteur ou absent : un code par juge, aucun de plus
- présence lue des sockets ouverts : un juge une fois, retiré au dernier socket fermé, rien au journal
- régénérer : l’ancien code, le jeton et le socket tombent ; le nouveau code ouvre
- fermer l’espace : jetons et sockets tombent
- jury recomposé : codes et sessions invalidés
- épreuve servie changée : le code ne vaut plus
- arrêt du serveur : codes, jetons et sockets tombent
- **codes (docs/adr/0098 § 2)**
  - 10 signes d’un alphabet sans ambiguïté ; saisie tolérante
  - le serveur ne garde pas le code en clair

</details>

<details>
<summary><code>src/main/remote/laserSettings.test.ts</code> — 3 tests</summary>

- **réglages Sabre Laser par contexte**
  - compétition : contre-attaque et salve éteintes par défaut
  - les réglages d’entraînement ne valent pas en compétition
  - réglage de compétition allumé : servi en compétition, pas à l’entraînement

</details>

<details>
<summary><code>src/main/remote/lifecycleRestart.test.ts</code> — 2 tests</summary>

- **restartServer (rechargement à chaud)**
  - bascule sur le nouveau port et libère l’ancien
  - port occupé : rejette et rétablit l’ancienne écoute

</details>

<details>
<summary><code>src/main/remote/matchFinish.dtCall.test.ts</code> — 2 tests</summary>

- **appareil de piste : appel du DT (ADR-0059 §1)**
  - exclusion : appel carton noir sur le tireur fautif
  - abandon : appel à confirmer par le DT

</details>

<details>
<summary><code>src/main/remote/matchFinish.trainingZones.test.ts</code> — 4 tests</summary>

- **trainingZones**
  - range les zones du corps sous touches
  - range les zones de touche sous touches
  - rien sans zones
- **trainingCards (docs/adr/0094)**
  - absents sans carton, copiés sinon

</details>

<details>
<summary><code>src/main/remote/matchQueue.test.ts</code> — 4 tests</summary>

- **file de la piste (#2921)**
  - match choisi retiré de la file, match de tableau remplacé remis en tête
  - match remplacé terminé ou de poule : non remis
  - match choisi hors file : file inchangée
  - liste sans doublon, premier exemplaire gardé

</details>

<details>
<summary><code>src/main/remote/pageStore.test.ts</code> — 9 tests</summary>

- **negotiateEncoding (#1151)**
  - préfère br puis gzip, respecte q et \*
- **etagMatches**
  - liste, faible, \*
- **extractInlineScripts**
  - extrait, déduplique, garde src et JSON, conserve l’ordre
  - balise fermante tolérante : \</script \>, \</SCRIPT foo\> (CodeQL js/bad-tag-filter)
  - page sans inline restant
- **sendStored**
  - brotli, gzip ou identité selon Accept-Encoding
  - 304 si ETag identique
- **jsonCompression**
  - compresse au-delà du seuil seulement
- **critère #1151 : referee.html \< 60 Ko en brotli (client socket.io compris)**
  - premier chargement

</details>

<details>
<summary><code>src/main/remote/portProbe.test.ts</code> — 9 tests</summary>

- **isPortFree**
  - port libre : vrai
  - tenu sur 127.0.0.1 alors qu’on écoute sur 0.0.0.0 : faux
  - tenu sur 127.0.0.1 alors qu’on écoute sur une autre interface : faux
  - tenu sur ::1 : faux (si IPv6 disponible)
- **findFreePort**
  - prend le port demandé s’il est libre
  - saute un port tenu par un programme tiers sur 127.0.0.1
  - saute les ports réservés par BPM
  - aucun port libre dans la plage : undefined
  - port demandé invalide : repart du port par défaut

</details>

<details>
<summary><code>src/main/remote/prevMatch.test.ts</code> — 7 tests</summary>

- **checkPrevEligibility**
  - refuse quand rien n’a été terminé sur la piste
  - accepte dans la fenêtre de correction, match suivant pas démarré
  - accepte exactement à la limite de la fenêtre
  - refuse après la fenêtre de correction
  - ne coupe jamais un combat en cours
- **restoreForCorrection**
  - garde scores et tireurs, efface fin et durée
  - ne modifie pas le snapshot d’origine

</details>

<details>
<summary><code>src/main/remote/publicDisplay.test.ts</code> — 25 tests</summary>

- **publicDisplayPort**
  - ajoute 1000 au port de saisie
- **page overlay réelle**
  - chaque \<script src\> local de la page construite est servi par le port d’affichage
- **pages distantes : polices et mise en page (#2868, #2869)**
  - chaque @font-face de l'overlay et de l'arène pointe un fichier servi (CSP font-src 'self')
  - .fencer-row de l'overlay reste en flex (score à côté du nom)
- **publicDisplayRoute**
  - sert la page overlay en GET et HEAD, avec ou sans alias
  - sert la police 7 segments des scores en fichier (#2869)
  - sert les statiques de la page overlay seulement
  - sert l'état d'une arène en lecture
  - sert les scripts externalisés des pages (/\_a/\<hash\>.js) seulement
  - obs-json : GET seulement, sur une arène
  - refuse toute autre route et toute écriture
- **projection des données**
  - ne garde du tireur que le nom, le club et la nation
  - retire tablettes, prochain match et appareil de piste de la mise à jour
  - ne sert de l'arène ni mot de passe ni réglages
  - combat interrompu : \`interrupted\` sans motif (ADR-0105)
- **PublicDisplay (serveur réel)**
  - désactivé par défaut : aucune écoute
  - redirige l'overlay vers ?lang= du poste, sans le réécrire s'il est présent (#2870)
  - sert l'overlay, son état d'arène et ses statiques, 404 pour le reste
  - socket : seul le rôle overlay rejoint et reçoit les mises à jour projetées
  - port pris : erreur gardée dans le statut, serveur de saisie non touché
  - stop ferme le port
- **phase du match sur le port d’affichage (#2846, ADR-0065)**
  - GET /api/arenas/:id et la mise à jour gardent le tour et le numéro de poule
- **port d’affichage : mêmes données que la saisie (#2846, ADR-0065)**
  - GET /api/arenas/:id du port d’affichage porte la phase, comme celui de la saisie
  - dernière mise à jour du port d’affichage : cartons ajoutés (#2845)
  - obs-json du port d’affichage : vue réduite, sans arbitre ; arène inconnue : null

</details>

<details>
<summary><code>src/main/remote/publicDto.test.ts</code> — 12 tests</summary>

- **stripPersonalData**
  - retire date de naissance, licence et photo à toute profondeur, sans muter
  - photo conservée sur demande (affichage des photos actif)
  - retire le code (licence) des arbitres et les IP des événements
  - valeurs non objets et instances (Date, Buffer) inchangées
- **publicJson (REST)**
  - GET sans cookie : aucune donnée personnelle dans le JSON
- **createPublicParser (Socket.IO)**
  - paquet sortant filtré, paquet source intact
  - photo diffusée quand l’affichage des photos est actif, jamais la licence
  - décodage côté client inchangé (format standard)
- **masquage des noms (RGPD, #1882)**
  - « initial » : NOM P. ; « initials » : N. P. ; « full » inchangé
  - clés oubliées masquées : arbitre, programme public, cartons noirs (#1882)
  - nom complet sans majuscules : dernier mot gardé
  - réglage global appliqué par défaut

</details>

<details>
<summary><code>src/main/remote/recallPrev.test.ts</code> — 6 tests</summary>

- **recallPrevMatch**
  - rend le match terminé à l’arène, scores conservés, et restaure les événements
  - refuse sans rien modifier hors fenêtre
  - refuse un combat en cours
  - remet en tête de file un match DE non commencé
- **recallPrevMatchResult (motif du refus pour la tablette, #2001)**
  - renvoie ok au succès
  - renvoie le motif : aucun match, hors fenêtre, combat en cours

</details>

<details>
<summary><code>src/main/remote/reducedMotion.test.ts</code> — 2 tests</summary>

- **pages distantes — prefers-reduced-motion**
  - common.js injecte le repli
  - ${page}.html charge common.js

</details>

<details>
<summary><code>src/main/remote/refereeResolver.test.ts</code> — 10 tests</summary>

- **refereeResolver (#1240)**
  - resolveReferee : trouve par id, null sinon ou sans session
  - resolvePoolReferee : joint les arbitres de la poule, repli sur les champs du payload
  - resolveTableauMatchReferees : seulement à partir de 2 arbitres, consolantes incluses
  - resolveTableauMatchReferees : consolante (ADR-0078), racine et groupe
  - resolveDeMatchReferee : referees, puis referee, puis refereeId
  - **arbitres de la table, avec leurs rôles (docs/adr/0084 §9)**
    - match de tableau : principal, assistants dans l’ordre, puis vidéo, joints par « / »
    - match de tableau : un seul arbitre en table → le refereeId du match suffit
    - poule : principal puis assistants de la table (l’état de session ne porte que le principal)
    - poule dédoublée : le principal et les assistants de la piste demandée
    - match de poule : arbitres propres, sinon ceux de la poule ou de sa piste

</details>

<details>
<summary><code>src/main/remote/refereeSeat.test.ts</code> — 4 tests</summary>

- **un appareil par piste (#2921, ADR-0101)**
  - second appareil refusé ; même appareil ou autre piste admis
  - socket déconnecté : place libre
  - accès coupé : le premier appareil reste, les autres sortent
  - identifiant d’appareil absent ou invalide : celui du socket

</details>

<details>
<summary><code>src/main/remote/routes/apiRoutesDeveloperMode.test.ts</code> — 2 tests</summary>

- **developerModeEnabled**
  - suit le réglage du poste
  - éteint par défaut (réglage absent ou illisible)

</details>

<details>
<summary><code>src/main/remote/routes/apiRoutesSalve.test.ts</code> — 2 tests</summary>

- **salveAnimationEnabled**
  - suit le réglage du poste
  - réglage illisible : animation gardée

</details>

<details>
<summary><code>src/main/remote/routes/artisticPublic.test.ts</code> — 12 tests</summary>

- **artisticPublicPayload**
  - résultat publié et prochaine prestation, participants limités à nom, prénom, club
  - jamais de juge, de bulletin, de naissance ni de licence
  - jury lié à des comptes : ni identifiant de compte ni nom de connexion (ADR-0097 § 5)
  - jury nommé : ni identifiant ni nom d’arbitre (ADR-0127 § 8)
  - épreuve sans profil artistique : artistic false ; inconnue : null
- **réponse publique (docs/adr/0128 § 12)**
  - clés exactes, rien de plus
  - aucune note d’une prestation non publiée
  - dernière note : les noms suivent le réglage RGPD, pas le titre
- **état rejoué gardé par révision (docs/adr/0128 § 9)**
  - même révision : journal relu une seule fois ; nouvelle révision : rejoué
  - les noms, hors journal, sont relus à chaque fois
- **route artistic-public**
  - identifiant invalide : 400 ; inconnu : 404 ; connu : charge utile
  - erreur interne : 500 sans détail

</details>

<details>
<summary><code>src/main/remote/routes/pageRoutes.test.ts</code> — 9 tests</summary>

- **page d’accueil du serveur distant**
  - langue de l’application ; français par défaut
- **registerPageRoutes (#1065)**
  - racine : page explicative au lieu de « Cannot GET / »
  - planning tireur : données de session via le contexte
  - planning tireur : poule annoncée de la dernière version publiée (docs/adr/0079 §9)
  - planning tireur : matchs de tableau terminés lus en base
  - planning tireur : 404 inconnu, 400 identifiant invalide
  - horaire annoncé : null sans session ou en entraînement, jamais mis en cache (docs/adr/0079 §9)
  - horaire annoncé : la version publiée telle quelle, sans auteur
  - plus de route /api/public/eta : la fin estimée a quitté le réseau (docs/adr/0079 §9)

</details>

<details>
<summary><code>src/main/remote/routes/poolRoutes.exercise.test.ts</code> — 8 tests</summary>

- **exercice de feuille de poule**
  - proposé : arbitre %s en formation _(each)_
  - non proposé : %s _(each)_
  - rend les cases fausses seulement, sans rien écrire
  - matchs officiels relus à chaque vérification : un score corrigé change la correction
  - Sabre Laser : classement Quest demandé à la correction
  - les signatures ne conditionnent pas l’exercice
  - autre poule que celle de la piste : refusé
  - sans authentification de la piste : refusé

</details>

<details>
<summary><code>src/main/remote/routes/poolRoutes.reset.test.ts</code> — 1 test</summary>

- **registerPoolRoutes : remise à zéro (ADR-0072)**
  - abonne le cache de signatures de la poule à l’avis de remise à zéro

</details>

<details>
<summary><code>src/main/remote/routes/publicFinalResults.test.ts</code> — 12 tests</summary>

- **publicFinalResults**
  - aucun résultat de tableau : pas de classement final
  - le tableau, puis les non-qualifiés dans l’ordre des poules
  - exclu, même après son entrée au tableau : au bas sans rang, les autres renumérotés
  - liste courante : le statut du tireur est rafraîchi
  - tireurs passés dans une branche : hors du classement d’origine (ADR-0039, #2824)
  - scission sans résultat de tableau : les tireurs restés dans l’origine sont classés (Q5)
  - tableaux des groupes : chaque groupe avec ses non-qualifiés
- **kioskFinalResults (/api/bracket)**
  - même classement que la page publique : non-qualifiés compris, exclu au bas sans rang
  - tableau principal seulement : les classements des groupes restent hors du kiosque
- **publicFinalResults : classement d’origine (#2824)**
  - éliminés du tableau arrêté avant les éliminés des poules (Q5)
  - entrée directe éliminée après le tableau arrêté : devant ses éliminés (ADR-0048)
  - abandon d’un tireur issu d’une phase antérieure : dernier de la phase (ADR-0083)

</details>

<details>
<summary><code>src/main/remote/routes/registrationRoutes.test.ts</code> — 12 tests</summary>

- **POST /api/register**
  - refuse un champ texte de plus de 200 caractères sans le traiter
  - retire chevrons et caractères de contrôle, garde apostrophes et &
  - photo conservée seulement avec consentement coché (RGPD, #1882)
  - ignore les champs non textuels sans planter
- **pointage autonome /api/competitions/:id/self-checkin (#1858)**
  - sert la page /competition/:id/checkin
  - licence (espaces, tirets, casse ignorés) + date de naissance → pointé présent
  - date fausse : refus générique et échec compté
  - statut sportif verrouillé, compétition inactive, saisie invalide
  - déjà présent : succès sans réécriture
- **POST /api/checkin/card (#2383, ADR-0051)**
  - QR lu : tireur de même licence pointé présent
  - carte inconnue, licence absente, saisie invalide : code du catalogue, rien d’écrit
  - sans session d’appel : refusé par la garde

</details>

<details>
<summary><code>src/main/remote/routes/resultsRoutes.test.ts</code> — 5 tests</summary>

- **publicTableauRounds (#1858)**
  - finale en premier, exempts exclus, score et vainqueur exposés
  - sans tableau : liste vide
- **GET /api/competitions/:id/results-data : jour de l’épreuve**
  - expose le jour AAAA-MM-JJ enregistré (minuit UTC en base), sans décalage de fuseau
- **routes du classement final : épreuve transmise**
  - page publique et kiosque : abandon classé dernier de la phase
- **journal de piste : match de tableau**
  - lit les événements sous l’id en base, pas sous l’id de l’arène

</details>

<details>
<summary><code>src/main/remote/scoreCommand.barrage.test.ts</code> — 1 test</summary>

- appareil de piste : score du barrage par recordScore, barrage clos ; 6 touches refusées

</details>

<details>
<summary><code>src/main/remote/scoreCommand.test.ts</code> — 8 tests</summary>

- tablette : session, journal (identifiant de l’arbitre), audit (nom, adresse)
- appareil de piste : match de tableau par son identifiant composite
- match inconnu, sans épreuve, règle : refus rendu, rien d’écrit (#2151, étape 3)
- contrôle sans écriture (appareil de piste) : refus motivé, rien au journal
- exclusion d’un appareil : MatchCardGiven noir, source de l’appareil (ADR-0104)
- carton noir de la tablette : score et exclusion en une commande, annulation par le moteur
- cyrano et tablette écrivent le match de la consolante par recordScore
- **sessionMatchId**
  - retire le préfixe composite des matchs de tableau

</details>

<details>
<summary><code>src/main/remote/sessionOps.test.ts</code> — 4 tests</summary>

- **updateMatchScore**
  - match d’entraînement sur une arène : score appliqué, pas d’erreur
  - match introuvable partout : erreur « Match non trouvé »
  - match en base : mémoire seulement, jamais terminé par ce chemin (#2175)
  - match déjà terminé (hors arène) : file hors-ligne rejouée sans effet (#2175)

</details>

<details>
<summary><code>src/main/remote/sessionSettings.test.ts</code> — 3 tests</summary>

- **applyCompetitionSettings : tour de poules en cours**
  - tour 1 puis tour 2 : réglages du tour
  - sans formule enregistrée : réglages communs, comme avant
- **applyCompetitionSettings : tableau qui suit un tableau arrêté (ADR-0036, ADR-0048)**
  - chrono et score max du tableau courant : premier, puis celui qui suit

</details>

<details>
<summary><code>src/main/remote/signatureReset.test.ts</code> — 2 tests</summary>

- **onPoolSignaturesReset (ADR-0072)**
  - vide le cache de la poule visée, pas celui des autres poules
  - autres avis : cache intact

</details>

<details>
<summary><code>src/main/remote/socketHandlersInterruption.test.ts</code> — 2 tests</summary>

- **join\_arena : combat interrompu (ADR-0105)**
  - écran : \`interrupted\` sans motif
  - tablette arbitre : motif et combat

</details>

<details>
<summary><code>src/main/remote/socketHandlersSeat.test.ts</code> — 5 tests</summary>

- **%s : une place par piste (ADR-0101)** _(each)_
  - second appareil refusé ; même appareil et spectateur admis
  - sous-pistes distinctes : une place chacune
  - accès multi-points ou entraînement : plusieurs appareils
  - sans authentification : refusé avant de prendre la place
- **accès multi-points coupé (ADR-0101)**
  - déconnecte les appareils en trop

</details>

<details>
<summary><code>src/main/remote/splitPoolRemote.test.ts</code> — 18 tests</summary>

- **poule dédoublée sur les arènes (docs/adr/0074 §8)**
  - démarrage : arènes étendues aux pistes de la poule, premier match de chaque série
  - démarrage : premier match de chaque arène avec l’arbitre de sa série (§5)
  - match chargé en séance : arbitre de sa série, pas la liste des arbitres de la poule (§5)
  - liste de la tablette : la série de la piste, dans l’ordre des numéros
  - tireur en piste ailleurs : l’arène attend, puis se relance quand l’autre finit
  - l’autre arène quitte son match sans le finir : l’arène en attente se relance
  - l’autre arène libère son match (réassigné ailleurs) : l’arène en attente se relance
  - match pas encore chargé réassigné sur une autre piste : arbitre de sa série (§5)
  - l’ordre « intelligent » du serveur ne s’applique pas : ordre des numéros de la série
  - score de fin de match : par recordScore, comme une poule ordinaire
  - un match bloqué attend : l’arène prend le suivant de sa série
  - série jouée : l’arène se libère sans prendre les matchs de l’autre série
  - répartition des poules en séance : les arènes de la poule ne sont pas libérées
  - pistes changées en séance (4-6) : la série suit sa nouvelle arène, créée au besoin (§4)
  - créneau OPP2 : la série de l’arène, avec sa piste
  - planning du tireur : la piste de chaque match
  - tableau des pistes : la poule entière se déplace sur ses N nouvelles pistes
- **poule ordinaire : créneau OPP2 inchangé (docs/adr/0074 §8)**
  - pas de piste de série dans le créneau

</details>

<details>
<summary><code>src/main/remote/stripHandover.test.ts</code> — 8 tests</summary>

- **stripHandover — travail en attente et piste libérée (#1878)**
  - poule sans piste : accueillie sur une piste hors de la plage de l’épreuve
  - épreuve sur les pistes 3–4 : la poule sans piste attend, jamais placée sur une piste masquée
  - piste indisponible au plan en base, même inconnue du serveur (docs/adr/0015)
  - piste sous la plage de l’épreuve ou indisponible
  - poule en file derrière une piste occupée : installée sur la piste libre, qui la garde
  - match de tableau en file derrière une piste occupée : déplacé sur la piste libre
  - sans séance : rien n’attend
  - arènes : piste, statut, match chargé et touche saisie (onglet Salle, #2706)

</details>

<details>
<summary><code>src/main/remote/stripPlan.test.ts</code> — 4 tests</summary>

- **visibleArenas**
  - masque les arènes avant la piste de départ
  - tout visible par défaut
- **envoi du plan au serveur distant (docs/adr/0015)**
  - pushStripPlan : plan relu en base, sans date
  - watchStripPlans : strips:changed → serveur de l’épreuve ; autres signaux ignorés

</details>

<details>
<summary><code>src/main/remote/teamArena.test.ts</code> — 16 tests</summary>

- relais FIE complet : 9 relais par la tablette, rencontre terminée, rejeu sans écart
- relais au-delà du palier : refusé par le moteur, motif rendu à la tablette, rien d’écrit
- égalité au tableau à la fin du dernier relais : draw\_needs\_winner, rencontre non décidée
- égalité au tableau au dernier relais : priorité choisie à la tablette (t.41.5), rencontre décidée
- carton de relais : escalade par giveRelayCard, palier dépassé d’un rouge, rejeu sans écart
- carton noir de relais (escrime olympique) : tireur retiré, équipe exclue, rencontre décidée
- carton E (arène Sabre Laser) : giveTeamCard, équipe étrangère refusée (#2183), noir accepté (#2186)
- carton P (relais FIE) : rouge P, noir P confirmé (t.124 d’août 2026) puis rencontre décidée (#2227)
- carton P : refusé quand l’appareil maître fait foi, absent en Sabre Laser (#2227)
- matchs à suivre (ADR-0044 amendée le 2026-12-11, #2667) : 2 relais à 2 touches, cible 4 lue dans la rencontre
- mode « points » du Sabre Laser : cible de la règle générale, palier × nombre de relais (ADR-0044 amendée)
- team\_card\_cancel : réglage coupé, refusé ; activé, toutes armes (§ 1)
- jamais réglé : activé par défaut (§ 8)
- réglage actif : état diffusé, puis rediffusé après annulation (§ 8)
- team\_card\_cancel : carton P, le dernier de la rencontre (§ 1)
- team\_card\_cancel : tireur en piste du relais (ADR-0028 § 1)

</details>

<details>
<summary><code>src/main/remote/teamArenaSync.test.ts</code> — 5 tests</summary>

- carton de relais donné à l’écran : arène relue et diffusée
- relais enregistré à l’écran : relais suivant, score en direct remis à zéro
- carton P donné à l’écran, noir P compris : rencontre décidée sur l’arène
- carton E donné à l’écran (Sabre Laser) ; rencontre non affichée : rien de diffusé
- commande venue de la tablette : une seule diffusion, pas de doublon après le signal

</details>

<details>
<summary><code>src/main/remote/trainingLobby.test.ts</code> — 17 tests</summary>

- **TrainingLobby (#1500)**
  - occupe une piste : un autre client est refusé
  - liste : occupée pour les autres, « mine » pour le propriétaire
  - libération après 3 minutes sans activité
  - l'activité repousse l'expiration
  - release : seulement par le propriétaire ; releaseAll libère tout
  - takeover : prend la piste d’un autre client et libère sa propre piste précédente
  - changer de piste libère la précédente
- **routes du lobby entraînement (#1500)**
  - sert la page /entrainement-lobby
  - hors entraînement : état vide, occupation refusée
  - liste les pistes principales (sans sous-pistes) avec leur occupation
  - transmet le thème des écrans d’entraînement (défaut sombre)
  - prévient le kiosk quand une piste est prise puis libérée
  - piste occupée : 409 arena\_occupied pour un autre client
  - takeover : reprend une piste occupée, l’ancien client est refusé ensuite
  - takeover hors entraînement : refusé
  - validation : piste inconnue 404, client invalide 400
  - release libère la piste (ou toutes sans numéro)

</details>

<details>
<summary><code>src/main/remoteLifecycle.test.ts</code> — 7 tests</summary>

- **cycle de vie du serveur distant (#1341, #1981)**
  - serveur absent : pas d’adresse
  - listNetworkInterfaces propose toujours 0.0.0.0 en premier
  - **reloadRemoteServer (rechargement à chaud)**
    - serveur absent
    - port invalide refusé sans redémarrage
    - port d’un autre serveur refusé
    - change port et interface, met à jour le registre (même instance conservée)
    - échec du redémarrage : registre inchangé

</details>

<details>
<summary><code>src/main/remoteLifecyclePort.test.ts</code> — 8 tests</summary>

- **startRemoteServer : port tenu par un autre programme**
  - webpack serve sur 127.0.0.1:P, écoute demandée sur 0.0.0.0:P : repli sur le port suivant
  - port pris entre le sondage et l’écoute : nouvelle tentative sur le port suivant, serveur raté nettoyé
  - échec persistant : port\_in\_use, rien au registre, serveurs nettoyés
  - autre erreur d’écoute : message conservé, serveur nettoyé, registre vide
  - après un échec, un nouveau démarrage est possible (pas d’état résiduel)
  - refus rendu au contrat par le code port\_in\_use avec le port
- **reloadRemoteServer : port tenu par un autre programme**
  - refusé port\_in\_use sans toucher à l’écoute courante
- **horaire annoncé republié : announcedScheduleChanged (docs/adr/0079 §9)**
  - prévient le serveur de chaque épreuve du plan, ignore celles sans serveur

</details>

<details>
<summary><code>src/main/remotePort.webhook.test.ts</code> — 1 test</summary>

- **sendWebhookMessage**
  - refuse http, l’hôte local et le réseau privé

</details>

<details>
<summary><code>src/main/remoteRegistry.dtCallAck.test.ts</code> — 1 test</summary>

- **appel du DT acquitté : tablette prévenue (ADR-0059 §2)**
  - serveur de l’épreuve seulement, à l’acquittement seulement

</details>

<details>
<summary><code>src/main/remoteScoreServer.restart.test.ts</code> — 2 tests</summary>

- **RemoteScoreServer.restart**
  - nouveau port, session et pistes conservées
- **RemoteScoreServer.start : port tenu par un autre programme (#2423)**
  - 127.0.0.1 tenu, écoute sur 0.0.0.0 : EADDRINUSE puis stop() sans erreur

</details>

<details>
<summary><code>src/main/remoteScoreServer.security.test.ts</code> — 42 tests</summary>

- **RemoteScoreServer**
  - **route /api/auth/login/:arenaId**
    - retourne 401 si PIN incorrect pour une arène avec mot de passe
    - retourne succès si mot de passe correct (stocké hashé via setArenaPassword)
    - retourne succès si arène sans mot de passe
  - **rate limiting score**
    - checkScoreRateLimit retourne true pour le premier appel
    - checkScoreRateLimit retourne false après SCORE\_RATE\_LIMIT appels
    - SCORE\_RATE\_LIMIT est défini et \> 0
  - **P0 : actions mutantes protégées par l'auth d'arène**
    - POST /api/arenas/:arenaId/%s refuse sans cookie (401) _(each)_
    - POST /api/arenas/:arenaId/score accepte avec un cookie valide
    - POST /api/session/%s réservé au loopback (403) _(each)_
    - POST /api/session/stop accepté depuis le loopback
    - POST /api/sync refuse sans cookie (401)
    - socket arena\_control refusé sans cookie, sans avoir rejoint l'arène
    - socket arena\_control accepté avec cookie valide
    - socket arena\_control toggle\_swap reste autorisé pour l'écran d'arène
    - **événements team\_\***
      - %s refusé sans cookie _(each)_
      - team\_touch accepté avec cookie, points invalides ignorés
      - **relais FIE (#1086)**
        - touche simple uniquement (pas de zones hors mode points)
        - état public : cumul, palier du relais, cible, motifs de carton
  - **P1 : anti force brute**
    - hash scrypt salé : deux hash du même mot de passe diffèrent et se vérifient
    - refuse un mot de passe de moins de 8 caractères (arène et appel), vide autorisé
    - X-Forwarded-For ignoré : un en-tête aléatoire ne contourne plus la limite par IP
    - X-Forwarded-For lu seulement si trustProxy activé
    - limite par arène : 20 tentatives/min tous clients confondus
    - blocage progressif après 5 échecs, même après la fenêtre d'une minute
    - un succès remet à zéro les échecs de l'IP
    - jeton expiré côté serveur refusé
    - nombre de jetons plafonné par arène
  - **P2 : durcissement réseau / DoS**
    - isAllowedOrigin : même hôte / LAN acceptés, origine externe refusée
    - POST avec Origin étrangère refusé (403), Origin même hôte accepté
    - limite JSON réduite sur les routes de connexion
    - /api/debug réservé à la machine hôte
    - refuse au-delà de 30 sockets simultanées par IP, libère à la déconnexion
    - déconnecte une socket qui inonde le serveur d'événements
    - client:register enregistre l'IP de la socket, pas X-Forwarded-For
  - **#993/#995/#997 : DoS socket et XSS**
    - %s avec données nulles : aucune exception _(each)_
    - sanitizeAnnouncement : balises retirées, carton inconnu normalisé
    - journal : numéro de piste non numérique refusé (400)
    - ecran : identifiant valide, la page de l’écran public est servie
    - %s : identifiant de compétition hors format refusé (400) _(each)_
  - **#989 : espace formateurs**
    - fermé tant que non activé / sans mot de passe
    - login puis commentaire enregistré ; sans cookie → 401
    - mauvais mot de passe refusé

</details>

<details>
<summary><code>src/main/remoteScoreServer.test.ts</code> — 90 tests</summary>

- **RemoteScoreServer**
  - **démarrage du serveur**
    - construit une instance sans erreur
    - reprend la langue de l'application dès la création (#1213)
    - getServerUrl retourne une URL avec le bon port
    - getLocalIPAddress retourne une chaîne non vide
    - start() appelle server.listen
    - stop() appelle server.close
  - **arenaEventBuffer**
    - le buffer est initialement vide pour toutes les arènes
    - pushArenaEvent ajoute un événement dans le buffer
    - EVENT\_BUFFER\_MAX limite la taille du buffer
    - EVENT\_BUFFER\_TTL\_MS est supérieur à 60 secondes
  - **persistArenaState**
    - n'appelle pas saveArenaState si pas de session
    - appelle saveArenaState si une session est active
  - **plan des pistes partagé (#1501)**
    - masque les arènes hors intervalle et diffuse le plan
  - **kiosk:data (#1152)**
    - regroupe les notifications sur 300 ms
    - s’abonne aux écritures de la base et se désabonne à l’arrêt
  - **broadcastDashboardUpdate (#1069)**
    - ne relit pas la base quand aucun dashboard n’est abonné
    - diffuse aux dashboards abonnés
  - **horodatage des touches pour le replay (#1074)**
    - conserve la date des événements déjà vus et date les nouveaux
  - **horaire annoncé sur le réseau (docs/adr/0079 §9)**
    - sans session ou en entraînement : aucune heure
    - bloc annoncé de la piste (le numéro de piste est celui de l’arène)
    - announcedScheduleChanged : relit la nouvelle version, relance le kiosque et chaque arène
    - announcedScheduleChanged : rien à rediffuser aux arènes hors session, le kiosque relit
  - **fin estimée de phase (#1077), lecture locale seulement (docs/adr/0079 §9)**
    - le snapshot dashboard du réseau ne porte plus de fin estimée
    - computePhaseEta (outil MCP local) : ETA basée sur les durées réelles
    - tableau : seul le tour en cours est estimé, sur les pistes de la session
    - ajouter des pistes en cours de session crée les arènes
  - **liste des arbitres de session**
    - inclut les arbitres ajoutés après le démarrage de la session
    - ne lit pas la base en mode entraînement
  - **ordre des matchs public (#911) et arbitre de poule (#908)**
    - expose uniquement noms, ordre, statut et scores, sans authentification
    - poule ordinaire : ni piste par match ni pistes de poule
    - poule dédoublée : piste de chaque match et pistes de la poule (docs/adr/0074 §8)
    - pool-data : pistes de la poule dédoublée, rien pour une poule ordinaire
    - la liste tablette porte l'arbitre de la poule quand le match n'en a pas
  - **carton noir (paramètre compétition)**
    - désactivé par défaut et exposé via /api/session
    - /api/session sert les réglages Sabre Laser du contexte (ADR-0056)
    - updateBlackCardEnabled active le flag et le diffuse aux arènes
  - **score max et repos issus des paramètres (#1125 #1134)**
    - épée : score max poules / tableau des propriétés, pas 15
    - formule personnalisée : score max du tableau appliqué aux matchs de tableau
    - tableau illimité (0) : pas de notification de fin
    - Laser Sabre : 15 inchangé
  - **piste assignée aux poules (pool.strip)**
    - nouvelle session : retour à un appareil par piste (ADR-0101)
    - poule assignée piste 3 → match sur arena3, pas arena1
    - piste au-delà du nombre configuré → arènes étendues
    - sans piste → ordre des poules sur pistes libres
  - **plusieurs poules sur la même piste (#1826)**
    - poule suivante affichée en entier quand la première est terminée
    - poule en file jouée depuis la liste : son entrée de file n’est pas rejouée
  - **réassignation manuelle de piste (#1037)**
    - match réassigné en tête de liste de la piste cible, retiré de la piste source
    - rapières : seuls les matchs de la vague active sont proposés aux tablettes (#1118)
    - rapières : vagues terminées, plus aucun match de poule proposé (#1118)
    - rapières : une sous-piste par tablette, matchs non partagés entre sous-pistes (#1118)
    - rapières : sous-piste authentifiée avec le jeton de la piste (#1118)
    - les réassignations suivantes se rajoutent par le haut
    - joué ensuite, puis la piste reprend sa propre poule
    - **plusieurs tablettes sur une piste de poule, hors rapières (#2300)**
      - une deuxième tablette arbitre un autre match sans couper celui de la piste
      - match préchargé sur la piste pris par la sous-piste : la piste passe au suivant
      - tablette de la piste partie : la suivante reprend la piste
      - piste de tableau : pas de sous-piste
  - **arbitre des matchs de tableau assigné depuis l'appli (#977)**
    - arbitre transmis au match chargé sur la tablette
    - changement d'arbitre → match en cours mis à jour
    - arbitre retiré → plus d'arbitre sur la tablette
    - mode expert : tous les arbitres affichés
    - match en file d'attente : arbitre porté
  - **annulation carton noir depuis la tablette**
    - réglage « carton noir » décoché : le noir de la tablette compte quand même (ADR-0028)
    - carton noir : appel du DT levé dans le registre du moteur, identifiants seulement (ADR-0059 §1)
    - égalité finale : le tireur prioritaire tiré (coin\_flip) gagne (#1442)
    - score refusé par le moteur : 409, rien d’écrit ni terminé (#2151)
    - feuille de poule : score refusé → 409, égalité sans vainqueur comprise (#2151)
    - vainqueur et bornes via les règles partagées (#1829)
    - appareil de piste maître en ligne : carton noir de la tablette refusé (#1829)
    - liste le carton noir de l'arène
    - annule : réintègre le combattant, rouvre le match avec son score et rend ses matchs jouables
    - commande refusée : 409, rien d’écrit ni rouvert (#2134)
    - refuse l'annulation d'un carton noir en tableau
    - 404 pour une autre arène
  - **appel distant (#919)**
    - refuse la connexion tant que le DT n'a pas défini de mot de passe
    - refuse un mot de passe incorrect et ne stocke pas le mot de passe en clair
    - liste tireurs/arbitres uniquement avec un cookie valide
    - pointe un tireur présent (statut P) et un arbitre disponible
    - n'écrase pas un statut sportif (éliminé)
    - ferme l'appel hors phase CHECKIN
    - invalide les sessions quand le mot de passe change
  - **finishPoolMatch (saisie dans l'application)**
    - conserve le drapeau forfait sur le perdant (#1144)
    - sans statut spécial : score simple, aucun drapeau
- **mode démo (session d’entraînement)**
  - joue seule les matchs de chaque arène jusqu’à la fin et alimente l’historique
  - simule l’arme choisie : Laser restreint à la zone C → scores par tranches de 5
- **salves dans l’historique d’entraînement (docs/adr/0056)**
  - combat fini : salves de la tablette gardées dans l’historique, seulement si comptées
- **cartons dans l’historique d’entraînement (docs/adr/0094)**
  - combat fini : cartons de l’arène gardés dans l’historique, seulement s’il y en a ; carton annulé non compté
- **acquittement de l’appel du DT vers la tablette (docs/adr/0059 §2)**
  - acknowledgeDTCall émet arena:{id}:dt\_call\_ack à la tablette de la piste
- **inversion rouge/vert de la piste (tablette, afficheur)**
  - toggle\_swap accepte un booléen explicite (tablette) ou bascule (afficheur)
- **inversion rouge/vert d’un seul écran**
  - commande envoyée à l’écran visé, mémorisée par screenId, piste inchangée

</details>

<details>
<summary><code>src/main/repoLocation.test.ts</code> — 1 test</summary>

- **emplacement du dépôt GitHub (#1940)**
  - aucune référence aux anciens dépôts dans le code et le plugin

</details>

<details>
<summary><code>src/main/rowsToXlsx.test.ts</code> — 2 tests</summary>

- **rowsToXlsx**
  - aller-retour : texte avec caractères spéciaux, nombres et cellules vides
  - retire les caractères interdits en XML

</details>

<details>
<summary><code>src/main/secretVault.test.ts</code> — 1 test</summary>

- **writeSecretFile**
  - deux écritures simultanées du même fichier réussissent et laissent un contenu complet

</details>

<details>
<summary><code>src/main/splash.test.ts</code> — 6 tests</summary>

- **splash : langue mémorisée (#1341)**
  - fr par défaut sans fichier
  - aller-retour de la langue enregistrée
  - fichier corrompu : repli sur fr
  - splash activé par défaut
  - désactivation du splash conserve la langue
  - closeSplash sans fenêtre appelle le rappel immédiatement

</details>

<details>
<summary><code>src/main/station/adminPasswordPackaging.test.ts</code> — 10 tests</summary>

- **unité d’initialisation (ADR-0075 § 2 et 3)**
  - lancée avant le service, sous bpm, sans rien figé dans l’image
  - mot de passe sur la console locale seulement : sortie standard sur tty, jamais au journal
  - l’unité s’exécute après getty (écran non effacé) et marque l’image
  - le service exige l’initialisation et marque l’image (avertissement sans mot de passe par défaut)
  - le .deb embarque l’unité et la commande de réinitialisation
- **bpm-escrime-server --reset-admin-password (ADR-0075 § 4)**
  - autre argument : refusé (code 2), rien lancé
  - pas root : refusé (pas de réinitialisation sans accès root), rien lancé
  - root : service arrêté, commande lancée sous bpm, mot de passe sur la sortie du terminal, service relancé
  - refus de la commande : code 1 conservé, service quand même relancé
  - aucune redirection du mot de passe vers un fichier ou un journal

</details>

<details>
<summary><code>src/main/station/applyUpdateScript.test.ts</code> — 35 tests</summary>

- **bpm-escrime-apply-update**
  - rien à faire sans fichier déposé
  - SHA-256 incorrect : refusé, rien installé, fichier écarté
  - sans paquet précédent conservé : refusé (pas de mise à jour sans retour arrière)
  - mise à jour réussie : installée, redémarrée, devient le paquet courant, précédent gardé
  - service jamais « prêt » : retour arrière, le paquet précédent redevient courant
  - installation échouée : retour au paquet précédent
  - sans marqueur de sauvegarde : refusé (jamais d’installation sans sauvegarde préalable)
  - staging/rollback ou leur parent détournés (autre propriétaire) : refusé, rien installé
  - parent root, dossiers du service seulement pour bpm (image)
  - interrompu après l’installation : le dépôt reste, le relancer termine la mise à jour
  - coupure entre le mv et le nettoyage : la relance ne perd pas le paquet précédent
  - la marque attendue est bien celle que le moteur écrit au démarrage
  - la cause est écrite au journal ordinaire : refus, installation, retour arrière
  - compte auteur au journal ordinaire : installée, annulée, identifiants seulement (ADR-0096 § 5)
  - marqueur sans compte ou piégé : « inconnu », jamais de caractère exotique au journal
  - FIFO à la place du dépôt : refusé sans bloquer l’assistant
  - copie du paquet précédent impossible : refusé, rien installé
  - relance après coupure puis service muet : le paquet courant redevient celui qui tourne
  - retour arrière : les données du poste ne sont pas touchées
  - même version redéposée sans previous.deb : refusé (aucun retour arrière possible)
  - le SHA-256 est vérifié sur la copie réservée à root, pas sur le dépôt
  - retour arrière coupé pendant la copie : jamais de paquet tronqué (copie atomique)
  - « prêt » attendu après le redémarrage demandé, pas avant l’installation
  - dépôt remplacé par un lien symbolique : refusé, rien installé
  - paquet précédent remplacé par un lien symbolique : refusé
  - installe la copie réservée à root, pas le fichier du dépôt
  - délai par défaut de 120 s et journal ordinaire (logger), pas de journal de sécurité
- **packaging du serveur Pi (docs/adr/0095 § 1, § 2, § 3, § 8)**
  - le .deb embarque l’assistant et les unités ; l’étage pi-gen ne copie aucun code
  - service : --server, utilisateur bpm, redémarrage sur échec, sans xvfb
  - image : SSH désactivé, aucun mot de passe ni clé, staging et rollback réservés à root
  - unattended-upgrades : correctifs de sécurité Debian seulement
  - activation : initialisation, service, unité path et unattended-upgrades
  - base Raspberry Pi OS Lite arm64, sans bureau ni dépendance d’affichage en plus
  - journal du service dans journalctl : aucune redirection de sortie
  - image arm64 exportée : .deb arm64 exigé, étage BPM exporté

</details>

<details>
<summary><code>src/main/station/closeGuard.test.ts</code> — 6 tests</summary>

- **confirmation de fermeture du poste serveur (#2483)**
  - sessions listées par heure de connexion ; Annuler par défaut et à Échap
  - croix : Annuler garde l’application, aucun poste client déconnecté
  - Fermer quand même : postes clients déconnectés, puis arrêt sans nouvelle question
  - Quitter (menu, raccourci) pendant une question en cours : une seule question
  - sans session, sans fenêtre (--headless), macOS à la croix : pas de confirmation
  - installation d’une mise à jour : arrêt sans confirmation (allowQuit)

</details>

<details>
<summary><code>src/main/station/dockerImage.test.ts</code> — 5 tests</summary>

- **docker/Dockerfile : image du serveur du poste**
  - lance le serveur du poste sans écran sur le port 8065, données dans /data
  - télécharge le binaire Electron pendant la construction et le vérifie
  - porte le nom d'image documenté (ADR-0029)
  - s'exécute sous un utilisateur non root
  - Compose : réseau de l'hôte (sinon les postes de la salle sont refusés), volume bpm-data

</details>

<details>
<summary><code>src/main/station/piImageWorkflow.test.ts</code> — 13 tests</summary>

- **workflow « Image Raspberry Pi »**
  - appelable par la release et lançable à la main, avec un tag en entrée
  - droits minimaux : lecture par défaut, écriture sur le seul job qui joint l’image
  - tag stable vX.Y.Z seulement : jamais d’image pour dev ou rc (ADR-0095 § 7)
  - pi-gen épinglé par SHA complet : sans variable, le job s’arrête
  - le .deb vient de la release et sa somme SHA-256 publiée est vérifiée (arm64)
  - l’étage reçoit le .deb là où pi-gen le lit, avec la configuration du dépôt
  - une seule image, nommée par la version, avec sa somme, jointe à la release
  - refuse un tag dev ou rc : l’expression du workflow, exécutée
  - aucun second build du logiciel dans le workflow
  - jeton limité aux deux étapes qui l’utilisent, pas au code tiers de pi-gen
  - actions épinglées par SHA, aucun secret affiché
- **build.yml : image après la release stable**
  - appelle le workflow avec le tag de la release, après sa création
  - un échec de l’image ne retient ni la release ni la montée de version de dev

</details>

<details>
<summary><code>src/main/station/serverBackups.test.ts</code> — 35 tests</summary>

- **liste**
  - copies des deux dossiers, avec leur sorte ; hors image : unavailable
- **restauration**
  - copie de sécurité d’abord, remplacement, journal avec compte, redémarrage
  - aucun chemin accepté : nom hors liste ou avec chemin → refus, rien touché
  - épreuve ou serveur distant occupé : refus restore\_busy, rien touché
  - autre session connectée : refus ; la session de l’appelant (par son identifiant de session) est exclue
  - session ou épreuve apparue pendant la copie de sécurité : recontrôlée avant de remplacer
  - copie de sécurité impossible : refus, aucun remplacement
  - copie inutilisable (RestoreCopyError) : refus avec motif, pas de redémarrage
  - hors image : refus journalisé avec le compte, sans le nom saisi
  - échec après fermeture de la base : le service redémarre quand même
  - rotation après remplacement : garde 3 copies et JAMAIS la copie choisie
  - journal : un refus porte le compte et le nom de la copie trouvée dans la liste
  - rotation aussi après un refus de copie inutilisable : jamais plus de 3 copies de sécurité
  - comptes du poste non touchés par une restauration
  - journal : un refus porte le compte auteur, jamais le nom saisi par le client
- **sauvegarde à la demande (ADR-0107)**
  - copie datée dans a-la-demande/, nom retourné, relue par la liste avec kind manual
  - sans refus si le serveur est utilisé : épreuve ouverte, autre session
  - rotation : 10 gardées et JAMAIS la copie créée, même horloge reculée
  - espace insuffisant (moins de 3 fois la base) ou mesure indisponible : backup\_no\_space, aucune copie
  - échec d’écriture : write\_failed, aucun fichier partiel, message brut jamais transmis
  - hors image : unavailable, refus journalisé avec le compte seul
  - rotation : les plus anciennes sont retirées, les 10 plus récentes gardées (horloge normale)
  - espace mesuré sur le dossier de sauvegarde, créé avant la mesure ; saveAsync avant l’export
  - dossier impossible à créer : write\_failed, journalisé avec le compte, sans chemin
  - refus et échec journalisés avec le compte (sans copie : compte seul)
  - rotation en échec : la copie écrite reste, la création réussit
  - jamais en même temps qu’une restauration, dans les deux sens (restore\_busy)
  - journal : compte auteur et nom de la copie, identifiants seulement
  - une copie à la demande se restaure comme les autres (nom relu dans la liste)
- **câblage du processus (ADR-0106 § 5)**
  - sortie à code non nul, relancée par le service (Restart=on-failure)
  - serveur distant actif (épreuve, entraînement) : refus câblé sur le registre
  - mise à jour en attente : contrôle relié à updatePending
  - espace et taille de la base : reliés à measureDisk et à la base du poste
  - sessions connectées : contrôle relié à la liste des sessions du serveur web
  - épreuve ouverte ou servie : contrôle relié à isCompetitionBusy

</details>

<details>
<summary><code>src/main/station/serverUpdate.test.ts</code> — 20 tests</summary>

- **choix du paquet (règle pure)**
  - arm64 .deb avec SHA-256 publié ; rien sinon
- **getServerUpdate (info)**
  - version stable plus récente : proposée avec le nom du paquet
  - canal dev jamais proposé : pré-release ignorée
  - release déjà installée ou plus ancienne : aucune mise à jour
  - release sans paquet arm64 vérifiable : refusée, pas ignorée
  - dépôt injoignable : update\_unreachable
  - sans check : version installée seulement, aucune requête réseau (pas de vérification en tâche de fond)
  - dépôt injoignable : journalisé
  - hors image : non pris en charge, aucune requête réseau
- **installServerUpdate : dépôt pour l’assistant root**
  - télécharge, vérifie, sauvegarde, puis dépose pending.deb en dernier
  - compte auteur : écrit dans le marqueur et au journal ordinaire, identifiants seulement (ADR-0096 § 5)
  - compte au format douteux : « inconnu » (aucun texte libre dans le marqueur)
  - refus : le compte auteur est au journal
  - SHA-256 incorrect : rien déposé, sauvegarde non lancée
  - sauvegarde en échec : rien déposé
  - URL hors liste de confiance : refusée avant tout téléchargement
  - téléchargement en échec : rien déposé
  - aucune mise à jour : update\_none
  - dépôt déjà occupé par une mise à jour en cours : refusé, rien écrasé
  - le moteur n’installe rien : aucun appel de dpkg, systemctl ni processus

</details>

<details>
<summary><code>src/main/station/serverUpdatePort.test.ts</code> — 5 tests</summary>

- **mise à jour du serveur : branchement réel**
  - image : dépôt dans \<base\>/update et sauvegarde datée faite avant, pending.deb en dernier
  - sans BPM\_ESCRIME\_IMAGE : non pris en charge, aucune requête, aucun dépôt
  - base par défaut : /var/lib/bpm-escrime, relue par l’assistant root
  - liste des releases lue en pages de 30 (pas seulement la première page par défaut)
- **mise à jour en attente (docs/adr/0106 § 3)**
  - dépôt update/ non vide = en attente ; absent ou vide = non

</details>

<details>
<summary><code>src/main/station/stationServer.test.ts</code> — 43 tests</summary>

- désactivé par défaut : port 8065, HTTPS, rien n’écoute
- activé : écoute sur le port demandé, réglages enregistrés, arrêt à la désactivation
- port pris : port libre suivant
- ports des serveurs distants réservés : sautés
- serveur unique : connexion des comptes et /api, rien d’autre
- démarrage impossible : codes du catalogue (port\_in\_use, internal), rien n’écoute
- HTTPS : empreinte du certificat du poste
- réglages enregistrés appliqués au démarrage de l’application
- option « au démarrage » : mode serveur activé et démarré à chaque lancement
- sans compte : connexion fermée
- identifiants faux refusés ; justes : jeton et cookie, /api servi
- origine du handshake : cookie valide, autre origine refusée ; même hôte accepté (ADR-0060 lot 4)
- mot de passe changé ou compte supprimé : sockets fermés, jeton refusé
- tentatives limitées comme pour les arènes : 429 après plusieurs échecs
- pointage d’un compte : journal au nom du compte (source station), code d’échec stable
- refus d’un compte sur le vrai /api : une ligne dans station-audit.log (ADR-0054 § 8)
- désactiver le mode serveur ferme les connexions des postes clients
- seau à jetons par socket : ouverture d’une épreuve servie, rafale démesurée fermée (#2727)
- sessions connectées (compte, adresse, heure) ; arrêt : postes clients renvoyés au poste seul
- données complètes pour un compte, sans le masquage des noms du réseau public
- application web : / protégée, /login servi en --server seulement (ADR-0060 lot 5)
- application web absente hors --server : / et /login non servis
- allume le serveur sans écrire station-server.json
- runOverride jamais écrit : update ne persiste que les réglages enregistrés
- --server avec startAtLaunch enregistré : le fichier n’est pas réécrit au démarrage
- --server : update ne déplace pas le serveur de la ligne de commande
- --server : compte initial admin / admin — pas de jeton tant que le mot de passe par défaut est là
- hors --server : pas de route de changement du mot de passe initial
- hors --server : apply ne crée aucun compte initial
- --server : échecs répétés sur la route de changement → refus (LoginGuard partagé)
- --server-http : HTTP seulement sur la boucle locale, même si une autre interface est demandée
- --server : refus dès la connexion hors du réseau autorisé, jeton valide ou non, WebSocket compris
- --server : plage de l'assistant appliquée sans redémarrage, connexion ouverte hors plage fermée (ADR-0099 § 5)
- --server : l'assistant, appelé par le vrai /api, reçoit l'adresse du navigateur (docs/adr/0099 § 3)
- --server en HTTPS : écoute sur la boucle locale et les interfaces privées, rien d’autre
- hors --server : aucune garde réseau, le serveur du poste reste inchangé (ADR-0029)
- --server : verrou de 15 min par compte et adresse, journal de démarrage
- admin ouvre /api : fonctions du poste servies, dossiers et chemins refusés ou retirés
- admin publie le plan de la journée : kiosque et arènes prévenus, comme depuis l’écran
- connexion refusée et changement : ni l’ancien ni le nouveau mot de passe ne sont journalisés
- texte sans mot de passe : « mot de passe par défaut » seulement
- --server : avertissement dans le journal au démarrage tant que le mot de passe par défaut est là
- image Raspberry Pi : journal « mot de passe à changer », et le moteur ne crée pas admin / admin (ADR-0075)

</details>

<details>
<summary><code>src/main/station/stationServerRun.test.ts</code> — 9 tests</summary>

- **serverRunOverride**
  - rien sans --server ; port par défaut et HTTPS sinon
- **stationStartupReport**
  - adresse et empreinte ; code 1 si le démarrage échoue
- **startStationForRun**
  - démarrage réussi : ligne sur la sortie standard, code 0
  - échec : erreur sur la sortie d’erreur, rien sur la sortie standard, code 1
- **startStationForRun : compte initial à changer**
  - avertissement sur la sortie standard après la ligne de démarrage, seulement si en attente
  - image Raspberry Pi : « mot de passe à changer », sans mot de passe par défaut (ADR-0075 § 5)
  - démarrage en échec : pas d’avertissement sur la sortie standard
- **garde réseau et verrou de --server (ADR-0080)**
  - requête hors du réseau autorisé : 403 permission\_denied, la suite n’est pas appelée
  - interfaces privées actives : adresse publique, boucle locale et IPv6 écartées

</details>

<details>
<summary><code>src/main/station/stationSetup.test.ts</code> — 4 tests</summary>

- **port du poste : plages proposées par les interfaces privées**
  - une plage par sous-réseau actif, lue et écrite dans le dossier du poste
- **station-setup.json**
  - absent : assistant à faire, repli
  - illisible ou plage invalide : repli, jamais « tout »
  - écriture relue sans redémarrage et avis d'écriture

</details>

<details>
<summary><code>src/main/station/stationUpload.test.ts</code> — 18 tests</summary>

- envoi complet : le fichier arrive intact au moteur, fichier temporaire supprimé
- épreuve du préambule transmise à la porte : importFencersArchive
- sans session ou session périmée : 401, corps non lu, quel que soit le type
- 401 sans lecture du corps : réponse reçue alors que le corps annoncé est énorme
- origine absente ou autre avec cookie valide : 403
- type autre qu’octet-stream avec session : 415 ; opération hors liste : 404
- compte sans le droit de l’opération : 403 avant lecture, journal de sécurité
- préambule : longueur \> 1 Mio : 413 ; JSON invalide : 400 ; content interdit : 400
- corps incomplet ou sans fichier : 400, rien d’exécuté
- un seul envoi à la fois : le deuxième reçoit 429 upload\_busy, puis passe
- coupure du client : créneau libéré, fichier temporaire supprimé
- compte révoqué pendant l’envoi : refus après lecture, rien d’exécuté
- au-delà de la taille annoncée maximale : 413 avant lecture
- route absente hors --server
- liste fermée : sept opérations, celle du client web est la même
- garde-fou : toute opération de fichier à \`content\` base64 est servie ou exclue par écrit
- purge au démarrage : les .upload-\* restants sont supprimés
- code upload\_busy du catalogue : conflict

</details>

<details>
<summary><code>src/main/station/stationUploadE2e.test.ts</code> — 7 tests</summary>

- **envoi HTTP de bout en bout (ADR-0110)**
  - route montée après le réseau autorisé et avant tout analyseur de corps
  - .bpm chiffré de plus de 1 Mio : ouvert par la route, même résultat que le moteur direct
  - mauvais mot de passe : même erreur enveloppée que Socket.IO (wrong\_password)
  - purge au démarrage du serveur : les .upload-\* d’un arrêt brutal sont supprimés
  - derrière le réseau autorisé : adresse hors réseau, 403 de la garde, jeton valide ou non
  - Socket.IO : un message de plus de 1 Mo est toujours refusé (connexion coupée)
  - maxHttpBufferSize inchangé sur les serveurs (garde-fou de source)

</details>

<details>
<summary><code>src/main/station/stationUploadRoute.test.ts</code> — 24 tests</summary>

- **route d’envoi : bornes et délais (ADR-0110 § 6, § 7)**
  - fichier temporaire : nom .upload-\<aléa\> dans le dossier des données, mode 0600, supprimé
  - droits 0600 du fichier temporaire pendant l’envoi
  - corps compté en lecture : 413 au-delà, fichier temporaire supprimé, rien d’exécuté
  - ZIP au-delà de la borne d’archive : invalid\_file ; un .bpm de même taille passe
  - inactivité : coupé en 408 enveloppé, créneau libéré, fichier supprimé
  - durée maximale : coupé en 408 même si des octets arrivent
  - les délais de l’envoi ne coupent pas une exécution longue
  - disque plein : write\_failed, moteur jamais appelé sur un fichier tronqué
- **route d’envoi : porte, compte et auteur (ADR-0110 § 4, § 5)**
  - porte complète : scope\_denied et lease\_required avant la lecture du fichier
  - exécution au nom du compte (compte@session) et filtres de sortie de la porte commune
  - droit refusé : une ligne au journal de sécurité, identifiants seulement
  - mot de passe changé ou droit retiré pendant l’envoi : refus après lecture, rien d’exécuté
  - mot de passe du préambule absent des journaux de l’application
- **route d’envoi : centaines de correspondances du club**
  - préambule volumineux (800 correspondances) transmis intact
- **route d’envoi : rien lu avant la porte (ADR-0110 § 4)**
  - sans le droit de l’opération : 403 rendu corps inachevé
  - épreuve hors portée ou bail manquant : refus dès le préambule, avant le fichier
  - valeurs de délai : 30 s d’inactivité, 4 min au total
- **route d’envoi : preuves complémentaires (ADR-0110 § 4, § 5, § 6)**
  - 415, 429 et refus d’origine rendus sans lire le corps, enveloppe d’erreur dans le corps
  - 413 : enveloppe, connexion fermée, aucun fichier restant
  - jeton en en-tête Authorization sans cookie : 401
  - débit par IP : au-delà de la limite, 429 upload\_busy sans lire le corps ; un envoi valide compte pour un
  - débit compté par IP et avant la lecture du corps
  - limite par défaut : 120 requêtes par minute
  - révocation pendant la relecture du fichier : refus, rien d’exécuté

</details>

<details>
<summary><code>src/main/station/stationWeb.test.ts</code> — 8 tests</summary>

- **application web du poste (--server, ADR-0060 lot 5)**
  - / sans session : redirigée vers /login, index non servi
  - / avec une session valide : coquille servie, sans cache
  - cookie inconnu : refusé comme une absence de cookie
  - /login : page sans script en ligne, CSP stricte
  - fichiers du build servis, index.html jamais par la voie statique
- **stationWebDir**
  - dossier retenu : le premier qui contient index.html ; aucun : undefined
- **point d’appel unique (ADR-0060 lot 5)**
  - registerStationWeb n’est appelé que par le serveur du poste
- **configuration Webpack de l’application web (ADR-0060 lot 5)**
  - entrées web et login, cible web, sortie dist/web servie sous /

</details>

<details>
<summary><code>src/main/station/webBundleBudget.test.ts</code> — 4 tests</summary>

- **plafonds du bundle web (ADR-0060 lot 5)**
  - dossier sans web.js : absence signalée (échec du contrôle)
  - mesure : entrée et total JS (cartes .map exclues)
  - entrée ou total au-dessus du plafond : dépassement nommé
  - plafonds connus : entrée 2.6 MiB, total 12.7 MiB

</details>

<details>
<summary><code>src/main/stationAccounts.test.ts</code> — 39 tests</summary>

- **comptes du multi-poste (docs/adr/0029)**
  - sans fichier : aucun compte, mode multi-poste inactif
  - mot de passe haché dans le fichier, jamais renvoyé ni en clair
  - identifiant unique sans casse ni espaces, valide ; mot de passe robuste ; tous les rôles système créables
  - retrait d’une arme : réservé à un compte limité à des armes (ADR-0054 § 3)
  - connexion : identifiant sans casse, mot de passe exact
  - session : 8 h, puis refusée
  - épreuves désignées modifiées sans fermer la session ; mot de passe changé : fermée
  - compte supprimé : sessions fermées, auditeurs prévenus
- **compte initial du mode --server (docs/adr/0060, lot 2)**
  - ensureInitialAccount : crée admin / admin, marqué à changer, si le poste n’a aucun compte
  - ne recrée rien tant qu’un compte existe
  - dernier administrateur protégé : suppression et retrait du rôle refusés (ADR-0096 § 3)
  - retrait explicite de station:admin au dernier administrateur refusé (ADR-0096 § 3)
  - un second administrateur permet de retirer le premier, jamais le dernier (ADR-0096 § 3)
  - fichier vide (\[\]) : le compte initial est créé
  - le fichier rechargé garde le compte admin (rôle lu)
  - changement : mot de passe actuel exigé, « admin » refusé, robuste accepté, marque retirée
  - changement par la voie normale d’un mot de passe lève aussi la marque
  - sans appel d’ensureInitialAccount : aucun compte initial
- **compte initial : fichier existant jamais écrasé (docs/adr/0060)**
  - fichier illisible : rien n’est créé ni écrasé
  - comptes à rôle non reconnu : fichier conservé tel quel
- **compte admin : utilisable seulement en --server (ADR-0060)**
  - poste de bureau : le dernier admin n’est pas protégé (ADR-0096 § 3, amendé)
  - poste de bureau : le compte admin du fichier est invisible, ne se connecte pas, ne se résout pas
  - changement initial refusé hors --server
  - révocation : session ouverte puis changement initial → session fermée
- **fichier version 2 (docs/adr/0054 § 6)**
  - un fichier v1 est lu tel quel : même rôle, mêmes épreuves, portées dérivées
  - une lecture seule ne réécrit pas le fichier v1
  - la première écriture migre en v2 et conserve une copie v1
  - un fichier v2 se relit : rôles, portées, attributions
  - version inconnue ou fichier illisible : aucun compte, jamais d’admin, jamais écrasé
  - le compte initial en v2 reste masqué hors --server
  - le poste local peut afficher le compte admin masqué, sans le rendre utilisable
- **lecture défensive du fichier v2 (docs/adr/0054 §§ 1, 4, 6)**
  - attribution sans date ou auteur, ou permission du poste : écartée
  - rôle personnalisé portant une permission du poste : écarté
  - comptes v1 de tous les rôles système lus et conservés à la migration
- **doute à la lecture = refus ; mise à jour des épreuves (docs/adr/0054 § 6, § 3)**
  - épreuves v1 illisibles ou portées v2 invalides : compte écarté, pas tout le poste
  - le signalement : fichier illisible journalisé
  - update des épreuves conserve les autres portées (piste, arène)
- **rôle admin : tout le poste seulement (docs/adr/0060)**
  - admin limité à une portée refusé à la création et à la mise à jour
- **comptes illisibles : signalés et gardés avant réécriture (docs/adr/0054 § 6)**
  - un compte v2 écarté est signalé, le fichier d’origine copié à la première écriture

</details>

<details>
<summary><code>src/main/stationAdminPassword.test.ts</code> — 9 tests</summary>

- **setAdminPassword (ADR-0075)**
  - premier démarrage : compte admin créé, mot de passe haché, jamais en clair, à changer
  - le mot de passe généré ouvre le compte ; admin / admin ne l’ouvre pas
  - init ne fait rien si le poste a déjà des comptes (aucun réaffichage)
  - reset : nouveau mot de passe, marque « à changer » remise, ancien refusé
  - reset ne recrée pas admin tant qu’un autre compte existe
  - reset sur un poste sans compte : admin recréé, à changer
  - journal de sécurité : création et réinitialisation consignées, sans mot de passe
  - fichier illisible : refus, fichier intact
  - droits et portées inchangés : compte admin système, aucune portée ajoutée (ADR-0075 § 7)

</details>

<details>
<summary><code>src/main/stationAudit.test.ts</code> — 6 tests</summary>

- **journal de sécurité du poste**
  - écrit une ligne JSON par entrée, lisible du seul utilisateur, relue récent d’abord
  - rotation : deux fichiers au plus, l’ancien remplacé
  - à la rotation : lignes de plus de 12 mois supprimées de l’ancien fichier
  - défaut : rotation à 5 Mo
  - au démarrage : lignes de plus de 12 mois supprimées
  - une erreur d’écriture ne bloque jamais l’appelant

</details>

<details>
<summary><code>src/main/trainingPort.test.ts</code> — 10 tests</summary>

- **createTrainingPort : démarrage**
  - enregistre le serveur sous l’identifiant d’entraînement et réserve son port
  - refuse un second démarrage (training\_already\_started)
  - port indisponible : refus remote\_refused, rien n’est enregistré
  - config vocale absente : ignorée (optionnelle)
- **createTrainingPort : thème et démo**
  - applique le thème au serveur d’entraînement
  - ouvre les écrans de démo et les ferme avec la fenêtre principale
- **createTrainingPort : arrêt du serveur d’entraînement / démo**
  - stop libère le port et arrête le serveur
  - stop sans serveur : false
  - fenêtre principale fermée (macOS, app dans le Dock) → serveur arrêté
  - fenêtre principale rechargée (bouton « Arrêter » perdu) → serveur arrêté

</details>

<details>
<summary><code>src/main/updateAssets.test.ts</code> — 24 tests</summary>

- **detectInstallKind**
  - AppImage sous Linux
  - exe portable sous Windows
  - installeur par défaut
- **detectInstallKind — macOS / paquets Linux**
  - macOS : bundle .app dans un dossier inscriptible → macapp
  - macOS : dossier en lecture seule (translocation) → installer
  - Linux hors AppImage : deb sur Debian/Ubuntu, rpm sinon
  - AppImage prioritaire sur le paquet
  - macAppBundle
- **selectUpdateAsset**
  - Windows installé → setup NSIS, jamais le portable
  - Windows portable → portable
  - macOS respecte l’architecture
  - Linux AppImage → AppImage de la bonne arch
  - Linux paquet → deb en priorité
  - macOS .app inscriptible → zip de la bonne arch
  - macOS .app sans zip publié → dmg
  - Linux deb / rpm → format du système, sinon AppImage
  - accepte un asset sans arch
  - null si rien d’adapté
- **replaceExecutableInPlace**
  - remplace le fichier cible (${platform})
  - false si le dossier n’existe pas
- **portableSideBySidePath**
  - nom de l’asset dans le dossier de l’exe courant
  - même nom que l’exe courant ou fichier existant → suffixe
  - nom d’asset hostile ou absent neutralisé
- **isSafePortableCleanup**
  - uniquement un autre .exe du même dossier

</details>

<details>
<summary><code>src/main/updateIntegrity.test.ts</code> — 9 tests</summary>

- **parseSha256Digest**
  - extrait le hash sha256
  - rejette les formats invalides
- **isTrustedDownloadUrl**
  - accepte les hôtes GitHub en HTTPS
  - rejette HTTP, hôtes inconnus et valeurs invalides
- **sha256File / verifyFileSha256**
  - calcule le sha256
  - valide un hash correct
  - rejette un hash incorrect ou invalide
- **toTrustedDownloadUrl**
  - reconstruit l’URL sur l’hôte de confiance
  - refuse autre hôte, http, port, identifiants

</details>

<details>
<summary><code>src/main/updateNativeInstall.test.ts</code> — 6 tests</summary>

- **replaceMacAppBundle**
  - remplace le bundle par celui de l’archive (ditto simulé)
  - archive sans .app → erreur, bundle intact, pas de reste
  - extraction en échec → bundle intact
- **linuxPackageInstallCommand**
  - deb : apt-get via pkexec, sinon dpkg
  - rpm : dnf, zypper, puis rpm
  - null sans pkexec ou chemin relatif

</details>

<details>
<summary><code>src/main/updateReleases.test.ts</code> — 19 tests</summary>

- **parseReleaseBuild**
  - lit le build dans le nom, sinon le tag, sinon le corps
- **pickLatestRelease**
  - canal dev : build le plus élevé, quel que soit l’ordre
  - canal stable : ignore les pré-releases
  - ignore les brouillons ; null si rien
- **parseReleaseVersion**
  - lit X.Y.Z dans le tag, sinon le nom
  - lit le build des pré-releases de maintenance
- **compareVersionPoints**
  - X.Y.Z d’abord, build ensuite
  - version inconnue : build seul
- **branche de maintenance**
  - canal dev : la 3.0.0-dev l’emporte sur un correctif 2.0.1 au build plus élevé
  - canal stable : le correctif 2.0.1
  - un 3.0.0-dev ne se voit pas proposer la 2.0.1
  - un 2.0.0 stable se voit proposer la 2.0.1
  - un testeur 3.0.0-dev.1995 ne redescend pas vers la 3.0.0 (Build #1990)
- **isChannelDowngrade (passage dev → stable)**
  - build dev 2086, canal stable, stable 1986 : retour proposé
  - même version X.Y.Z, build dev plus élevé : retour proposé
  - build rc de maintenance, canal stable : retour proposé
  - canal dev conservé : pas de retour
  - build stable installé : jamais de retour
  - release dev ou stable plus récente : pas un retour

</details>

<details>
<summary><code>src/main/updaterPort.test.ts</code> — 2 tests</summary>

- **updaterPort (ADR-0077)**
  - Windows : désactivé par défaut, activé puis désactivé, autres réglages gardés
  - hors Windows : non pris en charge, écriture refusée, fichier intact

</details>

<details>
<summary><code>src/main/updaterSettings.test.ts</code> — 10 tests</summary>

- **updaterSettings**
  - vérification auto activée par défaut
  - persiste la désactivation
  - JSON invalide → défaut
  - persiste le canal choisi, ignore une valeur invalide
  - resolveChannel : choix utilisateur prioritaire sur le paquet
  - conserve cleanupExe (ancien exe portable à supprimer)
  - répertoire de téléchargement : persisté, absent par défaut
  - isUsableDownloadDir : dossier absolu existant uniquement
  - mise à jour au démarrage : désactivée par défaut, persistée, valeur invalide ignorée
  - mise à jour au démarrage : Windows seulement

</details>

<details>
<summary><code>src/main/webhook.test.ts</code> — 6 tests</summary>

- **webhook (#1269)**
  - ajoute content (Discord) à partir de text (Slack) et conserve les champs
  - ajoute text à partir de content
  - message par défaut si le corps est sans texte
  - refuse une URL non sécurisée sans requête
  - succès sur 204 (Discord) et envoie le JSON avec content
  - échec explicite sur 4xx et sur erreur réseau

</details>

<details>
<summary><code>src/main/windowSecurity.test.ts</code> — 16 tests</summary>

- **isAppUrl (#1148)**
  - prod : file:// du bundle uniquement
  - dev : serveur webpack uniquement
- **isAllowedExternalUrl**
  - https oui, http seulement réseau local, autres schémas non
- **permissionCheckUrl (caméra en production, Mode Club)**
  - origine file:// sans chemin → URL de la page (bundle de production)
  - origine http (dev) inchangée
  - la vérification de caméra réussit depuis la page de production
- **isPermissionAllowed**
  - caméra depuis l’app uniquement, sans micro
  - écriture presse-papier depuis l’app uniquement, jamais la lecture (#1858)
- **configuration Electron (#1148)**
  - fenêtre principale en sandbox avec garde-fous
  - fuses : RunAsNode off, asar seul
  - meta CSP du renderer sans unsafe-inline pour les scripts
  - meta CSP du renderer sans unsafe-inline pour les styles (#1157)
- **CSP de session (#1343)**
  - fenêtre principale : style-src strict
  - impression / PDF : unsafe-inline pour les styles seulement
  - connect-src : self, localhost et GitHub seulement (ADR-0026 : la CSP de l'écran ne change pas)
  - seules les fenêtres de l’application (principale, détachées) sont strictes

</details>

<details>
<summary><code>src/main/xlsxToCsv.test.ts</code> — 2 tests</summary>

- **xlsxToCsv (#1211)**
  - lit chaînes partagées, chaînes en ligne, nombres et cellules manquantes
  - rowsToCsv protège séparateurs et guillemets

</details>

<details>
<summary><code>src/main/zoomShortcuts.test.ts</code> — 5 tests</summary>

- **zoomShortcut**
  - %s _(each)_
  - ignore : %s _(each)_
  - macOS : Cmd, pas Ctrl
- **nextZoomLevel**
  - cran de 0,5 ; remise à zéro
- **attachZoomShortcuts**
  - zoome et retient la touche (ni page ni menu)

</details>

### `src/renderer/services/`

<details>
<summary><code>src/renderer/services/appSettingsMirror.test.ts</code> — 2 tests</summary>

- **installAppSettingsMirror**
  - démarrage : langue et thème écrits, autres réglages seulement s’ils manquent
  - écritures suivies : clés connues seulement, logo effacé

</details>

<details>
<summary><code>src/renderer/services/blackCardReport.test.ts</code> — 5 tests</summary>

- **buildBlackCardEntries (#1829)**
  - match de la sanction : celui qui porte le carton noir en base
  - aucun exclu : rien
  - journal : match, heure et source du retrait sur carton noir (#2190)
  - appel DT : tireur demandé, même pas encore exclu
  - motifs du 4e groupe par règlement

</details>

<details>
<summary><code>src/renderer/services/dateFormat.test.ts</code> — 3 tests</summary>

- **dateFormat**
  - valeur par défaut : locale du système
  - jour/mois et mois/jour imposent une langue au champ date
  - persiste et relit le réglage

</details>

<details>
<summary><code>src/renderer/services/displayVision.test.ts</code> — 3 tests</summary>

- **affichage adapté : vision des couleurs et contraste (#2472)**
  - valeurs admises uniquement ; standard et système par défaut
  - enregistrement : attributs appliqués et relus au démarrage
  - export des paramètres : réglages transférés, valeur inconnue refusée

</details>

<details>
<summary><code>src/renderer/services/dtCallScope.test.ts</code> — 1 test</summary>

- **épreuves suivies pour les appels du DT**
  - onglets ouverts et épreuves du jour, triées, sans doublon

</details>

<details>
<summary><code>src/renderer/services/federalCreation.test.ts</code> — 3 tests</summary>

- **applyFederalImport**
  - inscrit tireurs et arbitres d’un bloc, équipes avec leurs membres
  - rang d’entrée de l’équipe lu dans le fichier : transmis à registerTeam (docs/adr/0044)
  - bloc refusé : un par un, l’entrée invalide seule écartée

</details>

<details>
<summary><code>src/renderer/services/ipcError.test.ts</code> — 3 tests</summary>

- **ipcErrorText (#1159)**
  - code traduit, paramètres de la réponse interpolés
  - texte libre, code inconnu, absence d’erreur
  - chaque code renvoyé par le process principal a sa clé errors.\* (fr)

</details>

<details>
<summary><code>src/renderer/services/logoLibrary.test.ts</code> — 7 tests</summary>

- **logoLibrary**
  - sanitize filtre les entrées invalides et doublons
  - sanitize borne la taille
  - ensureActiveInLibrary migre le logo actif hérité
  - addLogo refuse au-delà du maximum
  - renameLogo ignore un nom vide
  - removeLogo bascule le logo actif
  - logoNameFromFile retire l’extension

</details>

<details>
<summary><code>src/renderer/services/preferences.test.ts</code> — 4 tests</summary>

- **preferences (#2203)**
  - valeurs par défaut sans clé enregistrée
  - écrit et relit sous les clés existantes
  - logo null → clé retirée
  - stockage qui lève (navigation privée) : défauts, aucune exception

</details>

<details>
<summary><code>src/renderer/services/resizeGuard.test.ts</code> — 2 tests</summary>

- **installResizeGuard (#1652)**
  - pose data-resizing pendant le geste et le retire après inactivité
  - dispose retire l’attribut et l’écouteur

</details>

<details>
<summary><code>src/renderer/services/settingsTransfer.test.ts</code> — 5 tests</summary>

- **settingsTransfer**
  - exporte uniquement les clés connues, logos compris
  - aller-retour export → import restaure les valeurs
  - rejette un JSON invalide ou un autre format
  - ignore les clés inconnues et les valeurs invalides
  - nom de fichier daté

</details>

<details>
<summary><code>src/renderer/services/simulatedEventsPersistence.test.ts</code> — 3 tests</summary>

- **persistSimulatedEvents**
  - écrit chaque match par la commande, avec l’épreuve
  - match pas encore en base : réessayé jusqu’à ce qu’il existe
  - moteur absent (unavailable) ou sans épreuve : rien de plus

</details>

<details>
<summary><code>src/renderer/services/slashCommands.test.ts</code> — 15 tests</summary>

- **slashCommands – analyse**
  - parse le nom et les arguments
  - suggère par préfixe
  - garde la suggestion quand l’argument est saisi
  - résout la sélection : gabarit, saisie ou complétion
  - toutes les commandes ont une description i18n
- **slashCommands – exécution**
  - /update sans bureau (navigateur, vue DT) : indisponible, rien d’appelé
  - /update quiet active le mode silencieux, /update quiet off le coupe
  - /update vérifie et signale une version disponible
  - /update channel et /update auto
  - /remote start ouvre la phase et émet l’événement
  - /remote exige une compétition ouverte
  - /remote status donne l’URL
  - /phase, /open, /theme, /lang
  - commande inconnue → erreur
  - une exception devient un message d’erreur

</details>

<details>
<summary><code>src/renderer/services/uiDensity.test.ts</code> — 3 tests</summary>

- **densité d’affichage (#1541)**
  - valeurs admises uniquement, standard par défaut
  - enregistrement : attribut appliqué et relu au démarrage
  - tokens.css : variables de densité compacte et confortable

</details>

<details>
<summary><code>src/renderer/services/uiScale.test.ts</code> — 3 tests</summary>

- **taille du texte de l’interface (#1156)**
  - valeurs admises uniquement, 100 % par défaut
  - enregistrement : variable CSS appliquée et relue au démarrage
  - tokens.css : racine en fonction de --ui-scale, échelle --fs-\*, contraste élevé

</details>

### `src/renderer/hooks/`

<details>
<summary><code>src/renderer/hooks/clientStationDay.test.tsx</code> — 2 tests</summary>

- **journée multi-épreuves sur un poste client (#2725)**
  - poste seul : arbitres occupés, absences et heures prévues lus
  - poste client : aucune lecture de la journée sur la base locale

</details>

<details>
<summary><code>src/renderer/hooks/competitionView/questState.test.ts</code> — 2 tests</summary>

- **questStateOf (écran du Tour Quest)**
  - brique « quest » : lancé, sans poules préliminaires (%s) _(each)_
  - sans brique : pas de Tour Quest, même avec un ancien questConfig

</details>

<details>
<summary><code>src/renderer/hooks/competitionView/useDirectEntries.test.ts</code> — 4 tests</summary>

- **useDirectEntries (ADR-0048)**
  - tableau qui suit le tableau arrêté : entrées directes, puis restants à leur rang d’entrée
  - ordre d’entrée de l’état (figé par le moteur) prime sur le rang d’entrée
  - formule sans entrée directe : rien
  - abandon d’un tireur issu du tour d’avant sur un tour abandonLast : placements de l’écran, dernier de la phase au classement final (ADR-0083)

</details>

<details>
<summary><code>src/renderer/hooks/competitionView/usePoolCorrection.test.tsx</code> — 12 tests</summary>

- **usePoolCorrection (#1996)**
  - sans tableau : score appliqué directement, poules non figées
  - tableau tiré : poules figées, mode correction par poule
  - tableau tiré : impact affiché, rien n’est appliqué avant la décision
  - garder le tableau : score appliqué avec motif, tableau intact
  - refaire le tableau : matchs joués → mot de confirmation exigé
  - refaire le tableau par le moteur : tableau retiré avec la correction, pas par l’écran
  - abandon / forfait / exclusion refusés une fois le tableau tiré
  - **corrections cumulées, tableau refait en une fois**
    - sans correction : tableau conforme, pas d’écart
    - correction gardée : écart persistant mesuré depuis le tirage
    - correction suivante : impact cumulé depuis le tirage (retour au tirage = conforme)
    - refaire le tableau sans nouvelle correction : pas de score, tableau effacé
    - refaire le tableau avec matchs joués : mot de confirmation exigé

</details>

<details>
<summary><code>src/renderer/hooks/competitionView/usePoolEntryOrder.test.tsx</code> — 5 tests</summary>

- composition : ordre figé = ordre de la préparation ; relu par l’écran ; retirage = mêmes poules
- tirage du moteur avec l’ordre provisoire : le moteur fige l’ordre de l’écran
- **usePoolEntryOrder (ADR-0048 amendée le 2026-12-11)**
  - pas encore figé : ordre provisoire de la fonction du domaine, stable, gardé par le poste
  - rechargement du poste : l’ordre gardé est relu ; appel changé : nouvel ordre
  - ordre figé relu dans l’état : il remplace l’ordre provisoire

</details>

<details>
<summary><code>src/renderer/hooks/competitionView/usePoolSheetDocuments.test.tsx</code> — 3 tests</summary>

- **usePoolSheetDocuments (docs/adr/0079 §9, docs/adr/0064)**
  - début annoncé de chaque poule, le même pour les cartes et dans l’empreinte des feuilles
  - sans version publiée : aucun début, empreinte de la feuille en blanc
  - republication qui déplace la poule : empreinte changée, feuille à réimprimer

</details>

<details>
<summary><code>src/renderer/hooks/competitionView/useScreenTableauRanking.test.ts</code> — 3 tests</summary>

- **useScreenTableauRanking (ADR-0040)**
  - choix au passage au tableau appliqué, puis coupe figée par le tableau tiré
  - « draw » : tirage fait une fois au choix, le même à chaque calcul
- **useScreenTableauRanking : barrage joué (docs/adr/0049)**
  - ordre du barrage clos lu par useClosedBarrageOrder : l’écran coupe comme le moteur

</details>

<details>
<summary><code>src/renderer/hooks/desktopHooks.test.tsx</code> — 10 tests</summary>

- **useAppGlobalEffects : chargement après whenReady**
  - bureau : attend la base, puis charge une fois
  - bureau, base déjà ouverte : charge sans délai de secours
  - sans bureau : charge tout de suite
- **usePoolsWindowSize**
  - bureau : ajuste la fenêtre en vue « poule unique »
  - sans bureau : rien, aucune erreur
- **useMenuEvents**
  - bureau : import (nom + contenu), export et propriétés relayés ; désabonnement
  - sans bureau : aucun abonnement, aucune erreur
  - #2394 : export XML/PDF/CSV sans objet dans la phase → indication, jamais silence
  - #2394 : export XML des résultats finaux routé vers l'export XML
  - #2394 : classement sans données → indication

</details>

<details>
<summary><code>src/renderer/hooks/poolView/isPoolSheetLocked.test.ts</code> — 6 tests</summary>

- **isPoolSheetLocked (ADR-0072)**
  - pas de signature : déverrouillée
  - signatures partielles : déverrouillée
  - tous signés : verrouillée
  - après remise à zéro (liste vide) : déverrouillée, puis reverrouillée à la nouvelle signature complète
  - poule vide : jamais verrouillée
  - signatures d’un tireur hors poule : ignorées

</details>

<details>
<summary><code>src/renderer/hooks/poolView/usePoolOpenNext.test.ts</code> — 4 tests</summary>

- **usePoolOpenNext**
  - demande : saisie du premier match en attente ouverte, une seule fois par jeton
  - fermeture : fin signalée ; enchaînement d’un match à l’autre : pas encore
  - poule verrouillée ou sans match en attente : rien d’ouvert, fin signalée
  - sans demande : rien ; saisie ouverte autrement puis fermée : pas de fin signalée

</details>

<details>
<summary><code>src/renderer/hooks/posteUiState.test.ts</code> — 9 tests</summary>

- **posteUiState**
  - écrit et relit par épreuve, fusionne les champs
  - stockage illisible : rien
  - onglet du poste borné par la phase de l’épreuve ; onglets latéraux libres
  - épreuve terminée : un onglet antérieur au classement cède la place au classement (ADR-0073)
  - épreuve par équipes : onglets jamais verrouillés, rouverts tels quels (lot N)
  - tirage non lancé gardé par le poste, effacé au lancement ; stockage illisible : rien
  - préparation complète par tour : nombre et critères restaurés (docs/adr/0066)
  - arbitres prévus gardés avec les poules du brouillon (ADR-0053 amendée, ADR-0066)
  - ancien brouillon (poules seules, clé de l’épreuve) relu, puis remplacé

</details>

<details>
<summary><code>src/renderer/hooks/printTrackingScope.test.ts</code> — 1 test</summary>

- **suivi des impressions : documents hors périmètre (docs/adr/0064)**
  - %s : ni printTracking, ni recordPrint, ni usePrintTracking _(each)_

</details>

<details>
<summary><code>src/renderer/hooks/remoteScoreManager/publicDisplayOrigin.test.ts</code> — 4 tests</summary>

- **publicDisplayOrigin (#2847)**
  - HTTPS + port d’affichage actif : origine HTTP du même hôte
  - suit le port réel (repli)
  - désactivé, sans port ou sans état : null
  - adresse invalide : null

</details>

<details>
<summary><code>src/renderer/hooks/remoteScoreManager/sessionFingerprints.test.ts</code> — 3 tests</summary>

- **sessionFingerprints**
  - pistes d’une poule dédoublée : la seconde piste changée se renvoie
  - poule ordinaire : empreinte inchangée (n° de piste seul)
  - piste ou numéro d’un match changé : les matchs se renvoient

</details>

<details>
<summary><code>src/renderer/hooks/remoteScoreManager/useRemoteServerFailure.test.tsx</code> — 4 tests</summary>

- **démarrage refusé**
  - port occupé : l’écran repasse à l’état inactif
  - déjà démarré (sans session) : l’écran reste actif
- **arrêt**
  - serveur absent (remote\_not\_started) : écran remis à l’état arrêté
  - autre erreur d’arrêt : l’écran reste actif

</details>

<details>
<summary><code>src/renderer/hooks/remoteScoreManager/useRemoteServerState.plates.test.tsx</code> — 6 tests</summary>

- **useRemoteServerState : consolante sur les tablettes (ADR-0078)**
  - démarrage de session : matchs à jouer de la consolante avec ceux du tableau
  - matchs de tableau en attente : ceux de la consolante suivent le tableau
  - sans consolante : seulement le tableau
- **useRemoteServerState : accès multi-points (ADR-0101)**
  - réglage retenu renvoyé après le démarrage de session
  - réglage choisi à l’écran retenu par épreuve
  - sans réglage : un appareil par piste, rien envoyé

</details>

<details>
<summary><code>src/renderer/hooks/remoteScoreManager/useRemoteServerState.test.tsx</code> — 7 tests</summary>

- **fetchVenueStripCount**
  - interroge la résolution des pistes de l’épreuve
  - renvoie 0 si inconnu, invalide ou en erreur
- **useRemoteServerState : nombre de pistes initial**
  - poules tirées : une arène par poule, sans interroger la salle
  - pas encore de poules : pistes de la journée ou de la salle
  - pas de poules ni de salle : une arène
  - garde la valeur mémorisée sans interroger la salle
  - garde la valeur du parent sans interroger la salle

</details>

<details>
<summary><code>src/renderer/hooks/useAnnouncedSchedule.test.tsx</code> — 5 tests</summary>

- **useAnnouncedSchedule**
  - lit getAnnouncedSchedule de l’épreuve ; null sans version publiée
  - sans épreuve : aucune lecture
  - lecture refusée ou réponse inattendue : pas d’heure, jamais d’exception
  - relue à intervalle : une republication est prise en compte, la même version garde l’objet
  - relue au retour sur la fenêtre

</details>

<details>
<summary><code>src/renderer/hooks/useAppGlobalEffects.test.tsx</code> — 2 tests</summary>

- **useAppGlobalEffects : formule relue après un changement du moteur**
  - competitions:changed : épreuve ouverte et onglet reprennent la formule en base
  - autre épreuve ou autre signal : rien n’est relu

</details>

<details>
<summary><code>src/renderer/hooks/useAppMenuHandlers.test.tsx</code> — 6 tests</summary>

- **useAppMenuHandlers**
  - relaie les événements vers les derniers handlers, sans réabonnement
  - .bpm ouvert : recharge, toast, ouvre la compétition unique
  - archive chiffrée choisie par le menu : nom et contenu relayés à l’invite
  - sauvegarde automatique : avis seulement en cas d’échec
  - démontage : tous les écouteurs retirés
  - sans bureau : aucun abonnement, aucune erreur

</details>

<details>
<summary><code>src/renderer/hooks/useAppState.test.tsx</code> — 8 tests</summary>

- **useAppState - état initial**
  - démarre sur la vue home, en chargement
- **handleBack / setView**
  - handleBack ramène à home
- **handleUpdateCompetition**
  - met à jour la compétition courante, la liste et les onglets
- **handleUpdateCompetition : nombre de tireurs de l’accueil (#1994)**
  - décompte de la base conservé, puis suivi de la liste des tireurs chargée
- **handleTabSwitch**
  - bascule sur l’onglet ouvert correspondant
  - ne fait rien pour un onglet inexistant
- **loadCompetitions**
  - charge par listCompetitions (contrat) et termine le chargement
- **setters de modals**
  - basculent les drapeaux d’affichage

</details>

<details>
<summary><code>src/renderer/hooks/useArtisticState.test.ts</code> — 4 tests</summary>

- **useIsArtistic**
  - null pendant la lecture, puis vrai si le profil est posé
  - faux sans profil, faux si la lecture échoue
- **useArtisticState : comptes à lier aux juges (ADR-0097 § 5)**
  - lit listArtisticJudgeAccounts, jamais listStationAccounts
  - requête refusée : pas de liaison, l’écran se charge quand même

</details>

<details>
<summary><code>src/renderer/hooks/useArtisticSync.test.ts</code> — 8 tests</summary>

- **useArtisticSync**
  - envoi confirmé : commandId joint, état « synced », état relu
  - serveur injoignable puis revenu : même commandId à chaque essai, un seul envoi confirmé
  - réponse perdue : « déjà appliquée » vaut confirmation, sans doublon
  - serveur toujours injoignable : essais bornés, état « offline », rien de confirmé
  - refus du moteur : aucun renvoi, état « error », texte du refus affiché
  - hors ligne : rien n’est envoyé, état « offline » ; retour réseau : « synced »
  - chaque action reçoit son propre commandId
  - aucun brouillon persistant : ni stockage du navigateur, ni renvoi différé après un échec

</details>

<details>
<summary><code>src/renderer/hooks/useAutoFitHeight.test.ts</code> — 3 tests</summary>

- **fitHeightToContent (#1826)**
  - agrandit quand le contenu déborde
  - ne touche pas une modale sans débordement
  - plafonne à 90 % de la fenêtre

</details>

<details>
<summary><code>src/renderer/hooks/useClubTab.test.tsx</code> — 2 tests</summary>

- **useClubTab**
  - mémorise l’onglet et le club, relit le club affiché
  - état restauré au montage

</details>

<details>
<summary><code>src/renderer/hooks/useColumnMeasures.test.tsx</code> — 2 tests</summary>

- **useColumnMeasures**
  - reste vide sans conteneur ou inactif
  - mesure les colonnes relativement au conteneur

</details>

<details>
<summary><code>src/renderer/hooks/useColumnVisibility.test.tsx</code> — 7 tests</summary>

- **useColumnVisibility**
  - expose les colonnes par défaut visibles
  - colonnes de poule par défaut : Victoires, Ratio V/M, Indice uniquement
  - toggleColumn masque puis réaffiche une colonne
  - setVisibleColumns remplace la liste
  - réglage par poule indépendant du défaut global
  - setAllPoolColumns applique à tous et efface les réglages propres
  - persiste dans localStorage

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionEvent.test.tsx</code> — 4 tests</summary>

- **useCompetitionEvent**
  - s’abonne par le contrat et appelle le callback pour la compétition concernée
  - filtre par type : matches:changed n'active pas fencers:changed
  - se désabonne au démontage
  - ne plante pas hors Electron (client sans transport)

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionFileOpen.test.tsx</code> — 3 tests</summary>

- **useCompetitionFileOpen**
  - sauvegarde en clair : fusion directe, épreuves annoncées
  - archive chiffrée : invite, mot de passe faux puis bon
  - archive du menu : invite ouverte par requestPassword, annulation

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionMenu.test.tsx</code> — 3 tests</summary>

- **menu natif : archives .bpf et photos (#2725)**
  - poste client : indication « poste serveur », aucun appel au contrat
  - poste seul : refus du contrat affiché, plus d’échec silencieux
- **menu natif : exporter les résultats CSV / JSON (docs/adr/0043 F4d, #2823)**
  - classement final complet de l’écran, pas les seuls résultats du tableau

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionNavigation.test.tsx</code> — 17 tests</summary>

- **handleGoToTableau (#1996)**
  - tableau déjà tiré : retour au tableau, rien n’est effacé
  - pas encore de tableau : petite finale reprise de la formule, sans question (#2013) — %s _(each)_
- **passage au tableau des rapières : plus de fenêtre de mode (docs/adr/0043, F4b)**
  - tirage direct avec les réglages de la formule (3e place), sans rien demander
  - demi-finales (têtes de poule 4) : ex aequo à la barre proposés comme pour toute épreuve
  - formule réglée en barrage (docs/adr/0049) : le choix pour ce tableau est proposé (ADR-0040) ; un autre réglage tire le tableau sans barrage
- **passage au tableau : barrage à la borne d’une entrée directe (docs/adr/0049)**
  - « Générer le tableau » : bandeau des ex aequo, « Lancer le barrage » appelle generateBarrage, tableau suspendu
- **passage au tableau : ex aequo à la barre (ADR-0040)**
  - ex aequo listés avant la génération ; le choix vaut pour ce tableau
  - choix annulé : rien n’est tiré
  - sans ex aequo à la barre : pas de question, choix précédent oublié
- **handleNextPoolRound par le moteur (docs/adr/0017)**
  - simulation pour la confirmation, puis closePoolRound ; écran vers l’appel
  - confirmation refusée : aucune clôture
  - ex aequo à la barre (ADR-0040) : listés, choix pour cette coupe, closePoolRound avec « ties »
  - barrage en attente (docs/adr/0049) : bandeau des ex aequo, « Lancer le barrage » appelle generateBarrage, coupe suspendue
  - ex aequo à la barre : choix annulé, aucune clôture
  - moteur absent (repli local) : ex aequo listés et choisis, comme le moteur
- **Tour Quest : réglages écrits dans sa brique (ADR-0036, amendée le 2026-11-30, PR 2)**
  - setPhase « quest » par la commande de formule, champs modifiables seulement
  - sans Tour Quest dans la formule : rien n’est écrit

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionPhases.round.test.tsx</code> — 3 tests</summary>

- **onglet Poules d’une formule à deux tours**
  - SM11 : tour 2 non tiré → « Poules (1/2) », pas « Poules (2/2) »
  - tour 2 tiré → « Poules (2/2) »
  - tour 1 → « Poules (1/2) »

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionPhases.test.tsx</code> — 12 tests</summary>

- **navigation dérivée de formulaSteps (ADR-0037)**
  - formule standard
  - 0 tour de poules : appel, classement d’entrée, tableau
  - tableau bloqué : infobulle sans poule (classement d’entrée) ou après les poules
  - tableau arrêté : mêmes onglets avant et après la clôture (étape close consultable)
  - scission après les poules : pas d’onglet de plus (ADR-0039)
  - tableau arrêté suivi d’une scission : mêmes onglets avant et après la clôture
  - compétition couplée (branches restées) : onglet Tableau, comme les tableaux séparés
- **tableau préliminaire clos suivi d’un tableau (ADR-0037 amendée, ADR-0048)**
  - onglet « Tableau (clos) » ouvert, avant l’onglet du tableau en cours
  - retour depuis le tableau : classement, pas l’onglet de consultation
- **phases d’une épreuve par équipes tirées de la formule (docs/adr/0044)**
  - sans formule d’équipe (épreuve existante, formule « individuelle ») : phases d’avant
  - formule d’équipe avec un tour de poules : teampool affichée
  - formule d’équipe sans tour de poules (tableau seul) : pas de teampool

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionProgress.test.tsx</code> — 4 tests</summary>

- **useCompetitionProgress**
  - une seule requête à chaque relecture, quel que soit le nombre de cartes
  - relit toutes les 5 s
  - relit au retour sur la fenêtre (focus)
  - inactif sans épreuve : aucune requête

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionReferees.plate.test.tsx</code> — 2 tests</summary>

- **useCompetitionReferees : consolante (ADR-0078)**
  - propose les matchs de la consolante, tableId = identifiant de la consolante
  - sans consolante : seulement le tableau

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionRestore.phase.test.tsx</code> — 7 tests</summary>

- **onglet restauré (docs/adr/0017)**
  - chargement de l’épreuve : onglet de la session
  - relecture après une commande : onglet du poste conservé
  - chargement : onglet du poste s’il ne devance pas la phase de l’épreuve
  - épreuve terminée (phase relue 6) : poules → classement, classement validé (ADR-0073)
  - second chargement complet (effets rejoués) : réglages du poste appliqués une seule fois
- **tailles min / max des poules (docs/adr/0066 §4)**
  - gardées par l’état du poste (PosteUiState), hors du brouillon de préparation
  - relues de l’état du poste au chargement, avant celles de la session

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionRestore.round.test.tsx</code> — 2 tests</summary>

- **preparedPools et tour non tiré**
  - SM11 : tour 2 non tiré, les poules du tour 1 ne sont pas restaurées comme tour 2
  - tour 1 sans historique : les poules d’une version précédente sont reprises

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionRestore.test.tsx</code> — 7 tests</summary>

- **useCompetitionRestore – nombre de pistes (#1653)**
  - par défaut : une piste par poule à partir de la première piste
  - conserve un nombre de pistes choisi au-delà du nombre de poules (10 pistes pour 9 poules)
  - conserve la fin de plage choisie (piste 4 à 14 pour 9 poules)
  - clamp au nombre de poules quand les poules rétrécissent
  - ne modifie pas la fin de plage quand seule la première piste change
- **useCompetitionRestore – pistes retenues par l’opérateur (#2929)**
  - 11 pistes pour 10 poules : le nombre de poules ne les remplace pas
  - 5 pistes pour 10 poules, puis nouveau tour : 5 pistes proposées

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionSession.test.tsx</code> — 8 tests</summary>

- **restoreState**
  - marque isLoaded même sans electronAPI
  - restaure l’état lu par getCompetitionState (plus de repli db.getSessionState)
  - ordre d’entrée figé par le moteur (entryOrder) repris de l’état ; absent : non inventé
- **projection du moteur (docs/adr/0017, étape 4a)**
  - restaure par getCompetitionState
  - relit sur journal:appended plus récent, ignore une révision déjà lue
  - rafale de signaux : une relecture en cours, une seule de plus au besoin
  - journal avancé sans réécriture du bloc (pointage) : saisie locale gardée
- **lot N (docs/adr/0017, 0024) : l’écran n’écrit plus l’état, tous formats**
  - aucune écriture de l’état, ni pendant la saisie ni à la fermeture

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionTabs.detach.test.ts</code> — 2 tests</summary>

- **useCompetitionTabs : onglet détaché (ADR-0061)**
  - removeTab retire l’onglet sans arrêter la saisie distante
  - releaseCompetition (épreuve fermée) arrête la saisie distante

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionTabs.eventDay.test.ts</code> — 8 tests</summary>

- **useCompetitionTabs : création depuis une Journée (#2369)**
  - rattachée à la journée avant la liste, onglet non ouvert
  - création ordinaire : pas de rattachement, onglet ouvert
  - formule proposée et import fédéral transmis à la création dans la journée (ADR-0047)
- **creationHandler (fenêtre de création → création, #2369)**
  - données et import transmis tels quels, journée ajoutée, puis done
- **useCompetitionTabs : épreuve artistique (docs/adr/0088)**
  - createCompetition puis setArtisticProfile, avant la liste
  - jury composé J1…Jn après setArtisticProfile, président noteur ou non (ADR-0127 § 2)
  - épreuve sportive : aucun profil posé
  - creationHandler fusionne journée et profil artistique

</details>

<details>
<summary><code>src/renderer/hooks/useCompetitionWindows.test.ts</code> — 21 tests</summary>

- **useCompetitionWindows**
  - Détacher : onglet retiré, épreuve non fermée (saisie distante continue)
  - fenêtre refusée : onglet gardé, erreur affichée
  - croix de la fenêtre détachée = croix de l’onglet : épreuve fermée
  - Rattacher : l’onglet est rouvert dans la principale, épreuve non fermée
  - état « modifiée » transporté : détacher (adresse) puis rattacher (message)
  - accueil et palette : épreuve détachée → sa fenêtre au premier plan
  - suppression : la fenêtre de l’épreuve se ferme sans confirmation
  - fenêtre principale rechargée ou fermée : fenêtres détachées fermées sans confirmation
  - « Enregistrer sous » : la fenêtre mise au premier plan annonce son épreuve
  - navigateur (ADR-0060) : sans fonctions de bureau, rien n’est annoncé au main
  - **fenêtre détachée**
    - ouvre son épreuve au démarrage
    - Rattacher : demande envoyée à la fenêtre principale
    - Rattacher une épreuve modifiée : état transmis, fermeture par la principale sans question
    - croix de la fenêtre, épreuve modifiée : même confirmation que la croix de l’onglet
    - croix de la fenêtre, épreuve non modifiée : fermée sans question
    - fermeture demandée par la principale : sans confirmation ; autre émetteur ignoré
    - détachée depuis un onglet modifié : épreuve marquée modifiée
    - Rattacher sans fenêtre principale : erreur
    - autre épreuve (compétition fille) : ouverte par la principale
    - autre épreuve sans fenêtre principale : jamais ouverte dans la fenêtre détachée
    - épreuve fermée ou supprimée : la fenêtre se ferme

</details>

<details>
<summary><code>src/renderer/hooks/useDayRoomTab.test.ts</code> — 7 tests</summary>

- **useDayRoomTab**
  - ouvre l’onglet Salle, un seul à la fois
  - détacher : fenêtre #detached-day=\<id\>, onglet retiré ; rattacher le rouvre
  - journée déjà détachée : sa fenêtre au premier plan, pas d’onglet
  - une seule fenêtre Salle : détacher une autre journée ferme la première
  - fenêtre principale rechargée ou fermée : bpm:close-day-window
  - croix de la fenêtre Salle : rien à confirmer, l’onglet n’est pas rouvert
  - fenêtre refusée : message d’erreur, onglet gardé

</details>

<details>
<summary><code>src/renderer/hooks/useDebounce.test.tsx</code> — 3 tests</summary>

- **useDebounce**
  - retourne la valeur initiale immédiatement
  - ne met à jour la valeur qu’après le délai
  - réinitialise le minuteur à chaque changement rapide

</details>

<details>
<summary><code>src/renderer/hooks/useDetachedCompetitions.test.ts</code> — 6 tests</summary>

- **useDetachedCompetitions**
  - ouvre une fenêtre par épreuve, sur l’adresse détachée
  - fenêtre bloquée : detach rend false
  - croix de la fenêtre : épreuve fermée
  - Rattacher : fenêtre fermée, épreuve rendue à la principale (pas de fermeture)
  - ignore un message d’une fenêtre inconnue
  - ouverture d’une autre épreuve demandée par une fenêtre détachée

</details>

<details>
<summary><code>src/renderer/hooks/useExport.test.tsx</code> — 17 tests</summary>

- **exportFencersList**
  - écrit un contenu FFF et notifie le succès
  - FFF : octets Windows-1252 transmis à l’écriture, accents compris (en-tête WIN)
  - écrit un contenu TXT incluant le titre de la compétition
  - n’écrit rien si la boîte de dialogue est annulée
  - notifie une erreur si l’écriture échoue
- **exportResultsXML : publication par le contrat (#1981 lot 4)**
  - GREG : commande publishResults, sans XML ni window.electronAPI
  - GREG périodique : aucun toast de succès
  - FTP : coordonnées du dépôt transmises au moteur
  - refus du moteur : message pour l’opérateur
- **exportResultsXML (#2394, ADR-0021) : XML du moteur (getResultsXml, ADR-0076 décision 5)**
  - enregistre le XML du moteur par la plateforme (contenu, nom suggéré) et notifie le succès
  - profil fie (docs/adr/0076) : demandé au moteur, nom suffixé FIE
  - refus du moteur : rien n’est enregistré, échec signalé
  - annulation du dialogue (saveFile rend false) : pas de message de succès
- **feuilles de poule : piste calculée sur tout le tour (docs/adr/0064)**
  - une poule imprimée seule garde la piste qu’elle a parmi les autres
  - début annoncé de chaque poule transmis aux feuilles imprimées
- **exportResults : classement final complet du Centre d’export (docs/adr/0043 F4d, #2823)**
  - CSV : non-qualifiés listés, exclu au bas avec « - »
  - JSON : mêmes lignes, statut du tireur inchangé, exclu sans rang (null)

</details>

<details>
<summary><code>src/renderer/hooks/useFencerManagement.test.tsx</code> — 15 tests</summary>

- **addFencer**
  - ajoute le tireur et notifie le parent
  - lève une erreur si l’API est absente
- **updateFencer**
  - met à jour le tireur et notifie
  - classement par setFencerRankings ; statut à l’affichage seulement (commandes, ADR-0024)
- **setFencersStatus**
  - met à jour plusieurs tireurs en un seul état (#1051)
- **updateFencers**
  - applique des MAJ différentes par tireur en un seul état (#1051)
- **deleteFencer**
  - supprime le tireur et notifie
  - propose d’annuler : le tireur est ré-ajouté sans identifiant (#1535)
- **deleteAllFencers**
  - vide la liste et notifie
- **bus fencers:changed (#1298)**
  - recharge les tireurs une seule fois pour une rafale, et se désabonne
- **pointage : un seul chemin, la commande checkIn (#1980, ADR-0005)**
  - pointer un tireur : commande checkIn, puis état local ; jamais updateFencer
  - échec de la commande : pas de changement local, erreur affichée
  - tireur en abandon : pas de commande, invité à le restaurer
  - tout pointer : succès affiché seulement après la commande
- **Calculer les catégories : sans décalage de fuseau (docs/adr/0039)**
  - à l’ouest de Greenwich : né un 1er janvier, épreuve un 1er septembre (minuit UTC en base)

</details>

<details>
<summary><code>src/renderer/hooks/useFencerWithdrawal.test.tsx</code> — 5 tests</summary>

- **useFencerWithdrawal**
  - retrait par la commande ; matchs perdus annoncés
  - carton noir d’un match : giveMatchCard (ADR-0104)
  - réintégration par la commande
  - hors Electron : repli local, sans message ; plus de repli sur unsupported\_format
  - refus du moteur : message, rien d’appliqué

</details>

<details>
<summary><code>src/renderer/hooks/useFocusTrap.test.tsx</code> — 4 tests</summary>

- **useFocusTrap**
  - place le focus sur le premier élément focusable
  - appelle onClose sur Échap
  - boucle du dernier au premier avec Tab
  - boucle du premier au dernier avec Shift+Tab

</details>

<details>
<summary><code>src/renderer/hooks/useFormulaExpert.test.tsx</code> — 3 tests</summary>

- **useFormulaExpert**
  - hors poste : éteint, valable pour l’édition en cours seulement
  - au poste : lit la préférence puis l’écrit par updateStationSettings
  - écriture refusée : la valeur revient

</details>

<details>
<summary><code>src/renderer/hooks/useFormulaTemplates.test.tsx</code> — 2 tests</summary>

- **useFormulaTemplates : reprise des modèles locaux (ADR-0033)**
  - enregistre chaque modèle local sur le poste, puis efface la clé locale
  - modèle refusé par le poste : il reste dans la clé locale

</details>

<details>
<summary><code>src/renderer/hooks/useGregAutoPublish.test.ts</code> — 3 tests</summary>

- **useGregAutoPublish**
  - publie immédiatement puis toutes les 15 s, et s'arrête à OFF
  - mémorise l'état ON/OFF par compétition
  - poste client (#2721) : rien n’est publié, l’état mémorisé est gardé

</details>

<details>
<summary><code>src/renderer/hooks/useHistory.test.tsx</code> — 7 tests</summary>

- **useHistory**
  - démarre vide, sans undo/redo possible
  - addAction rend l’annulation possible
  - undo invoque action.undo et redo invoque action.redo
  - une nouvelle action après undo écrase le futur (pas de redo)
  - getHistoryInfo reflète les compteurs undo/redo
  - clear réinitialise tout
  - appelle les callbacks onUndo / onRedo

</details>

<details>
<summary><code>src/renderer/hooks/useKioskTheme.test.tsx</code> — 4 tests</summary>

- **useKioskTheme**
  - préréglage par défaut, relu par compétition
  - applyKioskPreset : mémorise, envoie seulement si session active
  - applyKioskCustomTheme : thème courant + variables envoyées, préréglage effacé ensuite
  - ouverture / fermeture de l'éditeur

</details>

<details>
<summary><code>src/renderer/hooks/useModalFlags.test.tsx</code> — 2 tests</summary>

- **useModalFlags**
  - démarre à false et accepte valeur ou fonction
  - garde des setters stables entre les rendus

</details>

<details>
<summary><code>src/renderer/hooks/usePagination.test.tsx</code> — 6 tests</summary>

- **usePagination**
  - calcule pages et tranche initiale
  - navigue next/prev/first/last
  - borne setPage dans \[0, totalPages-1\]
  - setPageSize remet à la première page et recalcule
  - gère une liste vide (au moins 1 page)
  - startIndex / endIndex cohérents

</details>

<details>
<summary><code>src/renderer/hooks/usePoolManagement.test.tsx</code> — 6 tests</summary>

- **generatePools**
  - refuse moins de 3 tireurs (#2666)
  - génère des poules avec matchs pour 8 tireurs
- **nextPoolRound**
  - archive le tour et fige son appel (#1051)
- **areAllPoolsComplete**
  - faux si un match n’est pas terminé
  - vrai si tous les matchs sont terminés
- **computePoolRanking**
  - retourne un classement (tableau)

</details>

<details>
<summary><code>src/renderer/hooks/usePoolManagementRanking.test.tsx</code> — 1 test</summary>

- **usePoolManagement – classement de clôture par cumul (#2735)**
  - classement général et classement d’un tour consulté : formule et tours d’avant transmis

</details>

<details>
<summary><code>src/renderer/hooks/usePoolStripChange.test.ts</code> — 6 tests</summary>

- **usePoolStripChange**
  - piste envoyée à assignMatches ; écran non modifié par anticipation
  - piste retirée : null au moteur
  - refus du moteur : rien à l’écran
  - hors moteur (« local ») : écran seul
- **usePoolStripChange – poule dédoublée (docs/adr/0074 §4)**
  - même nombre de pistes, consécutives à partir de la piste choisie ; pas de retrait
  - hors moteur : les matchs suivent leur série

</details>

<details>
<summary><code>src/renderer/hooks/usePoolWavesView.test.tsx</code> — 4 tests</summary>

- **usePoolWavesView**
  - tour en vagues : matchs de la vague en cours, tablettes suivent la vague active
  - vagues arrêtées : plus de surbrillance, tablettes sans match de poule
  - tour ordinaire : aucune vague, tablettes non filtrées
  - nouvelles poules sans match joué : vagues remises à zéro

</details>

<details>
<summary><code>src/renderer/hooks/usePoolsLaunch.test.tsx</code> — 21 tests</summary>

- **usePoolsLaunch**
  - composition : poule dédoublée, ses pistes (docs/adr/0074 §1)
  - composition : identifiants, piste, ordre des matchs
  - composition : arbitres prévus avec rôle (P puis A), sans clé quand la poule n’en a pas
  - composition : brouillon sans refereeRoles, la liste complète part en refereeIds (le moteur donne les rôles)
  - composition : poule dédoublée, sur chaque piste son P puis ses A (jamais P0, P1, A0, A1)
  - generatePools avec la composition, remplacement admis
  - ordre d’entrée provisoire (ADR-0048) : tirage du moteur, sans composition
  - ordre d’entrée de la préparation transmis (ADR-0048 amendée le 2026-12-11) : composition et tirage du moteur
  - réglages de la préparation (docs/adr/0066) : avec la composition, ou critères du tirage du moteur
  - hors moteur : local ; refus : message
- **usePoolWaveCommands**
  - vague lancée et vagues arrêtées par le moteur
  - hors moteur : local
- **useScoreClear**
  - annulation par le moteur ; tour suivant joué : message traduit
- **tableauAssignmentsDiff**
  - piste ou arbitre changés seuls : affectations
  - rôles changés (assistant, vidéo) : liste complète du match avec leurs rôles (ADR-0084)
  - autre changement (score, tireur) : null, écriture de l’écran
- **tableauScoreOps (retour arrière, remplissage automatique)**
  - remplissage : scores du premier tour vers la finale, vainqueur précisé sur égalité
  - retour arrière : annulations de la finale vers le premier tour
  - statut spécial ou matchs différents : null
- **plateAssigner (ADR-0078)**
  - piste ou arbitre d’un match de la consolante : une commande assignMatches
  - sans moteur : rien

</details>

<details>
<summary><code>src/renderer/hooks/usePoolsViewSettings.test.tsx</code> — 3 tests</summary>

- **usePoolsViewSettings**
  - mode grille et index 0 par défaut
  - relit et persiste le mode
  - recale l'index quand le nombre de poules diminue

</details>

<details>
<summary><code>src/renderer/hooks/usePrintShortcut.test.tsx</code> — 3 tests</summary>

- **usePrintShortcut**
  - déclenche onPrint sur Ctrl+P quand activé
  - ignore le raccourci quand désactivé
  - se désabonne au démontage

</details>

<details>
<summary><code>src/renderer/hooks/usePrintTracking.test.tsx</code> — 5 tests</summary>

- **usePrintTracking**
  - lit les impressions, puis les relit au signal journal:appended (autres postes)
  - expose l’horaire annoncé de l’épreuve, lu par getAnnouncedSchedule
  - enregistre par paquets de 500 documents (borne du contrat)
  - refus du moteur (droit, bail) : jamais bloquant, avertissement affiché, état relu
  - rien à enregistrer : aucun appel

</details>

<details>
<summary><code>src/renderer/hooks/useRecordScore.test.tsx</code> — 5 tests</summary>

- **useRecordScore**
  - écrit par la commande
  - carton noir : giveMatchCard avec le score, au perdant (ADR-0104)
  - épreuve par équipes (unsupported\_format) : refus affiché, plus de saisie locale
  - score refusé : message, rien d’appliqué
  - hors Electron ou sans épreuve : saisie locale

</details>

<details>
<summary><code>src/renderer/hooks/useRelinkDayReferees.test.tsx</code> — 1 test</summary>

- **relance des arbitres à l’ouverture d’une journée (ADR-0119 §5)**
  - journée suivante le jour venu : synchronise ; sinon rien

</details>

<details>
<summary><code>src/renderer/hooks/useRemoteNetworkSettings.test.tsx</code> — 3 tests</summary>

- **useRemoteNetworkSettings**
  - valeurs par défaut : HTTPS, port 8066, toutes les interfaces
  - relit les réglages enregistrés (port par compétition)
  - charge la liste des interfaces réseau

</details>

<details>
<summary><code>src/renderer/hooks/useScoreAuthors.test.tsx</code> — 2 tests</summary>

- **useScoreAuthors (#2477, docs/adr/0109)**
  - décoché par défaut : aucune lecture, aucune mention
  - coché (localStorage) : un libellé par origine, rien pour le moteur

</details>

<details>
<summary><code>src/renderer/hooks/useStateGroup.test.tsx</code> — 3 tests</summary>

- **useStateGroup**
  - expose les valeurs initiales et accepte valeur ou fonction
  - garde des setters stables
  - gère les Set immuables

</details>

<details>
<summary><code>src/renderer/hooks/useTableauUndo.test.tsx</code> — 4 tests</summary>

- **useTableauUndo**
  - restaure les matchs enregistrés
  - isole l’instantané des mutations en place
  - refuse l’annulation après transmission d’une piste
  - refuse l’annulation après les résultats finaux

</details>

<details>
<summary><code>src/renderer/hooks/useTrainingSession.test.tsx</code> — 2 tests</summary>

- **useTrainingSession**
  - lance puis arrête une session
  - session refusée : serveur arrêté, toast d’erreur

</details>

<details>
<summary><code>src/renderer/hooks/useUndoStack.test.tsx</code> — 5 tests</summary>

- **useUndoStack**
  - restaure les états dans l’ordre inverse
  - borne la pile
  - refuse l’annulation hors fenêtre
  - lock masque l’annulation jusqu’à la prochaine action locale
  - vide la pile au changement de portée

</details>

### `src/renderer/components/`

<details>
<summary><code>src/renderer/components/AboutModal.test.tsx</code> — 8 tests</summary>

- **AboutModal**
  - affiche le titre et la licence
  - bouton fermer déclenche onClose
  - affiche un placeholder de version sans electronAPI
  - sans bureau (navigateur, vue DT) : pas de lecture de version, pas d’erreur
  - affiche la version récupérée par le bureau
  - affiche le suffixe -dev.N pour un build du canal dev
  - sans poste : pas de bouton de diagnostic
  - rapport de diagnostic : contenu du poste enregistré par la plateforme

</details>

<details>
<summary><code>src/renderer/components/AddFencerModal.test.tsx</code> — 11 tests</summary>

- **AddFencerModal**
  - fenêtre de saisie : un clic à côté ne la ferme pas
  - ajoute un tireur avec nom en majuscules puis ferme
  - saisit la date de naissance et la licence (fichiers FFF)
  - ne soumet pas sans nom/prénom
  - annuler efface les champs sans fermer la modale
  - droitier par défaut, gaucher transmis
  - département choisi dans la liste transmis (#1504)
  - Ajouter garde la modale ouverte et vide le formulaire
  - la liste déroulante des nationalités sélectionne le code
- **AddFencerModal : entrée en équipes (docs/adr/0043, F4c)**
  - saisie des membres, du niveau et du marqueur HANDI ; pas de prénom propre
  - refuse une équipe sans membre nommé

</details>

<details>
<summary><code>src/renderer/components/AddFencerToPoolModal.test.tsx</code> — 5 tests</summary>

- **AddFencerToPoolModal**
  - affiche les tireurs disponibles (hors poule)
  - moteur absent : ajout à l’affichage seulement, rien écrit en base
  - ajout par la commande addPoolFencer : rien d’écrit localement, fenêtre fermée
  - exclut les tireurs déjà placés dans une autre poule
  - le bouton ajouter est désactivé sans sélection

</details>

<details>
<summary><code>src/renderer/components/AnalyticsDashboard.test.tsx</code> — 2 tests</summary>

- **AnalyticsDashboard**
  - n'avance l'horodatage que lorsque les données changent, sans timer
  - ouvre l'onglet demandé (raccourci « Planning » → Organisation, #1817)

</details>

<details>
<summary><code>src/renderer/components/ArenaPlannerModal.test.tsx</code> — 23 tests</summary>

- **ArenaPlannerModal**
  - affiche que la salle tient pour une arène dans 20 × 20 m
  - signale une salle trop petite et met à jour l'aperçu
  - refuse des dimensions non positives
  - ajoute un élément et le déplace au clavier (flèches), retenu dans la salle
  - supprime l'élément sélectionné avec la touche Suppr
  - ajoute une issue de secours collée au mur, sans alerte
  - ajoute une zone bloquée et permet de changer sa largeur
  - ajoute une zone public nommée depuis le menu « Zone »
  - nomme une arène et affiche son nom sur le plan
  - tourne une arène : lignes de mise en garde, arbitre et assesseurs tournent avec elle
  - tourne une arène librement par sa poignée ronde du plan, touche R : quart de tour
  - clic sur une arène : carré de déplacement (flèches), Échap désélectionne
  - change la couleur d'une zone puis revient à la couleur par défaut
  - Optimiser affiche le maximum trouvé et règle le nombre d'arènes
  - ne permet jamais plus d'arènes que le maximum de la zone
  - étire les arènes avec « Espacées » et les centre avec « Centré »
  - affiche les cotes techniques quand la case est cochée
  - affiche la légende avec un repère par élément posé, et la masque sur demande
  - passe en escrime (pistes) puis en escrime artistique (scènes), légende adaptée
  - modifie le texte affiché sur une table, sur plusieurs lignes
  - ajoute une deuxième salle indépendante, puis la supprime
  - zoome et revient à la taille réelle sans changer la vue d'export
  - vue d'ensemble : déplace une salle au clavier et l'ouvre avec Entrée

</details>

<details>
<summary><code>src/renderer/components/BackupDirSettingsSection.test.tsx</code> — 5 tests</summary>

- **BackupDirSettingsSection**
  - choix du dossier puis setBackupDir : chemin affiché, retour au défaut
  - choix annulé : rien n’est enregistré
  - refus %s (#2260) : toast d’erreur, dossier affiché inchangé _(each)_
  - succès : pas de toast d’erreur
  - sans bureau : dossier affiché, bouton de choix absent

</details>

<details>
<summary><code>src/renderer/components/BookSectionsModal.test.tsx</code> — 2 tests</summary>

- **moveItem**
  - déplace vers le haut et le bas
  - borne aux extrémités

</details>

<details>
<summary><code>src/renderer/components/CardCorrectionSettingsSection.test.tsx</code> — 2 tests</summary>

- **CardCorrectionSettingsSection**
  - rangée dans Paramètres → Arbitrage
  - cochée par défaut ; décochée, écrit le réglage du poste

</details>

<details>
<summary><code>src/renderer/components/ClientServerSettingsSection.test.tsx</code> — 28 tests</summary>

- **mode serveur (docs/adr/0029)**
  - désactivé par défaut, port 8065 ; activé : adresse, empreinte en infobulle
  - port changé à la sortie du champ ; HTTP signalé, sans empreinte
  - option « au démarrage » : réglage enregistré, mode serveur non démarré pour autant
  - démarrage impossible : motif affiché
- **espace disque du serveur (ADR-0095 § 10)**
  - sous 80 % : volume affiché, sans alerte
  - à partir de 80 % : avertissement
  - mesure indisponible : rien d’affiché
- **mise à jour du serveur depuis la console (ADR-0095 § 5 et 7)**
  - version installée affichée sans requête du dépôt ; recherche seulement au clic
  - préparer la mise à jour : commande envoyée, dépôt annoncé, bouton bloqué
  - à jour : message, aucune proposition
  - refus de la mise à jour : code traduit, pas de message brut
  - hors image : section absente
- **restauration d’une sauvegarde depuis la console (ADR-0106)**
  - liste les copies ; la confirmation prévient, rien n’est envoyé avant elle
  - confirmer : commande avec le NOM de la copie (jamais un chemin), redémarrage annoncé
  - refus du serveur utilisé : code traduit, pas de message brut
  - hors image : aucune liste demandée, section absente
  - sans copie : la section reste, avec le bouton de création (image seulement)
  - créer une sauvegarde : commande sans entrée, message, liste rafraîchie
  - erreur interne : traduite, jamais le message brut
  - création réussie puis liste en échec : le message de réussite reste
  - espace insuffisant : code traduit, pas de message brut
- **comptes des postes clients (docs/adr/0029)**
  - sans compte : poste seul ; compte créé pour toutes les épreuves
  - rôle présélectionné à la création : le rôle par défaut du poste (ADR-0099 § 3)
  - rôle par défaut absent ou refusé : assistant présélectionné
  - portée d’arme du Mode Club : armes choisies, envoyées en portées weapon
  - refus du moteur traduit (ADR-0009), saisie gardée
  - compte créé avant le mode Client-Serveur : épreuves désignées gardées
  - mot de passe changé par updateStationAccount

</details>

<details>
<summary><code>src/renderer/components/CoachMark.test.tsx</code> — 3 tests</summary>

- **CoachMark**
  - affiche l’aide à la première apparition puis la masque définitivement
  - reste disponible au survol après fermeture, sans bouton de fermeture
  - garde la bulle dans la fenêtre quand l’ancre est au bord droit (#1543)

</details>

<details>
<summary><code>src/renderer/components/CommandPalette.test.tsx</code> — 11 tests</summary>

- **CommandPalette**
  - propose la navigation vers les phases accessibles (#1536)
  - trouve un paramètre et ouvre son onglet (#1651)
  - affiche les compétitions et les actions statiques
  - filtre selon la requête
  - affiche un message si aucun résultat
  - clic sur une compétition déclenche la sélection
  - Échap ferme la palette
  - clic sur l’action « nouvelle compétition »
  - « / » affiche les commandes et Entrée exécute
  - commande à argument : Entrée complète puis exécute
  - commande inconnue : Entrée la transmet telle quelle

</details>

<details>
<summary><code>src/renderer/components/CompetitionList.dtCall.test.tsx</code> — 5 tests</summary>

- **CompetitionList : badge « Appel DT » (ADR-0062 §4)**
  - pistes en texte, croissantes, sur la seule carte de l’épreuve appelante ; annoncé
  - une piste : son numéro ; piste inconnue : « Appel DT » seul
  - en direct : levé, puis acquitté ailleurs (onDtCalls)
  - état partagé avec le panneau : une lecture par épreuve, acquitter retire le badge
  - sans fournisseur des appels : aucun badge

</details>

<details>
<summary><code>src/renderer/components/CompetitionList.progress.test.tsx</code> — 1 test</summary>

- **CompetitionList (avancement, ADR-0062 §3)**
  - une seule requête listCompetitionProgress pour trois cartes

</details>

<details>
<summary><code>src/renderer/components/CompetitionList.test.tsx</code> — 11 tests</summary>

- **CompetitionList (accueil vide)**
  - propose de créer une compétition avec le parcours guidé
- **CompetitionList (export accueil)**
  - pas de bouton Exporter global : export par carte uniquement (#1651)
  - pas de bouton Exporter sans compétition
- **CompetitionList (filtres et tri #1534)**
  - filtre par arme avec une puce, puis réinitialise
  - trie par nom et mémorise la préférence
- **CompetitionList (récentes #1534)**
  - affiche la section après une ouverture, et mémorise l’identifiant
  - épingler une carte la place dans la section
- **CompetitionList (journées, horaires, arme #2699)**
  - regroupe par journée, puis « Hors journée », et mémorise le choix
  - en-tête d’une journée : ouvre son onglet Salle (ADR-0067)
  - sans journée contenant une épreuve affichée : pas de bascule
  - carte : couleur et nom de l’arme, horaires de l’épreuve

</details>

<details>
<summary><code>src/renderer/components/CompetitionProgressLine.labels.test.tsx</code> — 2 tests</summary>

- **libellés par phase**
  - %j affiche son libellé _(each)_
- **clés des dix langues**
  - ${file} : six clés d'avancement

</details>

<details>
<summary><code>src/renderer/components/CompetitionProgressLine.test.tsx</code> — 4 tests</summary>

- **CompetitionProgressLine**
  - rien tant que l’avancement n’est pas lu
  - poules : tour, matchs saisis / total et barre annoncée
  - phase sans matchs décomptés : pas de barre
  - appel : numéro du tour à partir du tour 2

</details>

<details>
<summary><code>src/renderer/components/CompetitionPropertiesModal.test.tsx</code> — 27 tests</summary>

- **CompetitionPropertiesModal**
  - affiche 3 onglets verticaux, sans « Configuration » (#2013)
  - initialTab %s : ouverte sur l’onglet « %s » (menu Actions, #2541) _(each)_
  - initialTab formula en aperçu de formule : Informations générales (#2541)
  - onglet Formule (aperçu désactivé) : éditeur de la formule v2, quelle que soit l’arme (ADR-0036, PR 3)
  - épreuve fille d’une scission : répartition par rang admise au premier tour (docs/adr/0081)
  - formule modifiée : commande de formule, puis réglages relus enregistrés (ADR-0036, PR 3)
  - formule inchangée : aucune commande de formule
  - passer de seniors à M13 ouvre le relevé : « Mettre à jour » applique 4 / 8 dans la formule
  - « Garder » conserve les touches et masque l’alerte
  - signature des matchs de tableau dans Arbitrage : cochée par défaut, décochable
  - enregistre les valeurs saisies dans les autres onglets
  - arme « Autre » avec sa seule formule enregistrée : enregistrer ne renvoie pas d’ancien format (ADR-0036, 2026-11-30)
  - Sabre Laser créé avec sa formule, sans Tour Quest : enregistrer ne renvoie pas de questConfig (ADR-0036, 2026-11-30)
  - Sabre Laser avec Tour Quest dans la formule : enregistrer garde ses réglages (contrainte d’adversaire) (ADR-0036, PR 2 et 3)
  - arme « Autre » : onglet Formule sur l’éditeur v2, commande de formule, jamais l’ancien format (ADR-0036, PR 3)
  - à la création (épreuve sans identifiant) : formule modifiée envoyée avec ses réglages, sans commande
  - arme changée en même temps que la formule : pas de commande de formule (le changement d’arme la retire)
  - **rôles des arbitres (docs/adr/0084 §4, §9)**
    - plus de plafond d’arbitres à l’écran, même en mode expert
    - assistant en poules et tours de départ : écrits par setRefereeingSettings, champs modifiés seulement
    - rien changé : aucune commande de réglage, et jamais de maxReferees écrit
    - maxRefereesPerMatch de l’ancien réglage relu : « Tout le tableau » proposé pour l’assistant
    - à la création (sans identifiant) : les rôles partent avec les réglages de l’épreuve
  - **dossier propre de l’épreuve sur ce poste (docs/adr/0030)**
    - lu sur le poste, choisi puis enregistré par la commande, retiré ; pas dans l’épreuve
    - succès : pas de toast d'erreur
    - à la création (épreuve sans identifiant) : section absente, rien n’est lu
    - sans bureau : section absente, enregistrement possible
    - **refus %s (#2260)** _(each)_
      - toast d'erreur, dossier affiché inchangé

</details>

<details>
<summary><code>src/renderer/components/CompetitionView.test.tsx</code> — 21 tests</summary>

- **CompetitionView**
  - affiche la navigation des phases, appel actif et poules verrouillées
  - sans élimination directe, la phase tableau est absente
  - « Préparer les poules » désactivé sous 3 tireurs pointés
  - 3 tireurs pointés : une poule unique de 3 (#2666)
  - génère les poules, sans rien écrire en base, et passe en préparation
  - préparation non lancée : le tirage du poste est relu au rechargement, pas de nouveau tirage
  - préparation non lancée : nombre et critères gardés par le poste, repris au rechargement (docs/adr/0066)
  - lancement : réglages envoyés avec la composition, brouillon du poste effacé, préparation figée (docs/adr/0066)
  - vue figée : arbitre choisi écrit par assignMatches (pools\[\].referees avec rôle, ADR-0084)
  - repréparation : rien n’est écrit avant « Relancer » (ni commande, ni brouillon du poste)
  - préparation écrite en base par une version précédente : relue (lecture seule)
  - restaure la phase sauvegardée (session) et permet de revenir en arrière
  - résultats : horaire annoncé et poules du tour courant transmis au PDF complet (ADR-0079 §9, #2813)
  - résultats : abandon d’un tireur issu du tour d’avant sur un tour abandonLast, dernier du tour au classement transmis (ADR-0083)
  - cliquer une phase désactivée ne change pas de phase
  - plusieurs tours de poules : libellé « tour 1/2 »
  - l'appel se stabilise : plus aucun rendu une fois chargé
  - pointer un tireur met à jour son statut en base
  - **accès aux étapes et relance (#1499)**
    - Préparation grisée avant « Préparer », Poules grisée avant « Lancer »
  - **compétition par équipes (#1085)**
    - remplace poules/tableau individuels par les phases équipes
    - « Composer les équipes » ouvre la phase équipes intégrée (sans modale)

</details>

<details>
<summary><code>src/renderer/components/CompetitionViewSplit.test.tsx</code> — 2 tests</summary>

- deux groupes tirés et joués, changement d’onglet, rechargement : les deux tableaux restent
- groupe des femmes extrait en épreuve séparée par la commande (lot A3)

</details>

<details>
<summary><code>src/renderer/components/CompetitionViewTeams.test.tsx</code> — 10 tests</summary>

- épreuve neuve : état et bloc « teams » dès la création, sans écriture de l’écran
- épreuve d’avant E1 (rencontres de l’écran) : reprise telle quelle, rien réécrit ni tiré
- composition et poules depuis l’écran : inscription, affectation, tirage par le contrat
- relais à l’écran : touches comptées localement, fin, réouverture, remplacement, refus traduit
- tableau : rien à l’ouverture, tiré par le bouton ; égalité au dernier relais tranchée
- carton de relais : donné et annulé par le moteur, affiché après sa réponse, refus traduit
- noir individuel en FIE : tireur et équipe exclus (o.99.7.b), « Exclue », rencontres refusées
- abandon sans remplaçant : withdrawTeam (o.99.7.a), « N’a pas terminé »
- classement : l’équipe qui abandonne garde son rang, « N’a pas terminé » ; hors liste des retirées
- carton E (arène Sabre Laser) : escalade du moteur, annulation

</details>

<details>
<summary><code>src/renderer/components/Confetti.test.tsx</code> — 4 tests</summary>

- **Confetti**
  - ne rend rien quand inactif
  - rend un canvas plein écran quand actif
  - ne rend rien quand désactivé dans les paramètres
  - ne rend rien quand le système demande de réduire les animations

</details>

<details>
<summary><code>src/renderer/components/ConfirmDialog.test.tsx</code> — 10 tests</summary>

- **ConfirmProvider / useConfirm**
  - affiche le message et les libellés par défaut
  - résout true sur confirmation
  - résout false sur annulation
  - utilise des libellés personnalisés
  - Échap annule le dialogue
- **useConfirm hors provider**
  - refuse sans appeler window.confirm
- **prompt()**
  - résout la valeur saisie sur OK
  - Entrée valide la saisie
  - résout null sur annulation
  - hors provider résout null (window.prompt non supporté)

</details>

<details>
<summary><code>src/renderer/components/DayAlertSettingsSection.test.tsx</code> — 5 tests</summary>

- **DayAlertSettingsSection**
  - profil vierge : alerte allumée, seuil 10 min
  - retard toléré : 1 à 120 enregistré, hors bornes refusé sans écriture
  - repos entre deux tours : 0 à 60 enregistré, hors bornes refusé, actif même alerte éteinte
  - seuil valide enregistré ; hors 1–120 refusé sans écriture
  - décocher éteint l’alerte et grise le seuil

</details>

<details>
<summary><code>src/renderer/components/DayStripBoardPanel.test.tsx</code> — 6 tests</summary>

- **DayStripBoardPanel (#1878)**
  - piste occupée, piste libre avec proposition, réservation résumée
  - piste occupée : détail lu en base (poule en cours) quand il concerne la même épreuve
  - Affecter : la piste libre reçoit le travail choisi
  - réservation : tableau de 8 enregistré pour une seule épreuve
  - affectation automatique activée depuis la case
  - sans saisie distante : occupation prévue en base, sans proposition

</details>

<details>
<summary><code>src/renderer/components/DeveloperModeSettingsSection.test.tsx</code> — 2 tests</summary>

- **DeveloperModeSettingsSection**
  - décoché sur un profil vierge
  - cocher enregistre developerMode: true et prévient les écrans ouverts

</details>

<details>
<summary><code>src/renderer/components/EditFencerModal.test.tsx</code> — 8 tests</summary>

- **EditFencerModal**
  - préremplit les champs depuis le tireur
  - enregistre les modifications (nom en majuscules) puis ferme
  - date de naissance préremplie (base : minuit UTC), modifiable et effaçable
  - licence et champs des fichiers FFF modifiables
  - le bouton fermer ferme la modale
- **EditFencerModal : entrée en équipes (docs/adr/0043, F4c)**
  - préremplit les membres et le niveau ; individuel : aucun champ d’équipe
  - niveau et marqueur modifiés ; catégorie saisie gardée tant que les naissances ne changent pas
  - une date de naissance modifiée laisse le moteur recalculer la catégorie

</details>

<details>
<summary><code>src/renderer/components/ErrorBoundary.test.tsx</code> — 3 tests</summary>

- **ErrorBoundary**
  - rend les enfants quand il n’y a pas d’erreur
  - affiche l’UI par défaut quand un enfant lève une erreur
  - affiche le fallback personnalisé s’il est fourni

</details>

<details>
<summary><code>src/renderer/components/EventArchiveExport.test.tsx</code> — 2 tests</summary>

- **EventArchiveExport**
  - journée affichée cochée ; les journées cochées et le mot de passe sont envoyés
  - aucune journée cochée : bouton inactif

</details>

<details>
<summary><code>src/renderer/components/EventDayModal.test.tsx</code> — 15 tests</summary>

- **EventDayModal**
  - arbitre fleuret, journée fleuret et épée : seules ses épreuves sont envoyées (#2497)
  - pointe un arbitre une fois et choisit ses épreuves ; refus affiché (#2497)
  - affiche la journée, ses épreuves et le statut commun des arbitres
  - fenêtre ouverte : arbitres et pistes relus toutes les 10 s, pas la journée (ADR-0121)
  - épreuve répartie : détacher sa journée est refusé avec le texte traduit (ADR-0009)
  - rattache une épreuve et reporte les arbitres
  - ajoute un arbitre avec ses armes
  - nouvelle épreuve créée dans la journée (#2369) : bouton, puis rattachements relus
  - sans création possible : pas de bouton
  - ouvre l’onglet Salle de la journée choisie (#2706)
  - présence d’un arbitre : arrivée et départ saisis en HH:MM, envoyés en instants (#2700)
  - présence enregistrée : arrivée et départ affichés en HH:MM (#2700)
  - présence refusée : message, champs remis à l’état enregistré
  - pauses des arbitres : saisie dans la fenêtre Journées (#2712)
  - fenêtres des pistes : listées, ajoutées, retirées (#2700)

</details>

<details>
<summary><code>src/renderer/components/EventDayRefereeAssign.test.tsx</code> — 1 test</summary>

- **EventDayRefereeAssign**
  - épreuves cochées, aperçu, puis affectation

</details>

<details>
<summary><code>src/renderer/components/EventDaySplitsPanel.test.tsx</code> — 1 test</summary>

- **EventDaySplitsPanel**
  - traduit le refus %s _(each)_

</details>

<details>
<summary><code>src/renderer/components/FencerList.test.tsx</code> — 11 tests</summary>

- **FencerList**
  - affiche les tireurs
  - filtre via la recherche (debounce)
  - colonne nationalité masquée par défaut, affichable avec drapeau
  - le bouton ajouter déclenche onAddFencer
  - abandon : sans modale, toast Annuler qui restaure le statut
  - entrée en équipes (docs/adr/0043) : colonne Niveau et marqueur HANDI
  - « Scanner une carte » (docs/adr/0051) : fenêtre ouverte, liste rechargée après pointage
  - pas de bouton de scan sans rechargement ni épreuve
  - imprime l'appel affiché avec le titre de l'épreuve et le modèle « Appel » (#2718)
  - feuille d'appel : niveaux par défaut traduits, libellé saisi tel quel (ADR-0043, #2718)
- **FencerList : archives et photos sur un poste client (#2725)**
  - poste client : exports .bpf et photos inactifs, réservés au poste serveur

</details>

<details>
<summary><code>src/renderer/components/FirstSetupWizard.test.tsx</code> — 7 tests</summary>

- **FirstSetupWizard (docs/adr/0099)**
  - n'apparaît pas pour un compte refusé ni une fois terminé
  - « Plus tard » masque l’assistant sans le terminer
  - « Plus tard » tient pour la session (rechargement) ; la marque effacée, il revient
  - récapitulatif : adresse du serveur ; rôle choisi mais passé = rôle réellement enregistré
  - parcours complet : plage proposée, rôle par défaut, récapitulatif, fin
  - étapes passées : aucune plage envoyée, aucun rôle écrit
  - plage refusée : message affiché, retour à l’étape du réseau

</details>

<details>
<summary><code>src/renderer/components/FormulaPreviewSettingsSection.test.tsx</code> — 3 tests</summary>

- **FormulaPreviewSettingsSection**
  - libellé « Nouvelle interface de formule (aperçu) » ; case cochée sur un profil vierge
  - décocher enregistre formulaPreview: false et prévient les écrans ouverts
  - poste qui a désactivé le réglage : case décochée

</details>

<details>
<summary><code>src/renderer/components/GuidedTour.test.tsx</code> — 13 tests</summary>

- **GuidedTour**
  - se propose une fois sur une compétition vide
  - ne se propose pas sur une compétition déjà remplie
  - passer le parcours le masque et ne le refait pas apparaître
  - se relance depuis les paramètres
  - propose la saisie distante (optionnelle) en première étape
  - met en évidence la phase de l’étape en cours
  - revient à l’étape précédente avec le bouton Retour
  - entoure d’un halo les boutons utiles de l’étape
  - propose l’édition d’un match de tableau en dernière étape
  - Suivant avance d’une étape, Retour revient
  - refaire l’action après Retour fait avancer de nouveau
  - étape poules : explication glisser-déposer et halo sur Lancer quand la préparation est ouverte
  - étape poules : validée seulement une fois les poules lancées

</details>

<details>
<summary><code>src/renderer/components/HyperspaceCrawl.test.tsx</code> — 8 tests</summary>

- **toRoman**
  - convertit en chiffres romains
  - retombe en chiffres arabes hors bornes
- **warpSpeed**
  - accélère au saut puis revient en croisière
- **HyperspaceCrawl**
  - affiche épisode romain, titre et build
  - clic ferme
  - Échap ferme le crawl sans fermer la modale À propos
  - Entrée sur le numéro de build lance le crawl
- **playBladeMarch**
  - programme un swish + un clang par note de la marche

</details>

<details>
<summary><code>src/renderer/components/ImportModal.test.tsx</code> — 6 tests</summary>

- **ImportModal**
  - affiche le fichier et la liste des tireurs parsés
  - importe les tireurs sélectionnés (tous par défaut) puis ferme
  - le bouton fermer déclenche onClose
  - **XML avec \<Arbitres\> (#1504)**
    - affiche le nombre d'arbitres et bascule la liste
    - importe tireurs puis arbitres sélectionnés
    - sans onImportReferees : arbitres affichés, non importés

</details>

<details>
<summary><code>src/renderer/components/KeyboardShortcutsHelp.test.tsx</code> — 1 test</summary>

- **KeyboardShortcutsHelp (#1533)**
  - documente la navigation entre phases : Ctrl + 1…8 et Ctrl + ←/→

</details>

<details>
<summary><code>src/renderer/components/LanguageSelector.test.tsx</code> — 4 tests</summary>

- **LanguageSelector**
  - rend les langues disponibles
  - applique directement le changement sans prop onLanguageChange
  - délègue à onLanguageChange si fourni (mode sélection)
  - affiche un état de chargement

</details>

<details>
<summary><code>src/renderer/components/MatchRefereeRoles.test.tsx</code> — 5 tests</summary>

- **MatchRefereeRoles**
  - ajoute un arbitre dans le rôle choisi par assignReferee (match de tableau : V proposé)
  - match de poule : pas de vidéo ; changement de rôle d’un assistant et retrait
  - referee\_already\_assigned : refus affiché traduit
  - arbitre non neutre et avertissements du moteur : avis traduits, jamais ignorés
  - sans conflit ni avertissement : aucun avis

</details>

<details>
<summary><code>src/renderer/components/McpSettingsSection.test.tsx</code> — 9 tests</summary>

- **McpSettingsSection**
  - configuration du client : URL locale et jeton porteur
  - jeton illisible : message dédié plutôt que l’erreur brute
  - journal des appels : plus récent d’abord, erreurs signalées
  - journal vide : message
  - dossiers de l’agent : défauts, choix du dossier puis commande addAgentFolder, retrait
  - choix annulé : rien n’est ajouté
  - refus %s (#2260) : toast d’erreur, liste inchangée _(each)_
  - succès : pas de toast d’erreur
  - sans bureau (navigateur, vue DT) : bouton d’ajout absent, liste affichée

</details>

<details>
<summary><code>src/renderer/components/NewCompetitionModal.federal.test.tsx</code> — 6 tests</summary>

- **NewCompetitionModal : modèle proposé à l’import fédéral (docs/adr/0047)**
  - le mieux classé est choisi par défaut, avec sa raison et le badge « À valider »
  - simulation : effectif du fichier importé (8 tireurs), pas 32 (#2677)
  - simulation : effectif de l’XML d’un zip (#2677)
  - le DT peut en choisir un autre
  - le DT peut choisir une formule libre : épreuve créée sans formulaOrigin
  - contexte changé (sexe) : retour au standard (Q21)

</details>

<details>
<summary><code>src/renderer/components/NewCompetitionModal.test.tsx</code> — 13 tests</summary>

- **NewCompetitionModal**
  - crée une compétition avec le titre saisi
  - génère un titre par défaut si vide
  - propriétés saisies à la création : appliquées à cette compétition seulement
  - ni un clic à côté ni Échap ne ferment la modale ; la croix la ferme
  - le bouton annuler ferme la modale
  - pré-remplit et verrouille les champs depuis le .zip de l'extranet (#1938)
  - niveau GREG de l'import visible et modifiable dans Propriétés à la création (#1328)
  - format artistique : profil transmis, arme laser ou à la carte (docs/adr/0088)
  - format artistique : nombre de juges et président noteur transmis (ADR-0127 § 2)
  - format classique : arme à la carte ; sportif : aucun profil transmis
  - format SL artistique /20 : arme laser, profil transmis (docs/adr/0124)
  - règlements génériques : officiel notable et personnalisés notables seulement (ADR-0125 § 6)
  - format sportif (défaut) : aucun profil transmis

</details>

<details>
<summary><code>src/renderer/components/OBSOverlayConfig.test.tsx</code> — 4 tests</summary>

- **OBSOverlayConfig (#2847)**
  - l’endpoint JSON utilise l’identifiant d’arène arena{N}
  - options par défaut : aucun paramètre superflu
  - scores, inversion, logo et délai du résultat entrent dans l’URL
  - en HTTPS avec affichage public : URL HTTP ; sans lui : rappel

</details>

<details>
<summary><code>src/renderer/components/PdfPreview.announced.test.tsx</code> — 3 tests</summary>

- **aperçu des modèles PDF : heure annoncée d’exemple (#2813)**
  - heure d’exemple : 10:30
  - feuille de poule
  - feuille de match du tableau

</details>

<details>
<summary><code>src/renderer/components/PdfTemplateEditor.width.test.tsx</code> — 3 tests</summary>

- **PdfTemplateEditor : largeur des colonnes**
  - une saisie par colonne ; largeur enregistrée sur la colonne
  - vide ou hors bornes : largeur retirée (automatique)
  - pas de largeur pour les sections

</details>

<details>
<summary><code>src/renderer/components/PoolPrepView.test.tsx</code> — 47 tests</summary>

- **PoolPrepView (#1499)**
  - titres Min / Max séparés au-dessus des deux champs
  - le tireur ajouté depuis l'appel n'entre pas dans les poules avant la repréparation
  - bouton « Lancer » puis « Relancer » une fois les poules lancées
  - poules lancées non modifiées : « Aller aux poules », sans relance (#1992)
  - repréparation modifiée : « Relancer », retour par « Annuler la repréparation » seulement (docs/adr/0066)
  - brouillon : modifications reprises au retour depuis l'appel (#1649)
  - sans brouillon : publie l'état initial
- **PoolPrepView – brouillon de préparation (#1649)**
  - le brouillon prime sur les poules initiales (retour depuis l'appel)
  - modification manuelle → brouillon transmis
- **PoolPrepView — pastille du critère prioritaire (#1440)**
  - club en priorité 1 : pastille club, orange si doublon dans la poule
  - doublon inévitable (quota BPM - Escrime) : pas d’alerte
- **PoolPrepView — ordre officiel des matchs (#1964)**
  - trio du même club : n° 1, 2, 3 et table « trio de 7 »
  - pastille d’ordre sur sa propre ligne, après le titre « Poule N » (#2300)
  - ordre libre : pas de placement, pastille « Ordre libre »
- **PoolPrepView — arbitres de la préparation (docs/adr/0053)**
  - choix à la main par la modale de la poule lancée : non pointés masqués, arbitre stocké
  - plusieurs arbitres sans plafond, dans l’ordre : P puis A1, A2, rôles dans le brouillon (ADR-0084)
  - arbitre qui arrive plus tard (présence, #2700) : heure signalée sans refus
  - arbitre occupé sur une autre épreuve de la journée : avertissement sans refus (#1714)
  - retrait de l’arbitre
  - ordre d’entrée provisoire (moteur qui tire) : ni choix ni proposition, indication
  - conflit recalculé à la permutation d’un tireur entre poules (docs/adr/0053)
  - conflit de neutralité (club d’un tireur) : texte et icône
  - proposition du moteur en aperçu, appliquée par numéro de poule
  - poule dédoublée : sur chaque piste son P puis ses A, renvoyés avec leur piste (ADR-0084 §1, §5)
  - les arbitres déjà choisis partent dans la composition de la proposition
  - les arbitres suivent le numéro de poule à un nouveau tirage
  - sans épreuve (hors moteur) : ni proposition ni choix
- **PoolPrepView — préparation figée après le lancement (docs/adr/0066)**
  - lecture seule : réglages lancés affichés, ni nombre ni tailles modifiables
  - « Aller aux poules » sans relance ; « Repréparer » proposé tour ouvert
  - arbitre modifiable tour ouvert : écrit par onRefereesChange
  - arbitre non neutre en vue figée : avertissement affiché, sans refus (ADR-0014, 0053)
  - arbitre occupé ailleurs dans la journée, vue figée : avertissement sans refus (ADR-0053, 0066 §2)
  - conflits de séparation affichés, sans « Optimiser » (tireurs figés, ADR-0066 §2)
  - piste modifiable tour ouvert (mode expert) : écrite par onStripChange, sans affichage anticipé
  - tableau généré : lecture seule totale, pas de « Repréparer »
  - réglages inconnus (lancement antérieur) : critères « non enregistrés »
- **PoolPrepView — réglages envoyés au lancement (docs/adr/0066)**
  - « Lancer » transmet nombre, tailles et critères ordonnés
  - repréparation : « Annuler la repréparation » revient à la vue figée
- **PoolPrepView — poule dédoublée (docs/adr/0074 §1)**
  - formule à 2 pistes : « Pistes 1-2 », pistes envoyées au lancement
  - mode expert : nombre de pistes de la poule, retour à une piste
- **PoolPrepView — poules de niveau par rang (docs/adr/0081)**
  - poules tirées en blocs de rangs consécutifs, meilleurs en poule 1
  - club, région, nation inactifs et non modifiables, avec la raison
  - brouillon avec le club actif : rendu inactif
- **PoolPrepView — poules de niveau par rang : déplacement à la main (docs/adr/0081)**
  - le DT déplace toujours un tireur d’une poule à l’autre
- **PoolPrepView — poules de niveau par rang : lancement (docs/adr/0081, ADR-0066 §1)**
  - préparation envoyée au lancement : classement seul actif, même avec le club actif au brouillon
- **PoolPrepView — taille des poules d’un tour en vagues (docs/adr/0043)**
  - ordre %s : tailles de 2 à %i admises, au-delà refusées _(each)_
- **PoolPrepView — poules « par niveau » (docs/adr/0043 F4c)**
  - byLevel : critère « Niveau » actif et rang de niveau transmis au tirage

</details>

<details>
<summary><code>src/renderer/components/PoolRankingView.test.tsx</code> — 5 tests</summary>

- **PoolRankingView – exclusions (#1440)**
  - carton noir → rang « - » + icône ; exclusion simple → DNF
- **PoolRankingView – indice**
  - un seul signe : +18, +0, -21 (rejeu des Titans, « ++18 » affiché)
- **PoolRankingView – « Recalculer » sur tous les tours (#2735)**
  - classement général fourni par computeRanking (cumul, éliminés des tours précédents)
- **PoolRankingView – origine du classement (#2746)**
  - encadré sous le tableau et origine transmise à l’impression
  - classement initial (sans poules) : ni encadré ni origine imprimée

</details>

<details>
<summary><code>src/renderer/components/PoolView.test.tsx</code> — 46 tests</summary>

- **PoolView - saisie simplifiée : suppression au survol**
  - survoler une case scorée puis appuyer sur Suppr efface le score du match
  - n'efface rien si la souris ne survole aucune case
  - Suppr est sans effet hors saisie simplifiée
- **PoolView - saisie simplifiée : correction d'un score enregistré (#1046)**
  - préremplit la case avec le score enregistré
  - Entrée enregistre le nouveau score en gardant celui de l'adversaire
  - victoire au score max préremplie en « V » (#1990)
  - Tab sur une case enregistrée non modifiée : case suivante, sans réenregistrer (#1990)
  - Maj+Tab : case précédente (#1990)
  - chiffre sans ambiguïté : enregistré sans Entrée ni Tab (#1990)
  - égalité au score max refusée (#1990)
- **PoolView - couverture saisie, matrice et statuts (#1084)**
  - matrice : affiche victoire/défaite dans les cases du match terminé
  - matrice : case non saisie proposée à la saisie
  - en-tête : indique l'avancement puis « Terminée » selon pool.isComplete
  - saisie des deux cases d'un match neuf : un seul onScoreUpdate avec les deux scores
  - refuse un match nul
  - V = victoire au score maximum
  - W+chiffre désigne le vainqueur d’une égalité (case saisie en premier)
  - W+chiffre désigne le vainqueur d’une égalité (case miroir)
  - W+chiffre hors égalité : victoire au score indiqué (#2484)
  - W+chiffre face à un score plus élevé : refusé (#2484)
  - W refusé si le départage par victoire est inactif
  - refuse un score supérieur au maximum
  - bouton « Annuler ce résultat » : déclenche onMatchReset sans ouvrir la saisie
  - feuille signée par tous : bandeau de verrouillage et saisie bloquée
  - tireur abandonné : case de la matrice marquée comme statut spécial
- **PoolView - poule figée par le tableau (#1996)**
  - tableau tiré : bandeau, cases verrouillées, pas de saisie
  - mode correction : saisie possible, transmise pour vérification
- **PoolView - fenêtre de saisie du score (validatePoolScore, #1979 lot 4b)**
  - score valide : enregistré, sans vainqueur imposé
  - vue inversée : scores remis dans l’ordre du match
  - refusé : %s _(each)_
  - égalité + V à gauche : vainqueur A
  - V puis 3 : victoire au score maximum (#3098)
  - W4 puis 4 : égalité gagnée par le tireur W (#3098)
  - W4 face à 5 : refusé (#3098)
  - vue inversée, égalité + V à gauche : vainqueur B (tireur affiché à gauche)
  - égalité sans V, départage actif : choix du vainqueur proposé, rien enregistré
- **PoolView - remplissage automatique des scores : mode développeur (#2378)**
  - bouton masqué par défaut (profil vierge)
  - bouton masqué sans poste (navigateur)
  - bouton visible quand le mode développeur est actif
- **PoolView - impression de la feuille (docs/adr/0064)**
  - carte de l’épreuve : le bouton ouvre la boîte commune des poules
  - poule seule : sa boîte ; sortie enregistrée avec la piste imprimée, annulation : rien
  - arbitre changé pendant la boîte ouverte : la feuille de l’aperçu est enregistrée
- **PoolView - heure annoncée de la poule (docs/adr/0079 §9, docs/adr/0064)**
  - sortie enregistrée avec l’empreinte de la feuille portant l’heure annoncée
  - même heure annoncée : imprimée ; republication qui la change : modifiée (à réimprimer)
  - sans version publiée : empreinte d’avant, feuille imprimée sans heure toujours à jour
- **PoolView - remise à zéro d’une feuille signée (ADR-0072)**
  - feuille verrouillée, « Corriger la feuille » : le poste déverrouille la poule

</details>

<details>
<summary><code>src/renderer/components/PrivacySettingsSection.test.tsx</code> — 3 tests</summary>

- **PrivacySettingsSection**
  - trouve une personne et l’anonymise après confirmation
  - archive chiffrée : refuse des mots de passe différents
  - export JSON d’une personne : getPersonData puis « Enregistrer sous »

</details>

<details>
<summary><code>src/renderer/components/QRCodeShare.test.tsx</code> — 5 tests</summary>

- **QRCodeShare**
  - affiche le titre du mode résultats et les onglets
  - affiche un message si le serveur distant n’est pas démarré
  - bascule vers l’onglet pointage
  - la croix en haut à droite déclenche onClose, plus de bouton Fermer en pied (#1858)
  - propose l’impression du QR Code (#1858)

</details>

<details>
<summary><code>src/renderer/components/QuestPhaseView.print.test.tsx</code> — 1 test</summary>

- **Tour Quest : suivi des impressions (docs/adr/0064)**
  - la poule du Tour Quest reçoit le suivi des impressions de l’épreuve

</details>

<details>
<summary><code>src/renderer/components/ResultsView.filters.test.tsx</code> — 15 tests</summary>

- **Résultats : filtres du classement final**
  - aucun filtre réglé : rien n’est proposé, classement complet inchangé
  - formule sans filtres : rien n’est proposé non plus
  - seuls les critères réglés sont proposés, avec les valeurs présentes
  - filtre : lignes gardées, rangs depuis 1, ex aequo conservés
  - niveaux de la formule : libellés saisis tels quels
  - CSV : classement filtré
  - PDF du classement et impression : classement filtré, critères dans le titre
  - XML fédéral et FFF : classement complet, jamais filtré
  - épreuve mixte sans filtres dans la formule : le sexe est proposé, seul (#2734)
  - épreuve non mixte sans filtres : rien n’est proposé
  - FFF filtré : entrée distincte, classement filtré, nom suffixé ; FFF complet inchangé (#2734)
  - FFF filtré : entrée grisée quand le classement filtré est vide
  - livre PDF signé : classement complet, jamais filtré (docs/adr/0043, F4d)
  - livre PDF signé : horaire annoncé et poules du tour courant transmis (ADR-0079 §9, #2813)
  - champion et podium : toujours ceux du classement complet

</details>

<details>
<summary><code>src/renderer/components/ResultsView.plate.test.tsx</code> — 4 tests</summary>

- **ResultsView : consolante (ADR-0078)**
  - panneau « plate-ranking » sous le classement officiel, qui ignore la consolante
  - sans plateRanking : pas de panneau
  - PDF du classement officiel : sans les lignes de la consolante
  - PDF « Consolante » : exportResultsToPDF reçoit les lignes de la consolante

</details>

<details>
<summary><code>src/renderer/components/ResultsView.split.test.tsx</code> — 6 tests</summary>

- **Résultats de l’épreuve d’origine scindée (ADR-0039)**
  - bloc « Branches » : libellé, nombre de tireurs, bouton « Ouvrir »
  - « Ouvrir » ouvre la compétition fille
  - classement : seuls les tireurs restés dans l’origine, ni champion ni podium
  - par sexe, Hommes et Dames partis : ni champion ni podium, seuls les éliminés classés
  - tous les tireurs partis dans les filles : pas de tableau de classement vide
  - épreuve non scindée : pas de bloc « Branches »

</details>

<details>
<summary><code>src/renderer/components/ResultsView.stage.test.tsx</code> — 7 tests</summary>

- **Résultats après un tableau arrêté (ADR-0037)**
  - écran : restants, puis éliminés du tableau « Tableau de 4 »
  - CSV : même classement et même libellé
  - XML FFE et FIE : fichier du moteur (getResultsXml, docs/adr/0076 décision 5)
  - PDF du classement et livret : classement final, tableau clos
- **Résultats : tableau préliminaire clos suivi d’un tableau (ADR-0037 amendée)**
  - livret : tableau en cours, puis le préliminaire clos
- **Origine du classement (#2740)**
  - écran : encadré tiré de la formule ; PDF, impression et livret : mêmes lignes
  - écran : un exclu au classement ajoute la ligne des exclus (ADR-0043, F4d)

</details>

<details>
<summary><code>src/renderer/components/RulesProfilesSettingsSection.test.tsx</code> — 9 tests</summary>

- **RulesProfilesSettingsSection**
  - liste vide : le dit, et l’import .choreg reste possible
  - modification : document entier et révision attendue, durées saisies en secondes
  - saisie illisible : rien n’est envoyé
  - dupliquer et exporter
  - suppression seulement après confirmation
  - officiel : lecture seule, ni enregistrement ni suppression
  - import refusé : message traduit avec le détail du moteur
  - personnalisé : nom et révision affichés, jamais « Officiel »
  - règlement non notable : dit qu’il n’est pas proposé à la création ; pas de nom de personne

</details>

<details>
<summary><code>src/renderer/components/SettingsModal.test.tsx</code> — 12 tests</summary>

- **SettingsModal**
  - affiche un onglet par section et seulement le contenu de l'onglet actif
  - Affichage : « auteur de la saisie » décoché par défaut, gardé sur le poste (#2477)
  - change d'onglet et mémorise le choix
  - rouvre sur le dernier onglet utilisé
  - la recherche filtre toutes les sections (insensible aux accents)
  - écran de démarrage : réglage présent avec le bureau
  - sans bureau : ni réglage de mise à jour ni écran de démarrage
  - mises à jour : installation au démarrage sous « Vérifier automatiquement » (ADR-0077)
  - affiche un message si aucun résultat
- **SettingsModal – export / import des paramètres**
  - importe un fichier JSON (logo inclus) et met à jour le stockage
  - signale un fichier invalide
  - stockage du navigateur bloqué (navigation privée) : la modale reste utilisable (#2203)

</details>

<details>
<summary><code>src/renderer/components/Skeleton.test.tsx</code> — 1 test</summary>

- **TableSkeleton**
  - annonce le chargement et rend le nombre de lignes demandé

</details>

<details>
<summary><code>src/renderer/components/StationRolesSettings.test.tsx</code> — 13 tests</summary>

- **rôles personnalisés (ADR-0054 § 2)**
  - cases des seules permissions accordables ; rôle créé puis supprimé par le contrat
  - refus du moteur affiché, jamais décidé par l’écran
  - création de compte : rôle système ou rôle personnalisé choisi
- **éditeur de rôle, portée, matrice (ADR-0054 lot 5)**
  - permissions d’un rôle modifiées par updateRole
  - les rôles système sont proposés à la création
  - arbitre : sa piste devient une portée arena ; autres rôles : épreuves désignées
  - matrice en lecture : rôles et permissions fournis par le moteur
  - rôle porté par un compte : refus du catalogue traduit
  - nom de rôle déjà pris : refus du catalogue traduit
- **journal de sécurité (ADR-0054 § 8)**
  - refus et changements affichés, identifiants seulement
- **modification du rôle d’un compte existant**
  - rôle et portée remplacés par le contrat ; les autres rôles du compte sont gardés
  - refus du moteur à la modification : affiché, jamais décidé par l’écran
- **sélecteur d’épreuves du compte**
  - liste déroulante à choix multiple : les épreuves cochées deviennent ses portées

</details>

<details>
<summary><code>src/renderer/components/StripDriversPanel.test.tsx</code> — 3 tests</summary>

- **StripDriversPanel**
  - démarre Cyrano avec l’envoi des HELLO choisi, puis propose l’arrêt
  - démarre le broker OPP2 sans épreuve
  - journal des trames affiché à la demande ; interfaces proposées

</details>

<details>
<summary><code>src/renderer/components/TableauView.test.tsx</code> — 27 tests</summary>

- **TableauView**
  - génère un tableau de 8 pour 5 à 8 tireurs (7 matchs, byes inclus)
  - place chaque tireur éligible une seule fois au premier tour
  - exclut les tireurs abandon / forfait / exclu du tableau
  - petite finale à droite de la finale, même hauteur, avec ses affectations (#2931)
  - ajoute une petite finale (round 3) avec thirdPlaceMatch
  - en lecture seule, ne génère ni ne modifie le tableau
  - affiche les noms des tireurs et ouvre la saisie de score au clic sur un match
  - saisir un score fait avancer le vainqueur au tour suivant
  - playAllPositions : notifie les brackets de consolation sans erreur
  - tableau à tirer par le moteur, sans poule : taille prévue et « Classement d’entrée »
  - après des poules : titre « Classement après poules » inchangé
  - **affectation automatique des arbitres d’un tour (docs/adr/0084 §9)**
    - bouton frère de l’en-tête du tour, jamais dans le bouton replier / déplier
    - clic : assignReferees du tour, puis « Remplacer » coché : replace vrai
    - pistes : bouton sous chaque tour, ce tour seulement (#2928)
    - manques rendus par le moteur : affichés traduits
    - sans identifiant d’épreuve ou en lecture seule : pas de bouton
  - **vue pyramidale (#2480)**
    - disposition horizontale : un clic sur un match à deux tireurs ouvre la saisie
    - disposition pyramide : un clic sur un match à deux tireurs ouvre la saisie
    - un exempt n’ouvre pas la saisie
    - le score validé apparaît dans la vue pyramidale
  - **consolante**
    - avec plate : la section « plate-section » est rendue avec ses matchs
    - sans plate : pas de section
    - onComplete attend la fin de la consolante (plateSettled)
    - piste d’un match de la consolante : écrite par le moteur (onPlateAssign)
    - plate sans match : pas de section
  - **arbitres d’un match de classement**
    - la liste complète avec ses rôles passe par le moteur, non par l’état de session
    - sans refereeRoles : seul le principal connu est P, aucun rôle déduit de la position

</details>

<details>
<summary><code>src/renderer/components/TeamManagerViewFormula.test.tsx</code> — 25 tests</summary>

- **TeamManagerView — rang d’entrée (docs/adr/0044)**
  - inscription : rang facultatif transmis à registerTeam
  - rang affiché ; modifié par updateTeam, vidé : rang retiré (null)
- **TeamManagerView — phases de la formule d’équipe (docs/adr/0044)**
  - sans formule d’équipe : « Générer la poule », comme avant
  - tableau seul : le tableau se tire depuis l’onglet Équipes, puis s’affiche
  - petite finale (case round 1, position 1) affichée après la finale
  - classement final lu dans l’état (teams.finalRanking), jamais recalculé
- **TeamManagerView — tableau tiré par le moteur (teams.tableauSeeds, docs/adr/0044)**
  - qualification qui coupe : 4 équipes au tableau sur 5, comme le moteur
  - tableau tiré : tableau de 4 sans exempt, PDF sur les mêmes têtes de série
  - tableau sans poule : têtes de série au rang d’entrée du moteur
- **TeamManagerView — tableau tiré au sort (teams.tableauPlacement, docs/adr/0045)**
  - placement affiché et PDF : équipes par emplacement tiré, pas les têtes de série
- **TeamManagerView — mode, graine et PV du tableau d’équipes (docs/adr/0045)**
  - tableau sans poule tiré par paires : mode et graine affichés, PV imprimé par la plateforme
- **TeamManagerView — PDF du classement lu dans l’état (teams.finalRanking, docs/adr/0044)**
  - PDF du classement : classement final du moteur, équipe coupée comprise
- **TeamManagerView — export fédéral lu dans l’état (teams.finalRanking, docs/adr/0044)**
  - FFF : classement final du moteur, équipe coupée comprise ; XML FFE et FIE : fichier du moteur
- **TeamManagerView — remplaçant choisi (inFencerId, docs/adr/0044)**
  - deux remplaçants : celui qui entre se choisit
  - case « Remplacement définitif » : final envoyé (o.99.6.b) ; remplaçant sortant : retour sans entrant choisi
- **TeamManagerView — tirage du tableau d’équipes : machine ou manuel (docs/adr/0045)**
  - vue Équipes : choix du tirage en tête, avec le bouton qui le valide, avant la liste
  - graine saisie : transmise en seed à generateTeamTableau
  - tirage manuel par paires : aperçu, un clic pour l’emplacement du haut, manualOrder envoyé
  - Rejouer avec cette graine, aucun relais joué : même graine, remplacement
  - Rejouer avec cette graine : grisé, avec infobulle, si une équipe est retirée sur le tableau ; un retrait en poule ne grise pas
  - Rejouer avec cette graine, relais joués : confirmation explicite d’abord
- **TeamManagerView — tableaux de classement lus dans l’état (docs/adr/0046)**
  - « toutes les places » : tableaux affichés à l’écran et transmis au PDF du tableau
- **TeamManagerView — cible et palier des relais (docs/adr/0044)**
  - cible = palier × nombre de relais figés (12 × 5), pas celle de la formule actuelle
  - Sabre Laser « points », poule : plafond affiché selon la règle générale
  - Sabre Laser « points », tableau : plafond affiché selon la règle générale

</details>

<details>
<summary><code>src/renderer/components/TeamManagerViewPassivity.test.tsx</code> — 6 tests</summary>

- **TeamManagerView — cartons P (#2227)**
  - relais FIE : rouge P envoyé sans confirmation (essai à blanc puis commande)
  - relais Sabre Laser : pas de bouton carton P
  - arène Sabre Laser : pas de bouton carton P
  - noir P : confirmation avec rappel du relais en cours ; refus = rien envoyé
  - noir P confirmé : commande envoyée, rencontre décidée annoncée
  - cartons P listés, jaune P d’avant le 2026-12-09 compris (ADR-0028 § 5 bis) ; jaune et rouge P annulables (cancelTeamCard), noir P non

</details>

<details>
<summary><code>src/renderer/components/TeamTableauTree.test.tsx</code> — 7 tests</summary>

- **TeamTableauView : vue en arbre (#2381)**
  - arbre par défaut : tours titrés, avancement, score cumulé et relais en cours
  - case en attente : l’équipe qualifiée est déjà affichée en finale
  - exempts : carte « Exempt », branche vide non dessinée
  - clic sur une carte : saisie des relais dans une modale, fermée proprement
  - équipe retirée : rencontre non jouée non saisissable, mention sur l’équipe
  - petite finale sous la finale, tableaux de classement repliables, ancres
  - bascule « Liste des rencontres » ⇄ « Tableau »

</details>

<details>
<summary><code>src/renderer/components/TeamTableauView.test.tsx</code> — 3 tests</summary>

- **TeamTableauView : petite finale et tableaux de classement (ADR-0046)**
  - petite finale, puis tableaux de classement titrés par leurs places
  - sans « toutes les places » : aucun tableau de classement
- **TeamTableauView : raccourci vers la recherche par code (#2476)**
  - Ctrl+F depuis un autre champ : focus sur le code ; Q1 + Entrée ouvre la saisie

</details>

<details>
<summary><code>src/renderer/components/Toast.test.tsx</code> — 11 tests</summary>

- **ToastProvider / useToast**
  - rend les enfants
  - affiche un toast au déclenchement
  - disparaît automatiquement après 4 s
  - peut être fermé manuellement
  - conteneur annoncé via aria-live=polite
  - empile plusieurs toasts
- **useToast hors provider**
  - fournit un showToast no-op sans planter
- **Toast d’annulation (#1535)**
  - le bouton Annuler appelle le callback et ferme le toast
  - Ctrl+Z annule la dernière action et ferme son toast, une seule fois
  - Ctrl+Z dans un champ de saisie : annulation native, toast conservé
- **Toast d’erreur actionnable (#1535)**
  - affiche l’échec suivi de la cause et de l’étape suivante

</details>

<details>
<summary><code>src/renderer/components/Tooltip.test.tsx</code> — 7 tests</summary>

- **Tooltip**
  - apparaît au focus clavier avec role=tooltip et aria-describedby, se ferme avec Échap
  - ouverte au survol : Échap la ferme, texte long non tronqué (#2471)
  - flèche décorative : classe tooltip-arrow, masquée aux lecteurs, retirée avec la bulle
  - TipButton : aria-label par défaut et pas de title natif
- **placeTooltip (#1755)**
  - au-dessus, centré sur le déclencheur
  - bascule en dessous si pas de place en haut
  - recadré au bord droit de la fenêtre

</details>

<details>
<summary><code>src/renderer/components/VenueStripControlPanel.test.tsx</code> — 10 tests</summary>

- **buildRequest**
  - seuls les champs saisis partent
- **VenueStripControlPanel**
  - grille : liaison, piste occupée, accusé reçu
  - BAD MATCH signalé ; secours ACK et Resynchroniser sur les pistes chargées
  - envoi en masse : arme, noms, nations ; résultat par piste ; toutes ; remise à blanc
  - sans sélection ni champ : rien n’est envoyé
- **VenueStripControlPanel : modifier ou retirer une ligne (#2570)**
  - modifier : champs repris de la déclaration, enregistrement de la seule piste (arène gardée)
  - modifier : piste sans appareil déclarée en OPP2 ; IP invalide refusée
  - retirer : après confirmation, appareil de la piste à null ; piste sans appareil : bouton inactif
- **VenueStripBulkTools**
  - ajout en lot (IP incrémentée) puis export par contenu
  - import : erreurs du contrôle affichées ligne par ligne, rien d’écrit

</details>

<details>
<summary><code>src/renderer/components/VenuesSettingsSection.test.tsx</code> — 11 tests</summary>

- **resizeStrips**
  - conserve les libellés, tronque ou complète
- **VenuesSettingsSection**
  - liste les salles avec nombre de pistes et badge par défaut
  - crée une salle
  - refuse un nom vide
  - modifie une salle en gardant les libellés de pistes
  - enregistre libellé et appareil d’une piste
  - déclare un appareil OPP2 sur une piste (docs/adr/0023)
  - refuse une adresse IPv4 invalide sans enregistrer
  - définit la salle par défaut
  - supprime après confirmation seulement
  - affiche une erreur en toast si l’enregistrement échoue

</details>

<details>
<summary><code>src/renderer/components/VisionSettingsSection.test.tsx</code> — 1 test</summary>

- **VisionSettingsSection (#2472)**
  - choix daltonien et contraste élevé remontés ; aide décrite

</details>

<details>
<summary><code>src/renderer/components/WikiModalHelp.test.tsx</code> — 2 tests</summary>

- **WikiModal : ouverture sur une section**
  - affiche l'article demandé et amène l'ancre en vue
  - sans cible : démarrage rapide, aucun défilement

</details>

<details>
<summary><code>src/renderer/components/XiaomiRemotePanel.test.tsx</code> — 3 tests</summary>

- **XiaomiRemotePanel**
  - charge la liste une fois puis ne réinterroge pas le processus principal
  - ignore la liste poussée par une autre compétition
  - affiche le QR code de l'URL du lobby au clic

</details>

<details>
<summary><code>src/renderer/components/__tests__/ArenaQrCodesModal.test.ts</code> — 3 tests</summary>

- **buildQrSheetsHTML (#1039)**
  - répartit les QR Codes sur le nombre de feuilles attendu
  - utilise la grille correspondant au nombre par feuille
  - échappe le HTML des libellés

</details>

<details>
<summary><code>src/renderer/components/__tests__/DTCallNotification.test.tsx</code> — 11 tests</summary>

- **DTCallNotification (ADR-0059 §3)**
  - relit au montage les appels en cours (poste arrivé après l’appel), nom résolu dans l’épreuve
  - motif « %s » affiché (ADR-0105) _(each)_
  - appel levé (onDtCalls) : affiché, une seule alerte sonore par appel
  - relecture à la reconnexion : pas de nouvelle alerte pour un appel déjà connu
  - annulé par la tablette ou acquitté ailleurs : retiré
  - épreuve hors de la portée du compte : refus ignoré, les autres épreuves restent suivies
  - acquitter : acknowledgeDtCall, appel retiré ; refus : l’appel reste affiché
  - pas de bouton d'abandon pour un carton noir
  - le bouton demande l'abandon du tireur à la compétition puis solde l'appel
  - sans compétition ouverte pour traiter l'abandon, l'appel reste affiché
  - carton noir : le bouton demande le rapport fédéral du tireur (#2190)

</details>

<details>
<summary><code>src/renderer/components/__tests__/DayRefereeBreaksPanel.test.tsx</code> — 5 tests</summary>

- **DayRefereeBreaksPanel**
  - une fenêtre break par arbitre coché
  - pause déjà saisie : pas de doublon
  - refus : message
  - pause d’une partie des arbitres : leurs noms
  - retrait groupé de la plage

</details>

<details>
<summary><code>src/renderer/components/__tests__/DayUnavailabilityPanel.test.ts</code> — 4 tests</summary>

- **presenceText**
  - sans fenêtre : rien
  - arrivée, départ et pause, dans cet ordre
  - départ seul
  - arbitre qui tire : fenêtre d’indisponibilité, échauffement compris, et motif (docs/adr/0071 §4)

</details>

<details>
<summary><code>src/renderer/components/__tests__/MatchAuditLog.test.tsx</code> — 3 tests</summary>

- **MatchAuditLog — vue compétition**
  - affiche tous les matchs avec colonne Match, puis filtre par match
  - filtre par arbitre (saisie ou assignation)
- **MatchAuditLog — replay (#1074)**
  - rejoue le match sélectionné événement par événement

</details>

<details>
<summary><code>src/renderer/components/__tests__/PlateRankingPanel.test.tsx</code> — 2 tests</summary>

- **PlateRankingPanel**
  - rien sans classement
  - rangs de la consolante et PDF

</details>

<details>
<summary><code>src/renderer/components/__tests__/ProxySettingsSection.test.tsx</code> — 5 tests</summary>

- **ProxySettingsSection**
  - système / aucun : appliqué immédiatement
  - manuel : serveur + exclusions envoyés au clic sur Appliquer
  - sans poste : section masquée
  - refus du poste → message d’adresse invalide
  - test de connexion : route affichée

</details>

<details>
<summary><code>src/renderer/components/__tests__/RankingCriteriaInfo.test.tsx</code> — 5 tests</summary>

- **RankingCriteriaInfo (#2363)**
  - est fermé par défaut, puis s’ouvre au clic
  - épée / fleuret / sabre : V/M, indice, touches données, sans Quest
  - sabre laser : points Quest/match et victoires par cotation
  - se ferme avec Échap et rend le focus au bouton
  - se ferme avec le bouton Fermer

</details>

<details>
<summary><code>src/renderer/components/__tests__/RefereeManager.test.tsx</code> — 14 tests</summary>

- **Gestion des arbitres par les commandes du contrat (docs/adr/0018)**
  - ajout par la touche Entrée : prénom et nom séparés, arbitre ajouté à la liste
  - nom vide : message, aucune commande
  - modification : identité envoyée à updateRefereeDetails
  - pointage d’un arbitre : setRefereeAvailability
  - arbitre en formation coché : liste complète par setRefereeingSettings (#2500)
  - « Tout pointer » : une seule commande pour tous les non pointés
  - suppression : unregisterReferee, arbitre retiré de la liste
  - suppression refusée par le moteur (match en cours) : message, liste inchangée
  - historique : lu par listRefereeMatches
  - présence datée de la journée (#2700) : « Arrive à 12:00 » sur la ligne de l’arbitre
  - affectation automatique : assignReferees sur les poules puis chaque tour, verrous envoyés (docs/adr/0084 §5)
- **Onglet Arbitres : rôles et réglages d’affectation**
  - un choix de rôle par arbitre du match (docs/adr/0084 §9)
  - réglages enregistrés dans l’épreuve : chaque changement envoie setRefereeingSettings (docs/adr/0014)
  - arbitre du même club qu’un tireur : avertissement de neutralité (docs/adr/0014)

</details>

<details>
<summary><code>src/renderer/components/__tests__/ScoreAuditLog.test.tsx</code> — 3 tests</summary>

- **ScoreAuditLog — colonne Arbitre (#1031)**
  - affiche l'arbitre saisi, sinon le ou les arbitres assignés au match
- **ScoreAuditLog — compacter / déplier (#1123)**
  - masque les entrées au-delà des premières en mode compact, puis les réaffiche
- **ScoreAuditLog — motif de correction après tirage du tableau (#1996)**
  - motif affiché pour une correction, motif technique masqué, auteur générique non affiché

</details>

<details>
<summary><code>src/renderer/components/__tests__/SeasonRankingView.test.tsx</code> — 4 tests</summary>

- **Classement de saison par le contrat (docs/adr/0018)**
  - lit le classement et les épreuves versées par getSeasonRanking
  - verse une épreuve : includeInSeason, puis relecture
  - retire une épreuve : excludeFromSeason
  - remise à zéro après confirmation : resetSeason

</details>

<details>
<summary><code>src/renderer/components/__tests__/ThemeEditor.test.tsx</code> — 3 tests</summary>

- **ThemeEditor – thèmes prédéfinis**
  - liste les thèmes prédéfinis de la section
  - thème prédéfini chargé en lecture seule
  - dupliquer → copie modifiable sauvegardée sous un nouvel id

</details>

<details>
<summary><code>src/renderer/components/__tests__/UpdateAutoStartSetting.test.tsx</code> — 5 tests</summary>

- **UpdateAutoStartSetting (ADR-0077)**
  - Windows : case décochée, le clic envoie la commande
  - l'aide dit que l'application peut se fermer et se relancer au démarrage
  - commande refusée : la case revient à son état
  - sans « Vérifier automatiquement » : case inactive
  - hors Windows ou hors poste : réglage masqué

</details>

<details>
<summary><code>src/renderer/components/__tests__/UpdateMenuButton.test.tsx</code> — 7 tests</summary>

- **UpdateMenuButton — bouton clignotant de l’en-tête**
  - sans bureau (navigateur, vue DT) : aucun bouton de mise à jour
  - « À jour » après vérification ; clic → revérifie
  - « Mise à jour dispo » clignotant dès update:available
  - vérification au lancement désactivée : pas de requête, bouton « Vérifier »
  - mise à jour trouvée au lancement : clic ouvre la bannière avec la version
  - clic : réaffiche la bannière fermée
  - animation de clignotement définie (et coupée si mouvement réduit)

</details>

<details>
<summary><code>src/renderer/components/__tests__/UpdateNotification.test.tsx</code> — 8 tests</summary>

- **UpdateNotification — mise à jour intégrée**
  - sans bureau : aucun abonnement, rien ne s’affiche
  - se désabonne au démontage (ses écouteurs seulement)
  - s’affiche sur update:available et installe sans ouvrir le navigateur
  - affiche la progression du téléchargement
  - téléchargement lancé depuis le menu : bannière + barre de progression sans update:available
  - bouton désactivé + lame affichée pendant le téléchargement
  - erreur %s : message explicite (plus de clic muet) _(each)_
  - ses styles sont dans une feuille chargée (components.css)

</details>

<details>
<summary><code>src/renderer/components/analytics/AnalyticsCharts.test.tsx</code> — 4 tests</summary>

- **AnalyticsCharts — zones données / reçues**
  - affiche les mannequins des touches données et reçues, filtrables par tireur
  - filtre par club
- **AnalyticsCharts — armes olympiques (#1817)**
  - Global en tête, indice moyen, KPI du tireur sélectionné à la place du classement
- **AnalyticsCharts — motifs de cartons traduits (#1817)**
  - libellé français + infobulle

</details>

<details>
<summary><code>src/renderer/components/analytics/TouchZoneHeatmap.test.tsx</code> — 3 tests</summary>

- **zoneShade**
  - foncé = plus sollicitée, moyen = intermédiaire, clair = plus faible
  - zone sans touche = none ; deux zones touchées = foncé / clair
- **TouchZoneHeatmap**
  - affiche les trois zones, dont C, avec leur classe de rang

</details>

<details>
<summary><code>src/renderer/components/analytics/WeaponStatsCard.test.tsx</code> — 4 tests</summary>

- **WeaponStatsCard (#1817)**
  - armes olympiques : écart, cartons/match, abandons, temps limite
  - tournoi des rapières : mêmes indicateurs que l'épée
  - arme personnalisée hors rapières : indicateurs historiques
  - sabre laser : indicateurs historiques

</details>

<details>
<summary><code>src/renderer/components/app/AppHeader.choreographies.test.tsx</code> — 1 test</summary>

- **barre du haut**
  - ouvre les chorégraphies depuis un accueil vide, sans épreuve ni club

</details>

<details>
<summary><code>src/renderer/components/app/AppTabBar.test.tsx</code> — 5 tests</summary>

- **AppTabBar**
  - affiche les onglets et relaie les actions
  - glisser-déposer : réordonne les onglets
  - bouton Détacher à gauche de la croix, sans changer d’onglet
  - sans onDetachTab : pas de bouton Détacher
  - onglet Salle : « Salle · nom », actif, détacher et fermer sans changer de vue (#2706)

</details>

<details>
<summary><code>src/renderer/components/app/ClientConnection.test.tsx</code> — 17 tests</summary>

- **ConnectServerModal (docs/adr/0029)**
  - HTTPS, première fois : empreinte affichée, connexion après confirmation
  - recherche sur le réseau (mDNS) : un poste trouvé remplit l’adresse et vérifie
  - QR « Rejoindre la salle » : adresse remplie, empreinte confirmée (#2460)
  - QR dont l’empreinte diffère du certificat servi : refus (#2460)
  - QR lu par la caméra : un autre QR est ignoré, puis adresse remplie (#2460)
  - autre QR : message, aucune vérification (#2460)
  - empreinte différente de celle retenue : connexion impossible
  - HTTP hors boucle locale : avertissement à accepter, puis refus traduit
- **bandeau du mode client (docs/adr/0029)**
  - hors Electron (navigateur) : poste seul, sans erreur
  - session fermée par le serveur : retour au poste seul annoncé après rechargement
  - poste seul : bouton de connexion
  - connecté : compte, serveur, HTTP et coupure signalés
- **état de connexion suivi (#2721)**
  - session fermée par le serveur : indicateur posé, écran rechargé
  - useIsClientStation : inconnu (null) avant la réponse, puis suivi des avis
  - useIsClientStation : poste injoignable (requête refusée) → poste seul
- **isClientStation : action ponctuelle (#2725)**
  - connecté ou en reconnexion : poste client
  - déconnecté, réponse vide ou requête refusée : poste seul

</details>

<details>
<summary><code>src/renderer/components/app/DetachedDayApp.test.tsx</code> — 3 tests</summary>

- **DetachedDayApp**
  - bandeau : titre Salle, rattacher envoie bpm:attach-day à la principale
  - épreuve demandée : ouverte dans la fenêtre principale ; principale absente : message
  - bpm:close-day-window de la principale ferme la fenêtre ; autre émetteur ou journée : rien

</details>

<details>
<summary><code>src/renderer/components/app/StationJoinQr.test.tsx</code> — 2 tests</summary>

- **StationJoinQr**
  - contenu : adresse et empreinte ; impression avec les deux
  - HTTP : pas de QR

</details>

<details>
<summary><code>src/renderer/components/artistic/ArtisticFiles.test.tsx</code> — 8 tests</summary>

- .bpm dans un groupe « Compétition » à part
- avertissement de données personnelles affiché
- **liste des tireurs**
  - .fff : arme « %s », liste d’engagés sans résultat _(each)_
  - .txt : tireurs de l’épreuve, sans note ni rang de l’épreuve
  - aucun tireur : pas de groupe, comme en sportif
- **sauvegarde .bpm**
  - contenu du contrat, enregistré par la plateforme
  - refus du contrat : annoncé, rien d’enregistré
  - %s : même refus qu’en sportif, rien ne part _(each)_

</details>

<details>
<summary><code>src/renderer/components/artistic/ArtisticJudgeView.test.tsx</code> — 20 tests</summary>

- **ArtisticJudgeView**
  - ouvre la prestation en cours pour le juge lié, avec l’envoi à son nom
  - président-juge : garde sa feuille, signalé comme président
  - page du jury par code : le président a la délibération en variante « président », autorité à son nom
  - président qui ne note pas : la délibération sans feuille de notes (ADR-0127 § 8)
  - président qui ne note pas : choisit le programme où il ouvre un vote (ADR-0127 § 11)
  - délibération : la tablette du président y reste, avec le panneau (ADR-0097 § 7)
  - pas de délibération : juré non président, ou compte du réseau (hors page du jury)
  - président : signalé ; rien à noter : message, aucune feuille
  - la prestation suivante s’ouvre seule ; un choix du juge n’est plus écrasé
  - état d’envoi annoncé : %s _(each)_
  - **deux programmes : suit le passage (ADR-0127 § 6, ADR-0097 § 7)**
    - la prestation et le programme du passage en cours, puis du suivant
    - un passage choisi par le juge n’est plus remplacé
    - vote attendu en délibération : la feuille passe au programme du vote
    - sans passage conduit : le bulletin clos laisse la place à l’autre programme
    - sans passage conduit : le programme choisi reste quand la prestation suivante s’ouvre
- **ArtisticGate : place dans le jury**
  - compte lié à un juge : sa feuille seule
  - poste local ou Direction (%s, %s) : écran complet _(each)_
  - lecture de la place refusée : écran complet, comme avant
  - compte sans lien : message, ni feuille ni écran complet
  - place en cours de lecture : squelette ; épreuve sportive : enfants, place jamais lue

</details>

<details>
<summary><code>src/renderer/components/artistic/ArtisticParticipants.test.tsx</code> — 18 tests</summary>

- **tireurs**
  - inscription à la main par registerFencers, puis liste relue
  - modification par updateFencerDetails
  - import par les lecteurs existants (ImportModal), XML ou FFE reconnus à la lecture
  - ni capitaine, ni assistants, ni figurants
- **prestations**
  - Kata : une action, une prestation par tireur coché, titre « Kata » et numéro, jamais un nom
  - solo : libellé et numéro ; un seul coché ne se titre pas à la main
  - équipe : une prestation titrée du nom d’équipe, avec ses fencerIds
  - effectif hors bornes : avertissement, inscription permise
  - noms affichés à côté du titre
  - sorties : withdrawn, excluded, cancelled après confirmation ; aucune suppression
  - annulation : rien n’est écrit ; prestation publiée : aucune sortie
- **chorégraphie déclarée (docs/adr/0127 § 4)**
  - prestation figée par le moteur : ni déclaration, ni fichier
  - Kata, individuel : ni opposition ni combattants ; les valeurs d’un fichier sont gardées
  - fichier rattaché à la prestation de la ligne
  - durées, phrases, difficulté et programme ; participants envoyés seulement si demandé
  - participants remplacés par les tireurs cochés
  - valeur déjà déclarée : gardée exacte si elle n’est pas touchée ; temps illisible : rien ne part
  - Kata : ordre des formes et connexions, sans phrase

</details>

<details>
<summary><code>src/renderer/components/artistic/ArtisticRemote.test.tsx</code> — 2 tests</summary>

- **ArtisticRemote (#2315)**
  - ouvre la saisie distante par le bouton
  - rétablit un serveur déjà démarré

</details>

<details>
<summary><code>src/renderer/components/artistic/ArtisticRemoteJury.test.tsx</code> — 2 tests</summary>

- **saisie distante artistique (#2315)**
  - ouvre l’accès du jury depuis l’écran artistique
  - l’adresse de l’écran de projecteur se copie depuis le volet (docs/adr/0128 § 9)

</details>

<details>
<summary><code>src/renderer/components/artistic/ArtisticRunningOrder.test.tsx</code> — 7 tests</summary>

- **ArtisticRunningOrder**
  - monter et descendre passent par-dessus la prestation appelée, qui garde son numéro
  - une prestation appelée n’a pas de bouton
  - tirage demandé au moteur, sans ordre choisi par l’écran
  - moins de deux prestations prévues : rien à tirer
  - ordre relu du moteur : le brouillon repart de lui
  - deux programmes : ordre des deux, ou du programme choisi (ADR-0127 § 6)
  - un seul programme : aucun choix de programme

</details>

<details>
<summary><code>src/renderer/components/artistic/ArtisticTieBreak.test.tsx</code> — 4 tests</summary>

- **ArtisticTieBreak**
  - sans ex aequo : rien
  - monter et descendre règlent l’ordre, puis la commande l’envoie
  - prestation %s : aucun bouton, la raison est dite _(each)_
  - groupe déjà tranché : ordre corrigeable, rien à enregistrer sans changement

</details>

<details>
<summary><code>src/renderer/components/artistic/ArtisticView.correction.test.tsx</code> — 1 test</summary>

- réouverture, bulletin corrigé, nouvelle clôture puis validation

</details>

<details>
<summary><code>src/renderer/components/artistic/ArtisticView.test.tsx</code> — 58 tests</summary>

- **ArtisticView : liaison des juges aux comptes (ADR-0097 § 5)**
  - sans compte du réseau : aucun sélecteur, la composition reste inchangée
  - un compte choisi pour un juge est transmis, et ne peut l’être pour deux juges
  - le jury en place affiche le login du compte lié
- **ArtisticView : export des résultats**
  - demande le fichier au contrat avec la portée choisie puis l’enregistre
  - format %s : demandé au contrat, filtre « %s » (docs/adr/0128 § 4) _(each)_
  - tireurs et .bpm près du classement ; ni centre d’export ni éditeur de modèles (docs/adr/0128 § 3, § 5)
  - refus du contrat : rien n’est enregistré
- **ArtisticView : feuilles imprimées et PDF**
  - imprime et exporte la feuille choisie, avec la portée choisie
  - HTML : feuille choisie, même rapport ; logo du poste sur les trois sorties (docs/adr/0128 § 5)
  - ordre de passage : portée « order » quel que soit le choix, état traduit (docs/adr/0128 § 6)
  - ordre de passage : chaque état et chaque programme a son libellé dans les dix langues
  - bulletin : un juge choisi, noms du règlement fournis (docs/adr/0127 § 14)
  - fiche : une prestation de la portée choisie, toutes par défaut (docs/adr/0128 § 7)
  - dossier complet : ordre en portée « order », le reste dans la portée choisie (docs/adr/0128 §§ 6 et 7)
  - feuille papier : par prestation non sortie, ou sans prestation ; règlement seul, portée sans effet (docs/adr/0128 § 8)
  - feuille papier sans aucune prestation : « sans prestation » seul choix
  - refus du contrat : rien n’est imprimé
- **ArtisticView**
  - affiche profil, prestation, note et classement du moteur
  - avance l’état par la commande du contrat
  - deux programmes : appelle un passage, pas la prestation ; suit le passage en cours (ADR-0127 § 6)
  - passage en cours : interrompu puis repris, rien à interrompre sinon (ADR-0127 § 6)
  - feuille de juge : affichée une fois la prestation et le juge choisis, notes par clic
  - clic sur le titre d’une prestation : la sélectionne pour la saisie du bulletin
  - import .chore : contenu du fichier envoyé à la commande du contrat, annulation sans effet
  - .chore rattaché (ADR-0127 § 4) : un seul fichier, pour la prestation de la ligne ; annulation sans effet
  - import de plusieurs .chore : une commande par fichier, dans l’ordre ; un refus n’arrête pas la suite
  - formes déclarées d’un Kata affichées avec la prestation
  - jury composé J1..Jn par la commande
- **ArtisticView : pénalité**
  - décision envoyée par decideArtisticPenalty
- **ArtisticView : onglets (ADR-0127 § 1)**
  - sept onglets dans l’ordre, aucune étape sportive
  - sans prestation : ordres et conduite fermés, la raison est dite
  - exports et impressions : dans Résultats seulement
  - ordre de passage : prestations par numéro, sans action
  - Résultats : « Corriger » ouvre la prestation dans Conduite
  - conduite : prestation sur la piste, bulletins reçus et clos
  - conduite : chronométrage et délibération de la prestation choisie
  - Résultats : « Corriger » mène à la réouverture proposée dans Conduite
  - Résultats : prestation validée sans rang, « Corriger » présent
  - règlement et « provisoire » visibles sur tous les onglets
  - onglets publiés au registre des phases ; le choisir change l’onglet
  - journal : événements artistiques seulement, noms résolus, aucune note
  - journal : auteur rendu par son nom de connexion, sans session ; login du juge
  - « Corriger » : absent d’une prestation publiée ou sortie
  - Résultats : départage proposé entre ex aequo, envoyé au contrat
  - journal : un départage nomme ses prestations dans l’ordre du jury
  - chaque événement artistique a un libellé
- **ArtisticGate**
  - lecture en cours : squelette ; sportive : écran sportif ; artistique : écran artistique
- **traductions**
  - toutes les clés utilisées par l’écran existent en français
- **saisie distante (#2315)**
  - l’écran artistique porte le bouton « Saisie distante »
- **règlement personnalisé (docs/adr/0125)**
  - nom et révision figés avec l’épreuve, sans la bibliothèque, jamais « Officiel »
- **ArtisticView : président qui ne note pas (ADR-0127 § 2)**
  - signalé à part, et recomposer le garde hors des juges
- **ArtisticView : nombre de juges (ADR-0127 § 2)**
  - montre la taille du jury en place ; une saisie reste jusqu’au changement de jury
  - sans jury : cinq
- **ArtisticView : jury nommé et présence (ADR-0127 § 8)**
  - bulletin : le juge par son numéro, jamais son nom (ADR-0092 § 3)
  - un arbitre choisi est transmis par identifiant, pris par un seul juge
  - nom résolu par l’écran ; juge sans arbitre : sans nom ; arbitre désinscrit : ni nom ni renvoi
  - présence : jurés connectés signalés, président silencieux compris, relue sans action
- **ArtisticView : tireurs de l’épreuve (ADR-0127 § 3)**
  - lus par listFencers, noms affichés à côté du titre

</details>

<details>
<summary><code>src/renderer/components/artistic/CardReports.test.tsx</code> — 10 tests</summary>

- **carton signalé depuis la feuille (ADR-0127 § 10)**
  - motifs du barème ; phrase à l’écran proposée ; couleur du motif ; commande au nom du juge
  - phrase passée, hors phrase et autre couleur au choix
  - refus du moteur : la boîte reste ouverte avec les choix
  - seul motif du règlement : déjà choisi
  - ses signalements : comptés, retirés par lui, relus avec l’état sans toucher à la feuille
  - prestation validée : plus de signalement ni de retrait
  - Kata : la cellule à l’écran ; les choix non validés restent
  - élément annoncé : son identifiant
  - vote ouvert (§ 11) : bouton à part, voix du juge, remplacée par la dernière ; aucun décompte
  - écran du poste (hors tablette) : le carton reste à la délibération

</details>

<details>
<summary><code>src/renderer/components/artistic/DeliberationPanel.test.tsx</code> — 15 tests</summary>

- **DeliberationPanel**
  - notes masquées : message du juge, ou du président qui ne note pas (ADR-0127 § 8)
  - signale un carton par la commande, sans points
  - « 3 » désigne la phrase p3 de la tablette : un seul incident (ADR-0090 § 2)
  - le seuil compte les juges distincts, pas les signalements
  - motif libre : points saisis envoyés, champ vide : aucun point envoyé
  - accepter est bloqué sous le seuil ; compteurs séparés ; notes masquées
  - seuil atteint : accepter et rejeter envoient une décision de l’autorité
  - prestation validée : plus de saisie, réouverture proposée
  - variante président : décide les incidents, ouvre un vote, mais ni signalement ni réouverture (ADR-0098 § 4)
  - vote (ADR-0127 § 11) : décompte, juges comptés ; ouvert, ni rouvert ni accepté sous le seuil
  - vote : le poste porte la voix du juge choisi ; ouvert depuis un incident non accepté
  - président qui note : « votez d’abord », accepter bloqué même au seuil ; poste inchangé
  - vote : décompte masqué par le moteur, aucun chiffre
  - règlement personnalisé : ses propres libellés de motif (ADR-0125)
  - Kata : la cellule choisie dans la liste part comme phrase, incidents nommés par cellule

</details>

<details>
<summary><code>src/renderer/components/artistic/ElementsSheet.test.tsx</code> — 11 tests</summary>

- **feuille /20**
  - un niveau envoie le bulletin ; critère non noté reste nul
  - niveau inchangé : pas de renvoi ; envoi en cours : le suivant est bloqué
  - élément suivant signalé, note retirable ; scores lus du moteur
  - clôture du bulletin complet, après confirmation
  - élément manquant : zéro annoté après confirmation, puis retirable
  - modifier un élément ne touche pas aux autres
  - refus du moteur : le niveau affiché revient en arrière
  - sans déclaration : rien à noter
- **déclaration des éléments**
  - affiche les repères du format choisi
  - enregistre la déclaration
  - figée dès qu’un bulletin existe

</details>

<details>
<summary><code>src/renderer/components/artistic/JudgeSheet.tablet.test.tsx</code> — 7 tests</summary>

- **phrase**
  - une vue à la fois : phrase, critères, phrases notées
  - critères au doigt : bornes et pas du profil, un second appui retire la note
  - profil sans pas : boutons 0 à 10 et note libre gardée
  - pas 0,1 : notes arrondies, maximum gardé ; trop de notes : saisie libre seule
  - modifier une phrase notée ramène à la vue de la phrase
- **élément /20 (une phrase = un élément, ADR-0124)**
  - un élément à la fois, le suivant s’affiche seul ; critères au doigt à part
- **cellule de Kata**
  - une passe à la fois ; les choix des autres passes restent

</details>

<details>
<summary><code>src/renderer/components/artistic/JudgeSheet.test.tsx</code> — 20 tests</summary>

- **JudgeSheet**
  - 20 phrases notées à la suite, sans saisir de numéro ; la suivante s’affiche seule
  - difficulté choisie appliquée à la phrase notée
  - modifier la phrase 3 après la 12 : phrases 4–12 intactes, retour à la 13
  - effacer une autre phrase ne ferme pas la modification en cours
  - changer la difficulté d’une phrase passée sans toucher à sa note
  - zéro saisi ≠ phrase manquante ≠ pas encore noté
  - phrase manquante : confirmation, zéro annoté, annulation sans envoi, retrait possible
  - double clic : une seule commande, pas de phrase en double
  - même feuille renvoyée : aucune commande
  - refus du moteur : la feuille revient à l’état confirmé
  - critères : vide = null, valeur envoyée à la sortie du champ, hors barème refusée
  - autre note décimale dans le barème
  - sous-total et complétude lus du moteur
  - clôture : impossible tant que le bulletin est incomplet
  - clôture : confirmation, commande, annulation sans envoi
  - bulletin clôturé : annoncé sans bouton ; une correction reste possible
- **règlement personnalisé (docs/adr/0125 § 5)**
  - libellés du règlement ; barème de phrase propre au programme
  - critère hors de son barème ou de son pas : non envoyé
- **difficulté déclarée par la chorégraphie (docs/adr/0089 § 3)**
  - affichée pour la phrase à noter, jamais posée à la place du juge
  - phrases du programme affiché seulement ; rien sans déclaration

</details>

<details>
<summary><code>src/renderer/components/artistic/KataJudgeSheet.test.tsx</code> — 11 tests</summary>

- **passage 1**
  - ordre déclaré ; rien n’est envoyé avant la validation, puis cellule suivante
  - faute retirée ; cellule incomplète validée : on y reste
  - autre écriture, autre cellule et refus gardent les choix non validés
  - envoi en cours : un second clic n’envoie rien
  - saisie identique au bulletin : rien à renvoyer
  - bulletin pas encore lu : aucun envoi possible
  - clôture : bulletin complet et aucun choix en attente
- **passage 2**
  - une rangée par critère, connexion déclarée seulement ; second appui : retiré
  - non évalué : une réponse, envoyée comme telle
  - règlement sans connexion, ou formes inutilisables : aucune connexion à noter
  - copie personnalisée : libellés du règlement

</details>

<details>
<summary><code>src/renderer/components/artistic/PhraseGrid.test.tsx</code> — 6 tests</summary>

- **phrase à trois notes**
  - rien n’est envoyé avant le dernier critère ; la phrase suivante arrive vide
  - phrase modifiée : notes reprises, envoi au bouton seulement
  - phrase modifiée : la difficulté reste locale, part au bouton avec les critères
  - phrase manquante modifiée : la difficulté part au bouton, elle reste manquante
  - envoi refusé : la phrase reste à noter, ses choix à l’écran
  - règlement personnalisé : ses propres libellés

</details>

<details>
<summary><code>src/renderer/components/artistic/TimekeeperPanel.test.tsx</code> — 11 tests</summary>

- **TimekeeperPanel : valeurs déclarées**
  - affiche la durée et l’opposition déclarées par la chorégraphie importée
- **TimekeeperPanel**
  - formate le chrono
  - rien sans chronométrage
  - avant le début : seul « Début » est actif, le relevé ne porte aucun instant
  - en cours : opposition avec combattants, puis fin
  - proposition : décidée par decideArtisticPenalty avec son identifiant
- **TimekeeperPanel : règlement générique**
  - écart mesuré : la décision nomme le chronométreur retenu
  - règlement sans borne : le chronomètre s’affiche
- **TimekeeperPanel : corrections**
  - lit M:SS, centièmes et secondes ; refuse le reste
  - annule le dernier relevé ; la remise à zéro demande deux clics
  - saisit les temps à la main quand les deux champs sont lisibles

</details>

<details>
<summary><code>src/renderer/components/artistic/ballotLabels.test.ts</code> — 4 tests</summary>

- **ballotLabelsOf**
  - profil publié : libellés traduits
  - règlement personnalisé : ses libellés, de chaque grille
  - élément annoncé : type, cellules et valeur de base de cette prestation
  - Kata : cellule suivante dans l’ordre déclaré, aucune après la dernière

</details>

<details>
<summary><code>src/renderer/components/categoriesM23Plus35.test.tsx</code> — 3 tests</summary>

- **catégories M23 et +35 à l’écran (docs/adr/0050)**
  - création : M23 et +35 proposés dans l’ordre, M23 choisi puis créé
  - propriétés : M23 et +35 proposés dans le même ordre
  - éditeur de scission par catégorie : ni M23 ni +35

</details>

<details>
<summary><code>src/renderer/components/club/BodyZoneFigure.test.tsx</code> — 5 tests</summary>

- **mannequin des zones du corps (docs/adr/0055)**
  - zone la plus touchée : premier maximum, null sans touche
  - intensité : gris sans touche, teinte rouge (portées) ou bleue (reçues) selon le total
  - zones montrées : saisies toujours, retirées (avant-bras, cuisse, pied) si touchées
  - arme olympique : manche du sabre montrée seulement si touchée (#2522)
  - rendu : zones retirées jamais touchées absentes de la légende et de l’aria-label

</details>

<details>
<summary><code>src/renderer/components/club/ChoreographyBeat.test.tsx</code> — 2 tests</summary>

- **battre la mesure**
  - chaque frappe ferme une action ; les actions non battues gardent leur durée
  - écran : une frappe pour partir puis une par action écrit les durées

</details>

<details>
<summary><code>src/renderer/components/club/ChoreographyLookFields.test.tsx</code> — 1 test</summary>

- **apparence d’un combattant**
  - choisit l’arme et les couleurs ; le retour au défaut efface le champ

</details>

<details>
<summary><code>src/renderer/components/club/ChoreographyPlacement.test.tsx</code> — 4 tests</summary>

- **figurant**
  - cocher le place au centre, décocher le retire du plateau
  - une saisie en cours ou hors bornes n’est pas retenue
- **décor**
  - ajouter, modifier, puis retirer le dernier efface le champ
  - 30 éléments au plus

</details>

<details>
<summary><code>src/renderer/components/club/ChoreographyStageView.test.tsx</code> — 23 tests</summary>

- **ChoreographyStageView**
  - dessine la scène, dit l’origine des poses et garde le libellé sans geste
  - dimensions et côté du public écrits ; terme inconnu translucide même avec une place
  - la trace suit le déplacement du combattant
  - signale un geste ramené à la portée
  - avertit « hors de mesure » et zone non confirmée, et marque le contact
  - vue 3D tournante, puis « ma partie » sans ma tête ni curseurs
  - en 3D, le terme sans geste est translucide, lames et contact dessinés
  - en 3D, dessine le sol, puis les ombres en un seul groupe, puis les corps
  - couleurs choisies : tenue, masque, lames, fond et sol, en 3D et vue de dessus
  - vue de dessus : un dessin propre à chaque arme
  - vues prêtes, molette et suivi déplacent la caméra libre
  - lecture : l’instant avance à chaque image
  - ralenti, boucle et plein écran
  - en 3D, les segments d’un membre partagent leur dégradé
  - liste les aides à la relecture et dit que ce n’est pas un contrôle de sécurité
  - rien sans combattant
- **dialogues**
  - montre la réplique en bulle, vue de dessus et 3D, et dans la liste
  - pointe la bulle au-dessus de la tête ; texte entier sous la scène
  - « ma partie » : sa réplique sous la scène, sans bulle ; l’autre la voit en bulle
  - 3D et « ma partie » : la bulle pointe au-dessus de la tête projetée
  - vue de dessus : marge élargie pour ne pas rogner la bulle
- **figurants et décor en vue de dessus (docs/adr/0123)**
  - dessinés à leur place
  - en 3D aussi, et à la même place au fil du temps

</details>

<details>
<summary><code>src/renderer/components/club/ClubChoreographiesPanel.test.tsx</code> — 20 tests</summary>

- **chorégraphies**
  - ouvre, saisit combattants et action, enregistre avec la révision lue
  - importe par contenu, format selon l’extension
  - importe un .chore en Windows-1252, envoyé en UTF-8
  - exporte le contenu rendu par le moteur
  - bouton .xlsx : escrime artistique seulement
  - export .xlsx : avertissement des pertes, rien sans confirmation
  - PDF du document complet
  - navigateur sans PDF : bouton masqué (ADR-0021)
  - propose les termes FFE en escrime artistique, ASL en sabre laser
  - avertissements affichés, texte libre et enregistrement jamais bloqués
  - vocabulaire du club : proposé, niveau repris, enregistré avec la révision lue
  - mouvement imposé : coché, référence saisie, puis retiré
  - difficulté proposée, retenue seulement si choisie ; programme et forme (docs/adr/0125 § 9)
  - plateau : taille et côté du public enregistrés ; frappe incomplète ignorée
  - outil autonome : toute la bibliothèque, vocabulaire du poste, création sans club
  - exemple au hasard : une nouvelle fiche avec des phrases, rien d’écrasé
  - vocabulaire : régler un geste existant, le voir, l’enregistrer avec le terme
  - vocabulaire : placer les temps à la main
  - vocabulaire : placer un déplacement à la main
  - enregistrer une chorégraphie garde la copie des gestes employés

</details>

<details>
<summary><code>src/renderer/components/club/ClubCoachesPanel.test.tsx</code> — 2 tests</summary>

- **ClubCoachesPanel**
  - liste les actifs, ajoute, archive et supprime
- **ClubCoachPicker**
  - coche un maître d’armes ; archivé proposé seulement s’il est déjà choisi

</details>

<details>
<summary><code>src/renderer/components/club/ClubCompetitionImportModal.test.tsx</code> — 8 tests</summary>

- **ClubCompetitionImportModal**
  - archive chiffrée : mot de passe demandé, puis aperçu
  - cas ambigu : import bloqué tant que le choix n’est pas fait ; choix envoyé, notification
  - « créer un membre » : le membre part avec l’import
  - liste des imports : annulation après confirmation
  - pondération : activer enregistre le coefficient du club
- **ClubStatsPanel : compétitions importées**
  - filtre d’origine, palmarès et adversaire hors club sur la fiche
  - fiche membre : palmarès et nom de l’adversaire hors club
- **chargement différé de la fenêtre d’import (ADR-0100)**
  - le panneau ne l’importe pas statiquement

</details>

<details>
<summary><code>src/renderer/components/club/ClubExercisesPanel.test.tsx</code> — 2 tests</summary>

- **ClubExercisesPanel (#1872)**
  - liste, filtre par famille, création
  - export des exercices affichés et import d’un fichier partagé

</details>

<details>
<summary><code>src/renderer/components/club/ClubImportModal.test.tsx</code> — 2 tests</summary>

- **ClubImportModal (#1872)**
  - coche par défaut nouveaux et à compléter, décoche, importe la sélection
  - tout décocher / tout cocher (lignes filtrées)

</details>

<details>
<summary><code>src/renderer/components/club/ClubInventoryPanel.test.tsx</code> — 9 tests</summary>

- **ClubInventoryPanel (inventaire du club)**
  - affiche le matériel actif, la synthèse et le prêt en retard ; les réformés sont masqués
  - sections pliables : chaque titre plie sa section, état mémorisé
  - colonnes : affiche ou masque, choix mémorisé
  - facture PDF : bouton dans la colonne Facture, il ouvre l’aperçu d’impression
  - prête un exemplaire à un tireur
  - refuse de supprimer du matériel prêté (bouton désactivé)
  - enregistre le retour avec l’état constaté
  - mode consultation : verrou affiché, ajout et actions désactivés, export disponible
  - le bouton Verrouiller bascule l’inventaire en consultation seule

</details>

<details>
<summary><code>src/renderer/components/club/ClubMemberEditModal.test.tsx</code> — 1 test</summary>

- **ClubMemberEditModal**
  - licence en double : message traduit, pas celui du moteur

</details>

<details>
<summary><code>src/renderer/components/club/ClubMemberQrModal.test.tsx</code> — 2 tests</summary>

- **ClubMemberQrModal (#1872)**
  - affiche le QR du membre et imprime sa seule carte
  - membre archivé : impression désactivée

</details>

<details>
<summary><code>src/renderer/components/club/ClubMemberTimeline.test.tsx</code> — 3 tests</summary>

- **ClubMemberTimeline**
  - un point par combat, un par séance, courbe, remarque en infobulle
  - rien à montrer → rien
- **ClubMemberTimeline : combat de compétition (ADR-0100)**
  - l’info-bulle du point porte la marque « Compétition »

</details>

<details>
<summary><code>src/renderer/components/club/ClubMembersPanel.unarchive.test.tsx</code> — 1 test</summary>

- **ClubMembersPanel**
  - désarchivage refusé : clé traduite en notification

</details>

<details>
<summary><code>src/renderer/components/club/ClubPicker.test.tsx</code> — 6 tests</summary>

- **ClubsHomeSection (Général)**
  - liste les clubs, ouvre le club choisi
  - gâteau sur la carte du club dont un membre a son anniversaire proche (#2681)
  - aucun club : rien n’est affiché
- **ClubPicker (onglet Club)**
  - choisir un club existant ou en créer un
  - simuler un club de démonstration (#2512)
  - premier club : message d’accueil

</details>

<details>
<summary><code>src/renderer/components/club/ClubScanModal.test.tsx</code> — 2 tests</summary>

- **ClubScanModal**
  - piste puis 2 cartes : pointe, crée et lance le combat
  - messages : QR inconnu, carte inconnue, piste hors séance

</details>

<details>
<summary><code>src/renderer/components/club/ClubSessionMenu.test.tsx</code> — 6 tests</summary>

- **ClubSessionMenu**
  - ouvre une séance prévue sans fermer la séance ouverte, puis l’affiche
  - plusieurs séances ouvertes : affichage et fermeture de l’une d’elles
  - rouvre une séance passée sans fermer la séance ouverte
  - séance archivée : absente des listes du menu (docs/adr/0057)
  - refus de confirmation : rien ne change
  - Préparer renvoie vers l’onglet Séances

</details>

<details>
<summary><code>src/renderer/components/club/ClubSessionsPanel.test.tsx</code> — 27 tests</summary>

- **ClubSessionsPanel**
  - sans séance ouverte : ouvre la séance du jour avec les pistes et l’arme du club
  - combat en cours sur la piste 1 : saisie du score et fin
  - piste 2 libre : appariement manuel parmi les présents
  - saisie distante d’une séance multi-armes : règles de l’arme principale (ADR-0086)
  - séance multi-armes : l’arme du combat se choisit parmi celles de la séance (ADR-0086)
  - séance à une seule arme : pas de choix d’arme du combat
  - pointage (fenêtre, catégories du cours) et fermeture
  - saisie distante : démarre le serveur, envoie les combats en cours aux tablettes
  - zones du corps activées : tablettes en mode zones au démarrage (ADR-0055, #2955)
  - paramètres de la saisie distante : réseau mémorisé, thème et mot de passe appliqués
  - aucun présent pointé : menus des pistes libres explicites et désactivés
  - piste : liens affichage et arbitre une fois la saisie distante active
  - saisie distante active : lobby des pistes
  - ouverture avec les catégories d’âge du cours
  - séance préparée répétée chaque semaine
  - annuler un combat libère la tablette
  - séance en cours : exercice coché, notes enregistrées
  - fermeture : bilan proposé, note et remarque par tireur
  - préparer une séance à l’avance puis la démarrer
  - sections futures / passées / archivées, archivage et pliage (docs/adr/0057)
  - séance ouverte : une séance archivée n’est pas proposée à la bascule (docs/adr/0057)
  - séance ouverte : bascule vers une séance prévue sans fermer la séance en cours
  - plusieurs séances ouvertes : affiche la séance choisie, liste des ouvertes
  - ouverture : date choisie dans le mini-calendrier
  - plan : exercices ajoutés depuis la bibliothèque (échauffement proposé d’abord)
- **ClubSessionsPanel : envoi du plan au webhook (ADR-0102)**
  - seulement au clic, à l’adresse des préférences
- **ClubSessionsPanel : libellés de la séance multi-armes (docs/adr/0086)**
  - en-tête et plan PDF : toutes les armes de la séance

</details>

<details>
<summary><code>src/renderer/components/club/ClubStatsPanel.test.tsx</code> — 9 tests</summary>

- **scopeFilter**
  - saison, trimestre, mois, séance, tout
- **ClubStatsPanel**
  - classement de la saison, changement de période
  - fiche membre : progression par trimestre et face-à-face
  - filtre par arme ; points des zones affichés au Sabre Laser seulement (#2522)
  - fiche membre : touches portées et reçues par zone du corps, par période (docs/adr/0055)
  - fiche membre : export CSV des statistiques détaillées
  - fiche membre Sabre Laser : mannequins des touches portées et reçues (docs/adr/0031)
  - fiche membre : salves et moyenne par combat compté, absentes sans salves (docs/adr/0056)
  - fiche membre : cartons par couleur, absents sans combat relevé (docs/adr/0094)

</details>

<details>
<summary><code>src/renderer/components/club/ClubTour.test.tsx</code> — 4 tests</summary>

- **ClubTour**
  - attend le chargement avant de démarrer
  - démarre seul sur un club vide, met en évidence le nom
  - suit l’état réel, Suivant / Retour, passer
  - terminé puis relancé par le bouton Guide

</details>

<details>
<summary><code>src/renderer/components/club/ClubView.test.tsx</code> — 9 tests</summary>

- **ClubView**
  - affiche le club, ses sous-onglets et les membres
  - onglet Chorégraphies : le même écran, filtré sur le club (ADR-0123)
  - ajoute un membre
  - archive un membre, affiche les archivés
  - enregistre le nom du club (onglet Identité)
  - l'en-tête n'a plus de crayon d'édition de l'identité (#1872)
  - importe un fichier FFE .fff
  - importe un tableau CSV du club (colonne Nom)
  - nombre de pistes enregistré, import des photos ZIP (contenu par le contrat)

</details>

<details>
<summary><code>src/renderer/components/club/ClubWeaponSelect.test.ts</code> — 3 tests</summary>

- **sessionWeaponsLabel (docs/adr/0086)**
  - liste entière jointe par « + »
  - séance sans liste : repli sur l’arme seule
  - séance sans arme : libellé vide

</details>

<details>
<summary><code>src/renderer/components/club/clubErrorText.test.ts</code> — 1 test</summary>

- **clubErrorText**
  - licence en double : clé traduite ; autres erreurs : message du moteur

</details>

<details>
<summary><code>src/renderer/components/club/clubRemoteSettings.test.ts</code> — 3 tests</summary>

- **clubRemoteSettings (#1872)**
  - valeurs invalides ou absentes : défauts
  - mot de passe : vide ou 8 caractères minimum
  - interface, port, HTTPS et zones du corps demandent un redémarrage

</details>

<details>
<summary><code>src/renderer/components/club/clubSessions/clubSessions.test.tsx</code> — 13 tests</summary>

- **clubSessions (#2200)**
  - LiveBout : valide le score saisi
  - FreeStrip : menus des deux tireurs
  - OpenedSessionsSection : affiche une séance ouverte, rien sans séance
  - OpenSessionSection : formulaire d’ouverture
  - PlannedSessionsSection : liste les séances prévues
  - PastSessionsSection : liste les séances passées
  - ArchivedSessionsSection : supprime une séance archivée
  - SessionModals : rien tant qu’aucune modale n’est demandée
  - SessionHeader : actions de la séance affichée
  - RemoteSection : démarre la saisie distante
  - StripsSection : une ligne par piste
  - ResultsSection : combats terminés
  - CurrentSessionModals : ouvre le pointage à la demande

</details>

<details>
<summary><code>src/renderer/components/club/clubTourFlags.test.ts</code> — 4 tests</summary>

- **parcours Mode Club (#1872)**
  - progression : nom → logo → membres → cartes
  - logo facultatif : validé par les membres
  - démarrage auto : club vide jamais guidé
  - 4 étapes

</details>

<details>
<summary><code>src/renderer/components/club/qrImage.test.ts</code> — 1 test</summary>

- **decodeQrImage**
  - texte du QR lu dans les pixels de l’image

</details>

<details>
<summary><code>src/renderer/components/club/useClubBirthdayCake.test.tsx</code> — 2 tests</summary>

- **useClubBirthdayCake**
  - poste : le réglage éteint masque le gâteau
  - hors poste : gâteau affiché par défaut

</details>

<details>
<summary><code>src/renderer/components/common/CardIcon.test.tsx</code> — 2 tests</summary>

- **CardIcon**
  - est décorative par défaut et porte la couleur du carton
  - expose un nom accessible quand elle est seule

</details>

<details>
<summary><code>src/renderer/components/common/CollapseToggle.test.tsx</code> — 2 tests</summary>

- **CollapseToggle**
  - compacte puis déplie le contenu
  - mémorise l'état entre deux montages

</details>

<details>
<summary><code>src/renderer/components/common/EmptyState.test.tsx</code> — 3 tests</summary>

- **EmptyState**
  - rend titre, description et déclenche l’action principale
  - sans action : aucun bouton
  - rend les actions supplémentaires (children)

</details>

<details>
<summary><code>src/renderer/components/common/Icon.test.tsx</code> — 2 tests</summary>

- **Icon**
  - est masquée aux lecteurs d’écran par défaut
  - expose un nom accessible avec label

</details>

<details>
<summary><code>src/renderer/components/common/MatchCardsPanel.test.tsx</code> — 2 tests</summary>

- **MatchCardsPanel**
  - carton du tireur B : redonné côté B
  - liste, « groupe à compléter », annulation par cancelMatchCard ; le noir ne s’annule pas

</details>

<details>
<summary><code>src/renderer/components/common/OperationProgress.test.tsx</code> — 4 tests</summary>

- **OperationProgress**
  - opération rapide : aucune barre
  - opération longue : barre affichée après 1 s puis retirée
  - propage l’erreur de la tâche et retire la barre
  - hors provider : exécute la tâche

</details>

<details>
<summary><code>src/renderer/components/common/PlaceSearchField.test.tsx</code> — 2 tests</summary>

- **PlaceSearchField**
  - cherche après la pause, choix → « nom, commune » et onPick
  - hors ligne : message, saisie libre gardée

</details>

<details>
<summary><code>src/renderer/components/common/RankMedal.test.tsx</code> — 2 tests</summary>

- **RankMedal**
  - affiche une médaille décorative pour les trois premiers rangs
  - ne rend rien au-delà du 3e rang ni sans rang

</details>

<details>
<summary><code>src/renderer/components/common/ReasonButton.test.tsx</code> — 8 tests</summary>

- **ReasonButton**
  - avec une raison : aria-disabled, focusable, décrit par la raison, nom inchangé
  - avec une raison : le clic ne déclenche rien et ne remonte pas au parent
  - avec une raison : un bouton d’envoi n’envoie pas le formulaire
  - la raison s’affiche en infobulle au focus clavier, Échap la ferme
  - sans raison : bouton ordinaire, clic transmis, disabled natif conservé
  - le bouton garde le focus quand il devient inactif (même nœud)
- **Button : disabledReason**
  - raison transmise : classes .btn conservées, aria-disabled
  - action en cours : l’attente prime, bouton désactivé sans raison

</details>

<details>
<summary><code>src/renderer/components/common/SortButton.test.tsx</code> — 2 tests</summary>

- **SortButton**
  - aria-sort : sens de la colonne triée, absent sinon
  - bouton nommé par le libellé, flèche décorative

</details>

<details>
<summary><code>src/renderer/components/common/SpecialStatusPanel.test.tsx</code> — 4 tests</summary>

- **SpecialStatusPanel**
  - médical : confirme directement, sans question carton noir
  - exclusion : question carton noir, Oui =\> blackCard true
  - exclusion : Non =\> blackCard false
  - tireur absent désactivé ; Annuler appelle onCancel

</details>

<details>
<summary><code>src/renderer/components/common/TimeInput.test.tsx</code> — 8 tests</summary>

- **conversions**
  - splitTime
  - to12h / from12h
- **TimeInput**
  - 24 h par défaut
  - 24 h : heures 00–23, pas de AM/PM
  - AM/PM : affiche 03 PM, renvoie toujours HH:MM en 24 h
  - vider l’heure vide la valeur
- **TimeInput : groupe nommé (#2471)**
  - label → groupe heure + minutes nommé, listes nommées
  - sans label : pas de groupe

</details>

<details>
<summary><code>src/renderer/components/common/primitives.test.tsx</code> — 12 tests</summary>

- **Modal**
  - rend titre, corps et pied ; le dialogue est nommé par son titre
  - ferme via le bouton, Échap et l’overlay ; pas via un clic dans la boîte
  - classes de taille, défilement et overlay au premier plan
- **Button**
  - variante, taille et type="button" par défaut
  - secondaire par défaut, icône + libellé
  - taille md acceptée
  - loading : désactivé, aria-busy, spinner masqué aux lecteurs, libellé conservé
  - sans loading : ni aria-busy ni spinner
  - icône seule : classe btn-icon-only et nom accessible via aria-label
  - icône seule : le nom est repris en infobulle, sauf infobulle explicite (#2471)
- **Card**
  - en-tête, corps et pied
  - sans titre ni actions : pas d’en-tête

</details>

<details>
<summary><code>src/renderer/components/competition/CompetitionColorField.test.tsx</code> — 2 tests</summary>

- **CompetitionColorField**
  - une pastille par couleur de la palette, la couleur courante marquée
  - pastille cliquée ou couleur libre : onChange en #RRGGBB majuscules

</details>

<details>
<summary><code>src/renderer/components/competition/CompetitionHeader.test.tsx</code> — 16 tests</summary>

- **CompetitionHeader - menu Actions (#2541)**
  - bouton libellé « Actions », menu annoncé, plus de bouton Propriétés isolé
  - clic : bascule l’ouverture du menu
  - groupe Épreuve en tête : Informations générales, Formule, Arbitrage, sur leur onglet
  - aperçu de formule : pas d’entrée Formule
  - groupes titrés ; groupe Écrans absent sans poule ni tableau
  - poules en cours : groupe Écrans avec présentation, kiosque et écran public
  - Saison Quest seulement au sabre laser
  - clavier : focus sur la 1re entrée, flèches circulaires, Échap ferme et rend le focus
- **CompetitionHeader - bouton saisie distante**
  - affiche le bouton et ouvre la saisie distante au clic
  - reste surligné (aria-current) quand la vue saisie distante est active
  - non surligné hors de la vue saisie distante
  - sans gestionnaire : pas de bouton
- **CompetitionHeader - publication GREG dans le menu (#2471)**
  - case à cocher de menu, état lu par aria-checked, bascule au clic
  - activée : aria-checked vrai, clic la coupe
  - sans gestionnaire : pas d’entrée GREG
  - poste client (#2721) : entrée inactive avec sa raison, OFF, clic sans effet

</details>

<details>
<summary><code>src/renderer/components/competition/CompetitionPoolCard.test.tsx</code> — 1 test</summary>

- **CompetitionPoolCard**
  - passe le début annoncé et le suivi d’impression à la feuille de la poule

</details>

<details>
<summary><code>src/renderer/components/competition/ExportCenterModal.test.tsx</code> — 7 tests</summary>

- **centre d’export : poules (docs/adr/0064)**
  - un seul bouton « Imprimer » ouvre la boîte des feuilles ; aucune entrée PDF
- **centre d’export : poste client (#2721)**
  - poste seul : GREG publie, formulaire FTP présent
  - XML (FIE) : fichier au profil fie (docs/adr/0076)
  - poste client : GREG inactif avec sa raison, pas de formulaire FTP
- **centre d’export : .bpm de l’épreuve sur un poste client (#2725)**
  - poste seul : .bpm enregistré
  - poste client : .bpm inactif, réservé au poste serveur
- **centre d’export : résultats finaux sur le classement final complet (docs/adr/0043 F4d, #2823)**
  - CSV, JSON et HTML reçoivent le classement final complet, pas les seuls résultats du tableau

</details>

<details>
<summary><code>src/renderer/components/competition/OrganizationModal.test.tsx</code> — 2 tests</summary>

- **OrganizationModal**
  - ouvre le plan de salle et ferme la page
  - ouvre la feuille de route

</details>

<details>
<summary><code>src/renderer/components/competition/PoolRoundSelector.test.tsx</code> — 2 tests</summary>

- **PoolRoundSelector**
  - tour 2 non tiré : tour 1 affiché, tour 2 « non tiré » et inactif
  - tour 2 ouvert : tour 2 « en cours » sélectionné

</details>

<details>
<summary><code>src/renderer/components/competition/PoolsPhase.test.tsx</code> — 9 tests</summary>

- **barre des vagues d’un tour en vagues (docs/adr/0043)**
  - tour en vagues hors mode rapières : barre affichée, vague lancée au clic
  - vague lancée : suivante bloquée tant que la vague n’est pas saisie ; arrêt proposé
  - vagues arrêtées : reprise proposée
  - tour ordinaire : pas de barre des vagues
- **champ « Poule (P3…) »**
  - numéro saisi : « 3 », « P3 », « p 3 », « poule 3 » ; autre chose : null
  - Ctrl+F : focus ; grille : demande d’ouverture à la seule poule visée, puis champ rendu
  - vue « une poule » : la poule visée est affichée
  - poule inconnue, terminée ou saisie invalide : message sous le champ
- **impression des feuilles de poule (docs/adr/0064)**
  - une seule boîte : barre sans argument, bouton de la carte avec sa poule ; pas d’entrée PDF

</details>

<details>
<summary><code>src/renderer/components/competition/PoolsPrintDialog.test.tsx</code> — 12 tests</summary>

- **PoolsPrintDialog — choix par défaut**
  - aucune impression, rien de joué : toutes les poules (champ vide)
  - poules terminées écartées : seules les poules à jouer
  - poules à jour déjà imprimées écartées : nouvelles ou modifiées
  - poule demandée depuis sa carte : seule celle-ci
- **PoolsPrintDialog — saisie**
  - « 1;3 » : feuilles et nom du PDF des poules choisies
  - poule inexistante : saisie invalide, sortie impossible
  - « Toutes » vide le champ
- **PoolsPrintDialog — enregistrement (docs/adr/0064)**
  - impression ou PDF : les feuilles sorties, avec leur empreinte
  - sélection changée pendant la reconstruction : seules les feuilles affichées sont marquées
  - piste changée pendant la boîte ouverte : l’empreinte de l’aperçu affiché est enregistrée
  - piste imprimée (saisie distante) : empreinte de la feuille telle qu’elle sort
  - fermée sans sortie : rien enregistré

</details>

<details>
<summary><code>src/renderer/components/competition/QuestSection.test.tsx</code> — 3 tests</summary>

- **QuestSection : règle VIII.7 transmise au Tour Quest (docs/adr/0052)**
  - réglage de l’épreuve %s → règle %s _(each)_
  - CompetitionView transmet les réglages de l’épreuve à la section (ADR-0052)
- **QuestSection : suivi des impressions transmis au Tour Quest (docs/adr/0064)**
  - printTracking passé tel quel

</details>

<details>
<summary><code>src/renderer/components/competition/RankingPhase.test.tsx</code> — 3 tests</summary>

- **RankingPhase – origine du classement général (#2746)**
  - tour courant (currentPoolRound) : clôture du tour sur le cumul, puis éliminés du tour 1
  - tour terminé consulté : sa clôture seule
  - épreuve sans formule enregistrée : formule décodée des réglages (formulaOf)

</details>

<details>
<summary><code>src/renderer/components/competition/RefereesPhase.plate.test.tsx</code> — 2 tests</summary>

- **RefereesPhase : statistiques avec la consolante (docs/adr/0078)**
  - matchs de la consolante ajoutés aux matchs du tableau
  - sans consolante : tableau seul

</details>

<details>
<summary><code>src/renderer/components/competition/SplitLaunchDialog.test.tsx</code> — 6 tests</summary>

- **SplitLaunchDialog (ADR-0039)**
  - simulation, confirmation, puis commande
  - tireurs sans valeur : liste, moyen de corriger, pas de confirmation
  - refus du moteur à la simulation : message, fenêtre fermée
  - manuelle : une branche par tireur, tri, « Tout dans… », confirmation après affectation
  - barrage en attente (docs/adr/0049) : ex aequo listés, « Lancer le barrage » appelle generateBarrage, scission suspendue
  - ex aequo à la borne (ADR-0040) : listés, choix pour cette scission, commande avec « ties »

</details>

<details>
<summary><code>src/renderer/components/competition/closedStageView.test.ts</code> — 4 tests</summary>

- **tableau préliminaire clos suivi d’un tableau (ADR-0037 amendée)**
  - onglet « Tableau (clos) » : le préliminaire, en lecture seule
  - résultats et livret : tableau en cours et matchs du préliminaire
  - second tableau pas encore tiré : le préliminaire tient lieu de tableau des résultats
  - tableau arrêté suivi de poules : onglet « Tableau » en consultation, comme avant

</details>

<details>
<summary><code>src/renderer/components/competition/competitionDerived.test.ts</code> — 11 tests</summary>

- **rankingNavAction (#2008)**
  - libellé « Voir le tableau » quand le classement est figé
  - libellé « Passer au tableau » sinon
  - déclenche le passage au tableau
  - sans élimination directe : « Voir les résultats », même en séparation par genre
  - aucun bouton : %s _(each)_
- **rankingNextRoundAction (docs/adr/0039)**
  - compétition couplée (les deux branches restent) : pas de scission proposée
  - scission vers des filles en attente : action « split-launch »
  - par sexe, toutes les branches partent : la scission, pas de tableau dans l’épreuve
  - déjà scindée (splitHistory non vide) : pas d’action
  - poules non finies / pas le dernier tour : tour suivant, sinon rien
  - sans formule, ou scission sans branche restée et tableau de la formule : pas d’action

</details>

<details>
<summary><code>src/renderer/components/competition/phaseRegistry.test.ts</code> — 4 tests</summary>

- **phaseRegistry**
  - liste les phases accessibles hors phase courante, avec leur position
  - se vide au retrait
  - Phase suivante du menu : saute les phases inaccessibles, rien après la dernière
  - Phase suivante sans épreuve ouverte : sans effet

</details>

<details>
<summary><code>src/renderer/components/competition/phaseStepper.test.ts</code> — 5 tests</summary>

- **phaseStepStates**
  - marque fait, en cours, à faire et bloqué
  - onglet utilitaire actif : avancement de la dernière étape du flow (#1650)
  - phase inconnue : rien de fait
- **nextBlockedReason**
  - renvoie le motif de la première phase bloquée suivante
  - null si aucun motif connu après la phase courante

</details>

<details>
<summary><code>src/renderer/components/competition/usePhaseShortcuts.test.ts</code> — 5 tests</summary>

- **phaseShortcutTarget**
  - Ctrl+n va à la phase de rang n
  - ne cible pas une phase désactivée ni un rang absent
  - Ctrl+→ / Ctrl+← passent à la phase accessible suivante / précédente
  - aux bornes, pas de cible
  - autres touches : pas de cible

</details>

<details>
<summary><code>src/renderer/components/competitionListFilters.test.ts</code> — 7 tests</summary>

- **competitionListFilters**
  - filtre en ET entre groupes et OU dans un groupe
  - liste les valeurs présentes
  - trie par date et par nom sans muter la liste
  - mémorise le tri
- **tri « Heure de début » (#2699)**
  - trie par jour, puis heure (début, sinon scratch, sinon appel), sans horaire ensuite
  - heure illisible = sans horaire ; égalité départagée par le nom
  - mémorise le tri « Heure de début »

</details>

<details>
<summary><code>src/renderer/components/competitionListGroups.test.ts</code> — 5 tests</summary>

- **competitionListGroups (#2699)**
  - regroupe possible dès qu’une journée contient une épreuve affichée
  - groupes par date décroissante, ordre du tri gardé, « Hors journée » en dernier
  - dates croissantes pour les tris « anciennes d’abord » et « heure de début »
  - pas de groupe vide, ni « Hors journée » sans épreuve
  - mémorise la préférence (désactivée par défaut)

</details>

<details>
<summary><code>src/renderer/components/competitionListRecent.test.ts</code> — 4 tests</summary>

- **competitionListRecent**
  - mémorise les ouvertures sans doublon, la plus récente en tête
  - épingle puis désépingle
  - épinglées d’abord, identifiants disparus ignorés, 5 au plus
  - tolère un stockage corrompu

</details>

<details>
<summary><code>src/renderer/components/competitionListSearch.test.ts</code> — 6 tests</summary>

- **normalizeSearchText**
  - ignore la casse, les accents et les espaces multiples
- **filterCompetitions**
  - requête vide : liste inchangée
  - cherche dans le nom sans tenir compte des accents ni de la casse
  - cherche dans le lieu
  - cherche dans la date (année)
  - toutes les parties de la requête doivent correspondre

</details>

<details>
<summary><code>src/renderer/components/fencerList/CardCheckInModal.test.tsx</code> — 5 tests</summary>

- **CardCheckInModal**
  - carte lue → checkInByMemberCard, liste rechargée
  - refus → repli par nom ; rien pointé avant confirmation
  - %s ouvre le repli par nom _(each)_
  - fencer\_status\_locked : message, pas de repli
  - plusieurs résultats : liste à choisir ; zéro : message

</details>

<details>
<summary><code>src/renderer/components/formula/CompetitionFormulaModalFederal.test.tsx</code> — 2 tests</summary>

- **Organisation ▸ Formule : modèle fédéral (docs/adr/0047)**
  - badge « À valider » et raison de l’en-tête fédéral ; état Standard
  - sans en-tête fédéral : badge « À valider », référence sans raison

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaEditor.test.tsx</code> — 43 tests</summary>

- **FormulaEditor (formule v2)**
  - frise : appel, poules, tableau, classement ; pas de « + Classement »
  - pistes par poule (poule dédoublée, docs/adr/0074 §1) : 1 retire le réglage, borné par la taille
  - simulation : effectif modifiable
  - « ＋ » insère un tour ; le tour 2 se règle seul (touches, répartition)
  - classement du tour 2 par cumul : réglé sur le tour 2, retiré par « tour seul » (#2735)
  - retirer le tableau rend le « ＋ » de fin de frise
  - dernier tour avant le tableau (épée) : qualification complète (#2013 R1)
  - tableau arrêté à N : un tour de poules s’ajoute après le tableau (ADR-0037)
  - scission (ADR-0039) : ajoutée par le « ＋ » après les poules, panneau des branches
  - scission : sexe, catégories, ajout et retrait de branche, problèmes affichés
  - scission manuelle (étape E3) : critère, libellés et modèles éditables
  - scission par sexe : « Rester dans l’épreuve » pour toute la scission, jamais une branche
  - compétition couplée : scission par sexe restée, tableau réglé pour les deux branches
  - arme « Autre » : règles, barème, qualification complète
- **Organisation ▸ Formule : réglages affichés après enregistrement**
  - formule v2 et réglages plats du 1er tour
- **Création : formule repliée (aperçu)**
  - « À la carte » devient « Autre »
  - sans personnaliser : mêmes réglages qu’aujourd’hui, plus l’origine standard
  - changer de catégorie présélectionne le standard de la nouvelle catégorie
  - choisir un autre modèle fourni : appliqué et enregistré avec son origine
  - arme « Autre » : le modèle Tournoi des rapières est une formule en briques, sans mode spécial
  - personnalisée : le tour ajouté est enregistré
  - « Revenir au modèle » annule la personnalisation
  - arme « Autre » : formule enregistrée sans « Classement final »
- **FormulaEditor : qualification « têtes de poule, puis suivants » (docs/adr/0043, F4b)**
  - mode expert : option proposée avant un tableau, 4 qualifiés par défaut
  - niveau simple : option absente (réglage expert)
  - formule des rapières : briques expertes, mode expert rallumé ; tous qualifiés ou têtes de poule (ADR-0043)
- **FormulaEditor : entrée en équipes et répartition par niveau (docs/adr/0043, F4c)**
  - entrée individuelle par défaut ; équipes de 2 avec les libellés par défaut
  - libellés des niveaux modifiables ; retour à l’individuelle retire le réglage
  - répartition : serpentin par défaut, par niveau réglable (réglage expert)
  - niveau simple : ni entrée en équipes ni répartition
- **FormulaEditor : filtres du classement final (docs/adr/0043, F4d)**
  - aucun filtre par défaut ; critères cochés dans l’ordre canonique (réglage expert)
  - tout décocher retire le réglage
  - niveau simple : pas de filtres du classement
  - niveau simple, épreuve mixte : le filtre sexe seul, sans rallumer le mode expert
  - niveau simple, épreuve non mixte : pas de filtre sexe
- **FormulaEditor : aide intégrée (#2013 F5)**
  - un « ? » par phase affichée, vers la section de sa brique
  - tableau arrêté : la section du tableau arrêté
  - mode expert : lien vers sa section ; sans fournisseur du wiki, aucun lien
- **FormulaEditor : poules de niveau par rang (docs/adr/0081)**
  - option « par rang » au 2ᵉ tour seulement ; réglage expert ; retour au serpentin
  - épreuve fille d’une scission : « par rang » au premier tour, sans remarque
- **FormulaEditor : abandon d’un tireur issu d’une phase antérieure (docs/adr/0083)**
  - case au 2ᵉ tour seulement (mode expert) ; cochée : réglage posé ; décochée : retiré
  - hors mode expert : pas de case
  - épreuve en relais : pas de case, même en mode expert

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaEditorDirectEntries.test.tsx</code> — 10 tests</summary>

- **éditeur : entrées directes et effectif cible (ADR-0048)**
  - tableau qui suit un tableau arrêté : sa carte, ses réglages
  - entrée directe ajoutée, source et plage réglées, puis flèche dans la frise
  - effectif cible saisi puis vidé
  - première phase et épreuve par équipes : pas d’entrées directes
- **éditeur : numéros de série et complément de l’effectif (ADR-0082)**
  - « numéros de série » : de, à, au plus ; l’opération envoyée porte serials et count
  - « complète l’effectif » sur une source phase : champ « au rang » masqué, fill envoyé
  - changement de source : numéros de série et fill n’y survivent pas
  - flèche de la frise : numéros de série avec « au plus », complément de l’effectif
- **éditeur : entrées directes réservées au mode expert (ADR-0048, Écran)**
  - mode normal : ni entrées directes ni effectif cible sur la carte
  - formule qui porte entries ou target : mode expert rallumé, champs affichés

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaEditorDraw.test.tsx</code> — 3 tests</summary>

- **liste « Placement » de la carte du tableau (ADR-0045)**
  - mode normal : strict par défaut, pairs / groups / random réglés dans la formule
- **S6 à l’écran : mode de tirage d’un tableau tiré verrouillé (ADR-0041 amendée)**
  - tableau tiré : changer le placement grise Enregistrer ; pas tiré : modifiable
- **Enregistrer : réglages relus au moteur (#1948, G3c)**
  - onApplied reçoit la formule enregistrée par le moteur, pas la copie de l’éditeur

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaEditorPlacesUpTo.test.tsx</code> — 4 tests</summary>

- **liste « Places tirées jusqu’à » (ADR-0046)**
  - individuel : visible sous « toutes les places », « toutes » par défaut, 4 à 256
  - équipes : « toutes les places » et sa borne proposés (ADR-0044 amendée)
- **aperçu de simulation : petite finale et tableaux de classement comptés (ADR-0046)**
  - tableau seul de 16 : 15 (+ 3e place), toutes les places 32, jusqu’à 8 : 20
- **S6 à l’écran : borne d’un tableau tiré verrouillée (ADR-0041 amendée le 2026-11-28)**
  - tableau tiré : changer la borne grise Enregistrer ; pas tiré : modifiable

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaEditorPlate.test.tsx</code> — 3 tests</summary>

- **consolante : réglage de la phase tableau (ADR-0078)**
  - individuel : choix « aucune / poules / premier tour / les deux » et petite finale
  - tableau arrêté (stopAt) : réglage masqué
  - relais d’équipes : réglage masqué

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaEditorRemarks.test.tsx</code> — 22 tests</summary>

- **remarques en direct sur la carte de la phase (ADR-0041)**
  - formule valide : aucune remarque
  - S3 : la remarque s’affiche sur la phase fautive, pas sur les autres
  - la remarque disparaît dès que l’erreur est corrigée
  - formule entière : remarque en tête (plus de 5 tours)
  - S6 : phase commencée retirée, remarque sur sa clé ou en tête
- **mode expert de l’éditeur (ADR-0041, Q17)**
  - niveau simple : ni Tour Quest ni scission au « ＋ », ni tableau arrêté, ni réglages avancés
  - niveau simple : la fin de frise ne propose pas la scission
  - interrupteur : expert allumé propose scission, ex aequo, arrêt du tableau, ordre des matchs
  - ordre des matchs en vagues : proposé en expert, poules de 2 à 10 (docs/adr/0043)
  - vagues classiques : poules jusqu’à 15 (docs/adr/0043)
  - formule en vagues : mode expert rallumé pour cette édition
  - préférence allumée : expert d’emblée
  - formule qui contient de l’expert : mode rallumé pour cette édition, préférence intacte
  - tableau arrêté déjà dans la formule : expert rallumé, tableau arrêté réglable
- **Organisation ▸ Formule : Enregistrer grisé tant qu’une remarque bloque**
  - formule valide : Enregistrer actif
  - remarque bloquante : Enregistrer grisé, remarque sur la phase
  - phase commencée : sa suppression grise Enregistrer (S6)
  - tableau tiré : changer la qualification du tour grise Enregistrer (S6, ADR-0041)
  - tour clos, tableau pas tiré : changer la qualification grise Enregistrer
  - tour lancé, non clos : la qualification reste modifiable
  - répartition par rang au premier tour : refusée, sauf dans l’épreuve fille d’une scission
- **avertissements dans l’aperçu (ADR-0041)**
  - poules de moins de 4 tireurs, moins de 4 qualifiés, plus de 3 tours

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaEditorTeams.test.tsx</code> — 14 tests</summary>

- **Éditeur de formule, épreuve par équipes en relais FIE (docs/adr/0044)**
  - règle générale : titulaires, remplaçants, palier, ordre ; ordre FIE à 3 titulaires seulement
  - épée à 3 titulaires : ordre FIE imposé, rotation non proposée (o.99.3, ADR-0044 amendée)
  - nombre de relais (« matchs à suivre », ADR-0044 amendée le 2026-12-11) : vide = titulaires², figé à 9 avec l’ordre FIE
  - surcharge par phase, champ par champ ; champ vidé : règle générale
  - briques non admises masquées : pas de 2e tour, de Tour Quest, de scission, de vagues ni de binômes
  - tableau seul : le « ＋ » propose le tour de poules, rien d’autre
  - effectif d’équipes (S3) : remarque bloquante sur le tour de poules
  - épreuve individuelle : ni règle de rencontre ni filtre des briques
  - arène Sabre Laser : éditeur en consultation seule
- **Organisation ▸ Formule d’une épreuve par équipes (docs/adr/0044)**
  - relais FIE : règle de rencontre posée depuis les réglages, effectif d’équipes lu dans l’état
  - arène Sabre Laser : consultation, Enregistrer grisé, aucun modèle proposé
- **Organisation ▸ Formule d’une épreuve par équipes commencée (S6, ADR-0041, ADR-0044)**
  - tableau d’équipes tiré : la petite finale ne change plus, remarque sur la carte du tableau
  - poules d’équipes tirées : le tour ne se retire plus
  - rien de tiré : la petite finale reste modifiable

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaHelpLink.test.tsx</code> — 2 tests</summary>

- **FormulaHelpLink**
  - ouvre l'article du guide sur l'ancre de la brique
  - rien sans fournisseur du wiki

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaSimulationPreview.test.tsx</code> — 3 tests</summary>

- **FormulaSimulationPreview (#2677)**
  - numéro du tour de poules : « tour 2 » après un tableau, pas « tour 3 »
  - phase sans tireur : « non jouée », ni taille de tableau ni matchs
  - avertissements de la simulation affichés dans l’aperçu (docs/adr/0041)

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaTemplateHelpModal.test.tsx</code> — 2 tests</summary>

- **FormulaTemplateHelpModal**
  - ouverte par « Comprendre les formules » : modèle de l’épreuve, déroulé, règlement ; autre modèle au clic ; recherche
  - sans modèle : pas de bouton

</details>

<details>
<summary><code>src/renderer/components/formula/FormulaTemplatePicker.test.tsx</code> — 19 tests</summary>

- **FormulaTemplatePicker : modèle fédéral (docs/adr/0047)**
  - modèle « à valider » : badge, raison et référence ; le badge Standard reste
  - option de la liste marquée « à valider », modèle utilisable
  - modèle « bpm » : ni badge « à valider » ni raison
  - raison en clair : catégorie, arme, type, validé, saison
- **FormulaTemplatePicker : un seul champ, recherche et liste déroulante**
  - fermé : le champ montre le nom du choix courant, sans liste ; pas d'ancien champ de recherche
  - chevron : toute la liste, groupes fournis puis personnels, « Libre » en tête
  - taper « Poule » filtre la liste ; vider remet toute la liste
  - le filtre porte aussi sur le nom saisi, la source, la saison et la référence, sans casse ni accents
  - clavier : flèche bas ouvre, ↑/↓ naviguent, Entrée choisit et ferme sur le nom
  - taper puis Entrée choisit le premier résultat
  - Entrée ne soumet jamais le formulaire englobant
  - Échap ferme et rend le nom du choix courant ; texte libre jamais validé
  - Entrée sans résultat : rien n’est choisi
  - Tab et clic hors du champ ferment la liste
  - le chevron referme une liste ouverte
  - « Libre » sélectionnable
  - sans modèle choisi : le champ montre « Libre », option « Libre » marquée choisie
  - modèle choisi sans onSelectFree : pas d’option « Libre »
  - badge « À valider » et raisons de la proposition visibles dans la liste

</details>

<details>
<summary><code>src/renderer/components/formula/formulaHelp.test.ts</code> — 7 tests</summary>

- **helpTopicOfPhase : ancre par type de brique**
  - tour de poules → pools, tableau → tableau
  - Tour Quest → quest, scission → split
  - tableau arrêté à N → stopped-tableau
  - tour en vagues → waves (le tour voisin reste pools)
- **sujets du guide**
  - l'article du wiki existe
  - chaque ancre est un titre h2 de l’article en %s _(each)_
  - chaque sujet a son libellé traduit

</details>

<details>
<summary><code>src/renderer/components/formula/formulaTemplateHelp.test.ts</code> — 6 tests</summary>

- **formulaHelpSteps : un modèle en clair**
  - FIE mixte A : poules, préliminaire jusqu’à 32, tableau de 64 en trois blocs, paires jusqu’à 16
  - modèle bpm (brouillon) : lu sous l’arme de l’épreuve, finit par le classement final
  - chaque modèle fourni se lit sans clé manquante
  - 23.2 : numéros de série avec « au plus », complément de l’effectif, effectif réuni (ADR-0082)
  - numéros de série sans « au plus » ni borne : tout l’intervalle
  - équipes : règle de rencontre et rang des équipes

</details>

<details>
<summary><code>src/renderer/components/formula/screenFormulaProgress.test.ts</code> — 4 tests</summary>

- **screenFormulaProgress (S6, ADR-0041)**
  - poules tirées mais non lancées : rien de commencé
  - tour 1 lancé, puis tour 1 joué et tour 2 lancé
  - tableau tiré après deux tours
  - tour clos : le nombre de tours clos suit l’historique, tour en cours exclu

</details>

<details>
<summary><code>src/renderer/components/guidedTourFlags.test.ts</code> — 6 tests</summary>

- **guidedTour**
  - commence par la saisie distante (optionnelle) sur une compétition vide
  - valide les étapes selon l’état de la compétition
  - la saisie distante est validée par le serveur actif ou en passant à la suite
  - l’étape poules n’est validée qu’au clic sur Lancer les poules
  - retourne null quand toutes les étapes sont faites
  - mémorise le drapeau et ignore les valeurs invalides

</details>

<details>
<summary><code>src/renderer/components/kioskDisplay/kioskDisplay.test.tsx</code> — 8 tests</summary>

- **kioskDisplay (#2200)**
  - KioskMenu : change de vue, vue sans données désactivée
  - KioskPoolsView : classement de la poule, points de navigation
  - KioskRankingView : ligne du classement, ref de défilement
  - KioskMatchCard : scores d’un match fini, exempt
  - KioskPodium : noms des trois places
  - KioskElimRanking : tour d’élimination affiché
  - KioskTableauView : tour en cours, puis tableau terminé
  - KioskOrgNoteOverlay : message de la note

</details>

<details>
<summary><code>src/renderer/components/liveViewsRenderGuard.test.tsx</code> — 1 test</summary>

- **garde-fou de rendus — préparation des poules (#1302)**
  - PoolPrepView : 0 rendu en 10 s

</details>

<details>
<summary><code>src/renderer/components/pool/PoolMatchList.test.tsx</code> — 6 tests</summary>

- **PoolMatchList**
  - affiche le prochain match et déclenche openScoreModal
  - affiche la section « À venir » quand il en reste plusieurs
  - affiche « Poule terminée » sans match en attente
  - le bouton supprimer d'un match terminé n'apparaît qu'au survol de la ligne
  - clique sur supprimer déclenche onMatchReset avec l'index du match
  - déplace plusieurs matchs, piste %s (#2911) _(each)_

</details>

<details>
<summary><code>src/renderer/components/pool/PoolRefereeModal.test.tsx</code> — 5 tests</summary>

- **PoolRefereeModal**
  - affiche le rôle de chaque arbitre choisi : P, A1, A2 dans l’ordre, sans plafond
  - un clic bascule l’arbitre, « Valider » confirme, « Aucun arbitre » vide
  - poule dédoublée : une piste active à la fois, arbitre d’une autre piste inactif
  - liste des principaux sans trou : une piste vide est grisée tant que la précédente n’a pas son principal
  - retrait sans trou : le dernier arbitre de la piste 3 est grisé tant que la piste 4 a un arbitre

</details>

<details>
<summary><code>src/renderer/components/pool/PoolScoreMatrix.test.tsx</code> — 13 tests</summary>

- **PoolScoreMatrix**
  - affiche les noms des tireurs en en-tête de ligne
  - affiche la colonne Victoires quand isVisible le permet
  - affiche V seul pour une victoire au score max (#1990)
  - affiche V + score pour une victoire sous le score max
  - saisie simplifiée : score en attente tapé « W3 » affiché « V3 », « 2 » affiché « 2 »
  - clic sur une cellule éditable déclenche onCellClick
  - ne déclenche pas onCellClick si verrouillé
  - rapières : cases de la vague en cours surlignées en violet (#1118)
  - numérotage : bulles = placement dans la poule au lieu des initiales (#1864)
  - rapières : colonne « Cat. » en dernier, seulement avec categoryOf (#1864)
  - rapières : colonne « Cat. » affiche la catégorie abrégée (#1864)
  - **abandon signalé par l appareil de piste (#2000)**
    - statut inchangé : combat compté comme victoire normale (V+1)
    - statut ABANDONED posé par le DT : combat annulé (V reste 0)

</details>

<details>
<summary><code>src/renderer/components/pool/PoolSignaturesModal.test.tsx</code> — 5 tests</summary>

- **PoolSignaturesModal**
  - liste les tireurs, signature affichée ou « non signé », sans édition
  - remise à zéro refusée à la confirmation : aucune commande
  - remise à zéro confirmée : commande envoyée, poste notifié
  - remise à zéro refusée par le moteur : code affiché, onReset non appelé
  - après erreur du moteur : la liste est relue pour refléter l’état réel

</details>

<details>
<summary><code>src/renderer/components/pool/PoolStripButton.test.tsx</code> — 2 tests</summary>

- **PoolStripButton**
  - propose uniquement les pistes de l’intervalle et applique le choix
  - permet de retirer la piste (automatique)

</details>

<details>
<summary><code>src/renderer/components/pool/poolChainedInput.test.ts</code> — 5 tests</summary>

- **nextChainedPair**
  - parcourt la ligne 1 de gauche à droite, puis la ligne 2 au-dessus de la diagonale
  - visite chaque match une seule fois (pas de case miroir)
  - saute les cases non jouables
  - renvoie null en fin de poule
  - reprend depuis une case de la moitié inférieure sans revenir en arrière

</details>

<details>
<summary><code>src/renderer/components/pool/poolMatrixNav.test.ts</code> — 6 tests</summary>

- **poolMatrixNav**
  - reconnaît les flèches
  - droite/gauche : saute la diagonale
  - bas/haut : saute la diagonale
  - bords : null
  - touche non fléchée : null
- **poolMatrixNav : cases dans un emplacement role="cell" (#2471)**
  - flèches identiques à travers les emplacements

</details>

<details>
<summary><code>src/renderer/components/pool/poolSpecialStatus.test.ts</code> — 5 tests</summary>

- **specialStatusOutcome**
  - tireur de gauche exclu : B gagne, A à 0
  - tireur de droite exclu, sans score : A gagne avec le score max
  - affichage inversé : la gauche est B
  - Sabre Laser forfait : garde ses points (max 14), adversaire à 15
  - Sabre Laser exclusion : règle classique

</details>

<details>
<summary><code>src/renderer/components/pool/refereePicks.test.ts</code> — 5 tests</summary>

- **refereePicks (docs/adr/0084)**
  - relit rôle et piste des refereeRoles du moteur
  - sans refereeRoles : aucun rôle déduit de la position, seul le principal connu est P
  - withPicks : principaux d’abord dans referees, rôles et pistes dans refereeRoles
  - nombre de pistes changé : à une piste tous restent (P puis A), à plusieurs les pistes en trop partent
- **refereeErrorMessage**
  - referee\_already\_assigned traduit, autre refus : message du moteur

</details>

<details>
<summary><code>src/renderer/components/pool/usePoolReferees.test.tsx</code> — 4 tests</summary>

- **usePoolReferees (docs/adr/0084 §9)**
  - garde l’ordre de sélection sans plafond : P puis A1, A2, A3
  - envoie les arbitres avec leur rôle et leur piste, sans écriture directe en base
  - poule dédoublée : sélection par piste, son P puis ses A, un arbitre sur une seule piste
  - relit les rôles du moteur (refereeRoles) et « Aucun arbitre » vide la poule

</details>

<details>
<summary><code>src/renderer/components/poolLaunchState.test.ts</code> — 23 tests</summary>

- **poolsHaveScores**
  - faux sans poule ou sans match saisi
  - vrai dès qu'un match est saisi ou avancé
- **inferPoolsLaunched (anciennes sessions)**
  - faux en appel / préparation sans score
  - vrai si phase postérieure, historique ou score saisi
- **poolTabLock**
  - tout verrouillé avant « Préparer les poules »
  - Préparation libre une fois préparées, Poules libre une fois lancées
- **scoredMatchesLost (#1992)**
  - mêmes matchs : rien de perdu
  - matchs saisis remplacés : perdus
  - matchs non saisis remplacés : rien de perdu
- **poolsMatchFencers (#1992)**
  - mêmes tireurs, ordre indifférent : inchangé
  - tireur pointé en plus ou en moins : modifié
  - sans poule : faux
- **préparation figée (docs/adr/0066)**
  - figée après le lancement, sauf repréparation ou retour par l’appel
  - tableau généré : plus rien de modifiable
  - brouillon de la vue figée : critères enregistrés, sinon défauts de la vue
  - réglages envoyés au lancement : clé et activation seulement
- **« Repréparer » (docs/adr/0066 § 3)**
  - sans score : confirmation, puis vue rééditable aux tailles lancées
  - scores saisis : l’alerte de perte des scores, refusée → rien
  - « Annuler la repréparation » : retour à la vue figée
  - tour clos (closePoolRound) : poules vidées, la préparation montre le tour suivant
  - tableau d’un autre groupe séparé ou consolante : préparation figée (ADR-0024, ADR-0066 §2)
- **tour suivant non tiré (SM11, journée CD44 n°2)**
  - preparedPools : tour 1 sans historique seulement
  - tour affiché : le tour courant s’il est tiré, sinon le précédent

</details>

<details>
<summary><code>src/renderer/components/poolPrepHistory.test.ts</code> — 3 tests</summary>

- **appendHistory**
  - plafonne le nombre d’entrées
  - abandonne les états après l’index courant
  - retire les états hors fenêtre

</details>

<details>
<summary><code>src/renderer/components/poolPrepView/poolPrepView.test.tsx</code> — 9 tests</summary>

- **blocs de la préparation des poules (#2200)**
  - PrepFrozenBanner : bouton « Repréparer » si modifiable
  - PrepPoolCountControls : nombre de poules et bornes
  - PrepSeparationCriteria : activation d’un critère
  - PrepConflictSummary : échange proposé
  - PrepBoutBadge : table retenue pour des coéquipiers
  - PrepPoolReferees : ouverture du choix
  - PrepFencerRow : position, nom, rang et club raccourci
  - PrepPoolCard : titre, effectif et tireurs
  - PrepFooter : lancement et annulation de la repréparation

</details>

<details>
<summary><code>src/renderer/components/print/DocumentPrintDialog.test.tsx</code> — 6 tests</summary>

- **DocumentPrintDialog — bureau**
  - boîte intégrée avec les choix du document ; nom du PDF sans extension
  - sortie rendue : impression ou PDF ; annulation : rien
  - HTML en construction : rien d’affiché
- **DocumentPrintDialog — navigateur**
  - mêmes choix, puis la boîte du navigateur : impression rendue
  - PDF absent sans la capacité, présent avec (ADR-0021) ; nom assaini (#2635)
  - Annuler : rien rendu, rien imprimé

</details>

<details>
<summary><code>src/renderer/components/print/PrintButton.test.tsx</code> — 2 tests</summary>

- **PrintButton**
  - un clic ouvre l’impression ; raccourci annoncé
  - pastille hors du bouton : nouveau, modifié, aucune sans suivi

</details>

<details>
<summary><code>src/renderer/components/print/PrintDialog.test.tsx</code> — 18 tests</summary>

- **PrintDialog (#1214)**
  - présélectionne l’imprimante par défaut et génère l’aperçu avec les réglages
  - Imprimer : envoie les réglages choisis puis ferme et mémorise (sans pages)
  - réglages mémorisés sans imprimer, même si la fenêtre est fermée (#1826)
  - échelle : saisie libre, validée à la sortie du champ (#1826)
  - plage invalide ou hors document : impression bloquée
  - échec d’impression : message affiché, boîte conservée
  - Enregistrer en PDF : titre du document proposé
  - enregistrement annulé dans le dialogue : la boîte reste ouverte
  - Boîte de dialogue système : bascule sur l’impression native
  - Annuler : fermeture sans erreur (pas de toast d’échec chez l’appelant)
  - choix du document en tête, titre et nom du PDF fournis ; rien à sortir : boutons désactivés (#2603)
  - fermeture après aperçu : libère pdf.js sans planter (croix ou Annuler)
  - aperçu en échec : impression et enregistrement restent possibles
- **PrintDialogHost (#1214)**
  - enregistre le gestionnaire, ouvre la boîte à la demande et renvoie le résultat
  - désenregistre le gestionnaire au démontage
  - sans bureau (navigateur, vue DT) : ne rend rien, aucun gestionnaire
- **plages de pages côté renderer (#1214)**
  - isValidPageRanges(%j) = %s _(each)_
  - pageRangesBeyond

</details>

<details>
<summary><code>src/renderer/components/print/pdfToPrintHtml.test.ts</code> — 3 tests</summary>

- **pdfDataUrlToBytes**
  - décode une URL de données PDF
  - refuse ce qui n’est pas un PDF ou un base64 invalide
- **buildPdfPagesHtml**
  - place une page par feuille et échappe le titre

</details>

<details>
<summary><code>src/renderer/components/print/printAdvised.test.ts</code> — 4 tests</summary>

- **impression : plages, échelle, mise à l’échelle conseillée (#1826)**
  - expandPageRanges
  - parseScale
  - feuilles de poule et style conseillé
  - findAdvisedScale : plus grande échelle qui tient

</details>

<details>
<summary><code>src/renderer/components/questRoundRanking.screen.test.ts</code> — 2 tests</summary>

- **questRoundRanking (écran du Tour Quest, docs/adr/0052)**
  - réglage vrai : A garde la victoire et les 4 points contre l’exclu
  - réglage faux : match contre l’exclu annulé

</details>

<details>
<summary><code>src/renderer/components/refereeManager/refereeManager.test.tsx</code> — 10 tests</summary>

- **blocs de RefereeManager (#2200)**
  - RefereeForm : saisie et validation
  - RefereeImportBar : pointage global
  - RefereeTable : une ligne par arbitre, suppression transmise
  - RefereeStatsTab : ligne et total
  - RefereeHistoryTab : actualisation
  - RotationConfigPanel : réglage enregistré
  - ShortageReport : alerte par manque, rien sans calcul
  - RotationReport : ligne par arbitre
  - AvailableReferees : carte et compteurs
  - MatchAssignmentList : choix et déverrouillage

</details>

<details>
<summary><code>src/renderer/components/remote/DisplayOptionsPanel.test.tsx</code> — 2 tests</summary>

- **DisplayOptionsPanel**
  - change le thème et le synchronise avec le serveur
  - bascule une vue du kiosk

</details>

<details>
<summary><code>src/renderer/components/remote/DtViewPanel.test.tsx</code> — 4 tests</summary>

- **DtViewPanel (docs/adr/0020)**
  - affiche l’URL /dt/ ; ouverture impossible sans mot de passe
  - mot de passe puis ouverture : commandes du contrat
  - refus du moteur : message affiché
  - saisie distante arrêtée : réglage désactivé

</details>

<details>
<summary><code>src/renderer/components/remote/JuryAccessPanel.test.tsx</code> — 6 tests</summary>

- **JuryAccessPanel (docs/adr/0098)**
  - affiche l’URL /jury/ ; fermé par défaut
  - QR : l’adresse /jury/ seule, sans code
  - ouvrir : un code par juge, en deux groupes de cinq, fermer les efface de l’écran
  - régénérer : nouvelle demande de codes
  - refus du moteur : message affiché
  - saisie distante arrêtée : ouverture désactivée

</details>

<details>
<summary><code>src/renderer/components/remote/RemoteFoldAll.test.tsx</code> — 4 tests</summary>

- **RemoteFoldAllButton**
  - volets repliés par défaut sans état mémorisé
  - tout replier puis tout déplier
  - un volet replié : propose Tout déplier
  - ne touche pas aux volets non listés

</details>

<details>
<summary><code>src/renderer/components/remote/StripDevicesCard.test.tsx</code> — 7 tests</summary>

- **devicesInRange**
  - garde les appareils dont l’arène est dans la plage de l’épreuve
- **StripDevicesCard — appareils des pistes de l’épreuve (docs/adr/0023)**
  - pilotes arrêtés : rien n’est affiché
  - seules les pistes de l’épreuve, sans édition d’adresse
  - case « manuel » : écrit manualStrips de l’épreuve
  - salle de l’épreuve choisie par setCompetitionVenue
- **StripDevicesCard — alerte et secours (#1720, #1829)**
  - signale la piste dont l’appareil affiche un autre match
  - actions de secours envoyées pour la piste

</details>

<details>
<summary><code>src/renderer/components/remote/StripPlanCard.test.tsx</code> — 10 tests</summary>

- **StripPlanCard**
  - est replié par défaut puis affiche les pistes de l’intervalle
  - passe une piste en indisponible par la commande du moteur, sans localStorage
- **useStripPlan (docs/adr/0015)**
  - lit le plan du moteur, puis le relit sur strips:changed (autre poste, MCP)
  - setStart passe par setStripStart
  - reprise unique : pistes et piste de départ du poste envoyées, clés effacées
  - reprise : piste de départ déjà écrite en base gardée, ancienne clé effacée
- **répartition automatique avec pistes indisponibles**
  - availableStrips exclut les indisponibles, sans jamais renvoyer une liste vide
  - stripAtIndex tourne sur les pistes disponibles
  - computePoolStrips saute les pistes indisponibles
  - buildSessionMatches applique les pistes calculées

</details>

<details>
<summary><code>src/renderer/components/remote/StripRangeControls.test.tsx</code> — 3 tests</summary>

- **StripRangeControls**
  - incrémente la piste de départ sans dépasser la fin
  - bloque le départ à la fin et la fin au départ
  - modifie la piste de fin par saisie directe

</details>

<details>
<summary><code>src/renderer/components/remote/UrlCopyRow.test.tsx</code> — 2 tests</summary>

- **UrlCopyRow**
  - copie l’URL et ouvre le QR code
  - affiche « Copié » sur la ligne copiée

</details>

<details>
<summary><code>src/renderer/components/remote/builtinThemes.test.ts</code> — 13 tests</summary>

- **builtinThemes**
  - liste jamais vide pour chaque section
  - piste : préréglages Sombre/Clair/Néon
  - autres écrans : thème custom aux valeurs par défaut
  - id non prédéfini ou inconnu → null
  - Steampunk proposé et résolu pour chaque section
  - chaque thème décoratif couvre toutes les sections avec des variables connues
  - Licorne : motif SVG répétable sur chaque section
  - clé héritée de Object.prototype → null
- **Toutes sources (#1795)**
  - liste préréglages piste et décoratifs
  - décoratif → tous les écrans, préréglage → piste seule
  - retour à Sombre/Clair/Néon après un décoratif : tous les écrans sont réinitialisés (#1936)
  - thème sauvegardé → son type d’écran
  - éditeur : thèmes prédéfinis aux variables complètes

</details>

<details>
<summary><code>src/renderer/components/remote/cyranoSettings.test.ts</code> — 4 tests</summary>

- **réglages des pilotes (#1829, docs/adr/0023)**
  - démarrage automatique désactivé par défaut
  - démarrage automatique : port, interface, HELLO, épreuve et options ; OPP2 si la salle en déclare
  - démarrage automatique sans appareil dans la salle : rien
  - journal exportable : une trame par ligne

</details>

<details>
<summary><code>src/renderer/components/remote/remotePanels.test.tsx</code> — 8 tests</summary>

- **OrgNotePanel**
  - publie puis masque la note
- **ConnectedScreensPanel**
  - ne requête rien hors session distante
  - ignore la liste poussée par le serveur d'une autre compétition (#1292)
  - inverse rouge/vert d’un seul écran (afficheur, pas kiosque)
  - liste les écrans, renomme et envoie le mode kiosk
  - change le type de l'écran à distance (affichage / arbitre / arène choisie)
  - pas de sélecteur d'arène pour un kiosque
  - annule le changement local si la commande échoue

</details>

<details>
<summary><code>src/renderer/components/remote/remoteSections.test.ts</code> — 1 test</summary>

- **volets de la saisie distante (docs/adr/0029)**
  - pas de volet « Postes clients », en mode simple comme en expert

</details>

<details>
<summary><code>src/renderer/components/remote/remoteViewMode.test.tsx</code> — 4 tests</summary>

- **remoteViewMode**
  - Basique par défaut
  - mémorise le choix par compétition
  - valeur inconnue : retombe sur Basique
- **RemoteViewModeTabs**
  - affiche deux onglets et signale le changement

</details>

<details>
<summary><code>src/renderer/components/results/resultsExportData.test.ts</code> — 4 tests</summary>

- **resultsExportData**
  - tireurs : listFencers converti au format de l’écran ; échec : liste vide
  - poules et tableau : état de l’épreuve ; sans état ou échec : vides
  - signatures des poules par poule et tireur ; échec : objet vide
  - signatures du tableau rangées par côté ; échec : objet vide

</details>

<details>
<summary><code>src/renderer/components/roadmap/RoadmapPreview.test.tsx</code> — 3 tests</summary>

- **RoadmapPreview**
  - clic sur une variable sans valeur → onPickVariable, pas la section
  - clic ailleurs dans une section → onPickSection
  - {date} manquante dans l’en-tête → onPickVariable("date")

</details>

<details>
<summary><code>src/renderer/components/roadmap/roadmapDocx.test.ts</code> — 3 tests</summary>

- **roadmapDocx**
  - échappe le XML et retire les caractères interdits
  - parties du paquet, texte résolu, bandeau coloré, section masquée absente
  - fichier zip relisible

</details>

<details>
<summary><code>src/renderer/components/roadmap/roadmapFields.test.tsx</code> — 3 tests</summary>

- **VariableChips**
  - sans champ actif : clic → champ source
  - champ actif : clic → insertion ; clic droit → champ source
- **TextField**
  - affiche les variables alimentées à côté du libellé

</details>

<details>
<summary><code>src/renderer/components/settingsModal.helpers.test.ts</code> — 7 tests</summary>

- **readInputModes (saisie simplifiée / enchaînée exclusives)**
  - défaut : enchaînée active, simplifiée annulée
  - simplifiée active → enchaînée désactivée
  - ne retourne jamais les deux modes actifs, même si les deux clés sont à true
  - exactement un mode actif dans tous les cas
- **réglage formulaPreview (docs/adr/0032)**
  - rubrique de Paramètres ▸ Système, avec le libellé « Nouvelle interface de formule »
- **Mode Client-Serveur (docs/adr/0029)**
  - section entre « Salles et pistes » et « Système » : mode serveur, puis comptes
- **pastille rouge de l’onglet Salle (docs/adr/0067 §5)**
  - rubrique de Paramètres ▸ Salles et pistes

</details>

<details>
<summary><code>src/renderer/components/tableau/MatchCard.test.tsx</code> — 10 tests</summary>

- **MatchCard clavier**
  - la carte porte un vrai bouton de saisie (Entrée / Espace natifs)
  - aucun contrôle imbriqué : les badges sont hors de la carte (#2471)
  - Entrée sur le bouton piste n'ouvre pas la saisie
  - lecture seule : carte non focusable
- **MatchCard accessibilité (RGAA, #2471)**
  - état du match : forme dédiée et nom accessible, pas la couleur seule
  - vainqueur et battu annoncés en texte, coche masquée aux lecteurs d’écran
  - carte cliquable : état et vainqueur dans le nom accessible
  - tête de série lue en clair, place vide « à déterminer »
- **MatchCard code court (#2476)**
  - pastille en haut à gauche, lue en tête du nom du bouton
  - sans code : pas de pastille ; trouvé par la recherche : mis en évidence

</details>

<details>
<summary><code>src/renderer/components/tableau/MatchCodeSearch.test.tsx</code> — 8 tests</summary>

- **MatchCodeSearch**
  - Entrée : recherche ; message affiché sous le champ, effacé à la frappe
  - loupe : même recherche ; champ vide : rien
  - Échap vide le champ
  - resetToken qui change : champ vidé et focus rendu
  - « / » hors d’un champ : focus sur la recherche
  - Ctrl+F / Cmd+F, même depuis un autre champ : focus et code précédent sélectionné
  - « / » dans un champ, Ctrl+Maj+F : pas de saut
  - boîte de dialogue ouverte : raccourcis inactifs

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauCodeSearch.test.tsx</code> — 4 tests</summary>

- **TableauView : recherche par code court (#2476)**
  - codes sur les cartes : Q1…Q4, D1, D2, F
  - match jouable (q3, casse indifférente) : la saisie du score s’ouvre, titrée par le code
  - match en attente : pas de saisie, carte mise en évidence, en attente des quarts
  - code inconnu ou mal formé : message sous le champ

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauDraw.test.tsx</code> — 6 tests</summary>

- **TableauView : le moteur tire (ADR-0045)**
  - tableau à tirer : rien n’est tiré à l’ouverture, le DT choisit (TableauDrawStart)
  - tableau tiré : jamais régénéré, même si le classement a changé
  - strict après des poules : l’écran garde son placement (chemin actuel)
- **useTableauGenerate : tirage par le moteur**
  - matches null : generateTableau sans composition ni remplacement
- **TableauDrawPanel : mode, graine et PV (ADR-0045)**
  - affiche le mode et la graine du tableau tiré ; PV imprimé par la plateforme
  - tableau séparé : tirage du groupe

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauDrawManual.test.tsx</code> — 13 tests</summary>

- **TableauDrawStart : tirage par la machine**
  - graine vide : le moteur la tire (aucune graine envoyée)
  - graine saisie : transmise en seed
  - graine invalide : tirage impossible
- **TableauDrawStart : tirage manuel**
  - par paires : aperçu du moteur, un clic désigne l’emplacement du haut
  - groupe : emplacement choisi pour chacun, l’occupant prend sa place
- **useTableauGenerate : graine, saisie manuelle, remplacement**
  - seed, manualOrder et replace transmis au moteur
- **TableauDrawPanel : tirage manuel affiché, « Rejouer avec cette graine »**
  - tirage manuel : « tirage manuel » à la place de la graine, pas de bouton Rejouer
  - aucun match joué : rejoue avec la graine, sans confirmation ni replace
  - matchs joués : confirmation explicite, puis replace
  - strict après des poules : la graine ne fait rien, pas de bouton Rejouer
- **Tirage du tableau : primitives de BPM (Card, ToggleChip, Button)**
  - choix : carte titrée, modes en ToggleChip, bouton « Tirer » principal dans l’en-tête
  - tirage manuel : une ligne par paire, qualifiés en ToggleChip, le choisi activé
  - bandeau du tirage : faits puis actions en boutons BPM regroupés à droite

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauDriftBanner.test.tsx</code> — 2 tests</summary>

- **TableauDriftBanner (#1996)**
  - liste les écarts cumulés et propose de refaire le tableau
  - replie les têtes de série au-delà de 6

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauPrintDialogs.test.tsx</code> — 9 tests</summary>

- **TableauTreePrintDialog**
  - aperçu au format choisi ; A3 demandé puis rendu
  - sortie : rendue ; fermée sans sortie : rien
- **TableauTreePrintDialog — arbre changé pendant la boîte ouverte**
  - enregistre l’arbre de l’aperçu affiché, pas le plus récent
- **TableauSheetsPrintDialog**
  - aperçu des tours choisis ; changement de tour : aperçu refait
  - heure annoncée du tour transmise à la feuille de chaque match ; sans version : rien
  - « seulement les nouvelles » : feuilles déjà imprimées retirées de l’aperçu et du rendu
  - tour changé, aperçu pas encore refait : les feuilles affichées sont rendues
  - fermée sans sortie : rien rendu
  - aucun tour choisi : sortie impossible

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauRefereeModal.test.tsx</code> — 3 tests</summary>

- **TableauRefereeModal**
  - le premier arbitre choisi est P, les suivants A ; rôles envoyés dans l’ordre, sans plafond
  - un choix de rôle par arbitre : vidéo (V) pour le troisième
  - reprend les rôles existants ; deux principaux : validation refusée

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauRoundReferees.test.tsx</code> — 1 test</summary>

- **TableauRoundReferees**
  - tour entièrement joué : bouton inactif, aucune requête

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauScoreModal.test.tsx</code> — 23 tests</summary>

- **TableauScoreModal**
  - affiche le nom du tour et les tireurs
  - premier appelé à gauche, second à droite (#2970)
  - gaucher en second appelé : reste à droite (#2970)
  - Valider déclenche onSubmit
  - saisie complète au clavier : score A, Tab, score B, Entrée valide (#1542)
  - bouton Médical : croix rouge médicale (#1256)
  - Échap ferme la modale
  - le clic hors de la fenêtre ne ferme pas (#1115)
  - **égalité Sabre Laser**
    - hors Laser : aucun bouton V ni tirage au sort, même en égalité
    - Laser sans égalité : pas de bloc vainqueur
    - Laser sans score saisi : pas de bloc vainqueur
    - bouton V affiché à côté de chaque score, même sans égalité
    - égalité : V manuel pour chaque tireur
    - V déjà actif : un second clic le retire
    - tirage au sort : le résultat désigne le vainqueur
  - **saisie du W+chiffre (#3098)**
    - W puis 1, 2 : score 12
    - W sur le score le plus bas : validation refusée
    - score retapé après W : validation acceptée
  - **saisie du V (victoire au score maximum)**
    - V dans une case : score maximum (15 touches)
    - V suit le score maximum de la formule
    - rappel « V = 15 » sous les cases
    - sans score maximum (Sabre Laser) : V désigne le vainqueur, jamais un score
    - sans score maximum ni départage par V : V ignoré

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauSheetsOptions.test.tsx</code> — 9 tests</summary>

- **TableauSheetsOptions (#2493)**
  - deux demi-finales dont une terminée : une seule proposée
  - aucun match éligible : message explicite, impression impossible
- **TableauSheetsOptions — classement (#2492)**
  - sans tableau de classement : pas de section, bouton désactivé sans tour coché
  - tours de classement cochables ; un tour coché suffit à imprimer
  - principal entièrement saisi, classement restant : pas de message « aucun match »
- **TableauSheetsOptions — suivi des impressions (#2603, docs/adr/0064)**
  - seulement les nouvelles : feuilles imprimées à jour retirées du compte
  - case « seulement les nouvelles » transmise
- **TableauSheetsOptions — saut de page au changement de piste (#2494)**
  - coché par défaut ; décocher le transmet
  - valeur décochée reflétée

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauSkeletonPanel.test.tsx</code> — 5 tests</summary>

- **TableauSkeletonPanel**
  - sans demande : un seul bouton, qui crée le squelette
  - rangs sans noms, exempts, impression vierge, suppression
  - exempts possibles, taille incertaine, recalcul sur demande
  - bouton de recalcul quand la taille attendue diffère
  - effectif qui ne tient plus dans la taille figée : alerte, rien n’est recalculé seul

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauStageBanner.test.tsx</code> — 2 tests</summary>

- **TableauStageBanner**
  - bouton actif une fois les tours avant l’arrêt joués, puis clôture par le moteur
  - scission après le tableau (ADR-0039) : message propre à la scission

</details>

<details>
<summary><code>src/renderer/components/tableau/TableauToolbar.test.tsx</code> — 7 tests</summary>

- **TableauToolbar : remplissage automatique des scores (#2378)**
  - réglage éteint par défaut
  - masqué hors mode développeur (réglage éteint)
  - masqué sans poste (navigateur, tests sans pont)
  - visible en mode développeur, et lance le remplissage
- **impression du tableau (docs/adr/0064)**
  - feuilles de match et arbre entier : un bouton chacun, chacun ouvre sa boîte
  - menu des options : aucune entrée PDF ni impression séparée
- **TableauToolbar : pistes et arbitres (#2928)**
  - « Remplacer » est dans Options ; pas de case d’assignation des pistes

</details>

<details>
<summary><code>src/renderer/components/tableau/matchCardNav.test.ts</code> — 5 tests</summary>

- **matchCardNav**
  - isNavKey
  - bas / haut restent dans la colonne
  - droite : tour suivant le plus proche
  - gauche : tour précédent
  - bord : -1

</details>

<details>
<summary><code>src/renderer/components/tableau/minimapGeometry.test.ts</code> — 5 tests</summary>

- **minimapGeometry**
  - entrées invalides : null
  - rectangle visible à l'origine
  - pan et zoom déplacent / réduisent le rectangle
  - tout visible quand le bracket tient dans la vue
  - clic minimap : centre la vue (aller-retour)

</details>

<details>
<summary><code>src/renderer/components/tableau/showsTableauSkeleton.test.ts</code> — 2 tests</summary>

- **showsTableauSkeleton**
  - pointage, poules et classement seulement
  - jamais : sans élimination, équipes, tableaux séparés, tableau construit

</details>

<details>
<summary><code>src/renderer/components/tableau/sideOfFencer.test.ts</code> — 1 test</summary>

- **sideOfFencer (carton noir à l’écran, ADR-0104)**
  - côté du tireur ; jamais deviné

</details>

<details>
<summary><code>src/renderer/components/tableau/tableauDialogState.test.ts</code> — 7 tests</summary>

- **tableauDialogState**
  - états initiaux
  - loadDESignatures associe signature au bon côté (getTableauSignatures)
  - loadDESignatures : identifiants envoyés par lots de 512 (borne du contrat)
  - loadDECards : id composite (saisie distante) ou id simple, rangés par côté (#1829)
  - loadDECards : match saisi à distance, lignes sous l’id simple ignorées (pas de doublon)
  - loadDECards : undefined sans carton ou en cas d erreur
  - retourne undefined sans lignes ou en cas d erreur

</details>

<details>
<summary><code>src/renderer/components/tableau/tableauPrintSelection.test.ts</code> — 5 tests</summary>

- **tableauPrintSelection (#2492)**
  - aucun tableau de classement : aucun groupe, sélection principale inchangée
  - seuls les tours générés et jouables donnent un groupe (pas de feuille inutile)
  - lot : principal + classement, sans doublon, groupe porté par les matchs de classement
  - classement avec un match déjà saisi : exclu de la liste et du décompte (#2493)
  - tour de classement décoché : pas de feuille

</details>

<details>
<summary><code>src/renderer/components/tableau/teamTreeLayout.test.ts</code> — 4 tests</summary>

- **teamTreeLayout**
  - tours du premier à la finale
  - une carte est centrée entre ses deux cases d’origine
  - petite finale sous la finale, encombrement agrandi au besoin
  - connecteurs : un par case visible hors finale, état décidé

</details>

<details>
<summary><code>src/renderer/components/tableau/useBracketZoomPan.test.ts</code> — 9 tests</summary>

- **zoom mémorisé du tableau**
  - renvoie 1 par défaut
  - restitue le zoom par compétition
  - ignore une valeur invalide ou hors bornes
  - supprime l entrée quand le zoom revient à 1
- **pan borné du tableau**
  - bloque le défilement au-dessus / à gauche du bracket
  - bloque le défilement au-delà du bas / de la droite
  - tient compte du zoom
  - contenu plus petit que la vue : reste visible
  - laisse un pan valide inchangé

</details>

<details>
<summary><code>src/renderer/components/tableau/useTableauPrinting.test.tsx</code> — 12 tests</summary>

- **useTableauPrinting — arbre entier**
  - clé « main » sans tableau séparé, sinon celle du groupe
  - arbre sorti : imprimé ; un résultat ensuite : modifié
- **useTableauPrinting — feuilles de match**
  - feuilles sorties enregistrées, sans exempt ni tireur manquant
  - choix par défaut : tour fini écarté, tour imprimé écarté, filtre coché
  - sans suivi : tours ouverts, filtre décoché
- **useTableauPrinting — consolante**
  - le document d’arbre imprimé contient la consolante et ses matchs
  - sans consolante : le document d’arbre ne la contient pas
  - un score de la consolante modifie l’arbre déjà imprimé
- **useTableauPrinting — heure annoncée du tour**
  - même heure : feuille et arbre imprimés ; heure republiée : feuille et arbre modifiés
  - première version publiée après impression : feuille et arbre à réimprimer
  - sans version publiée : empreinte d’avant le plan publié, feuille imprimée toujours à jour
  - heure du tour : bloc du tour du match (petite finale avec la finale) ; tableau principal seulement

</details>

<details>
<summary><code>src/renderer/components/teamManagerView/teamManagerView.test.tsx</code> — 9 tests</summary>

- **TeamManagerToolbar**
  - propose le tirage des poules et le livre
- **TeamCreateForm**
  - saisit le nom ; création désactivée sans nom
- **TeamCard**
  - ouvre la gestion et supprime
- **TeamListPanel**
  - liste vide
- **TeamTableauDrawPanel**
  - passe taille du tableau et tirage au rang au panneau
- **classements**
  - LaserArenaRanking : lignes et export CSV
  - FieTeamRanking : indice et export fédéral
  - FinalRankingSection : rang et mention provisoire
  - WithdrawnTeamsList : exclues seulement

</details>

<details>
<summary><code>src/renderer/components/themeEditor/themeEditor.test.tsx</code> — 2 tests</summary>

- **themeTargetConfig (#2200)**
  - piste par défaut, kiosque à part
- **VarRow (#2200)**
  - ligne texte : libellé affiché, saisie transmise

</details>

<details>
<summary><code>src/renderer/components/ties/BarragePanel.test.tsx</code> — 5 tests</summary>

- **BarragePanel (docs/adr/0049)**
  - sans barrage : rien d’affiché
  - barrage en cours : match listé, score envoyé par recordScore
  - affichée comme une poule : grille des ex aequo (lecture seule)
  - barrage clos : ordre du barrage affiché
  - barrage ouvert : « Relancer le barrage » confirmé dans la page, generateBarrage avec replace

</details>

<details>
<summary><code>src/renderer/components/ties/TiesAtBar.test.tsx</code> — 6 tests</summary>

- **éditeur de formule : ex aequo à la barre (ADR-0040)**
  - règle à nombre fixé : réglage proposé, gardé quand le mode change
  - barrage proposé dans l’éditeur (docs/adr/0049) : enregistré dans la règle
  - tous qualifiés : pas de réglage (aucune barre)
  - niveau simple : réglage réservé au mode expert (ADR-0041)
  - scission par rang : réglage sur le nombre de la branche
- **fenêtre de confirmation : choose**
  - un bouton par choix ; la valeur cliquée est rendue

</details>

<details>
<summary><code>src/renderer/components/training/TrainingPrintModal.test.ts</code> — 3 tests</summary>

- **buildTrainingQrTargets (#1500)**
  - liste kiosk, arbitres, affichages puis lobby
  - respecte la sélection
  - renvoie vide si rien de coché

</details>

<details>
<summary><code>src/renderer/components/venueStripsEdit.test.ts</code> — 8 tests</summary>

- **validation**
  - IPv4
  - port facultatif entre 1 et 65535
  - erreur : IP saisie invalide ou port invalide ; IP vide acceptée
- **stripToEdit**
  - relit libellé et appareil, Cyrano maître par défaut
- **applyStripEdits**
  - ne touche pas aux pistes non modifiées
  - pose libellé et appareil, garde l’arène
  - retire l’appareil sans adresse IP ou sans protocole (null), garde le libellé
  - écrit le port numérique ; OPP2 avec ou sans identifiant

</details>

<details>
<summary><code>src/renderer/components/wiki/wikiData.test.ts</code> — 3 tests</summary>

- **wikiData**
  - identifiants d’articles uniques
  - **article %s** _(each)_
    - titre et contenu en %s, même structure que fr _(each)_
    - catégorie connue

</details>

### E2E Playwright (`e2e/`)

<details>
<summary><code>e2e/accessibility.spec.ts</code> — 6 tests</summary>

- **Accessibility**
  - should have proper ARIA labels
  - should be keyboard navigable
  - should respect reduced motion preference
  - should pass axe color-contrast (${scheme})
  - should pass axe color-contrast on modal (${scheme})
  - should have no critical axe violations

</details>

<details>
<summary><code>e2e/app.spec.ts</code> — 3 tests</summary>

- **Application Launch**
  - should display the main window
  - should display competition list or empty state
- **Navigation**
  - should navigate to new competition modal

</details>

<details>
<summary><code>e2e/competition-full.spec.ts</code> — 5 tests</summary>

- **Flow complet compétition**
  - ouvrir l'app affiche l'écran principal
  - cliquer "Nouvelle compétition" ouvre le formulaire
  - la liste de compétitions ou l'état vide est affiché
  - ouvrir une compétition existante affiche l'onglet tireurs
  - ajouter un tireur manuellement

</details>

<details>
<summary><code>e2e/electron/a11y-remote.spec.ts</code> — 1 test</summary>

- axe sur les pages distantes : aucune hausse des violations (#2638)

</details>

<details>
<summary><code>e2e/electron/a11y.spec.ts</code> — 2 tests</summary>

- axe écran par écran : aucune hausse des violations (#2471)
- axe : classement, tableau, résultats, Paramètres (#2471)

</details>

<details>
<summary><code>e2e/electron/choreographies.spec.ts</code> — 2 tests</summary>

- **Chorégraphies (application Electron)**
  - ouvre l’outil depuis l’accueil et crée une chorégraphie
  - ouvre l’outil depuis le menu natif

</details>

<details>
<summary><code>e2e/electron/client-station.spec.ts</code> — 1 test</summary>

- poste client : connexion au poste serveur, bandeau, saisie d’une poule

</details>

<details>
<summary><code>e2e/electron/club-competition-import.spec.ts</code> — 1 test</summary>

- Mode Club : aperçu d’un .bpm de compétition dans la fenêtre d’import

</details>

<details>
<summary><code>e2e/electron/competition.spec.ts</code> — 3 tests</summary>

- **Compétitions (application Electron)**
  - créer une compétition ouvre son onglet
  - la compétition créée figure sur l’accueil et se rouvre
  - supprimer une compétition la retire de l’accueil

</details>

<details>
<summary><code>e2e/electron/detach-window.spec.ts</code> — 2 tests</summary>

- **Fenêtre de compétition détachée (application Electron)**
  - détacher, rattacher, puis fermer la fenêtre
  - épreuve modifiée : confirmation à la croix, puis place de la fenêtre rendue

</details>

<details>
<summary><code>e2e/electron/dt-view.spec.ts</code> — 1 test</summary>

- vue DT : connexion par mot de passe, épreuve suivie en lecture seule

</details>

<details>
<summary><code>e2e/electron/fencer-birthdate.spec.ts</code> — 1 test</summary>

- date de naissance : préremplie, modifiée dans la fiche, relue au même jour

</details>

<details>
<summary><code>e2e/electron/fencer-category.spec.ts</code> — 1 test</summary>

- catégorie : importée, calculée, corrigée à la main

</details>

<details>
<summary><code>e2e/electron/files.spec.ts</code> — 2 tests</summary>

- archive de tireurs .bpf : export puis réimport dans une autre épreuve
- sauvegarde .bpm : export depuis l’accueil, suppression, réouverture

</details>

<details>
<summary><code>e2e/electron/formula-preview.spec.ts</code> — 5 tests</summary>

- **Formule : interface actuelle et aperçu (application Electron)**
  - par défaut (profil vierge) : nouvelle interface
  - réglage désactivé : ancienne interface inchangée
  - avec le réglage : formule repliée, personnalisée, puis Organisation ▸ Formule
  - réglage désactivé : onglet Formule des Propriétés sur la formule v2, enregistrée par la commande de formule (ADR-0036)
  - 0 tour de poules : l’appel mène au classement d’entrée puis au tableau (ADR-0037)

</details>

<details>
<summary><code>e2e/electron/jury-tablet.spec.ts</code> — 5 tests</summary>

- tablette du juge : ${c.title} sans défilement
- poste : onglets artistiques en barre, case du président à côté du libellé
- tablette du président : incidents sans défilement horizontal
- poste 1280 : participants sans défilement horizontal
- poste 1280 : conduite à deux programmes sans défilement horizontal

</details>

<details>
<summary><code>e2e/electron/persistence.spec.ts</code> — 1 test</summary>

- poules lancées et score saisi retrouvés après rechargement de la fenêtre

</details>

<details>
<summary><code>e2e/electron/pools.spec.ts</code> — 4 tests</summary>

- **Poules (application Electron)**
  - six tireurs pointés : une poule de 15 matchs
  - lancement par le moteur : PoolsGenerated au journal, source écran (#1980)
  - saisir un score de poule l’inscrit dans la matrice
  - clavier seul : Ctrl+F, « P1 » + Entrée, score, retour au champ Poule (P3…)

</details>

<details>
<summary><code>e2e/electron/remote-scoring.spec.ts</code> — 1 test</summary>

- tablette (piste 1) et appareil Cyrano (piste 2) : scores par le moteur, affichés à l’écran

</details>

<details>
<summary><code>e2e/electron/split-competition.spec.ts</code> — 1 test</summary>

- scission par rang : deux compétitions filles, branches aux résultats

</details>

<details>
<summary><code>e2e/electron/split-manual.spec.ts</code> — 1 test</summary>

- scission manuelle : affectation tireur par tireur, deux compétitions filles

</details>

<details>
<summary><code>e2e/electron/split-tableaux.spec.ts</code> — 2 tests</summary>

- tableaux séparés : deux tableaux joués, retrouvés après rechargement
- tableaux séparés : groupe extrait en épreuve séparée

</details>

<details>
<summary><code>e2e/electron/strip-control.spec.ts</code> — 1 test</summary>

- pilotage de la salle : arme et noms envoyés à 2 pistes, accusé visible

</details>

<details>
<summary><code>e2e/electron/tableau-stage.spec.ts</code> — 1 test</summary>

- tableau arrêté à 4 : poule finale des restants et classement final

</details>

<details>
<summary><code>e2e/electron/teams.spec.ts</code> — 3 tests</summary>

- équipes : poule et tableau joués à l’écran par le moteur, retrouvés au rechargement
- équipes : relais FIE joués sur la tablette /equipe1/arbitre par le moteur (lot E4)
- équipes : carton donné à l’écran, vu sur la tablette sans renvoi de la rencontre (#2267)

</details>

<details>
<summary><code>e2e/electron/withdrawal.spec.ts</code> — 1 test</summary>

- sortie médicale depuis l’appel puis réactivation : matchs perdus puis rendus

</details>

<details>
<summary><code>e2e/i18n-overflow.spec.ts</code> — 2 tests</summary>

- **i18n : pas de débordement de libellés**
  - accueil ${lang}${pseudo ? ' (pseudo-localisation)' : ''}
  - nouvelle compétition ${lang}${pseudo ? ' (pseudo-localisation)' : ''}

</details>

<details>
<summary><code>e2e/import-export.spec.ts</code> — 6 tests</summary>

- **Flow import/export**
  - l'app charge la page principale
  - le bouton Import est accessible depuis une compétition
  - cliquer Import ouvre le modal d'import
  - le modal d'import se ferme avec Annuler/Fermer
  - le bouton Export est accessible depuis une compétition
  - l'import via CSV affiche un feedback d'erreur si fichier invalide

</details>

<details>
<summary><code>e2e/remote-scoring.spec.ts</code> — 5 tests</summary>

- **Flow remote scoring**
  - l'application charge sans erreur critique
  - naviguer vers les paramètres remote
  - le bouton "Démarrer le serveur" est présent ou le serveur est géré depuis les settings
  - le serveur remote affiche une URL quand actif
  - arrêt du serveur remote masque l'URL

</details>

<details>
<summary><code>e2e/station-server.spec.ts</code> — 2 tests</summary>

- --server : compte initial, changement forcé, arrivée sur l’application
- rendu PDF réel : export\_results depuis le serveur --server (ADR-0060, chemin printToPDF)

</details>

<details>
<summary><code>e2e/tableau.spec.ts</code> — 3 tests</summary>

- **Tableau (élimination directe)**
  - l'onglet Tableau est accessible depuis une compétition
  - ouvrir le tableau affiche le bracket ou un état vide
  - les contrôles de zoom du bracket fonctionnent si un tableau existe

</details>

<details>
<summary><code>e2e/visual.spec.ts</code> — 3 tests</summary>

- **Visual regression**
  - accueil (${scheme})
  - nouvelle compétition (${scheme})
  - accueil sans débordement horizontal (${size.name})

</details>

### `src/remote/`

<details>
<summary><code>src/remote/a11yPages.test.ts</code> — 5 tests</summary>

- **axe sur les pages distantes (#1537)**
  - ${page}.html : aucune violation
- **repères et annonces des pages distantes (#1537)**
  - kiosk : la navigation porte un nom accessible traduit
  - referee : chaque tireur est une région nommée
  - les scores de référence, arène et public sont annoncés (aria-live)
  - clé kiosk.menu\_label présente dans toutes les langues

</details>

<details>
<summary><code>src/remote/announcedPages.test.ts</code> — 4 tests</summary>

- **ligne « annoncée » de la piste**
  - %s : ligne masquée, puis bloc annoncé, puis masquée _(each)_
  - les trois écrans appliquent la ligne à chaque mise à jour d’arène
- **page du tireur : poule annoncée**
  - emplacement masqué, script partagé, rendu par le libellé commun
- **tableau de bord : plus de fin estimée**
  - ni cadre, ni écoute eta:update, ni libellés de fin estimée

</details>

<details>
<summary><code>src/remote/arenaSlotClient.test.ts</code> — 3 tests</summary>

- **claimArenaSlot (/common.js)**
  - envoie la clé de l'onglet (distincte entre onglets) et la sous-piste courante
  - deux onglets du même navigateur : deux clés différentes
  - refus, erreur réseau ou réponse invalide : piste ou sous-piste courante

</details>

<details>
<summary><code>src/remote/bpSocket.test.ts</code> — 3 tests</summary>

- **bpSocket (/common.js)**
  - applique la politique de reconnexion commune
  - permet de surcharger ou compléter les options sans modifier les défauts
  - aucune page distante ne reconstruit ces options à la main

</details>

<details>
<summary><code>src/remote/checkinCard.test.ts</code> — 2 tests</summary>

- **checkin.html : pointage par carte**
  - QR lu par la caméra : seul le code est envoyé, une fois ; l’onglet Arbitres coupe la caméra
  - QR étranger : rien n’est envoyé

</details>

<details>
<summary><code>src/remote/dialogsA11y.test.ts</code> — 2 tests</summary>

- **dialogues des pages distantes (#1537)**
  - ${page} : chaque role=dialog est modal et nommé
  - referee.html : 5 dialogues statiques (fin de match, carton noir, raison, poule, signature)

</details>

<details>
<summary><code>src/remote/displayMode.test.ts</code> — 4 tests</summary>

- **mode display (#1303)**
  - %s?display=1 : aucun contrôle visible _(each)_
  - %s sans paramètre : contrôles inchangés _(each)_
  - display=10 ou display=0 n’active pas le mode
  - routes des écrans publics : GET uniquement

</details>

<details>
<summary><code>src/remote/displayScale.test.ts</code> — 9 tests</summary>

- **échelle typographique fluide (#1540)**
  - tokens.css définit les tailles en clamp()
  - overlay-config : aucune taille de police en px
  - overlay-config : colonne latérale fluide
- **mode contraste projecteur (#1540)**
  - ?contrast=1 active la classe et mémorise
  - stockage indisponible : le paramètre reste appliqué
  - tokens.css : .theme-contrast sans couleur en dur
- **mode daltonien des pages distantes (#2472)**
  - ?cb=1 active (html et body) et mémorise ; sans paramètre, relu ; ?cb=0 retire
  - bouton de la tablette : état imposé et mémorisé, même avec ?cb=1 dans l’adresse
  - stockage indisponible : le paramètre reste appliqué

</details>

<details>
<summary><code>src/remote/embeddedFonts.test.ts</code> — 5 tests</summary>

- **Inter embarquée (#1153)**
  - %s : woff2 valides + licence OFL _(each)_
  - @font-face locaux, font-display: swap
  - aucun hôte Google Fonts dans les sources, pages et CSP
  - pages kiosque/dashboard : préchargement local
  - service worker met les polices en précache

</details>

<details>
<summary><code>src/remote/errorCodes.test.ts</code> — 3 tests</summary>

- **codes d’erreur du serveur distant (#1159)**
  - des codes sont bien émis
  - chaque code est traduit (%s) _(each)_
  - errorText : traduction paramétrée, texte brut, repli

</details>

<details>
<summary><code>src/remote/focusRing.test.ts</code> — 3 tests</summary>

- **focus visible global des pages distantes (#1537)**
  - tokens.css définit :focus-visible 2 px / décalage 2 px et forced-colors
  - chaque page distante charge tokens.css
  - styles.css ne supprime pas le focus sans repli visible

</details>

<details>
<summary><code>src/remote/inlineStyles.test.ts</code> — 1 test</summary>

- **styles inline des pages distantes (#1600)**
  - ${page} : au plus ${max} attribut(s) style

</details>

<details>
<summary><code>src/remote/journeePortal.test.ts</code> — 3 tests</summary>

- **portail de la journée**
  - chaque épreuve : lien vers ses résultats et avancement ; titre en texte
  - résultats : retour au portail, recherche par nom sans accent
  - résultats ouverts hors de la journée : pas de retour

</details>

<details>
<summary><code>src/remote/js/announced.test.ts</code> — 10 tests</summary>

- **formatTime**
  - HH:MM locale, tronquée à la minute (pas d’arrondi), sans « ≈ »
  - instant illisible : chaîne vide
- **arenaText : bloc annoncé de la piste**
  - poule, tableau de N, finale
  - rien sans bloc
- **fencerPoolText : poule du tireur**
  - une piste, plusieurs pistes, aucune
- **fencerScheduleLine : ligne de la page du tireur (docs/adr/0079 §9)**
  - poule annoncée tant qu’un match de poule reste à jouer
  - poules jouées, sans version ou sans données : rien
- **kioskRows : panneau du kiosque**
  - poules, tours du plus grand à la finale, fin, version
  - null sans horaire ; pas de fin si l’épreuve est absente de la version
- **applyArena : \[data-announced\]**
  - affiche le bloc, le masque sans bloc, ignore un événement sans \`announced\`

</details>

<details>
<summary><code>src/remote/js/arenaClient.test.ts</code> — 8 tests</summary>

- **arenaClient.js**
  - getOrCreateScreenId : créé une fois puis réutilisé
  - dispatchServerCommand : refresh / navigate / ping
  - identify : libellé commande \> mémorisé \> identifiant ; durée 5 s par défaut
  - message : texte requis
  - initialArenaUpdate : seulement avec un match et un tireur A
  - isOlympicSession
  - arena.html charge le module
- **commande swap**
  - transmet l’inversion de cet écran

</details>

<details>
<summary><code>src/remote/js/arenaDisplay.test.ts</code> — 10 tests</summary>

- **arenaDisplay.js ArenaDisplay**
  - déduit la piste de l URL et affiche son numéro
  - rejoint l arène et s enregistre à la connexion
  - applique les opérations du plan de mise à jour
  - salve : animée par défaut, pas quand le poste l’a désactivée (/api/session)
  - signale la déconnexion
  - bandeau Repos (#2000) : masqué hors repos, visible en état P
  - bandeau Repos (#2000) : les règles CSS sont dans arena.html (pas styles.css, non chargée)
  - arena.html ne contient plus de script inline
- **ArenaDisplay : combat interrompu (docs/adr/0105)**
  - bandeau affiché puis masqué selon \`interrupted\`
- **inversion de cet écran seul, demandée par le poste**
  - change les scores affichés de côté, même après un nouveau rendu

</details>

<details>
<summary><code>src/remote/js/arenaDisplayUtils.test.ts</code> — 7 tests</summary>

- **arenaDisplayUtils.js**
  - bannière : texte seul, jamais interprété comme HTML
  - id d’arène depuis le chemin
  - thèmes valides, repli sur dark, mémorisation
  - thème personnalisé : variables et overlay, nettoyé au retour
  - arena.html charge le module avant le script de page
  - applyScreenTheme : variables sur :root puis retrait (#1600)
  - public, pool et referee partagent applyScreenTheme (plus de copie inline)

</details>

<details>
<summary><code>src/remote/js/arenaOverlays.test.ts</code> — 7 tests</summary>

- **arenaOverlays.js**
  - cardAnnouncement : carton simple
  - cardAnnouncement : revalorisation, type inconnu -\> NOIR / classe jaune
  - exitAnnouncement
  - coinFlipPlan : vainqueur A = vert 3600, B = rouge 3780, noms par défaut
  - showRemoteMessage : texte seul (pas de HTML interprété), masqué après la durée
  - showIdentifyOverlay : étiquette échappée, masqué après 5 s par défaut
  - arena.html charge le module

</details>

<details>
<summary><code>src/remote/js/arenaPanels.test.ts</code> — 9 tests</summary>

- **arenaPanels.js**
  - photoSrc : préfixe ajouté seulement si absent
  - setPhoto : photo ou icône
  - visibilityPlan(%s, photos=%s, cur=%s, next=%s) -\> %s _(each)_
  - applyVisibility : pose les classes
  - updatePhotoIntro : inversion et noms par défaut
  - updateNextMatchPanel : arbitre affiché seulement si la fonction est active
  - idlePreview : en « ready », match chargé et ses côtés, pas le match suivant figé
  - updateIdleNextMatchDisplay : aperçu ou numéro d’arène
  - arena.html charge le module

</details>

<details>
<summary><code>src/remote/js/arenaRender.test.ts</code> — 10 tests</summary>

- **arenaRender.js**
  - updateStatusBadge : libellé + classe, statut inconnu = badge vide
  - scoreValue : nombre, objet, nul
  - updateMatchDisplay : sans inversion B à gauche ; avec, A à gauche
  - cardsHtml : valeurs inconnues ignorées, lettres, échappement
  - cardsHtml : jaune P d’avant le 2026-12-09 encore affiché (ADR-0028 § 5 bis)
  - updateCardsDisplay : inversion échange les côtés
  - timerClasses : statut + alerte
  - updateTimerDisplay : délègue le rendu puis pose les classes
  - suddenDeathFlags + bannières
  - arena.html charge le module

</details>

<details>
<summary><code>src/remote/js/arenaScreen.test.ts</code> — 5 tests</summary>

- **arenaScreen.js**
  - pulseScore : classe seulement si le score change
  - watchScores : un changement de texte déclenche la classe
  - touche B : écran noir, toute touche le quitte
  - touche B ignorée dans un champ de saisie
  - arena.html charge le module et la feuille n'a pas de couleur en dur

</details>

<details>
<summary><code>src/remote/js/arenaUpdate.test.ts</code> — 11 tests</summary>

- **arenaUpdate.js planArenaUpdate**
  - gaucher (#1439) : A rouge à gauche, scores placés en conséquence
  - salve : animation si le compteur du même combat monte, pour le bon tireur
  - message vide : bannières et visibilité seulement
  - thème : appliqué si changé, ou personnalisé modifié
  - tireur prioritaire : cadre effacé si le nouveau match ne le contient pas
  - scores : respectent l’inversion, y compris celle du même message
  - photos : intro seulement en statut ready avec photos
  - statut finished : masque l’animation pile ou face
  - prochain match : affichage d’attente selon le statut résultant
  - mort subite : démarrage annule l’attente d’overtime
  - arena.html charge le module et délègue

</details>

<details>
<summary><code>src/remote/js/artisticScreen.test.ts</code> — 16 tests</summary>

- **écran de projecteur**
  - une seule source, la route publique, relue toutes les 5 s, même après des échecs
  - page chargée par le serveur, textes et cadence partagés
  - aucun socket, aucune commande, aucun HTML interprété
  - en haut la prestation en cours, sa catégorie, et la suivante
  - en bas le classement publié, par pages de 10 lignes, 8 s chacune
  - dix lignes : une seule page
  - état de la connexion : celui de la dernière réponse ; l’affichage reste
  - titres et noms posés en texte
  - épreuve inconnue ou sportive : message, sans donnée
- **dernière note**
  - prend la place de la prestation en cours, avec la note maximale
  - sans note maximale : la note seule
  - provisoire : la mention, sans chiffre ni rang
  - nouvelle note : animée une seule fois
  - premier chargement : pas d’animation, même après des échecs
  - jamais sous prefers-reduced-motion
- **libellés**
  - results.artistic\_\* présents dans les dix langues

</details>

<details>
<summary><code>src/remote/js/icons.test.ts</code> — 10 tests</summary>

- **icons.js**
  - rend un SVG décoratif, taille 1em, couleur héritée
  - icônes pleines : fill = currentColor
  - nom inconnu ou hostile : chaîne vide, aucun HTML injecté
  - classe additionnelle échappée
  - hydrate remplit \[data-icon\] et reste idempotent
  - rank : médaille pour 1-3, texte au-delà
  - card : pastille colorée par type, texte échappé si inconnu
  - expose des noms sans doublon
- **pages distantes**
  - %s charge /js/icons.js dès qu’elle utilise une icône _(each)_
- **noms d’icônes utilisés**
  - chaque data-icon / bpIcon / icon: référence une icône du jeu

</details>

<details>
<summary><code>src/remote/js/kioskAnnounced.test.ts</code> — 5 tests</summary>

- **kioskAnnounced.js**
  - affiche poules, finale, fin et version de la dernière version publiée
  - masqué sans version publiée, sur horaire vide ou sur erreur réseau
  - les données du serveur ne passent jamais par innerHTML (textContent seulement)
- **kiosque : plus de fin estimée (docs/adr/0079 §9)**
  - ni bandeau, ni option, ni script, ni route de fin estimée
  - panneau « Horaire annoncé » chargé au démarrage, relu aux événements de données

</details>

<details>
<summary><code>src/remote/js/kioskApp.test.ts</code> — 2 tests</summary>

- **kioskApp.js dans kiosk.html**
  - kiosk.html ne contient plus de script inline
  - s exécute sans erreur et branche les événements socket

</details>

<details>
<summary><code>src/remote/js/kioskArenas.test.ts</code> — 11 tests</summary>

- **kioskArenas.js scores**
  - detectScoreChanges : changement, slash à +3, rien sans historique
  - detectScoreChanges : scores non numériques, piste sans match ou sans id
  - snapshotScores : null sans match, pistes sans id ignorées
- **kioskArenas.js gabarit**
  - piste libre : en attente, aucun match
  - entraînement : piste non tenue dans le lobby marquée « Libre » (#1500)
  - match en cours : B rouge à gauche, A vert à droite
  - inversion : permutation des côtés et des couleurs
  - gaucher A contre droitier (#1439) : A rouge à gauche
  - assigné (pas en cours) et score absent
  - XSS : noms, clubs et identifiants échappés
  - kiosk.html charge le module et délègue

</details>

<details>
<summary><code>src/remote/js/kioskBracketRender.test.ts</code> — 7 tests</summary>

- **kioskBracketRender.js**
  - bracketBadge : joués / total, byes exclus
  - géométrie : taille naturelle, centres des matchs, colonnes
  - réduction à la hauteur disponible
  - gabarit : cartes, vainqueur, score, arène, connecteurs, bandeau finale
  - petite finale : pas de connecteur vers ou depuis le round 3
  - XSS : noms et arène échappés, byes ignorés
  - kiosk.html charge le module et délègue

</details>

<details>
<summary><code>src/remote/js/kioskBracketUtils.test.ts</code> — 9 tests</summary>

- **kioskBracketUtils.js**
  - buildOverallRanking agrège les poules et trie victoires \> indice \> touches
  - buildOverallRanking sans id : clé nom\_prénom
  - sortBySeed ordonne selon le classement, inconnus en dernier
  - getBracketRoundOrder : décroissant, petite finale en dernier
  - getBracketDims : paliers de taille
  - isFocusMode : forcé, interdit, auto selon le seuil
  - buildCinemaFrames : ensemble puis plan par tour en cours, scan si trop haut
  - buildCinemaFrames : aucun tour en cours -\> toutes les colonnes
  - kiosk.html charge le module et ne redéfinit plus ces calculs

</details>

<details>
<summary><code>src/remote/js/kioskConfig.test.ts</code> — 7 tests</summary>

- **kioskConfig.js**
  - rotation : défaut 15, minimum 3, valeur sauvegardée
  - mode du tableau : valeurs connues seulement, sinon auto
  - vues : aller-retour, JSON invalide ou absent -\> null
  - parseTargetTime
  - secondsUntil : même jour, lendemain si passée
  - formatCountdown
  - kiosk.html charge le module

</details>

<details>
<summary><code>src/remote/js/kioskData.test.ts</code> — 8 tests</summary>

- **kioskData.js vues**
  - viewDefault : final désactivé par défaut, les autres activés
  - resolveViewChecks : local prioritaire, sinon serveur, sinon null
- **kioskData.js loadKioskData**
  - sans session : false, aucun autre appel
  - compétition : poules, classement général fourni ou null, arènes, suivants
  - classement général fourni par le serveur transmis
  - entraînement : historique au lieu des poules
  - erreur réseau propagée (reprise gérée par l’appelant)
  - kiosk.html charge le module et délègue

</details>

<details>
<summary><code>src/remote/js/kioskLists.test.ts</code> — 11 tests</summary>

- **kioskLists.js computeFinalRanking**
  - finalResults de l’application prioritaires, triés par place
  - exclu (rang null, docs/adr/0043 amendée) : en bas, affiché « - »
  - non terminé : pas de tableau ou finale sans vainqueur
  - finale + petite finale + perdants des tours précédents
  - sans petite finale : perdants de demi-finale classés 3e et 4e par tête de série
  - byes ignorés dans les tours principaux
- **kioskLists.js HTML**
  - rankLabel : texte du rang (la médaille SVG vient de /js/icons.js)
  - finalTableHtml : ligne de tête et échappement
  - notDoneHtml
  - suivantsHtml : vide, regroupement par poule, en cours, initiales, échappement
  - kiosk.html charge le module

</details>

<details>
<summary><code>src/remote/js/kioskRender.test.ts</code> — 7 tests</summary>

- **kioskRender.js**
  - isPoolComplete : indicateur serveur prioritaire, sinon matchs joués
  - poolsHtml : message vide, sinon cartes avec rangs et statut
  - poolsHtml : tout est échappé (XSS)
  - rankingRowsHtml : attente, puis lignes avec indice signé
  - formatBoutDuration
  - trainingRowsHtml : vide, sinon ligne avec heure formatée et échappement
  - kiosk.html charge le module

</details>

<details>
<summary><code>src/remote/js/kioskTiming.test.ts</code> — 6 tests</summary>

- **kioskTiming.js**
  - retryDelay : exponentiel plafonné à 30 s, jitter ±25 %
  - nextView : circulaire, première vue si inconnue
  - progressPct : plafonné à 100
  - createAutoScroller : délai 2 s, défilement 20 s, retour début après 3 s
  - createAutoScroller : rien à défiler -\> pas de nouvelle image
  - kiosk.html charge le module et n’a plus la logique inline

</details>

<details>
<summary><code>src/remote/js/priorityDraw.test.ts</code> — 6 tests</summary>

- **priorityDraw.js : cohérence public/arène/arbitre (#1442)**
  - sideOf / isOtherMatch se basent sur les ids
  - fromEvent : winnerId prime sur le côté diffusé
  - refreshFrame : repeint le côté du prioritaire, sauf pendant l animation
- **priorityDraw.js**
  - ralentit puis totalise ~3 s
  - alterne puis se fixe sur le tiré (%s) _(each)_
  - arbitre : tirage sans vainqueur, chrono remis à 1:00 prêt à lancer

</details>

<details>
<summary><code>src/remote/js/priorityFrame.test.ts</code> — 3 tests</summary>

- **cadre doré du prioritaire (#1442)**
  - correspondance côté logique vers panneau affiché
  - le cadre est sur le panneau qui affiche le nom du prioritaire
  - le cadre survit au recalcul des classes (updateMatchDisplay)

</details>

<details>
<summary><code>src/remote/js/publicDisplay.test.ts</code> — 7 tests</summary>

- **publicDisplay.js PublicDisplay**
  - déduit la piste de l URL
  - rejoint l arène en rôle public et s enregistre
  - affiche les scores selon l inversion locale
  - suit le statut et la sélection de l arbitre
  - signale la déconnexion
  - public.html ne contient plus de script inline
- **inversion de cet écran seul, demandée par le poste**
  - change les scores de côté et les rétablit

</details>

<details>
<summary><code>src/remote/js/refereeApp.test.ts</code> — 44 tests</summary>

- **refereeApp.js dans referee.html**
  - referee.html ne contient plus de script inline
  - s exécute sans erreur et branche les événements socket
- **chrono conservé après rafraîchissement (#1717)**
  - pendant le match : le chrono diffusé est mémorisé en localStorage
  - hors connexion : les ticks ne sont pas mis en tampon, l’arrêt oui (#2932)
  - reprise du même match en cours : temps restauré, chrono à l arrêt, arène remise en cours
  - match non commencé ou autre match : durée initiale, sauvegarde effacée
  - retour à la liste (fin de match) : sauvegarde du chrono effacée
- **armes olympiques : point au clic sur la case score (#1713)**
  - le +1 est masqué et un clic sur la case score ajoute 1 point, chrono arrêté
- **tournoi des rapières : même vue arbitre que les armes olympiques (#1808)**
  - arme C sans barème (pool/de vides) : +1/+3/+5 masqués, point au clic sur la case score
  - arme C avec barème de formule : boutons de zones conservés
- **appareil de piste maître (#1829) : chrono du serveur et cartons verrouillés**
  - reprise après redémarrage sans chrono local : temps du serveur, chrono à l’arrêt
  - chrono local prioritaire sur celui du serveur
  - maître en ligne : ajout de carton bloqué (classique, P, noir), rien n’est envoyé
  - carton enregistré : la tablette ne le retire plus (ADR-0104), rien n’est envoyé
  - carton donné : envoyé au moment du carton, type sans motif (ADR-0104)
  - match choisi : la tablette demande les fautes déjà enregistrées (ADR-0104)
  - carton P au tableau : un card\_given par côté (ADR-0104 § 5)
  - « Annuler » après un carton enregistré : ni carton retiré ni score rendu (ADR-0104)
  - non-combativité au tableau : rouge P (+1 chacun), puis noir P (t.124 d’août 2026, ADR-0028 § 5 bis)
  - poule individuelle : pas de carton P, bouton masqué (t.124.1 : élimination directe seulement)
  - hors escrime olympique (arme à la carte) : pas de carton P, bouton masqué, même au tableau
  - correction d’un carton (ADR-0104 § 8) : demandée au serveur, retirée avec ses points
  - pas de carton P à 14:14 : score limite reçu du serveur (t.124.3, #2214)
  - noir P à égalité : rang du tableau en cours reçu du serveur (FFE dès M15, #2214)
  - carton noir refusé par le serveur (409, appareil maître devenu en ligne) : le combat continue
  - Sabre Laser : noir après appel du DT seulement (#2209)
  - appareil hors ligne : ajout de carton de nouveau permis
- **inversion rouge/vert synchronisée avec le poste (#2908)**
  - toggleSwap émet arena\_control toggle\_swap avec la valeur explicite
  - handleArenaUpdate reflète swapped et met à jour le bouton et les cases
- **Sabre Laser : cartons chrono en marche et mort subite au carton (#2254)**
  - Laser, chrono en marche : boutons actifs, carton jaune enregistré (+3 adverse)
  - olympique, chrono en marche : boutons grisés, carton refusé (#1826)
  - Laser : un carton qui porte les deux tireurs à 10 déclenche la mort subite challenger
  - Laser : un carton qui porte un tireur au-delà de 15 ouvre la fin de match
  - Laser : un carton sous la limite ne termine pas le match
- **cartons avant le départ du chrono (#2300)**
  - épée : carton rouge avant le chrono, touche adverse comptée, chrono arrêté
  - « Démarrer » lance ensuite le chrono sans effacer la touche de pénalité
  - Sabre Laser : carton jaune avant le chrono, +3 adverse
- **zones du corps (ADR-0055, ADR-0058) : le clic passe par le vrai addScore**
  - addScore rend vrai si la touche est prise, faux si elle est refusée
  - tête → +5, bras → +3, manche → +1 ; la zone part avec la touche
  - barème du combat : le palier de la zone donne les points du barème
  - six boutons par tireur, dans l’ordre bras, jambe, main, manche, tronc, tête
  - touche refusée (combat non commencé, appareil maître) : ni point ni zone
- **inversion de cette tablette seule, demandée par le poste**
  - setScreenSwapped inverse la vue sans toucher à la piste
- **contre-attaque « CA » en mort subite (Sabre Laser)**
  - appui court sur CA : +1 à 10-10, alors que le bouton +1 reste refusé

</details>

<details>
<summary><code>src/remote/js/refereeBodyZones.test.ts</code> — 8 tests</summary>

- **refereeBodyZones.js**
  - boutons de la tablette = zones saisies du domaine, même zone de touche
  - points = bodyZoneSlot du domaine, pour chaque code et chaque mode
  - main et manche → +1, bras et jambe → +3, tronc et tête → +5
  - la zone est comptée et envoyée à l’arène avec la touche
  - touche refusée par addScore : ni zone ni envoi
  - olympique sans barème : toute zone vaut 1
  - code inconnu ou retiré (avant-bras) : rien
  - manche du sabre : refusée et masquée en épée, fleuret, sabre ; gardée au Sabre Laser (#2559)

</details>

<details>
<summary><code>src/remote/js/refereeCards.test.ts</code> — 19 tests</summary>

- **refereeCards.js cartons**
  - modernYellowOrRed : rouge si déjà jaune ou rouge
  - cardFromGroup : classique (historique) et moderne
  - cardEffect : classique +3 / +5, blanc, 2e blanc -\> jaune
  - cardEffect : moderne, jaune sans point, rouge +1
  - cardVibration
- **refereeCards.js passivité**
  - nextPassivityCard : rouge, noir, puis plus rien (FIE t.124 d’août 2026, ADR-0028 § 5 bis)
  - nextPassivityCard : même suite que les relais par équipes du domaine
  - passivityWinner : score, puis classement initial, puis tirage
  - passivityWinner : parité avec le module partagé (matchEndValidation.ts, #1829)
  - blackCardAwaitsDtCall : parité avec le domaine (#2209)
  - passivityCardAllowed : pas de carton P à 14:14, parité avec le domaine (#2214)
  - cardFromGroup olympique : parité avec determineCardType (domain/penalties/cards.ts, #2207)
  - Sabre Laser : carton par groupe, parité tablette / domaine (#2209)
  - Sabre Laser : points des cartons, parité tablette / domaine (provisoire, #2208)
  - motifs olympiques de la tablette = motifs FIE du domaine, mêmes groupes (t.163, #2207)
  - referee.html charge le module et délègue
- **penaltyReachesLimit : points de pénalité au score limite**
  - carton qui porte un tireur à 15 ou au-delà : vrai
  - sous la limite ou déjà au-delà : faux
  - limite inconnue : 15 au Sabre Laser, rien ailleurs ; illimitée : faux

</details>

<details>
<summary><code>src/remote/js/refereeClubCards.test.ts</code> — 12 tests</summary>

- **refereeClubCards (#1872)**
  - lit le QR de la carte ou le code en clair
  - piste de l’URL
  - messages d’erreur du serveur
  - hors Mode Club : rien n’est installé
  - séance reliée : bouton « Cartes » à côté de Retour
  - combat déjà sur la piste : vue arbitre directe, cartes via l’en-tête
  - caméra utilisable : contexte sécurisé + getUserMedia
  - piste sans combat : lecture des cartes à l’ouverture
  - liste des présents : tireur déjà choisi exclu, aucun présent → pas de liste
  - champs envoyés : code lu ou tireur de la liste
  - motif de la caméra indisponible
  - caméra arrière absente : second essai avec n’importe quelle caméra

</details>

<details>
<summary><code>src/remote/js/refereeControls.test.ts</code> — 13 tests</summary>

- **refereeControls.js controlButtonsState**
  - tirage du prioritaire : tout verrouillé
  - attente du temps supplémentaire : libellé avec la durée, pas de bouton repos
  - tirage au sort : seulement à égalité
  - match non commencé : désactivé sans match
  - en cours : pause / reprise, terminer actif
  - terminé : démarrer désactivé
- **refereeControls.js chrono et repos**
  - timerClasses
  - scoreButtonsLocked
  - cardButtonsLocked : chrono en marche, escrime olympique (#1826)
  - cardButtonsLocked : Sabre Laser, cartons chrono en marche (#2254)
  - cardButtonsLocked : actifs avant le départ du chrono (#1936)
  - canStartRest : toutes les conditions requises
  - referee.html charge le module et délègue

</details>

<details>
<summary><code>src/remote/js/refereeDemoMirror.test.ts</code> — 3 tests</summary>

- **tablette arbitre miroir (démo autonome)**
  - ouvre seule le match de la piste puis suit le démarrage et les scores
  - piste libérée : retour à la liste
  - hors démo, les méthodes d’origine sont appelées

</details>

<details>
<summary><code>src/remote/js/refereeFaults.test.ts</code> — 5 tests</summary>

- **refereeFaults.js**
  - chaque groupe a une clé de libellé et des fautes avec key + fr
  - clés de faute uniques et groupes olympiques 1-3 (numérotation FIE, #2207)
  - cartons de passivité vs standard
  - lastIndexWhere
  - referee.html charge le module et ne redéfinit plus les constantes

</details>

<details>
<summary><code>src/remote/js/refereeFeedback.test.ts</code> — 11 tests</summary>

- **son optionnel**
  - désactivé par défaut, bascule mémorisée, stockage cassé toléré
  - beep : false sans WebAudio, true avec
  - le bouton #btn-sound reflète l état (aria-pressed)
- **« Annuler la touche » retiré (#1808)**
  - afterScore ne crée plus de bouton temporaire (doublon du bouton Annuler)
- **menu d options sur téléphone (#1808)**
  - ouvre/ferme le menu, ferme au clic extérieur et sur Échap
  - sans les éléments : aucun effet
  - referee.html : options regroupées, menu visible uniquement sur téléphone
- **referee.html (#1539)**
  - +1/+3/+5 ont un aria-label traduit (deux côtés)
  - charge le module sans script inline et branche afterScore
  - portrait et paysage : cibles tactiles \>= 44 px dans les deux orientations
  - clés i18n présentes dans les dix langues

</details>

<details>
<summary><code>src/remote/js/refereeIncident.test.ts</code> — 11 tests</summary>

- **refereeIncident.js isConventionalWeapon**
  - épée, fleuret et sabre conventionnels seulement
- **refereeIncident.js chronoFromParts**
  - accepte une valeur dans la période
  - accepte 00:00 et la durée maximale exacte
  - refuse un temps supérieur à la période
  - refuse les valeurs hors bornes ou non entières
  - centièmes absents : 0
- **refereeIncident.js csToParts**
  - découpe les centièmes et aller-retour avec chronoFromParts
  - borne à 0 pour une valeur négative
- **refereeIncident.js incidentDetail**
  - motifs d interruption : le motif seul
  - abandon : tireur A ou B obligatoire
  - motif inconnu refusé

</details>

<details>
<summary><code>src/remote/js/refereeIncidentUi.test.ts</code> — 3 tests</summary>

- **tablette : interruption rétablie puis levée (ADR-0105)**
  - motif reçu du serveur : bandeau rétabli, chrono à l’arrêt ; reprise envoyée
  - autre combat ouvert : suspension abandonnée
- **tablette : forfait, tireur choisi = tireur sortant (#2939)**
  - A à gauche : %s, bouton %s → %s _(each)_

</details>

<details>
<summary><code>src/remote/js/refereeLaserSettings.test.ts</code> — 4 tests</summary>

- **contre-attaque (bouton CA)**
  - visible seulement en Sabre Laser avec le réglage allumé
- **bouton salve : réglage du poste**
  - reste visible par défaut (absent) et disparaît quand le réglage est éteint
- **crayon de correction retiré**
  - n'expose plus l'ajustement manuel
- **mort subite challenger**
  - sort de la mort subite challenger si un score repasse sous 10

</details>

<details>
<summary><code>src/remote/js/refereeLists.test.ts</code> — 12 tests</summary>

- **refereeLists.js données**
  - pendingMatches : à jouer ou en cours seulement, réponse vide tolérée
  - mergeMatches : ajoute les absents sans doublon
  - filterMatches : nom ou prénom, insensible à la casse, vide = tout
- **refereeLists.js gabarit**
  - liste vide : message de fin et liens signature / journal de l’arène
  - numéro d’arène échappé
  - cartes : noms, clubs, badge selon le statut, id en data-args
  - badge de statut hors du bloc des noms (rogné sinon, #2401)
  - tireur inconnu : « ? » ; XSS échappé (noms, clubs, id)
  - referee.html charge le module et délègue
- **signature des poules après lancement du tableau (#2956)**
  - lien tant que le tableau n’est pas lancé
  - grisée et non cliquable ensuite
- **écran « poule terminée » (#2956)**
  - affiché puis masqué, état du tableau relu à l’affichage

</details>

<details>
<summary><code>src/remote/js/refereeLobby.test.ts</code> — 17 tests</summary>

- **refereeLobby.js**
  - arenaFromPath : /areneN/arbitre et /arenaN
  - clientId : généré puis conservé dans le stockage
  - clientId : stockage indisponible toléré
  - createIdleTracker : expire après 3 minutes, l'activité repousse
  - createIdleTracker : chrono en cours = actif (jamais d'expiration)
  - install : hors entraînement, rien (pas de claim, pas de bouton)
  - install : miroir de démo (?demo=1) ignoré
  - install : piste occupée (409) → redirection vers le lobby
- **refereeLobby.js : piste reprise par une autre tablette**
  - install : la vérification périodique renvoie au lobby (?taken=N) sans RAZ
- **refereeLobby.js : arrivée depuis le lobby → vue arbitre du match (#1500)**
  - fromLobby : ?lobby=1 uniquement
  - pickMatch : en cours prioritaire, sinon premier à jouer, sinon null
  - autoOpen : ouvre le match une fois la liste chargée et retire ?lobby=1
  - autoOpen : match déjà ouvert ou liste vide → rien
  - autoOpen : liste jamais chargée → abandon après les essais
- **refereeLobby.js : bouton Lobby (#1808)**
  - remplace « Retour » (masqué) avec le même style
- **referee.html et trainingLobby.html (#1500)**
  - referee.html charge le module et lance install
  - page lobby : pistes via l’API, lien vers l’arbitrage, i18n et common.js

</details>

<details>
<summary><code>src/remote/js/refereeLobbyFinish.test.ts</code> — 3 tests</summary>

- **retour lobby après match (#1826)**
  - onMatchFinished hors entraînement : sans effet, ne lève pas
  - refereeApp.js appelle le hook dans les deux chemins de fin de match
  - la remise à zéro de piste (scores et chrono) est envoyée à l’arène

</details>

<details>
<summary><code>src/remote/js/refereePrevBreak.test.ts</code> — 15 tests</summary>

- **prevFeedback**
  - succès : notification normale
  - refus : un message par motif, erreur par défaut
- **sabreBreakPlan**
  - démarre sur la tablette pendant un match en cours
  - laisse la pause à l’appareil maître
  - ignore sans match, hors match en cours ou pendant un repos
- **install sur la tablette**
  - requestPrevMatch émet arena\_control prev
  - onPrevResult affiche le refus en erreur
  - pause sabre : chrono arrêté, repos de 60 s lancé, chrono restauré à la fin du repos
  - pause sabre avec appareil maître : annonce seulement
  - un repos classique (sans pause sabre) garde son comportement
- **bouton « Match précédent » : mode développeur (#2378)**
  - masqué par défaut, visible seulement si developerMode est allumé
  - applySession pose la classe dev-on sur le bouton selon /api/session
  - la feuille de style le masque hors mode développeur
  - le bouton reste dans la page, et le chargement de session applique le réglage
- **câblage de la page**
  - bouton, script, écouteurs et cache hors-ligne

</details>

<details>
<summary><code>src/remote/js/refereeSalve.test.ts</code> — 10 tests</summary>

- **refereeSalve.js**
  - Salve se place juste avant le bouton « CA » de la rangée des cartons
  - Salve ouvre la salve : « Fin de salve » clignote, rien n’est compté ni envoyé
  - B, A, C, A puis Fin de salve : marque C seulement, compte la salve, anime les 4 zones
  - A puis B puis C : marque C ; les touches de l’adversaire restent normales
  - CA seule dans la salve : marquée comme contre-attaque (passe en mort subite)
  - salve vide : annulée, rien n’est compté
  - inversion : le bouton de droite compte pour A et anime à droite
  - combat changé ou terminé : la salve ouverte est abandonnée
  - combat non commencé : ni salve, ni animation
  - animation désactivée (réglage du poste) : salve comptée et envoyée, sans animation

</details>

<details>
<summary><code>src/remote/js/refereeScoreInput.test.ts</code> — 4 tests</summary>

- **setup : contrôles construits**
  - crée un bouton CA par tireur, sans crayon ni modale de correction
  - est idempotent : un second setup ne duplique rien
- **pas de bouton « V » (#2937)**
  - escrime olympique avec score limite : aucun bouton de victoire
- **contre-attaque « CA »**
  - visible seulement si le réglage du poste est allumé (applySession)

</details>

<details>
<summary><code>src/remote/js/refereeScoring.test.ts</code> — 14 tests</summary>

- **refereeScoring.js zones**
  - activeCustomZones : standard, pool/tableau, zones tronquées à 3
  - slotPoints et zoneLetter : standard puis personnalisé
- **refereeScoring.js validateAddScore**
  - cas simples
  - mort subite challenger : +5 ou contre-attaque « CA »
  - entraînement : zones autorisées
  - vibrationMs
- **refereeScoring.js mort subite challenger**
  - shouldTriggerChallenger
  - challengerExit : sous 10 -\> retour supplémentaire ou fin de mort subite
  - referee.html charge le module et délègue
- **salve (Sabre Laser)**
  - bouton visible en Sabre Laser : entraînement, ou compétition sur réglage
  - salve refusée sans combat, avant départ et après fin
  - même règle que le domaine en compétition, réglage allumé ou éteint
  - arène équipe : pas de salve (amendement docs/adr/0056)
  - même règle que le domaine (docs/adr/0056, shared/domain/arena/salves)

</details>

<details>
<summary><code>src/remote/js/refereeSeat.test.ts</code> — 6 tests</summary>

- **inactivité de la tablette (#2921)**
  - expire après 5 minutes sans action ; action ou chrono en marche relancent
- **jonction de la piste (ADR-0101)**
  - arbitre : annonce son appareil
  - démo : spectatrice, sans verrou d’inactivité
  - entraînement : pas de déconnexion pour inactivité
  - refus : voile avec un bouton qui recharge la page
- **déconnexion d’elle-même (ADR-0101)**
  - après 5 minutes sans action : socket coupé et voile

</details>

<details>
<summary><code>src/remote/js/refereeTimer.test.ts</code> — 18 tests</summary>

- **refereeTimer.js timerTick**
  - même dixième : ni affichage complet ni diffusion
  - changement de seconde : diffusion et annonce
  - sous 10 s : diffusion à chaque dixième, sans annonce
  - au-dessus de 10 s : dixième seul ne diffuse pas
  - fin : plancher à 0, finished
- **refereeTimer.js timeUpAction**
  - repos terminé
  - égalité en temps normal : attente (classique) ou tirage prioritaire (olympique)
  - égalité en temps supplémentaire : tirage au sort (classique) ou prioritaire (olympique)
  - pas d’égalité ou mort subite désactivée : temps écoulé
  - referee.html charge le module et délègue
- **refereeTimer.js sauvegarde locale du chrono (#1717)**
  - aller-retour : même match restauré tel quel
  - autre match, autre arène ou sauvegarde effacée : rien à restaurer
  - sauvegarde périmée (\> 6 h) ou datée du futur : ignorée
  - valeurs corrompues : ignorées ; type de prolongation inconnu neutralisé
  - stockage indisponible (navigation privée, quota) : toléré
- **score corrigé après 00:00 (#2922)**
  - égalité créée : temps supplémentaire (laser) ou tirage de priorité (olympique)
  - égalité après le temps supplémentaire : tirage au sort
  - égalité défaite : plus d’attente ; chrono non écoulé : rien à revoir

</details>

<details>
<summary><code>src/remote/js/refereeTts.test.ts</code> — 6 tests</summary>

- **refereeTts.js**
  - ttsLangCode : normalisation, br et inconnu -\> fr
  - ttsBcp47 et message d’activation avec repli fr
  - mergeTtsConfig : champs valides seulement, announce fusionné
  - announceKey : paliers
  - announcementFor : phrase, chiffres, repli numérique, palier coupé, rien
  - referee.html charge le module et délègue

</details>

<details>
<summary><code>src/remote/js/refereeUpdate.test.ts</code> — 15 tests</summary>

- **refereeUpdate.js**
  - scoreValue : nombre, objet, absent
  - shouldReloadForRules : seulement règles chargées, différentes et hors match
  - idle : poule terminée, fermé par l’appli, ou simple nettoyage
  - in\_progress : reprise avec scores (nombre ou objet), ignorée si déjà connu
  - in\_progress : chrono sauvegardé par le serveur joint à la reprise (#1829)
  - serverTimerOf : seulement un chrono à l’arrêt et plausible
  - in\_progress : mise à jour du chrono sans score à plat → score du match (#1999)
  - serverTimerOf : décompte de la minute de repos ignoré (#1999)
  - in\_progress : tireurs du match en repli
  - ready : nouveau match, déjà courant, ou match en cours
  - replaceOrPush et markReadyOrPush
  - referee.html charge le module et délègue
- **leftHandedSwap (#1439)**
  - gaucher A contre droitier B, arme olympique : inversion
  - B gaucher, deux gauchers, Laser, sans match : pas d’inversion
  - planDeviceMirror : seulement les mises à jour de l’appareil pour le match ouvert (#1720)

</details>

<details>
<summary><code>src/remote/js/salveAnimation.test.ts</code> — 13 tests</summary>

- **salveAnimation.js**
  - pickSalveZones : zone inférieure vers zone supérieure, jamais l’inverse
  - isValidSalve : A→B, A→C, B→C seulement
  - salveSide : côté du tireur qui salve selon la position de A
  - sideColor : couleur de la boîte du tireur, sinon rouge à gauche
  - bladeTo : la lame atteint chaque zone
  - play : overlay du côté et à la couleur du tireur, deux touches dans l’ordre, retiré
  - play : zones saisies jouées telles quelles, zone la plus haute retenue
  - play : salve A puis B puis C, et salve d’une seule touche
  - play : zones inconnues ignorées ; aucune → salve au hasard valable
  - bestZone et cleanZones
  - play : tireur de gauche, rouge par défaut
  - play : la partie touchée s’allume à la couleur de la zone, à l’instant de la touche
  - play : parties allumées par zone, comme la table des zones du corps (ADR-0058)

</details>

<details>
<summary><code>src/remote/js/timerFormat.test.ts</code> — 9 tests</summary>

- **timerFormat.js**
  - arbitre : dixièmes + centièmes toujours affichés
  - pause : la fraction n'est pas arrondie à la seconde
  - écrans : fraction seulement dans les 10 dernières secondes
  - écrans et tablette affichent la même seconde (#2388) : pas de décalage d'1 s au-dessus de 10 s
  - valeurs invalides ou négatives : 00:00
  - renderTimer : texte + span fraction
  - withTenths : timerSeconds arrondi sup. sur un stockage en centièmes
  - createSmoothTimer : les centièmes s’écoulent entre deux diffusions
  - createSmoothTimer : pas d’animation au-dessus de 10 s

</details>

<details>
<summary><code>src/remote/js/ui.test.ts</code> — 9 tests</summary>

- **ui.js**
  - bouton : variante inconnue -\> primary, libellé échappé
  - badge de statut : classe selon le statut, repli pending, libellé échappé
  - barre de score : parts proportionnelles, 50/50 sans point
  - en-tête, carte, pied de page : titre échappé
  - thème : enregistré \> préférence système ; stockage indisponible toléré
  - init : injecte la feuille une seule fois
  - la feuille des composants ne contient aucune couleur en dur
  - pages simples chargent /js/ui.js avec data-bp-init (#1538)
  - auto-init : data-bp-init applique le thème au chargement

</details>

<details>
<summary><code>src/remote/kioskNoPolling.test.ts</code> — 4 tests</summary>

- **kiosk.html sans polling HTTP (#1152)**
  - aucun setInterval ne déclenche un fetch
  - se resynchronise sur événements, reconnexion, visibilité et retour réseau
  - backoff exponentiel avec jitter sur échec
  - timers d’animation suspendus quand la page est masquée

</details>

<details>
<summary><code>src/remote/matchCode.test.ts</code> — 3 tests</summary>

- **code court du match sur les pages distantes (#2476)**
  - %s : pastille masquée, puis code du match _(each)_
  - match sans code (poule) ou plus de match : masquée ; événement sans match : inchangée
  - %s : emplacement du code de la rencontre _(each)_

</details>

<details>
<summary><code>src/remote/overlayScores.test.ts</code> — 18 tests</summary>

- **overlay.html : position des scores**
  - chaque panneau place le score avant le nom (hypothèse du CSS)
  - défaut = extérieur : A en row (score à gauche), B en row-reverse (score à droite)
  - ?scores=inner inverse les deux côtés ; plus de classe scores-outer
  - commentaire d’en-tête : tous les paramètres sont documentés
- **overlay.html : libellé sous le chrono (#2846)**
  - la phase vient du serveur (round, poolNumber), plus de phaseName / poolName
  - un match sans phase revient à « Piste N » (pas de libellé résiduel)
  - les tours du tableau réutilisent les libellés traduits des résultats
  - info (phase, strip, both) et label sont lus et documentés
- **overlay-config.html**
  - ne produit que scores=inner (l’extérieur est le défaut)
  - la puce active par défaut est « extérieur »
- **overlay.html : cartons (#2845)**
  - une lettre et un style pour chaque type de carton
  - cartons sur la ligne du club (bandeau fin), taille indépendante de la hauteur
- **overlay.html : changement de combat (#2844)**
  - remet cartons et mort subite à zéro quand l’identifiant du combat change
- **overlay.html : gel du résultat et chrono du combat suivant (#2932)**
  - un chrono diffusé chaque seconde ne repousse pas la fin du gel
  - le résultat reste affiché pendant le gel, puis l’état le plus récent s’applique
  - une mise à jour du combat affiché s’applique aussitôt
  - retour à l’attente : le combat en attente est abandonné
- **overlay.html : vainqueur (#2907)**
  - seulement sur un combat terminé, à partir du champ transmis, jamais du score

</details>

<details>
<summary><code>src/remote/poolExercise.test.ts</code> — 4 tests</summary>

- **/poule : exercice de feuille de poule**
  - bouton seulement si l’exercice est proposé
  - cases vierges ; les fausses marquées avec ✗ accessible, puis corrigeables
  - correction officielle reçue : signalements effacés
  - signatures inchangées avec ou sans l’exercice

</details>

<details>
<summary><code>src/remote/poolSplitStrips.test.ts</code> — 2 tests</summary>

- **/poule : poule dédoublée (docs/adr/0074 §8)**
  - « Pistes 4-5 » en tête et piste de chaque match
  - poule ordinaire : piste de l’arène, pas d’étiquette par match

</details>

<details>
<summary><code>src/remote/refereeOfflineQueue.test.ts</code> — 10 tests</summary>

- la classe vit dans /js/offlineQueue.js, chargée par referee.html (#1401)
- **OfflineQueueInline — chaos réseau**
  - rejoue dans l’ordre chronologique (pas dans l’ordre des UUID)
  - ne garde que le dernier score par match : un ancien score n’écrase jamais le récent
  - coupure pendant le rejeu : rien n’est perdu, tout part au retour du réseau
  - erreur serveur (HTTP 429/500) : la file est conservée
  - action refusée par le serveur : seule celle-ci reste en file
  - deux sync simultanés (reconnexion + bouton) : aucun doublon envoyé
  - envoie par lots de 50 au plus
- **Badge de synchronisation (#1304)**
  - hors ligne prime sur un échec de synchronisation
  - en ligne : échec signalé, sinon état normal

</details>

<details>
<summary><code>src/remote/refereeTouchErgonomics.test.ts</code> — 7 tests</summary>

- **referee.html ergonomie tactile (#1539)**
  - espace les cibles de score et de cartons d au moins 8 px
  - donne un retour visuel à l appui sur les boutons de score et de contrôle
  - rend le focus visible sur les contrôles de saisie
  - garde le bouton Annuler plus grand que les sorties d arène
  - annonce les scores aux lecteurs d écran
  - hiérarchie : le bouton de score domine les cartons et les sorties (#1539)
  - prévoit une mise en page paysage compacte qui garde des cibles \>= 44 px

</details>

<details>
<summary><code>src/remote/remoteEscapeAnalysis.test.ts</code> — 14 tests</summary>

- **escHtml (/common.js)**
  - échappe & \< \> " ' et \`
  - null et undefined donnent une chaîne vide, 0 reste 0
- **gabarit html (/common.js)**
  - échappe les interpolations par défaut
  - html.raw laisse passer un fragment de confiance, les tableaux sont concaténés
- **analyseur des interpolations HTML**
  - signale une donnée brute dans un gabarit HTML
  - accepte escHtml, esc, escapeHtml, tk, nombres et conditions entre littéraux
  - ignore les gabarits sans balise
  - accepte un fragment audité marqué par un commentaire html
  - arr.map(…).join() : seuls les gabarits internes comptent
  - signale une concaténation brute assignée à innerHTML
  - bpIcon(…) (icône SVG de /js/icons.js) est une interpolation sûre
  - analyse les scripts inline des pages HTML
- **pages distantes (barrière de non-régression)**
  - aucune interpolation HTML non échappée dans src/remote
  - chaque page qui utilise escHtml charge /common.js

</details>

<details>
<summary><code>src/remote/remoteHtmlEscaping.test.ts</code> — 2 tests</summary>

- **échappement HTML des pages distantes**
  - dashboard.html échappe noms et clubs
  - app.js échappe les noms des tireurs

</details>

<details>
<summary><code>src/remote/remoteI18nLabels.test.ts</code> — 5 tests</summary>

- **kiosk.html : noms de poule traduits (#1213)**
  - cartes de poule : nom construit depuis le numéro
  - prochains matchs : regroupement par numéro de poule traduit
- **referee.html : raisons de carton avancé traduites (#1213)**
  - chaque raison a une clé et la valeur enregistrée reste en français
  - le texte français de la clé = valeur enregistrée
  - %s : toutes les raisons traduites _(each)_

</details>

<details>
<summary><code>src/remote/remoteInlinePagesI18n.test.ts</code> — 3 tests</summary>

- **%s (#1344)** _(each)_
  - chargée en mémoire par le serveur
  - charge i18n.js et common.js, langue active appliquée
  - aucune locale fr-FR en dur

</details>

<details>
<summary><code>src/remote/remotePagesXss.test.ts</code> — 2 tests</summary>

- **rendu inerte des noms piégés (#1147)**
  - dashboard : classement, poules et matchs
  - ${page} : match en cours et annonce de carton

</details>

<details>
<summary><code>src/remote/remotePolling.test.ts</code> — 7 tests</summary>

- **bpPoll (#1345)**
  - cadence nominale tant que tout réussit
  - 0 requête onglet masqué, reprise immédiate à la réapparition
  - démarré onglet masqué : aucune requête avant visibilité
  - backoff exponentiel plafonné après erreur, retour à la cadence au succès
  - une exception compte comme un échec
- **pages résultats / journal : bpPoll, plus de setInterval (#1345)**
  - %s _(each)_
  - paramètres de cadence

</details>

<details>
<summary><code>src/remote/remoteUnnamedButton.test.ts</code> — 4 tests</summary>

- **remoteUnnamedButtons (#2471)**
  - icône seule sans nom : comptée, à sa ligne
  - icône de gabarit sans nom : comptée
  - nommé par attribut, data-i18n, texte ou expression : ignoré
  - symbole seul (×) sans nom : compté

</details>

<details>
<summary><code>src/remote/resultsArtistic.test.ts</code> — 3 tests</summary>

- **results.html : épreuve artistique**
  - affiche en cours, prochaine, résultats ; titres en texte, jamais en HTML
  - résultat provisoire : mention à la place de la note
  - épreuve non artistique : la page habituelle (results-data) est interrogée

</details>

<details>
<summary><code>src/remote/swPrecache.test.ts</code> — 2 tests</summary>

- **sw.js précache (#1600)**
  - ${page} : tous ses scripts /js/\* sont précachés et existent
  - aucun doublon dans la liste précachée

</details>

<details>
<summary><code>src/remote/teamRefereeLock.test.ts</code> — 11 tests</summary>

- **tablette équipe — verrou appareil maître**
  - maître et en ligne : bandeau, ajouts bloqués avec notification, retrait permis
  - afficheur ou hors ligne : tablette libre
- **tablette équipe — cartons P (relais FIE, #2227)**
  - relais FIE : bouton qui envoie la commande, cartons P affichés
  - Sabre Laser (passivityEnabled faux) : pas de bouton carton P
  - noir P : confirmation explicite avant envoi, annulable
  - appareil maître et en ligne : carton P bloqué avec notification
- **tablette équipe — un appareil par piste (ADR-0101)**
  - annonce son appareil dans join\_team\_arena
- **tablette équipe — démo et inactivité (ADR-0101)**
  - démo : spectatrice, elle ne prend pas la piste
  - 5 minutes sans action, chrono arrêté : déconnexion et voile
  - **tablette équipe — correction d’un carton (ADR-0028 § 1)**
    - appui long puis confirmation : annulation demandée
    - refus, ou réglage coupé : rien d’envoyé

</details>

### `src/renderer/api/`

<details>
<summary><code>src/renderer/api/IpcClient.test.ts</code> — 3 tests</summary>

- **IpcClient**
  - commande : donnée de l’enveloppe ; erreur : ApiError avec code
  - hors Electron : ApiError « unavailable »
  - abonnement : événements routés par id, désabonnement

</details>

<details>
<summary><code>src/renderer/api/WsClient.test.ts</code> — 6 tests</summary>

- requête servie, erreur du moteur levée en ApiError
- abonnement : événements reçus, rouvert après reconnexion, puis fermé
- abonnement refusé : écouteur retiré
- **WsClient : coupures**
  - non connecté : envoi à la connexion ; sinon unavailable au délai, sans rien envoyer
  - coupure pendant l’appel, ou délai dépassé : unavailable
  - %s : délai long, pas le délai courant (ADR-0095, ADR-0106) _(each)_

</details>

<details>
<summary><code>src/renderer/api/clubApi.test.ts</code> — 4 tests</summary>

- **createClubApi : entrées du contrat**
  - %s _(each)_
  - couvre toutes les méthodes de l’écran
  - toutes les opérations club:\* du contrat sont appelées par l’écran
  - un nombre de séries hors bornes est refusé par le contrat

</details>

<details>
<summary><code>src/renderer/api/competitionMapping.test.ts</code> — 3 tests</summary>

- **loadCompetition**
  - épreuve convertie : Date, réglages, sans tireurs par défaut
  - avec les tireurs : listFencers joint
  - épreuve absente : null ; autre erreur : propagée

</details>

<details>
<summary><code>src/renderer/api/competitionUpdate.test.ts</code> — 4 tests</summary>

- **persistCompetitionUpdate**
  - rien de changé : aucune commande
  - titre et lieu → updateCompetitionDetails ; réglage modifié seul → updateCompetitionSettings
  - couleur changée → updateCompetitionDetails (#2683) ; inchangée : rien
  - arme changée : updateCompetitionSettings sans réglages

</details>

<details>
<summary><code>src/renderer/api/devicesApi.test.ts</code> — 3 tests</summary>

- **devicesApi : entrées du contrat**
  - %s _(each)_
  - chaque opération des appareils est atteignable par un appel de l’écran
  - onStripControlChanged : abonnement de l’écran

</details>

<details>
<summary><code>src/renderer/api/filesApi.test.ts</code> — 8 tests</summary>

- **filesApi : entrées du contrat**
  - %s _(each)_
  - toutes les opérations des fichiers de données sont appelées par l’écran
  - pas de mot de passe vide envoyé à l’ouverture
- **enregistrer et ouvrir par la plateforme**
  - saveDataFile : octets décodés du base64, nom proposé par le contrat
  - openDataFile : octets encodés en base64 ; annulé → null
  - openDataFiles : plusieurs contenus en base64 ; annulé → null
  - .choreg : enregistré et choisi par la plateforme, en contenu (docs/adr/0125 § 7)
  - saveCompetitionFile : contenu par le contrat puis « Enregistrer sous » .bpm

</details>

<details>
<summary><code>src/renderer/api/httpUpload.test.ts</code> — 13 tests</summary>

- borne de 100 Mio recopiée : égale à celle du contrat
- **goesByUpload**
  - liste fermée et seuil de 512 Kio
- **uploadOperation**
  - corps : longueur du préambule, JSON sans content, fichier brut
  - mode cors par défaut et cookie ; l’application ne pose pas Referrer-Policy: no-referrer
  - refuse avant envoi un fichier de plus de 100 Mio
  - réponse non enveloppée (garde réseau, 408 de Node) : unavailable
  - délai de l’appel : 5 min par défaut ; dépassé, l’envoi est coupé en unavailable
  - coupure en cours d’envoi : unavailable
  - enveloppe d’erreur du serveur rendue telle quelle (429 upload\_busy)
- **WsClient : bascule HTTP / Socket.IO**
  - gros fichier : HTTP ; petit fichier et autres opérations : Socket.IO
  - erreur de l’envoi rendue comme celle de Socket.IO
- **câblage réel de la console et bornes d’archive**
  - createWsClient envoie un gros fichier par HTTP vers /api/upload/\<opération\> (fetch réel)
  - ZIP, classeurs et .bpclub : 50 Mio ; les .bpm seulement 100 Mio

</details>

<details>
<summary><code>src/renderer/api/remoteApi.test.ts</code> — 8 tests</summary>

- **remoteApi : entrées du contrat**
  - %s _(each)_
  - chaque opération du contrat est atteignable par un appel de l’écran
- **remoteApi : enveloppe historique**
  - une réponse est rangée dans son champ
  - un refus du contrat devient success: false, avec le code traduisible
  - une entrée refusée par le schéma revient avec son message
  - hors Electron (pas de pont) : success: false, jamais de rejet
- **remoteApi : avis**
  - onActivity ne livre que le genre demandé
  - onClientListUpdate livre la liste et l’épreuve du serveur émetteur

</details>

<details>
<summary><code>src/renderer/api/stationApi.test.ts</code> — 5 tests</summary>

- **createStationApi : entrées du contrat**
  - %s _(each)_
  - couvre toutes les méthodes de l’écran
  - toutes les opérations station:admin du contrat sont appelées par l’écran
  - un logo qui n’est pas une image est refusé par le contrat
  - une entrée hors bornes est refusée par le contrat

</details>

<details>
<summary><code>src/renderer/api/trainingApi.test.ts</code> — 6 tests</summary>

- **trainingApi : entrées du contrat**
  - %s _(each)_
  - chaque opération d’entraînement est atteignable par un appel de l’écran
- **trainingApi : enveloppe historique**
  - une réponse est rangée dans son champ
  - un refus du contrat devient success: false, avec le code traduisible
  - hors Electron (pas de pont) : success: false, jamais de rejet, historique vide
- **trainingApi : avis**
  - onMatchFinished livre la ligne d’historique jusqu’à la désinscription

</details>

### `src/renderer/contexts/`

<details>
<summary><code>src/renderer/contexts/__tests__/TranslationContext.test.tsx</code> — 9 tests</summary>

- **TranslationContext : langue active (#1160)**
  - attribut lang du document et formats Intl suivent la langue
  - enfants rendus avec la nouvelle langue (date des cartes, #1213)
  - paramètre 0 interpolé (plus remplacé par le gabarit)
  - pluriel : clés \_one / \_other selon Intl.PluralRules
- **TranslationContext : réglages changés par l’agent (#1880)**
  - applique la langue et le thème de la base sur onStationSettingsChanged
  - ignore les valeurs identiques et inconnues
  - se désabonne au démontage
- **TranslationContext : langue du bureau (ADR-0030)**
  - langue initiale du bureau, menu natif prévenu au changement
  - sans bureau (navigateur, vue DT) : langue du localStorage, aucune erreur

</details>

### `src/renderer/dt/`

<details>
<summary><code>src/renderer/dt/DtApp.test.tsx</code> — 3 tests</summary>

- **DtApp : accès**
  - espace fermé : message
  - mot de passe faux puis juste : connexion par cookie, épreuve chargée
- **DtCompetition : lecture seule**
  - feuille de poule affichée, relue au signal

</details>

<details>
<summary><code>src/renderer/dt/dtFormat.test.ts</code> — 4 tests</summary>

- **dtFormat**
  - browserLanguage : première langue prise en charge, zh → zh-HK, sinon fr
  - fencerName : NOM Prénom, tiret sans tireur
  - poolCell : score de la ligne contre la colonne, V au maximum, statuts
  - tableauRounds : du plus grand tour à la finale, exempts retirés, ordre des positions

</details>

### `src/renderer/formulaDraftReaders.test.ts/`

<details>
<summary><code>src/renderer/formulaDraftReaders.test.ts</code> — 1 test</summary>

- **lecteurs de FormulaDraft à l’écran (ADR-0036)**
  - aucun (onglet Formule des Propriétés sur la formule v2)

</details>

### `src/renderer/jury/`

<details>
<summary><code>src/renderer/jury/JuryApp.test.tsx</code> — 6 tests</summary>

- **JuryApp**
  - perte du réseau : le refus s’affiche (fournisseur de toasts présent)
  - espace fermé : message
  - code faux puis juste : cookie, puis feuille du juge du code
  - président par code : la page passe \`deliberation\` à la vue (ADR-0098 § 4)
  - trop de tentatives : message dédié
  - code d’un juge sorti du jury : la feuille ne s’ouvre pas

</details>

<details>
<summary><code>src/renderer/jury/language.test.ts</code> — 3 tests</summary>

- **applyBrowserLanguage**
  - première visite : langue du navigateur
  - à chaque ouverture : la langue du navigateur remplace la précédente
  - stockage indisponible : sans erreur

</details>

### `src/renderer/locales/`

<details>
<summary><code>src/renderer/locales/placeholders.test.ts</code> — 1 test</summary>

- **locales : paramètres {{nom}}**
  - %s : aucun paramètre à accolade simple _(each)_

</details>

<details>
<summary><code>src/renderer/locales/unusedKeys.test.ts</code> — 10 tests</summary>

- **find-unused-i18n : détection**
  - une clé citée dans un appel t() est gardée, les autres sont signalées
  - pluriel : le jeton sans \_one / \_other garde les deux formes
  - un nom terminé par \_two n’est pas pris pour un pluriel
  - préfixe dynamique : gabarit et concaténation gardent toute la famille
  - un préfixe sans point (a${x}) ne garde rien
  - chemin cité comme base (const base = "a.b") garde son sous-arbre
  - errors : code du catalogue en clé d’objet ou en chaîne
  - les préfixes ne sont pas relevés dans les fichiers du process principal
  - removeKeys retire les feuilles et les objets devenus vides
- **locales : pas de clé inutilisée**
  - fr.json n’a aucune clé sans référence dans src/

</details>

### `src/renderer/plateEngineOnly.test.ts/`

<details>
<summary><code>src/renderer/plateEngineOnly.test.ts</code> — 3 tests</summary>

- **consolante : seul le moteur la crée (ADR-0078)**
  - l’écran lit des fichiers .ts / .tsx
  - aucun fichier de src/renderer n’importe ni n’appelle buildPlate / syncPlate
  - le garde-fou détecte une importation

</details>

### `src/renderer/resultsXmlEngineOnly.test.ts/`

<details>
<summary><code>src/renderer/resultsXmlEngineOnly.test.ts</code> — 3 tests</summary>

- **XML des résultats : construit par le moteur seul (ADR-0076 décision 5)**
  - l’écran lit des fichiers .ts / .tsx
  - aucun fichier de src/renderer ni de src/features n’appelle l’écrivain XML
  - le garde-fou détecte un appel

</details>

### `src/renderer/styles/`

<details>
<summary><code>src/renderer/styles/colorVision.test.ts</code> — 6 tests</summary>

- **mode daltonien du poste (#2472)**
  - réussite / erreur, avertissement, côtés des tireurs : distincts dans les trois déficiences
  - texte blanc lisible sur les fonds réussite et erreur (AA, 4,5:1)
  - feuilles importées par les deux points d’entrée
- **mode daltonien des pages distantes (#2472)**
  - rouge / vert des côtés : confondus sans le mode (deutéranopie)
  - bleu / orange du mode : distincts dans les trois déficiences
  - chaque page à côtés rouge / vert déclare son mode daltonien

</details>

<details>
<summary><code>src/renderer/styles/contrast.test.ts</code> — 8 tests</summary>

- **contraste AA des teintes sémantiques (#1531)**
  - thème clair
  - thème sombre
- **contraste des jetons de texte et de bordure (#2471)**
  - écran, thème clair
  - écran, thème sombre
  - pages distantes, clair et sombre
  - bandeau du champion : texte lisible sur les deux teintes du dégradé
- **contraste AA des teintes du mode daltonien (#2472)**
  - thème clair
  - thème sombre

</details>

<details>
<summary><code>src/renderer/styles/stylesheets.test.ts</code> — 3 tests</summary>

- **main.css / design.css**
  - index.tsx importe design.css après main.css
  - aucune déclaration de main.css écrasée par design.css
- **palette sombre : source unique (#1531)**
  - un seul bloc .theme-dark déclare des variables, hors @media / @supports

</details>

<details>
<summary><code>src/renderer/styles/theme.test.ts</code> — 8 tests</summary>

- **theme.css : palette sémantique (#1531)**
  - est importé après tokens.css
  - définit surfaces, accent et couleurs sémantiques
  - teintes douces redéfinies pour le thème sombre
  - badges sémantiques migrés vers les tokens, sans variante sombre dédiée
  - étapes terminées et badges de statut classement lisent les tokens sémantiques
  - échelle d'élévation à 3 niveaux
  - micro-interactions basées sur les tokens de mouvement, reduced-motion global
  - tokens.css : un seul bloc .theme-dark de variables, tableau inclus

</details>

<details>
<summary><code>src/renderer/styles/tokens.test.ts</code> — 3 tests</summary>

- **tokens.css : mouvement et surfaces (#1531)**
  - définit les tokens de mouvement
  - surface translucide uniquement sous @supports backdrop-filter, repli opaque par défaut
  - design.css neutralise les animations via prefers-reduced-motion

</details>

<details>
<summary><code>src/renderer/styles/utilities.test.ts</code> — 1 test</summary>

- **utilities.css**
  - définit toutes les classes utilitaires utilisées par les composants

</details>

### `src/renderer/utils/`

<details>
<summary><code>src/renderer/utils/readableHeaderColor.test.ts</code> — 3 tests</summary>

- **readableHeaderColor**
  - couleur claire (cyan, jaune) assombrie jusqu’à 4,5:1
  - couleur déjà lisible : inchangée
  - absente ou illisible : renvoyée telle quelle

</details>

<details>
<summary><code>src/renderer/utils/writeHtmlWithCssom.test.ts</code> — 1 test</summary>

- **writeHtmlWithCssom**
  - écrit le document et réapplique les attributs style par CSSOM

</details>

### `src/renderer/web/`

<details>
<summary><code>src/renderer/web/WebApp.test.tsx</code> — 2 tests</summary>

- **WebApp (entrée web, ADR-0060 lot 5)**
  - transmet le client d’API fourni et une plateforme navigateur sans fonctions de bureau
  - monte l'assistant de premier démarrage pour l'admin (docs/adr/0099 § 1)

</details>

<details>
<summary><code>src/renderer/web/entry.test.tsx</code> — 1 test</summary>

- **entrée web (ADR-0060 lot 5)**
  - WebApp reçoit le client de createWsClient()

</details>

<details>
<summary><code>src/renderer/web/webClient.test.tsx</code> — 1 test</summary>

- **client d’API de l’application web (ADR-0060 lot 5)**
  - createWsClient : /api de la même origine, cookie inclus, aucun jeton

</details>

### `src/shared/api/`

<details>
<summary><code>src/shared/api/competitionProgressContract.test.ts</code> — 2 tests</summary>

- **listCompetitionProgress**
  - requête avec la permission competition:read et un outil MCP
  - listCompetitions et CompetitionSchema ne changent pas : aucun champ d’avancement (ADR-0062 §1)

</details>

<details>
<summary><code>src/shared/api/contractClubDoc.test.ts</code> — 1 test</summary>

- **docs/API\_CONTRACT.md : opérations du Mode Club**
  - le décompte annoncé est celui de contractClub.ts

</details>

<details>
<summary><code>src/shared/api/contractLegacy.test.ts</code> — 2 tests</summary>

- **correspondance des anciens droits (ADR-0054 § 1)**
  - chaque opération du contrat a son ancien droit, et seulement celles-là
  - escrime artistique (ADR-0088) : bulletin relu en lecture, saisie et clôture en saisie

</details>

<details>
<summary><code>src/shared/api/contractNaming.test.ts</code> — 23 tests</summary>

- **nommage du contrat (ADR-0008)**
  - %s est en camelCase _(each)_
  - une commande est un verbe + objet, sans préfixe de lecture ou d’abonnement
  - une requête commence par get (un objet) ou list (une collection)
  - un abonnement commence par on
  - un outil MCP porte le nom de l’opération en snake\_case
  - les noms MCP hérités restent en snake\_case et désignent une opération existante
- **droits du contrat (ADR-0054)**
  - toute permission déclarée existe dans le catalogue, et aucune liste ni aucun groupe OU n’est vide
  - relais et cartons d’équipe : score:write\_team, liste exacte (ADR-0054 § 5)
  - opérations portant une permission pools:\*, tableau:\* ou ranking:adjust (directe ou dans un groupe), liste exacte
  - groupe OU de competition:write : composition exacte (ADR-0064, amendement du 2026-12-15)
  - pointage : checkin:write
  - structure de l’épreuve (pools:\*, tableau:\*, ranking:adjust), classée consciemment
  - une nouvelle commande de structure (pools:\*, tableau:\*, ranking:adjust) se classe consciemment
  - saisie des scores : groupe OU des score:write\_\*, team pour les relais
  - saisie, pointage et structure visent toujours une épreuve (competitionId)
  - droit d’épreuve sans competitionId : lecture, ou commande de la journée
  - une seule liste de droits du poste, celle des rôles
- **répartition des commandes de structure (ADR-0029)**
  - barrage en tableau:generate, remise à l’échelle du classement en ranking:adjust
  - poules et tableaux : chaque commande porte la permission de son domaine
  - toute commande de structure déclare seulement des permissions de structure
- **composition des groupes et des opérations de configuration (ADR-0054 § 5 amendé)**
  - groupe de saisie : exactement pool, tableau et sabre laser ; relais et cartons d’équipe : team
  - configuration de l’épreuve : competition:rename seul, division comprise
  - signatures de poule et impression : groupe OU de competition:\*

</details>

<details>
<summary><code>src/shared/api/contractOutputs.test.ts</code> — 3 tests</summary>

- **sorties z.custom (ADR-0008 amendée)**
  - seules les fonctions du poste rendent z.custom\<T\>()
  - archiveClubSession / unarchiveClubSession : commandes club:write (docs/adr/0057)
  - archiveClubSession / unarchiveClubSession : T est un type nommé de src/shared/types

</details>

<details>
<summary><code>src/shared/api/contractRoleParity.test.ts</code> — 2 tests</summary>

- **parité des rôles système avec l’ancienne matrice (ADR-0054 § 2)**
  - chaque opération a une décision identique par rôle
  - chaque permission déclarée appartient à l’ancien droit de l’opération (table § 1)

</details>

<details>
<summary><code>src/shared/api/errors.test.ts</code> — 7 tests</summary>

- **catalogue des codes d’erreur (ADR-0009)**
  - codes en snake\_case
  - isApiErrorCode reconnaît le catalogue seulement
  - les levées de src/main et src/shared citent un code du catalogue
  - barrage\_pending : catégorie rule, comme pools\_not\_complete (docs/adr/0049)
  - codes du multi-poste : catégories de l’ADR-0029
  - plan publié de la journée : catégories de l’ADR-0079 §3
  - docs/API\_CONTRACT.md liste le catalogue

</details>

<details>
<summary><code>src/shared/api/registration.test.ts</code> — 5 tests</summary>

- **tireur saisi ou importé → commandes d’inscription : catégorie (docs/adr/0039)**
  - catégorie reconnue transmise, vide ou inconnue effacée
  - inscription : catégorie importée gardée
- **date de naissance → jour du contrat**
  - minuit local (fichiers FFF, saisie) : même jour, quel que soit le fuseau
  - minuit UTC (base) : même jour
  - absente : effacée

</details>

<details>
<summary><code>src/shared/api/rulesProfileSchema.test.ts</code> — 9 tests</summary>

- **RulesProfileSchema**
  - accepte les trois modes sans rien changer au document
  - champ inconnu refusé à tout niveau du document
  - formules, agrégations et effets : listes fermées, jamais une expression
  - invariant violé : refusé, code et élément dans le message
  - identifiants utilisables comme clés, nombres bornés
  - textes bornés : libellés à 200 caractères, source à 500 (ADR-0007)
- **.choreg**
  - JSON UTF-8 { format, schemaVersion, profile }, relu à l’identique
  - 256 Ko au plus, à la lecture et à l’écriture
  - version inconnue, champ inconnu, autre format, invariant, JSON ou UTF-8 illisible : refus

</details>

### `src/shared/domain/`

<details>
<summary><code>src/shared/domain/analytics/competitionKpis.test.ts</code> — 25 tests</summary>

- **normalizeFinishedMatches**
  - ordonne les poules par fin puis ajoute le tableau du plus grand tour au plus petit
- **fencerIndexRanking**
  - classe par TD − TR moyen
- **fencerMatchKpis**
  - écarts moyens, victoires serrées/dominantes et séries
  - aucun match → zéros
- **classement**
  - rang d’entrée parmi les présents, non classés en fin
  - progression : delta positif = places gagnées
- **organisationKpis**
  - avancement, poules en retard, anneau, débit, attente, pistes actives
  - tout terminé → pas d’estimation
  - consolante (ADR-0078) : ses matchs comptent dans l’avancement et la fin estimée
- **averageMatchSeconds**
  - temps de combat si connu, sinon début → fin
- **weaponKpis (#1817)**
  - écart moyen, cartons par match, temps limite, statuts
  - aucun match : zéros
- **organisationKpis.lastEndAt (#1817)**
  - fin du dernier match horodaté
- **bandeau Organisation poules / compétition (#1817)**
  - tableauWaves : exempts déduits, tours successifs
  - cadence par défaut : 3 min de match + 3 min entre deux matchs (#1817)
  - pistes : 3 poules sur 2 pistes → la piste la plus chargée fixe la fin (#1817)
  - délai entre deux matchs mesuré sur les enchaînements d’une piste (#1817)
  - poules en cours : fin des poules + pause de 30 min + tableau projeté
  - poules finies : fin réelle des poules, tableau généré = ETA globale
  - tableau en cours : total et fin estimée incluent les tours aux tireurs inconnus (#1817)
  - tableau : match de 15 touches à 4 min 30 par défaut + 3 min entre deux matchs (#1817)
  - tableau de 64 sur 10 pistes : vagues par tour × 7 min 30 (#1817)
  - toutes les places : total de la compétition et deux décomptes (#1817)
- **organisationKpis : durées de référence (#1965)**
  - tableau d’épée sans mesure : 12 min + changement de piste
  - sans clé : anciennes valeurs par défaut

</details>

<details>
<summary><code>src/shared/domain/arena/arenaDisciplines.test.ts</code> — 12 tests</summary>

- **disciplines du planificateur**
  - laser : cercle de sécurité Ø 12 m
  - escrime : piste 14 × 2 m, dégagements 2 m, couloir 1,5 m
  - escrime artistique : scène 10 × 8 m, jury face à la scène, au sud
  - optimiseur : pistes empilées en grille, sans quinconce
  - espacées : pistes réparties sur la longueur
  - élément dans le couloir de la piste signalé, hors couloir accepté
  - glisser une piste sur une autre la repousse bord contre bord
  - cotes décalées selon l'emprise rectangulaire
- **rotation des arènes**
  - laser : quart de tour, retour à 0 après 270
  - piste et scène : demi-tour, emprise alignée sur les murs
  - souris : libre en laser (aimantation optionnelle), demi-tour pour piste et scène
  - valeur invalide ou négative ramenée au pas

</details>

<details>
<summary><code>src/shared/domain/arena/arenaPlanner.test.ts</code> — 54 tests</summary>

- **computeArenaGeometry**
  - place les lignes de mise en garde à 2 m du centre, soit 4 m entre elles
  - a une zone de Ø 8 m et une limite de sécurité de Ø 12 m
  - place combattants, arbitres et e-arbitre selon le schéma
- **polarPoint**
  - 0° pointe vers le nord (y décroissant)
- **planArenaGrid**
  - une arène tient dans une salle de 12 m + marges
  - refuse une salle trop petite
  - espace les centres de 12 m (cercles de sécurité jointifs, pas de chevauchement)
  - choisit une disposition qui minimise la surface requise
  - gère zéro arène
- **checkRoomItems**
  - accepte un élément loin de l'arène et dans la salle
  - signale un élément hors de la salle
  - signale un élément dans la zone de sécurité d'une arène
  - ne signale rien pour une prise juste hors du cercle de 6 m
- **createRoomItem / moveRoomItem**
  - crée un élément à la taille par défaut, dans la salle
  - déplace un élément et le retient dans la salle
  - signale une issue de secours qui ne touche aucun mur
  - accepte une issue de secours collée à un mur
  - signale un élément posé sur une zone bloquée
  - signale une zone bloquée qui recouvre une arène
  - redimensionne une zone bloquée sans sortir de la salle
  - optimise : une arène par défaut dans 14 × 14 m, marge 1 m
  - optimise : quatre arènes en carré dans 30 × 30 m, marge 1 m
  - optimise : les arènes trouvées ne se chevauchent pas et restent dans la salle
  - optimise : une zone bloquée réduit le nombre d'arènes possibles
  - snapToStep arrondit au demi-mètre
  - tourne un élément de 90° : la boîte englobante échange largeur et longueur
  - rotateRoomItem garde l'élément tourné dans la salle
  - détecte le chevauchement de deux éléments tournés
  - normalise les angles
  - redimensionne en gardant le centre
- **technicalDimensions**
  - donne la salle, le diamètre des arènes et les espacements alignés
  - donne les dimensions des éléments
- **moveArenaWithPush**
  - repousse une arène voisine qui chevauche l'arène déplacée
  - repousse un élément posé dans le cercle de sécurité hors du cercle
  - borne l'arène déplacée à la marge de la salle
- **alignArenaCenters**
  - colle à gauche à la marge
  - colle à droite à la marge
  - centre le bloc dans la salle
  - ne change pas les écarts entre arènes
  - se rapproche de la position initiale si une zone bloquée gêne
  - gère une liste vide
- **spreadArenaCenters**
  - étire la grille pour occuper toute la salle, marges comprises
  - garde au moins 2 × rayon entre arènes voisines
  - renvoie null si la salle est trop petite
  - renvoie null si une arène tombe sur une zone bloquée
  - gère zéro arène
- **équipements de salle (catalogue du menu déroulant)**
  - identifiants uniques, tailles positives
  - vestiaires : zone bloquée à la taille du catalogue, dans la salle
  - salle plus petite que l’équipement : taille bornée à la salle
- **placeOnFreeSpot**
  - place libre : inchangé
  - place occupée : décalé à côté, sans chevauchement
  - zone de sécurité d’une arène évitée
- **ROOM\_ZONES**
  - donne à chaque zone son type (couleur sur le plan), emprise évitée par les arènes
  - laisse sans type de zone un équipement du catalogue

</details>

<details>
<summary><code>src/shared/domain/arena/interruption.test.ts</code> — 2 tests</summary>

- **interruption d’un combat (docs/adr/0105)**
  - motifs : matériel et autre, pas médical
  - levée quand le combat change ou se termine

</details>

<details>
<summary><code>src/shared/domain/arena/salves.test.ts</code> — 6 tests</summary>

- **salves (docs/adr/0056)**
  - permise en entraînement, Sabre Laser, combat en cours
  - refusée hors entraînement, hors Sabre Laser, sans combat, avant départ, après fin
  - compétition : seulement si le réglage est allumé (amendement docs/adr/0056)
  - compte normalisé et plafonné
  - combat terminé : salves gardées seulement si comptées
  - total de la séance : les deux côtés de chaque combat, valeurs invalides ignorées

</details>

<details>
<summary><code>src/shared/domain/artistic/artistic.test.ts</code> — 22 tests</summary>

- **profils**
  - N3 absent des deux profils officiels, config N3 refusée
  - formules distinctes, pas de 2×N1+N2 en classique
- **garde-fous du domaine**
  - profils gelés, formule aiguillée, config N3 levée par la notation
  - aucun pas de 0,25 imposé
- **laser : NFJ = 2×N1 + N2**
  - reproduit la fixture de l’annexe
  - critère vide ou phrase vide = bulletin incomplet, jamais zéro implicite
  - zéro explicite accepté et compté au dénominateur
  - note hors barème refusée, aucune phrase = incomplet, pas de limite de 25 phrases
- **laser : performance**
  - moyenne des NFJ moins pénalités validées
  - retrait des extrêmes sur option : écarte un haut et un bas, résultat provisoire
  - pas de retrait sous 5 juges
  - un bulletin incomplet bloque la note finale
  - une élimination retire la note finale
- **classique : deux programmes**
  - moyenne par niveau avant coefficient (effectifs différents), puis moyenne des deux programmes
  - un critère du Libre manquant laisse le programme incomplet
  - pénalité validée soustraite une fois
- **classement et départage**
  - ordre par note finale, non classées exclues
  - égalité : sans pénalité, puis N1, puis N2, puis jury
  - classique : départage par la meilleure note technique
  - phrase « manquante » : annotation ignorée du calcul, zéro compté au dénominateur
- **pénalité issue du chronométrage (#2313)**
  - note encore provisoire si la décision « time:… » est remise à 0 point (ADR-0088)
  - note provisoire si une décision « time:… » dépend d’un arrondi non confirmé

</details>

<details>
<summary><code>src/shared/domain/artistic/artisticCompetition.test.ts</code> — 2 tests</summary>

- **isArtisticJournal (docs/adr/0088)**
  - vrai dès qu’un profil est posé, où qu’il soit dans le journal
  - faux pour un journal vide ou sportif

</details>

<details>
<summary><code>src/shared/domain/artistic/artisticState.test.ts</code> — 14 tests</summary>

- **transitions d’état**
  - une étape en avant, interruption et reprise, sortie hors publiée
  - programmes selon la formule
- **projectArtistic**
  - ordre de passage, dernier bulletin gagnant, événements étrangers ignorés
  - rejeu identique et note : (2×10 + 8) − 1 = 27
  - journal vide : état vide, aucun classement
  - numéro de passage suivant : à la suite du plus grand
- **clôture du bulletin (#2312)**
  - clos pour la version clôturée seulement ; une correction ou une clôture périmée ne comptent pas
  - judgeScoreOf : note du juge pour son programme, absente sinon
- **relevés de temps (#2313)**
  - rejoue la catégorie et les relevés dans l’ordre, sans les mélanger entre chronométreurs
  - sans catégorie (journaux existants) : aucun relevé attendu
- **prestation importée d’un .chore (#2307)**
  - rejoue les valeurs déclarées ; absentes : null
- **signalements et incidents (#2314)**
  - un signalement seul ne déduit rien ; la décision acceptée déduit une fois
  - décision orpheline (tous signalements retirés) : rien déduit ; rejetée : rien
  - réouverture : validée → en délibération

</details>

<details>
<summary><code>src/shared/domain/artistic/blankSheet.test.ts</code> — 7 tests</summary>

- **feuille papier du juge**
  - Kata : cellules et passes au passage 1, critères par cellule et connexion au passage 2
  - Kata sans connexion notée : aucune colonne de connexion
  - classique : phrases au technique, phrases et critères au libre
  - classique : maximum propre à chaque programme et à chaque critère
  - chorégraphie : critères de chaque phrase, puis de la prestation
  - laser publié et /20 : une note par phrase ou par élément, critères au maximum du profil
  - chaque règlement a de quoi noter à chacun de ses programmes

</details>

<details>
<summary><code>src/shared/domain/artistic/choreImport.test.ts</code> — 15 tests</summary>

- **planChoreImport**
  - reprend titre, catégorie, valeurs déclarées et tireurs retrouvés par licence
  - licence inconnue : comptée, jamais devinée par le nom
  - titre de remplacement et titre absent
  - catégorie absente du règlement de l’épreuve : laissée vide, avertissement (ADR-0088)
  - kata ou sans combattant : pas de catégorie, avertissement
  - sans combattant dans une épreuve de Kata : aucun avertissement de catégorie (0089 § 2)
  - durée illisible avec opposition lue : avertissement quand même
  - durées non déclarées : avertissement
  - plus de 50 tireurs retrouvés : tronqué avec avertissement
- **difficulté, programme et Kata déclarés (docs/adr/0089 § 2, § 3, § 5)**
  - solo en classique ou en sabre laser artistique : ni catégorie, ni avertissement
  - phrases : difficulté et programme écrits seulement, dans l’ordre
  - difficulté non écrite : jamais déduite des niveaux à l’import
  - Kata : ordre des formes, connexion entre deux cellules seulement
  - épreuve de Kata : jamais de catégorie ; formes inutilisables signalées
  - bornes : 200 phrases et 200 cellules au plus

</details>

<details>
<summary><code>src/shared/domain/artistic/elements.test.ts</code> — 18 tests</summary>

- **sabre laser artistique /20 (ADR-0124)**
  - exemple chiffré : technique 4,25 + artistique 13,5
  - technique plafonnée à 5, déclaration au-delà permise
  - élément ou critère absent : incomplet, jamais zéro
  - refuse un niveau hors échelle et un pas de critère hors 0,5
  - refuse une valeur de base hors du type
  - moyenne du jury − pénalités, jamais sous 0, toujours provisoire
  - valeurs de base : bornes de chaque type
  - phrase ou critère omis : incomplet, jamais zéro ; pas de chronométrage
  - cellules 1 à 6, entières
  - couleurs : jaune 0,5, rouge 1 ou 2, noir éliminatoire
  - bloc partiel 1 à 1,5 ; critère de 0 à 3
  - discipline propre ; déclaration avant la prestation et sans bulletin
  - élimination : prestation sans note finale
  - niveaux 0 et 40 ; critère nul incomplet
  - extrêmes retirés à 5 juges quand l’épreuve le demande
  - départage : sans pénalité, puis artistique, puis technique
  - pénalités : montants du tableau et élimination
  - pénalités : tableau propre et majorité du jury

</details>

<details>
<summary><code>src/shared/domain/artistic/incidents.test.ts</code> — 17 tests</summary>

- **agrégation en incidents**
  - deux juges, même phrase, même motif : un incident, deux sources distinctes
  - un juge qui signale deux fois compte une seule fois
  - la proximité de temps seule n’agrège pas deux fautes distinctes
  - incident hors phrase accepté : clé sans phrase
  - couleurs différentes : la sanction la plus faible
  - changer jaune en rouge ne crée pas un second incident
  - un signalement retiré est ignoré
- **seuils**
  - %i juges : classique %i, laser %i _(each)_
  - jury pair : 50 % suffit en classique, pas en laser
  - jury impair : majorité stricte dans les deux
  - un auteur hors jury ne fait pas nombre
- **sanction proposée et décisions**
  - tableau laser : jaune 0,5, rouge 1, noir élimine
  - classique : motif libre seulement (tableau non confirmé)
  - sans décision acceptée : 0 déduit, même avec plusieurs signalements
- **décision, indépendance et totaux (#2314)**
  - catalogue prioritaire ; motif libre : entrée requise
  - juge restreint tant que tous ses bulletins ne sont pas clos ; hors jury ou absent : DT
  - totaux des pénalités validées

</details>

<details>
<summary><code>src/shared/domain/artistic/judgeSheet.test.ts</code> — 9 tests</summary>

- **feuille de juge (#2312)**
  - 20 phrases notées à la suite, sans numéro saisi
  - modifier la phrase 3 après la 12 : retour à la 13, 4–12 inchangées
  - la prochaine à noter est la première non notée, même au milieu
  - zéro explicite ≠ non noté
  - phrase manquante : zéro annoté, annulable, note ultérieure remplace l’annotation
  - pas de trou dans la feuille ; la source n’est pas modifiée
  - sameSheet : doublon détecté, critères vides = null
- **prestation à noter par défaut (ADR-0097 § 7)**
  - en cours d’abord, puis terminée, prête, appelée ; plus petit ordre à égalité
  - rien à noter : planifiée, délibérée, validée, publiée, retirée

</details>

<details>
<summary><code>src/shared/domain/artistic/kataSheet.test.ts</code> — 6 tests</summary>

- **ordre des formes**
  - chaque forme une fois : ordre et connexions déclarés, jamais après la dernière
  - forme absente, répétée, inconnue ou vide : ordre du règlement, aucune connexion
- **saisie d’une passe**
  - fautes comptées, retirées une à une ; une passe manquée redevient jouée
  - même saisie : absent et null se valent, sans faute et pas notée diffèrent
- **bulletin rangé sur le règlement**
  - passage 1 : toutes les cellules et passes, fautes connues, rien d’autre
  - passage 2 : critères du règlement, connexion seulement où elle est déclarée

</details>

<details>
<summary><code>src/shared/domain/artistic/maxScore.test.ts</code> — 4 tests</summary>

- **maxScoreOf**
  - profil publié $id : la note d’un bulletin parfait _(each)_
  - règlement officiel %s : sur %i _(each)_
  - règlement personnalisé figé : son échelle, diviseur compris
  - sans règlement connu : null

</details>

<details>
<summary><code>src/shared/domain/artistic/participants.test.ts</code> — 9 tests</summary>

- **silentPresidentOf (docs/adr/0127 § 8)**
  - président hors des juges ; null s’il note, sans président ou sans jury
- **juryOfCount**
  - J1…Jn ; le président note : il est dans les juges
  - le président ne note pas : hors de judgeIds, le nombre de juges ne change pas
  - nombre ramené aux bornes du contrat
- **fencerCountIssue (category\_limits)**
  - hors bornes : trop peu ou trop ; dans les bornes : rien
  - sans catégorie ou sans bornes : rien
- **individualPerformances (Kata et solo)**
  - une prestation par tireur : libellé et numéro à la suite, jamais un nom
- **sorties d’une prestation**
  - forfait / abandon → withdrawn, exclusion → excluded, erreur → cancelled
- **tireurs engagés (docs/adr/0127 § 4)**
  - ceux des prestations non sorties, publiées comprises

</details>

<details>
<summary><code>src/shared/domain/artistic/passages.test.ts</code> — 30 tests</summary>

- **passages**
  - un par programme à deux programmes, aucun à un seul
  - sans passage conduit, l’état de la prestation vaut pour ses deux programmes
  - automate : appelé, en cours, interrompu puis repris, fini
  - étape suivante : jamais l’interruption
  - un seul passage à la fois par prestation
  - prestation déjà menée en entier, ou sortie : plus de passage
- **état de la prestation**
  - déduit : appelée au premier appel, en cours ensuite, finie quand les deux le sont
  - la commande de prestation ne garde que la suite et les sorties
  - déclaration figée dès le premier passage en cours
  - réouverture : les passages suivent, et restent finis pour la prestation
  - rejeu : un passage inconnu du règlement ne change rien
- **ordre par programme**
  - un programme seul change ; l’ordre des prestations et l’autre programme non
  - sans \`program\`, l’ordre vaut pour les deux, même après un ordre propre
  - un passage appelé garde son numéro dans son programme
  - numéros égaux : l’ordre de la liste départage, par programme
  - prestation inscrite après un ordre : à la suite dans les deux programmes
- **écran public (ADR-0093 § 1)**
  - en cours : la prestation dont un passage est appelé, en cours ou interrompu
  - suivante : premier passage non appelé, second programme après le premier, dans son ordre
  - champs inchangés : ni programme, ni état du passage
  - journal sans passage : même affichage à deux programmes qu’à un seul
- **passage à noter (ADR-0097 § 7)**
  - celui en cours et son programme, même devant un passage fini
  - sinon le premier fini, puis l’appelé ; rien avant le premier appel
  - un passage fini dont ce juge a clos le bulletin passe après ceux qu’il doit noter
  - journal sans passage : le bulletin clos passe aussi après
  - interrompu : gardé devant le fini ; prestation entière interrompue aussi
  - délibération : président, ou juge attendu à un vote, dans le programme du vote
  - ordre complet des états (ADR-0097 § 7), quel que soit l’ordre de passage
  - à deux programmes : en cours devant interrompu, même ordre pour les passages
  - à égalité d’état, l’ordre de passage : en délibération aussi ; bulletin clos : finis seuls
  - conduite : même passage en cours que l’écran public

</details>

<details>
<summary><code>src/shared/domain/artistic/publicView.test.ts</code> — 20 tests</summary>

- **vue publique**
  - en cours : première prestation sur le praticable ; prochaine : première prévue
  - résultats : publiées seulement, jamais une validée ni une en cours
  - aucun bulletin, juge ni signalement dans la vue
  - vote collégial : ni vote, ni voix, ni juge dans la vue (ADR-0093 § 3)
  - en cours : appelée, prête, interrompue comptent ; première par ordre de passage
  - aucun signalement, carton non tranché ni décision dans la vue ; vue sans profil
  - un résultat provisoire parmi les publiés : aucun rang public, note masquée sur lui seul
  - sans rang public, les lignes suivent l’ordre de passage, pas le classement provisoire
  - sans rang public, à numéro égal : ordre de la liste, pas le classement caché
  - résultat définitif publié : rang et note
  - résultat provisoire (règle non confirmée) : ni rang ni note
  - épreuve sans prestation : vue vide
- **dernière note (docs/adr/0128 § 10)**
  - la dernière prestation publiée, avec sa ligne de résultat
  - reste à l’appel et à la préparation de la suivante, tombe à son départ
  - reprise après interruption : pas un départ
  - fin de saisie et validation ne révèlent rien
  - provisoire : ni note ni rang
  - à deux programmes, le départ d’un passage compte, sa reprise non
- **contexte de la note (docs/adr/0128 § 11)**
  - catégorie de chaque prestation ; null sans catégorie
  - note maximale du règlement

</details>

<details>
<summary><code>src/shared/domain/artistic/referenceCases.test.ts</code> — 10 tests</summary>

- **EA-01 : laser, fixture chiffrée de l’annexe**
  - N1 = 8,0667 ; N2 = moyenne de cinq critères sur 10 = 8 ; NFJ = 2×N1 + N2 = 24,1333
  - N2 est une moyenne, jamais l’ancienne somme 5×2 du classeur
  - les exports portent la valeur du calcul, sans arrondi intermédiaire
  - N3 refusé : aucun profil officiel ne l’autorise
- **EA-01 : départages de bout en bout (laser)**
  - égalité parfaite : même rang, jury requis
  - NFJ égal : le N1 le plus haut passe devant (motif n1)
  - NFJ égal, une seule a une pénalité : sans pénalité devant (motif no\_penalty)
- **EA-01 : classique FFE v4.1, deux programmes seulement**
  - le rapport présente Technique et Libre, jamais un programme unique ni NFJ
  - les exports CSV ne proposent aucune formule 2×N1+N2
  - aucun profil classique n’utilise la formule laser

</details>

<details>
<summary><code>src/shared/domain/artistic/resultsReport.test.ts</code> — 17 tests</summary>

- **portée du rapport**
  - publiée : seules les prestations publiées, reclassées entre elles
  - validée : validées et publiées, jamais en cours ; rang selon la portée
  - ordre : toutes les prestations non sorties, dans l’ordre de passage (docs/adr/0092 § 1, 0128 § 6)
  - ordre à deux programmes : un passage par ligne, premier programme puis second, chacun dans son ordre
  - ordre : numéro, titre, participants et état seuls, même publiée, pénalisée, à règle non confirmée
  - détail par juge présent pour reconstruire la note
  - bulletin de chaque juge, version courante ; aucun pour un programme sans envoi (docs/adr/0092 § 1)
  - pénalité : seulement une décision appliquée figure et se soustrait
  - retirée, exclue, annulée : jamais dans un fichier, même validée avant
  - sans profil : rapport vide
- **CSV**
  - cellule : guillemets doublés ("di""t"), séparateur protégé, formule neutralisée
  - classement et détail : en-têtes et lignes
  - valeurs exactes sans arrondi ; note absente : cellule vide, jamais zéro
  - signalements de carton : absents du fichier tant qu’aucune décision n’est appliquée
  - note négative : valeur numérique intacte, jamais préfixée d’une apostrophe
- **incidents du rapport**
  - seuls les incidents tranchés sortent, avec le nombre de juges distincts
  - aucun incident : liste vide

</details>

<details>
<summary><code>src/shared/domain/artistic/rules/choreoRules.test.ts</code> — 13 tests</summary>

- **Chorégraphie r2 : note**
  - N1 = 2 × moyenne (somme des trois notes × coefficient), N2 = moyenne des critères
  - note absente, hors niveau ou note de phrase seule : bulletin incomplet, jamais zéro
  - phrase manquante : zéro compté au dénominateur
  - extrêmes retirés dès quatre juges, sur la note combinée du juge
  - égalité : sans pénalité, puis N1, puis N2, puis le jury
  - plancher à zéro ; carton noir : éliminée ; public : ni note ni rang
- **Chorégraphie r2 : pénalités à formule**
  - le montant se recalcule de l’écart journalisé ; rapport : motif et couleur
  - même décision reprise : remplacée ; 0 point sans motif : annulée
- **chronométrage du règlement**
  - bornes par catégorie, tranches entamées, aucune proposition dans les bornes
  - respiration et combattants engagés : ceux du règlement
  - copie sans formule : l’écart se voit, rien n’est proposé ; borne absente : aucun écart
- **saisie d’une phrase à trois notes**
  - note de la phrase : somme refaite par le moteur, jamais celle reçue
  - feuille : total, modification, annulation, feuilles différentes

</details>

<details>
<summary><code>src/shared/domain/artistic/rules/kataRules.test.ts</code> — 14 tests</summary>

- **connexions (§ 1)**
  - chaque connexion déclarée ajoute 2 au maximum de 150, avant mise au poids 25
  - non évalué : ni points ni maximum, bulletin complet ; sans réponse : incomplet
  - points hors des niveaux, ou « non évalué » non permis : bulletin invalide
  - règlement sans connexion : une connexion reçue ne compte pas
- **connexions : cohérence et fichier (§ 1, § 7)**
  - mise au poids obligatoire, un niveau positif au moins, par cellule seulement
  - aller-retour .choreg avec et sans connexion, schemaVersion 1
  - r2 : identique, connexions en plus ; aucune des deux n’est validée (§ 3)
- **règlement notable (§ 6)**
  - diviseur admis, pénalités de durée sans effet
  - refusé : borne de durée, opposition, deux grilles, grille par prestation
  - refusé : plus de 20 cellules, de 20 passes ou de 21 notes possibles
  - refusé : carton à formule, bonus, motif libre fermé, trois décimales
  - barème de saisie : cellules, fautes, critères, connexion ; libellés d’une copie seulement
  - points des motifs sur l’échelle de la note finale (docs/adr/0090 § 4)
  - majorité stricte du jury (docs/adr/0090 § 3)

</details>

<details>
<summary><code>src/shared/domain/artistic/rules/officialRules.test.ts</code> — 13 tests</summary>

- **officiels génériques (§ 3)**
  - quatre identifiants nouveaux, valides, exportables, distincts des profils publiés
  - constantes figées en profondeur
  - valeurs sans article validé : listées, donc provisoires
  - valeurs de #3081 § 3.4
- **règlement notable de bout en bout (§ 6)**
  - les quatre officiels et leurs copies
  - copie Chorégraphie refusée dès qu’une règle dépasse la saisie
  - barème Chorégraphie : trois critères par phrase, catégories, N1 /20 et N2 /10
  - copie classique refusée dès qu’une règle dépasse la saisie
  - libellés : traduits pour un officiel, propres au règlement pour une copie
- **épreuve à règlement générique (§ 5)**
  - mêmes notes, juges et rangs que le classique publié sur les mêmes bulletins
  - règlement figé : la note suit le document du journal, pas l’officiel
  - cartons du règlement : montant du catalogue, pénalité fixe bornée, motif libre
  - public : provisoire, ni note ni rang ; aucun nom de règlement ni libellé

</details>

<details>
<summary><code>src/shared/domain/artistic/rules/publishedProfiles.regression.test.ts</code> — 5 tests</summary>

- **journaux des profils publiés rejoués à l’identique**
  - laser ASL-FFE 2026-2027
  - laser, extrêmes retirés à cinq juges : provisoire
  - classique FFE v4.1
  - sabre laser artistique /20 (proposition 2026)
  - la somme pondérée retrouve la note laser d’un même bulletin

</details>

<details>
<summary><code>src/shared/domain/artistic/rules/rulesInvariants.test.ts</code> — 15 tests</summary>

- **checkRulesProfile**
  - accepte les trois modes
  - identifiants uniques, entre familles de sanctions aussi ; \`other\` réservé
  - somme des poids = échelle combinée ; Kata : poids technique = somme des cellules
  - départage : décision du jury une seule fois, en dernier
  - classique : ni \`weightedSum\` ni 2×N1+N2, ni en somme ni par les poids
  - chorégraphie : deux composantes, aucune place pour N3
  - durées : bornes, créneau et combattants engagés cohérents ; programmes du mode
  - A4 : Kata en deux passages, technique en \`run1\`, grilles en \`run2\`
  - cartons : seul le noir élimine ; une formule existe, même couleur, même échelle
  - officiel : ni bonus, ni phrase retirée de la moyenne ; une copie les permet
  - officiel Chorégraphie : N2 = cinq critères sur 10 ; une copie choisit les siens
  - officiel classique : motif \`other\` seul ; une copie porte son catalogue
  - nombres et barèmes : pas nul, niveaux au-dessus du maximum, poids ≠ somme brute
- **checkRulesProfile : unités et poids**
  - unités du mode : cellules en Kata, phrases ailleurs
  - une copie choisit ses poids tant que leur somme égale l’échelle

</details>

<details>
<summary><code>src/shared/domain/artistic/rules/rulesScore.test.ts</code> — 26 tests</summary>

- **chorégraphie : somme pondérée**
  - N1 = 2 × moyenne(note × coefficient) sur 20, N2 sur 10, total sur 30
  - saisie absente ou hors barème : incomplet, jamais zéro
  - phrase non jouée : zéro compté, ou retirée de la moyenne dans une copie
  - extrêmes retirés sur la note combinée, seulement si l’épreuve le demande
  - extrêmes retirés composante par composante
  - N3 refusé ; document invalide refusé par le calcul
- **sanctions et bonus**
  - le montant vient du catalogue du règlement, jamais de la décision
  - même décision : remplacée, pas ajoutée
  - motif hors catalogue ou carton désactivé refusé ; \`other\` exige des points
  - carton noir : éliminé, sans note finale
  - plancher zéro sur la note finale, selon le règlement
  - bonus d’une copie ajouté à la note finale, dans sa limite
- **durées et opposition du règlement**
  - propose par tranche entamée, d’après les bornes du document
  - modifier une borne dans une copie change la proposition
  - décidée, elle est déduite et rend la note provisoire
- **classique : moyenne de deux programmes**
  - moyenne par niveau, Libre = (technique + artistique) / 2
  - un programme manquant : incomplet
- **Kata : cellules soustractives, note sur 100 ramenée sur 20**
  - sans faute : 75 + 20 = 95 → 19 ; toujours provisoire
  - fautes, passe manquée à zéro, plancher par cellule, passe non saisie incomplète
  - pénalités avant ÷ 5, limitées en nombre ; cartons après
- **classement**
  - note, puis cascade du règlement, puis jury
  - Kata : moins de points de pénalité d’abord
- **règles non confirmées hors du calcul (docs/adr/0125 § 3)**
  - effectifs et taille du jury ne rendent pas la note provisoire ; barème et plancher, si
- **durée trop courte**
  - propose par tranche entamée sous le minimum du règlement
- **motif libre et pénalités de temps par programme**
  - \`other\` éliminatoire exige aussi des points
  - deux programmes en dépassement : deux identifiants distincts

</details>

<details>
<summary><code>src/shared/domain/artistic/runningOrder.test.ts</code> — 10 tests</summary>

- **liste**
  - nomme chaque prestation prévue, une fois et elle seule
  - seul l’état \`planned\` change de place
  - aucune prestation prévue : rien à ordonner, refusée
- **numéros**
  - partagés dans l’ordre de la liste ; une prestation appelée garde le sien
  - numéros égaux : l’ordre de la liste est tenu, aucun numéro inventé
- **tirage**
  - hasard injecté : même suite, même ordre ; prestations prévues seulement
  - chaque ordre possible sort une fois sur les six tirages équiprobables
- **rejeu**
  - sans événement d’ordre (journal ancien) : ordre d’inscription
  - ordre du journal relu tel quel, sans hasard ; écran public suivi
  - une prestation inscrite ensuite garde son numéro, à la suite

</details>

<details>
<summary><code>src/shared/domain/artistic/tieDecision.test.ts</code> — 9 tests</summary>

- **application après la cascade**
  - ordre du jury, motif \`jury\`, \`juryRequired\` à faux ; le reste du classement inchangé
  - nouvel ex aequo absent de la décision : sans effet, sans erreur
  - une prestation sortie de l’égalité : les autres gardent l’ordre du jury
  - la cascade prime : sans égalité, la décision ne change rien
- **décisions et groupes**
  - une décision remplace toute décision qui partage une prestation, et elles seules
  - deux groupes voisins restent distincts, tranchés ou non
  - liste : exactement un groupe, chacune une fois, toutes validées, aucune publiée
- **rejeu**
  - profil publié ou règlement générique (%s) : la décision sépare les ex aequo _(each)_
  - fichiers, feuilles et écran public suivent l’ordre du jury

</details>

<details>
<summary><code>src/shared/domain/artistic/timing.test.ts</code> — 15 tests</summary>

- **profils : chronométrage**
  - laser : bornes du Livret 4 ; classique : aucun chronométrage
- **temps d’opposition**
  - respiration de 5 s après chaque action, bornée par la fin de performance
  - actions rapprochées : la respiration ne se compte pas deux fois
  - exemple du règlement : performance de 80 s, 48 s d’opposition minimum (60 %)
  - bataille : un échange à moins de 3 combattants ne compte pas
  - duel : combattants non relevés comptent (2 par défaut) ; bataille : jamais
  - opposition en cours : comptée jusqu’à maintenant ; avant le début : zéro
- **contrôles et propositions (jamais de déduction)**
  - durée dans les bornes et opposition suffisante : rien à proposer
  - durée trop longue : une proposition d’un point par tranche de 10 s
  - durée trop courte (duel \< 2 min)
  - opposition manquante : un point par 5 % de la durée
  - mouvement d’ensemble : aucune exigence d’opposition
  - performance en cours : durée provisoire, aucun contrôle encore
  - plusieurs chronométreurs : relevés distincts, écart exposé
- **séquence des relevés**
  - début une fois, fin après début, opposition ouverte puis fermée

</details>

<details>
<summary><code>src/shared/domain/availability/availability.test.ts</code> — 11 tests</summary>

- **fenêtres \[début, fin\[**
  - bords ouverts : depuis l’ouverture, jusqu’à nouvel ordre ; fenêtre vide ou illisible ignorée
  - disponible sur \[t1, t2\[ : la fin d’une fenêtre et le début d’une autre ne coupent pas
  - premier début libre pendant une durée ; jamais si la fenêtre n’a pas de fin
- **contrôle d’une fenêtre**
  - motif propre à la ressource
  - motif fencing : calculé, jamais écrit (docs/adr/0071 §5, 0068 §1)
  - fin après le début, au moins un bord, piste de la salle
- **présence d’un arbitre**
  - arrivée et départ deviennent deux fenêtres, relues telles quelles
  - arrivée avant le départ
- **arbitres absents d’un créneau (RG-A04)**
  - pas arrivé au début, parti avant la fin estimée, en pause pendant le créneau
  - durée du créneau : matchs × durée unitaire
- **saisie « HH:MM » sur la date de la journée**
  - aller-retour dans le fuseau du poste ; saisie invalide refusée

</details>

<details>
<summary><code>src/shared/domain/availability/refereeSlots.test.ts</code> — 6 tests</summary>

- **absentForSlot**
  - sans fenêtre : personne d’absent
  - départ avant la fin d’une poule de 7, pas avant celle d’un match
  - pas encore arrivé : absent même pour un match
  - durées de référence du poste : un créneau plus long écarte un départ plus lointain
- **absenceCausesForSlot (docs/adr/0071 §4)**
  - écarté par sa poule seule : fencing ; par sa présence aussi : presence
- **slotOfPools**
  - la plus grande des poules à affecter ; sans poule, un match de tableau

</details>

<details>
<summary><code>src/shared/domain/choreography/choreDocument.test.ts</code> — 23 tests</summary>

- **mouvement imposé**
  - marqué sans référence : conservé à l’aller-retour .chore
- **champs de scène (docs/adr/0123)**
  - aller-retour .chore, balises Bpm
  - valeur hors bornes ou inconnue : champ absent à la lecture, refusé à l’écriture
- **bornes et listes des champs de scène (docs/adr/0123)**
  - accepte les bornes, les quatre côtés et les sept armes
  - refuse hors bornes et les nombres non entiers
  - l’éditeur viickel ignore les nouvelles balises
  - offensive, position et hauteur : balises Bpm…, seules ajoutées au fichier
- **writeChoreFile**
  - sans champ BPM : éléments du profil d’écriture, dans l’ordre
  - catégorie dérivée, durée vide par défaut, balise vide, échappement
  - retire les caractères interdits en XML
  - relu par le lecteur d’import (ADR-0089)
- **aller-retour**
  - conserve le document, champs BPM compris
  - discipline %s, types de séquence et niveaux _(each)_
  - champs propres à BPM : balises Bpm…, sans effet sur un lecteur qui les ignore
  - lit un fichier V1 (.NET) : espaces de noms sur la racine, champs absents
  - trie phrases et actions, ignore doublons et mouvements sans combattant
  - refuse une autre racine
- **ChoreographySchema**
  - refuse deux combattants de même identifiant
- **réplique**
  - conservée à l’aller-retour .chore, échappée, acceptée par le schéma
- **réplique : balise et borne**
  - écrite en BpmReplique ; 500 caractères au plus
- **difficulté, programme et forme d’une séquence (docs/adr/0125 § 9)**
  - aller-retour en balises Bpm, sans PartitionKata ni Discipline
  - valeur inconnue ignorée, forme lue et écrite sur une cellule seulement
  - Categorie du fichier jamais relue

</details>

<details>
<summary><code>src/shared/domain/choreography/choreFile.test.ts</code> — 17 tests</summary>

- **durées déclarées**
  - %s _(each)_
  - « %s » : non déclarée _(each)_
- **catégorie de l’éditeur**
  - dérivée du nombre de combattants et de IsMouvementEnsemble
- **parseChoreFile**
  - lit titre, durées, combattants et phrases triées par numéro
  - tolérant : champs absents, inconnus et entier invalide
  - BOM, CDATA, commentaires, références numériques
  - refuse : mauvaise racine, XML mal formé, DTD, texte hors racine
  - IsMouvementEnsemble « %s » : vrai _(each)_
  - IsMouvementEnsemble « %s » : faux _(each)_
  - une entité inconnue reste telle quelle (aucune expansion)
  - limite du nombre d’éléments
  - limites : profondeur et taille
- **parseChoreFile : projection du lecteur unique (docs/adr/0125 § 8)**
  - garde Numero : trous, doublons dans l’ordre du fichier, absent ou invalide = 0
  - compte les seules Action, mouvements en double ou sans combattant compris
  - combattants : ordre et doublons conservés, champs du projet seuls, assistants ignorés
  - valeurs absentes : projet vide
  - mêmes refus que le lecteur de la bibliothèque (cas %#) _(each)_

</details>

<details>
<summary><code>src/shared/domain/choreography/colors.test.ts</code> — 3 tests</summary>

- **couleur d’un combattant**
  - au rang de l’identifiant, comme l’éditeur ASL-FFE
  - aucune pour une cible vide ou inconnue
- **feuille de style de l’éditeur**
  - reprend la palette

</details>

<details>
<summary><code>src/shared/domain/choreography/edit.test.ts</code> — 5 tests</summary>

- **édition**
  - combattants numérotés, le premier capitaine
  - retirer un combattant retire ses mouvements et les cibles
  - mouvement non saisi : vide ; saisie remplacée, pas doublée
  - déplacement dans une liste, bornes comprises
- **durée d’une action (docs/adr/0123)**
  - conservée quand on modifie un mouvement ou retire un combattant

</details>

<details>
<summary><code>src/shared/domain/choreography/example.test.ts</code> — 4 tests</summary>

- **chorégraphie d’exemple**
  - même hasard, même exemple ; hasard différent, autre exemple
  - n’emploie que les termes FFE (ADR-0027 § 6)
  - salut, deux phrases et un final, tous les termes joués et les distances tenues
  - frappes à portée et aucune lame à travers un corps non visé

</details>

<details>
<summary><code>src/shared/domain/choreography/gestures.test.ts</code> — 9 tests</summary>

- **gestes réglés**
  - sans copie le terme est inconnu ; avec elle il est joué, réglé
  - la copie l’emporte sur le vocabulaire, qui n’agit que sur demande
  - déjà enregistré sans copie : le réglage du vocabulaire attend la demande
  - coup de pied et coup de tête : hauteur, amplitude et côté agissent
  - un geste moins ample garde la mesure : atteint de près, « hors de mesure » de loin
  - sens inverse, côté d’un pas, hors de portée signalé
  - copie limitée aux termes employés
  - déplacement réglé : amplitude et côté
  - gardé par le vocabulaire, le schéma et l’aller-retour .chore

</details>

<details>
<summary><code>src/shared/domain/choreography/look.test.ts</code> — 5 tests</summary>

- **apparence**
  - fait l’aller-retour par le .chore et passe le schéma
  - le schéma du contrat garde \`look\` à l’enregistrement et refuse une couleur invalide
  - écrit des balises « Bpm », que l’éditeur ASL-FFE ignore, à leur place
  - refuse une couleur qui n’est pas « #rrggbb »
  - la tenue choisie remplace la palette

</details>

<details>
<summary><code>src/shared/domain/choreography/rules/rules.test.ts</code> — 3 tests</summary>

- **contrôles**
  - combat chorégraphié : durée et opposition d’un duel
  - partition technique : 6 cellules entre deux saluts
  - difficulté : trois actions d’un niveau

</details>

<details>
<summary><code>src/shared/domain/choreography/scene/camera.test.ts</code> — 13 tests</summary>

- **projection**
  - vue de face : le combattant 1 à gauche, la tête au-dessus des pieds, triés par profondeur
  - tourner la caméra de 180° inverse la gauche et la droite ; loin = petit
  - terme sans geste : translucide, avec ou sans place écrite
  - lames, contact, plateau et bord du public : les points de la scène
  - ombre portée : la silhouette couchée au sol, tirée du squelette
  - apparence choisie : lame, masque, halo et aplat du sol
  - chaque arme a son dessin : lame, garde, quillons, seconde lame
  - membres lisses, pouce, ceinture et bavette
  - traînée : le chemin des pointes, de plus en plus net ; rien sans mouvement
  - vues prêtes selon le côté du public ; la caméra suit les combattants
  - la bavette prend la couleur du masque, la traînée celle de la lame
  - recul de départ : serré sur un duel, élargi si les combattants sont étalés
  - ma partie : mes yeux, l’adversaire au centre, ma tête absente, rien derrière moi

</details>

<details>
<summary><code>src/shared/domain/choreography/scene/checks.test.ts</code> — 9 tests</summary>

- **aides à la relecture**
  - duel de profil pour le public : rien
  - une lame à travers un combattant non visé est signalée avec la phrase et l’action
  - sillage : la seconde lame d’une arme double compte aussi
  - surface balayée : une taille rapide ne saute pas par-dessus un corps
  - une action n’est relevée que sur ses propres instants
  - action sans durée : ignorée si une autre suit, relevée si elle est la dernière
  - public du côté de l’attaquant : la touche est masquée par un corps
  - l’œil suit le bord déclaré
- **figurants et décor (docs/adr/0123)**
  - ne comptent pas dans les avertissements, même sur le trajet de la lame

</details>

<details>
<summary><code>src/shared/domain/choreography/scene/feet.test.ts</code> — 18 tests</summary>

- **appuis**
  - %s : part et finit en garde _(each)_
  - marche : le pied avant part, l’arrière attend ; retraite : l’inverse
  - passe : un pied dépasse l’autre
  - fente : le pied arrière ne bouge pas, l’avant va loin
  - passe : le pied qui attend ne glisse pas
  - passe composée : l’écart écrit est gardé
  - passe vers une place lointaine : en plusieurs passes, pieds près du corps
  - passe : jamais les deux pieds en l’air en reprenant la garde
  - fente écrite à la main : le pied arrière reste posé
  - place et demi-tour écrits : les pieds se replacent levés, l’un après l’autre
  - %s, place et cap écrits (%i cm, %i°) : aucun pied ne saute _(each)_
  - %s écrite de côté : un pied posé ne glisse pas _(each)_
  - mouvement composé fini accroupi, écarté et en l’air : l’action suivante sans saut
  - écart tenu %s puis « %s » : ni saut ni, sur place, glissade _(each)_
  - grande avancée : plusieurs pas, jamais les deux pieds en l’air
  - place écrite en arrière : la marche part du pied arrière
  - avancée après un quart de tour : les pieds marchent sur le côté, sans s’écarter
  - bond : les deux pieds en l’air ; appel : le pied avant seul

</details>

<details>
<summary><code>src/shared/domain/choreography/scene/keys.test.ts</code> — 14 tests</summary>

- **temps placés à la main**
  - une pointe « zone visée » fait une frappe qui touche au moment dit
  - sans zone visée, un geste de frappe ne touche plus
  - buste : baissé, tourné, penché
  - la parade suit le moment de la frappe
  - frappe penchée : le buste saisi reste, la mesure aussi
  - flexion bornée et signalée, deux « zone visée » refusées
  - parer et frapper des deux mains : chacun son moment
  - la vignette montre le moment de la touche, sinon la mi-action
  - la touche masquée est jugée au moment du contact
  - le réglage s’applique aux temps placés
  - un temps voisin de la touche reste à son repère
  - flexion d’une seule main : l’autre suit le corps
  - reprend les temps du geste de départ
  - validés par le schéma et gardés par le .chore

</details>

<details>
<summary><code>src/shared/domain/choreography/scene/scene.test.ts</code> — 23 tests</summary>

- **repère**
  - x à droite, y au fond, angle 0 vers +x, sens direct
  - deux combattants face à face de part et d’autre du centre
  - coude et genou à longueur de segment ; hors de portée, membre tendu
- **table des déplacements**
  - couvre tous les libellés ASL, en 2 à 12 temps de 0 à 1
- **portée et origine**
  - aucun déplacement ASL ne dépasse la jambe ; au-delà, l’écart est ramené à la limite
  - paramètres : côté, sens, amplitude et hauteur règlent le geste du libellé
  - départ écrit : écrit, et le reste tant que le combattant ne bouge pas
- **sceneAt**
  - temps : durée écrite, sinon une seconde ; pause et début de phrase respectés
  - les déplacements se cumulent et le même instant donne les mêmes points
  - le déplacement suit l’orientation, et le geste fait tourner le corps
  - interpole entre les temps d’un geste
  - la place écrite l’emporte sur la place déduite
  - déplacement sans geste : pose immobile, origine inconnue, libellé gardé
  - lames : armes écrites, sinon une lame à droite
- **dialogues**
  - porte la réplique sur la pose du combattant qui parle
  - allonge une action sans durée écrite, avec une borne
  - découpe la bulle en lignes bornées
- **dialogues : durée**
  - suit la réplique la plus longue ; la durée écrite l’emporte
  - se tait après l’action
- **bord du plateau (docs/adr/0123)**
  - un déplacement déduit s’arrête au bord
  - un départ écrit dehors est gardé, sans s’éloigner davantage
  - une place écrite dehors est gardée telle quelle
- **bord d’un plateau déclaré**
  - suit sa largeur et sa profondeur

</details>

<details>
<summary><code>src/shared/domain/choreography/scene/setting.test.ts</code> — 7 tests</summary>

- **figurants et décor**
  - seuls les assistants placés sont sur le plateau
  - aller-retour .chore et schéma
  - bornes : 30 éléments, 100 caractères
  - dessinés en 3D, sans effet sur les avertissements ni les combattants
- **figurants et décor : format et bornes (docs/adr/0123)**
  - balises BpmDepart sous Assistant et Decor sous BpmDecors
  - l’éditeur ASL-FFE les ignore sans casser le fichier
  - mêmes bornes que la scène

</details>

<details>
<summary><code>src/shared/domain/choreography/scene/steps.test.ts</code> — 7 tests</summary>

- **déplacement placé à la main**
  - bassin, orientation et niveau suivent les temps
  - sans temps à 100, la dernière place est tenue
  - reprend les temps du déplacement de départ
  - voltes reprises : même sens et mêmes angles que le geste de départ
  - demi-tour seul à gauche, pieds tenus en garde après le dernier temps
  - le réglage s’applique aux temps placés
  - validés par le schéma et gardés par le .chore

</details>

<details>
<summary><code>src/shared/domain/choreography/scene/techniques.test.ts</code> — 19 tests</summary>

- **table des techniques**
  - couvre les libellés par défaut, 2 à 12 temps, paramètres réglés
- **mesure et contact**
  - à mi-action la pointe atteint la zone visée, avec un pas si besoin
  - trop loin : pas borné, « hors de mesure », pas de triche
  - la parade place sa lame sur la lame qu’elle arrête : contact
  - mesure : le buste complète le pas ; le bras ne s’étire jamais
  - parade hors de mesure : pas de contact ; contact tenu autour de la mi-action
  - la parade répond à la main qui frappe
  - feinte : la pointe s’arrête avant la zone
  - coups de pied, de genou, de tête : le corps bouge
  - hors de mesure jugé sur la pointe, orientation comprise
  - frappes simultanées : les deux pointes restent à portée
  - les tailles et actions sur la lame atteignent aussi la zone
  - frapper et parer des deux mains : la frappe compte, l’adversaire y répond
  - trois combattants : la cible écrite est visée, la parade répond à l’attaquant désigné
  - parade à main nue : la main va à la lame ; frappe d’une main sans arme : points finis
  - bras et jambe hors de portée : ramenés et signalés ; côté du geste
  - zones ASL : visées mais signalées non confirmées
  - technique sans geste : libellé gardé, main en garde, pas de frappe
  - une orbite fait tourner la lame et le même instant rend les mêmes points

</details>

<details>
<summary><code>src/shared/domain/choreography/terms.test.ts</code> — 4 tests</summary>

- **vocabulaire**
  - lit les trois colonnes du CSV, sans vides ni doublons
  - fusion : le niveau déjà saisi reste
  - niveau refusé hors des techniques
- **listes par discipline (docs/adr/0027 § 6)**
  - escrime artistique : modèle FFE ; sabre laser : liste ASL

</details>

<details>
<summary><code>src/shared/domain/club/birthdays.test.ts</code> — 9 tests</summary>

- **birthdayOffsetDays**
  - 0 le jour même, ± jours autour
  - gère le passage d’année (31 déc. / 1er janv.)
  - null sans date complète ou invalide
- **isBirthdaySoon**
  - J-3, J, J+3 inclus ; J-4 et J+4 exclus
  - fenêtre à cheval sur le 1er janvier
- **membersWithBirthdaySoon**
  - filtre les actifs, trie du plus proche au plus lointain
- **birthdayTurningAge**
  - âge atteint à l’occurrence la plus proche
  - passage d’année : 31 déc. / 2 janv.
  - null sans date complète

</details>

<details>
<summary><code>src/shared/domain/club/bodyZones.test.ts</code> — 9 tests</summary>

- **zones du corps (docs/adr/0055)**
  - alphabet fermé : neuf lettres reconnues, anciennes zones comprises
  - saisie : bras, jambe, main, manche du sabre, tronc, tête
  - palier (ADR-0058) : A → 1, B → 3, C → 5 ; olympique sans barème → 1
  - zone de touche (ADR-0058) : main, manche → A ; bras, jambe → B ; tronc, tête → C
  - bodyZonesString garde les lettres valides, dans l’ordre, et plafonne
  - combats antérieurs : avant-bras, cuisse, pied restent comptés (ADR-0058)
  - addBodyZones compte chaque zone
- **touchZonesFromBody**
  - déduit A/B/C des zones du corps (ADR-0058)
  - zéro si aucune touche

</details>

<details>
<summary><code>src/shared/domain/club/boutCards.test.ts</code> — 5 tests</summary>

- **cartons des combats du club (ADR-0094)**
  - traduit les types de la tablette
  - construit la chaîne dans l’ordre, types inconnus écartés
  - plafonne la chaîne
  - normalise la valeur relue en base
  - cumule par code

</details>

<details>
<summary><code>src/shared/domain/club/competitionBouts.test.ts</code> — 13 tests</summary>

- **boutPhase**
  - poule, tableau avec tour, autre phase telle quelle
- **convertMatch**
  - deux membres : score, vainqueur, phase, durée
  - adversaire hors club : nom libre, victoire de l’adversaire = sentinelle
  - côté A hors club : le membre B est le seul côté écrit
  - côté A hors club : zones et cartons de A restent vides
  - égalité : pas de vainqueur
  - zones (Sabre Laser) et cartons du membre seulement, côté hors club à undefined
  - match sans touches ni cartons lus : zones et cartons absents (inconnus)
  - écarté : %s _(each)_
- **convertMatches**
  - garde les combats retenus et compte les écartés par motif
- **salves reprises (docs/adr/0056, amendement)**
  - garde les salves des seuls côtés membres
  - côté hors club : pas de salves
  - valeur hors 0–999 écartée (ADR-0056)

</details>

<details>
<summary><code>src/shared/domain/club/competitionImport.test.ts</code> — 10 tests</summary>

- **normalizeName / normalizeLicense**
  - casse, accents, ponctuation et espaces
  - licence : sans espace, en majuscules, vide = absente
- **matchFencer**
  - licence d’abord, même si le nom diffère
  - nom normalisé (accents, casse, ordre nom / prénom)
  - homonymes à années connues : l’année de naissance départage
  - homonymes : ambigu sans année, départagé par l’année de naissance
  - licence différente des deux côtés : pas la même personne
  - inconnu : aucun membre de ce nom
  - choix gardé repris ; membre disparu : retour à la règle ; null : ignoré
- **matchFencers**
  - deux tireurs du fichier sur le même membre : les deux deviennent ambigus

</details>

<details>
<summary><code>src/shared/domain/club/competitionPlan.test.ts</code> — 4 tests</summary>

- **planCompetition**
  - rapproche, convertit, établit le palmarès
  - choix de l’utilisateur : tireur inconnu associé à un membre, tireur ignoré
  - épreuve par équipes : aucun combat retenu
  - tireur de match absent de la liste : match écarté (bye)

</details>

<details>
<summary><code>src/shared/domain/club/competitionStats.test.ts</code> — 11 tests</summary>

- **statistiques d’un combat de compétition (ADR-0100)**
  - zones et cartons du côté membre comptés ; côté hors club ignoré
  - salves du côté membre comptées
- **filterBoutsBySource**
  - salle, compétition, tout
- **opponentOf**
  - membre : son identifiant
  - hors club : clé nom et club normalisés, licence ignorée (ADR-0100)
- **statistiques avec compétitions**
  - bilan : les combats de compétition comptent, pas comme séances
  - face-à-face : adversaire hors club regroupé par clé, avec son nom
  - classement : seuls les membres, jamais l’adversaire hors club
  - pondération : taux pondéré, classement sur ce taux seulement si demandé
  - le coefficient change l’ordre du classement
  - pondération sans compétition : aucun taux pondéré

</details>

<details>
<summary><code>src/shared/domain/club/memberTimeline.test.ts</code> — 6 tests</summary>

- **buildMemberTimeline**
  - combat de compétition marqué dans la forme ; adversaire hors club nommé par clé (ADR-0100)
  - séances : présent (pointé ou combat), absent, planifiée ignorée, remarque, bilan
  - séance archivée (docs/adr/0057) : tenue gardée, jamais tenue écartée
  - séance hors catégorie : masquée si absent, gardée si présent
  - forme : ordre chronologique, fenêtre glissante, combats des autres ignorés
  - fenêtre invalide → 1 au minimum ; défaut 5

</details>

<details>
<summary><code>src/shared/domain/clubPool/clubPool.test.ts</code> — 5 tests</summary>

- **planClubPool**
  - moins de deux tireurs : aucun combat
  - chacun rencontre chacun une fois
  - ignore les doublons
- **nextClubPoolBout**
  - saute les combats dont un tireur est occupé
  - -1 si tous occupés

</details>

<details>
<summary><code>src/shared/domain/clubSimulation/clubSimulation.test.ts</code> — 12 tests</summary>

- **simulation du Mode Club**
  - même graine, même club ; autre graine, autre club
  - séances sur les jours d’ouverture, hors vacances
  - période : 366 jours au plus, dates valides
  - présents et absents : taux global proche du réglage
  - combats entre deux présents distincts, score valide, piste du club
  - bilans de séance : note, points forts / à améliorer, remarques aux présents
  - Sabre Laser : zones A/B/C cohérentes avec le score
  - Sabre Laser : salves générées, entre 0 et le nombre de touches du tireur
  - Fleuret / épée : pas de salves
  - zones du corps (docs/adr/0055) : une lettre valide par touche, tous armes, bras et jambes en tête
  - les meilleurs gagnent plus souvent
  - inventaire et prêts : jamais plus prêté que possédé, retours après le prêt

</details>

<details>
<summary><code>src/shared/domain/competition/competitionColor.test.ts</code> — 4 tests</summary>

- **normalizeCompetitionColor**
  - accepte #RRGGBB et le met en majuscules
  - refuse le reste
- **pickCompetitionColor**
  - tire dans la palette, bornes comprises
  - palette en #RRGGBB valides

</details>

<details>
<summary><code>src/shared/domain/competition/publicStage.test.ts</code> — 1 test</summary>

- **publicStage**
  - en attente, poules, tableau, terminée

</details>

<details>
<summary><code>src/shared/domain/dayPlan/announcedSchedule.test.ts</code> — 6 tests</summary>

- **horaire annoncé (docs/adr/0079 §3, §9)**
  - sans version : null
  - blocs de l’épreuve seulement, dans l’ordre de leur début ; ni auteur ni autre épreuve
  - épreuve absente de la version : aucun bloc, pas d’heures
  - poule : bloc par rang de numéro (comme le planificateur) ; tour : taille, petite finale avec la finale
  - piste : bloc en cours, sinon suivant ; plus rien après le dernier
  - début de chaque poule du tour (feuilles imprimées, docs/adr/0064) : par identifiant

</details>

<details>
<summary><code>src/shared/domain/dayPlan/dayPlan.test.ts</code> — 16 tests</summary>

- **nextPublishedBlocks**
  - première version : le brouillon
  - bloc commencé : garde l’heure annoncée précédente ; jamais publié : son début réel
  - bloc commencé jamais publié : début réel donné, sinon celui du brouillon
  - début réel : premier score saisi des matchs du bloc
  - bloc commencé publié : heure annoncée gardée, pistes réelles (feuille = convocation)
  - bloc passé absent du brouillon : gardé ; bloc à venir disparu : retiré
- **dayPlanMoves**
  - début ou pistes changés ; avancées en tête ; pas de limite en minutes
  - aucune version précédente ou rien de changé : aucune
- **retard et bandeau**
  - bloc à venir : sur le début ; commencé : sur la fin ; non publié : null
  - épreuve : fin estimée − fin annoncée
  - seuil : 15 min par défaut, 1 à 120
  - « Publier » : plan publié et bloc à venir écarté du seuil, ou non publié
  - heures des épreuves déduites des blocs publiés
- **roundLateMinutes**
  - tour : le plus grand retard de ses blocs ; poules d’une épreuve ensemble, tableau par tour
- **pinError**
  - poule : autant de pistes qu’elle en a, distinctes, dans la salle
  - tour : autant de pistes que le bloc ; bloc commencé refusé

</details>

<details>
<summary><code>src/shared/domain/dayPlan/mergedSchedule.test.ts</code> — 1 test</summary>

- **horaire annoncé d’une épreuve répartie (ADR-0119 §9)**
  - chaque jalon vient de la journée qui le joue ; version de la journée du jour

</details>

<details>
<summary><code>src/shared/domain/dayTimeline/competitionDays.test.ts</code> — 5 tests</summary>

- **épreuve sur plusieurs journées (ADR-0119)**
  - §1 : roundSize ne lit que T\<puissance de 2\>
  - §3 : chaque journée va de son from\_round à celui de la suivante
  - §5 : journée du jour, sinon la première
  - §7 : tour hors formule, dates non croissantes, tour commencé
  - §7 : tableau arrêté et tours commencés

</details>

<details>
<summary><code>src/shared/domain/dayTimeline/dayPeople.test.ts</code> — 12 tests</summary>

- **créneaux d’un tireur (docs/adr/0071 §2)**
  - poules tirées : sa poule ; sinon tout le tour ; tableau conditionnel tant qu’il peut y être
  - éliminé : pas de créneau de tableau ; créneau fini : ignoré
- **tireur commun à deux épreuves : alerte seulement (docs/adr/0071 §3)**
  - poules qui se chevauchent : alerte certaine, une par personne et paire d’épreuves
  - repos compris : poules qui se touchent à moins du repos signalées
  - tableau de l’une, poule de l’autre : alerte non certaine ; éliminé : rien
  - personnes différentes (licences différentes) : rien
- **arbitre qui tire (docs/adr/0071 §4)**
  - poule : 20 min avant jusqu’à la fin, certain ; tableau : conditionnel, sans avance
  - arbitre sans lien (autre licence) : rien
  - créneaux qui retirent l’arbitre : poule seulement ; prochain créneau de poule non fini
- **toujours au tableau (docs/adr/0071 §2)**
  - battu dans un match décidé : hors du tableau, avant même la clôture du tour
- **inscriptions de la journée (docs/adr/0071 §1-2)**
  - épreuve individuelle : tireurs non retirés, poule, encore au tableau ou non
  - épreuve par équipes : aucune inscription (hors planificateur)

</details>

<details>
<summary><code>src/shared/domain/dayTimeline/dayReplay.days.test.ts</code> — 1 test</summary>

- **journées rejouées (#2705)**
  - %s : le planificateur donne une fin à chaque épreuve _(each)_

</details>

<details>
<summary><code>src/shared/domain/dayTimeline/dayReplay.test.ts</code> — 6 tests</summary>

- **rejeu d’une journée (#2705)**
  - anonymise : ni identifiant, ni nom, ni date réelle
  - écarte une épreuve sans fin de match
  - sans épreuve terminée : ni épreuve ni date réelle
  - dérive du tableau par vagues : 8 matchs sur 2 pistes, 3 intervalles
  - donne les faits connus à l’instant demandé
  - mesure l’écart au scratch et recalé, et la dérive

</details>

<details>
<summary><code>src/shared/domain/dayTimeline/dayResources.test.ts</code> — 8 tests</summary>

- **dayResourcesOf**
  - état : occupé, puis absent, en pause, tireur, libre
  - priorité : absent avant pause, pause avant tireur ; occupation servie
  - matchs arbitrés et dernier passage
  - candidats : libres, rattachés à l’épreuve, de la bonne arme
  - piste fermée par une fenêtre : hors service
  - tireur : poule en cours seulement ; ni tableau, ni créneau à venir ou passé
  - occupé avant absent ; non libre : pas candidat ; piste en cours fermée : occupée
  - fenêtres : \[début, fin\[ couvrant l’instant seulement (arbitre et piste)

</details>

<details>
<summary><code>src/shared/domain/dayTimeline/dayTimeline.test.ts</code> — 46 tests</summary>

- **dayTimeline : fin estimée (planificateur recalé, ADR-0067 §3)**
  - épreuve à venir : fin après maintenant, poules puis tableau
  - ne place rien avant l’horaire de début
  - épreuve terminée, par équipes ou sans tireur : pas d’estimation
  - journée sans piste : pas d’estimation
  - deux épreuves sur les mêmes pistes finissent plus tard qu’une seule
  - poules réglées figées dans le passé, poule commencée figée à partir de maintenant
  - poule commencée : jusqu’à maintenant + matchs restants × durée unitaire, sur sa piste
  - tableau construit : qualifiés lus sur le premier tour, pas de poules replanifiées
- **dayTimeline : entrée du planificateur (ADR-0067 §3)**
  - tour de tableau commencé : restants répartis sur les pistes de la journée
  - poules tirées non commencées : tailles au planificateur, piste non figée
  - pistes et leurs réservations, arbitres, durées et heure transmis au planificateur
  - taille de poule de la formule absente : défaut 7
- **dayTimeline : pastille (ADR-0067 §4)**
  - phase réglée non enchaînée depuis le seuil : rouge
  - dernier tour réglé d’une formule sans suite : pas de « suite non lancée »
  - phase réglée depuis moins que le seuil, ou pas réglée : rien
  - piste libre et match chargé sans touche : depuis leur première observation
  - statut : terminé, rouge, sinon gris (jamais vert)
  - seuil du poste borné, défaut sinon
  - première observation : gardée tant que présente, oubliée sinon
- **dayTimeline : horaires**
  - horaire annoncé : début, sinon scratch, sinon appel
  - heure locale à une date
- **dayTimeline : faits lus par le moteur**
  - effectif : pointés dès deux, sinon inscrits actifs
  - faits des poules : taille, matchs réglés (fini ou tireur retiré), piste
  - faits du tableau : par tour, petite finale comptée avec la finale, exemptions hors compte
  - formule : un tour de poules et un tableau par défaut, 5 et 15 touches, poules de 7
  - arbitres par arme : un arbitre compté une fois par arme
  - dernière activité : la plus récente du journal et de la session
  - match touché : au moins une touche
  - attentes : piste libre avec travail en attente, match appelé sans touche
  - attentes d'une épreuve, par genre, avec leur première observation
- **indisponibilités datées (#2700, docs/adr/0068)**
  - arbitre « toutes armes » : compté pour chaque arme du jour
  - fenêtres des pistes par numéro, absences des arbitres par arme
  - entrée du planificateur : fenêtres, absences et pistes hors service de l’épreuve transmises
- **vue Plan (#1958, docs/adr/0069)**
  - plan et fin estimée du même appel ; blocs réglés non servis
  - rien de planifiable : plan vide (aucune piste, aucune épreuve en cours ou à venir)
  - repos entre deux tours : appliqué au planificateur
  - repos du poste : 0 à 60 min, défaut 10 sinon
  - alertes du planificateur servies : arbitres insuffisants
- **charge des arbitres par arme (docs/adr/0069 §3)**
  - pistes occupées par arme et créneau, segments fusionnés
  - absences datées : arbitres disponibles réduits sur leur fenêtre ; arme sans arbitre : null
  - bloc commencé sans piste connue : même compte que le planificateur (occupiedBy)
- **tireur dans deux épreuves, arbitre qui tire (#2701, docs/adr/0071)**
  - tireur commun : alerte du plan, le plan ne change pas
  - arbitre qui tire : retiré de la capacité pendant sa poule et 20 min avant (seconde passe)
  - poule décalée par la seconde passe : créneaux de la première, mêmes heures pour tous
  - arbitre qui tire au tableau seulement : alerte souple, rien retiré de la capacité
  - sans tireurs ni arbitres lus : une seule passe, aucune alerte de personne

</details>

<details>
<summary><code>src/shared/domain/dayTimeline/matchSchedule.test.ts</code> — 11 tests</summary>

- **matchTimesOf : poules (ADR-0070 §1)**
  - rang parmi les matchs non réglés × durée unitaire, poule n° → bloc n
  - poule sans bloc (réglée, sans piste) : aucune heure
- **matchTimesOf : tableau (ADR-0070 §1)**
  - vagues sur les pistes du bloc, ordre du tableau, exempts et matchs joués exclus
  - tour commencé sans piste connue : largeur = arbitres occupés ; match en cours sans heure
  - petite finale avec la finale (bloc T2)
- **blockMatchIdsOf (ADR-0079 §5, début réel)**
  - poules par numéro, tours du tableau (petite finale avec la finale), exempts exclus
- **matchScheduleOf : même plan que la fin estimée (ADR-0070 §2)**
  - premier match de chaque poule au début de son bloc ; jamais avant maintenant
  - arbitre qui tire : heures lues dans la seconde passe, celle de getDayTimeline (ADR-0071 §4)
  - épreuve par équipes (hors planificateur) : aucune heure
  - match d’un tour sans bloc (tableau des places, tour non planifié) : aucune heure
  - épreuve absente des faits : aucune heure

</details>

<details>
<summary><code>src/shared/domain/dayTimeline/splitPoolPlanning.test.ts</code> — 6 tests</summary>

- **planificateur : poule dédoublée (docs/adr/0074 §6)**
  - poule tirée sur 2 pistes : exactement 2 pistes consécutives, ⌈28 ÷ 2⌉ × durée unitaire
  - avant le tirage : pistes par poule de la formule ; au plus ⌊n ÷ 2⌋
  - à court d’arbitres : la poule garde ses pistes, alerte referees\_short
- **faits de la journée : poule dédoublée**
  - pistes lues sur la poule, passées au planificateur ; formule lue
  - poule commencée : maintenant + ⌈restants ÷ pistes⌉ × durée unitaire, sur ses pistes
- **heure prévue : le k-ième de sa série (ADR-0070 §1 amendée, ADR-0074 §6)**
  - deux séries : rangs comptés par piste

</details>

<details>
<summary><code>src/shared/domain/dtCalls/dtCalls.test.ts</code> — 6 tests</summary>

- **appels du DT (ADR-0059 §1)**
  - un appel porte un identifiant et l’heure injectée
  - un nouvel appel sur la même arène remplace le précédent ; une autre épreuve non
  - annulation ou acquittement : retire l’appel de l’arène
  - retirer un appel absent ne fait rien (idempotent)
  - appels d’une épreuve, du plus ancien au plus récent
- **pistes du badge « Appel DT » (ADR-0062 §4)**
  - numéros croissants, sans doublon, de l’épreuve seule ; piste inconnue omise

</details>

<details>
<summary><code>src/shared/domain/durations/matchDurations.test.ts</code> — 19 tests</summary>

- **matchDurations (#1965)**
  - valeurs par défaut : poule d’épée 3 min 30, tableau de sabre 8 min
  - score différent : durée proportionnelle (relais 45 touches)
  - sabre laser : 3 min en poule et en tableau, quel que soit le score (#2935)
  - arme C : depuis le chrono et le score, jamais 0
  - priorité : réglage \> historique (≥ 30 matchs) \> défaut
  - clé précise sans valeur : remonte à la clé plus large
  - mélange : suit la formule avec 0, 3, 5, 10 et 20 matchs mesurés
  - fenêtre glissante de 20 matchs
  - match de 25 min (blessure) ou de 10 s : sans effet
  - fourchette : 80ᵉ centile ≥ médiane
  - agrégats : médiane, 80ᵉ centile et nombre par clé, sans donnée personnelle
  - code arme depuis un libellé
  - fin de phase et simulation : même durée pour la même clé
  - fin de phase avec référence : mesuré dès 3 matchs, aberrants exclus
- **paramétrage du poste et historique (#1965, lot 3)**
  - occupation de la piste (début → fin), sinon chrono de la tablette, sinon rien
  - agrégats d’une épreuve : clé arme · sexe · catégorie · score, aberrants exclus, sans donnée personnelle
  - historique : apport d’une épreuve remplacé, fusion pondérée, seuil de 30 matchs
  - réglage du DT posé puis retiré ; validation du paramètre enregistré
  - table de l’écran : clés par défaut, puis réglages et historique

</details>

<details>
<summary><code>src/shared/domain/fencers/ageCategory.test.ts</code> — 3 tests</summary>

- **catégorie d’âge : table FFE 2026-2027 (#2665)**
  - né en %i → %s _(each)_
  - septembre et janvier : même saison, même année de fin
  - avant le 1er septembre : saison précédente (2025-2026, fin 2026)

</details>

<details>
<summary><code>src/shared/domain/fencers/entryRank.test.ts</code> — 13 tests</summary>

- **entryRankValue / entryRankOf : une seule lecture du rang d’entrée**
  - classement %s → %s _(each)_
  - entrant absent : non classé
  - comparateur : classés croissants, non classés après, ordre de l’appelant gardé entre eux
- **serpentin des poules : classé 0 placé comme un non classé**
  - le classé 0 n’est pas tête de poule
  - même répartition qu’un tireur sans classement
- **départage d’une poule à égalité parfaite : le classé 0 ne passe pas devant**
  - classement de poule : classé 3 devant classé 0
  - classement de poule Sabre Laser : classé 3 devant classé 0
- **coupe à la barre « rang d’entrée » (ADR-0040) : 0 vaut rang absent**
  - le classé 3 passe, le classé 0 reste sous la barre
- **tirage du tableau et ordre d’entrée (ADR-0045, ADR-0048) : cohérents**
  - tri au rang d’entrée : classés d’abord, 0 et négatif parmi les non classés
  - ordre d’entrée tiré : 0 tiré au sort avec les non classés
- **tableau des équipes et rang d’entrée d’équipe : 0 vaut non classée**
  - placement : l’équipe classée 0 vient après les classées
  - rang saisi 0 : pas de rang d’entrée
- **KPI : classement initial**
  - le classé 0 est rangé après le classé 3

</details>

<details>
<summary><code>src/shared/domain/fencers/fencerCategory.test.ts</code> — 5 tests</summary>

- **catégorie du tireur (docs/adr/0039)**
  - codes reconnus : U17, M17, Senior, V3 ; inconnus rejetés
  - date de naissance et saison de l’épreuve (1er septembre → 31 août)
  - « Calculer les catégories » : seulement les tireurs sans catégorie
  - libellé court comme les feuilles FFE
  - catégorie de la fille de scission : la plus jeune de la branche, sinon l’origine

</details>

<details>
<summary><code>src/shared/domain/fencers/forfeit.test.ts</code> — 19 tests</summary>

- **hasStartedPoolMatch**
  - aucun match commencé
  - match en cours ou joué
  - match clos par le forfait de l'adversaire : non commencé
  - ignore les matchs d'autres tireurs
- **checkInForfeitReason**
  - DNS si aucun match de poule commencé
  - pas DNS si un match est commencé
- **isDns / statusCode / poolEliminatedAt**
  - DNS uniquement pour un forfait ou médical marqué dns
  - sigle MED, F, X
  - motif de sortie dans « Éliminé en »
- **checkInStatusUpdate**
  - forfait à l’appel : DNS ou motif effacé
  - médical à l’appel : DNS ou motif effacé
  - réactivation : motif effacé
  - exclusion : motif inchangé
- **finalRankLabel**
  - DNS en poules (forfait ou médical)
  - DNF forfait/médical en poules
  - rang conservé pendant le tableau ou sans forfait
- **specialStatusPatch (#1418)**
  - médical / forfait : statut seul
  - exclusion : carton noir seulement si confirmé
- **finalRankLabel carton noir (#1418)**
  - rang null : « - »

</details>

<details>
<summary><code>src/shared/domain/fencers/memberCheckIn.test.ts</code> — 3 tests</summary>

- **memberCheckIn (docs/adr/0051)**
  - normalise la licence : espaces retirés, majuscules
  - retrouve le tireur par la licence normalisée
  - candidats par nom : nom et prénom, prénom facultatif

</details>

<details>
<summary><code>src/shared/domain/fencers/personIdentity.test.ts</code> — 7 tests</summary>

- **personIdentity (docs/adr/0071 §1)**
  - même licence, espaces et casse ignorés : même personne, même si les noms diffèrent
  - deux licences différentes : personnes différentes, même nom et même date
  - une licence absente : nom, prénom et date de naissance (accents, casse, espaces ignorés)
  - tirets et apostrophes ignorés : « Jean-Luc » = « Jean Luc », « D’Artagnan » = « Dartagnan »
  - sans licence : la date de naissance est exigée des deux côtés (homonymes écartés)
  - paires par licence ou par nom, vérifiées par la même règle
  - nom court : initiale du prénom et nom

</details>

<details>
<summary><code>src/shared/domain/fencers/teamEntry.test.ts</code> — 13 tests</summary>

- **catégorie d’équipe**
  - lit l’année de naissance depuis AAAA-MM-JJ
  - moyenne des années de naissance, saison au 1er septembre
  - âge moyen décimal arrondi au-dessus (39,5 ans → 40 → V1)
  - catégories jeunes d’après l’âge de fin de saison
  - une seule date connue : elle sert ; aucune : undefined (catégorie saisie)
  - la date de saison est injectée (pas d’horloge)
- **sexe d’équipe**
  - commun : celui des membres ; différent : mixte
  - indéterminé (undefined) si un sexe manque
- **niveau et libellés**
  - niveaux par défaut du plus faible au plus fort (liste des rapières), le plus grand est le plus fort
  - codes par défaut traduits, libellé saisi tel quel
  - niveau lu d’un texte : rang, libellé saisi ou code traduit, sans casse ni accents
  - rang de regroupement : du plus faible au plus fort, sans niveau en dernier
  - noms des membres en majuscules, séparés par « / »

</details>

<details>
<summary><code>src/shared/domain/fencers/withdrawal.test.ts</code> — 6 tests</summary>

- **planWithdrawal**
  - appel : statut seul, DNS pour un forfait
  - poules : matchs non disputés perdus, motif DNS seulement sans match commencé
  - déjà retiré : refus
  - tableau : match en cours perdu, adversaire inconnu refusé
- **planReinstatement**
  - sans instantané : withdrawal\_not\_found
  - poules : statut et matchs d’avant

</details>

<details>
<summary><code>src/shared/domain/formula/competitionLevel.test.ts</code> — 15 tests</summary>

- **competitionLevel : Domaine, puis Niveau, puis titre**
  - Domaine seul, prioritaire sur Niveau et titre
  - chaque code GREG de Niveau
  - Niveau prioritaire sur le titre
  - Domaine inconnu ou Niveau="X" : le titre est lu
  - motifs du titre, sans casse ni accents, mot entier
  - premier groupe trouvé : international, puis national, puis régional
  - titre du contexte, puis TitreLong ; aucun indice : niveau inconnu
  - parseCompetitionHeader lit Niveau dans federal.level
- **suggestTemplates : modèle d’un autre niveau déclassé**
  - constat des Titans (Niveau="L", Championnat="FFE") : standard en tête, FFE et FIE gardés après
  - épreuve N : les modèles FIE passent après les modèles non contraires
  - modèle déclassé : gardé avec son score et ses raisons
  - épreuve I : les modèles FFE (N) passent après les modèles non contraires
  - épreuve N avec un modèle FFE : celui-ci garde la tête et le point de domaine
  - niveau inconnu : classement inchangé (aucun modèle déclassé)
  - modèles personnels : déclassés dans leur groupe, toujours après les fournis

</details>

<details>
<summary><code>src/shared/domain/formula/customFormulaSettings.test.ts</code> — 14 tests</summary>

- **customFormulaSettings (#1125)**
  - dérive score max, chrono, tours et 3e place de la formule
  - la formule prime sur les réglages par défaut (arme CUSTOM seulement)
  - vainqueurs de poule → poolWinnersOnly
  - règles de qualification par tour et vers le tableau
  - nombre de qualifiés
  - applique la coupure au classement du tableau, égalités retenues
  - règles armes modernes choisies dans la formule : repos dérivé (défaut 60 s)
  - usesModernRules : E/F/S toujours, CUSTOM selon la formule, Laser jamais
  - usesModernRules : rapières en armes modernes par défaut, Sabre Laser si choisi (#1118)
  - resolveCompetitionSettings : rapières respecte thirdPlaceMatch du mode « Tableau normal » (#1441)
- **remoteCustomScoring (#1936)**
  - armes modernes, barème standard : vue olympique (aucun barème envoyé)
  - armes modernes, barème à zones : seules les phases à zones sont envoyées
  - Sabre Laser : barème de la formule conservé
  - autre arme ou rapières : aucun barème

</details>

<details>
<summary><code>src/shared/domain/formula/defaultCustomFormula.test.ts</code> — 1 test</summary>

- **createDefaultCustomFormula**
  - identifiants de phase fixes et distincts, objet neuf à chaque appel

</details>

<details>
<summary><code>src/shared/domain/formula/defaultMaxScores.test.ts</code> — 5 tests</summary>

- **getDefaultMaxScores (#1826)**
  - olympique senior : 5 / 15
  - M9 : 3 / 6
  - M11 et M13 : 4 / 8
  - vétérans : 5 / 10
  - Sabre Laser : 25 / 25 (#2208) ; arme à la carte : comportement historique

</details>

<details>
<summary><code>src/shared/domain/formula/defaults.test.ts</code> — 10 tests</summary>

- **buildDefaultCompetitionSettings**
  - arme olympique individuelle : scores selon la catégorie
  - M9 : 3 touches en poule, 6 au tableau
  - équipe : taille et remplaçants repris
  - Sabre Laser équipe : mode et format
  - Sabre Laser individuel : score max 25 / 25 (provisoire, #2208), 3e place tirée (#2370)
  - Sabre Laser par équipes : pas de 3e place, faute de source (livret 2, XII ; #2370)
  - arme personnalisée : formule et réglages dérivés
- **signature au tableau (#2941)**
  - activée par défaut, à la création comme pour une épreuve sans réglages
- **convergence des défauts (docs/adr/0012)**
  - « À la carte » : 3e place à la création comme au repli ; classement par défaut 9999
- **defaultSettings**
  - mode create et mode fallback

</details>

<details>
<summary><code>src/shared/domain/formula/directEntries.test.ts</code> — 36 tests</summary>

- **entrants d’une phase (ADR-0048)**
  - phase intermédiaire : entrées d’une phase ultérieure écartées (ni répartition, ni qualification)
  - blocs dans l’ordre de « entries », à leur classement ; absents retirés
  - effectif cible : qualifiés = cible − entrées directes présentes
  - ordre d’entrée en blocs : rangs à la suite, ex aequo gardés dans un bloc
  - tour de poules : entrées en tête du serpentin, réservés écartés au premier tour
- **déroulé à plusieurs tableaux (ADR-0048, ADR-0037 et 0042 amendées)**
  - tableau arrêté puis tableau : segment de chaque étape
- **classement final par phase atteinte (ADR-0048)**
  - entrée directe éliminée à sa phase : devant les éliminés du tableau arrêté
- **ordre d’entrée de l’épreuve (ADR-0048 amendée)**
  - gel avec hasard : ex aequo tirés, non classés après les classés, absents écartés
  - sans hasard (aperçu) : par nom ; un ordre figé prime sur le hasard
- **ordre d’entrée provisoire (ADR-0048 amendée)**
  - premier tour d’une formule à entrée initial, ordre pas encore figé
- **serpentin du premier tour : ordre d’entrée, non classés et ex aequo tirés (o.68.1, #2663)**
  - deux graines : deux ordres de non classés (et d’ex aequo) différents
  - les classés gardent leur ordre, quelle que soit la graine
  - même graine, même tirage (ordre et composition des poules)
  - ordre figé réutilisé au retirage, graine ignorée ; pointés après le gel à leur rang
  - ordre proposé par l’écran (ADR-0048 amendée le 2026-12-11) : seuls ex aequo et non classés permutés
  - formule à entrées directes, premier tour sans bloc : tireurs libres dans l’ordre d’entrée
- **entrées par numéros de série et complément de l’effectif (ADR-0082)**
  - **sélection par numéros de série**
    - intervalle, bornes comprises ; bornes absentes : depuis le plus petit, jusqu’au plus grand
    - count : les premiers dans l’ordre d’entrée de l’épreuve, parmi ceux de l’intervalle
    - non classés : jamais pris, même sans borne ni plafond
    - un tireur qui a joué une phase antérieure n’entre plus par son numéro : son ranking est devenu un rang d’entrée
    - phaseEntrants : un bloc par entrée, absents retirés mais comptés dans count
  - **entrée qui complète l’effectif (fill)**
    - nombre = cible − entrées initial présentes − restants du tableau arrêté
    - n FIE présents \< 16 : plus de places complétées ; \> 16 : seuls 16 entrent
    - 0 au plus bas : jamais négatif, même si la cible est déjà atteinte
    - forfait d’une entrée initial : X augmente d’un
    - nombre fixé à la coupe : tableau arrêté clos, un forfait d’une entrée initial ne change plus les X
    - nombre fixé à la coupe : départage des ex aequo à la borne gardé après la clôture
    - null : entrée sans fill, entrée initial, phase sans cible ou sans tableau arrêté avant elle
    - ex aequo à la borne de X : départagés par le classement initial (ties initial\_ranking)
    - phaseEntrants : sans qualifierCount avec fill (la phase précédente donne son effectif)
    - phaseEntrants de la phase suivant la source : les X sont écartés des qualifiés
  - **simulationEntriesOf (simulation sans tireurs)**
    - serials : count places de l’ordre d’entrée ; sans count, la taille de l’intervalle
    - fill : borné par cible − entrées initial − restants du tableau arrêté
    - plage de places : inchangée (to absent gardé)
  - **classement final : entrées serials et fill (ADR-0048, ADR-0082)**
    - directEntrantsAfterStages : numéros de série (FIE, FFE) et X qui complète l’effectif
    - classés avec les restants de la phase atteinte, devant les éliminés du tableau et des poules

</details>

<details>
<summary><code>src/shared/domain/formula/directEntriesIssues.test.ts</code> — 44 tests</summary>

- **tableau qui suit un tableau arrêté (ADR-0048, S2 amendé)**
  - formule mixte A : valide, frise pool-0, tableau, tableau-1
  - tableau complet suivi d’un tableau : refusé
  - « ＋ » : un tableau après un tableau arrêté, jamais après un tableau complet
  - retrait du tableau qui suit : le tableau arrêté va de nouveau jusqu’à la finale
  - opérations du contrat : insertion d’un tableau après un tableau arrêté
  - operationsBetweenV2 : la formule mixte A se reconstruit depuis un tour et un tableau
- **réglages du tableau qui suit un tableau arrêté : phaseSettings (ADR-0036 amendée)**
  - index 0 (défaut) : premier tableau ; index 1 : tableau qui suit
  - étapes closes → rang du tableau courant ; tirage lu par la même entrée
- **entrées directes : validité (ADR-0048)**
  - plage invalide : refus de l’opération et remarque
  - phase désignée : antérieure, tour de poules ou tableau
  - pas de chevauchement entre deux entrées
  - pas de phase qui suit une scission
- **effectif cible et nombre d’entrants (ADR-0048, S3 S4 amendés)**
  - qualification de la phase précédente « tous » exigée
  - atteignable : entrées directes connues plus restants du tableau arrêté
  - pas moins que les entrées directes ; compatible avec la phase
  - S3, S4 : entrants = qualifiés fixés + entrées directes
- **verrou S6 et épreuves par équipes (ADR-0048)**
  - entrées et effectif cible d’une phase commencée ne changent plus
  - effectif cible seul changé sur une phase commencée (pas la première) : refusé par S6
  - formule d’équipe : entrées directes et effectif cible refusés
- **entrées par numéros de série et complément de l’effectif : contrôles (ADR-0082)**
  - **forme d’une entrée (entryShapeIssue)**
    - valides : serials avec bornes facultatives et count, fill d’une phase, ties avec fill
    - ranks et serials ensemble : refusés
    - serials sur une entrée d’une phase : refusé
    - bornes de serials : entiers ≥ 1, to ≥ from ; count entier ≥ 1
    - count sans serials, ties avec serials : refusés
    - fill : sur « initial », avec to, ou autre que true : refusé
    - ties sans to ni fill : refusé ; avec fill : admis
    - setPhase refuse ces formes ; formule stockée : remarque invalid\_entries
  - **entrée qui complète l’effectif : fill (entries\_fill)**
    - formule 23.2 : aucune remarque
    - deux entrées fill dans une phase : refusé
    - fill sans effectif cible : refusé
    - fill sans tableau arrêté juste avant la phase : refusé
    - fill et entrée de plage « to » dans la même phase : l’une et l’autre admises si distinctes
  - **chevauchement (entries\_overlap)**
    - deux intervalles de numéros disjoints : admis
    - intervalles qui se recoupent : refusé (bornes absentes comprises)
    - places et numéros de série de la même source : refusé, quel que soit l’ordre
    - numéros de série et plage d’une phase : sources distinctes, pas de chevauchement
  - **S3, S4 avec count (effectif d’une entrée serials inconnu à l’écriture)**
    - au plus count entrées : 10 + 3 = 13 ne se répartissent pas en poules de 7
    - sans count : taille de l’intervalle ; intervalle ouvert : effectif inconnu, pas de remarque
    - effectif cible : 2 × 16 entrées au plus et 64 restants n’atteignent pas 98 ; moins de entrées que cible
  - **normalizedEntry (setPhase)**
    - garde serials, count, fill et ties ; retire les champs inconnus
    - setPhase : les entrées enregistrées gardent ties, fill, serials et count
  - **verrou S6 : entryKey voit serials, count et fill**
    - entrées identiques : aucun refus
    - serials, count ou fill changés sur une phase commencée : refusé
    - ties d’une entrée changé sur une phase commencée : refusé (setPhase le garde)

</details>

<details>
<summary><code>src/shared/domain/formula/formulaCoherence.test.ts</code> — 6 tests</summary>

- **getCoherenceIssues**
  - épée seniors 5 / 15 : conforme
  - M13 en 5 / 15 : deux écarts, valeurs attendues 4 / 8
  - phase absente : pas de relevé sur elle
  - pas de référentiel pour le laser et « À la carte »
- **getFallbackCompetitionSettings (défauts unifiés)**
  - arme olympique : touches de la catégorie, pas de petite finale
  - Sabre Laser : 25 / 25 (#2208) ; arme à la carte : 5 / 21 (comportement existant)

</details>

<details>
<summary><code>src/shared/domain/formula/formulaCoupled.test.ts</code> — 20 tests</summary>

- **rester dans l’épreuve : grammaire (ADR-0039, E3)**
  - scission par sexe, branches réduites à un tableau : acceptée
  - branche avec des poules : refusée
  - toutes restées : deux branches, Hommes et Dames, seulement
  - critère autre que le sexe : refusé
  - après un tableau arrêté : refusée (tableaux séparés après les poules)
  - branches restées : un seul jeu de réglages du tableau
  - critère changé : « rester dans l’épreuve » retiré hors du sexe
- **reprise de la compétition couplée (ADR-0039, E3)**
  - postPoolSplitCriteria = gender, sans formule enregistrée : scission Hommes / Dames restée
  - flatSettingsOf : mêmes réglages plats qu’aujourd’hui, tableaux séparés gardés
  - aller-retour : réglages plats → formule → réglages plats → formule
  - qualification du tour qui précède la scission restée : celle du tableau
  - formule enregistrée avant E3 (ancienne forme) : relue comme la scission
  - sans place pour la scission (Tour Quest, pas de tableau) : ancienne forme gardée
  - sans place pour la scission (pas de tour de poules juste avant le tableau) : ancienne forme gardée
  - scission sans branche restée : pas de tableaux séparés
  - une branche reste, l’autre part : refusée, pas de tableaux séparés écrits
  - aller-retour de la compétition couplée : postPoolSplitCriteria écrit puis relu
- **opérations sur la compétition couplée (contrat, ADR-0039 E3)**
  - setGeneral postPoolSplitCriteria : scission restée posée, puis retirée
  - setPhase tableau : réglé pour chaque branche restée
  - opérations entre deux formules : couplée ↔ tableau unique

</details>

<details>
<summary><code>src/shared/domain/formula/formulaDraft.test.ts</code> — 7 tests</summary>

- **formulaDraft**
  - sans réglages : repli unifié (5 / 15, poules 5 à 7, pas de 3e place)
  - aller-retour réglages → brouillon → réglages
  - plafond de ${MAX\_POOL\_ROUNDS} tours, aligné sur la validation
  - retirer le tour 2 sur 3 : les qualifiés du tour 3 remontent
  - dernier tour non retirable
  - laser : Tour Quest sans poules → 0 tour, poules ajoutées → 1 tour
  - scission vide : clé retirée

</details>

<details>
<summary><code>src/shared/domain/formula/formulaDraw.test.ts</code> — 18 tests</summary>

- **réglage draw de la phase tableau (ADR-0045, « Modes de tirage »)**
  - absent : strict ; setPhase règle pairs, groups, random ; strict ou null retire la clé
  - valeur inconnue refusée
  - opérations de l’éditeur : le changement de draw devient un setPhase du tableau
  - mode normal : draw ne demande pas le mode expert
  - branche de scission : le tableau d’une branche porte son draw
  - compétition couplée : un seul tableau joué, même draw pour les branches restées
- **aucun réglage plat ne porte draw (ADR-0045, « Éditeur et contrôles »)**
  - réglages plats dérivés sans draw ; un réglage plat garde le draw de la formule
  - épreuve sans formule enregistrée : placement strict
- **S6 : le mode de tirage d’un tableau tiré ne change plus (ADR-0041 amendée le 2026-11-28)**
  - tableau tiré : draw verrouillé
  - tableau pas tiré : draw modifiable
  - compétition couplée : tableau de groupe tiré, draw des branches restées verrouillé
- **paires bornées : drawHeads et drawUpTo (ADR-0045 amendée le 2026-11-28)**
  - setPhase règle drawHeads et drawUpTo ; null les retire
  - valeur non entière refusée par l’opération (invalid\_settings au moteur)
  - contrôle : entiers ≥ 0, avec le tirage par paires seulement
  - lecture : avec pairs seulement ; absent : 0 et jusqu’au dernier qualifié
  - opérations de l’éditeur : bornes en setPhase du tableau
  - compétition couplée : mêmes bornes pour les branches restées
  - S6 : bornes figées une fois le tableau tiré, modifiables avant

</details>

<details>
<summary><code>src/shared/domain/formula/formulaFrieze.test.ts</code> — 17 tests</summary>

- **frise : épée, fleuret, sabre, Sabre Laser**
  - standard : un tour de poules puis le tableau
  - « ＋ » : poules avant le tableau, rien après le tableau
  - tableau proposé en fin de frise seulement quand il est absent
  - insérer un tour en tête décale les qualifiés
  - brique interdite : aucun changement
  - retrait : il reste toujours une phase de combat
  - Sabre Laser : Tour Quest après les poules
  - résumé sur une ligne
- **frise : arme « Autre »**
  - « Classement final » retiré, il est implicite
  - normalisation : premier tableau seul, en dernier ; réglages exécutés inchangés
  - insérer un tour reprend les réglages du tour voisin, tous qualifiés
  - tableau : seulement en fin de frise, et une seule fois
  - retrait : il reste une phase de combat, le dernier tour ne se retire pas
  - nœud d’une phase de la frise
  - résumé sur une ligne
- **simulation de la formule de l’épée… Sabre Laser**
  - 2 tours (24 qualifiés) puis tableau : effectifs simulés
  - poules seules : pas de tableau

</details>

<details>
<summary><code>src/shared/domain/formula/formulaOneFormat.test.ts</code> — 8 tests</summary>

- **une formule, un format (ADR-0036, amendée le 2026-11-30)**
  - flatSettingsOf : mêmes réglages pour toutes les armes, ni customFormula ni Tour Quest absent
  - arme « Autre » d’avant (%s) : relue par legacyFormulaOf, mêmes règles et barème qu’avec la v2 _(each)_
  - arme « Autre » : une customFormula restée à côté de la formule v2 n’est plus lue
  - règle du tableau « Autre » (%s) : lue dans la formule enregistrée, identique à la v1 _(each)_
  - archive .bpm d’une épreuve « Autre » d’avant : réglages JSON bruts relus à l’identique
  - cliquet : ni formulaOf ni flatSettingsOf ne regardent l’arme
- **legacyCustomView (vues v1 de compatibilité)**
  - formule enregistrée : vue dérivée d’elle, même si une ancienne clé reste
  - sans formule : ancienne clé, sinon formule par défaut

</details>

<details>
<summary><code>src/shared/domain/formula/formulaPlacesUpTo.test.ts</code> — 12 tests</summary>

- **réglage placesUpTo de la phase tableau (ADR-0046)**
  - valeurs admises : 4, 8, 16, 32, 64, 128, 256
  - setPhase règle placesUpTo ; null le retire (toutes les places)
  - valeur non entière refusée par l’opération (invalid\_settings au moteur)
  - contrôle : hors des valeurs admises, ou sans « toutes les places », refusé
  - opérations de l’éditeur : le changement de borne devient un setPhase du tableau
  - compétition couplée : même borne pour les branches restées
- **lecture : avec « toutes les places » seulement, aucun réglage plat (ADR-0046)**
  - tableauPlacesUpToOf : borne de la formule ; absente sans formule, sans allPlaces ou sans borne
  - reliquats placesToFence et fifthPlaceMatch (legacy) : non lus
  - réglages plats dérivés sans borne ; « toutes les places » retiré par un réglage plat retire la borne
- **S6 : la borne d’un tableau tiré ne change plus (ADR-0041 amendée le 2026-11-28)**
  - tableau tiré : placesUpTo verrouillé (ajout, retrait, changement)
  - tableau pas tiré : placesUpTo modifiable
  - compétition couplée : tableau de groupe tiré, borne des branches restées verrouillée

</details>

<details>
<summary><code>src/shared/domain/formula/formulaSplit.test.ts</code> — 29 tests</summary>

- **grammaire de la scission (ADR-0039)**
  - « ＋ » : scission en fin de frise après un tour de poules ou un tableau arrêté
  - scission par défaut : par rang, « Tableau A » (16) et « Tableau B » (le reste)
  - toujours la dernière phase : rien ne s’insère après elle, une seule scission
  - pas de Tour Quest avec une scission
  - scission après un tableau jusqu’à la finale : refusée
  - tableau arrêté suivi d’une scission : valide, compte comme arrêté (ADR-0037 amendée)
  - retrait de la scission qui suit un tableau arrêté : le tableau redevient complet
  - retrait d’une phase qui laisserait la scission mal placée : refusé
- **règles de la scission (formulaV2Issues, ADR-0039)**
  - deux branches au moins, chacune avec une phase, sans scission ni Tour Quest
  - libellés non vides et distincts
  - rang : « take » sur toutes les branches sauf la dernière, qui prend le reste
  - sexe : un sexe par branche, distinct
  - catégorie : catégories non vides et disjointes
  - rester dans l’épreuve : refusé hors du critère sexe (étape E3)
  - bornes des phases d’une branche jugées comme celles de l’épreuve
- **opérations sur la scission (ADR-0039)**
  - setPhase règle le critère et les branches ; forme contrôlée
  - removePhase split
  - modèle de branche : phases par défaut de l’arme
  - aller-retour : ajout et retrait d’une scission après les poules
  - aller-retour : tableau complet ↔ tableau arrêté suivi d’une scission
  - aller-retour : tour d’après ↔ scission après le tableau arrêté
  - modification de la scission gardée : setPhase seul ; tableau ajouté avant elle
- **déroulé et lecteurs (ADR-0039)**
  - formulaSteps : étape scission avant les résultats
  - formulaSegment : tableau arrêté puis scission ; après clôture, pas de tableau
  - réglages plats, résumé et simulation ignorent la scission
- **édition de la scission à l’écran (ADR-0039, étape E2b)**
  - modèle de branche lu depuis ses phases
  - critère changé : champs de l’ancien critère retirés, ceux du nouveau posés
  - branche ajoutée : « le reste » par rang, l’ancienne dernière reçoit une part
  - branche retirée : deux au moins, la nouvelle dernière prend le reste

</details>

<details>
<summary><code>src/shared/domain/formula/formulaSteps.test.ts</code> — 5 tests</summary>

- **déroulé dérivé de la formule (ADR-0037)**
  - standard : appel, poules, tableau, résultats
  - tours consécutifs regroupés ; 5 tours
  - 0 tour de poules : le tableau suit l’appel
- **tableau arrêté à N, tours après le tableau (ADR-0037, D2)**
  - déroulé : poules, tableau arrêté, poules des restants
  - partie en cours : avant la clôture, tours d’avant et tableau ; après, plus de tableau

</details>

<details>
<summary><code>src/shared/domain/formula/formulaStripsPerPool.test.ts</code> — 6 tests</summary>

- **réglage stripsPerPool (docs/adr/0074 §1)**
  - absent : 1 ; setPhase le règle ; lu par tour
  - différence de formule : stripsPerPool suit
  - 1 à 4 pistes, 2 tireurs par piste, pas en vagues
- **S6 : pistes par poule d’un tour tiré verrouillées (ADR-0041 amendée le 2026-12-12)**
  - tour tiré : changement refusé ; tour non tiré : libre
- **modèle de formule à poules dédoublées (docs/adr/0074 §9)**
  - enregistré et appliqué : stripsPerPool gardé
  - vagues et poule dédoublée : modèle refusé

</details>

<details>
<summary><code>src/shared/domain/formula/formulaStructure.test.ts</code> — 67 tests</summary>

- **remarques situées (ADR-0041)**
  - formule par défaut : aucune remarque
  - chaque remarque porte un code snake\_case et la clé de sa phase
  - formule entière : phase null
  - message du moteur : une remarque par ligne avec la clé de phase
- **S1 : au moins une phase de combat**
  - formule sans phase, ou réduite à une scission
  - chaque branche, sur la carte de la scission
- **S3 : le nombre fixé suffit à la phase suivante**
  - tour de poules suivi de poules : au moins sizeMin
  - suivi d’un tableau : au moins 2
  - suivi d’un tableau arrêté : plus de stopAt
  - un pourcentage ne bloque pas (avertissement de la simulation)
  - part d’une branche par rang vers sa première phase
- **S4 : le nombre se répartit en poules de sizeMin à sizeMax**
  - 8 qualifiés ne font pas des poules de 5 à 7 ; 10 et 16 oui
  - part d’une branche vers un tour de poules
  - somme des parts sous l’effectif connu
  - splitIssues rend aussi des remarques situées sur la scission
- **têtes de poule (pool\_heads) : remarques S3 / S4 (docs/adr/0043, F4b, ADR-0041)**
  - avant un tableau, avec assez de qualifiés : aucune remarque
  - plus de poules que de qualifiés : remarque bloquante sur le tour (S4)
  - nombre de qualifiés : entier ≥ 1
  - ne qualifie que pour un tableau qui suit le tour
  - un seul qualifié ne suffit pas au tableau (S3)
  - réglage expert : la formule rallume le mode expert
- **S5 : chaque branche finit par une phase qui classe**
  - branche terminée par un tableau arrêté
  - branche : tableau arrêté suivi de poules, valide
- **S6 : phases commencées**
  - rien de commencé, ou structure respectée : aucune remarque
  - une phase commencée ne se retire pas
  - ne change pas de nature, rien ne s’insère avant elle
  - un tour inséré après la dernière phase commencée est permis
- **S6 : la qualification qui mène à une phase commencée ne change plus (ADR-0041, amendement)**
  - tableau tiré : la règle du tour qui le précède est figée, sur sa carte
  - toutes les règles : nombre, pourcentage, têtes de poule, ex aequo
  - règle identique (ex aequo « all » = absent) : aucune remarque
  - phase suivante pas commencée : la règle reste modifiable ; sans formule enregistrée, pas de contrôle
  - tour suivant lancé : la règle du tour précédent est figée, pas celle du dernier tour
- **S6 : la qualification qui sort d’un tour de poules clos ne change plus (ADR-0041, amendement)**
  - tour clos, phase suivante pas commencée : verrouillé dès la clôture, sur sa carte
  - tour non clos (lancé, en cours) : la règle reste modifiable
  - avancement copié (déstructuration, JSON) : le tour clos reste verrouillé (#2353)
  - tour clos, règle identique : aucune remarque
  - seul le tour clos est verrouillé, pas le tour en cours
  - tableau arrêté clos : non concerné (ses réglages restent admis)
  - formulaProgress : porte les tours clos de l’historique, hors énumération
- **formulaProgress : phases commencées d’après l’état de session**
  - rien : aucune phase
  - poules du tour courant lancées, ou tours clos dans l’historique
  - tableau tiré : les tours qui le précèdent sont commencés
  - tableau tiré dans un groupe (tableaux séparés)
  - étape close : tableau arrêté commencé, tour d’après en cours
  - scission faite
  - Tour Quest ouvert
- **avertissements de la simulation (ADR-0041)**
  - poules de moins de 4 tireurs
  - moins de 4 qualifiés
  - plus de la moitié d’exempts au premier tour du tableau (taille automatique)
  - taille de tableau imposée : la taille effective compte
  - plus de 3 tours de poules
- **tour en vagues : poules de 2 à 10 (docs/adr/0043, F4a)**
  - poules de 2 à 10 admises pour « waves » et « waves\_classic »
  - au-delà de 10, ou sous 2 : remarque sur le tour
  - vagues classiques : jusqu’à 15 ; « waves » reste borné à 10
  - borne basse 2 pour ce seul ordre : sous 3, FIE et libre refusés
  - chaque tour jugé avec son ordre : un tour en vagues à côté d’un tour FIE
- **mode expert : briques et réglages**
  - une formule reste valide quel que soit le mode : le jugement ignore le mode expert
  - formule par défaut : simple ; formule des rapières (vagues, binômes) : experte (docs/adr/0043)
  - entrées directes ou effectif cible : réglage expert (docs/adr/0048)
  - ordre des matchs en vagues : réglage avancé (docs/adr/0043)
  - scission, Tour Quest, tableau arrêté
  - réglages avancés : ex aequo, cumul, ordre libre, barème à zones
  - formule rendue par les opérations (aucun expert par défaut)
  - briques proposées : le niveau simple retire Tour Quest et scission
- **S6 : le classement de clôture d’un tour clos ne change plus (ADR-0041 amendée le 2026-12-12, #2735)**
  - dernier tour, tableau tiré : verrouillé
  - tour clos (closePoolRound) : verrouillé dès la clôture
  - tour en cours, non clos : modifiable ; « round » vaut l’absence de réglage

</details>

<details>
<summary><code>src/shared/domain/formula/formulaTeamEntryRanking.test.ts</code> — 4 tests</summary>

- **general.teamEntryRanking (ADR-0044 amendée le 2026-11-28)**
  - setGeneral règle ffe ou entered ; bpm ou null retire la clé (absent : bpm)
  - valeur inconnue refusée (opération, et remarque de la formule)
  - opérations de l’éditeur : setGeneral
  - lecture : formule d’équipe seulement ; absent ou sans formule d’équipe : bpm

</details>

<details>
<summary><code>src/shared/domain/formula/formulaTemplate.test.ts</code> — 28 tests</summary>

- **catalogue fourni (docs/adr/0033)**
  - identifiants uniques, modèles valides, lecture seule
  - un standard par arme × catégorie × type, égal aux défauts de création
  - sans catégorie : standard Senior, jamais le premier du catalogue (M9) (docs/adr/0033, #2684)
  - épée M13 : standard 4 / 8 touches
  - Sabre Laser : standard individuel avec 3e place, par équipes sans (docs/adr/0047, #2370)
  - Sabre Laser : épreuve existante de l’ancien standard sans 3e place = Adaptée (docs/adr/0047, #2370)
  - Sabre Laser : épreuve de l’ancien standard sans formule v2 (réglages plats) = Adaptée (docs/adr/0047, #2370)
  - Sabre Laser individuel : 2 tours avec 3e place, poules seules sans (docs/adr/0047, #2370)
  - Sabre Laser : le standard « bpm » n’est pas un modèle fédéral (docs/adr/0047, #2370)
  - arme « Autre » : standard et Tournoi des rapières, rien d’autre
  - modèles « custom » et « draft » appliqués : formule v2 écrite, jamais customFormula (ADR-0036, 2026-11-30)
  - recherche sans accents ni casse
- **modèles « bpm » retirés en G0 : connus pour l’origine, jamais proposés (docs/adr/0047)**
  - retirés : équipes en relais FIE (Sabre Laser compris), 2 tours et poules seules ; absents du catalogue proposé
  - modèles d’équipe proposés : aucune remarque teamFormulaIssues (#2370, docs/adr/0044)
  - templateForOrigin : fournis, personnels, puis retirés ; withRetiredTemplates sans doublon
  - formulaDeviations : origine retirée = Standard ; sans les retirés, Libre
- **compatibilité, modèles personnels**
  - un modèle « draft » ne s’applique pas à l’arme « Autre », ni l’inverse
  - personnels après les fournis
  - bibliothèque validée : formule hors bornes refusée
  - état : libre sans origine, adaptée avec écart
- **opérations de formule (updateCompetitionFormula)**
  - insère un tour, règle les qualifiés et le tableau, tout ou rien
  - refus : brique interdite, phase inconnue, réglage non modifiable ici
  - arme « Autre » : barème et règles, classement final implicite
  - vue : briques autorisées à chaque position, relevé de cohérence
- **opérations entre deux formules (écran → updateCompetitionFormula)**
  - épée : aucune modification, aucune opération
  - épée : %s _(each)_
  - Sabre Laser : Tour Quest ajouté
  - arme « Autre » : tour ajouté, barème et règles

</details>

<details>
<summary><code>src/shared/domain/formula/formulaTies.test.ts</code> — 4 tests</summary>

- **ex aequo à la barre dans la formule (ADR-0040)**
  - réglage absent : comportement actuel, aucune remarque
  - « initial\_ranking » et « all » : acceptés et gardés sur la règle du tour
  - « barrage » accepté (docs/adr/0049) ; valeur inconnue refusée
  - branche de scission par rang : « take.ties » jugé de même

</details>

<details>
<summary><code>src/shared/domain/formula/formulaV2.test.ts</code> — 17 tests</summary>

- **formule v2 construite à la lecture (épée… Sabre Laser)**
  - %s : mêmes réglages qu’aujourd’hui _(each)_
  - lecture par phase : chaque tour et le tableau
  - formule enregistrée prioritaire sur les réglages plats
- **arme « Autre » : customFormula v1 ↔ v2**
  - %s : aller-retour sans perte, mêmes réglages dérivés _(each)_
  - « toutes les places » de la brique tableau projeté sur les réglages plats (#2013, F4g)
  - lecture par phase : touches du tour 2 distinctes du tour 1
- **qualification vers le tableau (#2013 R1)**
  - règle du tour juste avant le tableau
  - tous qualifiés, sans tableau ou tableau en tête : aucune
  - Tour Quest avant le tableau : aucune
  - épreuve sans formule v2 : réglages plats, aucune qualification en % (comportement historique)
- **ordre des matchs du tour tiré (ADR-0042 : réglages du tour)**
  - réglage du tour dans la formule, sinon le réglage plat
- **départage par vainqueur désigné : tieBreakByVictoryOf (docs/adr/0043, F4e)**
  - armes olympiques et Sabre Laser : toujours, quelle que soit la formule
  - arme « Autre » : par défaut non, oui si la formule le demande (valeur lue)
  - ancienne épreuve rapières (specialMode, sans formule) : lue comme la formule des rapières
- **withFlatSettings : réglages plats reportés dans la formule (ADR-0036 amendée)**
  - scores, durées, tailles des poules (tous les tours), tableau et repos ; le reste gardé
  - structure ou phase absente : null (formule retirée, relue à plat)
  - compétition couplée : tableau des branches restées mis à jour

</details>

<details>
<summary><code>src/shared/domain/formula/formulaV2Operations.test.ts</code> — 27 tests</summary>

- **frise sur la formule v2 (ADR-0036)**
  - mêmes briques autorisées que la frise de l’écran
  - chaque tour se règle séparément (noms v2)
  - anciens noms de l’écran : réglage commun à tous les tours
  - tableau retiré puis remis : réglages enregistrés repris
  - refus : brique mal placée, phase inconnue, réglage d’une autre phase
  - bornes jugées tour par tour
  - arme « Autre » : mêmes opérations, barème du tour 2
  - Sabre Laser : Tour Quest au plus après un tour de poules
- **tableau arrêté à N (ADR-0037, D2)**
  - « ＋ » après le tableau seulement s’il est arrêté
  - tours d’après : formule valide, tours numérotés à la suite
  - arrêt refusé hors puissances de 2 ; 0 : jusqu’à la finale
  - bornes de l’arrêt : 2 et 128 acceptés
  - pas de Tour Quest avec un tableau arrêté
  - dernier tour d’après retiré : le tableau va de nouveau jusqu’à la finale
  - opérations entre deux formules : aller et retour
  - entrée en équipes et répartition par niveau : aller et retour (docs/adr/0043)
  - entrée ou répartition invalide : remarque bloquante sur la formule
  - classement de clôture par cumul : aller et retour, « round » et null retirent, invalide refusé (#2735)
  - filtres du classement final : aller et retour, ordre canonique, vide = retiré (docs/adr/0043, F4d)
  - tieBreakByVictory : posé, retiré par null ou false, aller et retour (docs/adr/0043, F4e)
  - tieBreakByVictory : une valeur qui n’est pas un booléen est refusée
  - filtres du classement final invalides : refus de l’opération et remarque bloquante
  - réglages plats : vainqueurs de poule lus au tour qui précède le tableau
  - setPhase : une entrée garde son départage « ties » (docs/adr/0049) à l’enregistrement
  - setPhase : numéros de série, count et fill enregistrés (docs/adr/0082)
  - setPhase : « fill » sans effectif cible refusé par les remarques de la formule
  - simulationFormulaOf : numéros de série et fill ramenés à des plages de places

</details>

<details>
<summary><code>src/shared/domain/formula/laserMaxScores.test.ts</code> — 4 tests</summary>

- **readLaserMaxScores**
  - ancien repli 5 / 21 : lu 25 / 25
  - poule ou tableau sous 15 : lu 25 ; tableau 21 seul conservé
  - réglage valide, sans limite (0) ou absent : tel quel
  - épreuve par équipes et autres armes : tel quel

</details>

<details>
<summary><code>src/shared/domain/formula/poolRoundIssues.test.ts</code> — 8 tests</summary>

- **contrôles de formule (docs/adr/0083)**
  - refusé sur le premier tour de la formule (aucun tireur issu d’une phase antérieure)
  - admis au 2ᵉ tour et après un tableau arrêté ; false : sans remarque
  - premier tour d’une branche de scission : refusé
  - valeur non booléenne : refusée
  - équipes en relais : refusé (team\_brick\_unsupported)
  - pas de verrou S6 : posé ou retiré sur un tour commencé, ou clos (classement final recalculé)
  - réglage expert
  - opérations : setPhase abandonLast true, false ou null le retire, valeur refusée, aller-retour

</details>

<details>
<summary><code>src/shared/domain/formula/presets/federalTemplates.test.ts</code> — 35 tests</summary>

- **catalogue fédéral : fichiers, saison, référence, statut (docs/adr/0047)**
  - un fichier par règlement et saison, assemblé avec « bpm » dans providedTemplates()
  - saison du document fourni, référence, corps en formule v2, né « à valider »
  - tirage « groups » : aucun modèle fédéral (fie, ffe, asl) ne l’emploie (docs/adr/0045)
  - modèles « bpm » : ni validation ni saison (aucun règlement revendiqué)
  - critères : arme, catégories, type, domaine ; FFE\_2025\_2026 au fleuret seulement (l’épée : federalTemplatesEpee.test.ts) ; ASL individuel
  - un modèle par sexe quand la formule d’un championnat diffère (RS fleuret 21.2/21.3, 24.2/24.3, 25.1/25.2)
- **chaque modèle fourni : aucune remarque bloquante (docs/adr/0047)**
  - templateIssues (formulaV2Issues, teamFormulaIssues compris) : aucune
  - %s : formulaV2Issues et teamFormulaIssues sur des effectifs donnés _(each)_
  - appliqué à une épreuve : formule écrite, état Standard
- **simulation : places tirées du modèle (docs/adr/0046)**
  - simulationFormulaOf porte « toutes les places » et placesUpTo ; customFormulaOf non
- **FIE 2026-2027 : formules et simulation (Règlement d’organisation, août 2026)**
  - mixte B (o.67, o.72, o.89-o.94) : poules de 7 et 6, éliminés réglés par le DT, tableau sans 3e place
  - vétérans individuel (o.118) : aucun éliminé, poule unique sous 10 concurrents
  - équipes, Championnats du monde (o.97-o.99) : tableau seul, 3 + 1, ordre FIE, strict, places jusqu’à 16
  - équipes, Coupe du monde (o.100, o.102.1) : 4 têtes placées puis tirage par paires
  - équipes vétérans (o.119.2) : 3 + 2, relais à 45 touches, 3e place, places jusqu’à 16, rang saisi
- **FFE fleuret 2025-2026 : formules et simulation (RS fleuret, 01-09-2025)**
  - nationale sur 1 jour (18.3, 19.1.2, 19.2.2, 23.1) : 7 ou 6, jusqu’à 30 % d’éliminés
  - CdF M17 / M20 N1 et N2 hommes (21.1-21.2) : poules de 6 ou 5, sans éliminé
  - CdF M17 / M20 N2 dames et N3 hommes (21.3-21.4) : 7 ou 6, jusqu’à 20 % d’éliminés
  - CdF seniors N1 et N2 hommes (24.1-24.2) : tableau sans poule
  - CdF seniors N2 dames (24.3) sans éliminée, N3 hommes (24.4) jusqu’à 20 %
  - Challenge M13 (16.1-16.2) et Fête des Jeunes M15 (17.1.3-17.1.4) : 7 ou 6, sans éliminé
  - équipes seniors N1 et N2 hommes (25.1, 9.2.2) : sans poule, paires, toutes les places, rang saisi
  - équipes seniors N2 dames et N3 hommes (25.2-25.3) : 3e place et places 5 à 8, numéros de série
  - équipes M17 / M20 : ½ finale (20), finale N1/N2 (21.5.1), N3 (21.5.2-21.5.3)
- **ASL 2026-2027 : formule « ASL Compétition » (livret 2, IX à XI)**
  - 15 points, 3 minutes, poules de 8 au plus, tableau avec 3e place
  - épreuve nationale (X.2) : 64 combattants, 8 poules de 8, 64 qualifiés, tableau de 64
  - épreuve internationale (X.3) : open, 64 qualifiés
  - CFSL senior (X.4) et M17 (XI.2) : 40 combattants, 5 poules de 8, tableau de 64
- **catégories absentes (#2371) : aucun modèle M23 ni vétérans FFE**
  - FFE : aucune catégorie vétérans
- **entrées directes et tableau préliminaire (docs/adr/0048)**
  - FIE, mixte A (o.83-o.88) : exemptés, préliminaire jusqu’à 32, tableau de 64 en trois blocs
  - FFE, nationale M17 dames sur 1,5 jour (RS fleuret 19.1.1) : 17 directes et 32 du tableau en 49
  - FFE, nationale M17 / M20 hommes sur 1,5 jour (RS fleuret 19.2.1) : 34 directs et 64 du tableau en 98
  - effectif sous le modèle (#2677) : entrées directes bornées aux présents, tableau sans tireur sauté, tour 2 impossible signalé
  - effectif sous le modèle (#2677) : entrées du rang d’entrée bornées à l’effectif (FIE mixte A, 20 tireurs)
  - effectif du modèle : pas d’avertissement de tour impossible (nationale de 98 en 14 poules de 7)

</details>

<details>
<summary><code>src/shared/domain/formula/presets/federalTemplatesEpee.test.ts</code> — 42 tests</summary>

- **FFE épée 2025-2026 : catalogue (RS épée, 11-09-2025)**
  - ids ffe-2025-2026/epee-\<slug\>, arme épée seule, source et saison du règlement
  - catalogue : modèles épée dans providedTemplates(), modèles fleuret inchangés au fleuret
  - chaque modèle : aucune remarque (formule v2, équipes), sur des effectifs donnés
  - un modèle par sexe seulement quand la formule diffère (RS 21.2/21.3, 19.1/19.2)
  - tirage : strict partout (le RS épée ne prévoit ni paires ni groupes)
- **FFE épée : nationale M17 / M20 hommes sur 1,5 jour (19.2)**
  - applique à M17 et M20 hommes, au-delà de 96 inscrits
  - qualificative : poules à 7 ou 6, jusqu’à 20 % d’éliminés (80 % par défaut)
  - qualificative : 32 directs (rangs 1 à 32, ex aequo par le classement initial), tableau qui qualifie 64
  - nationale : 96, poules à 6, 64 qualifiés, barrage en 5 touches, tableau sans repêchage
  - simulation (150 inscrits) : 96 en 16 poules de 6, 64 au tableau de 64
- **FFE épée : épreuve nationale seniors hommes, qualificative et nationale (23.2, ADR-0082)**
  - épée hommes senior seulement, à valider, article 23.2 et ADR-0082 cités
  - sans remarque bloquante, sur des effectifs de 8 à 300
  - qualificative : poules à 7 ou 6, 70 % qualifiés par défaut (jusqu’à 30 % d’éliminés)
  - tableau de la qualificative arrêté à 64 : il qualifie 64 tireurs
  - nationale : 96, poules à 6, 64 qualifiés avec barrage en 5 touches
  - nationale : top 64 FIE (≤ 1000, au plus 16), 16 premiers FFE (\> 1000), puis X qui complète 96
  - tableau national : sans repêchage, sans entrée ni arrêt
  - simulation (150 inscrits) : 96 en 16 poules de 6 dont 32 directs, 64 au tableau de 64
  - sélection : épée hommes senior, Championnat « FFE », domaine national
  - jamais proposé aux dames seniors, aux M17 hommes, au fleuret ni par équipes
- **FFE épée : nationale M17 / M20 hommes, 96 inscrits ou moins (19)**
  - formule non donnée par le règlement : pas de modèle (ADR-0047, source manquante)
- **FFE épée : épreuves sur 1 jour et championnats individuels**
  - dames (19.1, 23.1) et Semaine de l’épée hommes (18.3) : poules de 7 ou 6, 30 % d’éliminés (70 % par défaut)
  - CdF M17 / M20 N1 et N2 hommes (21.1, 21.2) : poules de 7 ou 6, sans éliminé
  - CdF M17 / M20 N2 dames (21.3) 20 %, N3 hommes (21.4) 25 % d’éliminés
  - seniors : N1 et N2 sans poule (25.1, 25.2), N3 à 20 % (25.3, 25.4)
  - Challenge M13 (16.1, 16.2) et Fête des Jeunes M15 (17.1.3, 17.1.4) : poules de 7 ou 6, sans éliminé
- **FFE épée : poules, tableau et matchs par modèle individuel (RS épée, ADR-0047)**
  - %s (%s) : 84 inscrits _(each)_
  - seniors N1 et N2 (25.1, 25.2) : tableau seul, 100 inscrits → tableau de 128, 99 matchs
- **FFE épée : équipes (relais FIE, 3 titulaires, 1 remplaçant, 45 touches)**
  - tous les modèles par équipes : tableau seul en relais FIE
  - finale seniors N1 et N2 (26.1, 9.2.2) : toutes les places, classement national saisi
  - N3 seniors (26.2, 9.2.1) : 3e place et classement de 5 à 8, numéros de série
  - M17 / M20 : finale N1 et N2 de 8 équipes (21.5.1), N3 de 32 équipes avec 3e place (21.5.2)
- **FFE épée : sélection par suggestTemplates (docs/adr/0047)**
  - épée M17 hommes, Championnat « FFE », 120 inscrits : nationale sur 1,5 jour
  - épée M20 hommes, 90 inscrits : le modèle sur 1,5 jour est écarté, aucun modèle sur 1 jour
  - épée M17 dames, Championnat « FFE » : nationale dames sur 1 jour, jamais le 1,5 jour
  - épée seniors N2 : championnat sans poule ; par équipes M17 N3 : tableau avec 3e place
  - fleuret : aucun modèle épée proposé
  - **motif de championnat « Semaine de l’épée » (18.1), cherché dans le titre**
    - épée hommes %s : le titre « %s » donne le modèle en tête _(each)_
    - sans accent, casse différente, apostrophe droite : même modèle
    - titre de l’en-tête fédéral (sans titre du contexte) : même sélection
    - sans ce titre : plus en tête pour les M17 / M20, sans critère de championnat pour les seniors
    - épée dames : le modèle hommes n’est jamais proposé, même avec le titre

</details>

<details>
<summary><code>src/shared/domain/formula/splitPlan.test.ts</code> — 14 tests</summary>

- **planSplit par rang (ADR-0039)**
  - nombre : chaque branche prend son nombre, la dernière le reste ; rangs depuis 1
  - ex aequo à la borne : gardés dans la branche, comme la qualification
  - ex aequo à la borne, « initial\_ranking » (ADR-0040) : départagés au rang d’entrée
  - pourcentage de l’effectif entrant (arrondi comme la qualification)
  - pourcentage avec ex aequo à la borne
- **planSplit par sexe, catégorie, manuel (ADR-0039)**
  - sexe : champ du tireur ; sans sexe (ou mixte) : manquant
  - catégorie : une ou plusieurs par branche ; sans catégorie : manquant
  - manuel : affectations de l’écran ; tireur non affecté : manquant
- **classement de l’épreuve d’origine après la scission (Q6, Q5 amendée)**
  - rangs renumérotés, égalités gardées
  - les restants partis dans les filles ; éliminés du tableau, puis des poules
- **liste d’appel de l’épreuve d’origine (ADR-0039, #2719)**
  - sans les tireurs passés dans une branche ; sans scission, tous
- **classement final de l’épreuve d’origine (ADR-0039, Q5 d’ADR-0037)**
  - sans les tireurs partis, puis éliminés du tableau arrêté avant ceux des poules
- **simulation de la scission (éditeur de formule)**
  - par rang : nombre, pourcentage, puis le reste
  - sexe, catégorie, manuelle : effectif inconnu avant l’épreuve

</details>

<details>
<summary><code>src/shared/domain/formula/tableauSettingIssues.test.ts</code> — 9 tests</summary>

- **plateIssue (ADR-0078)**
  - sans réglage, ou réglage admis : aucune remarque
  - forme invalide
  - refusée sur un tableau arrêté
  - refusée sur le tableau qui suit un tableau arrêté
  - perdants du premier tour : refusée avec « toutes les places »
  - éliminés des poules : un tour de poules juste avant ; début de branche : jugé avec la scission (branchPlateIssues)
- **branchPlateIssues (ADR-0078) : phases avant la scission comprises**
  - scission juste après un tour de poules : admise
  - scission après un tableau arrêté : éliminés des poules et tableau qui suit refusés
  - remarque déjà donnée par la branche seule : pas répétée

</details>

<details>
<summary><code>src/shared/domain/formula/templateSelection.test.ts</code> — 24 tests</summary>

- **suggestTemplates : écartement (docs/adr/0047)**
  - incompatible par l’arme, la catégorie ou le type : écarté
  - sexe ou tranche d’effectif contraires au contexte connu : écarté ; inconnus : gardés sans point
  - templateMatches : même écartement pour le sexe et la tranche (retour au standard, Q21)
- **suggestTemplates : fournis puis personnels (docs/adr/0033)**
  - un personnel mieux classé reste après les fournis, chaque groupe classé par score
  - sans en-tête fédéral : fournis d’abord aussi
  - seuls des personnels : classés entre eux
- **suggestTemplates : score dans l’ordre des critères (docs/adr/0047)**
  - chaque critère pèse plus que tous les suivants réunis
  - 1 championnat \> 2 domaine \> 3 sexe \> 4 effectif \> 5 catégorie et arme explicites \> 6 validé \> 7 saison
  - saison : deux saisons d’un même règlement, la plus récente passe devant
  - domaine contraire : ne compte pas, sans écarter le modèle
  - à score égal, l’ordre du catalogue décide
  - raisons : critères satisfaits, dans l’ordre d’affichage
  - sexe lu dans l’en-tête fédéral quand le contexte ne le donne pas
- **suggestTemplates : sexe et championnat non reconnu (docs/adr/0047, amendée le 2026-11-28)**
  - championnat non reconnu : pas de point sur le sexe, ni raison « gender »
  - modèle plus loin dans le catalogue : il passe devant le modèle de championnat
  - championnat reconnu : le sexe compte à nouveau
  - modèle sans motif championship : le sexe compte, avec ou sans championnat dans l’en-tête
  - catalogue FFE, en-tête Championnat="FFE", fleuret seniors dames, domaine N : nationale sur 1 jour devant CdF N2 dames
- **championshipMatch : motif comparé sans casse au champ « Championnat »**
  - alternatives, casse et accents ignorés, mot entier
- **suggestTemplates sur le catalogue fourni**
  - sans en-tête fédéral : le standard actuel en tête (ADR-0033, inchangé)
  - en-tête FFE N2, fleuret M17 dames : CdF M17 / M20 N2 dames, avec sa raison
  - en-tête FIE, épée seniors par équipes, Coupe du monde : tirage par paires après 4 têtes
  - en-tête ASL, Sabre Laser seniors, CFSL : version CFSL
  - en-tête sans critère satisfait : le modèle explicite le mieux placé du catalogue

</details>

<details>
<summary><code>src/shared/domain/formula/templateSelectionTitle.test.ts</code> — 4 tests</summary>

- **motif de championnat : champ « Championnat », puis titre de l’épreuve**
  - championshipMatch lit le titre réel, mot entier, sans casse ni accents
  - demi-finale par équipes : le modèle ½ finale passe en tête par le titre (fleuret, même en-tête)
  - épreuve du circuit national (« Epreuve National(e) 3 ») : aucun championnat N3 reconnu
  - titre donné par le contexte (\`title\`) : prioritaire sur celui de l’en-tête

</details>

<details>
<summary><code>src/shared/domain/formula/validateFormulaSettings.test.ts</code> — 9 tests</summary>

- **validateFormulaSettings**
  - réglages par défaut et de repli : conformes pour toutes les armes et catégories
  - bornes : score de poule, tours, tailles de poule
  - ordre des matchs : valeurs connues ; tour en vagues, poules de 2 à 10 (docs/adr/0043)
  - score max du Sabre Laser individuel : 15 à 50 (#2208) ; équipes et olympique : 1-15
  - qualifiés : pas plus de valeurs que de tours suivants
  - formule à la carte : ex aequo à la barre (ADR-0040), « barrage » accepté (ADR-0049)
  - formule à la carte : « têtes de poule » connu, nombre ≥ 1 (docs/adr/0043, F4b)
  - formule à la carte : version, phases, règles de passage, taille de tableau
  - champs jugés : un réglage ancien hors bornes ne bloque pas une autre modification

</details>

<details>
<summary><code>src/shared/domain/journal/projectCompetition.barrage.test.ts</code> — 3 tests</summary>

- **projection : barrage ouvert effacé par la coupe (ADR-0049, amendée le 2026-11-30)**
  - %s retire le barrage ouvert devenu inutile (retrait), garde le barrage clos (appliqué) _(each)_
  - %s garde un barrage ouvert encore exigé (aucun retrait) _(each)_
  - sans coupe ni tirage : le barrage ouvert reste, même après un retrait

</details>

<details>
<summary><code>src/shared/domain/journal/projectCompetition.test.ts</code> — 18 tests</summary>

- **projectCompetition**
  - journal complet seulement s’il commence (après l’appel) par un tirage
  - tableau arrêté clos (ADR-0037) : éliminés sortis, tableau archivé
  - tirage refait sur le même tour : il remplace le précédent
  - score, annulation ; statut spécial : perdant seulement
  - correction avec tableau à refaire : tableau retiré
  - tableau : décision, retrait puis réintégration (match rouvert)
  - tour en vagues : vague, arrêt, remise à zéro au tirage suivant (anciens et nouveaux noms)
- **tableaux séparés après les poules (docs/adr/0024)**
  - un tableau par groupe ; décisions rangées dans leur tableau
  - nouveau tirage d’un groupe : ses décisions seules sont retirées
  - nouveau tirage des poules : tous les tableaux retirés
  - groupe extrait (lot A3) : noté, plus de tableau pour lui ici
  - épreuve séparée : journal complet dès le classement importé
- **projectCompetition : épreuves par équipes (docs/adr/0024, lot E1)**
  - poules d’équipes et rencontres ; journal complet ; nouveau tirage remplace les rencontres de poule
- **projectCompetition : relais et tableau d’équipes (docs/adr/0024, lot E2)**
  - tableau tiré : journal complet ; scores des relais, rencontres décidées, finale formée
  - relais rouvert : résultat et décision retirés, rencontre suivante retirée
  - ADR-0046 : \`table\` rangé avec la rencontre de classement ; ancien événement sans \`table\` = tableau principal
  - remplaçant : tireur changé dans les relais nommés ; nouveau tableau remplace le précédent
  - tirage du tableau (ADR-0045) : rejoué ; événement antérieur sans draw lisible

</details>

<details>
<summary><code>src/shared/domain/journal/scoreAuthors.test.ts</code> — 6 tests</summary>

- **lastScoreAuthors (#2477)**
  - garde la dernière saisie et oublie un score effacé
  - oublie le tableau effacé ou regénéré et la poule retirée, garde le reste
  - tirage refait : oublie les poules du tour et les tableaux, garde les tours précédents
  - tableau d’un groupe : ses seuls matchs
  - correction qui retire le tableau
  - réintégration : oublie la saisie au statut spécial et les matchs de tableau rouverts

</details>

<details>
<summary><code>src/shared/domain/journal/scoreAuthorsScope.test.ts</code> — 2 tests</summary>

- **auteur d’un score (docs/adr/0109)**
  - absent de l’écran public, des tablettes et des PDF
  - présent dans la liste et la matrice des poules, la carte et la saisie du tableau

</details>

<details>
<summary><code>src/shared/domain/match/matchEndValidation.test.ts</code> — 13 tests</summary>

- **validateMatchEnd (spécification Cyrano §4)**
  - %s _(each)_
- **decideMatchWinner**
  - %s _(each)_
  - winnerByScore
- **isAcceptableScore (tablette)**
  - %s → %s _(each)_
- **resolveScoreLimit**
  - %s _(each)_
  - limites FIE issues des réglages par défaut (t.38, t.40, t.42)
  - crossedScoreLimit : franchissement seulement
- **crossedSabreBreak (t.39.1)**
  - %s _(each)_
- **passivityWinner (P-noir)**
  - score, puis classement initial, puis tirage
  - FFE dès M15 : rang du tableau en cours, pas le classement initial de l’épreuve (#2214)
- **passivityUsesTableauSeed (FFE, règlement de l’arbitrage 4.3.2)**
  - tableau dès M15 seulement
- **passivityCardAllowed (t.124.3)**
  - aucun carton P à limite − 1 des deux côtés (14:14, 44:44)
  - limite inconnue, nulle ou infinie : permis

</details>

<details>
<summary><code>src/shared/domain/match/matchPhase.test.ts</code> — 3 tests</summary>

- **matchPhase (#2846)**
  - tableau : taille du tour tirée de l’identifiant
  - poule : numéro connu de la session, sinon identifiant synthétique
  - phase inconnue : rien (l’écran garde « Piste N »)

</details>

<details>
<summary><code>src/shared/domain/match/suddenDeath.test.ts</code> — 34 tests</summary>

- **checkChallengerSuddenDeath**
  - **Déclenchement**
    - se déclenche quand les 2 tireurs ont exactement 10 pts
    - se déclenche si les 2 tireurs dépassent 10 pts
  - **Non-déclenchement**
    - ne se déclenche PAS si un seul tireur a 10+
    - ne se déclenche PAS si personne n'a 10
    - retourne mode null quand pas de déclenchement
- **checkTimeoutSuddenDeath**
  - **Déclenchement**
    - retourne SUPPLEMENTARY\_TIME si scores \< 10 à égalité
    - retourne SUPPLEMENTARY\_TIME si scores = 9 à égalité (sous le seuil)
    - se déclenche même avec égalité à 0-0
    - retourne SUDDEN\_DEATH\_TIMEOUT si scores = 10 à égalité
    - retourne SUDDEN\_DEATH\_TIMEOUT si scores \> 10 à égalité
  - **Non-déclenchement**
    - ne se déclenche PAS si du temps reste
    - ne se déclenche PAS si pas d'égalité (même temps = 0)
- **isValidSuddenDeathTouch**
  - **En mode Mort Subite**
    - Zone C est VALIDE
    - Zone A est INVALIDE (priorité seulement)
    - Zone B est INVALIDE (priorité seulement)
  - **En mode Temps Supplémentaire**
    - Toutes les zones sont VALIDES (A, B, C)
  - **En mode Normal**
    - Toutes les zones sont VALIDES
- **shouldEndMatch**
  - **Mode Normal**
    - termine si score atteint 15
    - ne termine PAS si score \< 15
    - respecte un maxScore personnalisé
  - **Mode Temps Supplémentaire**
    - termine dès qu'il y a un écart de score
    - ne termine PAS s'il y a égalité
  - **Mode Mort Subite**
    - termine si Zone C et écart de score
    - ne termine PAS si Zone C mais égalité
    - ne termine PAS si Zone A/B
- **drawWinner**
  - retourne soit A soit B
  - suit le hasard injecté
  - distribution aléatoire (sur 100 tirages)
- **Constantes et formatage**
  - durée mort subite = 30 secondes
  - durée match = 180 secondes (3 min)
  - formatSuddenDeathTime formate correctement
  - getSuddenDeathRules retourne les règles
- **isSupplementaryTime**
  - retourne true pour SUPPLEMENTARY\_TIME
  - retourne false pour les autres modes

</details>

<details>
<summary><code>src/shared/domain/organizerNotes/organizerNotes.test.ts</code> — 6 tests</summary>

- **organizerNotes**
  - ajoute en tête, horodate, garde la phase, ignore le vide
  - tronque le texte et borne la liste
  - bascule, modifie, supprime
  - compte les incidents et améliorations ouverts
  - filtre par catégorie, statut et texte
  - produit un compte rendu groupé et chronologique

</details>

<details>
<summary><code>src/shared/domain/penalties/cards.test.ts</code> — 55 tests</summary>

- **determineCardType - Système d'escalade FFE**
  - **Groupe 1: Blanc → Jaune → Jaune**
    - 1ère faute Groupe 1 = Carton BLANC (0 point)
    - 2ème faute Groupe 1 = Carton JAUNE (+1 point)
    - 3ème faute Groupe 1 = Carton JAUNE (+1 point)
    - 4ème faute Groupe 1 = Carton JAUNE (+1 point, pas de Noir)
  - **Groupe 2: Jaune → Rouge → Rouge**
    - 1ère faute Groupe 2 = Carton JAUNE (+1 point)
    - 2ème faute Groupe 2 = Carton ROUGE (+1 point)
    - 3ème faute Groupe 2 = Carton ROUGE (+1 point, pas de Noir)
  - **Groupe 3: Rouge → Exclusion**
    - 1ère faute Groupe 3 = Carton ROUGE (+1 point)
    - 2ème faute Groupe 3 = Carton NOIR (exclusion)
  - **Groupe 4: Exclusion immédiate**
    - Refus de combattre = Carton NOIR direct
    - Tricherie = Carton NOIR direct
    - Anti-sportif = Carton NOIR direct
  - **Isolation entre groupes**
    - Les cartons d'un groupe n'affectent pas les autres groupes
- **buildCard**
  - déterministe : identifiant et heure injectés, rien de tiré
  - associe correctement le match et le tireur
  - définit le groupe correct pour chaque raison
  - carton sans groupe (appareil de piste) : ignoré par l’escalade du groupe
- **getReasonsByGroupForWeapon (Sabre Laser)**
  - retourne les 4 groupes
  - Groupe 1 contient les bonnes raisons
  - Groupe 4 contient les exclusions directes
- **getCardsForFencer**
  - filtre correctement les cartons par tireur
  - retourne un tableau vide si pas de cartons
- **isFencerExcluded**
  - retourne true si carton noir reçu
  - retourne false si pas de carton noir
  - retourne false pour un tireur sans cartons
- **Labels français**
  - toutes les raisons ont un label
  - les labels sont en français
- **Dissociation par arme**
  - **getWeaponCardConfig**
    - retourne une config pour chaque arme
    - chaque arme a une config indépendante (pas de référence partagée)
  - **getAvailableReasons**
    - retourne toutes les raisons pour le Sabre Laser
    - retourne des raisons pour l'épée
  - **getReasonsByGroupForWeapon**
    - retourne les 4 groupes pour le Laser
    - retourne les 4 groupes pour l'épée
  - **determineCardType avec weapon param**
    - comportement identique avec ou sans weapon (config actuelle identique)
    - scoreImpact yellow reflète la config arme
    - scoreImpact personnalisable par arme
    - raison non applicable retourne BLANC (0 point)
  - **buildCard avec weapon param**
    - crée un carton avec l'arme courante
    - reste compatible sans weapon param
- **Escrime olympique (%s) : cartons FIE** _(each)_
  - jaune = avertissement, 0 point (t.162.1)
  - 1er groupe : jaune, puis rouge (+1) à chaque nouvelle faute du groupe (t.165)
  - 1er groupe : rouge d'emblée après un rouge du 2e groupe (t.165)
  - 1er groupe : rouge d'emblée après un rouge du 3e groupe (t.165)
  - 2e groupe : rouge dès la 1re faute, puis rouge (t.166)
  - 2e groupe : rouge même après un jaune du 1er groupe
  - 3e groupe : rouge, puis noir à la récidive (t.167)
  - 3e groupe : rouge à la 1re faute même après des rouges du 1er ou du 2e groupe (t.167.1)
  - 4e groupe : noir dès la 1re faute (t.169)
  - aucun carton blanc, quel que soit le motif ou l’historique
  - motifs du tableau t.170 seulement, ni motif du Sabre Laser
  - chaque motif olympique a un libellé français
- **Escrime olympique : motifs propres à une arme (t.170 1.10 et 1.12)**
  - pointe sur la piste : fleuret et épée ; coquille et croisement : sabre
  - motif hors liste (ancien motif du Sabre Laser) : groupe d'origine, escalade FIE, jamais de blanc
- **Sabre Laser et arme à la carte**
  - %s : motifs, groupes, barème _(each)_
  - %s : escalade blanc → jaune, jaune → rouge, rouge → noir _(each)_

</details>

<details>
<summary><code>src/shared/domain/penalties/matchCards.test.ts</code> — 5 tests</summary>

- **matchCardFor (ADR-0104)**
  - motif : type, groupe et points calculés
  - escalade sur les cartons du tireur dans le match seulement
  - type de l’appareil : sans motif ni groupe
  - carton P : élimination directe en escrime olympique seulement
  - refus : motif d’un autre règlement, blanc en escrime olympique

</details>

<details>
<summary><code>src/shared/domain/penalties/refereeCorrection.test.ts</code> — 2 tests</summary>

- **refereeMayCancel (docs/adr/0104 § 8)**
  - dernier carton de son porteur seulement
  - jamais un noir

</details>

<details>
<summary><code>src/shared/domain/places/placeSearch.test.ts</code> — 6 tests</summary>

- **placeSearch**
  - requête : espaces réduits, 3 caractères minimum
  - URL Photon : langue connue ou « default »
  - Photon : nom, adresse, commune
  - Photon : adresse sans nom → nom = adresse
  - Géoplateforme : lieu (tableaux) et adresse
  - réponse invalide → liste vide ; doublons retirés

</details>

<details>
<summary><code>src/shared/domain/planning/dayPlanner.test.ts</code> — 32 tests</summary>

- **splitPools / tableauRounds**
  - répartit en poules équilibrées
  - ne compte pas les exempts
- **planDay**
  - donne une fin estimée à chaque épreuve et occupe les 4 pistes
  - ne met jamais deux blocs sur la même piste en même temps
  - sépare deux tours d’une même épreuve du temps de repos
  - ne commence pas une épreuve avant son scratch
  - respecte les réservations de pistes (#1878)
  - alerte quand aucune piste n’autorise un bloc
  - alerte et réduit les pistes quand les arbitres de l’arme manquent
  - ignore les arbitres d’une autre arme
  - recalage en direct : un retard sur les poules décale le tableau, sans toucher aux blocs commencés
  - les durées mesurées allongent l’estimation
  - épreuve en élimination directe seule, finale sur une piste
  - est déterministe
- **planDay : indisponibilités datées (#2700, docs/adr/0068)**
  - rien n’est placé sur une piste pendant sa fenêtre (échauffement, cérémonie)
  - un bloc ne commence pas sur une piste qui ferme avant sa fin estimée
  - piste fermée jusqu’à nouvel ordre : jamais utilisée
  - toutes les pistes fermées jusqu’à nouvel ordre : alerte « aucune piste »
  - piste hors service pour une épreuve (setStripAvailability) : fermée à cette épreuve seulement
  - arbitres arrivés à 10:00 : la capacité de l’arme baisse avant, alerte « arbitres »
  - bloc figé sans piste connue : ses arbitres sont occupés (ADR-0069 §3)
  - bloc commencé sur une piste fermée ensuite : reste figé, la fenêtre vaut pour la suite
  - piste mise hors service pendant un bloc (setStripAvailability) : le bloc commencé reste figé
  - absence d’une autre arme : sans effet
  - tous les arbitres partis : les blocs restants sont signalés, pas perdus
- **planDay : blocs déplacés (#2702, docs/adr/0079 §4)**
  - pistes imposées et début demandé quand elles sont libres
  - créneau demandé réservé : aucun autre bloc ne s’y place
  - piste prise par un bloc commencé : décalé, jamais refusé, alerte strip\_busy
  - piste fermée : alerte strip\_closed ; heure passée : alerte past
  - tour de tableau avant la fin des poules : décalé au repos, alerte rest
  - durée ⌈matchs ÷ N⌉ × durée unitaire sur ses N pistes ; N arbitres de l’arme (ADR-0074 §6)
  - bloc commencé : épingle ignorée

</details>

<details>
<summary><code>src/shared/domain/planning/localSearch.test.ts</code> — 7 tests</summary>

- **recherche locale du planning (#2704)**
  - ne fait jamais pire que le plan par liste
  - même graine, même plan
  - ne sacrifie jamais la fermeture à l'écart avec le plan publié
  - s'arrête au budget de temps donné par l'horloge injectée
  - ne retarde pas une épreuve dont le DT a déplacé un bloc, ni ne l'aggrave
  - n'aggrave pas un bloc déplacé déjà décalé au départ
  - journée vide : plan vide

</details>

<details>
<summary><code>src/shared/domain/planning/phaseEta.test.ts</code> — 10 tests</summary>

- **median**
  - impair, pair, vide
- **estimatePhaseEta**
  - utilise la médiane des durées mesurées + changement de piste
  - valeur par défaut tant que moins de 3 matchs sont mesurés
  - arrondit les vagues au supérieur et borne les pistes à 1
  - rien à jouer → fin = maintenant
  - ne garde que les durées récentes et valides
- **sequentialWaves (poules sur pistes)**
  - une poule par piste : la plus longue poule fixe la fin
  - plus de poules que de pistes : répartition sur la piste la moins chargée
  - aucun groupe → 0 vague
  - estimatePhaseEta tient compte des pistes pour les poules

</details>

<details>
<summary><code>src/shared/domain/planning/questScheduler.test.ts</code> — 15 tests</summary>

- **calculateFightsPerFencer**
  - calcule l’estimation de BPM (pas une règle officielle)
  - retourne 0 si les paramètres sont invalides
- **generateQuestSchedule**
  - génère un planning sans paires dupliquées
  - chaque tireur effectue exactement K combats (ou K±1)
  - hasard fixé : planning reproductible
  - hasards extrêmes (0 et proche de 1) : planning valide
  - retourne \[\] si moins de 2 tireurs
  - retourne \[\] si fightsPerFencer = 0
  - respecte la contrainte de club
  - respecte la contrainte de région
  - respecte la contrainte de nation
- **validateQuestSchedule**
  - valide un planning correct
  - détecte les doublons
  - détecte une distribution déséquilibrée
  - compte correctement les combats par tireur

</details>

<details>
<summary><code>src/shared/domain/planning/stripPlan.test.ts</code> — 9 tests</summary>

- **normalizeStripPlan**
  - valeurs par défaut pour une entrée invalide
  - trie, déduplique et filtre les pistes indisponibles
- **withStripAvailability**
  - marque et remet en service, liste triée
  - rien ne change : null
- **nextFreeStrip (#1878)**
  - première piste libre dans l’intervalle, hors pistes prises ou indisponibles
  - aucune piste libre dans l’intervalle : null (la poule attend)
- **distributeArenasRoundRobin**
  - tourne sur les pistes disponibles de l’intervalle
  - saute exemptions, matchs joués, matchs incomplets et ceux que le filtre écarte
  - aucune piste : rien ne change

</details>

<details>
<summary><code>src/shared/domain/planning/stripRange.test.ts</code> — 4 tests</summary>

- **stripRange (#1501)**
  - liste les pistes de l’intervalle
  - normalise les bornes invalides
  - répartit en rotation sur l’intervalle
  - computePoolStrips n’utilise que les pistes de l’intervalle

</details>

<details>
<summary><code>src/shared/domain/planning/stripRules.test.ts</code> — 6 tests</summary>

- **stripRules — réservation des pistes (#1878)**
  - par défaut tout est autorisé
  - épreuves autorisées
  - piste de finale : tableau de 8 et moins, pas de poules
  - poules seulement
  - normalisation des entrées invalides
  - ordre : sans piste d’abord, poules, puis petits tableaux

</details>

<details>
<summary><code>src/shared/domain/pools/poolBoutOrder.test.ts</code> — 24 tests</summary>

- **tables officielles (o.69, o.70)**
  - poules de 6 et 7 : tables o.69
  - tables spéciales o.70.3.b, o.70.3.c et o.70.4.b
  - tables 3 à 8 inchangées (non-régression)
  - tables 9 à 12 : première et dernière rencontre de la table d’usage
  - chaque table est un tournoi complet, sans match consécutif dès 5 tireurs
- **detectTeammateGroups**
  - suit l’ordre des critères ; un tireur appartient au premier groupe trouvé
  - ignore la casse et les espaces, pas les valeurs vides
- **planPoolBouts**
  - sans coéquipiers : numéros et ordre identiques à aujourd’hui
  - poule de 6, deux tireurs du même club : n°1 et 2, premier match, table o.69
  - poule de 6, trois paires : (1,2) (3,4) (5,6), chacune tire son premier match entre elle
  - poule de 6, trio + paire : trio en 1-2-3, paire en 4-5, table trio de 6
  - poule de 6, deux trios : 1-2-3 et 4-5-6
  - poule de 6, quatuor : 1 à 4, table quatuor de 6
  - poule de 7, paires : (1,4) (2,5) (3,6), table o.69
  - poule de 7, trio + deux paires : 1-2-3, 4-5, 6-7, table trio de 7
  - autres tailles (o.70.1) : poule de 5, paire en 1-2 ; poule de 8, paire en 2-3
  - table standard de 8 : aucun trio ne tire entre lui d’abord (#2666)
  - table trio de 8 (#2666) : tournoi complet, jamais deux matchs de suite
  - poule de 8, trio (S04, ED M17) : 1-2-3, table trio de 8, entre eux d’abord (#2666)
  - poule de 8 : trio + paire, deux trios, trio + deux paires (#2666)
  - groupe majoritaire (o.70.2) : pas de placement automatique
  - keepPositions : garde les numéros et ne prend la table spéciale que s’ils conviennent
  - ordre libre : rondes de Berger, numéros du serpentin
  - au-delà de 12 tireurs : pas de placement

</details>

<details>
<summary><code>src/shared/domain/pools/poolCompletion.test.ts</code> — 5 tests</summary>

- **statuts de tireur (#1979, lot 4)**
  - retiré : abandon, forfait, exclusion
  - éligible au tableau : ni retiré ni éliminé
  - carton noir : exclusion motivée seulement
- **poule terminée (#1979, lot 4)**
  - match terminé ou tireur retiré : réglé
  - toutes les poules

</details>

<details>
<summary><code>src/shared/domain/pools/poolComposition.test.ts</code> — 6 tests</summary>

- **composePools**
  - identifiants, piste, ordre des matchs et tour conservés
  - refus %# _(each)_
  - un tireur dans deux poules, identifiant répété : refus
- **composePools : poule dédoublée (docs/adr/0074 §1)**
  - « strips » : piste de chaque match en créneaux, première piste en strip
  - refus invalid\_strips %# _(each)_
  - une seule piste : poule ordinaire

</details>

<details>
<summary><code>src/shared/domain/pools/poolDistribution.test.ts</code> — 13 tests</summary>

- **décalage par club (o.68.2) : cas du rejeu, anonymisés**
  - %s : clubs répartis, pas plus de tireurs déplacés que prévu _(each)_
  - club de 5 sur 4 poules : 2, 1, 1, 1 (au plus k mod P poules au plafond)
  - chiffres du rejeu : 2 / 2 / 3 / 4 tireurs déplacés
- **décalage par club (o.68.2) : échanges entre rangs voisins**
  - serpentin pur sans conflit : aucun tireur déplacé
  - un conflit : échange avec le rang suivant (+1)
  - deux conflits croisés : un seul échange, deux tireurs déplacés
  - têtes de poule jamais déplacées, même en conflit
  - tailles du serpentin conservées
  - région après club : jamais au prix du club
  - critères avant le classement : même décalage
  - composition indépendante du tirage des positions
- **décalage par club (o.68.2) : propriétés**
  - épreuves aléatoires : quotas et k mod P tenus, tailles et têtes de poule conservées
  - grande épreuve (300 tireurs, 43 poules, club + région) : rapide et répartie

</details>

<details>
<summary><code>src/shared/domain/pools/poolDraw.test.ts</code> — 11 tests</summary>

- **tirage des poules : fonction unique (#1979, lot 4)**
  - défaut : classement, puis club et région
  - buildPools (MCP) et drawPools (écran) donnent le même tirage par défaut
  - critères de l’écran transmis au MCP : même résultat
  - 3 tireurs : poule unique de 3, ordre 2-3, 1-3, 1-2 ; 2 tireurs : refus (#2666)
  - ni tireur ni poule : aucun tirage
- **répartition par niveau (docs/adr/0043, F4c)**
  - séparation : « par niveau » ajoutée et activée, serpentin inchangé
  - rang : du plus faible (niveau 1) au plus fort, sans niveau en dernier
  - équipes de même niveau regroupées, poule après poule, tailles équilibrées
  - écran (critères + rang) et moteur (distribution) : même tirage
  - rapières : la répartition par le rang du mode spécial et par le niveau du tireur est la même
  - serpentin : distribution absente ou « serpentine » = tirage par défaut

</details>

<details>
<summary><code>src/shared/domain/pools/poolOrchestration.test.ts</code> — 2 tests</summary>

- **heure injectée**
  - applyScoreToPool date la poule et le match
  - applyFencerForfeit date la poule et les matchs perdus

</details>

<details>
<summary><code>src/shared/domain/pools/poolRoundFeasibility.test.ts</code> — 4 tests</summary>

- **poolRoundBlock**
  - SM11 : 4 tireurs pour des poules de 5 au moins → tour impossible
  - assez de tireurs mais aucune répartition entre min et max
  - réalisable : une poule ou plusieurs
  - tailles inconnues ou incohérentes : pas de verdict

</details>

<details>
<summary><code>src/shared/domain/pools/poolRounds.test.ts</code> — 12 tests</summary>

- **getRoundQualifierCount**
  - retourne le nombre pour le tour demandé
  - 0 ou absent = tous
- **selectNextRoundFencers**
  - garde les N premiers et seed = place du tour
  - garde tous les ex-aequo à la coupure
  - écarte abandons / exclusions
  - sans quota : tous les actifs
- **seedFencersFromRanking**
  - nouveau tirage différent du tirage initial
  - tireurs absents du classement précédent en fin
- **mergeRoundRankings**
  - dernier tour puis éliminés, classements de clôture repris tels quels, éliminés marqués
  - conserve les ex-aequo des éliminés
- **selectNextRoundFencers : ex aequo à la barre (docs/adr/0040)**
  - défaut : tous les ex aequo retenus, signalés
  - « initial\_ranking » : quota tenu, départagé au rang d’entrée, places renumérotées

</details>

<details>
<summary><code>src/shared/domain/pools/poolsByRank.test.ts</code> — 19 tests</summary>

- **distributeFencersByRank (docs/adr/0081)**
  - blocs de rangs consécutifs, la poule 1 reçoit les meilleurs
  - poules inégales : les plus grandes en tête (20 en 3 : 7, 7, 6)
  - une poule : tout le monde, dans l’ordre
  - nombre de poules invalide : aucune poule
  - ex aequo : ordre reçu gardé, même à la frontière de deux poules
  - ordre reçu respecté (pas de tri par rang d’entrée)
- **tirage « byRank » (docs/adr/0081)**
  - drawPools : blocs, sans séparation par club (deux clubs alternés)
  - séparation demandée ignorée
  - positions dans la poule et ordre des matchs : ceux du tirage habituel (planPoolMatches)
  - separationOfDistribution : classement seul actif, en tête
  - buildPools (moteur) : répartition de la formule transmise
- **contrôles de formule (docs/adr/0081)**
  - refusé au premier tour de la formule (ordre d’entrée)
  - admis au 2ᵉ tour et après un tableau arrêté
  - scission : admis au premier tour d’une branche et de l’épreuve fille (rang hérité)
  - valeur inconnue : refusée
  - équipes en relais : refusé (team\_brick\_unsupported)
  - entrée en binômes : admis
  - réglage expert
  - opérations : setPhase byRank, null le retire, aller-retour

</details>

<details>
<summary><code>src/shared/domain/pools/preparedPools.test.ts</code> — 3 tests</summary>

- **preparedPoolsApply**
  - sans état, ou tour 1 sans historique : oui
  - SM11 : tour 2 non tiré, tour 1 clos → non
  - historique sans tour suivant (état incohérent) : non

</details>

<details>
<summary><code>src/shared/domain/pools/questRoundRanking.test.ts</code> — 9 tests</summary>

- **calculateQuestRoundRanking (VIII.5)**
  - somme des points Quest avant le taux de victoires
  - à points égaux : nombre de victoires, puis cotation la plus haute
  - à égalité parfaite : moins de cartons, puis classement initial
- **Tour Quest : exclu (Livret 2 ASL VIII.7, docs/adr/0052)**
  - réglage posé : points, victoire, cotation et touches gardés contre l’exclu, exclu dernier
  - réglage absent (épreuve d’avant) : matchs de l’exclu annulés, comme avant
  - match annulé (sans score) contre l’exclu : ignoré même avec le réglage
  - poule ASL Compétition (calculatePoolRankingQuest) : inchangée, matchs de l’exclu annulés
  - poule des armes FIE (calculatePoolRanking) : inchangée, matchs de l’exclu annulés
  - adversaire en forfait ou abandon : règle inchangée avec le réglage (match annulé ignoré, disputé gardé)

</details>

<details>
<summary><code>src/shared/domain/pools/rankingCriteria.test.ts</code> — 9 tests</summary>

- **rankingCriteriaFor**
  - épée / fleuret / sabre : V/M, indice, touches données
  - sabre laser : V/M, points Quest/match, indice, victoires par cotation
- **critères standard : chaque critère de la liste départage réellement**
  - V/M prime sur tout le reste
  - à V/M égal, l’indice départage
  - à V/M et indice égaux, les touches données départagent
  - tous critères égaux : ex aequo (même rang)
- **critères Sabre Laser : même ordre que le tri appliqué**
  - chaque critère a un cas qui ne se départage que par lui
  - la liste reproduit compareQuestRanking sur des paires variées
  - la liste standard n’inclut pas les points Quest

</details>

<details>
<summary><code>src/shared/domain/pools/roundSeeding.test.ts</code> — 14 tests</summary>

- **répartition du tour suivant (Q4, ADR-0036)**
  - cumul des tours : victoires et touches additionnées
  - défaut : classement du tour terminé
  - cumul choisi sur le tour suivant, qualifiés du tour terminé
  - sans formule enregistrée : comportement historique
- **classement de clôture d’un tour par cumul des tours (#2735, ADR-0036)**
  - défaut : tour seul, puis éliminés du tour précédent (comportement actuel)
  - cumul : tireurs du tour classés sur tous les tours, éliminés du tour 1 derrière
  - tour clos, pas encore tiré (poules en cours vides) : même classement
  - premier tour : sans effet ; sans formule : tour seul
  - coupe vers le tour suivant : cumul si le tour est classé par cumul
- **classement par cumul : règles et cas limites (#2735, ADR-0036)**
  - Sabre Laser : points Quest, puis indice, puis touches données (pas de V/M)
  - égalité parfaite sur le cumul : même rang
  - entrée directe au tour 2 (ADR-0048) : ne cumule que les tours joués
  - trois tours, tour 2 classé par cumul : ses éliminés rangés sur le cumul, derrière le tour 3
  - répartition par cumul du tour suivant seule : coupe sur le cumul, clôture sur le tour seul

</details>

<details>
<summary><code>src/shared/domain/pools/sheetExercise.test.ts</code> — 7 tests</summary>

- **checkSheetExercise**
  - feuille juste : aucune case fausse
  - victoire sous le maximum notée W : « V » refusé, et « W5 » au maximum aussi
  - case vide ou fausse signalée, sans la réponse
  - ex æquo : même rang attendu
  - match sans résultat joué et tireur retiré : cases non notées
  - match %s : ses cases ne sont pas notées _(each)_
  - Sabre Laser : rang du classement Quest, différent du classement classique

</details>

<details>
<summary><code>src/shared/domain/pools/splitPool.test.ts</code> — 19 tests</summary>

- **pistes au plus (docs/adr/0074 §1)**
  - ⌊n ÷ 2⌋, entre 1 et 4
- **ordre en créneaux de N matchs sans tireur commun (docs/adr/0074 §2)**
  - ${n} tireurs sur ${strips} piste(s) : chaque paire une fois, créneaux sans tireur commun
  - poule de 8 sur 2 pistes (cas du CD44) : 14 créneaux disjoints, jamais 3 créneaux de suite
  - repos : l’attente la plus longue d’un tireur reste bornée (8 sur 2, 12 sur 3)
  - déterministe
  - k-ième match sur strips\[k mod N\]
- **poule tirée sur ses pistes**
  - orderForStrips : matchs de la poule dans l’ordre des créneaux
  - withPoolStrips : renumérote, piste de chaque match, première piste en strip
  - withPoolStrips sur une piste : poule ordinaire, ordre inchangé, pas de piste par match
  - restripPool : même ordre, chaque match suit sa série (docs/adr/0074 §4)
- **arbitres par série (docs/adr/0074 §5)**
  - chaque match prend l’arbitre de sa série
  - un choix fait à la main sur un match reste ; l’ancien arbitre de la série est remplacé
  - seriesRefereeOf : arbitre de la piste du match ; poule ordinaire : undefined
- **pistes de la préparation (docs/adr/0074 §1)**
  - formule à 2 pistes : pistes consécutives, poule après poule, après les pistes choisies
  - pistes choisies par le DT ; une seule = poule ordinaire
  - poule trop petite : une piste ; à partir de stripStart
  - libellés
- **pistes déduites des matchs (docs/adr/0074 §8)**
  - pistes distinctes, ordre des numéros de match
  - poule ordinaire ou sans piste : aucune

</details>

<details>
<summary><code>src/shared/domain/pools/splitPoolQueue.test.ts</code> — 4 tests</summary>

- **splitPoolQueue**
  - série d’une arène : ses matchs, dans l’ordre des numéros
  - tireurs en piste : ceux des matchs chargés ailleurs
  - match suivant : le premier restant sans tireur en piste
  - pistes d’une poule déplacée : suivantes, sinon consécutives, sinon libres quelconques

</details>

<details>
<summary><code>src/shared/domain/pools/waves.test.ts</code> — 15 tests</summary>

- **Tour en vagues (docs/adr/0043)**
  - **vagues**
    - ${n} équipes (impair) : une équipe au repos par vague, la dernière d'abord
    - ${n} équipes : round-robin complet, toutes les équipes tirent à chaque vague
    - ordre des matchs de la poule suivant les vagues
    - vague suivante lancée seulement quand la précédente est saisie
    - équipe retirée : ses matchs ne bloquent pas la vague
  - **feuilles de la vague active**
    - ne contient que les matchs de la vague, triés par poule
    - pas d’heure annoncée : le rythme des vagues n’est pas planifié (ADR-0079 §9, #2813)
    - vague 0 ou inexistante : aucune feuille
    - exclut les matchs annulés et ceux d’une équipe retirée
    - reprend la piste de la poule
  - **ordre « waves » et « waves\_classic », état de session**
    - isWavesOrder : seulement waves et waves\_classic
    - « waves » : ordre des vagues, toutes tailles de 2 à 10
    - « waves\_classic » : table fixe de la taille (10), sinon vagues calculées
    - poolWavesOf : clé waves, sinon ancienne clé des rapières (alias), sinon rien
    - isPoolRoundFinished : poules réglées, ou vagues arrêtées pour un tour en vagues

</details>

<details>
<summary><code>src/shared/domain/pools/wavesClassicOrder.test.ts</code> — 6 tests</summary>

- **ordre classique des rapières (#1816)**
  - poule de %i : chaque paire une seule fois _(each)_
  - nombre de tours par taille
  - pas de table hors 10 à 15
  - applyClassicOrder renumérote, garde les ids et donne les vagues des tours
  - ordre standard conservé si la poule ne suit pas la table
  - poule sans table inchangée

</details>

<details>
<summary><code>src/shared/domain/printing/printSelection.test.ts</code> — 13 tests</summary>

- **parseNumberSelection**
  - vide : toutes ; numéros, plages, séparateurs « ; », « , » ou espace
  - invalide : texte, plage inversée, zéro, numéro absent
- **formatNumberSelection**
  - plages compactes, ordre et doublons ignorés
- **defaultPrintSelection : selon l’avancement**
  - rien d’imprimé, tout à jouer : toutes (\[\])
  - une partie imprimée à jour : seulement les nouvelles ou modifiées
  - poules finies écartées, sauf si toutes le sont
  - tout imprimé à jour : réimpression des poules à jouer
- **defaultSheetGroups : feuilles de match selon l’avancement**
  - tours entièrement tirés écartés, tableaux de classement compris
  - tour déjà imprimé à jour écarté ; « seulement les nouvelles » coché
  - tout imprimé : les tours à tirer restent proposés, filtre décoché
  - tout tiré : tous les tours (réimpression d’archive)
- **feuilles de match du tableau**
  - feuille réelle : ni exempt, ni tireur manquant
  - état d’un groupe : à tirer sans vainqueur, nouvelles et imprimées

</details>

<details>
<summary><code>src/shared/domain/printing/printing.test.ts</code> — 27 tests</summary>

- **empreinte de la feuille de poule**
  - stable pour une même poule, ordre de la liste des matchs indifférent
  - change quand la poule est rejouée (nouvel identifiant) ou modifiée
  - poule dédoublée : ses pistes comptent, une poule sur une piste garde son empreinte (ADR-0074)
  - ignore les scores saisis après coup : la feuille imprimée reste à jour
  - ignore les aides au remplissage : le score maximum (cases de touches) est hors empreinte
  - piste imprimée : celle de la feuille quand elle diffère de la piste de la poule
  - ordre des matchs de la feuille : un autre ordre change l’empreinte
  - chaîne opaque en base 36 : aucun nom, aucune donnée personnelle
  - référence du document : clé = poule
- **empreinte de la feuille de match**
  - ignore scores et arbitre (laissé en blanc), suit tireurs, piste et code
  - ignore les aides au remplissage : le score maximum (cases de touches) est hors empreinte
  - suit le tour et la place imprimés
  - référence du document : clé = match
  - match du tour suivant : tireur arrivé = feuille nouvelle
- **empreinte de l’arbre**
  - suit les résultats et les tableaux de classement
  - suit l’arbitre affiché dans l’arbre
  - référence du document : clé = tableau (main ou groupe)
  - ordre des matchs indifférent
- **empreinte et heure annoncée (docs/adr/0079 §9)**
  - feuille de poule : sans heure annoncée, empreinte inchangée (stockées intactes)
  - feuille de poule : l’heure annoncée change l’empreinte, et sa republication aussi
  - feuille de poule : republication qui déplace la poule = « à réimprimer »
  - feuille de match : sans heure annoncée inchangée ; avec, suit l’heure du tour
  - arbre : sans heure annoncée inchangé ; l’heure d’un tour change l’empreinte
  - empreinte toujours opaque : aucun instant lisible
- **état d’impression**
  - nouveau, imprimé, modifié
  - revenu au contenu imprimé : de nouveau imprimé, dernière impression rendue
  - synthèse : modifié l’emporte sur nouveau, nouveau sur imprimé

</details>

<details>
<summary><code>src/shared/domain/progress/competitionEnd.test.ts</code> — 5 tests</summary>

- **fin d’une épreuve (docs/adr/0073)**
  - phase réglée : poules et barrages ; le tableau réglé termine l’épreuve
  - épreuve terminée : phase finie ou tableau entièrement réglé
  - formule sans tableau : dernier tour de poules réglé = épreuve terminée (amendement du 2026-12-13)
  - fin de la formule : formule v2 prioritaire, sinon réglages plats
  - formule sans suite terminée : dernier tour réglé ou phase relue « finie »

</details>

<details>
<summary><code>src/shared/domain/progress/competitionProgress.test.ts</code> — 20 tests</summary>

- **competitionProgressOf — épreuve jamais ouverte**
  - sans état : non commencée, pas de compte
- **competitionProgressOf — poules**
  - compte les matchs réglés sur le tour courant
  - poule sans matchs (état incomplet) : rien à décompter, pas d’erreur
  - un match avec un tireur retiré est réglé (poule terminée, ADR poolCompletion)
  - tableau préparé mais poules non closes : la phase reste les poules (question 1)
- **competitionProgressOf — barrages et placement**
  - barrages ouverts : phase placement, compte des matchs de barrage (question 2)
  - classement sans barrage : pas de compte
- **competitionProgressOf — tableau**
  - taille du tableau (T8) et compte des matchs à disputer, exempts exclus
  - consolante décomptée avec la phase tableau
  - tableau par groupes : tous les tableaux comptés
  - exempt du premier tour exclu du décompte
- **competitionProgressOf — phases fixes**
  - pointage et préparation des poules : check\_in, sans compte
  - appel d’un tour suivant : numéro du tour (amendement du 2026-12-13)
  - terminée une fois le classement final édité (phase 6)
- **competitionProgressOf — cas complémentaires (ADR-0062)**
  - phase tableau sans tableau tiré : pas de taille, pas de compte
  - épreuve par équipes : phase déduite de currentPhase (comptes : voir plus bas)
  - écran annexe (phase 7) : phase déduite des tables
- **competitionProgressOf — épreuve par équipes (compte des rencontres)**
  - poule d’équipes : rencontres réglées (finished) sur le total
  - tableau d’équipes : rencontres comptées avec la phase tableau
- **competitionProgressOf — ordre poules, barrages, tableau (réponse 1)**
  - barrages ouverts avec un tableau non terminé : la phase reste le classement

</details>

<details>
<summary><code>src/shared/domain/ranking/abandonLast.test.ts</code> — 16 tests</summary>

- **tireurs concernés (docs/adr/0083)**
  - abandon en cours de poule d’un tireur issu de la qualificative (entrée de phase, restant du tableau)
  - plusieurs : dans l’ordre d’entrée du tour
  - entrée initial (aucune phase jouée avant) : pas concernée
  - forfait, médical à l’appel (DNS) et exclusion : pas concernés
  - abandon au tableau (statut courant seul, poule du tour sans abandon) : pas concerné
  - réintégré (statut courant rendu) : plus concerné
  - réglage absent : aucun
  - réglage à false : aucun, comme absent
  - issu du seul tableau arrêté clos (pas des poules d’avant) : concerné
  - tour pas encore tiré : aucun
- **place au classement final (docs/adr/0083)**
  - juste après le dernier autre tireur de la phase (forfait compris), devant les éliminés d’avant
  - sans placement : classement inchangé
  - originFinalRanking applique la règle après l’ordre des phases (Q5)
  - resultsRanking (écran) : même règle que le moteur
  - un exclu de la phase reste au bas sans rang, derrière les abandons concernés ; les autres renumérotés (F4d)
  - classement du tour inchangé : le classement reçu n’est pas modifié

</details>

<details>
<summary><code>src/shared/domain/ranking/advancement.test.ts</code> — 15 tests</summary>

- **cutAtBar : ex aequo à la barre (docs/adr/0040)**
  - sans ex aequo à la barre : quota tenu, rien à signaler
  - « all » (défaut, réglage absent) : tous les ex aequo passent, quota dépassé
  - « initial\_ranking » : départagés par le rang d’entrée, quota tenu
  - « initial\_ranking » : rang d’entrée égal ou absent → ordre du classement, puis nom
  - rang d’entrée fourni par l’appelant (4e paramètre \`entryRank\`)
  - quota absent ou ≥ effectif : tout le monde passe
  - nombre de qualifiés : règle inchangée
  - « draw » (FIE o.73.2.f) : tirage au sort des ex aequo, hasard injecté, quota tenu
  - « draw » sans hasard (affichage avant la coupe) : tous les ex aequo restent
- **poolQualifierSplit : qualifiés par poule et à l’indice (docs/adr/0076)**
  - pool\_winner : 1 par poule, 0 à l’indice
  - pool\_heads : rangs de poule pris en entier, reste à l’indice (ADR-0043)
  - percentage, fixed\_count, fixed\_bracket, all, sans règle : tous à l’indice
  - formule sans suite (pas de règle, aucun qualifié) : 0 et 0
  - tableau pas encore tiré (aucun qualifié réel) : par poule d’après la règle
  - pool\_heads, qualifiés réels moins nombreux que la règle : par poule inchangé, 0 à l’indice

</details>

<details>
<summary><code>src/shared/domain/ranking/barrage.test.ts</code> — 7 tests</summary>

- **poule de barrage (docs/adr/0049)**
  - deux ex aequo : un match ; trois : tous contre tous ; 5 touches ; rang d’entrée retiré
  - classement V/M puis TD-TR ; égalité absolue tirée au sort par le hasard injecté
  - coupe à la barre en « barrage » : ordre du barrage clos, sinon tous les ex aequo restent
  - entrée directe : « ties » d’une phase bornée seulement ; « all » et « draw » refusés
  - épreuve par équipes : barrage refusé (team\_brick\_unsupported)
- **barrages de l’état : un par coupe (ADR-0049, amendée le 2026-11-29)**
  - liste relue, ancien emplacement unique relu, barrage en cours, barrage d’un match
  - ordres d’une phase mis bout à bout ; résolution par phase et barre

</details>

<details>
<summary><code>src/shared/domain/ranking/blackCardRanking.test.ts</code> — 11 tests</summary>

- **isBlackCarded**
  - exclusion avec motif black\_card uniquement
- **applyBlackCardRanking**
  - sans carton noir : liste inchangée
  - le 2e exclu : 3e-\>2e, 4e-\>3e, 5e-\>4e, exclu en bas sans rang
  - le vainqueur exclu : tous remontent
  - le dernier exclu : les autres gardent leur rang
  - ex aequo 3e derrière un exclu : départagés par le classement du tableau
  - ex aequo 3e AU-DESSUS de l'exclu : inchangés
  - plusieurs cartons noirs
  - idempotent
  - prédicat : tout exclu au bas sans rang (classement final générique, ADR-0043, F4d)
  - exclu simple (sans carton noir) : rang conservé

</details>

<details>
<summary><code>src/shared/domain/ranking/finalRanking.test.ts</code> — 10 tests</summary>

- **finalRanking**
  - sans tableau : classement des poules, rangs 1…n, « Poules »
  - tableau puis éliminés des poules dans l’ordre des poules
  - 3es ex aequo : les éliminés des poules suivent le nombre de lignes du tableau
  - tableau arrêté : rangs du classement final, ex aequo compris, « Tableau de N »
  - carton noir : rang perdu, en dernier, les suivants remontent
  - égalités du tableau gardées sans exclu : 3es ex aequo, puis 5e
  - rang des poules gardé, égalités comprises (XML fédéral) ; l’exclu reste au bas sans rang
  - exclu, même après son entrée au tableau : au bas sans rang, les autres renumérotés (FIE o.74)
  - exclu parmi les non-qualifiés (motif autre que le carton noir) : au bas sans rang
  - statut rafraîchi : le tireur figé est remplacé, le rang reste

</details>

<details>
<summary><code>src/shared/domain/ranking/poolHeads.test.ts</code> — 14 tests</summary>

- **poolHeadsCut : count 4**
  - 1 poule : les 4 premiers
  - 2 poules : A1, B1, A2, B2, donc au tableau A1–B2 et B1–A2
  - 2 poules : le croisement tient même si un 2e devance un 1er du général
  - 3 poules : les 3 premiers et le meilleur deuxième du général
  - 4 poules : les premiers, dans l’ordre du général
  - équipe retirée : écartée, rangs de poule renumérotés
- **poolHeadsCut : autres nombres et poules en surnombre**
  - count 6 sur 2 poules : trois rangs de poule complets, rang par rang
  - count 5 sur 2 poules : A1, B1, A2, B2 puis le meilleur 3e du général
  - plus de poules que de qualifiés : seuls les meilleurs premiers de poule passent
  - getAdvancementCount : count
- **poolHeadsCut : ex aequo à la barre (ADR-0040) sur le dernier rang de poule**
  - 'all' (par défaut) : tous les ex aequo passent, le quota est dépassé
  - 'initial\_ranking' : départagés par le rang d'entrée, le quota est tenu
  - 'draw' : tirage au sort avec le hasard injecté, le quota est tenu
  - pas d’ex aequo à la barre : rien à proposer

</details>

<details>
<summary><code>src/shared/domain/ranking/rankingFilters.test.ts</code> — 14 tests</summary>

- **filterRanking : renumération depuis 1, ex aequo gardés**
  - sans critère : classement rendu tel quel, y compris sans valeur connue
  - un critère : seuls les classés qui le passent, rangs depuis 1
  - critères cumulables
  - un classé sans valeur connue ne passe aucun critère retenu
  - ex aequo conservés et renumérotés : 1, 1, 3
  - ex aequo conservés : le suivant d’un groupe garde le rang de sa position
  - lignes sans rang (carton noir) : gardées sans rang, derrière les classés
  - ne modifie pas le classement d’origine
- **critères de la formule**
  - liste valide : critères connus et distincts
  - normalisation : ordre canonique, sans inconnu ni doublon
  - critères proposés et admis : la formule, plus le sexe d’une épreuve mixte (#2734)
  - un filtre posé hors des critères proposés est ignoré
  - valeurs proposées : catégories dans l’ordre des âges, sexes M F X, niveaux croissants
  - valeurs d’un tireur

</details>

<details>
<summary><code>src/shared/domain/ranking/rankingOrigin.test.ts</code> — 24 tests</summary>

- **rankingOrigin**
  - sans formule : aucune ligne
  - un tour puis un tableau sans match pour la 3e place : 3es ex aequo, éliminés en poules
  - match pour la 3e place ; toutes les places, bornées ou non
  - deux tours, le second cumulé (#2735) : éliminés du tour 2 sur le cumul, puis du tour 1
  - deux tours, second tour seul (défaut) : pas de cumul
  - un tour qui qualifie tout le monde n’élimine personne : pas de ligne
  - sans tableau : le dernier tour donne les places, même s’il qualifie tout le monde
  - tableau arrêté suivi d’un tableau (ADR-0048) : tableau final, arrêté, départage une fois
  - tableau arrêté suivi d’un tour de poules (ADR-0037) : ordre des phases, du dernier au premier
  - Sabre Laser : critères Quest ; Tour Quest seul : classement du Tour Quest
  - scission et exclus : en fin de liste
  - cumul réglé au premier tour : sans effet (ADR-0036)
  - scission en compétitions filles (ADR-0039) : l’épreuve d’origine ne décrit pas le tableau des branches
  - tableau arrêté puis scission (ADR-0037) : éliminés du tableau, puis des poules
  - compétition couplée (branches restées, ADR-0039) : tableau des branches, chacune classée à part
  - répartition du tour suivant par cumul (\`seeding\`) : classement de clôture du tour seul (ADR-0036)
  - cumul avec entrées directes (ADR-0048) : signalé ; sans cumul, rien
- **poolRankingOrigin : classement général des poules (#2746)**
  - sans formule ou sans tour de poules : aucune ligne
  - un tour : classement des poules, sans tableau ni exclus
  - défaut : tous les tours ; clôture du dernier (cumul), puis éliminés des tours d’avant
  - tour courant : limité aux tours joués ; un tour qui qualifie tout le monde donne les places
  - tour terminé consulté : sa clôture seule ; Sabre Laser : critères Quest
  - cumul avec entrées directes (ADR-0048) : signalé comme au classement final
  - effectif cible de la phase suivante (ADR-0048) : le tour « tous » élimine quand même

</details>

<details>
<summary><code>src/shared/domain/ranking/resultsRanking.test.ts</code> — 5 tests</summary>

- **resultsRanking**
  - classement complet : le tableau, puis les non-qualifiés dans l’ordre des poules
  - un exclu du tableau : au bas sans rang, les autres renumérotés
  - tableaux séparés : le groupe affiché et ses non-qualifiés seulement
  - épreuve scindée : sans les tireurs partis dans une branche
  - tableau arrêté : restants, éliminés du tableau « Tableau de N », puis les autres

</details>

<details>
<summary><code>src/shared/domain/ranking/splitGroups.test.ts</code> — 14 tests</summary>

- **splitCompetition**
  - propose un titre par défaut
  - copie les paramètres sans le mode couplé et lie la compétition source
  - borne le score de poule et normalise une date sérialisée
  - extrait et renumérote le classement du groupe
  - prépare les données tireur avec le rang après poules et pointe les non-pointés
  - remappe les tireurs en conservant les stats de poule
- **tableaux séparés (docs/adr/0024)**
  - planSplitGroups : groupes triés, mixte et groupes extraits écartés, rangs renumérotés
  - filterSplitGroup : groupe affiché, ou groupes extraits écartés
  - identifiants préfixés par le groupe, sans double préfixe
  - lecture de tous les tableaux : racine et groupes
  - reprise : groupe d’un tableau tiré à la racine, d’après ses tireurs
- **extraction d’un groupe (docs/adr/0024, lot A3)**
  - refus : sans tableaux séparés, groupe extrait, tableau tiré, groupe absent
  - projection de départ : phase Classement, sans poules ni tableau
  - classement importé : statistiques de l’épreuve d’origine, sinon rangs seuls

</details>

<details>
<summary><code>src/shared/domain/ranking/tableauRanking.test.ts</code> — 20 tests</summary>

- **computeMatchProgress**
  - renvoie null sans poule ni tableau
  - compte les matchs de poule terminés
  - retombe sur le tableau quand il n’y a pas de poule
  - tableau terminé avec un exempt : pas plus de matchs faits que de matchs à jouer (15/14)
  - compte les tours suivants dont les tireurs ne sont pas encore connus (#1817)
- **computeEffectiveTableauRanking**
  - garde le classement tel quel sans option
  - ne garde que le groupe actif et renumérote
  - exclut les groupes déjà extraits dans une compétition séparée
  - formule v2 (épée) : % de qualifiés vers le tableau, égalité à la coupe gardée (#2013 R1)
- **tableauCut : ex aequo à la barre du tableau (docs/adr/0040)**
  - réglage de la formule par défaut : tous les ex aequo ; simulation des ex aequo
  - « ties » de l’écran ou de la commande : prime sur la formule
- **rankingOfDrawnTableau : coupe figée par le tableau tiré (docs/adr/0040)**
  - ex aequo absents du tableau retirés ; les autres tireurs gardés
  - sans ex aequo à la barre ou sans tableau : classement inchangé
- **tableauRankingOfScreen : classement, PDF et résultats de l’écran (docs/adr/0040)**
  - avant le tirage : choix de l’écran, sinon la formule
  - tableau tiré : coupe figée par le tableau, même si le choix est perdu (rechargement)
- **tableauCut : têtes de poule (pool\_heads, docs/adr/0043, F4b)**
  - épreuve non rapières : règle de la formule v2, 4 qualifiés croisés
  - épreuve du mode spécial : la formule « têtes de poule » donne les demi-finales
  - épreuve du mode spécial : sans « têtes de poule », mode hérité « semis » (valeur par défaut) ou toutes les équipes
  - épreuve du mode spécial : la formule prime sur le mode hérité
  - ex aequo à la barre : proposés, choix de l’écran appliqué

</details>

<details>
<summary><code>src/shared/domain/ranking/tieBreak.test.ts</code> — 2 tests</summary>

- **allowsVictoryTieBreak**
  - vrai pour laser, épée, fleuret, sabre et rapières
  - faux pour arme à la carte hors rapières

</details>

<details>
<summary><code>src/shared/domain/rapieres/rapieresAge.test.ts</code> — 8 tests</summary>

- **rapieresAge**
  - lit l’année de naissance depuis AAAA-MM-JJ
  - applique les tranches d’âge de la saison (âge atteint en 2027, fin de saison, #2665)
  - catégorie d’équipe = moyenne des années de naissance des deux tireurs
  - âge moyen décimal arrondi au-dessus (#1864)
  - année de naissance seule compte, pas la date (#1864)
  - une seule date connue : elle sert ; aucune : catégorie saisie
  - sexe d’équipe : M, F, mixte ; indéterminé si un sexe manque
  - abréviation de catégorie pour la colonne « Cat. » des poules (#1864)

</details>

<details>
<summary><code>src/shared/domain/rapieres/rapieresEntry.test.ts</code> — 10 tests</summary>

- **niveaux des rapières comme niveaux de la formule**
  - 1 = débutant, 2 = intermédiaire, 3 = expert (le plus grand est le plus fort), et retour
- **rapieresTeamEntry : composition → champs du tireur**
  - membres, niveau, catégorie (moyenne des naissances) et sexe mixte
  - HANDI devient le marqueur handicap, plus une catégorie
  - sans date de naissance : catégorie saisie des membres
  - membre sans nom : non écrit
- **withLegacyTeams : champs du tireur de préférence, sinon l’ancienne clé de session**
  - le tireur porte la composition : elle prime sur la session
  - tireur sans composition : la session (alias de compatibilité) ; sans rien : inchangé
  - la catégorie et le club du tireur priment ; aucune écriture (copie)
- **catégorie d’équipe : ancienne épreuve figée, nouvelle épreuve sur la table FFE (#2665)**
  - ancienne règle : vétérans sur l’année de début de saison, jeunes inchangés
  - épreuve enregistrée (clé de session) : SENIOR comme avant ; import d’une nouvelle : V1

</details>

<details>
<summary><code>src/shared/domain/rapieres/rapieresSemifinals.test.ts</code> — 6 tests</summary>

- **rapieresSemifinalists**
  - 2 poules : croisement A1–B2 et B1–A2, ordre de tête de série
  - 3 poules : 1res + meilleure 2e du général, ordre du général
  - 4 poules : les 4 premiers de poule
  - 1 poule : les 4 premières de la poule
  - plus de 4 poules : pas de scénario
  - équipe retirée : écartée, rangs de poule renumérotés

</details>

<details>
<summary><code>src/shared/domain/rapieres/tableauQualifiers.test.ts</code> — 4 tests</summary>

- **qualification (mode de tableau hérité)**
  - mode %s : toutes les équipes au tableau _(each)_
  - mode semis : 4 équipes
  - équipe retirée exclue
  - réglages : petite finale sauf en normal, toutes places en « all »

</details>

<details>
<summary><code>src/shared/domain/referees/dayAttendance.test.ts</code> — 3 tests</summary>

- **arbitres de la journée (#2497, docs/adr/0112)**
  - sans liste : toutes les épreuves ; avec liste : celles-là seulement
  - pointage non géré par la journée : rien à reporter
  - épreuve retirée : refus si affectation en cours, fiche gardée si historique

</details>

<details>
<summary><code>src/shared/domain/referees/refereeAutoAssign.test.ts</code> — 15 tests</summary>

- **autoAssignReferees**
  - exemple de l’issue : chaque poule a un arbitre neutre, même arbitre pour toute la poule
  - ignore les arbitres occupés dans une autre épreuve et diagnostique le manque
  - garde l’arbitre verrouillé à la main
  - tableau : neutralité sur les deux tireurs, un arbitre par match du tour
- **autoAssignReferees — réutilisation et matchs de tableau (#1979, ADR-0014)**
  - sans reuseReferees : un arbitre pour deux poules simultanées → une poule en manque
  - avec reuseReferees : le même arbitre enchaîne les deux poules
  - réutilisation sans lever la neutralité : arbitre du club de la poule jamais choisi
  - accepte des matchs de tableau réduits (TableauMatch : round, position, arena)
- **matchs verrouillés (docs/adr/0084 §5)**
  - poule dédoublée : tenu sur une piste, jamais posé sur l’autre
  - poule dédoublée : même arbitre verrouillé sur deux pistes, une seule
  - poule dédoublée : le verrou donne le principal de la piste du match
  - tenu dans sa poule : reste candidat assistant pour elle, pas ailleurs
  - manque : arbitres compatibles listés
- **résolution commune de plusieurs épreuves (docs/adr/0114)**
  - neutralité propre au créneau
- **shareReferees (docs/adr/0114)**
  - partage complet quel que soit l’ordre

</details>

<details>
<summary><code>src/shared/domain/referees/refereeAutoAssignRoles.test.ts</code> — 11 tests</summary>

- **seconde passe : assistant en poules (ADR-0084 §3, §4)**
  - après les principaux, un assistant par poule parmi les arbitres restants
  - réglage absent : principaux seulement
  - simultanéité : un arbitre posé sur le tour, même en réutilisation, n’est pas assistant
  - arbitres d’une rencontre gardée du tour (busyInRound) : jamais assistants
  - mêmes règles : neutralité, disponibilité, plafond maxMatchesPerDay
  - équilibrage : l’assistant est le moins chargé des arbitres restants
  - poule dédoublée : un principal et au plus un assistant par piste, jamais de vidéo
  - poule dédoublée sans réglage d’assistant : principaux seulement
- **seconde passe : tableau, assistant puis vidéo selon le tour (ADR-0084 §3, §4)**
  - tour de 16 : principal seul ; quarts : principal et assistant ; demies : P, A, V
  - un tour = un créneau : tous les arbitres du tour distincts, d’un tour à l’autre réutilisables
  - vidéo après l’assistant, avec les arbitres restants ; sans principal, ni A ni V

</details>

<details>
<summary><code>src/shared/domain/referees/refereeMatching.test.ts</code> — 16 tests</summary>

- **hungarian**
  - trouve l’affectation de coût minimal
  - matrice vide
- **neutralityConflicts**
  - club, nationalité et ligue selon les règles
  - arbitre sans club : neutre
- **solveRefereeMatching**
  - exemple de l’issue : P1/P2/R1/R2, deux poules neutres (le glouton échoue)
  - met les meilleurs arbitres sur les poules les plus relevées
  - rotation : préfère l’arbitre qui a le moins arbitré
  - stabilité : garde l’arbitre sur sa piste
  - écarte les arbitres indisponibles et au plafond
  - neutralité de nationalité (épreuve internationale)
  - respecte les affectations verrouillées
  - verrou en conflit de neutralité : conservé tel quel
  - diagnostic de Hall : poules 4 et 7, un seul arbitre neutre
  - trouve une répartition complète si elle existe (cas aléatoires)
  - plus de poules que d’arbitres
- **refereeLevelFromCategory**
  - ordonne international \> national \> régional \> autre

</details>

<details>
<summary><code>src/shared/domain/referees/refereeRoles.test.ts</code> — 16 tests</summary>

- **checkRefereeRoles**
  - match de tableau : P, A et V admis
  - un arbitre, un seul rôle ; deux P ou deux V : referee\_already\_assigned
  - poule : jamais V ; poule dédoublée : sur chaque piste un P et des A, un arbitre sur une seule piste
- **compatibilité et lecture**
  - refereeIds : premier P, suivants A ; poule dédoublée : un P par piste
  - ordre P (par piste), A, V ; principaux et principal d’une piste
  - match de poule : hérite de sa poule (poule dédoublée : le P de sa piste) sauf affectation propre
- **withRefereeRole**
  - P remplace, A s’ajoute, V unique ; déplacement d’un arbitre entre rôles
  - poule dédoublée : A posé sur sa piste, après les A de cette piste ; retrait par piste
  - null retire le P de la piste, les A ou le V ; P d’une autre piste refusé
- **aides de l’écran (docs/adr/0084 §9)**
  - rôles admis : P et A en poule et en match de poule, P, A et V au tableau
  - rangement P, A…, V en gardant l’ordre de saisie dans un même rôle
  - principal d’une liste, par piste
- **poule dédoublée : principaux sans trou (docs/adr/0074 §5)**
  - un principal par piste à partir de la piste 0 : conforme
  - pas de principal sur la piste 0, ou un trou entre deux pistes : refusé
  - un assistant sur une piste sans principal : refusé
  - poule ordinaire : un assistant sans principal reste admis (pas de piste)

</details>

<details>
<summary><code>src/shared/domain/referees/refereeSelection.test.ts</code> — 11 tests</summary>

- **refereeSelection (docs/adr/0084 §1)**
  - le premier choisi est P, les suivants A, dans l’ordre
  - poule dédoublée : sur chaque piste, son P puis ses A
  - un clic ajoute en dernier, un second clic retire
  - un arbitre déjà sur une autre piste n’est pas déplacé
  - sélection relue depuis des rôles, par piste
  - changement du nombre de pistes : à une piste tous restent, à plusieurs les pistes en trop partent
  - libellés : P, A1, A2 ; assistants numérotés par piste
  - liste des principaux sans trou : pas de P sur la piste i si une piste précédente n’en a pas (ADR-0074 §5)
  - pistes accessibles : une piste vide ne l’est qu’après le principal de chaque piste précédente
  - rôle du prochain arbitre ajouté : P tant qu’il n’y en a pas, A ensuite
  - retrait sans trou : le dernier arbitre d’une piste ne part pas tant qu’une piste suivante en a (ADR-0074 §5)

</details>

<details>
<summary><code>src/shared/domain/referees/refereeingSettings.test.ts</code> — 14 tests</summary>

- **réglages d’affectation des arbitres (ADR-0014)**
  - sans réglage : neutralité de club seule, charge équilibrée
  - réglage partiel : complété par les défauts
  - fusion : la neutralité se modifie champ par champ, le reste est conservé
- **réglage des rôles (ADR-0084 §4)**
  - absent : ni assistant ni vidéo
  - enregistré : complété champ par champ (absent : jamais)
  - compatibilité : maxRefereesPerMatch ≥ 2 relu (tout le tableau), jamais de vidéo
  - maxRefereesPerPool n’est plus lu (amendement du 2026-12-16)
  - le réglage enregistré l’emporte : fromRound null (jamais) ou une taille
  - à partir du tour fromRound : ce tour et les suivants (plus petits)
  - fusion : rôles champ par champ, jamais de valeur de compatibilité écrite
- **choix de l’écran pour « à partir du tour » (ADR-0084 §4, §9)**
  - jamais, tout le tableau et un tour ; « tout le tableau » s’écrit par un entier
  - relit le réglage enregistré, y compris « all » de la compatibilité
  - « tout le tableau » écrit demande bien le rôle à tous les tours
- **arbitres en formation (docs/adr/0115)**
  - liste complète sans doublon, \[\] pour personne, gardée si absente du changement

</details>

<details>
<summary><code>src/shared/domain/roadmap/roadmap.test.ts</code> — 17 tests</summary>

- **roadmap : dates et horaires**
  - saison sportive à partir du 1er septembre
  - date limite : N jours avant, change de mois
  - ouverture et scratch suggérés depuis le début
  - heure à la française
- **roadmap : champs → variables**
  - chaque champ annonce les variables qu’il alimente
- **roadmap : variables**
  - valeurs dérivées
  - remplace les connues, signale les vides, laisse les inconnues
  - expandVariables garde les vides
  - puces et paragraphes
- **roadmap : modèles et complétude**
  - modèle sabre laser : sections de la feuille Briva Isara
  - l'essentiel connu est repris
  - complétude : champs requis, lignes vides, variables sans valeur
  - section désactivée ignorée
  - section de la bibliothèque : identifiants libres
  - moveItem borné
- **roadmap : relecture**
  - aller-retour JSON
  - rejette un autre fichier, nettoie les champs

</details>

<details>
<summary><code>src/shared/domain/stations/accountsV2.test.ts</code> — 34 tests</summary>

- **parité avec les comptes de la version 1 (ADR-0054 § 6 : aucun droit gagné ni perdu)**
  - ${role}, ${label}
  - un compte converti (rôles et portées explicites) donne les mêmes droits
- **liste de rôles et portées**
  - l’union des rôles : un assistant et un pointage ont les droits des deux
  - le rôle arbitre ne vaut que sur une arène, même avec une portée d’épreuve
  - une portée vide vaut tout le poste, sauf pour l’arbitre
  - une permission n’est accordée que sur les portées que le catalogue accepte
  - un rôle supprimé (identifiant inconnu) n’accorde rien
  - les permissions des rôles personnalisés s’ajoutent sur les portées du compte
  - DT général et admin gèrent les baux
- **attributions directes (ADR-0054 § 4)**
  - une permission en plus s’ajoute sur sa portée
  - une permission sur une portée refusée par le catalogue est ignorée
  - un retrait explicite est rendu comme retrait
- **anti-escalade (ADR-0054 § 2)**
  - on ne définit qu’un rôle dont on détient toutes les permissions
  - les fonctions du poste ne sont jamais accordables, station:manage\_accounts et club:\* le sont
  - une portée plus large que la sienne est refusée
  - un retrait explicite chez le gestionnaire interdit de l’accorder
  - une lecture retirée au gestionnaire ne s’attribue ni ne se gère (ADR-0054 § 2)
  - on ne gère pas un compte plus puissant que soi
- **rôles personnalisés**
  - les permissions d’une liste de rôles se réunissent
  - nom de rôle
- **champs hérités et rôle principal**
  - competitionIds et arena viennent des portées
  - le rôle principal est le plus large, et public sans rôle système
- **permissions jamais accordables (ADR-0054 § 1)**
  - ignorées même si le fichier les porte
- **Mode Club accordable (ADR-0054 § 1, amendée le 2026-12-15)**
  - un rôle personnalisé ou l’attribution directe porte club:\*, à la portée station
  - club:\* n’est accordé qu’à la portée station, jamais sur une épreuve
  - l’attribution directe accorde club:write à la portée station
  - seuls admin, dayDirector et clubManager portent club:\* parmi les rôles système
- **épreuves visibles (ADR-0029, amendée le 2026-12-15)**
  - portées d’épreuve : seulement celles-là ; station ou aucune portée : toutes
  - competitionDirector et checkIn à portées d’épreuve : seulement celles-là
  - une écriture accordée sur la portée station donne toutes les épreuves
  - clubManager à portée d’épreuve : pas de club:write, lecture de toutes les épreuves (comme public)
  - clubManager sans portée : toutes les armes ; portée d’arme : ses armes seulement
  - élève, séance : visibles si l’arme est celle du compte ou si aucune arme n’est précisée
  - lecture seule (public) et arbitre d’une arène : toutes les épreuves

</details>

<details>
<summary><code>src/shared/domain/stations/audit.test.ts</code> — 4 tests</summary>

- **journal de sécurité (ADR-0054 § 8)**
  - une ligne : horodatage, compte, session, commande, permission, portée, décision
  - identifiants seulement : un nom libre est assaini, jamais de donnée de tireur
  - ligne invalide ou décision inconnue : refusée à la lecture
  - conservation de 12 mois : plus ancien supprimé, heure injectée

</details>

<details>
<summary><code>src/shared/domain/stations/clubWeapons.test.ts</code> — 14 tests</summary>

- **portée « weapon » (ADR-0054 § 3)**
  - seules club:read et club:write l’acceptent
  - la portée station couvre toute arme
  - l’identifiant est un code d’arme du Club
  - station + weapon : toutes les armes
  - un retrait explicite l’emporte (arme, puis poste)
- **clubWeaponRefusal**
  - écritures dans ses armes seulement ; arme obligatoire à la création
  - opérations sur tout le club, catalogues, prêts et retours refusés
- **filterClubData**
  - combats et matériels : arme du compte et sans arme
  - opérations non filtrées et compte « all » : inchangées
- **portées d’arme et épreuves (ADR-0029)**
  - épreuve + arme : la portée d’arme ne limite pas la visibilité des épreuves
  - créer un maître d’armes ou un exercice exige une arme visible
- **retrait par permission et anti-escalade**
  - retirer club:write sur une arme garde la lecture de cette arme
  - un gestionnaire limité à une arme n’attribue pas club:read sur tout le poste
  - un rôle personnalisé reçoit club:write sur une arme

</details>

<details>
<summary><code>src/shared/domain/stations/dailyBackups.test.ts</code> — 5 tests</summary>

- **planDailyBackups**
  - crée la sauvegarde du jour si absente
  - ne recrée pas celle du jour
  - garde les 7 plus récentes et supprime les plus anciennes
  - ne touche jamais un fichier étranger
  - garde toujours celle du jour même avec keep=0

</details>

<details>
<summary><code>src/shared/domain/stations/diskUsage.test.ts</code> — 5 tests</summary>

- **diskUsage (ADR-0095 § 10)**
  - seuil de 80 %
  - en dessous de 80 % : pas d’avertissement
  - à 80 % exactement et au-delà : avertissement
  - 79,6 % arrondi à 80 mais sans avertissement : le seuil porte sur la valeur exacte
  - mesure illisible : null

</details>

<details>
<summary><code>src/shared/domain/stations/firstSetup.test.ts</code> — 7 tests</summary>

- **validateAllowedSubnet**
  - accepte une plage privée contenant le navigateur
  - normalise la base et accepte une IPv4 mappée
  - refuse une plage publique, « tout » et trop large
  - refuse une saisie invalide
  - refuse une plage qui exclut l'adresse du navigateur
  - refuse depuis la boucle locale : la plage doit contenir l'adresse du navigateur
- **proposeSubnets**
  - une plage par sous-réseau, sans doublon

</details>

<details>
<summary><code>src/shared/domain/stations/grantAccess.test.ts</code> — 12 tests</summary>

- **groupe OU (ADR-0054 § 5, amendé le 2026-12-14)**
  - suffit de détenir une seule permission du groupe
  - refuse si aucune permission du groupe n’est accordée
  - scope\_denied quand le droit du groupe existe seulement sur une autre épreuve
  - une liste reste combinée par ET : chaque exigence doit être satisfaite
- **opération de la journée (ADR-0029)**
  - réservée au DT général ou à l’admin
- **permissions effectives d’un compte (ADR-0054 § 2 et § 3)**
  - lecture accordée sur tout le poste, même si le compte est limité à une épreuve
  - écriture limitée aux épreuves désignées
  - arbitre : saisie sur sa seule arène
  - un rôle sans la permission n’en reçoit aucune
- **retrait explicite et groupe OU (ADR-0054 § 4 et § 5)**
  - un retrait porte sur une permission : une autre permission du groupe reste accordée (ADR-0054 § 4)
  - un retrait sur le seul droit du groupe refuse l’accès
- **portées acceptées par le catalogue (ADR-0054 § 3)**
  - competition:create n’est jamais accordée sur une portée d’épreuve

</details>

<details>
<summary><code>src/shared/domain/stations/initialPassword.test.ts</code> — 4 tests</summary>

- **mot de passe initial de l’image (ADR-0075 § 2)**
  - 16 caractères, alphabet sans 0 O 1 l I
  - deux tirages différents donnent deux mots de passe différents (aucune valeur figée)
  - rejette les octets qui biaiseraient le tirage
  - sortie du process : refus = 1 ; mot de passe affiché seulement s’il est posé

</details>

<details>
<summary><code>src/shared/domain/stations/joinCode.test.ts</code> — 3 tests</summary>

- **joinCode**
  - adresse et empreinte, rien d’autre
  - ni HTTP, ni empreinte tronquée, ni identifiants dans l’adresse
  - même empreinte quelle que soit l’écriture

</details>

<details>
<summary><code>src/shared/domain/stations/networkGuard.test.ts</code> — 7 tests</summary>

- **garde réseau --server (ADR-0080)**
  - boucle locale, y compris IPv4 mappée en IPv6
  - plages privées reconnues, adresses publiques non
  - sans sous-réseau : la boucle locale seulement, jamais « tout »
  - adresse absente ou illisible : refusée
  - sous-réseau d’une interface : adresse + masque
  - sous-réseau saisi : seules ses adresses (et la boucle locale) sont admises
  - sous-réseau invalide ou trop large : refusé

</details>

<details>
<summary><code>src/shared/domain/stations/permissions.test.ts</code> — 20 tests</summary>

- **catalogue**
  - chaque permission a un identifiant domaine:action, un risque et des portées
  - correction d’un match terminé : destructive, jamais sur un appareil ou une piste seule
  - chaque droit historique renvoie à des permissions du catalogue
- **rôles système**
  - score:correct\_finished : seulement admin et DT général
  - station:manage\_accounts : seulement admin
  - le DT d’épreuve a tout le DT général sauf la correction
  - matrice historique dérivée : le pointage ne saisit pas, l’arbitre ne pointe pas
- **portées**
  - station couvre tout ; sans cible, seule la station couvre
  - épreuve, phase, poule : couvrent les éléments qu’elles contiennent
  - piste et match ne sont couverts que par eux-mêmes
  - inclusion : conservatrice (égalité ou station seulement)
- **décision à portées**
  - accordée sur la portée qui couvre la cible
  - droit présent mais sur une autre épreuve : scope\_denied
  - droit absent : permission\_denied
  - plusieurs permissions : combinées par ET
  - retrait explicite : l’emporte sur une attribution couvrante
  - orchestration : bail exigé en plus de la portée
- **attribution**
  - valide si la permission accepte le type de portée
  - anti-escalade : ne donne que ce qu’il détient, sur une portée incluse
- **permissions par rôle : vérification des rôles**
  - chaque rôle système ne contient que des permissions du catalogue

</details>

<details>
<summary><code>src/shared/domain/stations/stations.test.ts</code> — 16 tests</summary>

- **bail par épreuve**
  - libre, tenu, orphelin après 60 s sans battement
  - prendre : libre ou déjà à soi ; refusé chez un autre poste, même orphelin
  - battement : le poste revient, l’épreuve orpheline redevient tenue
  - rendre : seul le poste qui tient le bail
  - transfert : le nouveau poste tient, l’ancien perd l’orchestration
- **rôles et droits**
  - seul admin a les fonctions du poste
  - matrice historique dérivée des rôles système (ADR-0054 lot 2, docs/adr/0029)
  - pointage : pointe sans bail, ne saisit pas de score
  - assistant : saisit, ne génère pas de tirage, reste dans ses épreuves
  - DT d’épreuve : orchestre avec le bail, lit l’autre épreuve sans pouvoir l’orchestrer
  - même épreuve sur deux postes : B saisit les poules sans bail, A seul orchestre
  - DT d’épreuve à épreuves désignées : saisit dans sa liste, ni saisie ni bail ailleurs
  - sans bail pris (lot 3) : tout poste distant est refusé à l’orchestration
  - DT général : gère les baux, transfère au lieu de passer outre
  - arbitre : saisie limitée à son arène ; public : lecture seule
  - ADR-0072 : correction de poule (competition:write) exige le bail, poste distant refusé

</details>

<details>
<summary><code>src/shared/domain/stripDevices/stripControl.test.ts</code> — 13 tests</summary>

- **selectStrips**
  - toutes : pistes déclarées ; liste : sans doublon, triée, gardée telle quelle
- **stripOccupancy**
  - épreuve de la salle dont la séance a l’arène de la piste (arène déclarée sur l’appareil)
  - piste passée en manuel par l’épreuve : libre ; autre salle : ignorée
  - deux épreuves : la piste manuelle de l’une reste occupée par l’autre
- **stripSendOutcome**
  - ordre : non déclarée, occupée, indisponible, hors ligne, envoyée
- **mergeStripPanel**
  - champ absent : inchangé ; chaîne vide : effacé ; espaces réduits
  - remise à blanc : repart de rien, puis applique la même demande
  - affichage vide, demande vide
- **stripAckVerdict**
  - noms et arme renvoyés : reçu (casse et espaces ignorés)
  - appareil en plein combat sans l’affichage : refusé ; au repos : affichage différent
  - champs en écart : arme, gauche, droite (absents : non comparés)
  - morceau sans nom ni arme : rien de conclusif ; remise à blanc : noms vides
  - délai d’attente

</details>

<details>
<summary><code>src/shared/domain/stripDevices/stripDevices.test.ts</code> — 10 tests</summary>

- **toStripDevice**
  - ancienne configuration Cyrano : protocol devient version
  - déclaration Cyrano et OPP2 ; champs invalides écartés
  - Cyrano sans adresse, valeur non objet : null
- **normalizeManualStrips**
  - entiers 1…100, sans doublon, triés
- **resolveVenue**
  - salle de l’épreuve, puis de la journée, puis par défaut
  - salle disparue sautée ; aucune salle : null
- **effectiveStripDevices**
  - pistes déclarant un appareil valide, arène par défaut = numéro de piste
  - pistes manuelles de l’épreuve marquées
- **driverTables**
  - sépare Cyrano et OPP2, première déclaration d’une piste gardée
  - appareil sans HELLO (Saint-George, ADR-0038) : transmis au pilote ; autre valeur ignorée

</details>

<details>
<summary><code>src/shared/domain/stripDevices/stripDevicesFile.test.ts</code> — 7 tests</summary>

- **incrementIpv4**
  - dernier octet puis retenue ; adresse invalide ou hors plage : null
- **buildStripDeviceBatch**
  - Cyrano : IP de départ incrémentée, port, version, mode
  - profil Saint-George : IP déduite du numéro de piste, sans HELLO ; sans IP : piste écartée
  - OPP2 ; plage bornée à la piste 100
- **fichier d’appareils**
  - export puis lecture : lignes numérotées
  - ancien export Cyrano repris ; tableau nu accepté ; erreurs de format
  - doublons ; déclarations d’une salle triées

</details>

<details>
<summary><code>src/shared/domain/tableau/consolationRoundPlaces.test.ts</code> — 3 tests</summary>

- **consolationRoundPlaces (#2492)**
  - tableau de classement 5–8 : tour de 4, finale, match pour la 3e place
  - tableau de classement 9–16 : tour de 8
  - borné à la dernière place réelle, même calcul que le nom du tableau

</details>

<details>
<summary><code>src/shared/domain/tableau/matchCode.test.ts</code> — 10 tests</summary>

- **code du tour et du match**
  - lettre par taille, 128 et plus : taille + M
  - rang = position + 1, finale sans rang, suite collée devant
- **tableau principal**
  - 32 tireurs, petite finale : S1…S16, H1…H8, Q1…Q4, D1, D2, F, petite finale BF
  - exempts : numéro de la case, pas de décalage
  - tableau de 128 : 128M1…128M64
- **toutes les places : lettres de l’export XML, codes stables**
  - ${n} tireurs${placesUpTo ? \`, places jusqu’à ${placesUpTo}\` : ''}
  - 16 tireurs : 3e place en suite H (HF), demi 5-8 en F (FD1)
- **saisie**
  - normalisée : casse, espaces, points, tirets
  - bien formé
  - recherche : trouvé, inconnu, mal formé

</details>

<details>
<summary><code>src/shared/domain/tableau/plate.test.ts</code> — 21 tests</summary>

- **buildPlate : construction**
  - %i entrants : tableau de %i, exempts aux premiers rangs _(each)_
  - identifiants plate-\<tour\>-\<position\>, préfixés par le groupe
  - petite finale selon le réglage
  - moins de 2 entrants : pas de consolante
  - 2 entrants : une finale
- **entrants**
  - perdants du premier tour : null tant que le tour est en cours, puis par rang d’entrée
  - perdants du premier tour : exempts exclus
  - perdants du premier tour : rang d’entrée, surprise comprise
  - éliminés des poules : hors tableau, ordre du classement, retirés écartés
  - pool : connus dès le tirage ; firstRound et both : à la fin du premier tour
- **syncPlate : création au bon moment, entrants figés au premier match joué**
  - sans réglage : aucune consolante
  - pool : créée au tirage
  - firstRound : créée à la fin du premier tour, puis ne change plus d’entrants
  - non commencée : elle suit une correction du premier tour
  - commencée (un match joué) : entrants figés ; les exemptions ne comptent pas
  - fin : la consolante terminée termine la phase
  - moins de 2 entrants une fois connus : rien à attendre
- **plateRanking**
  - vide tant que la finale n’est pas jouée
  - vainqueur, finaliste, petite finale, puis par tour
  - sans petite finale : deux 3es ex aequo
- **plateStateOf**
  - forme vérifiée

</details>

<details>
<summary><code>src/shared/domain/tableau/printableMatches.test.ts</code> — 8 tests</summary>

- **printableTableauMatches (#2493)**
  - deux demi-finales dont une terminée : seule celle à jouer est proposée
  - une saisie partielle (score sans vainqueur) reste imprimable
  - un résultat annulé (vainqueur effacé) rétablit l’éligibilité
  - forfait ou abandon : résultat validé, exclu
  - aucun match éligible : liste vide
  - option éteinte : comportement d’avant, matchs saisis compris
  - exempts et matchs sans deux tireurs jamais proposés
  - matchs de placement : même règle

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauBouts.test.ts</code> — 18 tests</summary>

- **tableauBouts (#1817)**
  - premier tour = plus grand numéro de tour
  - compte les tours suivants même sans tireurs connus, exempts exclus
  - tableau de 64 complet : 63 matchs dès le premier tour
  - qualification d’office (vainqueur sans adversaire) hors décompte
  - petite finale comptée avec la finale
  - sans numéro de tour : seuls les matchs aux deux tireurs connus
  - vagues restantes : tours enchaînés, pistes partagées dans un tour
- **toutes les places (#1817)**
  - tableau complet de 2^k : 2^(k−1) × k matchs
  - exempts au premier tour
  - barrages : tireurs au-delà de la puissance de 2
  - taille du champ déduite des barrages
  - deux décomptes : principal et compétition, consolantes jouées comprises
- **avancement d’un tour (#2479)**
  - tour avec exempts : exempts exclus du numérateur et du dénominateur
  - exempt signalé isBye exclu
  - tour complet : saisis = total
  - match à venir sans tireurs connus compté dans le total
  - tour vide ou absent : 0/0
- **consolante (docs/adr/0078) : ses matchs comptent comme ceux du tableau**
  - ajoutés au total et aux matchs joués, avec ou sans « toutes les places »

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauCalculations.test.ts</code> — 13 tests</summary>

- **autoFillAllPositions**
  - %i tireurs (tableau de %i) : classement complet _(each)_
- **calculateFinalResults - abandon / forfait / exclusion (#1012)**
  - mentionne l’évènement entre parenthèses pour le tireur concerné
- **calculateFinalResults - 3e place non jouée (#1864)**
  - deux 3es ex æquo, pas de 4e, puis 5e
  - petite finale jouée : 3e et 4e distincts
- **generateFIESeeding (#1080)**
  - tables en dur identiques à la construction FIE générique
  - tableau de 256 seedé (1 et 2 ne se rencontrent qu’en finale)
- **rangs figés au tirage du tableau (#1996)**
  - premier tour : rang de sortie de poules de chaque tireur
  - barrages : rangs posés sur les matchs de barrage
  - tableau tiré avant l’enregistrement des rangs : aucun rang figé
- **planTableau : génération unique écran / moteur (#1979, lot 4e)**
  - qualifiés triés par rang, retirés et éliminés écartés
  - « toutes les places » : plus grand tableau plein
  - petite finale selon le réglage
- **calculateFinalResults : tableau de 256**
  - 256 tireurs : tous classés par le tableau, perdants du premier tour « Tableau de 256 »

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauComposition.test.ts</code> — 2 tests</summary>

- **composeTableau**
  - aller-retour avec planTableau : barrages, exemptions et rangs conservés
  - refus : tireur inconnu, tireur deux fois dans un tour, case répétée, tour invalide

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauDraw.test.ts</code> — 26 tests</summary>

- **mulberry32 (générateur du domaine, sans état global)**
  - même graine, même suite ; graines différentes, suites différentes
  - graine : entier de 0 à 2³² − 1
- **drawTableau : modes (ADR-0045, Décision « Modes de tirage »)**
  - strict : placement au rang, emplacement k = rang k
  - paires : chaque paire 1-2, 3-4… reste sur ses deux emplacements ; emplacements attendus
  - groupes : 1 et 2 placés, puis 3-4, 5-8, 9-16 sur les emplacements de leur groupe
  - intégral : tous les qualifiés tirés sur les emplacements 1 à N
  - byes jamais tirés : seuls les emplacements 1 à N, groupe tronqué et paire seule laissée
  - même graine, même tirage ; autre graine, autre tirage
- **drawTableau : tableau au rang d’entrée (non classés et ex aequo tirés)**
  - classés par rang, ex aequo départagés par tirage, non classés ensuite dans un ordre tiré
  - le tirage de l’ordre dépend de la graine
  - échelles distinctes (équipes) : rangs égaux de deux échelles non ex aequo
  - après des poules : ordre d’entrée inchangé, aucune mention
- **lecture du mode et du tirage enregistré**
  - mode inconnu ou absent : strict
  - état illisible : null
- **planTableau avec tirage : grille unique, rang d’entrée gardé (seedA, seedB)**
  - sans tirage et en strict : même tableau
  - paires : emplacements permutés, seedA / seedB = rang d’entrée du tireur
  - byes inchangés : avec 12 qualifiés, les emplacements 13 à 16 restent vides
  - « toutes les places » : barrages gardés, emplacements relus barrages compris
  - au rang d’entrée : non classés tirés, rangs renumérotés dans l’ordre tiré
- **sortByEntryRank (skipPools, écran et moteur)**
  - par rang d’entrée, puis par nom ; non classés à la suite, au nom
- **drawByEntryRank (ordre d’entrée tiré, ADR-0048)**
  - hasard injecté : deux valeurs, deux ordres pour les ex aequo
  - classés par rang, non classés après les classés dans un ordre tiré
  - même hasard, même ordre ; indépendant de l’ordre de la liste
- **engineDrawRequired (ADR-0045 : le moteur tire, l’écran ne place plus)**
  - mode autre que strict : le moteur tire, avec ou sans poules
  - tableau au rang d’entrée (sans poule) : le moteur tire, strict compris
  - strict après des poules : l’écran garde son placement

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauDrawBounds.test.ts</code> — 9 tests</summary>

- **drawBlocks : paires bornées par drawHeads et drawUpTo**
  - sans borne : paires 1-2, 3-4… jusqu’au dernier qualifié (comportement inchangé)
  - drawHeads = 4 : rangs 1 à 4 placés, paires 5-6, 7-8… (o.102.1)
  - drawUpTo = 16 : paires jusqu’au rang 16, strict au-delà (o.87.2)
  - drawHeads et drawUpTo ensemble ; paire tronquée par la borne laissée
  - bornes ignorées hors du mode paires
- **drawTableau : paires bornées**
  - drawHeads : les rangs placés gardent leur emplacement, quelle que soit la graine
  - drawUpTo : au-delà, placement strict ; en deçà, paires
  - sans borne : tirage identique à celui d’avant l’amendement (rejeu)
  - non classés toujours tirés au sort à la suite des classés (tableau au rang d’entrée)

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauDrawReport.test.ts</code> — 5 tests</summary>

- **tableauDrawReport (domaine, heure injectée)**
  - en-tête : épreuve, tableau, groupe, heure du tirage, mode, graine, heure d’édition
  - lignes : rang d’entrée tiré, nom, club ou nation, emplacement, mentions
  - après des poules : aucune mention
  - tirage manuel : pas de graine, « tirage manuel » à sa place, mode gardé
  - document HTML : données échappées, mentions et graine présentes

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauManualDraw.test.ts</code> — 13 tests</summary>

- **checkManualDraw : saisie valide par mode**
  - par paires : chaque paire tirée par le DT ; emplacements comme drawTableau
  - strict : seul le placement au rang est admis
  - par groupes : rangs 1 et 2 placés, 3-4, 5-8, 9-16 permutés dans leur groupe
  - intégral : toute permutation est admise
  - accepte tout tirage de la machine (même blocs) et rend ses emplacements
- **checkManualDraw : rangs placés et au-delà de drawUpTo fixes**
  - paires 5-6 et 7-8 tirées ; rangs 1 à 4 et au-delà de 8 à leur place
- **checkManualDraw : saisies refusées**
  - sortie d’un bloc
  - oubli, doublon, qualifié inconnu
- **checkManualDraw : non classés et ex aequo d’entrée (tableau au rang d’entrée)**
  - strict : ex aequo et non classés rangés par le DT dans leur bloc
  - un classé ne quitte pas son rang ; un non classé ne passe pas devant un classé
  - par paires : ex aequo à cheval sur deux paires, chacun dans une paire qu’il touche
- **manualDrawBlocks : blocs de la saisie (aperçu, écran)**
  - par paires : une paire par bloc, emplacements 1 à N couverts
  - ex aequo réunis aux paires qu’ils touchent ; non classés en un bloc

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauMatchCount.test.ts</code> — 7 tests</summary>

- **tableauMatchCount : matchs tirés (simulation, docs/adr/0046)**
  - tableau seul : entrants − 1, exempts non comptés
  - petite finale : + 1, sauf à moins de 4 (une demi-finale est un exempt)
  - toutes les places : 16 → 32 (16 × 4 / 2), 8 → 12, 4 → 4, 32 → 80
  - toutes les places bornées : 16 jusqu’à 8 → 20 (principal 15, 3e place, places 5-8)
  - toutes les places avec exempts : 12 équipes jusqu’à 16 → 11 + 3e place + classements
  - individuel : égal aux matchs joués par le moteur (barrages, sous-tableaux)
  - équipes : égal aux rencontres créées par le moteur (tableau englobant, exempts)

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauOfTwo.test.ts</code> — 8 tests</summary>

- **taille du tableau (#2666)**
  - 2 tireurs : tableau de 2, comme calculateTableSize ; 3 tireurs : tableau de 4
  - tableau principal de 2, avec ou sans « toutes les places »
  - tableau de classement à 2 tireurs : forme inchangée (taille 4)
- **tableau de 2 : finale directe (#2666)**
  - un seul match, sans exempt ni petite finale (${JSON.stringify(opts)})
  - tirage du tableau (docs/adr/0045) : tableau de 2 aussi
  - finale jouée : classement final 1, 2 ; tableau terminé
  - code du match « F », une suite à l’export XML, un match compté
  - arbre PDF : une colonne, la finale

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauPlacesUpTo.test.ts</code> — 7 tests</summary>

- **placesUpTo borne les tableaux de classement (ADR-0046)**
  - drawsPlace : première place ≤ borne ; sans borne, toutes
  - 32 tireurs, places tirées jusqu’à 8 : seul le tableau des places 5 à 8 est créé
  - 32 tireurs, places jusqu’à 16 : tableaux 5-8, 9-16 et leurs sous-tableaux ; 17-32 non tirées
  - sans borne : toutes les places, comme avant (rejeu à l’identique)
  - 27 tireurs (barrages), places jusqu’à 16 : principal de 16 et barrages inchangés, perdants des barrages 17-27
  - places jusqu’à 4 : aucun tableau de classement, petite finale seule
  - syncConsolationBrackets : tour du principal fini, borne lue à la création

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauSkeleton.test.ts</code> — 11 tests</summary>

- **estimateQualified**
  - 34 pointés, 80 % qualifiés : 27 attendus, fourchette avec abandons et ex aequo
  - sans règle : tous les pointés passent, les forfaits sont retirés
  - effectif réel connu : fourchette réduite à un point
  - bornes tenues : jamais négatives, jamais au-delà des pointés
- **buildTableauSkeleton**
  - taille sûre 32 pour 26 à 29 qualifiés, 16 slots sans noms
  - 27 qualifiés : 5 exempts, 11 matchs réels, aucun exempt possible hors fourchette
  - 26 qualifiés : le match rang 11 contre rang 27 devient exempt, signalé
  - 33 qualifiés : taille 64 détectée, rien reconstruit
  - 31 à 34 attendus : taille incertaine, on prépare 32
- **fillTableauSkeleton**
  - remplit avec les mêmes matchs que buildTableauMatches, identifiants du squelette
  - refuse un effectif qui change la taille, sans rien construire

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauStage.test.ts</code> — 19 tests</summary>

- **tableau arrêté à N (ADR-0037)**
  - seuls les tours où il reste plus de N tireurs se jouent
  - restants par rang d’entrée ; éliminés par tour atteint puis rang d’entrée (Q5)
  - étape non terminée : pas de clôture
- **classement final après un tableau arrêté (Q5)**
  - restants, puis éliminés du tableau (tour, rang d’entrée), puis éliminés des poules
  - même tour et même rang d’entrée : ex aequo
  - sans étape close : classement inchangé
- **répartition du tour après un tableau arrêté (Q5)**
  - restants seuls, dans l’ordre de leur rang d’entrée
- **tableau des résultats et des exports (ADR-0037)**
  - tableau clos repris quand aucun tableau n’est en cours
- **répartition du tour à tirer, écran (Q5, ADR-0037)**
  - premier tour après le tableau clos : restants par rang d’entrée
  - autres tours, ou sans étape close : classement du dernier tour
- **répartition du tour à tirer : cumul des tours (Q4, ADR-0036)**
  - tour à tirer « cumulative » : classement cumulé de tous les tours joués
  - « previous\_round », tour 2 classé par cumul : classement de clôture cumulé (#2735)
  - « previous\_round » (défaut), ou sans formule : classement du dernier tour seul (tour non classé par cumul)
  - le réglage lu est celui du tour à tirer, pas celui du tour terminé
- **classement final avant le tour suivant (restants renumérotés)**
  - restants rangés depuis 1 même si le classement reçu est celui d’avant le tableau
- **entrants des tableaux arrêtés (#1957, ADR-0076 décision 6)**
  - tous les tireurs des matchs, éliminés compris, sans doublon ni case vide
- **tableau de l’export XML de l’écran (#1957, ADR-0076 décision 6)**
  - tableau arrêté qui précède le dernier tour écrit : pas écrit, comme par le moteur
  - tableau arrêté qui suit le dernier tour écrit : écrit (resultsTableauMatches)
  - tableau en cours : toujours lui

</details>

<details>
<summary><code>src/shared/domain/tableau/tableauTypes.test.ts</code> — 12 tests</summary>

- **propagateWinners**
  - apparie les feeders par position même si matchList est désordonné
- **propagateWinners - taille périmée/invalide**
  - propage même si size vaut 0
  - propage le vainqueur des 8es vers les quarts (size correct)
- **propagateWinners - abandon / forfait / exclusion (#1012)**
  - conserve le vainqueur d’un match sans score (abandon en finale)
  - efface un vainqueur périmé qui n’est plus dans le match
- **resetTableauMatch (#1115)**
  - efface le score et retire le vainqueur du tour suivant
  - refuse si le match suivant a déjà été joué
  - vide les perdants de la petite finale pour une demi-finale
- **resolveTableauWinner**
  - le score décide hors égalité, un V éventuel est ignoré
  - en égalité, le vainqueur désigné (V ou tirage) gagne
  - en égalité sans vainqueur désigné, pas de vainqueur
- **vainqueur au tableau = règle commune de fin de match (#1979, lot 4c)**
  - %i-%i, désigné %s → %s _(each)_

</details>

<details>
<summary><code>src/shared/domain/teams/laserArenaBracketRules.test.ts</code> — 4 tests</summary>

- **buildPoolPairHistory**
  - n'enregistre que les rencontres de poule terminées
- **applyRematchAvoidanceSwap**
  - ne modifie rien avec moins de 6 équipes classées
  - ne modifie rien si aucune revanche n'est détectée au 1er tour
  - échange les équipes classées 5 et 6 si leur confrontation au 1er tour est une revanche de poule

</details>

<details>
<summary><code>src/shared/domain/teams/laserArenaCalculations.test.ts</code> — 9 tests</summary>

- **getLaserArenaBoutCap**
  - plafonne à 5 touches ou 3 minutes
- **isLaserArenaBoutComplete**
  - se termine dès que le cumul des deux côtés atteint 5
  - se termine au bout de 3 minutes même sans 5 touches
- **calculateLaserArenaMatchScore**
  - additionne uniquement les assauts terminés
- **isLaserArenaMatchComplete / getLaserArenaMatchWinner**
  - n'est pas terminée tant que tous les assauts ne le sont pas
  - désigne le vainqueur au total de points, pas au nombre d’assauts gagnés
  - renvoie null en cas d’égalité totale (départage au niveau poule)
- **calculateLaserArenaPoolRanking**
  - classe par total de points marqués, pas par nombre de victoires
  - signale une égalité totale (points et ratio) sans la départager

</details>

<details>
<summary><code>src/shared/domain/teams/laserArenaPoolSchedules.test.ts</code> — 5 tests</summary>

- **getLaserArenaPoolSchedule**
  - renvoie le calendrier figé pour 8 et 12 équipes uniquement
- **assignTeamsToPoolSlots**
  - affecte les équipes par blocs de 4 (A puis B puis C)
- **resolveLaserArenaSchedule — 12 équipes**
  - génère exactement 6 rencontres par poule (round-robin complet à 4 équipes)
  - chaque équipe rencontre toutes les autres de sa poule exactement une fois
- **resolveLaserArenaSchedule — 8 équipes**
  - génère exactement 6 rencontres par poule pour 2 poules de 4

</details>

<details>
<summary><code>src/shared/domain/teams/passivityCards.test.ts</code> — 8 tests</summary>

- **passivityCardFor**
  - escalade rouge P, puis noir P (t.124 d’août 2026) ; heure et identifiant injectés
  - jaune P d’avant le 2026-12-09 : hors de la suite (ADR-0028 § 5 bis)
  - noir P à égalité : meilleur classement ; classement inconnu ou égal : draw\_needs\_winner
  - rencontre terminée : noir P conforme au résultat, ou décide l’égalité ; sinon refus
  - aucun carton P à cible finale − 1 des deux côtés, 44:44 (t.124.3, #2214)
  - Sabre Laser et arme à la carte : pas de carton P
- **cartons P de l’appareil**
  - niveau Cyrano → rang dans l’escalade, rattrapage borné
  - type rangé en table

</details>

<details>
<summary><code>src/shared/domain/teams/relay.test.ts</code> — 19 tests</summary>

- **relay : identifiants déterministes (docs/adr/0024)**
  - rencontre de poule, de tableau, relais
- **relay : titulaires et ordre des relais**
  - titulaires triés par teamOrder, remplaçant exclu
  - ordre FIE à 3 titulaires en épée : 3-6, 1-5, 2-4, 1-6, 3-4, 2-5, 1-4, 2-6, 3-5
  - Sabre Laser : ordre diagonal, N² relais
  - titulaires manquants : pas de relais
  - score maximal d’un relais : palier FIE, plafond de l’arène
- **relay : tirage des poules d’équipes**
  - relais FIE : poule unique tous contre tous, identifiants déterministes
  - arène Sabre Laser : calendrier figé de 8 équipes, deux poules
  - refus : moins de 2 équipes, arène hors 8 ou 12, titulaires manquants
- **relay : score du relais, cumul, ordre, issue**
  - cumul calculé à partir du score de chaque relais
  - palier : min(ordre × pas, cible) en FIE, plafond de l’assaut en arène
  - un relais ne s’enregistre que si les précédents sont terminés
  - fin de rencontre : tous les relais terminés ; égalité tranchée par l’appelant
- **relay : remplaçant (o.99.5, o.99.6)**
  - prend la place du sortant dans les relais non tirés
  - refus : sans remplaçant, remplaçant déjà utilisé, plus de relais, absent
- **relay : retour du tireur remplacé (o.99.5.a, o.99.6.b ; ADR-0044, ADR-0024 amendées)**
  - le remplaçant sort, le tireur remplacé revient à sa place dans les relais non tirés
  - une fois seulement dans la rencontre
  - jamais après un remplacement définitif (o.99.6.b)
  - autre tireur que le remplacé refusé ; plus aucun relais à tirer refusé

</details>

<details>
<summary><code>src/shared/domain/teams/teamCalculations.test.ts</code> — 30 tests</summary>

- **generateRelayBouts**
  - génère 9 relais dans l’ordre standard
  - ignore les réservistes et trie par teamOrder
  - lève une erreur si moins de 3 titulaires
- **calculateTeamScore**
  - compte uniquement les relais terminés avec vainqueur
- **validateTeamComposition**
  - valide une équipe de 3 titulaires d’ordres 1,2,3
  - refuse moins de 3 titulaires
  - refuse plus d’un réserviste
- **isTeamMatchComplete / getTeamMatchWinner**
  - est complet après 9 relais terminés
  - retourne null si le match n’est pas terminé
- **generateRelayOrder**
  - génère la rotation en diagonale pour une équipe de 3
  - génère N² relais où chaque titulaire rencontre chaque adversaire exactement une fois (N=4)
- **relayOrderFor**
  - arme %s à 3 : ordre officiel FIE (o.99.3) _(each)_
  - arme %s : ordre inchangé _(each)_
  - sans arme ou avec une autre taille d’équipe : ordre inchangé
  - ordre FIE : chaque titulaire rencontre chaque adversaire une fois, jamais deux relais de suite
  - renvoie une copie : la constante FIE n’est pas modifiable par l’appelant
  - generateRelayBouts suit l’arme : relais 1 = 3 contre 6 en sabre, 1 contre 4 en Sabre Laser
- **getTeamTargetRule / getRelayCap**
  - E/F/S comptent toujours en touches, cible = stepSize × N²
  - Sabre Laser respecte le mode configuré (touches ou points)
  - getRelayCap calcule le palier cumulé (5-10-15…)
- **calculateTeamPoolRanking**
  - classe les équipes par victoires, puis relais gagnés, puis touches
  - ignore les matchs non terminés
- **placeRankedTeamsInTable / resolveTeamTableauSlot**
  - place la tête de série n°1 en première position
  - résout un exempt (bye) quand une équipe est seule dans son couple de départ
  - propage un exempt jusqu’à la finale quand l’adversaire du tour suivant est aussi exempté
  - résout la finale à partir des vainqueurs des demi-finales persistées en DB
  - demi-finale terminée + autre en cours : finale en attente, pas d’exempt prématuré
- **matchRelayCap : plafond affiché d’un relais (docs/adr/0044)**
  - palier figé dans les relais de la rencontre (règle de la phase), pas la règle générale
  - sans palier figé : règle générale ; mode points du Sabre Laser : règle générale
  - matchs à suivre (ADR-0044 amendée le 2026-12-11) : cible = palier × nombre de relais de la rencontre

</details>

<details>
<summary><code>src/shared/domain/teams/teamCards.test.ts</code> — 29 tests</summary>

- **determineTeamCardEscalation**
  - attribue un carton blanc à la première désignation tardive de la rencontre
  - attribue un carton jaune dès qu’un blanc a déjà été donné, même dans un autre assaut
  - même fonction que teamCardEscalation.ts
- **countTeamYellowCards**
  - compte uniquement les jaunes de l’équipe concernée
- **teamCardFor**
  - escalade E par équipe et par rencontre : blanc, puis jaune
  - type donné par l’arbitre : retenu tel quel, noir toujours accepté (question 4)
  - motif (ADR-0028 § 9, #2184) : late\_designation par l’escalade, null pour un type choisi
  - escalade : compte tous les cartons E de l’équipe, motif null compris
  - équipe hors rencontre refusée
- **relayCardFor : motif, escalade sur la rencontre**
  - tireur du côté dans le relais, carton rattaché au relais, id et heure injectés
  - cumul sur toute la rencontre, tous relais confondus (t.159), tireur par tireur
  - remplaçant : le tireur est celui porté par le relais
  - Sabre Laser : escalade inchangée, jaune +3 (provisoire, #2208)
  - noir de l’escalade : exclusion portée par le carton
  - motif hors du règlement de l’arme refusé
- **relayCardFor : type imposé par l’appareil**
  - ni motif ni groupe ; points du barème de l’arme
  - pas de blanc en escrime olympique ; type inconnu refusé
- **relayCardFor : refus**
  - relais inconnu
  - rencontre terminée : dernier relais tant que la rencontre suivante n’a pas commencé (#2213)
  - rencontre décidée avant son dernier relais (exclusion, abandon)
  - relais hors ordre (§ 5)
- **relayAcceptsCard (§ 5)**
  - relais en cours
  - dernier relais terminé tant que le suivant n’a pas commencé
  - relais futur, inconnu, rencontre terminée
  - rencontre terminée : dernier relais accepté jusqu’au début de la rencontre suivante
- **newDeviceCards**
  - compteurs de l’appareil sans rien d’enregistré : tout est nouveau, dans l’ordre
  - pas de doublon : seul l’excédent de l’appareil est nouveau
  - états successifs : rejouer le même état ne crée rien
  - compteurs : format des arènes et cartons enregistrés (blanc et noir ignorés)

</details>

<details>
<summary><code>src/shared/domain/teams/teamClassification.test.ts</code> — 17 tests</summary>

- **identifiants des tableaux de classement (ADR-0046)**
  - table\_id \`\<épreuve\>-c\<première place\>\`, rencontre \`-c\<place\>-t\<tour\>-\<position\>\`
- **4 équipes : petite finale du principal seule (ADR-0046)**
  - places 1 à 4, petite finale en case t1-1, aucun tableau de classement
- **8 équipes : tableau 5-8 et match pour la 7e place (ADR-0046)**
  - perdants des quarts : tableau c5 de taille 4 au rang d’entrée, puis c7 de taille 2
  - création au fil des résultats : le tableau 5-8 attend la fin des quarts
  - surprises : places lues dans les tableaux de classement
- **16 équipes : toutes les places, et bornées (ADR-0046)**
  - tableaux c9, c13, c15, c11, c5, c7 dans l’ordre de la règle ; places 1 à 16
  - placesUpTo 8 : pas de tableau 9-16 ; perdants du tour de 8 rencontres 9e à 16e, rangs distincts par rang d’entrée (FIE o.98.3)
  - placesUpTo 4 : petite finale seule
  - sans « toutes les places » : ni tableau de classement ni petite finale (rejeu à l’identique)
- **27 équipes (tableau de 32, 5 exempts) : exempts des tableaux de classement (ADR-0046)**
  - perdants du premier tour (11) : tableau c17 de taille 16, têtes de série exemptes ; places 1 à 27
  - placesUpTo 16 : places 17 à 27 par tour atteint, rangs distincts (FIE o.98.3)
  - placesUpTo 4 sur 16 : par tour (quarts 5e à 8e, puis 9e à 16e), puis place d’entrée
- **placement tiré (docs/adr/0045) : lu tel quel par le classement final**
  - placement donné : la perdante est lue sur la rencontre réelle
- **réouverture : rencontres formées par un résultat (ADR-0046)**
  - quart du principal : demi-finale suivante et tout le tableau 5-8
  - demi-finale du principal : finale et petite finale
  - demi-finale du tableau 5-8 : sa finale et le match pour la 7e place
  - finale ou petite finale : aucune

</details>

<details>
<summary><code>src/shared/domain/teams/teamEntryRanking.test.ts</code> — 3 tests</summary>

- **teamEntryKey**
  - rang saisi d’abord ; sinon somme des titulaires tous classés ; remplaçant ignoré
- **teamEntryRanking**
  - rangs saisis d’abord, puis rangs calculés, puis sans rang au nom ; échelles jamais mêlées
  - sans aucun classement : ordre des noms (comme avant)

</details>

<details>
<summary><code>src/shared/domain/teams/teamEntryRankingRules.test.ts</code> — 13 tests</summary>

- **règle lue dans la formule**
  - absente ou inconnue : bpm ; règles bpm, ffe, entered
- **'bpm' (absent) : règle de G0, rejeu identique**
  - sans règle et avec bpm : même ordre, somme des titulaires tous classés
- **'ffe' (RS FFE 9.2.1) : numéros de série, trois meilleurs, remplaçants compris**
  - numéro de série tel quel ; non classé : plus grand numéro engagé + 1 ; total des trois meilleurs
  - équipe sans aucun classé : chacun au plus grand numéro engagé + 1, rang calculé quand même
  - numéro de série tel quel, pas de +1000 : 1072 compte 1072
  - top 64 FIE saisi à la main (936 à 999) : passe devant un classé national
  - équipe de moins de trois tireurs : manquants comptés non classés
  - égalité de total : l’équipe au meilleur numéro devant
  - égalité de total et de meilleur numéro : tirage au sort (hasard injecté) ; sans hasard, le nom
  - tableau sans poule : ex aequo FFE tirés avec la graine du tableau (ADR-0045)
  - rangs saisis toujours devant les rangs calculés
- **'entered' (FIE) : pas de rang calculé**
  - sans rang saisi : non classée (au nom pour l’affichage) ; rang saisi devant
  - tableau sans poule : équipes sans rang saisi tirées au sort

</details>

<details>
<summary><code>src/shared/domain/teams/teamFinalRanking.test.ts</code> — 3 tests</summary>

- **teamFinalRanking (docs/adr/0044)**
  - computeTeamFinalRanking (écran, PDF, exports) délègue au domaine : rangs d’avant
  - petite finale jouée : vainqueur 3e, perdant 4e
  - éliminées à l’issue des poules : après les équipes du tableau, dans l’ordre donné

</details>

<details>
<summary><code>src/shared/domain/teams/teamFormulaPhases.test.ts</code> — 16 tests</summary>

- **planTeamPools avec la formule (docs/adr/0044)**
  - serpentin au rang d’entrée (ordre fourni) : 7 équipes en 2 poules
  - ordre officiel des rencontres pour la taille de poule ; relais de la règle du tour
  - poule unique : cas particulier, une poule de la taille de l’effectif
  - séparation par club : deux équipes du même club dans deux poules
  - titulaires de la règle du tour : équipe de 2 incomplète pour une règle à 3
  - arène Sabre Laser : calendrier figé, tirage de la formule ignoré
- **Classement d’entrée du tableau (docs/adr/0044)**
  - rangs du classement de poule : égalité de victoires et d’indices → même rang
  - coupe à la barre : nombre, pourcentage ; ex aequo gardés ou départagés au rang d’entrée
  - sans tour de poules : rang d’entrée
- **Classement toutes poules confondues : ratio V/M (docs/adr/0044 amendée)**
  - poule unique : exactement le classement actuel (victoires), même poule en cours
  - plusieurs poules : ratio victoires / rencontres avant les victoires brutes
- **Classement toutes poules confondues : départages (ADR-0044 amendée)**
  - ratio égal : indice des relais, puis indice des touches
- **Tableau d’équipes : petite finale, têtes de série (docs/adr/0044)**
  - perdants des demi-finales en petite finale (case t1-1), avec la finale
  - une seule demi-finale terminée, ou petite finale déjà créée : rien de plus
  - demi-finale exemptée (3 équipes) : pas de petite finale
  - têtes de série retrouvées depuis les cases du tableau tiré

</details>

<details>
<summary><code>src/shared/domain/teams/teamFormulaProgress.test.ts</code> — 4 tests</summary>

- **teamFormulaProgress (S6, ADR-0041, ADR-0044)**
  - rien de tiré : rien de commencé
  - poules d’équipes tirées : tour de poules commencé, non clos
  - rencontres de poule finies et tableau tiré : tour clos, tableau commencé
  - tableau seul tiré : tableau commencé

</details>

<details>
<summary><code>src/shared/domain/teams/teamMatchRule.test.ts</code> — 26 tests</summary>

- **teamMatchRuleOf : règle générale, surcharge par phase, repli (ADR-0044)**
  - formule absente : réglages d’épreuve, défauts 1 remplaçant, palier 5, ordre de l’arme
  - règle générale, puis surcharge de la phase champ par champ
  - ordre non réglé : celui des titulaires de la phase ; « fie » hors 3 titulaires : rotation
  - paires des relais : ordre FIE o.99.3 ou rotation
- **Formule d’équipe : marque \`general.teamMatch\` (ADR-0044)**
  - formule « individuelle » enregistrée ou arène : pas de formule d’équipe
  - withTeamMatch pose la règle des réglages d’une épreuve par équipes en relais FIE
  - withTeamMatch retire teamMatch (général, de phase) hors épreuve par équipes en relais FIE
- **Réglages plats depuis la règle générale (flatSettingsOf, withFlatSettings)**
  - flatSettingsOf écrit minTeamSize, teamReserveCount, teamRelayStepSize
  - withFlatSettings reporte les réglages d’équipe dans la règle générale
- **Opérations de la frise : teamMatch général et par phase**
  - setGeneral et setPhase posent puis retirent la règle (null)
- **Contrôles d’une épreuve par équipes en relais FIE (ADR-0044)**
  - formule admise : un tour de poules puis un tableau, ou un tableau seul
  - team\_brick\_unsupported : Quest, scission, vagues, têtes de poule, binômes, 2 tours, tableau arrêté
  - ADR-0044 amendée le 2026-11-28 (ADR-0046) : « toutes les places » admis, avec sa borne ; seul stopAt refusé
  - ADR-0078 : consolante refusée en équipes (ADR-0044 et ADR-0046 amendées)
  - arène Sabre Laser et épreuve individuelle : aucune remarque d’équipe
  - bornes de la règle : titulaires 2-4, remplaçants 0-2, palier ≥ 1, ordre FIE à 3
  - ordre FIE imposé à 3 titulaires en épée, fleuret, sabre : rotation refusée (o.99.3, ADR-0044 amendée)
  - S3, S4 sur l’effectif d’équipes : poules réalisables, 2 équipes pour un tableau
  - formulaV2Issues applique les contrôles d’équipe (scope teamFormat, teamCount)
- **Nombre de relais réglable, « matchs à suivre » (ADR-0044 amendée le 2026-12-11, #2667)**
  - règle par défaut inchangée : titulaires² relais, cible palier × titulaires²
  - 2 titulaires et 2 relais : cible 4 en poule (palier 2), 6 au tableau (palier 3)
  - ordre des relais : rotation A1–B1, A2–B2… prise depuis le début, recommencée au-delà
  - bornes : relayCount entier de 1 à 16
  - ordre FIE (o.99.3) : 9 relais exactement, autre nombre refusé à 3 titulaires en épée, fleuret, sabre et avec « fie »
  - opérations de la frise : setGeneral et setPhase portent relayCount, surcharge par phase
  - règle générale des relais : palier × nombre de relais de la formule (écran, tablette, mode points)

</details>

<details>
<summary><code>src/shared/domain/teams/teamRelayLive.test.ts</code> — 4 tests</summary>

- **teamRelayLive (#1086)**
  - cumul = relais précédents terminés + relais en cours
  - palier progressif plafonné à la cible
  - relais terminé au palier ou au bout de 3 minutes
  - vainqueur au cumul, null si égalité

</details>

<details>
<summary><code>src/shared/domain/teams/teamTableau.test.ts</code> — 10 tests</summary>

- **teamTableau : placement (docs/adr/0024, lot E2)**
  - 4 équipes : tableau de 4, têtes de série 1-4 et 2-3
  - 5 équipes : tableau de 8, trois exemptés ; deux exemptés voisins forment déjà une rencontre du 2e tour
  - avancement : la finale n’est créée qu’une fois les deux demi-finales décidées
  - case suivante du vainqueur ; finale sans suite
  - classement : relais FIE par victoires ; arène par points avec évitement de revanche
- **relay : score et vainqueur d’un relais (docs/adr/0024, lot E2)**
  - palier du relais FIE : cumul plafonné à ordre × 5 ; arène : 5 par assaut
  - Sabre Laser en touches, arme à la carte : pas de dépassement (t.41.1 est FIE, #2208)
  - Sabre Laser en points : dernière touche jusqu’à 5 points au-delà du palier − 1 (#2188)
  - vainqueur : meneur au cumul en relais FIE, score de l’assaut en arène
  - issue : égalité tranchée par le vainqueur donné

</details>

<details>
<summary><code>src/shared/domain/teams/teamTableauOccupants.test.ts</code> — 4 tests</summary>

- **resolveTeamTableauOccupants**
  - case en attente : l’équipe qualifiée est connue avant son adversaire
  - premier tour non tiré : équipes du placement ; rencontre tirée : ses équipes
  - teamTableauSlotWinner : exempt ou vainqueur, rien tant que la rencontre court
- **isRefusedMeeting**
  - équipe retirée : refusée tant que la rencontre n’est pas finie

</details>

<details>
<summary><code>src/shared/domain/teams/teamWithdrawal.test.ts</code> — 5 tests</summary>

- **withoutWithdrawnTeams (o.99.8)**
  - retire l’équipe et toutes ses rencontres, y compris celles gagnées par ses adversaires
- **excludedTeamIds (o.99.7.a, o.99.7.b)**
  - une équipe qui abandonne garde sa place : seule l’exclue sort du classement
- **nextTeamMatchStarted**
  - rencontre suivante de l’équipe pas commencée, puis commencée (relais en cours)
  - rencontre d’une autre équipe ou antérieure : sans effet ; rencontre inconnue : false
- **relayPenaltyTouches (t.162.2)**
  - un rouge donne une touche à l’équipe adverse ; jaunes et noirs sans touche

</details>

### `src/shared/platform/`

<details>
<summary><code>src/shared/platform/binary.test.ts</code> — 2 tests</summary>

- **base64**
  - aller-retour exact sur tous les octets, identique à Buffer
  - contenu de plus d’un bloc (découpage sans dépassement de pile)

</details>

<details>
<summary><code>src/shared/platform/desktop.test.ts</code> — 21 tests</summary>

- **ElectronDesktop**
  - chaque méthode appelle la bonne fonction du préload
  - écran de démarrage : actif par défaut sans groupe splash, erreur si non enregistré
  - abonnements : rend le désabonnement du préload, sans removeAllListeners
  - countHtmlPages : nombre de pages, null si absent, en échec ou à zéro (#2252)
  - rien n’est lu au chargement : le préload est lu à l’appel
- **PlatformServices.desktop**
  - Electron : desktop présent et capabilities.updater vrai
  - navigateur : desktop absent et capabilities.updater faux
  - plateforme par défaut : suit le préload, même objet d’un accès à l’autre
- **fakePlatform**
  - sans desktop : navigateur
  - avec desktop : appels enregistrés, événements émis aux abonnés encore inscrits
  - fakeDesktop : une méthode se remplace, le reste garde sa valeur par défaut
- **ElectronDesktop : menu, fichiers, fenêtre, langue (lot 3b)**
  - onMenu : chaque action reçoit sa charge utile typée
  - menu : plus d'action addReferee (ADR-0030, amendement du 2026-12-13)
  - désabonnement : retire son écouteur seulement
  - fichiers ouverts : épreuves fusionnées, archive chiffrée (nom + contenu)
  - onAutosave : réussite et échec, un seul désabonnement pour les deux
  - whenReady : attend db:ready, puis se résout tout de suite
  - fenêtre, épreuve courante, langue, impression : relais vers le préload
- **fakeDesktop (lot 3b)**
  - émet menu, fichiers et sauvegarde aux abonnés encore inscrits
- **pickDirectory (lot 3c, docs/adr/0030)**
  - ElectronDesktop : relais vers dialog.pickDirectory du préload, null si annulé
  - fakeDesktop : annulé par défaut, remplaçable

</details>

<details>
<summary><code>src/shared/platform/platforms.test.ts</code> — 10 tests</summary>

- **ElectronPlatform**
  - dialogue natif puis écriture du contenu au chemin choisi
  - annulation : false, rien n’est écrit
- **BrowserPlatform**
  - téléchargement : lien Blob au nom proposé, URL libérée
- **détection**
  - Electron si le préload est là, navigateur sinon ; défaut résolu à chaque appel
- **ouvrir, imprimer, PDF, liens (ADR-0021)**
  - Electron : ouvrir rend le nom seul et le contenu ; annulé → null
  - Electron : impression et PDF, cause du main gardée en détail
  - navigateur : choix de fichier lu en texte, annulation, pas de PDF, lien dans un onglet
  - navigateur : impression par une iframe retirée ensuite
- **fichiers binaires (fichiers de données du contrat, ADR-0021)**
  - Electron : octets écrits tels quels ; ouverture binaire par le dialogue natif
  - navigateur : téléchargement en octets bruts, fichier lu en octets

</details>

### `src/shared/types/`

<details>
<summary><code>src/shared/types/formulaPreviewScope.test.ts</code> — 1 test</summary>

- **formulaPreview : réglage lu par l’écran seulement (ADR-0032)**
  - aucune lecture dans le moteur, le MCP, la base ni le domaine

</details>

### `src/web/`

<details>
<summary><code>src/web/login/login.test.ts</code> — 7 tests</summary>

- **page /login du poste (--server)**
  - connexion : la marque « Plus tard » de l’assistant est effacée (docs/adr/0099 § 2)
  - identifiants justes : connexion puis retour à l’accueil
  - compte initial : formulaire de changement, pas de session tant que le mot de passe n’est pas changé
  - changement : nouveau mot de passe envoyé, puis connexion avec lui, puis accueil
  - confirmation différente : refusé sans appel au serveur
  - échecs : identifiants faux, trop de tentatives, poste sans compte
  - le jeton de la réponse n’est ni lu, ni stocké, ni affiché par la page

</details>

<details>
<summary><code>src/web/web-pages.test.ts</code> — 2 tests</summary>

- **pages sources de l’application web (ADR-0060 lot 5)**
  - index.html et login.html : aucun \<script\> en ligne
  - login.ts ne lit que des éléments présents dans login.html

</details>
