#!/usr/bin/env node
/**
 * Icônes de l'application à partir des sources SVG de resources/icons :
 *   icon.svg        dessin complet, 48 px et plus
 *   icon-small.svg  dessin simplifié, 32 px et moins (barre des tâches, titre de fenêtre)
 *
 * Produit dans resources/icons :
 *   NxN.png (16 à 512, thème d'icônes Linux), icon.png (512, fenêtre),
 *   icon.ico (Windows, 16 à 256), icon.icns (macOS, 16 à 1024, marge de la grille Apple).
 *
 * Rendu par Chromium (Playwright, déjà en devDependencies) ; ICO et ICNS assemblés ici
 * (entrées PNG), sans dépendance supplémentaire.
 *
 * Usage : npm run icons
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('@playwright/test');

const DIR = path.resolve(__dirname, '..', 'resources', 'icons');
const SMALL_MAX = 32;
/** Grille Apple : dessin de 824 px dans un canevas de 1024 px. */
const MAC_SCALE = 824 / 1024;

const svgSource = px =>
  fs.readFileSync(path.join(DIR, px <= SMALL_MAX ? 'icon-small.svg' : 'icon.svg'));

async function render(page, px, scale = 1) {
  const data = svgSource(px).toString('base64');
  const inner = Math.round(px * scale);
  const offset = Math.round((px - inner) / 2);
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">` +
      `<img src="data:image/svg+xml;base64,${data}" width="${inner}" height="${inner}" ` +
      `style="position:absolute;left:${offset}px;top:${offset}px"></body></html>`
  );
  await page.waitForFunction(() => document.images[0].complete);
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: px, height: px } });
}

/** ICO : en-tête, répertoire, puis les PNG bout à bout. */
function buildIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const entries = images.map(({ px, png }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(px >= 256 ? 0 : px, 0);
    e.writeUInt8(px >= 256 ? 0 : px, 1);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += png.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...images.map(i => i.png)]);
}

/** ICNS : blocs type (4 octets) + longueur (big-endian, en-tête compris) + PNG. */
function buildIcns(images) {
  const blocks = images.map(({ type, png }) => {
    const h = Buffer.alloc(8);
    h.write(type, 0, 'ascii');
    h.writeUInt32BE(png.length + 8, 4);
    return Buffer.concat([h, png]);
  });
  const total = 8 + blocks.reduce((n, b) => n + b.length, 0);
  const h = Buffer.alloc(8);
  h.write('icns', 0, 'ascii');
  h.writeUInt32BE(total, 4);
  return Buffer.concat([h, ...blocks]);
}

const ICNS_TYPES = [
  ['icp4', 16],
  ['ic11', 32],
  ['icp5', 32],
  ['ic12', 64],
  ['ic07', 128],
  ['ic13', 256],
  ['ic08', 256],
  ['ic14', 512],
  ['ic09', 512],
  ['ic10', 1024],
];

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  try {
    const png = {};
    for (const px of [16, 24, 32, 48, 64, 128, 256, 512]) {
      png[px] = await render(page, px);
      fs.writeFileSync(path.join(DIR, `${px}x${px}.png`), png[px]);
    }
    fs.writeFileSync(path.join(DIR, 'icon.png'), png[512]);
    fs.writeFileSync(
      path.join(DIR, 'icon.ico'),
      buildIco([16, 24, 32, 48, 64, 128, 256].map(px => ({ px, png: png[px] })))
    );

    const mac = {};
    for (const [, px] of ICNS_TYPES) mac[px] ??= await render(page, px, MAC_SCALE);
    fs.writeFileSync(
      path.join(DIR, 'icon.icns'),
      buildIcns(ICNS_TYPES.map(([type, px]) => ({ type, png: mac[px] })))
    );
    console.log(`Icônes écrites dans ${path.relative(process.cwd(), DIR)}`);
  } finally {
    await browser.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
