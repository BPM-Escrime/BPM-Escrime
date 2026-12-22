/**
 * BPM - Escrime - Mode Club (#1872) : statistiques des membres en PDF.
 * Classement du club (période choisie) ou fiche d'un membre : bilan, progression,
 * face-à-face. Même identité de club que le plan de cours.
 * Licensed under GPL-3.0
 */
import type { ClubMemberReport, ClubMemberStats } from '../../types/club';
import { escHtml as esc } from './bookToc';
import { exportFileName } from '../fileNames';
import { BASE_CSS, pdfLang, pdfT } from './core';
import { savePDF } from './output';

const IMG_RE = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

export interface ClubStatsPdfOptions {
  clubName: string;
  logo?: string;
  /** Libellé traduit de la période (ex. « Saison 2026-2027 ») */
  periodLabel: string;
}

export interface ClubStatsRow {
  name: string;
  stats: ClubMemberStats;
}

export interface ClubMemberSheet {
  name: string;
  report: ClubMemberReport;
  /** Nom d'un adversaire d'après son identifiant */
  opponentName: (id: string) => string;
  remarks?: Array<{ date: string; label?: string; text: string }>;
}

const pct = (r: number) => `${Math.round(r * 100)} %`;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const multiline = (s: string) => esc(s).replace(/\n/g, '<br>');

const CSS = `
  .st-head { display: flex; align-items: center; gap: 5mm; padding-bottom: 4mm;
    border-bottom: 0.8mm solid var(--navy); margin-bottom: 5mm; }
  .st-logo { max-height: 18mm; max-width: 30mm; object-fit: contain; }
  .st-club { font-size: 10pt; color: var(--gray-dark); text-transform: uppercase; letter-spacing: 0.4pt; }
  .st-title { font-size: 18pt; font-weight: 800; color: var(--navy); line-height: 1.15; }
  .st-meta { margin-top: 1mm; font-size: 10pt; }
  .st-section { font-size: 9pt; text-transform: uppercase; letter-spacing: 0.5pt;
    color: var(--navy-light); margin: 5mm 0 1.5mm; }
  .st-kpis { display: flex; gap: 4mm; margin-bottom: 3mm; }
  .st-kpis div { flex: 1; border: 0.3mm solid var(--border); border-radius: 1mm; padding: 2mm 3mm; }
  .st-kpis dt { font-size: 7.5pt; text-transform: uppercase; color: var(--gray-dark); }
  .st-kpis dd { font-size: 15pt; font-weight: 800; color: var(--navy); margin: 0; }
  .st-table { width: 100%; border-collapse: collapse; }
  .st-table th { background: var(--navy); color: var(--white); font-size: 8pt; text-transform: uppercase;
    letter-spacing: 0.3pt; padding: 2mm; text-align: right; }
  .st-table th:first-child, .st-table td:first-child { text-align: left; }
  .st-table td { border-bottom: 0.2mm solid var(--border); padding: 2mm; text-align: right;
    font-variant-numeric: tabular-nums; }
  .st-table tr { page-break-inside: avoid; }
  .st-table tr:nth-child(even) td { background: var(--gray-xlight); }
  .st-name { font-weight: 600; }
  .st-empty { color: var(--gray-dark); font-style: italic; }
  .st-remark { margin-bottom: 2mm; page-break-inside: avoid; }
  .st-remark small { color: var(--gray-dark); }
  .st-foot { margin-top: 5mm; font-size: 7.5pt; color: var(--gray-mid); text-align: right; }
`;

const th = (key: string, fr: string) => `<th>${esc(pdfT(key, fr))}</th>`;

const statHeaders = () =>
  [
    th('club_stats_bouts', 'Combats'),
    th('col_v', 'V'),
    th('col_d', 'D'),
    th('club_stats_draws', 'N'),
    th('club_stats_win_rate', '% V'),
    th('col_td', 'TD'),
    th('col_tr', 'TR'),
    th('col_index', 'Indice'),
    th('club_stats_avg_duration', 'Durée moy.'),
  ].join('');

const statCells = (s: ClubMemberStats) =>
  [
    s.bouts,
    s.victories,
    s.defeats,
    s.draws,
    pct(s.winRate),
    s.touchesScored,
    s.touchesReceived,
    signed(s.indice),
    s.avgDurationSeconds
      ? `${Math.floor(s.avgDurationSeconds / 60)}:${String(s.avgDurationSeconds % 60).padStart(2, '0')}`
      : '—',
  ]
    .map(v => `<td>${esc(String(v))}</td>`)
    .join('');

function page(title: string, opts: ClubStatsPdfOptions, body: string): string {
  const logo = opts.logo && IMG_RE.test(opts.logo) ? opts.logo : null;
  return `<!DOCTYPE html><html lang="${esc(pdfLang())}"><head><meta charset="utf-8">
  <title>${esc(title)}</title><style>${BASE_CSS}${CSS}</style></head><body>
  <header class="st-head">
    ${logo ? `<img class="st-logo" src="${logo}" alt="">` : ''}
    <div>
      ${opts.clubName ? `<div class="st-club">${esc(opts.clubName)}</div>` : ''}
      <div class="st-title">${esc(title)}</div>
      <div class="st-meta">${esc(pdfT('club_stats_period', 'Période'))} : ${esc(opts.periodLabel)}</div>
    </div>
  </header>
  ${body}
  <footer class="st-foot">BPM - Escrime</footer>
  </body></html>`;
}

const empty = () =>
  `<p class="st-empty">${esc(pdfT('club_stats_empty', 'Aucun combat sur cette période'))}</p>`;

/** HTML du classement du club (pur, testable) */
export function generateClubLeaderboardHTML(
  rows: ClubStatsRow[],
  opts: ClubStatsPdfOptions
): string {
  const body = rows.length
    ? `<table class="st-table"><thead><tr>
        ${th('col_rank', 'Rg')}${th('col_last_name', 'Nom')}${statHeaders()}
        ${th('club_stats_sessions', 'Séances')}</tr></thead><tbody>${rows
          .map(
            (r, i) =>
              `<tr><td>${i + 1}</td><td class="st-name" style="text-align:left">${esc(r.name)}</td>${statCells(r.stats)}<td>${r.stats.sessions}</td></tr>`
          )
          .join('')}</tbody></table>`
    : empty();
  return page(pdfT('club_stats_title', 'Classement du club'), opts, body);
}

/** HTML de la fiche d'un membre (pur, testable) */
export function generateClubMemberSheetHTML(
  sheet: ClubMemberSheet,
  opts: ClubStatsPdfOptions
): string {
  const { report } = sheet;
  const s = report.stats;
  const kpi = (label: string, value: string | number) =>
    `<div><dt>${esc(label)}</dt><dd>${esc(String(value))}</dd></div>`;
  const parts = [
    `<dl class="st-kpis">${kpi(pdfT('club_stats_bouts', 'Combats'), s.bouts)}${kpi(
      pdfT('club_stats_win_rate', '% V'),
      pct(s.winRate)
    )}${kpi(pdfT('col_index', 'Indice'), signed(s.indice))}${kpi(
      pdfT('club_stats_sessions', 'Séances'),
      s.sessions
    )}</dl>`,
  ];
  if (report.progression.length === 0) {
    parts.push(empty());
  } else {
    parts.push(
      `<h2 class="st-section">${esc(pdfT('club_stats_progression', 'Progression'))}</h2>
      <table class="st-table"><thead><tr>${th('club_stats_period', 'Période')}${statHeaders()}</tr></thead><tbody>${report.progression
        .map(p => `<tr><td class="st-name">${esc(p.period.key)}</td>${statCells(p.stats)}</tr>`)
        .join('')}</tbody></table>`
    );
  }
  if (report.headToHead.length > 0) {
    parts.push(
      `<h2 class="st-section">${esc(pdfT('club_stats_head_to_head', 'Face-à-face'))}</h2>
      <table class="st-table"><thead><tr>${th('club_stats_opponent', 'Adversaire')}${th('club_stats_bouts', 'Combats')}${th('col_v', 'V')}${th('col_d', 'D')}${th('club_stats_draws', 'N')}${th('col_td', 'TD')}${th('col_tr', 'TR')}</tr></thead><tbody>${report.headToHead
        .map(
          h =>
            `<tr><td class="st-name">${esc(sheet.opponentName(h.opponentId))}</td>${[
              h.bouts,
              h.victories,
              h.defeats,
              h.draws,
              h.touchesScored,
              h.touchesReceived,
            ]
              .map(v => `<td>${v}</td>`)
              .join('')}</tr>`
        )
        .join('')}</tbody></table>`
    );
  }
  if (sheet.remarks?.length) {
    parts.push(
      `<h2 class="st-section">${esc(pdfT('club_stats_remarks', "Remarques du maître d'armes"))}</h2>${sheet.remarks
        .map(
          r =>
            `<div class="st-remark"><small>${esc(r.date)}${r.label ? ` · ${esc(r.label)}` : ''}</small><p>${multiline(r.text)}</p></div>`
        )
        .join('')}`
    );
  }
  return page(sheet.name, opts, parts.join(''));
}

const leaderboardName = (o: ClubStatsPdfOptions) =>
  exportFileName(['stats-club', o.periodLabel], 'pdf');
const sheetName = (s: ClubMemberSheet, o: ClubStatsPdfOptions) =>
  exportFileName(['stats-club', s.name, o.periodLabel], 'pdf');

export async function exportClubLeaderboardToPDF(
  rows: ClubStatsRow[],
  opts: ClubStatsPdfOptions
): Promise<void> {
  await savePDF(generateClubLeaderboardHTML(rows, opts), leaderboardName(opts));
}

export async function exportClubMemberSheetToPDF(
  sheet: ClubMemberSheet,
  opts: ClubStatsPdfOptions
): Promise<void> {
  await savePDF(generateClubMemberSheetHTML(sheet, opts), sheetName(sheet, opts));
}
