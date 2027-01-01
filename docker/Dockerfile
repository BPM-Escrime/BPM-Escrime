# BPM - Escrime : serveur du poste sans écran (ADR-0060, ADR-0029 « Serveur headless », #2457)
# Construction : docker build -f docker/Dockerfile -t bpm-escrime-server .
# Lancement    : docker compose -f docker/docker-compose.yml up -d --build (docs/DOCKER.md)

# --- Compilation : dépendances complètes (electron-rebuild de better-sqlite3 inclus)
FROM node:22-bookworm AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci \
 && node node_modules/electron/install.js \
 && test -x node_modules/electron/dist/electron
COPY . .
RUN npm run build

# --- Exécution : bibliothèques graphiques qu'Electron charge même sans écran
FROM node:22-bookworm-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates libasound2 libatk-bridge2.0-0 libatk1.0-0 libcups2 libdrm2 \
      libgbm1 libgtk-3-0 libnss3 libpango-1.0-0 libsecret-1-0 libxcomposite1 \
      libxdamage1 libxkbcommon0 libxrandr2 libxss1 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build /src/dist ./dist
COPY --from=build /src/node_modules ./node_modules
COPY --from=build /src/package.json /src/version.json ./
COPY --from=build /src/resources ./resources

# Données du poste (épreuves, comptes, certificat HTTPS) : volume monté sur /data
RUN useradd --system --uid 10001 --home-dir /data bpm \
 && mkdir -p /data \
 && chown -R bpm:bpm /data
VOLUME ["/data"]
USER bpm

EXPOSE 8065

# --no-sandbox : le bac à sable de Chromium ne fonctionne pas dans un conteneur sans
# privilèges ; l'isolation est assurée par le conteneur lui-même.
ENTRYPOINT ["/app/node_modules/electron/dist/electron", "/app", \
  "--server", "--server-port=8065", "--ozone-platform=headless", "--no-sandbox", \
  "--user-data-dir=/data"]
