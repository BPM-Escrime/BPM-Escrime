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
- **Commits** — messages en anglais, au présent (`Fix crash when…`, `Add export for…`).

## Pour les développeurs

- **Technologies et versions** : [docs/STACK_TECHNIQUE.md](docs/STACK_TECHNIQUE.md). Architecture : [ARCHITECTURE.md](ARCHITECTURE.md).
- **Installer depuis les sources** (cloner, `npm install`, `npm start`, `npm run dev`, vérifications) : [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md).
- **Builds automatiques, branches `dev` et `main`, pré-releases** : [docs/VERSIONING.md](docs/VERSIONING.md).
- **Générer ses propres exécutables** : lancer `npm run build`, puis `npm run package` (ou `package:win`, `package:mac`, `package:linux` pour une seule plateforme). Les fichiers sont écrits dans `release/`. Détails : [INSTALLATION.md](INSTALLATION.md).

## Licence

En soumettant une contribution, vous acceptez que votre code soit distribué sous la licence **GPL-3.0** du projet.
Voir [LICENSE](LICENSE) pour le texte complet.
