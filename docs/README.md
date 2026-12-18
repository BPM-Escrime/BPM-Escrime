# Documentation BPM - Escrime (Base de Poules et Management) — index

> Version **3.0.0**, build **#2041** — mise à jour du 23 novembre 2026.

Ces pages sont publiées sur le site de documentation : [bpm-escrime.github.io](https://bpm-escrime.github.io/) (versions stable et dev, menu en haut de page). Construction : `website/` (Zensical), workflow `.github/workflows/docs-site.yml`.

## Utiliser l'application

| Document                                                 | Contenu                                                                                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [../README.md](../README.md)                             | Présentation, téléchargement, fonctionnalités                                                                       |
| **[SCREENSHOTS.md](SCREENSHOTS.md)**                     | **Captures d'écran des écrans et menus**                                                                            |
| [../INSTALLATION.md](../INSTALLATION.md)                 | Installation Windows / macOS / Linux, depuis les sources                                                            |
| [MAC_VERSION.md](MAC_VERSION.md)                         | macOS : choisir la version Apple Silicon (arm64) ou Intel (x64)                                                     |
| [PREMIERE_COMPETITION.md](PREMIERE_COMPETITION.md)       | Ma première compétition : création, appel, poules, tableau, résultats, pas à pas                                    |
| [../MIGRATION_GUIDE.md](../MIGRATION_GUIDE.md)           | Passer de BPM - Escrime historique à BPM - Escrime                                                                  |
| [../FILE_FORMATS.md](../FILE_FORMATS.md)                 | Formats d'import/export (FFF, XML, CSV, ...)                                                                        |
| **[PROCEDURE_SABRE_LASER.md](PROCEDURE_SABRE_LASER.md)** | **Procédure de bout en bout d'une compétition Sabre Laser individuelle**                                            |
| [FORMULES.md](FORMULES.md)                               | Guide des formules de compétition ; rangs, classements et numéros de série FFE / FIE                                |
| [TEAM_COMPETITIONS.md](TEAM_COMPETITIONS.md)             | Compétitions par équipes (relais FIE, format arène Sabre Laser)                                                     |
| [JOURNEE_MULTI_EPREUVES.md](JOURNEE_MULTI_EPREUVES.md)   | Journée multi-épreuves : arbitres partagés entre épreuves d'une même salle                                          |
| [MODE_CLUB.md](MODE_CLUB.md)                             | Mode Club : membres, catégories d'âge, séances (récurrentes), pointage, cartes, saisie distante, statistiques       |
| [EXERCICES_CLUB.md](EXERCICES_CLUB.md)                   | Bibliothèque d'exercices du club : huit exemples complets à recopier                                                |
| [GUIDE_PHOTOS.md](GUIDE_PHOTOS.md)                       | Photos des tireurs                                                                                                  |
| **[RGPD.md](RGPD.md)**                                   | **Données personnelles : droits des personnes, conservation, noms sur le réseau, .bpm chiffrés, modèle de mention** |
| **[AGENT_IA.md](AGENT_IA.md)**                           | **Piloter BPM avec un agent IA : activer le serveur, jeton, plugin Claude Code, ce que l'agent peut faire**         |
| [USER_GUIDE_PDF_EXPORT.md](USER_GUIDE_PDF_EXPORT.md)     | Exports PDF                                                                                                         |
| [UPDATE_SYSTEM.md](UPDATE_SYSTEM.md)                     | Mises à jour automatiques                                                                                           |
| [COMMANDES.md](COMMANDES.md)                             | Palette Ctrl+K : commandes `/update`, `/remote start`, `/phase`…                                                    |
| [../TROUBLESHOOTING.md](../TROUBLESHOOTING.md)           | Dépannage                                                                                                           |

## Saisie distante et arbitrage

| Document                                                     | Contenu                                                                                            |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| [REMOTE_SCORE_GUIDE.md](REMOTE_SCORE_GUIDE.md)               | Démarrage express + guide organisateur : pages, options, sécurité, QR code Wi-Fi, dépannage        |
| [SOCKET_EVENTS.md](SOCKET_EVENTS.md)                         | Contrat Socket.IO serveur ↔ pages — généré                                                         |
| **[ARBITRAGE.md](ARBITRAGE.md)**                             | **Interface d'arbitrage sur tablette, bouton par bouton**                                          |
| **[SCENARIOS_MATCH.md](SCENARIOS_MATCH.md)**                 | **16 scénarios de match pas à pas** (cartons, égalités, mort subite, carton noir, hors-ligne, ...) |
| [SECURITE_SAISIE_DISTANTE.md](SECURITE_SAISIE_DISTANTE.md)   | Sécurité côté organisateur (HTTPS, certificat, mots de passe)                                      |
| [SAISIE_DISTANTE_TECHNIQUE.md](SAISIE_DISTANTE_TECHNIQUE.md) | Référence technique : API REST et Socket.IO, protocole d'arbitrage, sécurité côté développeur      |
| [TELECOMMANDE_TV.md](TELECOMMANDE_TV.md)                     | Pilotage des écrans connectés                                                                      |

## Développer

| Document                                                                                                                                                                                     | Contenu                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| [ARCHITECTURE.md](ARCHITECTURE.md)                                                                                                                                                           | Architecture, arborescence, IPC, base de données, serveur distant                                                             |
| **[adr/](adr/README.md)**                                                                                                                                                                    | **Décisions d'architecture (ADR) : couches, journal, contrat, formule — #1979**                                               |
| [FORMULES_TECHNIQUE.md](FORMULES_TECHNIQUE.md), [TEAM_COMPETITIONS_TECHNIQUE.md](TEAM_COMPETITIONS_TECHNIQUE.md), [JOURNEE_MULTI_EPREUVES_TECHNIQUE.md](JOURNEE_MULTI_EPREUVES_TECHNIQUE.md) | Références techniques des guides Formules, Équipes et Journée multi-épreuves : contrôles, commandes, tables, journal des lots |
| [MODE_CLUB_TECHNIQUE.md](MODE_CLUB_TECHNIQUE.md), [RGPD_TECHNIQUE.md](RGPD_TECHNIQUE.md), [MCP.md](MCP.md)                                                                                   | Références techniques du Mode Club, du RGPD et de l'agent IA (outils MCP, généré en partie)                                   |
| **[STACK_TECHNIQUE.md](STACK_TECHNIQUE.md)**                                                                                                                                                 | **Dépendances, versions, bundling, packaging, CI**                                                                            |
| **[VERSIONING.md](VERSIONING.md)**                                                                                                                                                           | **Règles de versionnage : SemVer, build, branches dev/main, tags, nommage des releases**                                      |
| **[TESTS.md](TESTS.md)**                                                                                                                                                                     | **Inventaire des tests (Vitest + Playwright) et contrôles CI — généré**                                                       |
| [I18N.md](I18N.md), [TRANSLATING.md](TRANSLATING.md)                                                                                                                                         | État des traductions (généré), contribuer aux traductions (CSV)                                                               |
| [../DEVELOPMENT_GUIDE.md](../DEVELOPMENT_GUIDE.md)                                                                                                                                           | Installer depuis les sources, vérifications avant PR, où trouver quoi                                                         |
| [../CONTRIBUTING.md](../CONTRIBUTING.md)                                                                                                                                                     | Contribuer                                                                                                                    |
| [../CLAUDE.md](../CLAUDE.md), [../AGENTS.md](../AGENTS.md)                                                                                                                                   | Instructions pour agents IA                                                                                                   |
| [../wiki/PDF_EXPORT_ARCHITECTURE.md](../wiki/PDF_EXPORT_ARCHITECTURE.md), [PDF_EXPORT_OPTIMIZATION.md](PDF_EXPORT_OPTIMIZATION.md)                                                           | Export PDF                                                                                                                    |
| [../wiki/PERFORMANCE_OPTIMIZATIONS.md](../wiki/PERFORMANCE_OPTIMIZATIONS.md)                                                                                                                 | Performance                                                                                                                   |
| [../wiki/ANALYTICS_DASHBOARD.md](../wiki/ANALYTICS_DASHBOARD.md)                                                                                                                             | Analytics                                                                                                                     |
| `npm run docs:api`                                                                                                                                                                           | Documentation API générée (TypeDoc)                                                                                           |

## Projet

| Document                                 | Contenu                              |
| ---------------------------------------- | ------------------------------------ |
| [../ROADMAP.md](../ROADMAP.md)           | Feuille de route                     |
| [PARTENAIRES.md](PARTENAIRES.md)         | Structures partenaires               |
| [PRD.md](PRD.md)                         | Exigences produit                    |
| [UX_IMPROVEMENTS.md](UX_IMPROVEMENTS.md) | Idées et propositions (non engagées) |
