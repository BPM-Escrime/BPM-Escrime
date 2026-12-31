/**
 * BPM - Escrime - Tableau provisoire vierge (#1966, docs/adr/0126) : premier tour en rangs,
 * cases de score et de vainqueur à remplir. Libellés déjà traduits ; tout passe par escHtml.
 * Licensed under GPL-3.0
 */
import { escapeHtml as escHtml } from '../escapeHtml';
import { BASE_CSS } from './core';

export interface SkeletonSheet {
  title: string;
  competition: string;
  note: string;
  rows: ReadonlyArray<{ top: string; bottom: string }>;
}

export function generateTableauSkeletonHTML(sheet: SkeletonSheet): string {
  const rows = sheet.rows
    .map(
      r => `<table class="bout">
        <tr><td>${escHtml(r.top)}</td><td class="box"></td></tr>
        <tr><td>${escHtml(r.bottom)}</td><td class="box"></td></tr>
      </table>`
    )
    .join('');
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>${escHtml(sheet.title)}</title>
<style>${BASE_CSS}
  table.bout { width: 60%; border-collapse: collapse; margin: 0.6rem 0; break-inside: avoid; }
  table.bout td { border: 1px solid #555; padding: 6px; }
  td.box { width: 3rem; }
</style></head>
<body>
  <h1>${escHtml(sheet.title)}</h1>
  <h2>${escHtml(sheet.competition)}</h2>
  <p>${escHtml(sheet.note)}</p>
  ${rows}
</body></html>`;
}
