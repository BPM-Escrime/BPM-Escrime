#!/usr/bin/env node
/**
 * Garde-fou taille bundle renderer (JS hors sourcemaps). Trois budgets :
 *   - initial : chunks chargés au démarrage (runtime, react, vendors, main)
 *   - chunk   : plus gros chunk chargé à la demande (React.lazy / import())
 *   - total   : somme de tous les fichiers JS
 *
 * Seuils calés avec ~25-35 % de marge sur les tailles mesurées en octobre 2026
 * (build dev : initial ≈ 2.06 MiB, plus gros chunk CompetitionView ≈ 0.78 MiB,
 * total ≈ 4.49 MiB).
 */
const fs = require('fs');
const path = require('path');

const DIST_DIR = path.join(__dirname, '..', 'dist', 'renderer');
const MiB = 1024 * 1024;
const INITIAL_CHUNKS = new Set(['runtime.js', 'react.js', 'vendors.js', 'main.js']);
const DT_DIR = path.join(__dirname, '..', 'dist', 'remote', 'dt');
const JURY_DIR = path.join(__dirname, '..', 'dist', 'remote', 'jury');
const WEB_DIR = path.join(__dirname, '..', 'dist', 'web');
const { WEB_BUDGETS, measureWeb } = require('./lib/bundleWeb');
const BUDGETS = {
  ...WEB_BUDGETS,
  // Vue DT dans un navigateur (ADR-0020, webpack.dt.config.js) : dt.js ≈ 1.65 MiB en build dev (nov. 2026)
  dt: 2.25 * MiB,
  // Page du juré (ADR-0098, webpack.jury.config.js) : jury.js ≈ 1.88 MiB en build dev (déc. 2026)
  jury: 2.25 * MiB,
  // Relevé de 2.75 à 2.85 MiB (27 nov. 2026, accord du mainteneur) : G0 de #1948, ADR-0044
  // (règle de rencontre des équipes, éditeur et écran des équipes ; ≈ 2.83 MiB).
  initial: 2.85 * MiB,
  chunk: 1.25 * MiB, // CompetitionView ≈ 1.23 MiB en build dev (25 nov. 2026, modales rares en React.lazy)
  // ≈ 9.25 MiB en build dev (25 nov. 2026 ; 9.00 MiB avec ADR-0028 lots C1-C3, 8.51 MiB avec #1981).
  // Relevé de 9.50 à 9.60 MiB (26 nov. 2026) : F2 de #2013, ADR-0041 (contrôles S1 à S6, remarques
  // situées, mode expert de l'éditeur ; ≈ 9.54 MiB). Le build dev n'est pas minifié : le code et ses
  // commentaires comptent en entier.
  // Relevé de 9.60 à 9.75 MiB (27 nov. 2026, accord du mainteneur) : F4 de #2013, ADR-0043
  // (vagues, têtes de poule, binômes ; ≈ 9.61 MiB). F4e retire le code du mode spécial.
  // Relevé de 9.75 à 9.80 MiB (2 déc. 2026, accord du mainteneur) : croissance de dev (≈ 9.76 MiB).
  // Relevé de 9.80 à 9.85 MiB (2 déc. 2026, accord du mainteneur) : bandeau d'épreuve #2541,
  // audit RGAA #2471.
  // Relevé de 9.85 à 9.95 MiB (4 déc. 2026, accord du mainteneur) : impression du tableau,
  // matchs déjà saisis exclus #2493 et feuilles des matchs de classement #2492 (≈ 9.85 MiB).
  // Relevé de 9.95 à 10.05 MiB (9 déc. 2026, accord du mainteneur) : fenêtres de compétition
  // détachées, multi-écrans #2610, ADR-0061 (≈ 9.96 MiB).
  // Relevé de 10.05 à 10.15 MiB (11 déc. 2026, accord du mainteneur) : raison des boutons
  // désactivés #2638 (30 libellés en 10 langues, ReasonButton ; ≈ 10.06 MiB, dev à 10.03 MiB).
  // Relevé de 10.15 à 10.25 MiB (11 déc. 2026, accord du mainteneur) : accueil regroupé par
  // journée, tri par heure de début, carte enrichie #2699 (≈ 10.154 MiB, dev à 10.145 MiB).
  // Relevé de 10.25 à 10.35 MiB (12 déc. 2026, accord du mainteneur) : vue Plan de l'onglet
  // Salle #1958, ADR-0069 (Gantt des pistes, charge des arbitres, 10 langues ; ≈ 10.28 MiB).
  // Relevé de 10.35 à 10.45 MiB (13 déc. 2026, accord du mainteneur, demande explicite de
  // l'utilisateur) : correction d'une feuille de poule signée, ADR-0072 (#2749 ; ≈ 10.40 MiB).
  // Relevé de 10.45 à 10.55 MiB (15 déc. 2026, accord du mainteneur) : plan publié de la
  // journée #2702, ADR-0079 (blocs déplacés, publication, retard, 10 langues ; ≈ 10.49 MiB, dev à
  // 10.41 MiB).
  // Relevé de 10.55 à 10.65 MiB (15 déc. 2026, accord du mainteneur) : poules de niveau au
  // 2ᵉ tour #2798, ADR-0081 (option de l'éditeur, préparation, 10 langues ; total ≈ 10.55 MiB,
  // au-dessus du budget de quelques Ko).
  // Relevé de 10.65 à 10.75 MiB (15 déc. 2026, accord du mainteneur) : écran « Comptes » RBAC
  // lot 5 #2526, ADR-0054 (éditeur de rôles, matrice, journal, sélecteur de portée, 10 langues ;
  // total ≈ 10.66 MiB).
  // Relevé de 10.75 à 11 MiB (17 déc. 2026, demande explicite de l'utilisateur : « corrige les
  // builds actions ») : escrime artistique #2302, ADR-0087 et ADR-0088 (domaine artistic/, contrat,
  // écran du poste, 10 langues ; total ≈ 10.84 MiB).
  // Relevé de 11 à 11.1 MiB (17 déc. 2026, accord du mainteneur, demande explicite de
  // l'utilisateur) : durée moyenne de combat par membre du Mode Club (#1872 ; total ≈ 11.00 MiB).
  // Relevé de 11.1 à 11.2 MiB (18 déc. 2026, demande explicite de l'utilisateur : « les builds
  // actions sont en failed. corrige ») : `dev` dépassait de 0.01 MiB (total ≈ 11.11 MiB).
  // Relevé de 11.2 à 11.25 MiB (22 déc. 2026, accord du mainteneur) : déplacement de plusieurs
  // matchs (#2911) ; `dev` était à moins de 1 Ko du budget après dompurify 3.5.2 (#2916).
  // Relevé de 11.25 à 12 MiB (22 déc. 2026, demande explicite de l'utilisateur : « relève
  // directement à 12 ») : marge pour les prochaines fonctions.
  // Relevé de 12 à 12.1 MiB (31 déc. 2026, demande explicite de l'utilisateur) : épreuve sur
  // plusieurs journées #2703, ADR-0119 (écran, contrat, 10 langues ; total ≈ 12.004 MiB).
  // Relevé de 12.1 à 12.2 MiB (accord de l'utilisateur, 31 déc. 2026, jusqu'à 12.3) : Kata noté de
  // bout en bout #3081, ADR-0125 (domaine, feuille chargée à la demande, 10 langues ; ≈ 12.14 MiB).
  total: 12.2 * MiB,
};

function walkJsFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    // pdf.js (boîte d'impression, #1214) : ressource statique chargée à la demande, hors bundle
    if (entry.isDirectory() && entry.name === 'pdfjs') continue;
    if (entry.isDirectory()) {
      files.push(...walkJsFiles(fullPath));
    } else if (entry.name.endsWith('.js') && !entry.name.endsWith('.map.js')) {
      files.push(fullPath);
    }
  }
  return files;
}

if (!fs.existsSync(DIST_DIR)) {
  console.error(
    `Dossier introuvable: ${DIST_DIR}. Lancer "npm run build:renderer" avant ce script.`
  );
  process.exit(1);
}

const sizes = walkJsFiles(DIST_DIR)
  .map(f => ({ file: path.relative(DIST_DIR, f), bytes: fs.statSync(f).size }))
  .sort((a, b) => b.bytes - a.bytes);

const toMiB = b => (b / MiB).toFixed(2);
const initial = sizes.filter(s => INITIAL_CHUNKS.has(s.file));
const lazy = sizes.filter(s => !INITIAL_CHUNKS.has(s.file));
const sum = list => list.reduce((acc, s) => acc + s.bytes, 0);

console.log('Chunks initiaux :');
for (const { file, bytes } of initial) console.log(`  ${toMiB(bytes)} MiB  ${file}`);
console.log(`\nChunks à la demande (${lazy.length}, 10 plus lourds) :`);
for (const { file, bytes } of lazy.slice(0, 10)) console.log(`  ${toMiB(bytes)} MiB  ${file}`);

const results = [
  { name: 'initial', value: sum(initial), label: 'chargement initial' },
  {
    name: 'chunk',
    value: lazy.length ? lazy[0].bytes : 0,
    label: `plus gros chunk (${lazy[0]?.file ?? '—'})`,
  },
  { name: 'total', value: sum(sizes), label: 'total JS' },
];
// Bundle de la vue DT (sans les chunks de langue, chargés à la demande)
const dtMain = path.join(DT_DIR, 'dt.js');
if (fs.existsSync(dtMain)) {
  results.push({ name: 'dt', value: fs.statSync(dtMain).size, label: 'vue DT (dt.js)' });
} else {
  console.warn(
    `\n(vue DT absente : ${path.relative(process.cwd(), dtMain)}, lancer npm run build:dt)`
  );
}

// Page du juré (ADR-0098)
const juryMain = path.join(JURY_DIR, 'jury.js');
if (fs.existsSync(juryMain)) {
  results.push({
    name: 'jury',
    value: fs.statSync(juryMain).size,
    label: 'page du juré (jury.js)',
  });
} else {
  console.warn(
    `\n(page du juré absente : ${path.relative(process.cwd(), juryMain)}, lancer npm run build:jury)`
  );
}

// Application web du poste (--server, ADR-0060) : entrée et total. Absente = échec (la CI
// construit dist/web avant ce contrôle, build:renderer).
const web = measureWeb(WEB_DIR);
const webMissing = !!web.missing;
if (webMissing) {
  console.error(
    `\n✗ Application web absente : ${path.relative(process.cwd(), web.missing)} (npm run build:web)`
  );
} else {
  results.push({ name: 'webEntry', value: web.entry, label: 'application web (web.js)' });
  results.push({ name: 'webTotal', value: web.total, label: 'application web : total JS' });
}

console.log('');
let failed = false;
for (const { name, value, label } of results) {
  const budget = BUDGETS[name];
  const ok = value <= budget;
  if (!ok) failed = true;
  console.log(`${ok ? '✓' : '✗'} ${label} : ${toMiB(value)} MiB (budget ${toMiB(budget)} MiB)`);
}

if (lazy.length === 0) {
  // Sans chunk séparé, React.lazy ne découpe plus rien (ex. ts-loader en module commonjs)
  failed = true;
  console.error('✗ Aucun chunk à la demande : le découpage du code est cassé.');
}

if (failed || webMissing) {
  console.error('\n✗ Bundle hors budget.');
  process.exit(1);
}

console.log('\n✓ Bundle dans le budget.');
