/**
 * BPM - Escrime - PDF Export Service
 * Export PDF des compétitions par équipes : poules, tableau, classement (#1087)
 * Licensed under GPL-3.0
 */

import type { TeamMatchRow, TeamRow } from '../../domain/teams/team.types';
import {
  calculateTableSize,
  calculateTeamPoolRanking,
  matchRelayCap,
  type TeamTargetRule,
  placeRankedTeamsInTable,
  resolveTeamTableauSlot,
} from '../../domain/teams/teamCalculations';
import {
  calculateLaserArenaMatchScore,
  calculateLaserArenaPoolRanking,
} from '../../domain/teams/laserArenaCalculations';
import {
  teamFinalRanking,
  type TeamFinalRankingRow as DomainTeamFinalRankingRow,
} from '../../domain/teams/teamFinalRanking';
import { exportFileName } from '../fileNames';
import { fileLabel } from './fileLabels';
import {
  savePDF,
  BASE_CSS,
  pdfLang,
  pdfT,
  assembleBody,
  buildCssOverrides,
  templateFor,
} from './core';
import type { PdfDocType, PdfTemplate } from '../../types/pdfTemplate.types';
import { templateColumns } from '../../types/pdfTemplate.types';
import { pickRankingColumns, type RankingPdfColumn } from './rankingPdf';
import { getActiveLocale } from '../localeFormat';
import { exportBookPDF, type BookItem } from './bookPdf';
import type { BookSectionKind } from './bookToc';

export interface TeamPdfOptions {
  title: string;
  teams: TeamRow[];
  fencerName: (id: string) => string;
  /** Format arène Sabre Laser : score = total des points, classement aux points */
  isLaserArena?: boolean;
  /** Code court d'une rencontre de tableau (#2476), en tête de sa table */
  codeOf?: (m: TeamMatchRow) => string | undefined;
  /**
   * Modèles PDF de l'individuel (#2475) : poules → « Poule », tableau → « Tableau »,
   * classement → « Classement » (titre, logo, couleurs, sections ; colonnes du classement)
   */
  templates?: Partial<Record<PdfDocType, PdfTemplate>>;
  /** Logo de l'en-tête (data URL) */
  logo?: string;
  /** Règle des relais : score cible de chaque relais (colonne `target` du modèle, #2475) */
  relayRule?: TeamTargetRule;
}

/** Section du modèle qui porte le corps du document d'équipes */
/** Documents d'équipes : pas de feuille d'appel (#2718) */
type TeamDocType = Exclude<PdfDocType, 'appel'>;

const BODY_SECTION: Record<TeamDocType, string> = {
  pool: 'score-grid',
  tableau: 'match-cards',
  ranking: 'ranking-table',
};

export type TeamFinalRankingRow = DomainTeamFinalRankingRow<TeamRow>;

const esc = (s: string | number | null | undefined) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const roundLabel = (round: number): string =>
  ({
    1: pdfT('round_final', 'Finale'),
    2: pdfT('round_semi', 'Demi-finales'),
    4: pdfT('round_quarter', 'Quarts de finale'),
  })[round] ?? pdfT('round_table', 'Tableau de {{n}}', { n: round * 2 });

function matchScore(m: TeamMatchRow, isLaserArena?: boolean) {
  return isLaserArena
    ? calculateLaserArenaMatchScore(m)
    : { scoreA: m.scoreBoutsA, scoreB: m.scoreBoutsB };
}

/** Poules équipes regroupées par numéro (format arène : A/B/C ; relais FIE : poule unique). */
export function groupTeamPools(
  teams: TeamRow[],
  matches: TeamMatchRow[]
): { number: number; teams: TeamRow[]; matches: TeamMatchRow[] }[] {
  const byNumber = new Map<number, TeamMatchRow[]>();
  for (const m of matches) {
    const n = m.poolNumber ?? 1;
    byNumber.set(n, [...(byNumber.get(n) ?? []), m]);
  }
  return [...byNumber.entries()]
    .sort(([a], [b]) => a - b)
    .map(([number, list]) => {
      const ids = new Set(list.flatMap(m => [m.teamAId, m.teamBId]));
      return { number, teams: teams.filter(t => ids.has(t.id)), matches: list };
    });
}

/**
 * Classement final des équipes : domaine (`teamFinalRanking`, docs/adr/0044), même résultat
 * qu'avant. Les PDF ne l'appellent plus : ils lisent le classement de l'état (teams.finalRanking).
 */
export function computeTeamFinalRanking(
  rankedTeams: TeamRow[],
  tableauMatches: TeamMatchRow[]
): { rows: TeamFinalRankingRow[]; provisional: boolean } {
  return teamFinalRanking(rankedTeams, tableauMatches);
}

// ─── HTML ─────────────────────────────────────────────────────────────────────

const TEAM_CSS = `
  table { width: 100%; border-collapse: collapse; font-size: 9pt; margin-bottom: 4mm; }
  th {
    background: var(--navy); color: var(--white);
    font-size: 8pt; font-weight: 700; text-transform: uppercase;
    letter-spacing: 0.6px; padding: 2mm 2.5mm; text-align: center;
  }
  td { padding: 1.6mm 2.5mm; border-bottom: 1px solid var(--gray-light); vertical-align: middle; }
  tr:nth-child(even) td { background: var(--gray-xlight); }
  h2 { font-size: 12pt; color: var(--navy); margin: 5mm 0 2mm; }
  h3 { font-size: 10pt; margin: 3mm 0 1.5mm; }
  .section { page-break-inside: avoid; }
  .relays td { font-size: 8pt; padding: 1mm 2.5mm; color: var(--gray-dark); }
  .win { font-weight: 700; }
  .muted { color: var(--gray-dark); font-style: italic; }
  .c { text-align: center; }
`;

/** Document d'équipes mis en page par le modèle de son type (#2475) */
function wrapDocument(
  opts: TeamPdfOptions,
  docType: TeamDocType,
  subtitle: string,
  badge: string,
  body: string
): string {
  const template = templateFor(opts.templates?.[docType], docType);
  const title = template?.customTitle?.trim() || opts.title;
  const now = new Date().toLocaleDateString(getActiveLocale(), {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const sections: Record<string, string> = {
    header: `
  <div class="doc-header">
    ${opts.logo ? `<img class="doc-header-logo" src="${esc(opts.logo)}" alt="Logo" />` : ''}
    <div class="doc-header-left">
      <h1>${esc(title)}</h1>
      <div class="subtitle">${esc(subtitle)}</div>
    </div>
    <div class="doc-header-badge" style="font-size:11pt">${esc(badge)}</div>
  </div>`,
    'gold-bar': '  <div class="gold-bar"></div>',
    [BODY_SECTION[docType]]: body,
    footer: `
  <div class="doc-footer">
    <span>BPM - Escrime</span>
    <span>${now}</span>
  </div>`,
  };
  const defaultOrder = ['header', 'gold-bar', BODY_SECTION[docType], 'footer'];
  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${esc(title)}</title>
  <style>
    ${BASE_CSS}
    ${template ? buildCssOverrides(template) : ''}
    ${TEAM_CSS}
  </style>
</head>
<body>
${assembleBody(sections, template, defaultOrder)}
</body>
</html>`;
}

/**
 * Score cible des relais imprimé si le modèle du document choisit la colonne `target` (#2475) ;
 * relais en touches seulement : ni format arène (assauts indépendants, score = total des
 * points), ni mode « points » du Sabre Laser
 */
function relayTargetRule(opts: TeamPdfOptions, docType: TeamDocType): TeamTargetRule | undefined {
  // Mode « points » du Sabre Laser : le plafond affiché suit la règle générale, pas le palier
  // figé dans la rencontre (matchRelayCap) ; pas de cible imprimée tant que ce point est ouvert
  if (opts.isLaserArena || !opts.relayRule || opts.relayRule.mode === 'points') return undefined;
  if (docType === 'ranking') return undefined;
  const t = templateFor(opts.templates?.[docType], docType);
  return templateColumns(t, docType)?.includes('target') ? opts.relayRule : undefined;
}

function matchTable(
  m: TeamMatchRow,
  teamById: Map<string, TeamRow>,
  fencerName: (id: string) => string,
  isLaserArena?: boolean,
  code?: string,
  targetRule?: TeamTargetRule
): string {
  const a = teamById.get(m.teamAId)?.name ?? '?';
  const b = teamById.get(m.teamBId)?.name ?? '?';
  const { scoreA, scoreB } = matchScore(m, isLaserArena);
  const finished = m.status === 'finished';
  const winA = finished && m.winnerId === m.teamAId ? ' win' : '';
  const winB = finished && m.winnerId === m.teamBId ? ' win' : '';
  // Cible du relais : palier figé dans les relais de la rencontre, comme à l'écran (docs/adr/0044)
  const target = (bt: TeamMatchRow['bouts'][number]) => {
    const cap = targetRule ? matchRelayCap(m.bouts, bt.boutOrder - 1, targetRule) : 0;
    return `<td class="c">${cap > 0 ? cap : '—'}</td>`;
  };
  const relays = [...m.bouts]
    .sort((x, y) => x.boutOrder - y.boutOrder)
    .map(
      bt => `
      <tr>
        <td class="c">${bt.boutOrder}</td>${targetRule ? target(bt) : ''}
        <td>${esc(fencerName(bt.fencerAId))}</td>
        <td class="c">${bt.status === 'finished' ? `${bt.scoreA} – ${bt.scoreB}` : '—'}</td>
        <td>${esc(fencerName(bt.fencerBId))}</td>
      </tr>`
    )
    .join('');
  return `${code ? `\n  <p class="match-code-line"><strong>${esc(code)}</strong></p>` : ''}
  <table>
    <thead><tr>
      <th style="text-align:left">${esc(a)}</th>
      <th style="width:28mm">${finished ? pdfT('score', 'Score') : m.status === 'in_progress' ? pdfT('in_progress', 'En cours') : pdfT('to_play', 'À jouer')}</th>
      <th style="text-align:left">${esc(b)}</th>
    </tr></thead>
    <tbody>
      <tr>
        <td class="${winA.trim()}">${esc(a)}</td>
        <td class="c" style="font-size:11pt;font-weight:700">${scoreA} – ${scoreB}</td>
        <td class="${winB.trim()}">${esc(b)}</td>
      </tr>
    </tbody>
  </table>
  ${relays ? `<table class="relays"><thead><tr><th style="width:10mm">#</th>${targetRule ? `<th style="width:14mm">${pdfT('col_relay_target', 'Cible')}</th>` : ''}<th style="text-align:left">${esc(a)}</th><th style="width:20mm"></th><th style="text-align:left">${esc(b)}</th></tr></thead><tbody>${relays}</tbody></table>` : ''}`;
}

function poolRankingTable(
  pool: { teams: TeamRow[]; matches: TeamMatchRow[] },
  isLaserArena?: boolean
): string {
  if (isLaserArena) {
    const rows = calculateLaserArenaPoolRanking(pool.teams, pool.matches)
      .map(
        (r, i) => `
      <tr>
        <td class="c">${i + 1}</td><td class="win">${esc(r.team.name)}</td><td>${esc(r.team.club)}</td>
        <td class="c">${r.victories}</td><td class="c">${r.defeats}</td>
        <td class="c">${r.pointsFor}</td><td class="c">${r.pointsAgainst}</td>
      </tr>`
      )
      .join('');
    return `<table><thead><tr><th style="width:10mm">${pdfT('col_rank', 'Rg')}</th><th style="text-align:left">${pdfT('col_team', 'Équipe')}</th><th style="text-align:left">${pdfT('col_club', 'Club')}</th><th>${pdfT('col_v', 'V')}</th><th>${pdfT('col_d', 'D')}</th><th>${pdfT('col_points_for', 'Points+')}</th><th>${pdfT('col_points_against', 'Points-')}</th></tr></thead><tbody>${rows}</tbody></table>`;
  }
  const rows = calculateTeamPoolRanking(pool.teams, pool.matches)
    .map(
      (r, i) => `
      <tr>
        <td class="c">${i + 1}</td><td class="win">${esc(r.team.name)}</td><td>${esc(r.team.club)}</td>
        <td class="c">${r.victories}</td><td class="c">${r.defeats}</td>
        <td class="c">${r.boutsWon}</td><td class="c">${r.boutsLost}</td>
        <td class="c">${r.pointsFor}</td><td class="c">${r.pointsAgainst}</td>
      </tr>`
    )
    .join('');
  return `<table><thead><tr><th style="width:10mm">${pdfT('col_rank', 'Rg')}</th><th style="text-align:left">${pdfT('col_team', 'Équipe')}</th><th style="text-align:left">${pdfT('col_club', 'Club')}</th><th>${pdfT('col_v', 'V')}</th><th>${pdfT('col_d', 'D')}</th><th>${pdfT('col_relays_won', 'Relais G')}</th><th>${pdfT('col_relays_lost', 'Relais P')}</th><th>${pdfT('col_touches_for', 'Touches+')}</th><th>${pdfT('col_touches_against', 'Touches-')}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function generateTeamPoolsHTML(opts: TeamPdfOptions, matches: TeamMatchRow[]): string {
  const teamById = new Map(opts.teams.map(t => [t.id, t]));
  const pools = groupTeamPools(opts.teams, matches);
  const targetRule = relayTargetRule(opts, 'pool');
  const body = pools
    .map(pool => {
      const label =
        pools.length > 1
          ? pdfT('pool_n', 'Poule {{n}}', {
              n: opts.isLaserArena ? String.fromCharCode(64 + pool.number) : pool.number,
            })
          : pdfT('pool', 'Poule');
      const list = pool.matches
        .map(m =>
          matchTable(m, teamById, opts.fencerName, opts.isLaserArena, undefined, targetRule)
        )
        .join('');
      return `
  <div class="section">
    <h2>${esc(label)} — ${pdfT('teams_count', '{{count}} équipes', { count: pool.teams.length })}</h2>
    ${poolRankingTable(pool, opts.isLaserArena)}
  </div>
  <h3>${pdfT('team_matches', 'Rencontres')}</h3>
  ${list}`;
    })
    .join('');
  return wrapDocument(
    opts,
    'pool',
    `${pdfT('team_pools_title', 'Poules équipes')} — ${pdfT('teams_count', '{{count}} équipes', { count: opts.teams.length })}, ${pdfT('team_matches_count', '{{count}} rencontres', { count: matches.length })}`,
    'PE',
    body || `<p class="muted">${pdfT('team_no_match', 'Aucune rencontre.')}</p>`
  );
}

/** Tableau de classement d'équipes (« toutes les places », docs/adr/0046), tel que l'état le rend */
export interface TeamClassificationTablePdf {
  firstPlace: number;
  size: number;
  /** Équipes par emplacement (null : exempt) */
  placement: (string | null)[];
  matches: TeamMatchRow[];
}

/** Tours d'un tableau (principal ou de classement) : rencontres, exempts, cases en attente */
function bracketSections(
  opts: TeamPdfOptions,
  tableSize: number,
  placements: (TeamRow | null)[],
  tableauMatches: TeamMatchRow[],
  label: (round: number) => string
): string[] {
  const teamById = new Map(opts.teams.map(t => [t.id, t]));
  const matchesByKey = new Map(tableauMatches.map(m => [`${m.round}-${m.position}`, m]));
  const sections: string[] = [];
  for (let round = tableSize / 2; round >= 1; round /= 2) {
    const items = Array.from({ length: round }, (_, position) => {
      const slot = resolveTeamTableauSlot(
        round,
        position,
        tableSize,
        placements,
        matchesByKey,
        teamById
      );
      if (slot.isBye) {
        return slot.team ? `<p class="muted">${esc(slot.team.name)} — exempt</p>` : '';
      }
      if (slot.match)
        return matchTable(
          slot.match,
          teamById,
          opts.fencerName,
          opts.isLaserArena,
          opts.codeOf?.(slot.match),
          relayTargetRule(opts, 'tableau')
        );
      if (slot.teamA && slot.teamB)
        return `<p class="muted">${esc(slot.teamA.name)} – ${esc(slot.teamB.name)} : ${pdfT('to_play', 'À jouer')}</p>`;
      return `<p class="muted">${pdfT('waiting_previous_round', 'En attente du tour précédent')}</p>`;
    }).join('');
    sections.push(`<div class="section"><h2>${esc(label(round))}</h2>${items}</div>`);
  }
  return sections;
}

/**
 * Tableau d'équipes : tours du principal, petite finale (case t1-1, docs/adr/0044) et
 * tableaux de classement (« toutes les places », docs/adr/0046), chacun titré par ses places
 */
export function generateTeamTableauHTML(
  opts: TeamPdfOptions,
  rankedTeams: TeamRow[],
  tableauMatches: TeamMatchRow[],
  classification: TeamClassificationTablePdf[] = []
): string {
  const teamById = new Map(opts.teams.map(t => [t.id, t]));
  const tableSize = calculateTableSize(Math.max(rankedTeams.length, 2));
  const placements = placeRankedTeamsInTable(rankedTeams, tableSize);
  const sections = bracketSections(opts, tableSize, placements, tableauMatches, roundLabel);
  // Petite finale : case t1-1, créée par le moteur à la fin des demi-finales
  const third = tableauMatches.find(m => m.round === 1 && m.position === 1);
  if (third)
    sections.push(
      `<div class="section"><h2>${esc(pdfT('round_third_place', 'Petite finale'))}</h2>${matchTable(third, teamById, opts.fencerName, opts.isLaserArena, opts.codeOf?.(third), relayTargetRule(opts, 'tableau'))}</div>`
    );
  for (const c of classification) {
    const last = c.firstPlace + c.size - 1;
    const places = pdfT('team_places', 'Places {{first}} à {{last}}', {
      first: c.firstPlace,
      last,
    });
    const rows = c.placement.map(id => (id && teamById.get(id)) || null);
    sections.push(
      ...bracketSections(opts, c.size, rows, c.matches, round =>
        c.size === 2 ? places : `${places} — ${roundLabel(round)}`
      )
    );
  }
  return wrapDocument(
    opts,
    'tableau',
    `${pdfT('team_tableau_title', 'Tableau équipes')} — ${pdfT('teams_count', '{{count}} équipes', { count: rankedTeams.length })} (${pdfT('table_of', 'tableau de {{n}}', { n: tableSize })})`,
    'TE',
    sections.join('')
  );
}

/** Classement final des équipes tel que le moteur le rend (teams.finalRanking, docs/adr/0044) */
export interface TeamFinalRankingView {
  rows: TeamFinalRankingRow[];
  provisional: boolean;
}

/** Colonnes du classement d'équipes sans modèle */
const TEAM_RANKING_DEFAULT_COLUMNS = ['rank', 'lastName', 'club', 'fencers'];

/** Colonnes du classement d'équipes : rang, équipe (colonne « nom » du modèle), club, tireurs */
const teamRankingColumns = (): RankingPdfColumn<TeamFinalRankingRow>[] => [
  {
    id: 'rank',
    th: () => `<th style="width:12mm">${pdfT('col_rank', 'Rg')}</th>`,
    td: r => `<td class="c" style="font-weight:700">${r.rank}</td>`,
  },
  {
    id: 'lastName',
    th: () => `<th style="text-align:left">${pdfT('col_team', 'Équipe')}</th>`,
    td: r => `<td class="win">${esc(r.team.name)}</td>`,
  },
  {
    id: 'club',
    th: () => `<th style="text-align:left">${pdfT('col_club', 'Club')}</th>`,
    td: r => `<td>${esc(r.team.club)}</td>`,
  },
  {
    id: 'fencers',
    th: () => `<th style="text-align:left">${pdfT('fencers', 'Tireurs')}</th>`,
    td: r =>
      `<td style="font-size:8pt">${r.team.fencers
        .filter(f => !f.isReserve)
        .sort((a, b) => a.teamOrder - b.teamOrder)
        .map(f => esc(`${f.fencerLastName.toUpperCase()} ${f.fencerFirstName ?? ''}`.trim()))
        .join(', ')}</td>`,
  },
];

/** Classement final : lu dans l'état (teamFinalRanking du moteur), jamais recalculé ici */
export function generateTeamRankingHTML(
  opts: TeamPdfOptions,
  ranking: TeamFinalRankingView
): string {
  const { rows, provisional } = ranking;
  // Colonnes du modèle « Classement » qu'un classement d'équipes connaît (#2475)
  const active = pickRankingColumns(
    teamRankingColumns(),
    templateFor(opts.templates?.ranking, 'ranking'),
    TEAM_RANKING_DEFAULT_COLUMNS
  );
  const body = `
  <table>
    <thead><tr>${active.map(c => c.th()).join('')}</tr></thead>
    <tbody>${rows
      .map(
        r => `
      <tr>
        ${active.map(c => c.td(r)).join('\n        ')}
      </tr>`
      )
      .join('')}</tbody>
  </table>`;
  return wrapDocument(
    opts,
    'ranking',
    `${pdfT('team_ranking_title', 'Classement équipes')}${provisional ? ` (${pdfT('provisional', 'provisoire')})` : ''} — ${pdfT('teams_count', '{{count}} équipes', { count: rows.length })}`,
    'CE',
    body
  );
}

// ─── Export ───────────────────────────────────────────────────────────────────

export async function exportTeamPoolsToPDF(
  opts: TeamPdfOptions,
  matches: TeamMatchRow[]
): Promise<void> {
  if (matches.length === 0)
    throw new Error(pdfT('team_no_pool_match', 'Aucune rencontre de poule'));
  await savePDF(
    generateTeamPoolsHTML(opts, matches),
    exportFileName([fileLabel.teamPools(), opts.title], 'pdf')
  );
}

export async function exportTeamTableauToPDF(
  opts: TeamPdfOptions,
  rankedTeams: TeamRow[],
  tableauMatches: TeamMatchRow[],
  classification: TeamClassificationTablePdf[] = []
): Promise<void> {
  if (rankedTeams.length < 2) throw new Error(pdfT('team_min_two', 'Au moins 2 équipes requises'));
  await savePDF(
    generateTeamTableauHTML(opts, rankedTeams, tableauMatches, classification),
    exportFileName([fileLabel.teamTableau(), opts.title], 'pdf')
  );
}

export async function exportTeamRankingToPDF(
  opts: TeamPdfOptions,
  ranking: TeamFinalRankingView
): Promise<void> {
  if (ranking.rows.length === 0) throw new Error(pdfT('team_none', 'Aucune équipe'));
  await savePDF(
    generateTeamRankingHTML(opts, ranking),
    exportFileName([fileLabel.teamRanking(), opts.title], 'pdf')
  );
}

/**
 * Dossier équipes : page de garde, sommaire, poules, tableau, classement (#1325). `rankedTeams` :
 * têtes de série du tableau tiré (teams.tableauSeeds) ; `ranking` : classement final de l'état
 * (teams.finalRanking), docs/adr/0044.
 */
export async function exportTeamBookToPDF(
  opts: TeamPdfOptions,
  matches: TeamMatchRow[],
  rankedTeams: TeamRow[],
  tableauMatches: TeamMatchRow[],
  ranking: TeamFinalRankingView,
  sectionOrder?: BookSectionKind[],
  /** Tableaux de classement (docs/adr/0046) */
  classification: TeamClassificationTablePdf[] = []
): Promise<void> {
  const items: BookItem[] = [];
  if (matches.length > 0)
    items.push({
      kind: 'teamPools',
      title: pdfT('team_pools_title', 'Poules équipes'),
      html: generateTeamPoolsHTML(opts, matches),
    });
  if (rankedTeams.length >= 2 && tableauMatches.length > 0)
    items.push({
      kind: 'teamTableau',
      title: pdfT('team_tableau_title', 'Tableau équipes'),
      html: generateTeamTableauHTML(opts, rankedTeams, tableauMatches, classification),
    });
  if (ranking.rows.length > 0)
    items.push({
      kind: 'teamRanking',
      title: pdfT('team_ranking_title', 'Classement équipes'),
      html: generateTeamRankingHTML(opts, ranking),
    });
  await exportBookPDF({
    items,
    sectionOrder,
    competitionTitle: opts.title,
    bookTitle: `${pdfT('full_export', 'Export complet')} — ${opts.title}`,
    filename: exportFileName([fileLabel.teamBook(), opts.title], 'pdf'),
    logo: localStorage.getItem('bellepoule-logo') ?? undefined,
  });
}
