// Table des pages du site de documentation : fichier du dépôt → adresse du site.
// Lue par website/prepare.mjs (construction du site) et scripts/check-docs.mjs
// (contrôle des guides : pages dont l'adresse commence par demarrer/ ou guides/).

// Fichier du dépôt → page du site. Une page Markdown absente de cette table n'est pas
// publiée (racine) ou garde son chemin du dépôt (docs/, wiki/), avec un avertissement.
export const PAGES = {
  // Démarrer
  'README.md': 'demarrer/presentation.md',
  'INSTALLATION.md': 'demarrer/installation.md',
  'docs/MAC_VERSION.md': 'demarrer/macos.md',
  'docs/PREMIERE_COMPETITION.md': 'demarrer/premiere-competition.md',
  'docs/GLOSSAIRE.md': 'demarrer/glossaire.md',
  'docs/SCREENSHOTS.md': 'demarrer/captures.md',
  'MIGRATION_GUIDE.md': 'demarrer/passer-de-bellepoule.md',
  'TROUBLESHOOTING.md': 'demarrer/depannage.md',
  // Guides
  'docs/FORMULES.md': 'guides/formules.md',
  'docs/TEAM_COMPETITIONS.md': 'guides/equipes.md',
  'docs/PROCEDURE_SABRE_LASER.md': 'guides/sabre-laser.md',
  'docs/JOURNEE_MULTI_EPREUVES.md': 'guides/journee-multi-epreuves.md',
  'docs/GUIDE_PHOTOS.md': 'guides/photos.md',
  'docs/PREPARER_LA_SALLE.md': 'guides/preparer-la-salle.md',
  'docs/REMOTE_SCORE_GUIDE.md': 'guides/saisie-distante.md',
  'docs/APPAREILS_DE_PISTE.md': 'guides/appareils-de-piste.md',
  'docs/TELECOMMANDE_TV.md': 'guides/telecommande-tv.md',
  'docs/ARBITRAGE.md': 'guides/arbitrage.md',
  'docs/SCENARIOS_MATCH.md': 'guides/scenarios-de-match.md',
  'docs/JOUR_J.md': 'guides/jour-j.md',
  'docs/SAUVEGARDER.md': 'guides/sauvegarder.md',
  'docs/SANS_ECRAN_DEBIAN.md': 'guides/sans-ecran-debian.md',
  'docs/APRES_LA_COMPETITION.md': 'guides/apres-la-competition.md',
  'docs/USER_GUIDE_PDF_EXPORT.md': 'guides/exports-pdf.md',
  'FILE_FORMATS.md': 'guides/formats-de-fichiers.md',
  'wiki/ANALYTICS_DASHBOARD.md': 'guides/analytique.md',
  'docs/MODE_CLUB.md': 'guides/mode-club.md',
  'docs/EXERCICES_CLUB.md': 'guides/exercices-club.md',
  'docs/RGPD.md': 'guides/rgpd.md',
  'docs/SECURITE_SAISIE_DISTANTE.md': 'guides/securite-saisie-distante.md',
  'docs/MODE_SERVEUR.md': 'guides/mode-serveur.md',
  'docs/DOCKER.md': 'guides/docker.md',
  'docs/AGENT_IA.md': 'guides/agent-ia.md',
  // Référence
  'docs/COMMANDES.md': 'reference/commandes.md',
  'docs/fie/README.md': 'reference/format-xml-fie.md',
  'docs/UPDATE_SYSTEM.md': 'reference/mises-a-jour.md',
  'docs/FORMULES_TECHNIQUE.md': 'reference/formules.md',
  'docs/TEAM_COMPETITIONS_TECHNIQUE.md': 'reference/equipes.md',
  'docs/JOURNEE_MULTI_EPREUVES_TECHNIQUE.md': 'reference/journee-multi-epreuves.md',
  'docs/SAISIE_DISTANTE_TECHNIQUE.md': 'reference/saisie-distante.md',
  'docs/FORMATS_TECHNIQUE.md': 'reference/formats.md',
  'docs/CYRANO.md': 'reference/cyrano.md',
  'docs/OPP2.md': 'reference/opp2.md',
  'docs/MODE_CLUB_TECHNIQUE.md': 'reference/mode-club.md',
  'docs/RGPD_TECHNIQUE.md': 'reference/rgpd.md',
  'docs/MCP.md': 'reference/agent-ia-outils.md',
  'docs/SERVEUR_RASPBERRY_PI.md': 'reference/serveur-raspberry-pi.md',
  // Développeurs
  'docs/ARCHITECTURE.md': 'developpeurs/architecture.md',
  'docs/STACK_TECHNIQUE.md': 'developpeurs/stack-technique.md',
  'DEVELOPMENT_GUIDE.md': 'developpeurs/guide.md',
  'docs/adr/README.md': 'developpeurs/adr/index.md',
  'docs/API_CONTRACT.md': 'developpeurs/contrat-api.md',
  'docs/SOCKET_EVENTS.md': 'developpeurs/evenements-socket.md',
  'docs/SECURITE_ELECTRON.md': 'developpeurs/securite-electron.md',
  'wiki/PDF_EXPORT_ARCHITECTURE.md': 'developpeurs/export-pdf.md',
  'docs/UI_PRIMITIVES.md': 'developpeurs/primitives-interface.md',
  'docs/TRANSLATING.md': 'developpeurs/traduire.md',
  'docs/REMOTE_I18N.md': 'developpeurs/traduction-pages-distantes.md',
  'docs/VERSIONING.md': 'developpeurs/versionnage.md',
  'CONTRIBUTING.md': 'developpeurs/contribuer.md',
  // Projet
  'ROADMAP.md': 'projet/feuille-de-route.md',
  'SECURITY.md': 'projet/securite.md',
  'docs/PARTENAIRES.md': 'projet/partenaires.md',
};
// Dossiers déplacés en bloc (ADR, captures, logos des partenaires).
export const PREFIXES = {
  'docs/adr/': 'developpeurs/adr/',
  'docs/screenshots/': 'assets/captures/',
  'docs/partenaires/': 'assets/partenaires/',
};
export const DIRS = ['docs', 'wiki'];
// Non publiés : notes internes, maquettes, pages générées pour l'équipe, travaux non livrés.
// Les liens vers ces pages mènent à GitHub.
export const EXCLUDED = [
  'docs/PRD.md',
  'docs/merch',
  'docs/README.md', // index pour GitHub, doublon de la navigation du site
  'docs/TESTS.md', // généré à chaque build (11 000 lignes)
  'docs/I18N.md', // généré, état des traductions
  'docs/UX_IMPROVEMENTS.md', // idées non engagées
  'docs/PDF_EXPORT_OPTIMIZATION.md', // compte rendu de refactor
  'wiki/PERFORMANCE_OPTIMIZATIONS.md', // notes de la version 2.1
  'docs/escrime-artistique', // notation non livrée
];
// Adresses de la première version du site (arborescence du dépôt), redirigées.
export const OLD_URLS = { 'README.md': 'presentation.md' };
// Adresses du site déplacées depuis (ancienne → nouvelle), redirigées aussi.
export const MOVED = {
  'guides/interface-tablette': 'guides/arbitrage', // page retirée : l'interface d'arbitrage est décrite dans le guide d'arbitrage
  'guides/appareils-cyrano': 'reference/cyrano',
  'guides/qr-wifi': 'guides/saisie-distante', // fusionné dans le guide de la saisie distante
  'docs/WIFI_QR_GUIDE': 'guides/saisie-distante',
  'demarrer/manuel': 'demarrer/premiere-competition', // ancien manuel anglais
  USER_MANUAL: 'demarrer/premiere-competition',
};
