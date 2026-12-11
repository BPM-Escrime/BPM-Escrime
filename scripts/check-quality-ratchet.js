#!/usr/bin/env node
/**
 * Garde-fou « cliquet » qualité : compte des motifs de dette dans src/
 * (hors tests) et échoue si un compteur dépasse la référence enregistrée.
 *
 *   node scripts/check-quality-ratchet.js            → vérifie (CI)
 *   node scripts/check-quality-ratchet.js --update   → abaisse la référence
 *                                                      aux valeurs actuelles
 *   En CI (CI=true) ou avec --strict : une baisse non verrouillée échoue aussi, la
 *   référence suit donc chaque gain (#1895).
 *   node scripts/check-quality-ratchet.js --list jsxText → détaille un compteur
 *
 * Compteurs :
 *   - jsxText    : texte littéral dans le JSX (renderer) → chaîne non traduite
 *   - jsxAttr    : title / placeholder / aria-label / alt littéraux (renderer)
 *   - any        : `any` explicite (annotations, `as any`)
 *   - console    : appels console.* (préférer @shared/services/logger)
 *   - remoteUnescaped : interpolations `${…}` non échappées dans les gabarits HTML des pages
 *                  distantes (src/remote) : risque XSS (#1147). Échapper avec escHtml
 *                  (/common.js) ou faire précéder un fragment HTML audité d'un commentaire
 *                  « html » (voir scripts/remote-escape-analysis.js).
 *   - remoteHardLocale : locale `'fr-FR'` en dur dans les pages distantes (src/remote) ou
 *                  `lang="fr"` figé / `'fr-FR'` dans les gabarits HTML de src/main/remote/*.ts
 *                  (angle mort de l'AST : JS/HTML dans des template strings, #1344) → langue
 *                  active (`document.documentElement.lang`)
 *   - remoteHardColor : couleur hexadécimale (#rgb, #rrggbb, #rrggbbaa) en dur dans les pages
 *                  distantes (src/remote, hors tokens.css) → `var(--…)` de /tokens.css (#1538)
 *   - emojiLocale : emoji en tête d'une valeur de locale (src/renderer/locales/*.json) → icône lucide (#1532)
 *   - remoteUnnamedButton : `<button>` sans nom accessible dans les pages distantes (src/remote :
 *                  html, js, gabarits) — ni texte, ni `data-i18n`, ni aria-label / aria-labelledby /
 *                  title : icône seule muette pour un lecteur d'écran (RGAA 11.9, #2471)
 *   - remoteEmoji : emoji n'importe où dans les pages distantes (src/remote : html, js, css, i18n/)
 *                  → icône SVG partagée /js/icons.js (bpIcon, data-icon), texte sans emoji (#1532)
 *   - inlineStyle : objets `style={{…}}` dans le JSX (renderer) → classes / tokens CSS (#1157)
 *   - fontSizePx : `fontSize` en px (nombre ou « 12px ») dans le TS/TSX du renderer → échelle
 *                  `var(--fs-*)` en rem (#1156)
 *   - hardLocale : `toLocale*String('fr…')` / `new Intl.*('fr…')` en dur → formatDate /
 *                  formatTime / formatNumber (langue active, #1160)
 *   - serverMessage : `error: '…'` en clair (texte avec espace) dans les réponses du process
 *                  principal (src/main) → code d'erreur stable traduit côté client (#1159)
 *   - tinyFont   : taille de texte sous 12 px (< 0.75rem, ou 4 à 11 px) dans le CSS et les styles TS
 *                  du renderer : texte trop petit (RGAA 10.4, #2471). Les tailles < 4 px (unités d'un
 *                  viewBox SVG) sont ignorées
 *   - diagProbe  : sonde de débogage temporaire (`DIAGNOSTIC`, canal `remote:diag`) restée
 *                  dans src/ (ts, tsx, js, html, hors tests) → logger.debug (#1773)
 *   - thWithoutScope : en-tête `<th>` JSX du renderer sans `scope` (ni `id`, ni rôle) : association
 *                  cellule ↔ en-tête non déclarée (RGAA 5.7, #2471)
 *   - unlabeledField : champ JSX `<input>` / `<select>` / `<textarea>` du renderer sans étiquette :
 *                  ni `<label>` englobant, ni `id` relié à un `htmlFor` du fichier, ni aria-label /
 *                  aria-labelledby / title ; un placeholder n'est pas une étiquette (RGAA 11.1, #2471).
 *                  Ignorés : types hidden, submit, button, checkbox, radio, file, color, range (nom
 *                  porté ailleurs ou sans saisie) et attributs étalés `{...props}`
 *   - rawBtn     : `className` JSX contenant la classe `btn` écrite à la main dans le renderer
 *                  → primitive `<Button variant=… size=…>` (common/Button.tsx, #1529)
 *   - rendererImports : fichiers de src/main, src/shared ou src/database qui importent
 *                  src/renderer (import, export from, import(), require) → règle dans
 *                  src/shared/domain (#1979, docs/adr/0002)
 *   - featuresImports : fichiers de src/main, src/shared ou src/database qui importent
 *                  src/features, couche d'interface (#1979, docs/adr/0004)
 *   - domainUtilsImports : fichiers de src/shared/domain qui importent src/shared/utils.
 *                  Le domaine ne dépend que de shared/types : la règle importée migre dans
 *                  src/shared/domain (docs/adr/0002, #2197)
 *   - ipcChannels : canaux `ipcMain.handle` / `ipcMain.on` / `ipcMain.handleOnce` de src/main.
 *                  Une nouvelle écriture passe par `api:invoke` (contrat), pas par un nouveau
 *                  canal `db:*` / `club:*` (docs/adr/0005, 0018). En plus du nombre, chaque canal
 *                  doit figurer par son nom dans `ipcChannelAllowlist` (quality-baseline.json) :
 *                  un canal nouveau échoue même si un autre disparaît, et `--update` ne l'ajoute
 *                  pas. Seules les fonctions du poste y restent (docs/adr/0030, #2432)
 *   - directDbWrites : appels d'écriture en base (`…db….createX(`, `updateX`, `setX`, `deleteX`…)
 *                  dans src/main/remote et src/main/mcp : le serveur distant et les outils MCP
 *                  écrivent par une commande du contrat (`invokeCommandSync`, `runContractCommand`),
 *                  pas par le dépôt (docs/adr/0005, 0006 ; #2134, #2151)
 *   - depsUnjustified : `eslint-disable(-next)-line react-hooks/exhaustive-deps` sans raison
 *                  écrite après « -- » : corriger la dépendance, ou dire pourquoi elle est
 *                  omise (closure périmée, #2201)
 *   - rawFileName : nom de fichier proposé écrit en dur (littéral ou gabarit) au lieu de
 *                  `exportFileName` (src/shared/utils/fileNames) : `.download = …`,
 *                  `suggestedName:` / `fileName:` / `filename:`, 2e argument de `savePDF`.
 *                  Un nom lié à l'épreuve et sans caractère interdit (#2635)
 *
 * Plafond de longueur (#1155) : aucun fichier source de src/ (hors tests) ne dépasse
 * MAX_LINES lignes. Les fichiers déjà au-dessus sont listés dans `lineExceptions`
 * (quality-baseline.json) avec leur taille actuelle : elle ne peut que baisser, et
 * une exception disparaît d'elle-même quand le fichier repasse sous le plafond.
 *
 * Analyse AST (TypeScript), sortie déterministe. La référence ne peut que
 * baisser : --update refuse d'augmenter un compteur.
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const { analyzeRemoteSource } = require('./remote-escape-analysis');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const BASELINE = path.join(__dirname, 'quality-baseline.json');
const SOURCE_RE = /\.tsx?$/;
const MAX_LINES = 1500;
/** Marge tolérée sous une exception de longueur avant « gain non verrouillé » (#2501) */
const LINE_MARGIN = 50;
const LINE_RE = /\.(tsx?|html|js|css)$/;
const EXCLUDE_RE = /(\.test\.tsx?$|\.spec\.tsx?$|\.d\.ts$|[\\/]__tests__[\\/])/;
const COUNTERS = [
  'jsxText',
  'jsxAttr',
  'any',
  'console',
  'inlineStyle',
  'fontSizePx',
  'hardLocale',
  'serverMessage',
  'rawBtn',
  'emojiUi',
  'unnamedButton',
  'thWithoutScope',
  'unlabeledField',
  'rendererImports',
  'featuresImports',
  'domainUtilsImports',
  'ipcChannels',
  'directDbWrites',
  'depsUnjustified',
  'rawFileName',
];
/** Propriétés qui portent un nom de fichier proposé à l'enregistrement (#2635) */
const FILE_NAME_PROPS = new Set(['suggestedName', 'fileName', 'filename', 'download']);
const isRawString = n => !!n && (ts.isStringLiteralLike(n) || ts.isTemplateExpression(n));
/** Désactivation de react-hooks/exhaustive-deps sans raison écrite après « -- » (#2201) */
const DEPS_DISABLE_RE =
  /eslint-disable(?:-next)?-line\s+react-hooks\/exhaustive-deps(?!\s+--\s*\S)/;
/**
 * Un bouton a un nom accessible s'il a du texte visible (directement ou dans un élément
 * enfant), une expression {…} (libellé calculé), ou un aria-label / aria-labelledby / title.
 * Les icônes seules sans nom sont comptées (#1537).
 */
const NAMING_ATTRS = new Set(['aria-label', 'aria-labelledby', 'title']);
const hasNamingAttr = attributes =>
  attributes.properties.some(p => ts.isJsxAttribute(p) && NAMING_ATTRS.has(p.name.getText()));
const hasAccessibleName = node => {
  if (ts.isJsxExpression(node)) return !!node.expression;
  if (ts.isJsxText(node)) return /[\p{L}\p{N}]/u.test(node.text);
  if (ts.isJsxSelfClosingElement(node)) return hasNamingAttr(node.attributes);
  if (ts.isJsxElement(node)) {
    return hasNamingAttr(node.openingElement.attributes) || node.children.some(hasAccessibleName);
  }
  return false;
};
const FIELD_TAGS = new Set(['input', 'select', 'textarea']);
const FIELD_NAMED_ATTRS = new Set(['aria-label', 'aria-labelledby', 'title']);
const FIELD_SKIP_TYPES = new Set([
  'hidden',
  'submit',
  'button',
  'checkbox',
  'radio',
  'file',
  'color',
  'range',
]);
/** Champ sans étiquette (#2471) : `htmlFor` = textes des initialiseurs htmlFor du fichier */
function isUnlabeledField(node, sf, htmlFor) {
  const tag = node.tagName.getText(sf);
  if (!FIELD_TAGS.has(tag)) return false;
  const attrs = new Map();
  for (const p of node.attributes.properties) {
    if (!ts.isJsxAttribute(p)) return false; // {...props} : étiquette possible, inconnue ici
    const init = p.initializer;
    attrs.set(p.name.getText(sf), init ? init.getText(sf).replace(/^\{|\}$/g, '') : 'true');
  }
  const type = (attrs.get('type') || '').replace(/['"`]/g, '');
  if (FIELD_SKIP_TYPES.has(type)) return false;
  if ([...FIELD_NAMED_ATTRS].some(a => attrs.has(a))) return false;
  if (attrs.has('id') && htmlFor.has(attrs.get('id'))) return false;
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isJsxElement(p) && p.openingElement.tagName.getText(sf) === 'label') return false;
  }
  return true;
}

/** Emoji en tête d'un texte d'interface (icône de fortune) : à remplacer par une icône lucide (#1532) */
const EMOJI_LEAD_RE = /^\s*\p{Extended_Pictographic}/u;
const I18N_ATTRS = new Set(['title', 'placeholder', 'aria-label', 'alt', 'label']);
/** Texte statique d'un className JSX (littéral ou gabarit), sinon null */
const jsxClassText = init => {
  if (!init) return null;
  if (ts.isStringLiteral(init)) return init.text;
  if (!ts.isJsxExpression(init) || !init.expression) return null;
  const e = init.expression;
  if (ts.isStringLiteralLike(e)) return e.text;
  if (ts.isTemplateExpression(e)) {
    return [e.head.text, ...e.templateSpans.map(s => s.literal.text)].join(' ');
  }
  return null;
};
// Au moins deux lettres (latin + accents) : ignore ponctuation, symboles, chiffres.
const WORDISH_RE = /\p{L}{2,}/u;
// Sigles et formats identiques dans toutes les langues : pas de clé de traduction (#1158).
const UNIVERSAL_TEXT = new Set([
  'CSV',
  'JSON',
  'HTML',
  'PDF',
  'XML FFE',
  'URL',
  'IP',
  'QR Code',
  'VS',
  'FRA',
  'WEP',
  'WPA / WPA2 / WPA3',
  'Ctrl',
  'Ctrl K',
  'Esc',
  'Quest',
  'QP',
  'Overlay',
  'Webcam',
  'Logo',
  'min',
]);
const isTranslatable = text => {
  const raw = text.replace(/&[a-z]+;/g, ' ').trim();
  // URL ou chemin (`/lobby`) : pas du texte
  if (/^(https?:|\/)/.test(raw)) return false;
  const norm = raw
    .replace(/[^\p{L}\p{N}/+#.\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return WORDISH_RE.test(norm) && !UNIVERSAL_TEXT.has(norm.replace(/^\/ /, ''));
};

function walk(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walk(fullPath));
    else if (SOURCE_RE.test(entry.name) && !EXCLUDE_RE.test(fullPath)) files.push(fullPath);
  }
  return files;
}

function isRenderer(file) {
  return (
    file.startsWith(path.join(SRC, 'renderer') + path.sep) ||
    file.includes(`${path.sep}features${path.sep}`)
  );
}

const inDir = (file, ...parts) => file.startsWith(path.join(SRC, ...parts) + path.sep);

/** Couche visée par un chemin importé depuis `file` : 'renderer', 'features' ou null (#1979) */
function importedLayer(file, spec) {
  if (/^@renderer\//.test(spec)) return 'renderer';
  if (/^@shared\/utils\//.test(spec)) return 'utils';
  if (!spec.startsWith('.')) return null;
  const target = path.resolve(path.dirname(file), spec);
  if (inDir(target, 'renderer') || target === path.join(SRC, 'renderer')) return 'renderer';
  if (inDir(target, 'features') || target === path.join(SRC, 'features')) return 'features';
  if (inDir(target, 'shared', 'utils')) return 'utils';
  return null;
}

/** Chemin de module d'un import, export from, import() ou require() littéral, sinon null */
function moduleSpecifier(node) {
  if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) {
    return ts.isStringLiteral(node.moduleSpecifier) ? node.moduleSpecifier.text : null;
  }
  if (
    ts.isCallExpression(node) &&
    (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node.expression) && node.expression.text === 'require')) &&
    node.arguments.length === 1 &&
    ts.isStringLiteralLike(node.arguments[0])
  ) {
    return node.arguments[0].text;
  }
  return null;
}

/** Enregistrement d'un canal IPC dans le process principal */
const IPC_REGISTER = new Set(['handle', 'on', 'handleOnce']);
/** Canaux IPC enregistrés (nom, fichier, ligne), relevés par analyze() (#2432) */
let ipcRegistrations = [];
/** Nom d'un canal : texte du littéral, sinon expression telle quelle (`API_CHANNELS.invoke`) */
const ipcChannelName = (arg, sf) =>
  !arg ? '?' : ts.isStringLiteralLike(arg) ? arg.text : arg.getText(sf);

/** Méthode d'écriture d'un dépôt (même liste que scripts/adr-review-report.js) */
const DB_WRITE_RE =
  /^(create|update|delete|set|save|insert|upsert|remove|add|start|close|reopen|finish|record|clear|mark)[A-Z]/;

/**
 * Écritures hors du compteur, nommément : état technique de l'arène (match en cours, file,
 * chrono) gardé pour reprendre après un redémarrage, pas une donnée de l'épreuve (#2175).
 */
const DB_WRITE_EXEMPT = new Set(['saveArenaState']);

/** Le receveur d'un appel passe par `db` : ctx.db.x, deps.db.club.x, db.eventDays.x, this.db.x */
function viaDb(expr) {
  let e = expr;
  while (e) {
    if (ts.isIdentifier(e)) return e.text === 'db';
    if (ts.isPropertyAccessExpression(e)) {
      if (e.name.text === 'db') return true;
      e = e.expression;
    } else if (ts.isNonNullExpression(e) || ts.isParenthesizedExpression(e)) {
      e = e.expression;
    } else return false;
  }
  return false;
}

function analyze(file) {
  const text = fs.readFileSync(file, 'utf8');
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const hits = {};
  for (const key of COUNTERS) hits[key] = [];
  const renderer = isRenderer(file);
  const main = file.startsWith(path.join(SRC, 'main') + path.sep);
  // Serveur distant et outils MCP : écritures par les commandes (#2134, #2151)
  const commandOnly = inDir(file, 'main', 'remote') || inDir(file, 'main', 'mcp');
  // Couches (#1979) : un fichier compte une fois par compteur
  const lowerLayer = inDir(file, 'main') || inDir(file, 'shared') || inDir(file, 'database');
  const domain = inDir(file, 'shared', 'domain');
  const once = (key, line) => {
    if (hits[key].length === 0) hits[key].push(line);
  };
  const isFrLiteral = n => n && ts.isStringLiteralLike(n) && /^fr\b/i.test(n.text);
  const at = node => sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
  text.split('\n').forEach((l, i) => {
    if (DEPS_DISABLE_RE.test(l)) hits.depsUnjustified.push(i + 1);
  });
  // Cibles des <label htmlFor> du fichier, pour relier les champs à leur étiquette (#2471)
  const htmlFor = new Set();
  if (renderer) {
    (function collectFor(n) {
      if (ts.isJsxAttribute(n) && n.name.getText(sf) === 'htmlFor' && n.initializer) {
        htmlFor.add(n.initializer.getText(sf).replace(/^\{|\}$/g, ''));
      }
      ts.forEachChild(n, collectFor);
    })(sf);
  }

  function visit(node) {
    if (lowerLayer) {
      const spec = moduleSpecifier(node);
      const layer = spec && importedLayer(file, spec);
      if (layer === 'renderer') once('rendererImports', at(node));
      if (layer === 'features') once('featuresImports', at(node));
      if (layer === 'utils' && domain) once('domainUtilsImports', at(node));
    }
    if (
      main &&
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'ipcMain' &&
      IPC_REGISTER.has(node.expression.name.text)
    ) {
      hits.ipcChannels.push(at(node));
      ipcRegistrations.push({
        name: ipcChannelName(node.arguments[0], sf),
        file: path.relative(ROOT, file).split(path.sep).join('/'),
        line: at(node),
      });
    }
    if (
      commandOnly &&
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      DB_WRITE_RE.test(node.expression.name.text) &&
      !DB_WRITE_EXEMPT.has(node.expression.name.text) &&
      viaDb(node.expression.expression)
    ) {
      hits.directDbWrites.push(at(node));
    }
    // Nom de fichier proposé en dur, hors exportFileName (#2635)
    if (
      (ts.isPropertyAssignment(node) &&
        FILE_NAME_PROPS.has(node.name.getText(sf)) &&
        isRawString(node.initializer)) ||
      (ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(node.left) &&
        node.left.name.text === 'download' &&
        isRawString(node.right)) ||
      (ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        node.expression.text === 'savePDF' &&
        isRawString(node.arguments[1]))
    ) {
      hits.rawFileName.push(at(node));
    }
    if (node.kind === ts.SyntaxKind.AnyKeyword) hits.any.push(at(node));
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'console'
    ) {
      hits.console.push(at(node));
    }
    if (renderer && ts.isJsxText(node) && isTranslatable(node.text)) {
      hits.jsxText.push(at(node));
    }
    // Emoji comme icône d'interface (texte JSX, littéral, gabarit) (#1532).
    // Hors contenu éditorial (wiki) et texte de commandes slash : ce sont des contenus, pas des icônes.
    const editorial = /[\\/]wiki[\\/]/.test(file) || file.endsWith('slashCommands.ts');
    if (renderer && !editorial) {
      const leadText =
        ts.isJsxText(node) || ts.isStringLiteralLike(node)
          ? node.text
          : ts.isTemplateExpression(node)
            ? node.head.text
            : null;
      if (leadText !== null && EMOJI_LEAD_RE.test(leadText)) {
        hits.emojiUi.push(at(node));
      }
    }
    // Bouton sans nom accessible (icône seule sans aria-label / title) (#1537)
    if (
      renderer &&
      ((ts.isJsxElement(node) &&
        node.openingElement.tagName.getText(sf) === 'button' &&
        !hasNamingAttr(node.openingElement.attributes) &&
        !node.children.some(hasAccessibleName)) ||
        (ts.isJsxSelfClosingElement(node) &&
          node.tagName.getText(sf) === 'button' &&
          !hasNamingAttr(node.attributes)))
    ) {
      hits.unnamedButton.push(at(node));
    }
    // En-tête de tableau sans scope (#2471)
    if (
      renderer &&
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      node.tagName.getText(sf) === 'th' &&
      !node.attributes.properties.some(
        p => !ts.isJsxAttribute(p) || ['scope', 'id', 'role'].includes(p.name.getText(sf))
      )
    ) {
      hits.thWithoutScope.push(at(node));
    }
    // Champ sans étiquette : placeholder seul ou libellé non relié (#2471)
    if (
      renderer &&
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      isUnlabeledField(node, sf, htmlFor)
    ) {
      hits.unlabeledField.push(at(node));
    }
    // Bouton stylé à la main (.btn) au lieu de la primitive <Button> (#1529)
    if (
      renderer &&
      ts.isJsxAttribute(node) &&
      node.name.getText(sf) === 'className' &&
      (jsxClassText(node.initializer) || '').split(/\s+/).includes('btn')
    ) {
      hits.rawBtn.push(at(node));
    }
    if (
      renderer &&
      ts.isJsxAttribute(node) &&
      I18N_ATTRS.has(node.name.getText(sf)) &&
      node.initializer &&
      ts.isStringLiteral(node.initializer) &&
      isTranslatable(node.initializer.text)
    ) {
      hits.jsxAttr.push(at(node));
    }
    if (
      renderer &&
      ts.isJsxAttribute(node) &&
      node.name.getText(sf) === 'style' &&
      node.initializer &&
      ts.isJsxExpression(node.initializer) &&
      node.initializer.expression &&
      ts.isObjectLiteralExpression(node.initializer.expression)
    ) {
      hits.inlineStyle.push(at(node));
    }
    if (
      renderer &&
      ts.isPropertyAssignment(node) &&
      /^['"]?fontSize['"]?$/.test(node.name.getText(sf)) &&
      (ts.isNumericLiteral(node.initializer) ||
        (ts.isStringLiteralLike(node.initializer) &&
          /^\s*[\d.]+px\s*$/.test(node.initializer.text)))
    ) {
      hits.fontSizePx.push(at(node));
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      /^toLocale(Date|Time)?String$/.test(node.expression.name.text) &&
      isFrLiteral(node.arguments[0])
    ) {
      hits.hardLocale.push(at(node));
    }
    if (
      ts.isNewExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'Intl' &&
      isFrLiteral(node.arguments && node.arguments[0])
    ) {
      hits.hardLocale.push(at(node));
    }
    if (
      main &&
      ts.isPropertyAssignment(node) &&
      node.name.getText(sf) === 'error' &&
      ts.isStringLiteralLike(node.initializer) &&
      /\s/.test(node.initializer.text.trim())
    ) {
      hits.serverMessage.push(at(node));
    }
    ts.forEachChild(node, visit);
  }
  visit(sf);
  return hits;
}

const REMOTE_DIR = path.join(SRC, 'remote');
const REMOTE_SKIP = new Set(['i18n.js', 'sw.js', 'common.js']);

/** Pages distantes : interpolations HTML non échappées (une entrée par occurrence) */
function remoteFindings() {
  const out = [];
  for (const name of fs.readdirSync(REMOTE_DIR).sort()) {
    if (!/\.(html|js)$/.test(name) || REMOTE_SKIP.has(name)) continue;
    const text = fs.readFileSync(path.join(REMOTE_DIR, name), 'utf8');
    const lines = analyzeRemoteSource(name, text).map(h => h.line);
    if (lines.length) out.push({ file: `src/remote/${name}`, lines });
  }
  return out;
}

/** Locale fr en dur dans les pages distantes et les gabarits HTML du process principal (#1344) */
function remoteLocaleFindings() {
  const out = [];
  const scan = (file, re) => {
    const lines = [];
    fs.readFileSync(file, 'utf8')
      .split('\n')
      .forEach((l, i) => {
        if (re.test(l)) lines.push(i + 1);
      });
    if (lines.length)
      out.push({ file: path.relative(ROOT, file).split(path.sep).join('/'), lines });
  };
  for (const name of fs.readdirSync(REMOTE_DIR).sort()) {
    if (/\.(html|js)$/.test(name) && !REMOTE_SKIP.has(name))
      scan(path.join(REMOTE_DIR, name), /['"]fr-FR['"]/);
  }
  for (const file of walk(path.join(SRC, 'main', 'remote')).sort()) {
    scan(file, /['"]fr-FR['"]|<html\s+lang=["']fr["']/);
  }
  return out;
}

/** Couleurs hexadécimales en dur dans les pages distantes (hors tokens.css, #1538) */
const HEX_RE = /(?<![\w&#/-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/;
function remoteColorFindings() {
  const out = [];
  const names = [
    ...fs.readdirSync(REMOTE_DIR).sort(),
    ...fs
      .readdirSync(path.join(REMOTE_DIR, 'js'))
      .sort()
      .map(n => `js/${n}`),
  ];
  for (const name of names) {
    if (!/\.(html|js|css)$/.test(name) || name === 'tokens.css') continue;
    const lines = [];
    fs.readFileSync(path.join(REMOTE_DIR, name), 'utf8')
      .split('\n')
      .forEach((l, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(l)) return;
        const cut = l.search(/\s\/\/\s/);
        if (HEX_RE.test(cut === -1 ? l : l.slice(0, cut))) lines.push(i + 1);
      });
    if (lines.length) out.push({ file: `src/remote/${name}`, lines });
  }
  return out;
}

/** Emoji en tête d'un libellé de locale (icône de fortune, #1532) ; hors easter egg `about.easter` */
function localeEmojiFindings() {
  const dir = path.join(SRC, 'renderer', 'locales');
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith('.json')) continue;
    const lines = [];
    fs.readFileSync(path.join(dir, name), 'utf8')
      .split('\n')
      .forEach((l, i) => {
        const m = l.match(/^\s*"([^"]+)":\s*"(.*)/);
        if (m && m[1] !== 'easter' && EMOJI_LEAD_RE.test(m[2])) lines.push(i + 1);
      });
    if (lines.length) out.push({ file: `src/renderer/locales/${name}`, lines });
  }
  return out;
}

const REMOTE_EMOJI_RE =
  /\p{Extended_Pictographic}|\\u\{1[Ff][0-9A-Fa-f]{3}\}|\\u[Dd]83[CcDd]|&#x1[Ff][0-9A-Fa-f]{3};|&#1[23]\d{4};/u;

/** Emoji dans les pages distantes : html/js/css de src/remote, js/ et i18n/ (hors tests, #1532) */
function remoteEmojiFindings() {
  const out = [];
  const names = [];
  for (const sub of ['', 'js', 'i18n']) {
    const dir = path.join(REMOTE_DIR, sub);
    for (const n of fs.readdirSync(dir).sort()) {
      if (/\.(html|js|css)$/.test(n) && !/\.test\./.test(n)) names.push(sub ? `${sub}/${n}` : n);
    }
  }
  for (const name of names) {
    const lines = [];
    fs.readFileSync(path.join(REMOTE_DIR, name), 'utf8')
      .split('\n')
      .forEach((l, i) => {
        // emoji littéral, échappement JS (\u{1F…}, paire de substitution) ou entité HTML (&#x1F…;)
        if (REMOTE_EMOJI_RE.test(l)) lines.push(i + 1);
      });
    if (lines.length) out.push({ file: `src/remote/${name}`, lines });
  }
  return out;
}

const BUTTON_RE = /<button\b([^>]*)>([\s\S]*?)<\/button>/g;
const BUTTON_NAME_ATTR_RE = /\b(aria-label|aria-labelledby|title|data-i18n)\s*=/;
/** Icône seule dans un gabarit : `${bpIcon('x')}`, `${icon(...)}` (aucun texte) */
const TEMPLATE_ICON_RE = /\$\{\s*(?:bpIcon|icon)\s*\([^}]*\}/g;

/**
 * Texte hors balises : chaque `<…>` fermé retiré, un `<` sans `>` gardé. Parcours sans regex :
 * le texte sert au décompte, pas à du HTML (CodeQL js/incomplete-multi-character-sanitization)
 */
function withoutTags(text) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const open = text.indexOf('<', i);
    const close = open === -1 ? -1 : text.indexOf('>', open + 1);
    if (close === -1) return out + text.slice(i);
    out += text.slice(i, open);
    i = close + 1;
  }
  return out;
}

/**
 * Lignes des `<button>` sans nom accessible d'un fichier des pages distantes (#2471) : nom par
 * attribut (aria-label, aria-labelledby, title, data-i18n), par un descendant qui en porte un,
 * par du texte (lettre ou chiffre) ou par une expression de gabarit autre qu'une icône.
 */
function remoteUnnamedButtons(text) {
  const lines = [];
  for (const m of text.matchAll(BUTTON_RE)) {
    const [, attrs, inner] = m;
    if (BUTTON_NAME_ATTR_RE.test(attrs) || BUTTON_NAME_ATTR_RE.test(inner)) continue;
    const visible = withoutTags(inner.replace(TEMPLATE_ICON_RE, '')).replace(
      /&[a-z]+;|&#x?[0-9a-f]+;/gi,
      ''
    );
    if (/[\p{L}\p{N}]/u.test(visible) || visible.includes('${')) continue;
    lines.push(text.slice(0, m.index).split('\n').length);
  }
  return lines;
}

/** Boutons sans nom accessible des pages distantes : html/js de src/remote et js/ (hors tests) */
function remoteUnnamedButtonFindings() {
  const out = [];
  for (const sub of ['', 'js']) {
    const dir = path.join(REMOTE_DIR, sub);
    for (const n of fs.readdirSync(dir).sort()) {
      if (!/\.(html|js)$/.test(n) || /\.test\./.test(n)) continue;
      const name = sub ? `${sub}/${n}` : n;
      const lines = remoteUnnamedButtons(fs.readFileSync(path.join(REMOTE_DIR, name), 'utf8'));
      if (lines.length) out.push({ file: `src/remote/${name}`, lines });
    }
  }
  return out;
}

// CSS des feuilles de style ; styles d'objet TS (les gabarits HTML d'export PDF, imprimés, sont exclus)
const TINY_FONT_CSS_RE = /font-size:\s*([\d.]+)(rem|px)\b/g;
const TINY_FONT_TS_RE = /fontSize:\s*['"]([\d.]+)(rem|px)['"]/g;
const isTinyFont = (v, unit) => (unit === 'rem' ? +v < 0.75 : +v >= 4 && +v < 12);

/** Tailles de texte sous 12 px du renderer (CSS, TS, TSX ; hors tests, #2471) */
function tinyFontFindings() {
  const out = [];
  const stack = [path.join(SRC, 'renderer'), path.join(SRC, 'features')];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (/\.(css|tsx?)$/.test(entry.name) && !EXCLUDE_RE.test(full)) {
        const lines = [];
        const re = entry.name.endsWith('.css') ? TINY_FONT_CSS_RE : TINY_FONT_TS_RE;
        fs.readFileSync(full, 'utf8')
          .split('\n')
          .forEach((l, i) => {
            if ([...l.matchAll(re)].some(m => isTinyFont(m[1], m[2]))) lines.push(i + 1);
          });
        if (lines.length)
          out.push({ file: path.relative(ROOT, full).split(path.sep).join('/'), lines });
      }
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

const DIAG_PROBE_RE = /DIAGNOSTIC|remote:diag/;

/** Sondes de débogage temporaires restées dans src/ (hors tests, #1773) */
function diagProbeFindings() {
  const out = [];
  const stack = [SRC];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (/\.(tsx?|js|html)$/.test(entry.name) && !EXCLUDE_RE.test(full)) {
        const lines = [];
        fs.readFileSync(full, 'utf8')
          .split('\n')
          .forEach((l, i) => {
            if (DIAG_PROBE_RE.test(l)) lines.push(i + 1);
          });
        if (lines.length)
          out.push({ file: path.relative(ROOT, full).split(path.sep).join('/'), lines });
      }
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

/** Longueur (lignes) des fichiers source de src/, hors tests et typages générés */
function fileLengths() {
  const out = {};
  const stack = [SRC];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (LINE_RE.test(entry.name) && !EXCLUDE_RE.test(full)) {
        const text = fs.readFileSync(full, 'utf8');
        const lines = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
        out[path.relative(ROOT, full).split(path.sep).join('/')] = lines;
      }
    }
  }
  return out;
}

/** Fichiers au-dessus du plafond */
function oversized() {
  const res = {};
  for (const [f, n] of Object.entries(fileLengths())) if (n > MAX_LINES) res[f] = n;
  return res;
}

function collect() {
  ipcRegistrations = [];
  const totals = {};
  const details = {};
  for (const key of [
    ...COUNTERS,
    'remoteUnescaped',
    'remoteHardLocale',
    'remoteHardColor',
    'emojiLocale',
    'remoteEmoji',
    'remoteUnnamedButton',
    'tinyFont',
    'diagProbe',
  ]) {
    totals[key] = 0;
    details[key] = [];
  }
  for (const file of walk(SRC).sort()) {
    const hits = analyze(file);
    const rel = path.relative(ROOT, file).split(path.sep).join('/');
    for (const key of Object.keys(hits)) {
      totals[key] += hits[key].length;
      if (hits[key].length) details[key].push({ file: rel, lines: hits[key] });
    }
  }
  details.remoteUnescaped = remoteFindings();
  totals.remoteUnescaped = details.remoteUnescaped.reduce((n, f) => n + f.lines.length, 0);
  details.remoteHardLocale = remoteLocaleFindings();
  totals.remoteHardLocale = details.remoteHardLocale.reduce((n, f) => n + f.lines.length, 0);
  details.remoteHardColor = remoteColorFindings();
  totals.remoteHardColor = details.remoteHardColor.reduce((n, f) => n + f.lines.length, 0);
  details.emojiLocale = localeEmojiFindings();
  totals.emojiLocale = details.emojiLocale.reduce((n, f) => n + f.lines.length, 0);
  details.remoteEmoji = remoteEmojiFindings();
  totals.remoteEmoji = details.remoteEmoji.reduce((n, f) => n + f.lines.length, 0);
  details.remoteUnnamedButton = remoteUnnamedButtonFindings();
  totals.remoteUnnamedButton = details.remoteUnnamedButton.reduce((n, f) => n + f.lines.length, 0);
  details.tinyFont = tinyFontFindings();
  totals.tinyFont = details.tinyFont.reduce((n, f) => n + f.lines.length, 0);
  details.diagProbe = diagProbeFindings();
  totals.diagProbe = details.diagProbe.reduce((n, f) => n + f.lines.length, 0);
  return { totals, details, ipcRegistrations };
}

/** Noms des canaux IPC présents, triés, sans doublon */
const ipcNames = registrations => [...new Set(registrations.map(r => r.name))].sort();

/**
 * Canaux IPC confrontés à la liste autorisée (#2432, docs/adr/0030) : `unknown` = enregistrements
 * hors liste (refusés, même si le nombre de canaux ne monte pas), `removed` = noms de la liste
 * qui ne sont plus enregistrés (gain à verrouiller par --update).
 */
function ipcAllowlistFindings(registrations, allowed) {
  const present = new Set(ipcNames(registrations));
  return {
    unknown: registrations.filter(r => !allowed.includes(r.name)),
    removed: allowed.filter(name => !present.has(name)),
  };
}

function main() {
  const args = process.argv.slice(2);
  const { totals, details, ipcRegistrations: registrations } = collect();

  const listIdx = args.indexOf('--list');
  if (listIdx !== -1) {
    const key = args[listIdx + 1];
    if (!details[key]) {
      console.error(`Compteur inconnu: ${key} (${Object.keys(details).join(', ')})`);
      process.exit(1);
    }
    const sorted = [...details[key]].sort((a, b) => b.lines.length - a.lines.length);
    for (const { file, lines } of sorted)
      console.log(`${String(lines.length).padStart(4)}  ${file}:${lines.join(',')}`);
    return;
  }

  // Lecture directe (pas d'existsSync puis read : CodeQL js/file-system-race)
  let baseline = null;
  try {
    baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }

  if (args.includes('--update')) {
    const next = {};
    for (const [key, value] of Object.entries(totals)) {
      if (baseline && baseline[key] !== undefined && value > baseline[key]) {
        console.error(
          `✗ ${key}: ${value} > référence ${baseline[key]} — corriger plutôt que relever.`
        );
        process.exit(1);
      }
      next[key] = value;
    }
    const big = oversized();
    const known = baseline && baseline.lineExceptions;
    for (const [f, n] of Object.entries(big)) {
      if (known && known[f] === undefined) {
        console.error(
          `✗ ${f}: ${n} lignes > plafond ${MAX_LINES} — nouvelle exception interdite, découper le fichier.`
        );
        process.exit(1);
      }
      if (known && n > known[f]) {
        console.error(`✗ ${f}: ${n} lignes > référence ${known[f]} — découper plutôt que relever.`);
        process.exit(1);
      }
    }
    next.lineExceptions = big;
    // Canaux IPC (#2432) : un retrait se verrouille, un ajout est refusé
    const allowed = baseline && baseline.ipcChannelAllowlist;
    if (allowed) {
      const { unknown } = ipcAllowlistFindings(registrations, allowed);
      for (const r of unknown) {
        console.error(
          `✗ canal IPC ${r.name} (${r.file}:${r.line}) absent de ipcChannelAllowlist — nouvelle exception interdite : contrat (api:invoke) ou PlatformServices.desktop (docs/adr/0030).`
        );
      }
      if (unknown.length) process.exit(1);
    }
    next.ipcChannelAllowlist = ipcNames(registrations);
    fs.writeFileSync(BASELINE, JSON.stringify(next, null, 2) + '\n');
    console.log('Référence mise à jour :', next);
    return;
  }

  if (!baseline) {
    console.error(`Référence absente : lancer "node scripts/check-quality-ratchet.js --update".`);
    process.exit(1);
  }

  let failed = false;
  // CI : un gain non verrouillé échoue, sinon la référence ne baisse jamais (#1895)
  const strict = args.includes('--strict') || process.env.CI === 'true';
  let unlocked = false;
  for (const [key, value] of Object.entries(totals)) {
    const ref = baseline[key];
    if (value > ref) {
      failed = true;
      console.log(`✗ ${key}: ${value} (référence ${ref}, +${value - ref})`);
    } else if (value < ref) {
      unlocked = true;
      console.log(
        `↓ ${key}: ${value} (référence ${ref}) — lancer --update pour verrouiller le gain`
      );
    } else {
      console.log(`✓ ${key}: ${value}`);
    }
  }
  const exceptions = baseline.lineExceptions || {};
  const lengths = fileLengths();
  for (const [f, n] of Object.entries(lengths)) {
    if (n <= MAX_LINES) continue;
    const ref = exceptions[f];
    if (ref === undefined) {
      failed = true;
      console.log(`✗ ${f}: ${n} lignes > plafond ${MAX_LINES} (découper le fichier)`);
    } else if (n > ref) {
      failed = true;
      console.log(`✗ ${f}: ${n} lignes (référence ${ref}, +${n - ref})`);
    } else if (n < ref - LINE_MARGIN) {
      unlocked = true;
      console.log(
        `↓ ${f}: ${n} lignes (référence ${ref}) — lancer --update pour verrouiller le gain`
      );
    }
  }
  for (const f of Object.keys(exceptions)) {
    if (lengths[f] === undefined || lengths[f] <= MAX_LINES) {
      unlocked = true;
      console.log(`↓ ${f}: sous le plafond — lancer --update pour retirer l'exception`);
    }
  }
  const allowed = baseline.ipcChannelAllowlist;
  if (!allowed) {
    failed = true;
    console.log('✗ ipcChannelAllowlist absente de la référence (#2432)');
  } else {
    const { unknown, removed } = ipcAllowlistFindings(registrations, allowed);
    for (const r of unknown) {
      failed = true;
      console.log(
        `✗ canal IPC non autorisé : ${r.name} (${r.file}:${r.line}) — passer par le contrat (api:invoke) ou PlatformServices.desktop (docs/adr/0030)`
      );
    }
    for (const name of removed) {
      unlocked = true;
      console.log(`↓ canal IPC ${name} retiré — lancer --update pour le sortir de la liste`);
    }
  }
  if (strict && unlocked && !failed) {
    console.error(
      '\nGain non verrouillé : lancer "node scripts/check-quality-ratchet.js --update" et committer scripts/quality-baseline.json.'
    );
    process.exit(1);
  }
  if (failed) {
    console.error(
      '\nDette en hausse. Détail : node scripts/check-quality-ratchet.js --list <compteur>'
    );
    process.exit(1);
  }
}

// Exécuté en ligne de commande ; importé par les tests (ipcChannelAllowlist.test.ts)
if (require.main === module) main();

module.exports = { ipcAllowlistFindings, remoteUnnamedButtons, collect, BASELINE };
