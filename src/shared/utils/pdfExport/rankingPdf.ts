/**
 * BPM - Escrime - PDF Export Service
 * Export PDF du classement général
 * Licensed under GPL-3.0
 */

import { exportFileName } from '../fileNames';
import { fileLabel } from './fileLabels';
import { Fencer, Gender, PoolRanking, Weapon } from '../../types';
import { statusCode } from '../forfeit';
import type { PdfTemplate } from '../../types/pdfTemplate.types';
import { templateColumns, templateColumnWidths } from '../../types/pdfTemplate.types';
import {
  savePDF,
  printHTML,
  buildCssOverrides,
  assembleBody,
  BASE_CSS,
  pdfLang,
  pdfT,
  templateFor,
} from './core';
import { formatQuestPerMatch } from '../poolCalculations';
import { isDnf, isDnsRanking } from '../../domain/pools/poolForfeit';
import { getActiveLocale } from '../localeFormat';
import { escHtml } from './bookToc';
import type { RankingOriginLine } from '../../domain/ranking/rankingOrigin';
import { rankingOriginTexts, rankingOriginTitle } from '../rankingOriginText';

// ─── Origine du classement (#2740) ───────────────────────────────────────────

/** Style de l'élément « Origine du classement » du modèle « Classement » */
export const RANKING_ORIGIN_CSS = `
.ranking-origin { margin-top: 5mm; font-size: 8pt; color: var(--gray-dark); break-inside: avoid; }
.ranking-origin h2 { font-size: 9pt; color: var(--navy); margin-bottom: 1.5mm; }
.ranking-origin ul { padding-left: 5mm; }
.ranking-origin li { margin: 0.8mm 0; }
`;

/** Élément « Origine du classement » (lignes du domaine, langue des PDF) ; rien sans ligne */
export function rankingOriginSection(origin: readonly RankingOriginLine[] | undefined): string {
  if (!origin?.length) return '';
  const items = rankingOriginTexts(origin, pdfT)
    .map(text => `<li>${escHtml(text)}</li>`)
    .join('');
  return `
  <div class="ranking-origin">
    <h2>${escHtml(rankingOriginTitle(pdfT))}</h2>
    <ul>${items}</ul>
  </div>`;
}

// ─── Export Classement Général ───────────────────────────────────────────────

/** Style du tableau de classement, partagé avec le classement du tournoi des rapières (#1279) */
export const RANKING_TABLE_CSS = `
table { width: 100%; border-collapse: collapse; font-size: 9pt; }
th {
  background: var(--navy); color: var(--white);
  font-size: 8pt; font-weight: 700; text-transform: uppercase;
  letter-spacing: 0.8px; padding: 2.5mm 3mm; text-align: center;
}
td { padding: 2mm 3mm; border-bottom: 1px solid var(--gray-light); vertical-align: middle; overflow-wrap: anywhere; }
tr:nth-child(even) td { background: var(--gray-xlight); }
tr:nth-child(1) td, tr:nth-child(2) td, tr:nth-child(3) td { font-size: 9.5pt; }
tr:nth-child(1) td:first-child { color: #d97706; font-size: 11pt; }
tr:nth-child(2) td:first-child { color: #6b7280; font-size: 11pt; }
tr:nth-child(3) td:first-child { color: #92400e; font-size: 11pt; }
`;

/** Colonne d'un PDF de classement : en-têtes et cellules (Quest : deux colonnes, Quest et Q/M) */
export interface RankingPdfColumn<R> {
  id: string;
  th: () => string;
  td: (r: R) => string;
}

const cell = (style: string, content: string) => `<td style="${style}">${content}</td>`;
const head = (label: string, style = '') => `<th style="${style}">${label}</th>`;

/** Sexe en toutes lettres : Homme ou Dame ; mixte ou inconnu → vide. */
export function genderLabel(gender: Gender | undefined): string {
  if (gender === Gender.MALE) return pdfT('gender_male', 'Homme');
  if (gender === Gender.FEMALE) return pdfT('gender_female', 'Dame');
  return '';
}

/** Colonnes d'identité, communes au classement général et au classement final (#2475). */
export function identityColumns<R>(
  fencer: (r: R) => Fencer,
  rank: (r: R) => string,
  nameSuffix: (r: R) => string,
  nameLabels?: { lastName: string; firstName: string }
): RankingPdfColumn<R>[] {
  return [
    {
      id: 'rank',
      th: () => head(pdfT('col_rank', 'Rg'), 'width:10mm'),
      td: r => cell('text-align:center;font-weight:700;color:var(--navy)', rank(r)),
    },
    {
      id: 'lastName',
      th: () =>
        head(escHtml(nameLabels?.lastName ?? pdfT('col_last_name', 'Nom')), 'text-align:left'),
      td: r =>
        cell('font-weight:600', `${escHtml(fencer(r).lastName.toUpperCase())}${nameSuffix(r)}`),
    },
    {
      id: 'firstName',
      th: () =>
        head(escHtml(nameLabels?.firstName ?? pdfT('col_first_name', 'Prénom')), 'text-align:left'),
      td: r => cell('', escHtml(fencer(r).firstName ?? '')),
    },
    {
      id: 'club',
      th: () => head(pdfT('col_club', 'Club'), 'text-align:left'),
      td: r => cell('color:var(--gray-dark)', escHtml(fencer(r).club ?? '')),
    },
    {
      id: 'nation',
      th: () => head(pdfT('col_nation', 'Nation')),
      td: r => cell('text-align:center', escHtml(fencer(r).nationality ?? '')),
    },
    {
      id: 'region',
      th: () => head(pdfT('col_region', 'Région'), 'text-align:left'),
      td: r => cell('color:var(--gray-dark)', escHtml(fencer(r).region ?? '')),
    },
    {
      id: 'license',
      th: () => head(pdfT('col_license', 'Licence')),
      td: r => cell('text-align:center', escHtml(fencer(r).license ?? '')),
    },
    {
      id: 'gender',
      th: () => head(pdfT('col_gender', 'Sexe')),
      td: r => cell('text-align:center', escHtml(genderLabel(fencer(r).gender))),
    },
  ];
}

/**
 * Colonnes imprimées, dans l'ordre : celles du modèle (#2475) que le document connaît, sinon
 * le défaut de l'appelant.
 */
export function pickRankingColumns<R>(
  all: RankingPdfColumn<R>[],
  template: PdfTemplate | undefined,
  defaults: string[]
): RankingPdfColumn<R>[] {
  const byId = new Map(all.map(c => [c.id, c]));
  const ids = templateColumns(template, 'ranking') ?? defaults;
  const widths = templateColumnWidths(template, 'ranking');
  return ids
    .map(id => byId.get(id))
    .filter((c): c is RankingPdfColumn<R> => !!c)
    .map(c => (widths[c.id] ? { ...c, th: () => withWidth(c.th(), widths[c.id]) } : c));
}

/**
 * Largeur imposée (#2475) sur chaque en-tête `<th>` d'une colonne (Quest : deux en-têtes), après
 * le style propre de la colonne. HTML généré ici, jamais une donnée saisie.
 */
export function withWidth(th: string, mm: number): string {
  const w = `width:${mm}mm;min-width:${mm}mm;max-width:${mm}mm`;
  return th.replace(/<th( style="([^"]*)")?/g, (_m, _s, style?: string) =>
    style ? `<th style="${style};${w}"` : `<th style="${w}"`
  );
}

/** Colonnes du classement général sans modèle : ordre fixe, filtré par l'écran */
const GENERAL_RANKING_DEFAULT_ORDER = [
  'rank',
  'lastName',
  'firstName',
  'club',
  'victories',
  'ratio',
  'td',
  'tr',
  'quest',
  'index',
];

export function generateRankingHTML(
  ranking: PoolRanking[],
  title: string,
  isLaserSabre: boolean,
  visibleColumns: string[],
  logoBase64?: string,
  rawTemplate?: PdfTemplate,
  nameLabels?: { lastName: string; firstName: string },
  /** Origine du classement tirée de la formule (#2740) ; absente : élément vide */
  origin?: readonly RankingOriginLine[]
): string {
  const template = templateFor(rawTemplate, 'ranking');
  const now = new Date().toLocaleDateString(getActiveLocale(), {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const center = 'text-align:center';
  const columns: RankingPdfColumn<PoolRanking>[] = [
    ...identityColumns<PoolRanking>(
      r => r.fencer,
      r => (isDnsRanking(r) ? pdfT('dns', 'DNS') : isDnf(r) ? pdfT('dnf', 'DNF') : String(r.rank)),
      r => {
        const code = statusCode(r.fencer.status);
        return code ? ` <span style="color:#ef4444;font-size:8pt">(${code})</span>` : '';
      },
      nameLabels
    ),
    {
      id: 'victories',
      th: () => head(pdfT('col_v', 'V')),
      td: r => cell(center, String(r.victories)),
    },
    {
      id: 'matches',
      th: () => head(pdfT('col_m', 'M')),
      td: r => cell(center, String(r.matchesPlayed)),
    },
    {
      id: 'ratio',
      th: () => head(pdfT('col_ratio', 'V/M')),
      td: r => cell(center, r.matchesPlayed > 0 ? (r.victories / r.matchesPlayed).toFixed(2) : '-'),
    },
    {
      id: 'td',
      th: () => head(pdfT('col_td', 'TD')),
      td: r => cell(center, String(r.touchesScored)),
    },
    {
      id: 'tr',
      th: () => head(pdfT('col_tr', 'TR')),
      td: r => cell(center, String(r.touchesReceived)),
    },
    ...(isLaserSabre
      ? [
          {
            id: 'quest',
            th: () =>
              '<th style="color:var(--white)">Quest</th><th style="color:var(--white)">Q/M</th>',
            td: (r: PoolRanking) =>
              cell(`${center};color:#7c3aed;font-weight:600`, String(r.questPoints ?? 0)) +
              cell(`${center};color:#7c3aed`, formatQuestPerMatch(r)),
          },
        ]
      : []),
    {
      id: 'index',
      th: () => head(pdfT('col_index', 'Indice')),
      td: r =>
        cell(
          `${center};font-weight:600;color:${r.index >= 0 ? 'var(--green)' : '#dc2626'}`,
          r.index >= 0 ? `+${r.index}` : `${r.index}`
        ),
    },
  ];
  const active = pickRankingColumns(
    columns,
    template,
    GENERAL_RANKING_DEFAULT_ORDER.filter(id => visibleColumns.includes(id))
  );

  const rows = ranking
    .map(r => `\n<tr>\n  ${active.map(c => c.td(r)).join('\n  ')}\n</tr>`)
    .join('');
  const headers = active.map(c => c.th()).join('');

  // Données saisies (titre, noms, clubs) échappées : le HTML est rendu en PDF (#1880)
  const effectiveTitle = escHtml(template?.customTitle?.trim() || title);
  const cssOverrides = template ? buildCssOverrides(template) : '';

  const sections: Record<string, string> = {
    header: `
  <div class="doc-header">
    ${logoBase64 ? `<img class="doc-header-logo" src="${escHtml(logoBase64)}" alt="Logo" />` : ''}
    <div class="doc-header-left">
      <h1>${effectiveTitle}</h1>
      <div class="subtitle">${pdfT('overall_ranking', 'Classement général')} — ${pdfT('fencers_count', ranking.length > 1 ? '{{count}} tireurs' : '{{count}} tireur', { count: ranking.length })}</div>
    </div>
    <div class="doc-header-badge" style="font-size:11pt">RG</div>
  </div>`,
    'gold-bar': `  <div class="gold-bar"></div>`,
    'ranking-table': `
  <table>
    <thead><tr>${headers}</tr></thead>
    <tbody>${rows}</tbody>
  </table>`,
    'ranking-origin': rankingOriginSection(origin),
    footer: `
  <div class="doc-footer">
    <span>BPM - Escrime</span>
    <span>${now}</span>
  </div>`,
  };

  const defaultOrder = ['header', 'gold-bar', 'ranking-table', 'ranking-origin', 'footer'];
  const body = assembleBody(sections, template, defaultOrder);

  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${effectiveTitle}</title>
  <style>
    ${BASE_CSS}
    ${cssOverrides}
    ${RANKING_TABLE_CSS}
    ${RANKING_ORIGIN_CSS}
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

function buildRankingHTML(
  ranking: PoolRanking[],
  title: string = pdfT('ranking_title', 'Classement Général'),
  weapon?: Weapon,
  visibleColumns?: string[],
  logoBase64?: string,
  template?: PdfTemplate,
  nameLabels?: { lastName: string; firstName: string },
  /** Origine du classement général tirée de la formule (#2746) */
  origin?: readonly RankingOriginLine[]
): string {
  if (ranking.length === 0)
    throw new Error(pdfT('ranking_empty', 'Aucun tireur dans le classement'));
  const isLaserSabre = weapon === Weapon.LASER;
  const cols = visibleColumns ?? [
    'rank',
    'lastName',
    'firstName',
    'club',
    'victories',
    'ratio',
    'td',
    'tr',
    'quest',
    'index',
  ];
  return generateRankingHTML(
    ranking,
    title,
    isLaserSabre,
    cols,
    logoBase64,
    template,
    nameLabels,
    origin
  );
}

/** Classement général en PDF, nommé d'après l'épreuve (#2635) */
export async function exportRankingToPDF(
  args: Readonly<Parameters<typeof buildRankingHTML>>,
  competitionName?: string
): Promise<void> {
  await savePDF(
    buildRankingHTML(...args),
    exportFileName([fileLabel.generalRanking(), competitionName], 'pdf')
  );
}

/** Impression du classement (boîte d'impression intégrée avec aperçu, #1214) */
export async function printRankingHTML(
  ...args: Parameters<typeof buildRankingHTML>
): Promise<void> {
  await printHTML(buildRankingHTML(...args));
}
