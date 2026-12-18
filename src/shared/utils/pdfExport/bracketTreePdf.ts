/**
 * BPM - Escrime - PDF Export Service
 * Export PDF de l'arbre du tableau (vue graphique SVG, mono et multi-pages)
 * Licensed under GPL-3.0
 */

import type { PdfTemplate } from '../../types/pdfTemplate.types';
import { savePDF, printHTML, buildCssOverrides, pdfLang, pdfT } from './core';
import { TableauMatchForPDF, getTableauRoundName } from './tableauPdf';
import { getActiveLocale } from '../localeFormat';
import { extractBodyContent, extractStyleContent } from './bookAssembly';
import { pdfFileName } from './fileNames';
import { announcedTimeLabel } from './announcedTime';
import { escapeHtml } from '../escapeHtml';

const truncateText = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/**
 * Contenu du texte d'une ligne de l'arbre, échappé : rang d'entrée dans le tableau (premier tour,
 * comme BellePoule), nom, puis le club sur la même ligne quand la case n'a pas la hauteur de
 * deux lignes.
 */
function fencerLine(
  fencer: NonNullable<TableauMatchForPDF['fencerA']>,
  seed: number | null | undefined,
  opts: { nameMax: number; inlineClub: boolean; clubMax: number; clubFs: number }
): string {
  const name = escapeHtml(
    truncateText(
      `${fencer.lastName.toUpperCase()} ${fencer.firstName?.charAt(0) ?? ''}.`,
      opts.nameMax
    )
  );
  const seedPart = seed ? `<tspan font-weight="700" fill="#64748b">${seed}</tspan> ` : '';
  const clubPart =
    opts.inlineClub && fencer.club
      ? ` <tspan font-size="${opts.clubFs}" font-weight="400" font-style="italic" fill="#94a3b8">${escapeHtml(truncateText(fencer.club, opts.clubMax))}</tspan>`
      : '';
  return `${seedPart}${name}${clubPart}`;
}

// ─── Export Arbre (Bracket Tree) ─────────────────────────────────────────────

/**
 * En-tête d'un tour : son nom, suivi de l'heure annoncée du tour (dernière version publiée du
 * plan de la journée, docs/adr/0079 §9, docs/adr/0064) quand un match du tour la porte ; sans
 * version publiée, le nom seul.
 */
function roundHeaderLabel(matches: readonly TableauMatchForPDF[], round: number): string {
  const time = announcedTimeLabel(
    matches.find(m => m.round === round && m.announcedStart)?.announcedStart
  );
  const name = getTableauRoundName(round);
  return time ? `${name} · ${time}` : name;
}

export function generateBracketTreeHTML(
  matches: TableauMatchForPDF[],
  title: string,
  logoBase64?: string,
  template?: PdfTemplate
): string {
  // ── Layout constants ────────────────────────────────────────────────────────
  const MATCH_W = 175;
  const H_GAP = 55;
  const SCORE_W = 26;
  const HEADER_H = 60;
  const GOLD_H = 4;
  const LABEL_H = 24;
  const TOP_MARGIN = HEADER_H + GOLD_H + LABEL_H;
  const BOT_MARGIN = 20;
  const MARGIN_L = 16;
  const SVG_H = 750;

  // ── Separate petite-finale from main bracket ────────────────────────────────
  const petiteFinale = matches.find(m => m.round === 3);
  const mainMatches = matches.filter(m => m.round !== 3 && m.round >= 2);

  if (mainMatches.length === 0) {
    throw new Error(pdfT('bracket_no_match', 'Aucun match dans le tableau principal'));
  }

  const tableauSize = Math.max(...mainMatches.map(m => m.round));
  const numRounds = Math.round(Math.log2(tableauSize));

  // ── Vertical slot height (adapts to bracket size) ──────────────────────────
  const firstRoundCount = tableauSize / 2;
  const USABLE_H = SVG_H - TOP_MARGIN - BOT_MARGIN;
  const SLOT_H = USABLE_H / firstRoundCount;
  const ROW_H = Math.max(14, Math.min(26, Math.floor(SLOT_H * 0.44)));
  const MATCH_H = ROW_H * 2;

  // ── SVG viewBox width ───────────────────────────────────────────────────────
  const naturalW = MARGIN_L + numRounds * MATCH_W + (numRounds - 1) * H_GAP + MARGIN_L;
  const VBW = Math.max(900, naturalW);

  // ── Helpers ─────────────────────────────────────────────────────────────────
  const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  const colX = (r: number): number => {
    const colIndex = Math.round(Math.log2(tableauSize / r));
    return MARGIN_L + colIndex * (MATCH_W + H_GAP);
  };

  const matchCenterY = (r: number, p: number): number =>
    TOP_MARGIN + (p + 0.5) * (tableauSize / r) * SLOT_H;

  const matchTopY = (r: number, p: number): number => matchCenterY(r, p) - MATCH_H / 2;

  // ── Colour helpers (resolve from template, fallback to defaults) ────────────
  const navy = template?.colors.navy ?? '#1a2e4a';
  const gold = template?.colors.gold ?? '#c9a227';
  const green = template?.colors.green ?? '#166534';
  const now = new Date().toLocaleDateString(getActiveLocale(), {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  // ── SVG: header ─────────────────────────────────────────────────────────────
  const svgHeader = `
  <rect x="0" y="0" width="${VBW}" height="${HEADER_H}" fill="${navy}"/>
  ${logoBase64 ? `<image href="${logoBase64}" x="10" y="8" width="44" height="44" preserveAspectRatio="xMinYMid meet"/>` : ''}
  <text x="${logoBase64 ? 62 : VBW / 2}" y="33"
        font-family="'Segoe UI',Arial,sans-serif" font-size="16" font-weight="700" fill="white"
        ${logoBase64 ? '' : 'text-anchor="middle"'}>${title}</text>
  <text x="${logoBase64 ? 62 : VBW / 2}" y="52"
        font-family="'Segoe UI',Arial,sans-serif" font-size="9" fill="#f5e6a3"
        ${logoBase64 ? '' : 'text-anchor="middle"'}>${pdfT('bracket_subtitle', "Tableau d'élimination directe")} — ${now}</text>
  <text x="${VBW - 14}" y="40" font-family="'Segoe UI',Arial,sans-serif"
        font-size="22" font-weight="900" fill="${gold}" text-anchor="end">${pdfT('de_badge', 'ED')}</text>`;

  // ── SVG: gold bar ───────────────────────────────────────────────────────────
  const svgGoldBar = `
  <rect x="0" y="${HEADER_H}" width="${VBW}" height="${GOLD_H}" fill="${gold}"/>`;

  // ── SVG: round labels ───────────────────────────────────────────────────────
  const roundNums = [...new Set(mainMatches.map(m => m.round))].sort((a, b) => b - a);
  const labelY = TOP_MARGIN - 6;
  const roundLabels = roundNums
    .map(r => {
      const cx = colX(r) + MATCH_W / 2;
      return `<text x="${cx}" y="${labelY}" font-family="'Segoe UI',Arial,sans-serif"
        font-size="9" font-weight="600" fill="${navy}" text-anchor="middle">${roundHeaderLabel(mainMatches, r)}</text>`;
    })
    .join('\n  ');

  const petiteFinaleLabel = petiteFinale
    ? `
  <text x="${colX(2) + MATCH_W / 2}" y="${SVG_H - BOT_MARGIN - MATCH_H - 8}"
        font-family="'Segoe UI',Arial,sans-serif"
        font-size="8" font-weight="600" fill="${navy}" text-anchor="middle">${pdfT('round_third_place', 'Petite finale')}</text>`
    : '';

  // ── SVG: connection lines ───────────────────────────────────────────────────
  const connectors = mainMatches
    .filter(m => m.round > 2)
    .map(m => {
      const { round: r, position: p } = m;
      const x = colX(r);
      const cy = matchCenterY(r, p);
      const midX = x + MATCH_W + H_GAP / 2;
      const parentX = colX(r / 2);

      const stubH = `<line x1="${x + MATCH_W}" y1="${cy}" x2="${midX}" y2="${cy}" stroke="#94a3b8" stroke-width="1.5"/>`;

      if (p % 2 !== 0) return stubH;

      const sibCy = matchCenterY(r, p + 1);
      const parentY = (cy + sibCy) / 2;
      return `${stubH}
    <line x1="${midX}" y1="${cy}" x2="${midX}" y2="${sibCy}" stroke="#94a3b8" stroke-width="1.5"/>
    <line x1="${midX}" y1="${parentY}" x2="${parentX}" y2="${parentY}" stroke="#94a3b8" stroke-width="1.5"/>`;
    })
    .join('\n  ');

  // ── SVG: match box renderer ─────────────────────────────────────────────────
  const renderMatchBox = (match: TableauMatchForPDF, x: number, yTop: number): string => {
    const { fencerA, fencerB, scoreA, scoreB, winner, isBye } = match;
    const fa_id = fencerA?.id;
    const fb_id = fencerB?.id;
    const wid = winner?.id;
    const winA = !!(wid && fa_id && wid === fa_id);
    const winB = !!(wid && fb_id && wid === fb_id);

    const nameW = MATCH_W - SCORE_W;
    const fs = Math.max(7, Math.min(9, Math.floor(ROW_H * 0.42)));
    const clubFs = Math.max(6, fs - 2);
    const scoreFs = Math.max(8, Math.min(11, Math.floor(ROW_H * 0.5)));
    const showClub = ROW_H >= 20;

    if (isBye) {
      // Exempté : rang d'entrée et club aussi, comme BellePoule
      const byeFencer = fencerA ?? fencerB;
      const byeName = byeFencer
        ? fencerLine(byeFencer, fencerA ? match.seedA : match.seedB, {
            nameMax: 22,
            inlineClub: true,
            clubMax: 14,
            clubFs,
          })
        : '';
      return `<g>
        <rect x="${x}" y="${yTop}" width="${MATCH_W}" height="${MATCH_H}" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1" rx="2"/>
        ${
          byeName
            ? `<text x="${x + MATCH_W / 2}" y="${yTop + MATCH_H / 2 - 3}"
              text-anchor="middle" dominant-baseline="auto"
              font-family="'Segoe UI',Arial,sans-serif" font-size="${fs}" fill="#475569" font-weight="600">${byeName}</text>`
            : ''
        }
        <text x="${x + MATCH_W / 2}" y="${yTop + MATCH_H / 2 + fs + 2}"
              text-anchor="middle"
              font-family="'Segoe UI',Arial,sans-serif" font-size="${clubFs}" fill="#94a3b8" font-style="italic">${pdfT('bye', 'Exempté')}</text>
      </g>`;
    }

    const mkRow = (
      fencer: TableauMatchForPDF['fencerA'],
      score: number | null,
      isWinner: boolean,
      rowY: number,
      seed?: number | null
    ): string => {
      const name = fencer
        ? fencerLine(fencer, seed, { nameMax: 22, inlineClub: !showClub, clubMax: 14, clubFs })
        : '';
      const club = showClub && fencer?.club ? escapeHtml(truncate(fencer.club, 20)) : '';
      const bg = isWinner
        ? '#dcfce7'
        : fencer
          ? rowY === yTop
            ? '#f0f7ff'
            : '#ffffff'
          : '#f8fafc';
      const tc = isWinner ? green : '#1e293b';
      const fw = isWinner ? '700' : '500';
      const nameY = rowY + (club ? ROW_H * 0.38 : ROW_H * 0.5);
      const clubY = rowY + ROW_H * 0.75;

      return `<rect x="${x}" y="${rowY}" width="${nameW}" height="${ROW_H}" fill="${bg}"/>
        <rect x="${x + nameW}" y="${rowY}" width="${SCORE_W}" height="${ROW_H}" fill="${bg}"/>
        ${
          fencer
            ? `<text x="${x + 4}" y="${nameY}" dominant-baseline="middle"
              font-family="'Segoe UI',Arial,sans-serif" font-size="${fs}" font-weight="${fw}" fill="${tc}">${name}</text>`
            : `<line x1="${x + 4}" y1="${nameY}" x2="${x + nameW - 8}" y2="${nameY}" stroke="#cbd5e1" stroke-width="0.75" stroke-dasharray="3,4"/>`
        }
        ${
          club
            ? `<text x="${x + 4}" y="${clubY}" dominant-baseline="middle"
              font-family="'Segoe UI',Arial,sans-serif" font-size="${clubFs}" fill="#94a3b8">${club}</text>`
            : ''
        }
        <text x="${x + nameW + SCORE_W / 2}" y="${rowY + ROW_H / 2}" text-anchor="middle" dominant-baseline="middle"
              font-family="'Segoe UI',Arial,sans-serif" font-size="${scoreFs}" font-weight="700" fill="${tc}">${score !== null ? `${isWinner ? 'V ' : ''}${score}` : isWinner ? 'V' : ''}</text>`;
    };

    // Code court du match (#2476), au-dessus de la case
    const codeLabel = match.code
      ? `<text x="${x + 1}" y="${yTop - 1.5}" font-family="'Segoe UI',Arial,sans-serif" font-size="${clubFs}" font-weight="700" fill="#64748b">${match.code}</text>`
      : '';
    return `<g>
      ${codeLabel}
      <rect x="${x}" y="${yTop}" width="${MATCH_W}" height="${MATCH_H}" fill="white" stroke="#e2e8f0" stroke-width="0.75" rx="2"/>
      ${mkRow(fencerA, scoreA, winA, yTop, match.seedA)}
      <line x1="${x}" y1="${yTop + ROW_H}" x2="${x + MATCH_W}" y2="${yTop + ROW_H}" stroke="#e2e8f0" stroke-width="0.75"/>
      <line x1="${x + nameW}" y1="${yTop}" x2="${x + nameW}" y2="${yTop + MATCH_H}" stroke="#e2e8f0" stroke-width="0.75"/>
      ${mkRow(fencerB, scoreB, winB, yTop + ROW_H, match.seedB)}
      <rect x="${x}" y="${yTop}" width="${MATCH_W}" height="${MATCH_H}" fill="none" stroke="#94a3b8" stroke-width="1" rx="2"/>
    </g>`;
  };

  // ── SVG: all match boxes ────────────────────────────────────────────────────
  const matchBoxes = [
    ...mainMatches.map(m => renderMatchBox(m, colX(m.round), matchTopY(m.round, m.position))),
    ...(petiteFinale ? [renderMatchBox(petiteFinale, colX(2), SVG_H - BOT_MARGIN - MATCH_H)] : []),
  ].join('\n  ');

  // ── SVG: footer ─────────────────────────────────────────────────────────────
  const svgFooter = `
  <line x1="${MARGIN_L}" y1="${SVG_H - 10}" x2="${VBW - MARGIN_L}" y2="${SVG_H - 10}" stroke="#e2e8f0" stroke-width="0.75"/>
  <text x="${MARGIN_L}" y="${SVG_H - 3}" font-family="'Segoe UI',Arial,sans-serif" font-size="7" fill="#94a3b8">BPM - Escrime</text>
  <text x="${VBW - MARGIN_L}" y="${SVG_H - 3}" font-family="'Segoe UI',Arial,sans-serif" font-size="7" fill="#94a3b8" text-anchor="end">${now}</text>`;

  // ── Assemble ─────────────────────────────────────────────────────────────────
  const cssOverrides = template ? buildCssOverrides(template) : '';

  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>
    ${cssOverrides}
    @page { size: A4 landscape; margin: 0; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 297mm; height: 210mm; overflow: hidden; }
    svg { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
<svg xmlns="http://www.w3.org/2000/svg"
     viewBox="0 0 ${VBW} ${SVG_H}"
     preserveAspectRatio="xMinYMid meet">
  ${svgHeader}
  ${svgGoldBar}
  ${roundLabels}
  ${petiteFinaleLabel}
  <g id="connectors">${connectors}</g>
  <g id="matches">${matchBoxes}</g>
  ${svgFooter}
</svg>
</body>
</html>`;
}

// ─── Export Arbre Multi-Pages (poster mural) ─────────────────────────────────

export function generateBracketTreeMultiPageHTML(
  matches: TableauMatchForPDF[],
  title: string,
  logoBase64?: string,
  template?: PdfTemplate
): string {
  // ── Layout constants (wall-poster scale ≈ 2× single-page) ──────────────────
  const MATCH_W = 260;
  const H_GAP = 80;
  const SCORE_W = 40;
  const HEADER_H = 50;
  const GOLD_H = 4;
  const LABEL_H = 22;
  const TOP_MARGIN = HEADER_H + GOLD_H + LABEL_H;
  const BOT_MARGIN = 24;
  const MARGIN_L = 20;

  // ── Separate petite-finale from main bracket ────────────────────────────────
  const petiteFinale = matches.find(m => m.round === 3);
  const mainMatches = matches.filter(m => m.round !== 3 && m.round >= 2);

  if (mainMatches.length === 0)
    throw new Error(pdfT('bracket_no_match', 'Aucun match dans le tableau principal'));

  const tableauSize = Math.max(...mainMatches.map(m => m.round));
  const numRounds = Math.round(Math.log2(tableauSize));

  // ── Page tiling: A4 landscape minus 11mm CSS strip → 297mm × 199mm usable ──
  const A4_RATIO = 297 / 199;
  const cols: 1 | 2 = tableauSize >= 64 ? 2 : 1;
  const rows = 2;
  const totalPages = cols * rows;

  const naturalW = MARGIN_L + numRounds * MATCH_W + (numRounds - 1) * H_GAP + MARGIN_L;
  const VBW = Math.max(1200, naturalW);
  const qW = VBW / cols;
  const qH = Math.round(qW / A4_RATIO);
  const SVG_H = qH * rows;

  // ── Vertical slot height ─────────────────────────────────────────────────────
  const firstRoundCount = tableauSize / 2;
  const USABLE_H = SVG_H - TOP_MARGIN - BOT_MARGIN;
  const SLOT_H = USABLE_H / firstRoundCount;
  const ROW_H = Math.max(10, Math.min(32, Math.floor(SLOT_H * 0.45)));
  const MATCH_H = ROW_H * 2;

  // Snap page split to nearest inter-match gap to avoid cutting through match boxes
  const splitIdx = Math.round((qH - TOP_MARGIN) / SLOT_H - 0.5);
  const nearMatchCY = TOP_MARGIN + (splitIdx + 0.5) * SLOT_H;
  const cutY =
    Math.abs(qH - nearMatchCY) < MATCH_H / 2
      ? Math.round(
          Math.abs(TOP_MARGIN + splitIdx * SLOT_H - qH) <=
            Math.abs(TOP_MARGIN + (splitIdx + 1) * SLOT_H - qH)
            ? TOP_MARGIN + splitIdx * SLOT_H
            : TOP_MARGIN + (splitIdx + 1) * SLOT_H
        )
      : qH;

  // ── Helpers ──────────────────────────────────────────────────────────────────
  const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  const colX = (r: number): number =>
    MARGIN_L + Math.round(Math.log2(tableauSize / r)) * (MATCH_W + H_GAP);

  const matchCenterY = (r: number, p: number): number =>
    TOP_MARGIN + (p + 0.5) * (tableauSize / r) * SLOT_H;

  const matchTopY = (r: number, p: number): number => matchCenterY(r, p) - MATCH_H / 2;

  // ── Colours ──────────────────────────────────────────────────────────────────
  const navy = template?.colors.navy ?? '#1a2e4a';
  const gold = template?.colors.gold ?? '#c9a227';
  const green = template?.colors.green ?? '#166534';
  const now = new Date().toLocaleDateString(getActiveLocale(), {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  // ── SVG: header (visible on top-row pages via viewBox) ───────────────────────
  const svgHeader = `
  <rect x="0" y="0" width="${VBW}" height="${HEADER_H}" fill="${navy}"/>
  ${logoBase64 ? `<image href="${logoBase64}" x="12" y="6" width="38" height="38" preserveAspectRatio="xMinYMid meet"/>` : ''}
  <text x="${logoBase64 ? 56 : VBW / 2}" y="28"
        font-family="'Segoe UI',Arial,sans-serif" font-size="18" font-weight="700" fill="white"
        ${logoBase64 ? '' : 'text-anchor="middle"'}>${title}</text>
  <text x="${logoBase64 ? 56 : VBW / 2}" y="43"
        font-family="'Segoe UI',Arial,sans-serif" font-size="10" fill="#f5e6a3"
        ${logoBase64 ? '' : 'text-anchor="middle"'}>${pdfT('bracket_subtitle', "Tableau d'élimination directe")} — ${now}</text>
  <text x="${VBW - 16}" y="38" font-family="'Segoe UI',Arial,sans-serif"
        font-size="26" font-weight="900" fill="${gold}" text-anchor="end">${pdfT('de_badge', 'ED')}</text>`;

  const svgGoldBar = `
  <rect x="0" y="${HEADER_H}" width="${VBW}" height="${GOLD_H}" fill="${gold}"/>`;

  // ── SVG: round labels at top and midpoint (both page-rows get labels) ────────
  const roundNums = [...new Set(mainMatches.map(m => m.round))].sort((a, b) => b - a);
  const mkRoundLabels = (baseY: number) =>
    roundNums
      .map(r => {
        const cx = colX(r) + MATCH_W / 2;
        return `<text x="${cx}" y="${baseY}" font-family="'Segoe UI',Arial,sans-serif"
        font-size="11" font-weight="600" fill="${navy}" text-anchor="middle">${roundHeaderLabel(mainMatches, r)}</text>`;
      })
      .join('\n  ');

  const roundLabels = mkRoundLabels(TOP_MARGIN - 7) + '\n  ' + mkRoundLabels(cutY + LABEL_H - 5);

  const petiteFinaleLabel = petiteFinale
    ? `
  <text x="${colX(2) + MATCH_W / 2}" y="${SVG_H - BOT_MARGIN - MATCH_H - 10}"
        font-family="'Segoe UI',Arial,sans-serif"
        font-size="10" font-weight="600" fill="${navy}" text-anchor="middle">${pdfT('round_third_place', 'Petite finale')}</text>`
    : '';

  // ── SVG: connection lines ─────────────────────────────────────────────────────
  const connectors = mainMatches
    .filter(m => m.round > 2)
    .map(m => {
      const { round: r, position: p } = m;
      const x = colX(r);
      const cy = matchCenterY(r, p);
      const midX = x + MATCH_W + H_GAP / 2;
      const parentX = colX(r / 2);
      const stubH = `<line x1="${x + MATCH_W}" y1="${cy}" x2="${midX}" y2="${cy}" stroke="#94a3b8" stroke-width="2"/>`;
      if (p % 2 !== 0) return stubH;
      const sibCy = matchCenterY(r, p + 1);
      const parentY = (cy + sibCy) / 2;
      return `${stubH}
    <line x1="${midX}" y1="${cy}" x2="${midX}" y2="${sibCy}" stroke="#94a3b8" stroke-width="2"/>
    <line x1="${midX}" y1="${parentY}" x2="${parentX}" y2="${parentY}" stroke="#94a3b8" stroke-width="2"/>`;
    })
    .join('\n  ');

  // ── SVG: match box renderer ───────────────────────────────────────────────────
  const renderMatchBox = (match: TableauMatchForPDF, x: number, yTop: number): string => {
    const { fencerA, fencerB, scoreA, scoreB, winner, isBye } = match;
    const fa_id = fencerA?.id;
    const fb_id = fencerB?.id;
    const wid = winner?.id;
    const winA = !!(wid && fa_id && wid === fa_id);
    const winB = !!(wid && fb_id && wid === fb_id);
    const nameW = MATCH_W - SCORE_W;
    const fs = Math.max(9, Math.min(13, Math.floor(ROW_H * 0.42)));
    const clubFs = Math.max(8, fs - 2);
    const scoreFs = Math.max(10, Math.min(15, Math.floor(ROW_H * 0.5)));
    // Club sous le nom si la case a la hauteur de deux lignes, sinon sur la même ligne
    const showClub = ROW_H >= 24;

    if (isBye) {
      // Exempté : rang d'entrée et club aussi, comme BellePoule
      const byeFencer = fencerA ?? fencerB;
      const byeName = byeFencer
        ? fencerLine(byeFencer, fencerA ? match.seedA : match.seedB, {
            nameMax: 24,
            inlineClub: true,
            clubMax: 18,
            clubFs,
          })
        : '';
      return `<g>
        <rect x="${x}" y="${yTop}" width="${MATCH_W}" height="${MATCH_H}" fill="#f1f5f9" stroke="#cbd5e1" stroke-width="1.5" rx="3"/>
        ${
          byeName
            ? `<text x="${x + MATCH_W / 2}" y="${yTop + MATCH_H / 2 - 3}"
              text-anchor="middle" dominant-baseline="auto"
              font-family="'Segoe UI',Arial,sans-serif" font-size="${fs}" fill="#475569" font-weight="600">${byeName}</text>`
            : ''
        }
        <text x="${x + MATCH_W / 2}" y="${yTop + MATCH_H / 2 + fs + 3}"
              text-anchor="middle"
              font-family="'Segoe UI',Arial,sans-serif" font-size="${clubFs}" fill="#94a3b8" font-style="italic">${pdfT('bye', 'Exempté')}</text>
      </g>`;
    }

    const mkRow = (
      fencer: TableauMatchForPDF['fencerA'],
      score: number | null,
      isWinner: boolean,
      rowY: number,
      seed?: number | null
    ): string => {
      const name = fencer
        ? fencerLine(fencer, seed, { nameMax: 24, inlineClub: !showClub, clubMax: 18, clubFs })
        : '';
      const club = showClub && fencer?.club ? escapeHtml(truncate(fencer.club, 22)) : '';
      const bg = isWinner
        ? '#dcfce7'
        : fencer
          ? rowY === yTop
            ? '#f0f7ff'
            : '#ffffff'
          : '#f8fafc';
      const tc = isWinner ? green : '#1e293b';
      const fw = isWinner ? '700' : '500';
      const nameY = rowY + (club ? ROW_H * 0.38 : ROW_H * 0.5);
      const clubY = rowY + ROW_H * 0.75;
      return `<rect x="${x}" y="${rowY}" width="${nameW}" height="${ROW_H}" fill="${bg}"/>
        <rect x="${x + nameW}" y="${rowY}" width="${SCORE_W}" height="${ROW_H}" fill="${bg}"/>
        ${
          fencer
            ? `<text x="${x + 5}" y="${nameY}" dominant-baseline="middle"
              font-family="'Segoe UI',Arial,sans-serif" font-size="${fs}" font-weight="${fw}" fill="${tc}">${name}</text>`
            : `<line x1="${x + 5}" y1="${nameY}" x2="${x + nameW - 8}" y2="${nameY}" stroke="#cbd5e1" stroke-width="0.75" stroke-dasharray="3,4"/>`
        }
        ${
          club
            ? `<text x="${x + 5}" y="${clubY}" dominant-baseline="middle"
              font-family="'Segoe UI',Arial,sans-serif" font-size="${clubFs}" fill="#94a3b8">${club}</text>`
            : ''
        }
        <text x="${x + nameW + SCORE_W / 2}" y="${rowY + ROW_H / 2}" text-anchor="middle" dominant-baseline="middle"
              font-family="'Segoe UI',Arial,sans-serif" font-size="${scoreFs}" font-weight="700" fill="${tc}">${score !== null ? `${isWinner ? 'V ' : ''}${score}` : isWinner ? 'V' : ''}</text>`;
    };

    // Code court du match (#2476), au-dessus de la case
    const codeLabel = match.code
      ? `<text x="${x + 1}" y="${yTop - 1.5}" font-family="'Segoe UI',Arial,sans-serif" font-size="${clubFs}" font-weight="700" fill="#64748b">${match.code}</text>`
      : '';
    return `<g>
      ${codeLabel}
      <rect x="${x}" y="${yTop}" width="${MATCH_W}" height="${MATCH_H}" fill="white" stroke="#e2e8f0" stroke-width="1" rx="3"/>
      ${mkRow(fencerA, scoreA, winA, yTop, match.seedA)}
      <line x1="${x}" y1="${yTop + ROW_H}" x2="${x + MATCH_W}" y2="${yTop + ROW_H}" stroke="#e2e8f0" stroke-width="1"/>
      <line x1="${x + nameW}" y1="${yTop}" x2="${x + nameW}" y2="${yTop + MATCH_H}" stroke="#e2e8f0" stroke-width="1"/>
      ${mkRow(fencerB, scoreB, winB, yTop + ROW_H, match.seedB)}
      <rect x="${x}" y="${yTop}" width="${MATCH_W}" height="${MATCH_H}" fill="none" stroke="#94a3b8" stroke-width="1.5" rx="3"/>
    </g>`;
  };

  // ── SVG: all match boxes ──────────────────────────────────────────────────────
  const matchBoxes = [
    ...mainMatches.map(m => renderMatchBox(m, colX(m.round), matchTopY(m.round, m.position))),
    ...(petiteFinale ? [renderMatchBox(petiteFinale, colX(2), SVG_H - BOT_MARGIN - MATCH_H)] : []),
  ].join('\n  ');

  // ── SVG: footer ───────────────────────────────────────────────────────────────
  const svgFooter = `
  <line x1="${MARGIN_L}" y1="${SVG_H - 12}" x2="${VBW - MARGIN_L}" y2="${SVG_H - 12}" stroke="#e2e8f0" stroke-width="1"/>
  <text x="${MARGIN_L}" y="${SVG_H - 4}" font-family="'Segoe UI',Arial,sans-serif" font-size="9" fill="#94a3b8">BPM - Escrime</text>
  <text x="${VBW - MARGIN_L}" y="${SVG_H - 4}" font-family="'Segoe UI',Arial,sans-serif" font-size="9" fill="#94a3b8" text-anchor="end">${now}</text>`;

  // ── Full SVG content (embedded identically in each page) ─────────────────────
  const svgContent = `${svgHeader}
  ${svgGoldBar}
  ${roundLabels}
  ${petiteFinaleLabel}
  <g>${connectors}</g>
  <g>${matchBoxes}</g>
  ${svgFooter}`;

  // ── Assemble pages ────────────────────────────────────────────────────────────
  const cssOverrides = template ? buildCssOverrides(template) : '';

  const pagesHtml = Array.from({ length: totalPages }, (_, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const num = i + 1;
    const vDesc = row === 0 ? pdfT('top', 'Haut') : pdfT('bottom', 'Bas');
    const hDesc = cols === 2 ? (col === 0 ? pdfT('left', 'Gauche') : pdfT('right', 'Droite')) : '';
    const desc = [vDesc, hDesc].filter(Boolean).join(' ');
    const adj: string[] = [];
    if (row > 0) adj.push(`↑ p.${(row - 1) * cols + col + 1}`);
    if (col > 0) adj.push(`← p.${row * cols + col}`);
    if (col < cols - 1) adj.push(`→ p.${row * cols + col + 2}`);
    if (row < rows - 1) adj.push(`↓ p.${(row + 1) * cols + col + 1}`);

    const isFirst = i === 0;
    return `
<div class="page${i === totalPages - 1 ? ' last' : ''}">
  <div class="strip${isFirst ? '' : ' strip--mini'}" style="background:${navy};">
    ${
      isFirst
        ? `<span class="strip-title">${title}</span>
    <span class="strip-sep">·</span>
    <span class="strip-page">${num}/${totalPages}&nbsp;·&nbsp;${desc}</span>
    ${adj.length ? `<span class="strip-sep">·</span><span class="strip-adj">${adj.join('&nbsp;')}</span>` : ''}`
        : `<span class="strip-page strip-page--mini">${num}/${totalPages}&nbsp;·&nbsp;${desc}${adj.length ? '&nbsp;·&nbsp;' + adj.join('&nbsp;') : ''}</span>`
    }
  </div>
  <div class="bracket-view">
    <svg xmlns="http://www.w3.org/2000/svg"
         viewBox="${col * qW} ${row === 0 ? 0 : cutY} ${qW} ${row === 0 ? cutY : SVG_H - cutY}"
         preserveAspectRatio="xMinYMin meet">
      ${svgContent}
    </svg>
  </div>
</div>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${title}</title>
  <style>
    ${cssOverrides}
    @page { size: A4 landscape; margin: 0; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { background: white; }
    .page {
      width: 297mm;
      height: 210mm;
      display: flex;
      flex-direction: column;
      page-break-after: always;
      overflow: hidden;
    }
    .page.last { page-break-after: auto; }
    .strip {
      flex: 0 0 11mm;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 0 10px;
    }
    .strip-title { font-family: 'Segoe UI',Arial,sans-serif; font-size: 11pt; font-weight: 700; color: white; }
    .strip-page  { font-family: 'Segoe UI',Arial,sans-serif; font-size: 9pt; color: #f5e6a3; }
    .strip-sep   { font-family: 'Segoe UI',Arial,sans-serif; font-size: 9pt; color: #7a9bbf; }
    .strip-adj   { font-family: 'Segoe UI',Arial,sans-serif; font-size: 8pt; color: #a8c4d8; }
    .strip--mini { flex: 0 0 4mm; padding: 0 6px; }
    .strip-page--mini { font-family: 'Segoe UI',Arial,sans-serif; font-size: 6pt; color: #a8c4d8; }
    .bracket-view { flex: 1; overflow: hidden; }
    .bracket-view svg { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
${pagesHtml}
</body>
</html>`;
}

/** Partie de l'arbre entier : tableau principal, ou un tableau de classement (« toutes les places ») */
export interface BracketTreePart {
  /** Titre de la partie, déjà échappé (en-tête SVG) */
  title: string;
  matches: TableauMatchForPDF[];
}

/** Format du papier de l'arbre entier (#2602) */
export type BracketTreePaper = 'a4' | 'a3';

const PAPER_MM: Record<BracketTreePaper, { w: number; h: number; css: string }> = {
  a4: { w: 297, h: 210, css: 'A4' },
  a3: { w: 420, h: 297, css: 'A3' },
};

/** Taille du tableau d'une partie (petite finale exclue) ; 0 : aucun match à dessiner */
const partSize = (matches: TableauMatchForPDF[]): number =>
  Math.max(0, ...matches.filter(m => m.round !== 3 && m.round >= 2).map(m => m.round));

/**
 * Arbre entier en un seul document (#2602) : tableau principal (petite finale comprise) puis
 * chaque tableau de classement, en paysage. Une page par tableau ; un grand tableau est découpé
 * en tuiles (A4 : dès 32 tireurs, A3 : dès 64).
 */
export function generateFullBracketTreeHTML(
  parts: readonly BracketTreePart[],
  docTitle: string,
  logoBase64?: string,
  template?: PdfTemplate,
  paper: BracketTreePaper = 'a4'
): string {
  const { w, h, css } = PAPER_MM[paper];
  const pages: string[] = [];
  const styles = new Set<string>();
  for (const part of parts) {
    const size = partSize(part.matches);
    if (size === 0) continue;
    const tiled = size >= (paper === 'a3' ? 64 : 32);
    if (tiled) {
      const html = generateBracketTreeMultiPageHTML(part.matches, part.title, logoBase64, template);
      styles.add(extractStyleContent(html));
      pages.push(extractBodyContent(html));
    } else {
      const html = generateBracketTreeHTML(part.matches, part.title, logoBase64, template);
      pages.push(`<div class="page tree-single">${extractBodyContent(html)}</div>`);
    }
  }
  if (pages.length === 0) {
    throw new Error(pdfT('bracket_no_match', 'Aucun match dans le tableau principal'));
  }
  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${docTitle}</title>
  <style>
    ${template ? buildCssOverrides(template) : ''}
    ${[...styles].join('\n')}
    @page { size: ${css} landscape; margin: 0; }
    @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { background: white; }
    .page {
      width: ${w}mm;
      height: ${h}mm;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }
    .page:last-child { page-break-after: auto; break-after: auto; }
    .tree-single svg { display: block; width: 100%; height: 100%; }
  </style>
</head>
<body>
${pages.join('\n')}
</body>
</html>`;
}

export async function exportBracketTreeToPDF(
  matches: TableauMatchForPDF[],
  title: string = pdfT('bracket_title', 'Arbre — Élimination Directe'),
  logoBase64?: string,
  template?: PdfTemplate
): Promise<boolean> {
  const tableauSize = Math.max(
    ...matches.filter(m => m.round !== 3 && m.round >= 2).map(m => m.round)
  );
  const html =
    tableauSize >= 32
      ? generateBracketTreeMultiPageHTML(matches, title, logoBase64, template)
      : generateBracketTreeHTML(matches, title, logoBase64, template);
  return savePDF(html, pdfFileName([pdfT('tree_file', 'Arbre'), title]));
}

export async function printBracketTreeHTML(
  matches: TableauMatchForPDF[],
  title: string = pdfT('bracket_title', 'Arbre — Élimination Directe'),
  logoBase64?: string,
  template?: PdfTemplate
): Promise<void> {
  const tableauSize = Math.max(
    ...matches.filter(m => m.round !== 3 && m.round >= 2).map(m => m.round)
  );
  const html =
    tableauSize >= 32
      ? generateBracketTreeMultiPageHTML(matches, title, logoBase64, template)
      : generateBracketTreeHTML(matches, title, logoBase64, template);
  return printHTML(html);
}
