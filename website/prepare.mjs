#!/usr/bin/env node
// Prépare les sources du site de documentation (Zensical, website/mkdocs.yml).
//
// Copie dans website/src/ les pages publiées sous une adresse lisible (table PAGES) :
// /guides/saisie-distante/ plutôt que /REMOTE_SCORE_GUIDE/. Les liens relatifs entre
// pages sont réécrits vers ces adresses ; les liens vers un fichier non publié (code
// source, scripts, pages internes) deviennent des liens vers GitHub, sur la branche
// construite. Les anciennes adresses du site (arborescence du dépôt) redirigent vers
// les nouvelles.
//
// Usage : node website/prepare.mjs [branche]   (défaut : dev)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'website', 'src');
const BRANCH = process.argv[2] || 'dev';
const REPO_URL = 'https://github.com/BPM-Escrime/BPM-Escrime';

// Fichier du dépôt → page du site. Une page Markdown absente de cette table n'est pas
// publiée (racine) ou garde son chemin du dépôt (docs/, wiki/), avec un avertissement.
const PAGES = {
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
  'REMOTE_SCORE_GUIDE.md': 'guides/saisie-distante.md',
  'docs/APPAREILS_DE_PISTE.md': 'guides/appareils-de-piste.md',
  'docs/TELECOMMANDE_TV.md': 'guides/telecommande-tv.md',
  'docs/ARBITRAGE.md': 'guides/arbitrage.md',
  'docs/SCENARIOS_MATCH.md': 'guides/scenarios-de-match.md',
  'docs/JOUR_J.md': 'guides/jour-j.md',
  'docs/SAUVEGARDER.md': 'guides/sauvegarder.md',
  'docs/APRES_LA_COMPETITION.md': 'guides/apres-la-competition.md',
  'wiki/TABLET_INTERFACE.md': 'guides/interface-tablette.md',
  'docs/USER_GUIDE_PDF_EXPORT.md': 'guides/exports-pdf.md',
  'FILE_FORMATS.md': 'guides/formats-de-fichiers.md',
  'wiki/ANALYTICS_DASHBOARD.md': 'guides/analytique.md',
  'docs/MODE_CLUB.md': 'guides/mode-club.md',
  'docs/EXERCICES_CLUB.md': 'guides/exercices-club.md',
  'docs/RGPD.md': 'guides/rgpd.md',
  'docs/SECURITE_SAISIE_DISTANTE.md': 'guides/securite-saisie-distante.md',
  'docs/AGENT_IA.md': 'guides/agent-ia.md',
  // Référence
  'docs/COMMANDES.md': 'reference/commandes.md',
  'UPDATE_SYSTEM.md': 'reference/mises-a-jour.md',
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
  // Développeurs
  'ARCHITECTURE.md': 'developpeurs/architecture.md',
  'docs/STACK_TECHNIQUE.md': 'developpeurs/stack-technique.md',
  'DEVELOPMENT_GUIDE.md': 'developpeurs/guide.md',
  'docs/adr/README.md': 'developpeurs/adr/index.md',
  'docs/API_CONTRACT.md': 'developpeurs/contrat-api.md',
  'docs/SOCKET_EVENTS.md': 'developpeurs/evenements-socket.md',
  'docs/SECURITE_ELECTRON.md': 'developpeurs/securite-electron.md',
  'wiki/PDF_EXPORT_ARCHITECTURE.md': 'developpeurs/export-pdf.md',
  'docs/UI_PRIMITIVES.md': 'developpeurs/primitives-interface.md',
  'wiki/TOURNAMENT_FLOW.md': 'developpeurs/flux-de-tournoi.md',
  'docs/TRANSLATING.md': 'developpeurs/traduire.md',
  'docs/REMOTE_I18N.md': 'developpeurs/traduction-pages-distantes.md',
  'docs/VERSIONING.md': 'developpeurs/versionnage.md',
  'CONTRIBUTING.md': 'developpeurs/contribuer.md',
  // Projet
  'ROADMAP.md': 'projet/feuille-de-route.md',
  'SECURITY.md': 'projet/securite.md',
};
// Dossiers déplacés en bloc (ADR, captures).
const PREFIXES = {
  'docs/adr/': 'developpeurs/adr/',
  'docs/screenshots/': 'assets/captures/',
};
const DIRS = ['docs', 'wiki'];
// Non publiés : notes internes, maquettes, pages générées pour l'équipe, travaux non livrés.
// Les liens vers ces pages mènent à GitHub.
const EXCLUDED = [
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
const OLD_URLS = { 'README.md': 'presentation.md' };
// Adresses du site déplacées depuis (ancienne → nouvelle), redirigées aussi.
const MOVED = {
  'guides/appareils-cyrano': 'reference/cyrano',
  'guides/qr-wifi': 'guides/saisie-distante', // fusionné dans le guide de la saisie distante
  'docs/WIFI_QR_GUIDE': 'guides/saisie-distante',
  'demarrer/manuel': 'demarrer/premiere-competition', // ancien manuel anglais
  USER_MANUAL: 'demarrer/premiere-competition',
};

/** Chemin publié (relatif à src/) d'un fichier du dépôt, ou null s'il n'est pas publié. */
function publishedPath(rel) {
  rel = rel.split(path.sep).join('/');
  if (rel === 'index.md') return 'index.md'; // accueil (website/home)
  if (EXCLUDED.some(e => rel === e || rel.startsWith(e + '/'))) return null;
  if (PAGES[rel]) return PAGES[rel];
  const prefix = Object.keys(PREFIXES).find(p => rel.startsWith(p));
  if (prefix) return PREFIXES[prefix] + rel.slice(prefix.length);
  if (DIRS.some(d => rel.startsWith(d + '/'))) return rel;
  return null;
}

/** Adresse (dossier) d'une page : guides/arbitrage.md → guides/arbitrage, adr/index.md → adr. */
function urlDir(page) {
  const noExt = page.replace(/\.md$/, '');
  return /(^|\/)(index|README)$/.test(noExt) ? path.posix.dirname(noExt) : noExt;
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

/** Titre (premier `# `) d'une page du dépôt, sans emoji, ou null. */
function pageTitle(repoRel) {
  const file = path.join(ROOT, repoRel);
  if (!repoRel.endsWith('.md') || !fs.existsSync(file)) return null;
  const h1 = fs.readFileSync(file, 'utf8').match(/^#\s+(.+)$/m);
  return h1 ? h1[1].replace(/[\p{Extended_Pictographic}️]/gu, '').trim() : null;
}

/** Réécrit les cibles des liens Markdown `](cible)` hors des blocs de code. */
function rewriteLinks(text, srcRel) {
  const srcDir = path.posix.dirname(srcRel);
  const outDir = path.posix.dirname(publishedPath(srcRel));
  let inFence = false;
  return text
    .split('\n')
    .map(line => {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
      if (inFence) return line;
      // Texte de lien réduit au nom du fichier ([ARBITRAGE.md](ARBITRAGE.md)) : titre de la page.
      line = line.replace(
        /\[`?([^\]`[]+\.md)(#[^\]`]*)?`?\]\(([^)\s#]+\.md)(#[^)\s]*)?\)/g,
        (all, label, labelAnchor, target, anchor = '') => {
          if (path.posix.basename(label) !== path.posix.basename(target)) return all;
          const repoRel = path.posix.normalize(path.posix.join(srcDir, decodeURI(target)));
          const title = publishedPath(repoRel) && pageTitle(repoRel);
          return title ? `[${title}](${target}${anchor})` : all;
        }
      );
      return line.replace(/\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g, (all, target, title) => {
        if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) return all;
        const [file, anchor = ''] = target.split(/#(.*)/s, 2);
        if (!file) return all;
        const repoRel = path.posix.normalize(path.posix.join(srcDir, decodeURI(file)));
        if (repoRel.startsWith('..')) return all;
        if (!fs.existsSync(path.join(ROOT, repoRel))) return all;
        const hash = anchor ? `#${anchor}` : '';
        const isDir = fs.statSync(path.join(ROOT, repoRel)).isDirectory();
        // Lien vers un dossier publié (ex. adr/) : vers sa page d'index.
        const dirIndex = `${repoRel}/README.md`;
        const dest =
          isDir && !fs.existsSync(path.join(ROOT, dirIndex))
            ? null
            : publishedPath(isDir ? dirIndex : repoRel);
        if (dest) {
          const relLink = path.posix.relative(outDir, dest) || path.posix.basename(dest);
          return `](${encodeURI(relLink)}${hash}${title})`;
        }
        const kind = isDir ? 'tree' : 'blob';
        return `](${REPO_URL}/${kind}/${BRANCH}/${encodeURI(repoRel)}${hash}${title})`;
      });
    })
    .join('\n');
}

/** Page HTML qui redirige une ancienne adresse vers la nouvelle (chemins relatifs). */
function redirectPage(fromDir, toDir) {
  const target = (path.posix.relative(fromDir, toDir) || '.') + '/';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Page déplacée</title>
<meta http-equiv="refresh" content="0; url=${target}"><link rel="canonical" href="${target}">
<script>location.replace(${JSON.stringify(target)} + location.hash)</script></head>
<body><p>Cette page a déménagé : <a href="${target}">${target}</a>.</p></body></html>
`;
}

fs.rmSync(OUT, { recursive: true, force: true });

const sources = [
  ...Object.keys(PAGES).filter(rel => !DIRS.some(d => rel.startsWith(d + '/'))),
  ...DIRS.flatMap(d => walk(path.join(ROOT, d)).map(p => path.relative(ROOT, p))),
]
  .map(rel => rel.split(path.sep).join('/'))
  .filter(rel => publishedPath(rel));

const unmapped = sources.filter(
  rel => rel.endsWith('.md') && publishedPath(rel) === rel && !rel.startsWith('docs/adr/')
);
if (unmapped.length) console.warn(`Pages sans adresse dans PAGES : ${unmapped.join(', ')}`);

for (const rel of sources) {
  const page = publishedPath(rel);
  const dest = path.join(OUT, page);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (rel.endsWith('.md')) {
    fs.writeFileSync(dest, rewriteLinks(fs.readFileSync(path.join(ROOT, rel), 'utf8'), rel));
    // Ancienne adresse → nouvelle.
    const oldDir = urlDir(OLD_URLS[rel] || rel);
    const newDir = urlDir(page);
    if (oldDir !== newDir && !sources.some(s => urlDir(publishedPath(s)) === oldDir)) {
      const stub = path.join(OUT, oldDir, 'index.html');
      fs.mkdirSync(path.dirname(stub), { recursive: true });
      fs.writeFileSync(stub, redirectPage(oldDir, newDir));
    }
  } else {
    fs.copyFileSync(path.join(ROOT, rel), dest);
  }
}

for (const [oldDir, newDir] of Object.entries(MOVED)) {
  const stub = path.join(OUT, oldDir, 'index.html');
  fs.mkdirSync(path.dirname(stub), { recursive: true });
  fs.writeFileSync(stub, redirectPage(oldDir, newDir));
}

// Accueil (liens écrits comme depuis la racine du dépôt), styles et logo propres au site.
fs.cpSync(path.join(ROOT, 'website', 'home'), OUT, { recursive: true });
const home = path.join(OUT, 'index.md');
fs.writeFileSync(home, rewriteLinks(fs.readFileSync(home, 'utf8'), 'index.md'));
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.copyFileSync(
  path.join(ROOT, 'resources', 'icons', 'icon.svg'),
  path.join(OUT, 'assets', 'logo.svg')
);
fs.copyFileSync(
  path.join(ROOT, 'resources', 'icons', '256x256.png'),
  path.join(OUT, 'assets', 'favicon.png')
);

console.log(`website/src : ${sources.length} fichiers (branche ${BRANCH})`);
