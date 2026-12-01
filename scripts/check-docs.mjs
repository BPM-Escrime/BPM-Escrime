#!/usr/bin/env node
// Contrôle des guides utilisateur (npm run check:docs).
//
// Guides = pages publiées sous demarrer/ ou guides/ dans website/pages.mjs. Lecteurs :
// organisateurs, arbitres, responsables de club. Le détail technique va dans les
// références (*_TECHNIQUE.md, CYRANO.md…), pas dans les guides (CONTRIBUTING.md,
// « Écrire la documentation »).
//
// Échec si un guide contient : un numéro d'issue (#1234), une référence ADR, un chemin
// de code (src/…), une version de build en dur (build #2041).
//
// --labels : liste en plus, pour information, les textes en gras absents des chaînes de
// l'interface (fr.json, pages distantes, menu natif). Beaucoup sont de simples mises en
// relief ; les autres sont des libellés d'écran à vérifier.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES } from '../website/pages.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LABELS = process.argv.includes('--labels');

const RULES = [
  { re: /(^|[\s([,;])#\d{3,5}\b/, why: "numéro d'issue" },
  { re: /\bADR[- ]?\d{4}\b|\badr\/\d{4}/i, why: 'référence ADR' },
  { re: /(^|[\s(`'"[])src\/[\w./-]+/, why: 'chemin de code' },
  { re: /\bbuild\s+#?\d{3,5}\b/i, why: 'build en dur' },
];

const guides = Object.entries(PAGES)
  .filter(([, page]) => /^(demarrer|guides)\//.test(page))
  .map(([file]) => file)
  .filter(file => fs.existsSync(path.join(ROOT, file)));

/**
 * Ligne sans commentaires HTML fermés sur la ligne. Parcours sans regex : texte vérifié, jamais
 * rendu (CodeQL js/bad-tag-filter, js/incomplete-multi-character-sanitization)
 */
function withoutComments(line) {
  let out = '';
  let i = 0;
  while (i < line.length) {
    const open = line.indexOf('<!--', i);
    const close = open === -1 ? -1 : line.indexOf('-->', open + 4);
    if (close === -1) return out + line.slice(i);
    out += line.slice(i, open);
    i = close + 3;
  }
  return out;
}

/** Texte sans blocs de code ni commentaires HTML, numéros de ligne conservés. */
function proseLines(text) {
  let fence = false;
  return text.split('\n').map(line => {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      return '';
    }
    return fence ? '' : withoutComments(line);
  });
}

let errors = 0;
for (const file of guides) {
  proseLines(fs.readFileSync(path.join(ROOT, file), 'utf8')).forEach((line, i) => {
    for (const { re, why } of RULES) {
      const m = line.match(re);
      if (m) {
        errors++;
        console.log(`${file}:${i + 1} : ${why} (« ${m[0].trim()} »)`);
      }
    }
  });
}

if (LABELS) {
  const norm = s => s.normalize('NFC').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ');
  const ui = norm(
    ['src/renderer/locales/fr.json', 'src/remote/i18n/fr.js', 'src/main/menuLabels.ts']
      .map(f => fs.readFileSync(path.join(ROOT, f), 'utf8'))
      .join('\n')
  );
  console.log('\nTextes en gras absents de l’interface (information) :');
  for (const file of guides) {
    const missing = new Set();
    const text = proseLines(fs.readFileSync(path.join(ROOT, file), 'utf8')).join('\n');
    for (const m of text.matchAll(/\*\*([^*\n]{3,60})\*\*/g)) {
      const s = m[1].replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '').trim();
      if (s.length >= 3 && !/^\d/.test(s) && !ui.includes(norm(s))) missing.add(s);
    }
    if (missing.size) console.log(`- ${file} : ${[...missing].join(' · ')}`);
  }
}

if (errors) {
  console.log(
    `\n✗ ${errors} problème(s) dans les guides. Ces éléments vont dans la référence technique (CONTRIBUTING.md, « Écrire la documentation »).`
  );
  process.exit(1);
}
console.log(`✓ ${guides.length} guides conformes.`);
