# Accessibilité

BPM - Escrime doit pouvoir servir à tous : directoire technique, arbitres, tireurs, public et bénévoles,
y compris celles et ceux qui naviguent au clavier, utilisent un lecteur d'écran, voient mal ou
distinguent mal les couleurs.

## Engagement

- **Référentiel visé** : WCAG 2.1 niveaux A et AA, lus à travers le RGAA 4 pour les critères
  français (#2471).
- **Pas de régression** : chaque écran audité a un plafond de violations qui ne peut que baisser.
  Une PR qui en ajoute échoue en CI.
- **Accessibilité dès la conception** : nouveau bouton, champ ou tableau → nom accessible, étiquette
  visible, focus visible, contraste AA. Les primitives d'interface l'imposent
  ([docs/UI_PRIMITIVES.md](docs/UI_PRIMITIVES.md)).

Ce document est un état des lieux, pas une déclaration de conformité RGAA au sens légal : aucun audit
externe n'a été mené.

## Périmètre

| Partie                                      | Où                           | Contrôle                                                                                                 |
| ------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| Application de bureau (Electron)            | `src/renderer`               | axe écran par écran sur l'application réelle (`e2e/electron/a11y.spec.ts`)                               |
| Pages distantes (tablettes, écrans, public) | `src/remote`                 | axe dans Chromium (`e2e/electron/a11y-remote.spec.ts`) + contrôle jsdom (`src/remote/a11yPages.test.ts`) |
| Application web du poste (`--server`)       | `dist/web`                   | même interface que l'application de bureau                                                               |
| Documents PDF générés (poules, tableaux…)   | `src/shared/utils/pdfExport` | aucun contrôle automatique (voir limites)                                                                |

## Ce qui est en place

**Clavier**

- Navigation complète au clavier, focus visible.
- Raccourcis documentés dans l'application : touche `?` ; `Ctrl+→` / `Ctrl+←` pour changer de phase.
- Saisie des scores au clavier seul (score A, `Tab`, score B, `Entrée`).
- Menus, listes déroulantes et infobulles : flèches, `Entrée`, `Échap` qui rend le focus.

**Lecteurs d'écran**

- Champs avec `<label>` associé, en-têtes de tableau avec `scope`, boutons nommés.
- État d'un match porté par un texte et une forme, jamais par la couleur seule.
- Bouton désactivé : la raison est donnée par `aria-describedby`, lue au clavier comme au survol.
- Zones mises à jour en direct (`aria-live`) sur les pages distantes.

**Vision**

- Taille du texte réglable (90 %, 100 %, 115 %, 130 %) : Réglages → Affichage → Taille du texte.
- Thèmes clair et sombre ; contraste AA des couleurs vérifié par des tests (`src/renderer/styles/contrast.test.ts`).
- Mode daltonien : Réglages → Affichage → Vision des couleurs. Réussite en bleu, erreur en rouge
  framboise, côtés des tireurs vert → bleu et rouge → orange. Une palette lisible en protanopie,
  deutéranopie et tritanopie, vérifiée par simulation (`src/renderer/styles/colorVision.test.ts`).
  Pages distantes : bouton 👁 de la tablette d'arbitre ou `?cb=1` dans l'adresse, mémorisé sur l'appareil.
- Contraste élevé : préférence système (`prefers-contrast: more`) ou Réglages → Affichage → Contraste.
  Pages distantes : mode contraste pour projecteur, `?contrast=1` dans l'adresse.
- Texte jamais sous 12 px.

**Mouvement**

- Préférence système « réduire les animations » (`prefers-reduced-motion`) respectée.

**Langue**

- Interface en 10 langues : français, anglais, breton, catalan, allemand, espagnol, italien, portugais,
  russe, chinois (Hong Kong). Débordements vérifiés à 1024×768 (`npm run check:i18n-visual`).

## Environnements testés

- Moteur : Chromium (Electron 45 pour l'application, Chromium de Playwright pour les pages distantes).
- Systèmes : Windows (x64), macOS (Intel et Apple Silicon), Linux (x64, arm64).
- Résolution minimale : 1024×768.
- Lecteurs d'écran : NVDA (Windows), VoiceOver (macOS) et Orca (Linux) sont les cibles ; ils ne sont
  pas testés de façon systématique. Retours bienvenus.

## Limites connues

- **Mode daltonien** : couvre les poules, le tableau, les états et les côtés des tireurs ; quelques
  écrans secondaires gardent leurs couleurs (zones de touche des statistiques, plan de salle). Sur
  les pages distantes, il se règle appareil par appareil (pas depuis le poste). Les PDF restent en
  couleurs standard.
- **Violations restantes** : le cliquet tolère encore des violations axe déjà présentes ; leur nombre
  écran par écran est dans `e2e/a11y-baseline.json` et `e2e/a11y-remote-baseline.json`.
- **Tailles en pixels** : une partie des tailles reste en `px` et ne suit pas le réglage de taille
  d'affichage (migration en cours, cliquet `fontSize` de `check:quality`).
- **PDF** : les documents imprimés ne sont pas balisés (pas de PDF/UA) ; un lecteur d'écran les lit mal.
- **Tableau en arbre** : lisible au clavier, mais la structure de l'arbre est difficile à parcourir
  au lecteur d'écran sur les grands tableaux.
- **Écrans d'arène et de public** : conçus pour être vus à distance ; animations et changements
  rapides possibles pendant un match.

## Signaler un obstacle

Un écran inutilisable au clavier, un texte illisible, un libellé absent pour votre lecteur d'écran ?

1. Ouvrir une issue :
   [nouvelle issue « Accessibilité »](https://github.com/BPM-Escrime/BPM-Escrime/issues/new?labels=accessibility&title=Accessibilit%C3%A9%20%3A%20)
   (titre et libellé `accessibility` préremplis).
2. Garder le début du titre **« Accessibilité : »** : sans droit de tri sur le dépôt, GitHub ignore
   le libellé de l'adresse ; un mainteneur l'ajoutera.
3. Indiquer :
   - l'écran ou la page (ex. « tablette d'arbitre, `/arene1/arbitre` ») ;
   - ce que vous faisiez et ce qui bloque ;
   - votre équipement : système, version de BPM - Escrime (menu Aide → À propos), technologie
     d'assistance et sa version (NVDA, VoiceOver, loupe, réglage de contraste…) ;
   - si possible, une capture d'écran ou une courte vidéo.

Pas de compte GitHub ? Écrire au mainteneur via son profil GitHub.

Un obstacle qui empêche de mener une compétition (saisie d'un score, pointage, résultats) est traité
comme une anomalie bloquante.

## Pour contribuer

- Lancer l'audit : `xvfb-run -a npx playwright test --project=electron a11y` (Linux sans écran).
- `A11Y_DEBUG=1` liste les nœuds en violation.
- Issues ouvertes : [libellé `accessibility`](https://github.com/BPM-Escrime/BPM-Escrime/labels/accessibility).
- Une correction fait baisser un compteur : la verrouiller avec `A11Y_BASELINE_UPDATE=1` et committer
  la référence mise à jour.
- Détails des contrôles : [docs/TESTS.md](docs/TESTS.md).
