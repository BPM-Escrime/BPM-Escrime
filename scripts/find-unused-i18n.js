#!/usr/bin/env node
/**
 * Liste (ou retire, avec --write) les clés de src/renderer/locales/fr.json sans référence dans
 * src/ (#2219). Conservateur : en cas de doute, la clé est gardée.
 *
 * Une clé est utilisée si, dans le code de src/ (hors locales de l'écran et locales distantes) :
 *  - elle apparaît telle quelle, ou sans son suffixe de pluriel (`_zero|_one|_two|_few|_many|_other`),
 *    dans un jeton `a.b.c` (appel t(), `labelKey`, tableau de clés, menus…) ;
 *  - un préfixe dynamique la couvre : `t(`a.b.${x}`)`, `'a.b.' + x`, `'a.b_' + x` ;
 *  - un jeton pointé est un préfixe de chemin de la clé (`const base = 'a.b'` puis `${base}.c`) ;
 *  - sa section est lue par un accesseur à préfixe implicite (`pdfT('clé', …)` pour `pdf.`,
 *    `errors.${code}` pour les codes du catalogue) : le dernier segment est alors cherché comme
 *    chaîne littérale (SUFFIX_SECTIONS).
 *
 * Usage : node scripts/find-unused-i18n.js [--json] [--write] [--check]
 *   --write : retire les clés inutilisées des locales de l'écran
 *   --check : échoue (exit 1) s'il en reste (contrôle CI)
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const LOCALES_DIR = path.join(SRC, 'renderer', 'locales');
const REMOTE_I18N_DIR = path.join(SRC, 'remote', 'i18n');
const REFERENCE_LOCALE = 'fr';
const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;
/**
 * Process principal, pages distantes, base : ils ne lisent pas ces locales. Un jeton exact y compte
 * (clé renvoyée à l'écran), pas un préfixe dynamique (`settings.${k}` du moteur n'est pas une clé).
 */
const NO_PREFIX_DIRS = new RegExp(
  `${SRC.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/(main|remote|database)/`
);
const SOURCE_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|vue|html|json)$/;

/**
 * Sections lues par un accesseur qui ajoute le préfixe : le jeton complet n'apparaît jamais dans
 * le code. Les clés y sont gardées si leur dernier segment (sans pluriel) est une chaîne littérale.
 */
const SUFFIX_SECTIONS = ['pdf', 'errors'];

function flatten(obj, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      flatten(value, full, out);
    } else {
      out[full] = value;
    }
  }
  return out;
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (full === REMOTE_I18N_DIR) continue;
      walk(full, out);
    } else if (SOURCE_EXT.test(entry.name)) {
      if (path.dirname(full) === LOCALES_DIR && entry.name.endsWith('.json')) continue;
      out.push(full);
    }
  }
  return out;
}

/** Jetons du code : exacts, préfixes dynamiques, littéraux (pour les sections à accesseur). */
function collectTokens(text, withPrefixes = true) {
  const tokens = new Set();
  const prefixes = new Set();
  const literals = new Set();
  for (const m of text.matchAll(/[A-Za-z_][\w-]*(?:\.[\w-]+)*/g)) tokens.add(m[0]);
  // préfixe suivi d'une interpolation : `a.b.${x}`, `a.b_${x}`, `a.${x}.c`
  if (withPrefixes) {
    for (const m of text.matchAll(/([A-Za-z_][\w-]*(?:\.[\w-]+)*[._]?)\$\{/g)) prefixes.add(m[1]);
  }
  for (const m of text.matchAll(/(['"`])([\w.-]*)\1/g)) {
    literals.add(m[2]);
    // `'a.b.' + x` : chaîne terminée par . ou _ (ou toute chaîne suivie de +) → préfixe
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 6);
    if (withPrefixes && (/^\s*\+/.test(after) || /[._]$/.test(m[2]))) prefixes.add(m[2]);
  }
  return { tokens, prefixes, literals };
}

/** Jetons de tous les fichiers (un fichier à la fois : les apostrophes du français désapparient les guillemets). */
function collectAll(files) {
  const all = { tokens: new Set(), prefixes: new Set(), literals: new Set() };
  for (const file of files) {
    const one = collectTokens(fs.readFileSync(file, 'utf8'), !NO_PREFIX_DIRS.test(file));
    for (const name of Object.keys(all)) for (const v of one[name]) all[name].add(v);
  }
  return all;
}

function findUnused(frFlat, { tokens, prefixes, literals }) {
  const pathPrefixes = [...tokens].filter(t => t.includes('.'));
  // un préfixe sans point n'est pas un chemin de clé (`a${x}`, `'_' + x`) ; pdf et errors : accesseur
  const prefixList = [...prefixes].filter(
    p => p.includes('.') && !SUFFIX_SECTIONS.includes(p.split('.')[0])
  );
  const unused = [];
  for (const key of Object.keys(frFlat)) {
    const base = key.replace(PLURAL_SUFFIX, '');
    if (tokens.has(key) || tokens.has(base)) continue;
    if (prefixList.some(p => key.startsWith(p) || base.startsWith(p))) continue;
    if (pathPrefixes.some(p => key.startsWith(`${p}.`))) continue;
    // `_two` / `_one`… peuvent être la fin d'un nom (`team_min_two`) : le nom entier compte aussi
    const lastOf = k => k.split('.').pop();
    // errors : codes du catalogue (src/shared/api/errors.ts), clés d'objet ou chaînes
    const section = key.split('.')[0];
    const seen = k => literals.has(k) || (section === 'errors' && tokens.has(k));
    if (SUFFIX_SECTIONS.includes(section) && (seen(lastOf(key)) || seen(lastOf(base)))) continue;
    unused.push(key);
  }
  return unused;
}

/** Copie de l'arbre sans les feuilles listées (objets vides retirés). */
function removeKeys(obj, keys) {
  const drop = new Set(keys);
  const walkObj = (node, prefix) => {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      const full = prefix ? `${prefix}.${k}` : k;
      if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
        const child = walkObj(v, full);
        if (Object.keys(child).length > 0) out[k] = child;
      } else if (!drop.has(full)) {
        out[k] = v;
      }
    }
    return out;
  };
  return walkObj(obj, '');
}

/** Clés de fr.json (aplaties) et celles sans référence dans src/. */
function analyse() {
  const frPath = path.join(LOCALES_DIR, `${REFERENCE_LOCALE}.json`);
  const frFlat = flatten(JSON.parse(fs.readFileSync(frPath, 'utf8')));
  return { frFlat, unused: findUnused(frFlat, collectAll(walk(SRC))) };
}

function run(argv) {
  const { frFlat, unused } = analyse();
  const localeNames = fs
    .readdirSync(LOCALES_DIR)
    .filter(f => f.endsWith('.json'))
    .map(f => f.replace(/\.json$/, ''));

  let savedTotal = 0;
  const perLocale = {};
  for (const name of localeNames) {
    const file = path.join(LOCALES_DIR, `${name}.json`);
    const raw = fs.readFileSync(file, 'utf8');
    const next = `${JSON.stringify(removeKeys(JSON.parse(raw), unused), null, 2)}\n`;
    const saved = Buffer.byteLength(raw) - Buffer.byteLength(next);
    perLocale[name] = saved;
    savedTotal += saved;
    if (argv.includes('--write')) fs.writeFileSync(file, next);
  }

  if (argv.includes('--json')) {
    console.log(JSON.stringify({ unused, perLocale, savedTotal }, null, 2));
  } else {
    for (const key of unused) console.log(key);
    console.log(`\n${unused.length} clé(s) inutilisée(s) sur ${Object.keys(frFlat).length} (fr)`);
    console.log(`Octets économisables sur ${localeNames.length} locales : ${savedTotal}`);
    for (const [name, n] of Object.entries(perLocale)) console.log(`  ${name}: ${n}`);
  }
  if (argv.includes('--check') && unused.length > 0) {
    console.error('Clés i18n inutilisées : retirer avec `npm run find:unused-i18n -- --write`.');
    process.exit(1);
  }
}

module.exports = {
  analyse,
  flatten,
  collectTokens,
  collectAll,
  findUnused,
  removeKeys,
  PLURAL_SUFFIX,
};
if (require.main === module) run(process.argv.slice(2));
