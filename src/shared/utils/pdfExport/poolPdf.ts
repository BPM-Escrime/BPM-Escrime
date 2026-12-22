/**
 * BPM - Escrime - PDF Export Service
 * Export PDF des poules (grille, matchs, statistiques)
 * Licensed under GPL-3.0
 */

import { allPoolsFileName, pdfFileName } from './fileNames';
import { Pool, Match, MatchStatus, Fencer } from '../../types';
import { calculateFencerQuestStats } from '../../domain/pools/questPoints';
import { isSplitPool, stripsLabel } from '../../domain/pools/splitPool';
import type { PdfTemplate } from '../../types/pdfTemplate.types';
import {
  templateColumns,
  templateColumnWidths,
  touchMarksCount,
} from '../../types/pdfTemplate.types';
import {
  savePDF,
  printHTML,
  buildCssOverrides,
  assembleBody,
  templateFor,
  BASE_CSS,
  pdfLang,
  pdfT,
  touchMarksHTML,
} from './core';
import { POOL_SHEET_CSS } from './poolPdfStyles';
import { getActiveLocale } from '../localeFormat';
import { extractBodyContent, extractStyleContent } from './bookAssembly';
import { escHtml } from './bookToc';
import { announcedDateLabel, announcedTimeLabel } from './announcedTime';

export interface PoolExportOptions {
  title?: string;
  competitionName?: string;
  weapon?: string;
  category?: string;
  includeFinishedMatches?: boolean;
  includePendingMatches?: boolean;
  includePoolStats?: boolean;
  logoBase64?: string;
  visibleColumns?: string[];
  signatures?: Record<string, string>; // fencerId → data URL PNG
  competitionId?: string; // pour QR code OCR
  qrDataUrl?: string; // data URL QR généré par l'appelant
  hideStatColumns?: boolean; // masque V, V/M, TD, TR, Ind, Rg, Quest (feuille à remplir à la main)
  landscape?: boolean; // A4 paysage
  stripQrUrl?: string; // saisie distante active : URL arbitre de la piste de la poule
  stripQrDataUrl?: string; // QR de stripQrUrl, généré par buildPoolExportHTML
  stripNumber?: number;
  /**
   * Poule dédoublée (docs/adr/0074 §7) : chacune de ses pistes, avec l'URL arbitre de son arène
   * (saisie distante active) ; un QR par piste en tête
   */
  stripUrls?: Array<{ strip: number; url?: string }>;
  /** QR de chaque piste de `stripUrls`, générés par buildPoolExportHTML */
  stripQrList?: Array<{ strip: number; dataUrl?: string }>;
  /** Coins OCR (position fixe) ; false dans les dossiers multi-sections, sinon répétés sur chaque page (#1712) */
  ocrMarks?: boolean;
  /**
   * Dossier de l'épreuve : sans la liste des résultats, déjà lue dans la grille ; les feuilles
   * d'un tour tiennent alors à plusieurs par page
   */
  omitResultsList?: boolean;
  /** Score maximum de repli, si les matchs de la poule n'en portent pas : touches à cocher (#2726) */
  maxScore?: number;
  /** Tour de poules, sous le nom de l'épreuve dans l'en-tête (#2726) */
  round?: number;
  /**
   * Début annoncé de la poule (ISO), dernière version publiée du plan de la journée : imprimé en
   * date et heure (docs/adr/0079 §9, docs/adr/0064). Absent ou null : case blanche, à remplir
   */
  announcedStart?: string | null;
}

/** Colonnes calculées masquées par l'option `hideStatColumns`. */
export const POOL_PDF_STAT_COLUMN_IDS = [
  'victories',
  'ratio',
  'td',
  'tr',
  'index',
  'rank',
  'quest',
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getScoreForCell(
  fencer: Fencer,
  opponent: Fencer,
  matches: Match[]
): { display: string; isVictory: boolean } | null {
  const match = matches.find(
    m =>
      (m.fencerA?.id === fencer.id && m.fencerB?.id === opponent.id) ||
      (m.fencerB?.id === fencer.id && m.fencerA?.id === opponent.id)
  );
  if (!match || match.status !== MatchStatus.FINISHED) return null;
  const isFencerA = match.fencerA?.id === fencer.id;
  const score = isFencerA ? match.scoreA : match.scoreB;
  if (!score) return null;
  return {
    display: `${score.isVictory ? 'V' : ''}${score.value ?? 0}`,
    isVictory: score.isVictory,
  };
}

function calculateFencerStats(
  fencer: Fencer,
  matches: Match[]
): { v: number; d: number; td: number; tr: number; ind: number; ratio: number } {
  let v = 0,
    d = 0,
    td = 0,
    tr = 0;
  for (const match of matches) {
    if (match.status !== MatchStatus.FINISHED) continue;
    const isFencerA = match.fencerA?.id === fencer.id;
    const isFencerB = match.fencerB?.id === fencer.id;
    if (!isFencerA && !isFencerB) continue;
    const myScore = isFencerA ? match.scoreA : match.scoreB;
    const oppScore = isFencerA ? match.scoreB : match.scoreA;
    if (!myScore || !oppScore) continue;
    td += myScore.value ?? 0;
    tr += oppScore.value ?? 0;
    if (myScore.isVictory) v++;
    else d++;
  }
  const played = v + d;
  return { v, d, td, tr, ind: td - tr, ratio: played > 0 ? v / played : 0 };
}

// ─── HTML Poule ───────────────────────────────────────────────────────────────

type RankData = {
  fencer: Fencer;
  stats: ReturnType<typeof calculateFencerStats>;
  rank: number;
  questPoints: number;
};

type StatCol = { id: string; header: string; cls: string; render: (d: RankData) => string };
type ColCtx = { signatures?: Record<string, string> };
const statCols = (ctx: ColCtx = {}): StatCol[] => [
  { id: 'victories', header: pdfT('col_v', 'V'), cls: 'stat-cell', render: d => `${d.stats.v}` },
  {
    id: 'ratio',
    header: pdfT('col_ratio', 'V/M'),
    cls: 'stat-cell',
    render: d => d.stats.ratio.toFixed(2),
  },
  { id: 'td', header: pdfT('col_td', 'TD'), cls: 'stat-cell', render: d => `${d.stats.td}` },
  { id: 'tr', header: pdfT('col_tr', 'TR'), cls: 'stat-cell', render: d => `${d.stats.tr}` },
  {
    id: 'index',
    header: pdfT('col_ind', 'Ind'),
    cls: 'stat-cell',
    render: d => (d.stats.ind >= 0 ? `+${d.stats.ind}` : `${d.stats.ind}`),
  },
  { id: 'rank', header: pdfT('col_rank', 'Rg'), cls: 'rank-cell', render: d => `${d.rank}` },
  { id: 'quest', header: 'Quest', cls: 'stat-cell', render: d => `${d.questPoints}` },
  {
    id: 'club',
    header: pdfT('col_club', 'Club'),
    cls: 'name-cell',
    render: d => d.fencer.club ?? '',
  },
  {
    id: 'nation',
    header: pdfT('col_nation', 'Nation'),
    cls: 'stat-cell',
    render: d => d.fencer.nationality ?? '',
  },
  {
    id: 'region',
    header: pdfT('col_region', 'Région'),
    cls: 'name-cell',
    render: d => d.fencer.region ?? '',
  },
  {
    id: 'signature',
    header: pdfT('signature', 'Signature'),
    cls: 'sig-cell',
    render: d => {
      const sig = ctx.signatures?.[d.fencer.id];
      return sig
        ? `<img src="${sig}" style="max-height:12mm;max-width:30mm;display:block;margin:auto;" />`
        : '';
    },
  },
];

/** Au-delà (poules de 7 et plus), grille et matchs resserrés : feuille sur une page (#2726) */
const DENSE_BOUTS = 15;
/** Au-delà (poules de 8 et plus), matchs à jouer sur 3 colonnes en portrait (#2726) */
const COMPACT_BOUTS = 21;

/**
 * Côté (mm) des cases carrées de la matrice, à remplir par l'arbitre (#2726) : le plus grand
 * qui garde la feuille sur une page A4 portrait.
 */
export function matrixCellMm(fencerCount: number): number {
  // Poules de 8 : matchs sur 3 colonnes, place gagnée pour la matrice
  const byCount: Record<number, number> = { 6: 11, 7: 11, 8: 12, 9: 8.5 };
  if (fencerCount <= 5) return 13;
  return byCount[fencerCount] ?? 8;
}

/** Colonnes hors statistiques : jamais tirées des colonnes de l'écran. */
const POOL_EXTRA_COLUMN_IDS = ['signature'];

/** Largeur imposée d'une colonne (#2475) : style de l'en-tête, rien sinon */
const widthStyle = (mm: number | undefined): string =>
  mm ? ` style="width:${mm}mm;min-width:${mm}mm;max-width:${mm}mm"` : '';

const headerClass = (c: StatCol): string =>
  c.cls === 'rank-cell' ? 'rank-header' : c.id === 'signature' ? 'sig-header' : 'stat-header';

/** Libellés des cartons sur la feuille (cartons P à part, t.124.3.e) */
const CARD_LABELS: Record<string, [string, string]> = {
  white: ['card_white', 'Blanc'],
  yellow: ['card_yellow', 'Jaune'],
  red: ['card_red', 'Rouge'],
  black: ['card_black', 'Noir'],
  // Jaune P d'avant le 2026-12-09 (t.124 de décembre 2025) : feuilles déjà tirées (t.163)
  'p-yellow': ['card_p_yellow', 'Jaune P'],
  'p-red': ['card_p_red', 'Rouge P'],
  'p-black': ['card_p_black', 'Noir P'],
};

/** Carton P (non-combativité, t.124) : inscrit à part des cartons de faute (t.124.3.e) */
export const isPCard = (type: string): boolean => type.startsWith('p-');

/**
 * Décompte lisible d'une liste de cartons, « Jaune, Rouge ×2 » : même libellé sur la feuille
 * de poule et sur la feuille de match de tableau.
 */
export function cardsSummaryHTML(types: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const t of types) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts]
    .map(([t, n]) => {
      const [key, fr] = CARD_LABELS[t] ?? [t, t];
      return `${escHtml(pdfT(key, fr))}${n > 1 ? ` ×${n}` : ''}`;
    })
    .join(', ');
}

/**
 * Cartons reçus en poule, par tireur (#1829) : cartons de faute d'un côté, cartons P
 * (non-combativité, t.124) inscrits séparément comme l'exige t.124.3.e. Vide sans carton.
 */
export function poolCardsSectionHTML(pool: Pool): string {
  const byFencer = new Map<string, { standard: string[]; p: string[] }>();
  for (const m of pool.matches ?? []) {
    for (const c of m.cards ?? []) {
      const entry = byFencer.get(c.fencerId) ?? { standard: [], p: [] };
      (isPCard(c.type) ? entry.p : entry.standard).push(c.type);
      byFencer.set(c.fencerId, entry);
    }
  }
  if (byFencer.size === 0) return '';
  const summary = cardsSummaryHTML;
  const rows = (pool.fencers ?? [])
    .filter(f => byFencer.has(f.id))
    .map(f => {
      const e = byFencer.get(f.id)!;
      return `<tr><td>${escHtml(`${f.lastName.toUpperCase()} ${f.firstName ?? ''}`)}</td><td>${summary(e.standard) || '—'}</td><td>${summary(e.p) || '—'}</td></tr>`;
    })
    .join('');
  return `
  <div class="pool-cards">
    <div class="section-label">${escHtml(pdfT('cards_title', 'Cartons'))}</div>
    <table class="pool-cards-table">
      <thead><tr><th>${escHtml(pdfT('fencer', 'Tireur'))}</th><th>${escHtml(pdfT('cards_standard', 'Cartons'))}</th><th>${escHtml(pdfT('cards_p', 'Cartons P (non-combativité)'))}</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

export function generatePoolHTML(
  pool: Pool,
  options: PoolExportOptions,
  rawTemplate?: PdfTemplate
): string {
  const template = templateFor(rawTemplate, 'pool');
  const runtimeTitle = pdfT('pool_n', 'Poule {{n}}', { n: pool.number });
  const effectiveTitle = template?.customTitle?.trim() || options.title || runtimeTitle;
  const { competitionName = '', weapon = '', category = '', logoBase64, qrDataUrl } = options;
  const fencers = pool.fencers ?? [];
  const matches = pool.matches ?? [];
  const finishedCount = matches.filter(m => m.status === MatchStatus.FINISHED).length;
  const now = new Date().toLocaleDateString(getActiveLocale(), {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const isLaserSabre = options.weapon === 'L';
  const allCols = statCols({ signatures: options.signatures });
  const byId = new Map(allCols.map(c => [c.id, c]));
  const available = (id: string) => id !== 'quest' || isLaserSabre;
  // Colonnes du modèle (#2475) : ordre et choix, tireur et matrice compris (#2726) ; sinon
  // tireur, matrice, colonnes de l'écran (statistiques à défaut), signature
  const chosen = templateColumns(template, 'pool');
  // Feuille vierge (aucun match fini, feuille de l'arbitre) : sans choix du modèle, pas de
  // statistiques ; choisies dans le modèle, cases laissées en blanc, à remplir (#2726)
  const blankSheet = finishedCount === 0;
  const order: string[] = chosen ?? [
    'name',
    'matrix',
    ...(options.visibleColumns
      ? allCols.filter(c => options.visibleColumns!.includes(c.id))
      : allCols.filter(c => POOL_PDF_STAT_COLUMN_IDS.includes(c.id))
    )
      .filter(c => !POOL_EXTRA_COLUMN_IDS.includes(c.id))
      .filter(c => !blankSheet || !POOL_PDF_STAT_COLUMN_IDS.includes(c.id))
      .map(c => c.id),
    'signature',
  ];
  // Largeurs imposées par le modèle (#2475)
  const widths = templateColumnWidths(template, 'pool');
  const activeIds = order
    .filter(id => id === 'name' || id === 'matrix' || byId.has(id))
    .filter(available)
    .filter(id => !options.hideStatColumns || !POOL_PDF_STAT_COLUMN_IDS.includes(id));

  const rankings = fencers.map(f => ({
    fencer: f,
    stats: calculateFencerStats(f, matches),
    questPoints: calculateFencerQuestStats(f, matches).questPoints,
    rank: 0,
  }));
  rankings.sort((a, b) => {
    if (a.stats.ratio !== b.stats.ratio) return b.stats.ratio - a.stats.ratio;
    if (a.stats.ind !== b.stats.ind) return b.stats.ind - a.stats.ind;
    return b.stats.td - a.stats.td;
  });
  rankings.forEach((r, i) => {
    r.rank = i + 1;
  });
  const rankMap = new Map(rankings.map(r => [r.fencer.id, r]));

  const headerCells = (id: string): string => {
    if (id === 'name')
      return `<th class="num-header">#</th><th class="name-header"${widthStyle(widths.name)}>${pdfT('fencer', 'Tireur')}</th>`;
    if (id === 'matrix')
      return fencers.map((_, i) => `<th class="num-header mx">${i + 1}</th>`).join('');
    const c = byId.get(id)!;
    return `<th class="${headerClass(c)}"${widthStyle(widths[c.id])}>${c.header}</th>`;
  };
  const rowCells = (fencer: Fencer, row: number): string => {
    const data = rankMap.get(fencer.id)!;
    return activeIds
      .map(id => {
        if (id === 'name')
          return `<td class="num-cell">${row + 1}</td><td class="name-cell">${escHtml(`${fencer.lastName.toUpperCase()} ${fencer.firstName ?? ''}`)}</td>`;
        if (id === 'matrix')
          return fencers
            .map((opponent, col) => {
              if (row === col) return '<td class="mx diagonal ink-gray"></td>';
              const s = getScoreForCell(fencer, opponent, matches);
              if (!s) return '<td class="mx cell-pending"></td>';
              return `<td class="mx ${s.isVictory ? 'cell-victory' : 'cell-defeat'}">${s.display}</td>`;
            })
            .join('');
        const c = byId.get(id)!;
        const blank = blankSheet && POOL_PDF_STAT_COLUMN_IDS.includes(id);
        return `<td class="${c.cls}">${blank ? '' : c.render(data)}</td>`;
      })
      .join('');
  };
  const rows = fencers.map((fencer, row) => `<tr>${rowCells(fencer, row)}</tr>`).join('\n');

  // Matchs à jouer (#2726) : numéro M1, M2… en gros, un tireur par ligne (numéro dans la poule),
  // touches à cocher de 1 au score maximum de la poule
  // Ordre et numéros des matchs : ceux de l'empreinte, triés par numéro (docs/adr/0064) ;
  // numéro absent : ordre de la liste
  const boutOrder = matches
    .map((m, i) => ({ m, key: Number.isFinite(m.number) ? m.number : i }))
    .sort((a, b) => a.key - b.key)
    .map(({ m }) => m);
  const matchIndexById = new Map(boutOrder.map((m, i) => [m.id, i + 1]));
  const fencerNumber = new Map(fencers.map((f, i) => [f.id, i + 1]));
  // Cases de touches : score maximum des matchs de la poule d'abord, pour que la feuille seule et
  // l'impression groupée soient identiques ; aide au remplissage hors empreinte (docs/adr/0064)
  const marks = touchMarksHTML(touchMarksCount(matches[0]?.maxScore ?? options.maxScore));
  const boutLine = (f: Fencer | null | undefined) =>
    `<div class="bout-line"><span class="bout-fencer-num">${f ? (fencerNumber.get(f.id) ?? '?') : '?'}</span><span class="bout-fencer-name">${escHtml(f ? `${f.lastName.toUpperCase()} ${f.firstName ?? ''}` : '?')}</span>${marks}</div>`;
  // Poule dédoublée : piste de chaque match (docs/adr/0074 §7)
  const stripTag = (m: { strip?: number }) =>
    isSplitPool(pool) && m.strip != null
      ? `<span class="match-strip">${pdfT('strip', 'Piste')} ${m.strip}</span> `
      : '';
  const pending = boutOrder.filter(m => m.status !== MatchStatus.FINISHED);
  const pendingSection =
    pending.length === 0
      ? ''
      : `
    <div class="section-label">${pdfT('matches_to_play', 'Matchs à jouer')} (${pending.length})</div>
    <div class="bout-grid${options.landscape ? ' bout-grid-landscape' : ''}${pending.length > DENSE_BOUTS ? ' bout-grid-dense' : ''}${pending.length > COMPACT_BOUTS ? ' bout-grid-compact' : ''}">
      ${pending
        .map(
          m => `<div class="bout">
        <div class="bout-num">M${matchIndexById.get(m.id) ?? 0}${stripTag(m)}</div>
        <div class="bout-lines">${boutLine(m.fencerA)}${boutLine(m.fencerB)}</div>
      </div>`
        )
        .join('\n      ')}
    </div>`;

  const finished = boutOrder.filter(m => m.status === MatchStatus.FINISHED);
  const finishedSection =
    finished.length === 0 || options.omitResultsList
      ? ''
      : `
    <div class="section-label" style="margin-top:4mm">${pdfT('results', 'Résultats')} (${finished.length})</div>
    <div class="match-grid match-grid-2col">
      ${finished
        .map(m => {
          const idx = matchIndexById.get(m.id) ?? 0;
          const sA = m.scoreA?.isVictory ? `V${m.scoreA.value}` : `${m.scoreA?.value ?? 0}`;
          const sB = m.scoreB?.isVictory ? `V${m.scoreB.value}` : `${m.scoreB?.value ?? 0}`;
          return `<div class="match-item match-done">M${idx} ${stripTag(m)}${escHtml(m.fencerA?.lastName ?? '?')} <b>${sA}–${sB}</b> ${escHtml(m.fencerB?.lastName ?? '?')}</div>`;
        })
        .join('')}
    </div>`;

  const weaponLabel = weapon
    ? `<span class="chip"><strong>${pdfT('weapon', 'Arme')}</strong> ${weapon}</span>`
    : '';
  const catLabel = category
    ? `<span class="chip"><strong>${pdfT('category', 'Catégorie')}</strong> ${category}</span>`
    : '';

  // En-tête (#2726) : épreuve, tour et poule au centre ; poule, piste, date et heure, arbitres
  // à droite. Information absente : ligne à remplir à la main.
  const headerShown = template?.elements.find(e => e.id === 'header')?.visible !== false;
  const customTitle = template?.customTitle?.trim();
  const centerTitle = customTitle || competitionName || runtimeTitle;
  const roundLabel = options.round ? pdfT('round_n', 'Tour {{n}}', { n: options.round }) : '';
  const centerSub = [roundLabel, customTitle || competitionName ? runtimeTitle : '']
    .filter(Boolean)
    .join(' — ');
  const strip = options.stripNumber ?? pool.strip;
  // Poule dédoublée (docs/adr/0074 §7) : toutes ses pistes en tête, un QR par piste
  const stripQrList =
    options.stripQrList && options.stripQrList.length > 1 ? options.stripQrList : undefined;
  const splitStrips = stripQrList
    ? stripsLabel(stripQrList.map(q => q.strip))
    : isSplitPool(pool)
      ? stripsLabel(pool.strips!)
      : '';
  const assignedReferees = pool.referees ?? [];
  const announcedWhen = options.announcedStart
    ? `${announcedDateLabel(options.announcedStart)} ${announcedTimeLabel(options.announcedStart)}`.trim()
    : '';
  // Information non saisie : case blanche, à remplir à la main (#2726)
  const blankField = (cls = '') => `<span class="pool-info-blank${cls}"></span>`;
  const infoLine = (label: string, value: string, blank = blankField()) =>
    `<div class="pool-info-line"><span class="pool-info-label">${escHtml(label)}</span><span class="pool-info-value">${value || blank}</span></div>`;
  // QR tout à gauche de l'en-tête (#2943). Poule dédoublée : un QR par piste (docs/adr/0074 §7) ;
  // sinon QR de la piste si la saisie distante est active (#1653)
  const qrBlock =
    splitStrips && stripQrList
      ? `<div class="pool-info-qrs" title="${escHtml(`${pdfT('strips', 'Pistes')} ${splitStrips}`)}">${stripQrList
          .map(
            q =>
              `<div class="pool-info-qr-strip">${q.dataUrl ? `<img class="pool-info-qr" src="${q.dataUrl}" alt="QR" />` : ''}<span>${pdfT('strip', 'Piste')} ${q.strip}</span></div>`
          )
          .join('')}</div>`
      : options.stripQrDataUrl
        ? `<img class="pool-info-qr" src="${options.stripQrDataUrl}" alt="QR" />`
        : '';
  const infoBlock = `
    <div class="pool-info${splitStrips ? ' pool-info-split' : ''}">
      <div class="pool-info-lines">
        <div class="pool-info-big">${escHtml(runtimeTitle)}</div>
        <div class="pool-info-big pool-info-strip">${
          // Poule dédoublée : « Pistes 4-5 » (docs/adr/0074 §7)
          splitStrips
            ? escHtml(`${pdfT('strips', 'Pistes')} ${splitStrips}`)
            : `${escHtml(pdfT('strip', 'Piste'))} ${strip != null ? strip : blankField(' pool-info-blank-strip')}`
        }</div>
        ${
          // Date et heure annoncées par le plan publié, dans l'empreinte (docs/adr/0064,
          // docs/adr/0079 §9) ; sans version publiée, case blanche à remplir
          infoLine(`${pdfT('col_date', 'Date')} / ${pdfT('time', 'Heure')}`, escHtml(announcedWhen))
        }
        ${infoLine(
          assignedReferees.length > 1 ? pdfT('referees', 'Arbitres') : pdfT('referee', 'Arbitre'),
          assignedReferees
            .map(
              r =>
                `<span class="pool-info-ref">${escHtml(`${r.lastName.toUpperCase()} ${r.firstName ?? ''}`)}</span>`
            )
            .join(''),
          blankField(' pool-info-blank-tall')
        )}
      </div>
    </div>`;

  const sections: Record<string, string> = {
    header: `
  <div class="doc-header pool-sheet-header">
    ${qrBlock}
    ${logoBase64 ? `<img class="doc-header-logo" src="${logoBase64}" alt="Logo" />` : ''}
    <div class="pool-sheet-title">
      <h1>${escHtml(centerTitle)}</h1>
      ${centerSub ? `<div class="subtitle">${escHtml(centerSub)}</div>` : ''}
    </div>
    ${infoBlock}
  </div>`,
    'gold-bar': `  <div class="gold-bar"></div>`,
    // Nom de l'épreuve dans l'en-tête (#2726) : bandeau seulement si l'en-tête est masqué
    'competition-name':
      competitionName && !headerShown
        ? `  <div class="competition-name-section">${escHtml(competitionName)}</div>`
        : '',
    // Arme et catégorie seulement (#2726) : le nombre de tireurs se lit sur la grille
    'meta-chips':
      weaponLabel || catLabel
        ? `
  <div class="meta-row">
    ${weaponLabel}${catLabel}
  </div>`
        : '',
    'score-grid': `
  <table class="score-grid${pending.length > DENSE_BOUTS ? ' score-grid-dense' : ''}" style="--mx: ${matrixCellMm(fencers.length)}mm">
    <thead>
      <tr>${activeIds.map(headerCells).join('')}</tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`,
    'pending-matches': pendingSection,
    'finished-matches': finishedSection,
    cards: poolCardsSectionHTML(pool),
    footer: `
  <div class="doc-footer">
    <span>BPM - Escrime</span>
    <span>${now}</span>
  </div>`,
    'ocr-marks': `
  <div class="ocr-corner ocr-tl ink-black" aria-hidden="true"></div>
  <div class="ocr-corner ocr-tr ink-black" aria-hidden="true"></div>
  <div class="ocr-corner ocr-bl ink-black" aria-hidden="true"></div>
  <div class="ocr-corner ocr-br" aria-hidden="true">${qrDataUrl ? `<img src="${qrDataUrl}" alt="" style="display:block;width:100%;height:100%;" />` : ''}</div>`,
  };

  // Repères OCR (cadre bas-droit + QR) : seulement sur les feuilles qui portent un QR (#1712)
  const defaultOrder = [
    ...(qrDataUrl && options.ocrMarks !== false ? ['ocr-marks'] : []),
    'header',
    'gold-bar',
    'competition-name',
    'meta-chips',
    'score-grid',
    'pending-matches',
    'finished-matches',
    'cards',
    'footer',
  ];
  // Cartons toujours imprimés, même avec un modèle antérieur à la section (t.124.3.e)
  const sheet =
    assembleBody(sections, template, defaultOrder) +
    (template && !template.elements.some(e => e.id === 'cards') ? sections.cards : '');
  const body = `<div class="pool-sheet${pending.length > DENSE_BOUTS ? ' pool-sheet-dense' : ''}">${sheet}</div>`;
  const cssOverrides = template ? buildCssOverrides(template) : '';

  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${escHtml(effectiveTitle)}</title>
  <style>
    ${BASE_CSS}
    ${cssOverrides}
    ${options.landscape ? '@page { size: A4 landscape; margin: 10mm 12mm; }' : ''}

    ${POOL_SHEET_CSS}
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

// ─── Export Poule ─────────────────────────────────────────────────────────────

export async function buildPoolExportHTML(
  pool: Pool,
  options: PoolExportOptions,
  template?: PdfTemplate
): Promise<string> {
  if (!pool.fencers || pool.fencers.length === 0)
    throw new Error(pdfT('pool_no_fencer', 'La poule ne contient aucun tireur'));
  if (!pool.matches || pool.matches.length === 0)
    throw new Error(pdfT('pool_no_match', 'La poule ne contient aucun match'));

  const title = options.title ?? pdfT('pool_n', 'Poule {{n}}', { n: pool.number });

  let qrDataUrl: string | undefined;
  try {
    const QRCode = (await import('qrcode')).default;
    const qrPayload = JSON.stringify({ v: 1, pid: pool.id, cid: options.competitionId ?? '' });
    qrDataUrl = await QRCode.toDataURL(qrPayload, {
      width: 140,
      margin: 1,
      color: { dark: '#000', light: '#fff' },
    });
  } catch {
    // QR silencieusement omis si qrcode indisponible
  }

  let stripQrDataUrl: string | undefined;
  if (options.stripQrUrl) {
    try {
      const QRCode = (await import('qrcode')).default;
      stripQrDataUrl = await QRCode.toDataURL(options.stripQrUrl, {
        width: 140,
        margin: 1,
        color: { dark: '#000', light: '#fff' },
      });
    } catch {
      // QR de piste omis si qrcode indisponible
    }
  }

  // Poule dédoublée : un QR par piste (docs/adr/0074 §7)
  let stripQrList: Array<{ strip: number; dataUrl?: string }> | undefined;
  if (options.stripUrls && options.stripUrls.length > 1) {
    stripQrList = [];
    for (const { strip, url } of options.stripUrls) {
      let dataUrl: string | undefined;
      if (url) {
        try {
          const QRCode = (await import('qrcode')).default;
          dataUrl = await QRCode.toDataURL(url, {
            width: 140,
            margin: 1,
            color: { dark: '#000', light: '#fff' },
          });
        } catch {
          // QR de piste omis si qrcode indisponible
        }
      }
      stripQrList.push({ strip, dataUrl });
    }
  }

  return generatePoolHTML(
    pool,
    { ...options, title, qrDataUrl, stripQrDataUrl, stripQrList },
    template
  );
}

export async function exportPoolToPDF(
  pool: Pool,
  options: PoolExportOptions = {},
  template?: PdfTemplate
): Promise<boolean> {
  const html = await buildPoolExportHTML(pool, options, template);
  return savePDF(
    html,
    pdfFileName([pdfT('pool_n', 'Poule {{n}}', { n: pool.number }), options.competitionName])
  );
}

/** Saisie distante active : QR de la piste de chaque poule sur sa feuille (#1037) */
export interface PoolStripQr {
  /** URL arbitre de la piste (absente hors saisie distante : seul le numéro est imprimé) */
  url?: string;
  strip: number;
  /** Poule dédoublée : toutes ses pistes, chacune avec l'URL arbitre de son arène (ADR-0074) */
  strips?: Array<{ strip: number; url?: string }>;
}

/** Fusionne toutes les poules en un seul document HTML (saut de page entre feuilles) — export PDF et impression (#1413) */
export async function buildCombinedPoolsHTML(
  pools: Pool[],
  title: string,
  logoBase64?: string,
  template?: PdfTemplate,
  competitionName?: string,
  stripQrs?: Record<string, PoolStripQr>,
  /** Tour de poules, dans l'en-tête de chaque feuille (#2726) */
  round?: number,
  /** Début annoncé de chaque poule (identifiant → ISO, docs/adr/0079 §9) ; absent : cases blanches */
  announcedStarts?: Readonly<Record<string, string | null | undefined>>
): Promise<string> {
  const pages: string[] = [];
  const styles = new Set<string>();
  for (const pool of pools) {
    const html = await buildPoolExportHTML(
      pool,
      {
        title: `${title} - ${pdfT('pool_n', 'Poule {{n}}', { n: pool.number })}`,
        logoBase64,
        competitionName,
        stripQrUrl: stripQrs?.[pool.id]?.url,
        stripNumber: stripQrs?.[pool.id]?.strip,
        stripUrls: stripQrs?.[pool.id]?.strips,
        round,
        announcedStart: announcedStarts?.[pool.id] ?? null,
      },
      template
    );
    const style = extractStyleContent(html);
    if (style) styles.add(style);
    pages.push(extractBodyContent(html));
  }
  const body = pages
    .map((b, i) => (i === 0 ? '' : '<div class="pools-export-break"></div>\n') + b)
    .join('\n');
  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${escHtml(title)}</title>
  <style>
    ${[...styles].join('\n')}
    .pools-export-break { break-before: page; }
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

export async function exportMultiplePoolsToPDF(
  pools: Pool[],
  title: string = pdfT('pools_export_title', 'Export des Poules'),
  logoBase64?: string,
  template?: PdfTemplate,
  competitionName?: string,
  stripQrs?: Record<string, PoolStripQr>,
  /** Tour de poules : dans le nom du fichier (#2601) */
  round?: number,
  announcedStarts?: Readonly<Record<string, string | null | undefined>>
): Promise<boolean> {
  if (pools.length === 0) throw new Error(pdfT('no_pool_export', 'Aucune poule à exporter'));
  // Un seul PDF pour toutes les poules (#1413)
  const combined = await buildCombinedPoolsHTML(
    pools,
    title,
    logoBase64,
    template,
    competitionName,
    stripQrs,
    round,
    announcedStarts
  );
  return savePDF(combined, allPoolsFileName(competitionName, round, pools));
}

export { allPoolsFileName };

// ─── Impression Poule (dialogue d'impression natif) ───────────────────────────

async function sendHtmlToPrint(html: string): Promise<void> {
  return printHTML(html);
}

export async function printPoolHTML(
  pool: Pool,
  options: PoolExportOptions = {},
  template?: PdfTemplate
): Promise<void> {
  const html = await buildPoolExportHTML(pool, options, template);
  return sendHtmlToPrint(html);
}

export async function printMultiplePoolsHTML(
  pools: Pool[],
  title: string = pdfT('pools_print_title', 'Impression des Poules'),
  logoBase64?: string,
  template?: PdfTemplate,
  competitionName?: string,
  stripQrs?: Record<string, PoolStripQr>,
  announcedStarts?: Readonly<Record<string, string | null | undefined>>
): Promise<void> {
  if (pools.length === 0) throw new Error(pdfT('no_pool_print', 'Aucune poule à imprimer'));
  // Même mécanisme que l'export PDF (#1413) : un seul document, une seule fenêtre d'impression
  const combined = await buildCombinedPoolsHTML(
    pools,
    title,
    logoBase64,
    template,
    competitionName,
    stripQrs,
    undefined,
    announcedStarts
  );
  return sendHtmlToPrint(combined);
}
