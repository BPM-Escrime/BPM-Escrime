# BPM - Escrime sans écran sur Debian

Faire tourner BPM sur une machine Debian sans session graphique (serveur de salle, mini-PC, VM) :
le moteur, l'autosave et le serveur MCP démarrent sans fenêtre (`--headless`). L'accès navigateur
(mode serveur `--server`, ADR-0060) n'est pas encore livré : ne pas le suivre comme s'il existait.

> Périmètre : cette doc décrit ce que le code fait aujourd'hui (`src/main/cliArgs.ts`,
> `src/main/main.ts`, `src/main/dbKey.ts`). Les étapes marquées **à valider** n'ont pas été
> exécutées sur une Debian réelle.

## 1. Prérequis

Paquets système (Debian 12 ou plus récent, amd64) :

```bash
sudo apt update
sudo apt install -y xvfb xauth libsecret-1-0 gnome-keyring dbus-x11
```

- `xvfb` : écran virtuel. Electron a besoin d'un affichage même sans fenêtre visible (rendu PDF
  du MCP dans une fenêtre cachée). **À valider** : sans `xvfb`, vérifier si le démarrage passe.
- `libsecret-1-0`, `gnome-keyring`, `dbus-x11` : trousseau pour la clé de la base (voir § 4).

Le paquet `.deb` déclare ses dépendances Electron ; `apt install ./…deb` les tire.

## 2. Installation

Le paquet Linux est produit par `npm run package:linux` (`electron-builder --linux`, cible
`deb` : `BPM-Escrime-<version>-linux-<arch>.deb`). Installation :

```bash
sudo apt install ./BPM-Escrime-3.1.0-linux-amd64.deb
which bpm-escrime
```

Sans paquet, l'AppImage (`BPM-Escrime-<version>-linux-<arch>.AppImage`) fonctionne aussi sous
Debian ; elle demande les mêmes prérequis.

## 3. Lancer en headless

```bash
xvfb-run -a bpm-escrime --headless
```

Sortie attendue sur la sortie standard / journal : `[Headless] Prêt, sans fenêtre ; MCP …`.
Arrêt propre : `Ctrl+C` (SIGINT) ou `SIGTERM` (systemd).

Options utiles (lues par `src/main/cliArgs.ts`) :

| Option | Effet |
|---|---|
| `--headless` ou `BPM_ESCRIME_HEADLESS=1` | Sans fenêtre : base, autosave, serveurs. |
| `--mcp`, `--mcp-write`, `--mcp-port=N` | Serveur MCP pour cette exécution seulement (`docs/MCP.md`). |
| `--mcp-print-config` | Affiche l'URL et le jeton MCP, puis s'arrête. |
| `--mcp-new-token` | Régénère le jeton MCP, puis l'affiche. |
| `--batch-import journee.json [--dry-run]` | Importe une journée, écrit un rapport JSON, s'arrête (code 0 / 1). |
| `--remote` | Démarre le serveur distant (tablettes, arènes) au lancement. Implique `--headless`. |
| `--remote-competition=<id>` | Épreuve du serveur distant. Sans cette option : l'unique épreuve de la base ; sinon arrêt avec code 1. |
| `--remote-port=N` | Port du serveur distant (1024 à 65535). Sans cette option : premier port libre à partir de 8066. |

Exemple de serveur de salle complet :

```bash
xvfb-run -a bpm-escrime --remote --remote-competition=<id> --mcp
```

Si le serveur distant ne démarre pas (port pris, épreuve inconnue), BPM s'arrête avec le code 1
et l'erreur est dans le journal.

Les réglages du poste (langue, salles, appareils de piste…) sont lus dans la base : les régler
une fois depuis un poste avec écran, puis lancer en headless.

Note : `--headless` seul n'ouvre pas le serveur distant (écrans, tablettes) : il faut `--remote`.
Le HTTPS et l'interface réseau du serveur distant reprennent les réglages du poste (base).
**À valider** sur ton installation avant de compter dessus en salle.

## 4. Clé de la base et trousseau

La base est chiffrée (SQLCipher). Sa clé est stockée dans `<userData>/db-key.bin`, chiffrée par
le trousseau système (libsecret sous Linux). Conséquences sous Debian headless :

- **Trousseau indisponible** (pas de `gnome-keyring` ni de bus D-Bus) : la base est ouverte
  **en clair** et le journal le signale. Acceptable en test, pas pour une base de compétition.
- **Clé illisible** (autre compte système, trousseau réinitialisé) : le démarrage échoue avec
  « Clé de la base illisible ». Ne pas supprimer `db-key.bin` : la base deviendrait inaccessible.
- Lancer le service sous **le même compte** que celui qui a créé la base.
- Pour un service sans session utilisateur, démarrer un trousseau dans la session D-Bus du
  service (**à valider** : `dbus-run-session` puis `gnome-keyring-daemon --unlock`).

Emplacement des données : `<userData>` est le dossier de données d'Electron pour
`bpm-escrime` (sous Linux, en général `~/.config/BPM - Escrime`). **À valider** sur ta machine
(`ls ~/.config`).

Sauvegarder `<userData>` (base, `db-key.bin`, `station-server.json`, `mcp-settings.json`) avant
toute mise à jour. Voir `docs/SAUVEGARDER.md`.

## 5. Service systemd

Exemple, à adapter (utilisateur dédié, pas root) :

```ini
# /etc/systemd/system/bpm-escrime.service
[Unit]
Description=BPM - Escrime (headless)
After=network-online.target

[Service]
User=bpm
Group=bpm
Environment=HOME=/home/bpm
Environment=BPM_ESCRIME_HEADLESS=1
ExecStart=/usr/bin/xvfb-run -a /usr/bin/bpm-escrime --remote --remote-competition=<id-épreuve> --mcp
Restart=on-failure
RestartSec=5
KillSignal=SIGTERM
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now bpm-escrime
journalctl -u bpm-escrime -f
```

Le compte `bpm` doit posséder `<userData>` et avoir un bus D-Bus / trousseau (§ 4). **À valider**
(le service n'a pas été exécuté sous systemd).

## 6. Vérifier

```bash
systemctl status bpm-escrime
journalctl -u bpm-escrime -n 50 --no-pager     # chercher « [Headless] Prêt »
bpm-escrime --mcp-print-config                 # URL et jeton MCP, si --mcp est actif
```

## 7. Limites connues

- Pas de paquet Docker ni de mode serveur navigateur livrés : l'ADR-0060 (`--server`) est
  proposée, non implémentée.
- Mise à jour : arrêter le service, installer le nouveau `.deb`, relancer. Sauvegarder
  `<userData>` avant.
- Les déclarations de pistes Cyrano / OPP2 et le serveur distant dépendent du réseau de la
  salle ; les tester avant la compétition.
