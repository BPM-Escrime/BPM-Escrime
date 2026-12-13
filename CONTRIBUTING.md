# Contribuer à BPM - Escrime (Base de Poules et Management)

Merci de votre intérêt pour le projet !

## Signaler un bug

1. Vérifier que le bug n'est pas déjà signalé dans les [Issues GitHub](https://github.com/BPM-Escrime/BPM-Escrime/issues).
2. Ouvrir une nouvelle issue en précisant :
   - Version du logiciel (menu **Aide > À propos**)
   - Système d'exploitation et version
   - Étapes pour reproduire le problème
   - Comportement attendu vs. observé
   - Captures d'écran si pertinent

## Proposer une fonctionnalité

- Ouvrir une issue avec le label `enhancement` ou une discussion dans [GitHub Discussions](https://github.com/BPM-Escrime/BPM-Escrime/discussions).
- Décrire le besoin concret (pas uniquement la solution technique).
- Les fonctionnalités liées à la gestion de compétitions d'escrime sont prioritaires.

## Soumettre une Pull Request

1. Forker le dépôt et créer une branche descriptive :
   ```bash
   git checkout -b fix/nom-du-bug
   # ou
   git checkout -b feat/nom-de-la-fonctionnalite
   ```
2. Implémenter les changements en suivant les conventions ci-dessous.
3. S'assurer que les tests passent : `npm run test:run`
4. Vérifier le linting : `npm run lint`
5. Vérifier le formatage : `npm run format:check`
6. Ouvrir la PR vers la branche `dev` avec une description claire :
   - Problème résolu ou fonctionnalité ajoutée
   - Solution choisie
   - Tests effectués

## Conventions de code

- **TypeScript strict** — `"strict": true` dans `tsconfig.json`, pas de `any` implicite.
- **Composants React fonctionnels** avec hooks uniquement, pas de composants classe.
- **État global via Zustand** — ne pas créer de contextes React ad hoc pour l'état partagé.
- **CSS plain** — fichiers `.css` uniquement. Ne pas introduire Tailwind CSS ni d'autres frameworks CSS.
- **Nommage** — camelCase pour les variables/fonctions, PascalCase pour les composants et types.
- **Tests** — toute nouvelle logique métier doit être couverte par des tests Vitest (`src/shared/utils/*.test.ts`).
- **Commits** — messages en français ou en anglais, qui disent ce qui change. Les commits `🔖 Dev Build #…` sont réservés à la CI.

## Écrire la documentation

La documentation est publiée sur [bpm-escrime.github.io/BPM-Escrime](https://bpm-escrime.github.io/BPM-Escrime/) (versions stable et dev). Elle se construit à partir des fichiers Markdown du dépôt.

- **Une page, un public.** Les guides (onglets Démarrer et Guides du site) s'adressent aux organisateurs, arbitres et responsables de club, bénévoles et non informaticiens. Le détail technique va dans une page de référence à part (`docs/<NOM>_TECHNIQUE.md`, `docs/CYRANO.md`…), liée en tête du guide.
- **Dans un guide, jamais** de numéro d'issue, de référence ADR, de chemin de code, de nom de table ou de commande interne, ni de version ou de build en dur. `npm run check:docs` le vérifie, et la CI aussi sur chaque PR qui touche la doc.
- **En français**, phrases courtes, étapes numérotées. Pas d'emoji décoratif.
- **Libellés exacts** : un bouton, un menu ou un onglet cité en **gras** reprend mot pour mot le texte de l'application (`src/renderer/locales/fr.json`, `src/remote/i18n/fr.js`, `src/main/menuLabels.ts`). `npm run check:docs -- --labels` liste les textes en gras introuvables.
- **Rien d'invérifiable** : ne décrire que ce qui existe dans le code. Une fonction prévue va dans [ROADMAP.md](ROADMAP.md), pas dans un guide.
- **Captures plutôt que croquis** : `npm run docs:screenshots` (après `npm run build` ; `xvfb-run -a` sous Linux) regénère `docs/screenshots/`. Une nouvelle capture s'ajoute dans `scripts/capture-screenshots.js` et dans `docs/SCREENSHOTS.md`.
- **Icône de l'application** : ne retoucher que `resources/icons/icon.svg` (48 px et plus) et `icon-small.svg` (32 px et moins), puis `npm run icons` regénère les PNG, `icon.ico` et `icon.icns`.
- **Nouvelle page** : lui donner une adresse dans `website/pages.mjs` et une place dans le menu (`website/mkdocs.yml`). Une page déplacée garde une redirection (`MOVED`).
- **Vérifier en local** : `node website/prepare.mjs && zensical serve -f website/mkdocs.yml` (Zensical : `pip install zensical`).

## Pour les développeurs

- **Technologies et versions** : [docs/STACK_TECHNIQUE.md](docs/STACK_TECHNIQUE.md). Architecture : [ARCHITECTURE.md](docs/ARCHITECTURE.md).
- **Installer depuis les sources** (cloner, `npm install`, `npm start`, `npm run dev`, vérifications) : [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md).
- **Builds automatiques, branches `dev` et `main`, pré-releases** : [docs/VERSIONING.md](docs/VERSIONING.md).
- **Générer ses propres exécutables** : lancer `npm run build`, puis `npm run package` (ou `package:win`, `package:mac`, `package:linux` pour une seule plateforme). Les fichiers sont écrits dans `release/`. Détails : [INSTALLATION.md](INSTALLATION.md).

## Licence

En soumettant une contribution, vous acceptez que votre code soit distribué sous la licence **GPL-3.0** du projet.
Voir [LICENSE](LICENSE) pour le texte complet.
