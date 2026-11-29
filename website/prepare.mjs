#!/usr/bin/env node
// Prépare les sources du site de documentation (Zensical, website/mkdocs.yml).
//
// Copie dans website/src/ les pages publiées en gardant l'arborescence du dépôt
// (racine, docs/, wiki/) : les liens relatifs entre pages restent valides.
// Les liens vers un fichier non publié (code source, scripts, pages internes)
// deviennent des liens vers GitHub, sur la branche construite.
//
// Usage : node website/prepare.mjs [branche]   (défaut : dev)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'website', 'src');
const BRANCH = process.argv[2] || 'dev';
const REPO_URL = 'https://github.com/BPM-Escrime/BPM-Escrime';

// Pages de la racine publiées. README.md devient presentation.md (index.md = accueil du site).
const ROOT_PAGES = [
  'ARCHITECTURE.md',
  'CONTRIBUTING.md',
  'DEVELOPMENT_GUIDE.md',
  'FILE_FORMATS.md',
  'INSTALLATION.md',
  'MIGRATION_GUIDE.md',
  'REMOTE_SCORE_GUIDE.md',
  'ROADMAP.md',
  'SECURITY.md',
  'TROUBLESHOOTING.md',
  'UPDATE_SYSTEM.md',
  'USER_MANUAL.md',
];
const RENAMED = { 'README.md': 'presentation.md' };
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

/** Chemin publié (relatif à src/) d'un fichier du dépôt, ou null s'il n'est pas publié. */
function publishedPath(rel) {
  rel = rel.split(path.sep).join('/');
  if (RENAMED[rel]) return RENAMED[rel];
  if (ROOT_PAGES.includes(rel)) return rel;
  if (EXCLUDED.some(e => rel === e || rel.startsWith(e + '/'))) return null;
  if (DIRS.some(d => rel.startsWith(d + '/'))) return rel;
  return null;
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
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
      return line.replace(/\]\(([^)\s]+)((?:\s+"[^"]*")?)\)/g, (all, target, title) => {
        if (/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) return all;
        const [file, anchor = ''] = target.split(/#(.*)/s, 2);
        if (!file) return all;
        const repoRel = path.posix.normalize(path.posix.join(srcDir, decodeURI(file)));
        if (repoRel.startsWith('..')) return all;
        const dest = publishedPath(repoRel);
        const hash = anchor ? `#${anchor}` : '';
        if (dest && fs.existsSync(path.join(ROOT, repoRel))) {
          const relLink = path.posix.relative(outDir, dest) || path.posix.basename(dest);
          return `](${encodeURI(relLink)}${hash}${title})`;
        }
        if (!fs.existsSync(path.join(ROOT, repoRel))) return all;
        const kind = fs.statSync(path.join(ROOT, repoRel)).isDirectory() ? 'tree' : 'blob';
        return `](${REPO_URL}/${kind}/${BRANCH}/${encodeURI(repoRel)}${hash}${title})`;
      });
    })
    .join('\n');
}

fs.rmSync(OUT, { recursive: true, force: true });

const sources = [
  ...ROOT_PAGES,
  ...Object.keys(RENAMED),
  ...DIRS.flatMap(d => walk(path.join(ROOT, d)).map(p => path.relative(ROOT, p))),
].filter(rel => publishedPath(rel));

for (const rel of sources) {
  const dest = path.join(OUT, publishedPath(rel));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (rel.endsWith('.md')) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    fs.writeFileSync(dest, rewriteLinks(text, rel.split(path.sep).join('/')));
  } else {
    fs.copyFileSync(path.join(ROOT, rel), dest);
  }
}

// Accueil, styles et logo propres au site.
fs.cpSync(path.join(ROOT, 'website', 'home'), OUT, { recursive: true });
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
