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
// Usage : node website/prepare.mjs [branche] [--strict]   (défaut : dev)
// --strict : échec si une page Markdown publiée n'a pas d'adresse dans website/pages.mjs.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, PREFIXES, DIRS, EXCLUDED, OLD_URLS, MOVED } from './pages.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'website', 'src');
const args = process.argv.slice(2);
const STRICT = args.includes('--strict');
const BRANCH = args.find(a => !a.startsWith('--')) || 'dev';
const REPO_URL = 'https://github.com/BPM-Escrime/BPM-Escrime';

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
  // Sans emoji ni numéro d'issue : le titre sert de texte de lien, y compris dans les guides.
  return h1
    ? h1[1]
        .replace(/[\p{Extended_Pictographic}️]/gu, '')
        .replace(/\s*\(#\d+\)/g, '')
        .trim()
    : null;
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
if (unmapped.length) {
  console.warn(`Pages sans adresse dans website/pages.mjs : ${unmapped.join(', ')}`);
  if (STRICT) process.exit(1);
}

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
