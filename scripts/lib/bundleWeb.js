/**
 * Mesure du bundle de l'application web du poste (#2578, ADR-0060 lot 5), pour
 * scripts/check-bundle-size.js et ses tests (src/main/station/webBundleBudget.test.ts).
 * Plafonds : web.js ≈ 2.33 MiB et ≈ 11.4 MiB de JS au total en build dev (dont les chunks).
 * Licensed under GPL-3.0
 */
const fs = require('fs');
const path = require('path');

const MiB = 1024 * 1024;
const WEB_BUDGETS = {
  webEntry: 2.6 * MiB,
  // Relevé de 12.50 à 12.70 MiB (23 déc. 2026, accord du mainteneur) : découpe des composants de
  // plus de 1000 lignes #2200 (≈ 12.52 MiB, dev à 12.39 MiB).
  webTotal: 12.7 * MiB,
};

function walkJsFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...walkJsFiles(full));
    else if (entry.name.endsWith('.js') && !entry.name.endsWith('.map.js')) files.push(full);
  }
  return files;
}

/**
 * Taille de web.js (entrée) et total JS du dossier dist/web. `missing` : chemin de web.js absent
 * (build web manquant, échec du contrôle), sinon `entry` et `total` en octets.
 */
function measureWeb(dir) {
  const entry = path.join(dir, 'web.js');
  if (!fs.existsSync(entry)) return { missing: entry };
  const total = walkJsFiles(dir).reduce((acc, f) => acc + fs.statSync(f).size, 0);
  return { missing: null, entry: fs.statSync(entry).size, total };
}

/** Dépassements : noms des budgets web dont la mesure dépasse le plafond */
function overBudget(measure, budgets = WEB_BUDGETS) {
  const over = [];
  if (measure.missing) return over;
  if (measure.entry > budgets.webEntry) over.push('webEntry');
  if (measure.total > budgets.webTotal) over.push('webTotal');
  return over;
}

module.exports = { WEB_BUDGETS, measureWeb, overBudget };
