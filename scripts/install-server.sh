#!/usr/bin/env bash
# BPM - Escrime : installation du mode serveur (sans écran, serveur distant au lancement)
# sur Debian / Ubuntu. Voir docs/SANS_ECRAN_DEBIAN.md.
#
# Usage :
#   sudo scripts/install-server.sh <BPM-Escrime-X.Y.Z-linux-amd64.deb> [--competition <id>] [--port N]
#
#   --competition <id>  épreuve du serveur distant (sinon : l'unique épreuve de la base)
#   --port N            port du serveur distant, 1024 à 65535 (sinon : premier port libre à partir de 8066)
#
# Ce que le script fait : paquets système, paquet .deb, utilisateur système « bpm »,
# unité systemd « bpm-escrime » (xvfb-run, --remote, --mcp), démarrage du service.
# Relançable : une nouvelle version du .deb se réinstalle, le service redémarre.
set -euo pipefail

DEB=""
COMPETITION=""
PORT=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --competition) COMPETITION="${2:?--competition demande un identifiant}"; shift 2 ;;
    --port) PORT="${2:?--port demande un numéro}"; shift 2 ;;
    -h | --help) sed -n '2,13p' "$0"; exit 0 ;;
    -*) echo "Option inconnue : $1" >&2; exit 2 ;;
    *) DEB="$1"; shift ;;
  esac
done

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Lancer avec sudo." >&2
  exit 1
fi
if [[ -z "$DEB" || ! -f "$DEB" ]]; then
  echo "Paquet .deb introuvable : ${DEB:-<non fourni>}" >&2
  exit 1
fi
if [[ -n "$PORT" ]] && { ! [[ "$PORT" =~ ^[0-9]+$ ]] || ((PORT < 1024 || PORT > 65535)); }; then
  echo "Port invalide : $PORT (1024 à 65535)" >&2
  exit 2
fi
if [[ -n "$COMPETITION" ]] && ! [[ "$COMPETITION" =~ ^[A-Za-z0-9_-]+$ ]]; then
  echo "Identifiant d'épreuve invalide : $COMPETITION" >&2
  exit 2
fi

echo "==> Paquets système (écran virtuel, trousseau)"
apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq \
  xvfb xauth libsecret-1-0 gnome-keyring dbus-x11

echo "==> Application : $DEB"
DEB_PATH="$(readlink -f "$DEB")"
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq -- "$DEB_PATH"

BIN="$(command -v bpm-escrime || true)"
if [[ -z "$BIN" ]]; then
  echo "bpm-escrime introuvable après installation du paquet." >&2
  exit 1
fi

echo "==> Utilisateur système « bpm »"
if ! id -u bpm >/dev/null 2>&1; then
  useradd --system --create-home --home-dir /var/lib/bpm-escrime --shell /usr/sbin/nologin bpm
fi

ARGS="--remote --mcp"
[[ -n "$COMPETITION" ]] && ARGS="--remote --remote-competition=$COMPETITION --mcp"
[[ -n "$PORT" ]] && ARGS="$ARGS --remote-port=$PORT"

echo "==> Unité systemd : bpm-escrime.service"
cat >/etc/systemd/system/bpm-escrime.service <<EOF
[Unit]
Description=BPM - Escrime (serveur sans écran)
After=network-online.target
Wants=network-online.target

[Service]
User=bpm
Group=bpm
Environment=HOME=/var/lib/bpm-escrime
Environment=BPM_ESCRIME_HEADLESS=1
ExecStart=/usr/bin/xvfb-run -a $BIN $ARGS
Restart=on-failure
RestartSec=5
# Sortie 1 = configuration refusée (épreuve inconnue, port pris) : pas de boucle de redémarrage
RestartPreventExitStatus=1
KillSignal=SIGTERM
TimeoutStopSec=30

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable bpm-escrime >/dev/null
systemctl restart bpm-escrime

echo "==> Service démarré"
sleep 5
if systemctl is-active --quiet bpm-escrime; then
  echo "Actif. Journal : journalctl -u bpm-escrime -f"
  echo "Adresse du serveur distant : journalctl -u bpm-escrime -n 50 --no-pager"
  echo "Jeton MCP : arrêter le service, puis sudo -u bpm HOME=/var/lib/bpm-escrime xvfb-run -a bpm-escrime --mcp-print-config"
else
  echo "Le service ne tient pas. Voir : journalctl -u bpm-escrime -n 80 --no-pager" >&2
  exit 1
fi
