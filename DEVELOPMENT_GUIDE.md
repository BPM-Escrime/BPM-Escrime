# Guide du développeur

Ce guide s'adresse aux personnes qui compilent, modifient ou maintiennent BPM - Escrime. Il dit comment installer l'environnement et où trouver le reste : il ne recopie ni l'architecture, ni les décisions, ni les versions, qui ont leur propre page.

## Installer depuis les sources

Cette section s'adresse aux développeurs. Pour installer le logiciel sans compiler, voir [INSTALLATION.md](INSTALLATION.md).

### Prérequis

- **Node.js** : version 22 (celle de la CI)
- **npm** : version 10 ou supérieure
- **Outils de compilation natifs** pour `better-sqlite3-multiple-ciphers`, recompilé pour Electron par `postinstall` : Python 3 et une chaîne C++
- **Git**

### Étapes

1. Cloner le dépôt :

   ```bash
   git clone https://github.com/BPM-Escrime/BPM-Escrime.git
   cd BPM-Escrime
   ```

2. Installer les dépendances :

   ```bash
   npm install
   ```

3. Compiler :

   ```bash
   npm run build
   ```

4. Lancer :

   ```bash
   npm start      # compile puis lance Electron
   npm run dev    # mode surveillance (main + serveur de développement du renderer, port 8066)
   ```

5. Créer les paquets distribuables (facultatif) :

   ```bash
   npm run package          # plateforme courante
   npm run package:win      # Windows (installeur NSIS + portable)
   npm run package:mac      # macOS (x64 + arm64)
   npm run package:linux    # Linux (AppImage, deb, rpm)
   ```

### Nix

Le dépôt fournit un `flake.nix` qui construit l'application avec Nix (Linux, `x86_64` et `aarch64`). Electron vient de nixpkgs, et `better-sqlite3-multiple-ciphers` est recompilé contre ses en-têtes.

```bash
nix run github:BPM-Escrime/BPM-Escrime          # lancer l'application
nix build github:BPM-Escrime/BPM-Escrime        # produit ./result/bin/bpm-escrime
```

Pour les mainteneurs : le job CI `nix-build` construit le paquet à chaque push sur `dev` et `main`. Quand `package-lock.json` change, régénérer le hash npm de `flake.nix` (`npmDepsHash`) :

```bash
nix run nixpkgs#prefetch-npm-deps -- package-lock.json
```

### Proxy

Derrière un proxy d'entreprise :

1. Variables d'environnement :

   ```bash
   export HTTP_PROXY=http://proxy.company.com:8080
   export HTTPS_PROXY=http://proxy.company.com:8080
   export NO_PROXY=localhost,127.0.0.1
   ```

2. Configuration npm :

   ```bash
   npm config set proxy http://proxy.company.com:8080
   npm config set https-proxy http://proxy.company.com:8080
   ```

### Ubuntu 24.04 et plus récent

`npm start` peut s'arrêter sur une erreur « SUID sandbox helper binary » (restriction AppArmor des user namespaces). Contournements et risques : [docs/SECURITE_ELECTRON.md](docs/SECURITE_ELECTRON.md#sandbox-chromium-sous-linux-ubuntu-2404-1715).

### Dépendances système de Linux

Si Electron signale des bibliothèques manquantes :

```bash
# Ubuntu / Debian
sudo apt update
sudo apt install libgtk-3-0 libnotify4 libnss3 libxss1 libxtst6 xvfb libatspi2.0-0 libdrm2 libxcomposite-dev libxdamage1 libxrandr2 libgbm1 libxkbcommon0 libasound2

# Fedora
sudo dnf install gtk3 libnotify nss libXtst Xvfb at-spi2-core libdrm libXcomposite libXdamage libXrandr libgbm libxkbcommon alsa-lib
```

## Éditeur

VS Code convient. Extensions utiles : ESLint (`dbaeumer.vscode-eslint`) et Prettier (`esbenp.prettier-vscode`). Réglages conseillés :

```json
{
  "editor.formatOnSave": true,
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.codeActionsOnSave": { "source.fixAll.eslint": "explicit" }
}
```

Déboguer le processus principal et l'écran (`.vscode/launch.json`) :

```json
{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Processus principal",
      "type": "node",
      "request": "launch",
      "cwd": "${workspaceFolder}",
      "runtimeExecutable": "${workspaceFolder}/node_modules/.bin/electron",
      "windows": { "runtimeExecutable": "${workspaceFolder}/node_modules/.bin/electron.cmd" },
      "args": [".", "--remote-debugging-port=9222"],
      "outputCapture": "std"
    },
    {
      "name": "Écran (renderer)",
      "type": "chrome",
      "request": "attach",
      "port": 9222,
      "webRoot": "${workspaceFolder}/src/renderer"
    }
  ]
}
```

## Vérifier avant d'ouvrir une PR

```bash
npm run lint:errors     # couches, règles bloquantes de la CI
npm run type-check
npm run test:run        # Vitest
npm run format:check
npm run check:quality   # cliquets de qualité (canaux IPC, écritures directes…)
npm run test:e2e        # Playwright ; sous Linux sans écran : xvfb-run -a npm run test:e2e
```

Selon les fichiers touchés : `npm run check:i18n` et `npm run check:i18n-doc` (traductions, voir [docs/TRANSLATING.md](docs/TRANSLATING.md)), `npm run check:docs` (documentation, voir [CONTRIBUTING.md](CONTRIBUTING.md#écrire-la-documentation)). Liste complète des commandes : `package.json` et [CLAUDE.md](CLAUDE.md#commands).

## Où trouver quoi

| Sujet                                                               | Page                                                   |
| ------------------------------------------------------------------- | ------------------------------------------------------ |
| Couches, arborescence, base de données, serveur distant             | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)           |
| Décisions d'architecture (à lire avant de coder une fonctionnalité) | [docs/adr/README.md](docs/adr/README.md)               |
| Contrat d'API : commandes, requêtes, abonnements, erreurs           | [docs/API_CONTRACT.md](docs/API_CONTRACT.md)           |
| Événements Socket.IO des pages distantes                            | [docs/SOCKET_EVENTS.md](docs/SOCKET_EVENTS.md)         |
| Technologies et versions                                            | [docs/STACK_TECHNIQUE.md](docs/STACK_TECHNIQUE.md)     |
| Inventaire des tests et contrôles de la CI                          | [docs/TESTS.md](docs/TESTS.md)                         |
| Branches, builds, pré-releases, correctifs de maintenance           | [docs/VERSIONING.md](docs/VERSIONING.md)               |
| Sécurité d'Electron                                                 | [docs/SECURITE_ELECTRON.md](docs/SECURITE_ELECTRON.md) |
| Composants d'interface communs                                      | [docs/UI_PRIMITIVES.md](docs/UI_PRIMITIVES.md)         |
| Contribuer : bugs, PR, conventions, documentation                   | [CONTRIBUTING.md](CONTRIBUTING.md)                     |
