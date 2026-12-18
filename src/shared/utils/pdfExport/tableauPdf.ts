/**
 * BPM - Escrime - PDF Export Service
 * Export PDF du tableau d'élimination directe (feuilles d'arbitrage)
 * Licensed under GPL-3.0
 */

import { pdfFileName } from './fileNames';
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
  TOUCH_MARKS_CSS,
} from './core';
import { getActiveLocale } from '../localeFormat';
import { cardsSummaryHTML, isPCard } from './poolPdf';
import { announcedTimeLabel } from './announcedTime';

// ─── Export Tableau Élimination Directe ──────────────────────────────────────

export interface TableauMatchForPDF {
  id: string;
  round: number;
  position: number;
  fencerA: { id?: string; firstName?: string; lastName: string; club?: string } | null;
  fencerB: { id?: string; firstName?: string; lastName: string; club?: string } | null;
  scoreA: number | null;
  scoreB: number | null;
  winner: { id: string } | null;
  isBye: boolean;
  arena?: number | null;
  /** Libellé affiché à la place du nom du tour (ex. « Vague 2 — Poule 3 ») */
  label?: string;
  /** Code court du match (#2476), à la place du numéro d'ordre de la feuille */
  code?: string;
  /**
   * Début annoncé du tour du match (ISO), dernière version publiée du plan de la journée :
   * imprimé en heure sur la feuille et en en-tête de l'arbre (docs/adr/0079 §9, docs/adr/0064).
   * Absent ou null : case blanche, à remplir
   */
  announcedStart?: string | null;
  /**
   * Rang d'entrée dans le tableau (#1996) : devant le nom sur l'arbre (premier tour), colonne
   * « seed » des feuilles de match (tous les tours)
   */
  seedA?: number | null;
  seedB?: number | null;
}

/** Variantes de rendu des feuilles (ex. feuilles de vague du tournoi des rapières, #1118) */
export interface TableauSheetOptions {
  /** Sous-titre de l'en-tête (défaut : « Feuilles d'arbitrage — Élimination directe ») */
  subtitle?: string;
  /** Pastille de l'en-tête (défaut : « ED ») */
  badge?: string;
  /** Catégorie et sexe de l'épreuve dans l'en-tête, ex. « M11 F » (#2491) ; absent = rien */
  epreuveTag?: string;
  /** Nom du fichier PDF (défaut : tiré du titre, #2601) */
  fileName?: string;
  /** Flux continu : pas de saut de page entre feuilles, une feuille qui ne tient pas bascule (#1441) */
  continuous?: boolean;
  /** Feuilles seules : ni bandeau de titre ni pied de page (feuilles de vague des rapières, #1441) */
  sheetsOnly?: boolean;
  /** Cartons du match par tireur : matchId → { A, B } (types `yellow`, `red`, `p-red`…, #1829) */
  cards?: Record<string, { A?: string[]; B?: string[] }>;
  /** Score maximum des matchs : touches 1 … N à cocher (colonne `touches` du modèle, #2475) */
  maxScore?: number;
  /**
   * QR de saisie distante par match (id du match → data URL) : colonne `qr` du modèle (#2537) ;
   * sans cette colonne, QR de la piste dans l'en-tête de chaque groupe de piste (#2495).
   */
  stripQrDataUrls?: Record<string, string>;
  /**
   * Saut de page au changement de piste (#2494, défaut : oui). Non : les pistes s'enchaînent
   * sur la même page, chaque groupe garde son en-tête de piste et chaque feuille son numéro.
   */
  stripPageBreak?: boolean;
}

/**
 * Colonnes de la feuille de match sans modèle (#2475) : rang d'entrée dans le tableau et club
 * en colonne, comme BellePoule.
 */
const TABLEAU_DEFAULT_COLUMNS = ['letter', 'seed', 'name', 'club', 'score', 'cards', 'signature'];

/**
 * QR de saisie distante de chaque match (#2537) : l'arbitre de la piste affectée au match
 * (`/arene{N}/arbitre`), une image par piste. Vide sans serveur distant ; un match sans piste
 * n'a pas de QR (jamais de QR factice).
 */
export async function buildTableauStripQrs(
  matches: TableauMatchForPDF[],
  serverUrl: string | null | undefined
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (!serverUrl) return out;
  try {
    const QRCode = (await import('qrcode')).default;
    const byArena = new Map<number, string>();
    for (const m of matches) {
      if (m.arena == null || m.arena <= 0) continue;
      let dataUrl = byArena.get(m.arena);
      if (dataUrl === undefined) {
        dataUrl = await QRCode.toDataURL(`${serverUrl}/arene${m.arena}/arbitre`, {
          width: 140,
          margin: 1,
          color: { dark: '#000', light: '#fff' },
        });
        byArena.set(m.arena, dataUrl);
      }
      out[m.id] = dataUrl;
    }
  } catch {
    // QR omis si qrcode indisponible : cellules vides, pas d'erreur d'export
  }
  return out;
}

/**
 * Cartons d'un tireur sur la feuille de match (#1829) : mêmes libellés et même décompte que la
 * feuille de poule, cartons de faute puis cartons P à part (t.124.3.e). Vide sans carton
 * enregistré (case à remplir à la main).
 */
export function matchCardsCellHTML(types: readonly string[] | undefined): string {
  const standard = (types ?? []).filter(t => !isPCard(t));
  const p = (types ?? []).filter(isPCard);
  return [
    standard.length > 0 ? `<div class="cards-std">${cardsSummaryHTML(standard)}</div>` : '',
    p.length > 0 ? `<div class="cards-p">${cardsSummaryHTML(p)}</div>` : '',
  ].join('');
}

/** Matchs réels (non-exempts, deux tireurs assignés). */
/** Matchs réellement imprimés : ni exempt, ni tireur manquant (suivi des impressions, #2603) */
export function realMatches<M extends Pick<TableauMatchForPDF, 'isBye' | 'fencerA' | 'fencerB'>>(
  matches: M[]
): M[] {
  return matches.filter(m => !m.isBye && m.fencerA && m.fencerB);
}

export function getTableauRoundName(round: number): string {
  const names: Record<number, string> = {
    2: pdfT('round_final', 'Finale'),
    3: pdfT('round_third_place', 'Petite finale'),
    4: pdfT('round_semi', 'Demi-finales'),
    8: pdfT('round_quarter', 'Quarts de finale'),
  };
  return names[round] ?? pdfT('round_table', 'Tableau de {{n}}', { n: round });
}

export function generateTableauHTML(
  matches: TableauMatchForPDF[],
  matchesPerPage: number,
  title: string,
  logoBase64?: string,
  rawTemplate?: PdfTemplate,
  showScores = false,
  signatures?: Record<string, { A?: string; B?: string }>,
  options?: TableauSheetOptions
): string {
  const template = templateFor(rawTemplate, 'tableau');
  const real = realMatches(matches);
  const touches = touchMarksCount(options?.maxScore);
  // Colonnes du modèle (#2475) ; club en colonne seulement s'il est choisi, sinon sous le nom
  // `target` : score cible des relais, feuilles d'équipes seulement (teamPdf)
  const columns = (templateColumns(template, 'tableau') ?? TABLEAU_DEFAULT_COLUMNS).filter(
    id => (id !== 'touches' || touches > 0) && id !== 'target'
  );
  const clubColumn = columns.includes('club');
  // Largeurs imposées par le modèle (#2475), sinon largeurs de la feuille
  const widths = templateColumnWidths(template, 'tableau');
  const COLUMN_CLASS: Record<string, string> = {
    letter: 'col-rank',
    seed: 'col-seed',
    name: 'col-name',
    club: 'col-club',
    score: 'col-score',
    touches: 'col-touches',
    cards: 'col-cards',
    signature: 'col-sig',
    qr: 'col-qr',
  };
  const colTag = (id: string): string => {
    const mm =
      widths[id] ?? (id === 'touches' ? Number((touches * 4.3 + 2).toFixed(1)) : undefined);
    return `<col class="${COLUMN_CLASS[id] ?? ''}"${mm ? ` style="width:${mm}mm"` : ''}>`;
  };
  const columnHeader = (id: string): string => {
    switch (id) {
      case 'letter':
        return '<th></th>';
      case 'seed':
        return `<th>${pdfT('col_rank', 'Rg')}</th>`;
      case 'name':
        return `<th style="text-align:left">${pdfT('fencer', 'Tireur')}</th>`;
      case 'club':
        return `<th style="text-align:left">${pdfT('col_club', 'Club')}</th>`;
      case 'score':
        return `<th>${pdfT('score', 'Score')}</th>`;
      case 'touches':
        return `<th>${pdfT('col_touches', 'Touches')}</th>`;
      case 'cards':
        return `<th>${pdfT('cards_title', 'Cartons')}</th>`;
      case 'signature':
        return `<th>${pdfT('signature', 'Signature')}</th>`;
      case 'qr':
        return '<th></th>';
      default:
        return '';
    }
  };
  const now = new Date().toLocaleDateString(getActiveLocale(), {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const renderMatchCard = (match: TableauMatchForPDF, num: number): string => {
    const roundName = match.label ?? getTableauRoundName(match.round);
    const nameA =
      `${match.fencerA!.lastName.toUpperCase()} ${match.fencerA!.firstName ?? ''}`.trim();
    const nameB =
      `${match.fencerB!.lastName.toUpperCase()} ${match.fencerB!.firstName ?? ''}`.trim();
    const clubA = match.fencerA!.club ?? '';
    const clubB = match.fencerB!.club ?? '';
    const pisteLabel = `${pdfT('strip', 'Piste')} ${match.arena ?? '___'}`;
    const winnerId = match.winner?.id;
    const isWinnerA = winnerId != null && winnerId === match.fencerA?.id;
    const isWinnerB = winnerId != null && winnerId === match.fencerB?.id;
    const scoreCellA =
      showScores && match.scoreA != null ? `${isWinnerA ? 'V' : ''}${match.scoreA}` : '';
    const scoreCellB =
      showScores && match.scoreB != null ? `${isWinnerB ? 'V' : ''}${match.scoreB}` : '';
    const sig = signatures?.[match.id];
    const sigImg = (data?: string) =>
      data
        ? `<img src="${data}" style="max-height:14mm;max-width:36mm;display:block;margin:auto;" />`
        : '';
    const sigCellA = sigImg(sig?.A);
    const sigCellB = sigImg(sig?.B);
    // Cartons (#1829) : comme sur la feuille de poule, cartons P à part (FIE t.124.3.e)
    const matchCards = options?.cards?.[match.id];
    const cardsCellA = matchCardsCellHTML(matchCards?.A);
    const cardsCellB = matchCardsCellHTML(matchCards?.B);
    // QR de saisie de la piste du match (#2537) : vide sans piste ou sans serveur distant
    const qrSrc = match.arena ? options?.stripQrDataUrls?.[match.id] : undefined;
    const qrCell = qrSrc ? `<img src="${qrSrc}" alt="QR" />` : '';
    const row = (
      letter: string,
      seed: number | null | undefined,
      name: string,
      club: string,
      score: string,
      cardsCell: string,
      sigCell: string,
      qrCell: string
    ): string =>
      columns
        .map(id => {
          switch (id) {
            case 'letter':
              return `<td class="row-letter">${letter}</td>`;
            case 'seed':
              return `<td class="seed-cell">${seed ?? ''}</td>`;
            case 'name':
              return `<td class="fencer-name">${name}${club && !clubColumn ? `<br><span class="fencer-club">${club}</span>` : ''}</td>`;
            case 'club':
              return `<td class="fencer-club-cell">${club}</td>`;
            case 'score':
              return `<td class="score-box">${score}</td>`;
            case 'touches':
              return `<td class="touches-cell">${touchMarksHTML(touches)}</td>`;
            case 'cards':
              return `<td class="cards-box">${cardsCell}</td>`;
            case 'signature':
              return `<td class="sig-box">${sigCell}</td>`;
            case 'qr':
              // Un seul QR par match : cellule fusionnée sur les deux lignes de tireurs
              return letter === 'A' ? `<td class="qr-cell" rowspan="2">${qrCell}</td>` : '';
            default:
              return '';
          }
        })
        .join('\n        ');
    return `
<div class="match-card">
  <div class="match-card-header">
    <span class="round-label">${roundName}</span>
    <span class="match-num${match.code ? ' match-num--code' : ''}">${match.code ?? `N° ${num}`}</span>
  </div>
  <table class="match-table">
    <colgroup>
      ${columns.map(colTag).join('\n      ')}
    </colgroup>
    <thead>
      <tr>
        ${columns.map(columnHeader).join('\n        ')}
      </tr>
    </thead>
    <tbody>
      <tr class="row-a">
        ${row('A', match.seedA, nameA, clubA, scoreCellA, cardsCellA, sigCellA, qrCell)}
      </tr>
      <tr class="row-b">
        ${row('B', match.seedB, nameB, clubB, scoreCellB, cardsCellB, sigCellB, qrCell)}
      </tr>
    </tbody>
  </table>
  <div class="match-card-footer">
    <span>${pisteLabel}</span>
    <span>${pdfT('referee', 'Arbitre')} ________________________________</span>
    <span>${pdfT('time', 'Heure')} ${announcedTimeLabel(match.announcedStart) || '___:___'}</span>
  </div>
</div>`;
  };

  const hasArenas = real.some(m => m.arena != null);

  /** Groupe d'une page : matchs d'une même piste sous un même en-tête (ou sans en-tête) */
  type PageGroup = { matches: TableauMatchForPDF[]; label?: string; arena?: number };
  const pages: PageGroup[][] = [];

  if (hasArenas) {
    // Sort by arena (asc), then round (desc), then position (asc)
    const sortedByArena = [...real].sort((a, b) => {
      const aArena = a.arena ?? Infinity;
      const bArena = b.arena ?? Infinity;
      if (aArena !== bArena) return aArena < bArena ? -1 : 1;
      if (b.round !== a.round) return b.round - a.round;
      return a.position - b.position;
    });

    // Group by arena
    const arenaMap = new Map<number | 0, TableauMatchForPDF[]>();
    for (const m of sortedByArena) {
      const key = m.arena ?? 0;
      if (!arenaMap.has(key)) arenaMap.set(key, []);
      arenaMap.get(key)!.push(m);
    }

    // Assigned arenas first (ascending), unassigned (key=0) last
    const keys = [...arenaMap.keys()].sort((a, b) => {
      if (a === 0) return 1;
      if (b === 0) return -1;
      return a - b;
    });
    const arenaLabel = (key: number): string =>
      key > 0 ? `${pdfT('strip', 'Piste')} ${key}` : pdfT('unassigned', 'Non assignés');
    const continued = (label: string): string => `${label} (${pdfT('continued', 'suite')})`;

    if (options?.stripPageBreak === false) {
      // Pistes à la suite (#2494) : N matchs par page, nouvel en-tête à chaque changement de piste
      const ordered = keys.flatMap(key => arenaMap.get(key)!.map(m => ({ key, m })));
      for (let i = 0; i < ordered.length; i += matchesPerPage) {
        const page: PageGroup[] = [];
        for (const [idx, { key, m }] of ordered.slice(i, i + matchesPerPage).entries()) {
          const last = page[page.length - 1];
          if (idx > 0 && ordered[i + idx - 1].key === key) {
            last.matches.push(m);
            continue;
          }
          const label = arenaLabel(key);
          const isContinued = idx === 0 && i > 0 && ordered[i - 1].key === key;
          page.push({
            matches: [m],
            label: isContinued ? continued(label) : label,
            ...(key > 0 ? { arena: key } : {}),
          });
        }
        pages.push(page);
      }
    } else {
      for (const key of keys) {
        const group = arenaMap.get(key)!;
        const label = arenaLabel(key);
        for (let i = 0; i < group.length; i += matchesPerPage) {
          const chunk = group.slice(i, i + matchesPerPage);
          pages.push([
            {
              matches: chunk,
              label: i === 0 ? label : continued(label),
              ...(key > 0 ? { arena: key } : {}),
            },
          ]);
        }
      }
    }
  } else {
    const sorted = [...real].sort((a, b) => b.round - a.round || a.position - b.position);
    for (let i = 0; i < sorted.length; i += matchesPerPage) {
      pages.push([{ matches: sorted.slice(i, i + matchesPerPage) }]);
    }
  }

  const effectiveTitle = template?.customTitle?.trim() || title;
  const cssOverrides = template ? buildCssOverrides(template) : '';

  const pageHeaderHTML = options?.sheetsOnly
    ? ''
    : `
  <div class="doc-header doc-header--compact">
    ${logoBase64 ? `<img class="doc-header-logo" src="${logoBase64}" alt="Logo" />` : ''}
    <div class="doc-header-left">
      <h1>${effectiveTitle}</h1>
      <div class="subtitle">${options?.subtitle ?? pdfT('tableau_sheets_subtitle', "Feuilles d'arbitrage — Élimination directe")}</div>
    </div>
    ${options?.epreuveTag ? `<div class="doc-header-epreuve">${options.epreuveTag}</div>` : ''}
    <div class="doc-header-badge">${options?.badge ?? pdfT('de_badge', 'ED')}</div>
  </div>
  <div class="gold-bar"></div>`;

  /**
   * QR d'arbitrage de la piste dans l'en-tête du groupe (#2495) : saisie distante active
   * (QR fourni) et piste affectée ; pas de doublon si la colonne `qr` (#2537) est imprimée.
   */
  const pisteHeaderQr = (group: PageGroup): string => {
    if (group.arena == null || columns.includes('qr')) return '';
    const src = group.matches
      .map(m => options?.stripQrDataUrls?.[m.id])
      .find((u): u is string => !!u);
    return src ? `<img class="piste-section-qr" src="${src}" alt="QR" />` : '';
  };

  let globalMatchNum = 0;
  const pagesHTML = pages
    .map((page, pageIdx) => {
      const groupsHTML = page
        .map(group => {
          let lastRound: string | null = null;
          const cards = group.matches
            .map(match => {
              globalMatchNum++;
              const roundName = match.label ?? getTableauRoundName(match.round);
              const roundHeader =
                roundName !== lastRound ? `<div class="round-sub-header">${roundName}</div>` : '';
              lastRound = roundName;
              return roundHeader + renderMatchCard(match, globalMatchNum);
            })
            .join('');
          const headerQr = pisteHeaderQr(group);
          const sectionHeader = group.label
            ? `<div class="piste-section-header${headerQr ? ' piste-section-header--qr' : ''}"><span>${group.label} — ${pdfT('bouts_count', group.matches.length !== 1 ? '{{count}} combats' : '{{count}} combat', { count: group.matches.length })}</span>${headerQr}</div>`
            : '';
          return sectionHeader + cards;
        })
        .join('');

      const isLast = pageIdx === pages.length - 1;
      const breakAfter = !isLast && !options?.continuous;
      return `<div class="page${breakAfter ? ' page-break' : ''}">${pageHeaderHTML}${groupsHTML}</div>`;
    })
    .join('');

  const sections: Record<string, string> = {
    'match-cards': `  ${pagesHTML}`,
    footer: options?.sheetsOnly
      ? ''
      : `
  <div class="doc-footer">
    <span>BPM - Escrime</span>
    <span>${now}</span>
  </div>`,
  };

  const defaultOrder = ['match-cards', 'footer'];
  const body = assembleBody(sections, template, defaultOrder);

  return `<!DOCTYPE html>
<html lang="${pdfLang()}">
<head>
  <meta charset="UTF-8">
  <title>${effectiveTitle}</title>
  <style>
    ${BASE_CSS}
    ${cssOverrides}
    @page { size: A4; margin: 12mm 10mm; }

    .page-break { page-break-after: always; }

    .doc-header--compact {
      padding: 2.5mm 4mm;
    }
    .doc-header--compact .doc-header-left h1 {
      font-size: 11pt;
    }
    .doc-header--compact .doc-header-badge {
      font-size: 9pt;
      min-width: 10mm;
      height: 10mm;
    }
    .doc-header-epreuve {
      flex-shrink: 0;
      white-space: nowrap;
      max-width: 40mm;
      overflow: hidden;
      text-overflow: ellipsis;
      margin: 0 4mm;
      padding: 1mm 3mm;
      border: 0.4mm solid var(--gold);
      border-radius: 2mm;
      color: var(--gold);
      font-weight: 800;
      font-size: 11pt;
    }
    .doc-header--compact .doc-header-epreuve {
      font-size: 9pt;
    }
    .doc-header--compact .doc-header-logo {
      max-height: 7mm;
    }
    .doc-header--compact .subtitle {
      font-size: 7.5pt;
      margin-top: 0.8mm;
    }

    .piste-section-header {
      background: var(--navy);
      color: var(--gold-light);
      font-weight: 700;
      font-size: 12pt;
      letter-spacing: 0.5px;
      padding: 2mm 4mm;
      border-radius: 4px;
      margin-bottom: 4mm;
      /* En-tête jamais seul en bas de page : il suit sa première feuille (#2494) */
      break-after: avoid;
      page-break-after: avoid;
    }

    /* QR d'arbitrage de la piste (#2495) : fond blanc pour la lecture au téléphone */
    .piste-section-header--qr {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .piste-section-qr {
      width: 20mm;
      height: 20mm;
      background: #fff;
      padding: 1mm;
      border-radius: 2px;
    }

    .round-sub-header {
      color: var(--navy);
      font-weight: 600;
      font-size: 9pt;
      letter-spacing: 0.3px;
      padding: 1mm 3mm;
      margin-top: 3mm;
      margin-bottom: 2mm;
      border-left: 3px solid var(--gold);
    }

    .match-card {
      border: 2px solid var(--navy);
      border-radius: 5px;
      margin-bottom: 5mm;
      overflow: hidden;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .match-card-header {
      background: var(--navy);
      color: var(--white);
      padding: 2.5mm 4mm;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .round-label {
      font-weight: 700;
      font-size: 11pt;
      letter-spacing: 0.3px;
    }
    .match-num {
      font-size: 8.5pt;
      color: var(--gold-light);
      font-weight: 600;
    }
    .match-num--code {
      font-size: 11pt;
      font-weight: 700;
      letter-spacing: 0.5px;
    }
    .match-table {
      width: 100%;
      border-collapse: collapse;
    }
    col.col-rank  { width: 8mm; }
    col.col-seed  { width: 9mm; }
    col.col-name  { width: auto; }
    col.col-score { width: 18mm; }
    col.col-cards { width: 34mm; }
    col.col-sig   { width: 38mm; }
    col.col-club  { width: 30mm; }
    col.col-qr    { width: 20mm; }
    .qr-cell { text-align: center; padding: 1mm; }
    .qr-cell img { width: 17mm; height: 17mm; display: block; margin: auto; }
    .fencer-club-cell { font-size: 8pt; color: var(--gray, #6b7280); }
    .seed-cell { text-align: center; font-weight: 700; color: var(--gray, #6b7280); }
    ${TOUCH_MARKS_CSS}
    .match-table thead th {
      background: var(--gray-xlight);
      font-size: 7.5pt;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      padding: 1.5mm 3mm;
      border-bottom: 1px solid var(--border);
      color: var(--gray-dark);
      text-align: center;
    }
    .match-table tbody tr { border-bottom: 1px solid var(--gray-light); }
    .match-table tbody tr:last-child { border-bottom: none; }
    .row-a { background: #f0f7ff; }
    .row-b { background: var(--white); }
    .row-letter {
      text-align: center;
      font-weight: 900;
      font-size: 10pt;
      color: var(--gray-mid);
      padding: 3mm 2mm;
    }
    .row-a .row-letter { color: var(--navy); }
    .fencer-name {
      padding: 3.5mm 3mm;
      font-size: 12pt;
      font-weight: 700;
      letter-spacing: 0.2px;
      vertical-align: middle;
    }
    .fencer-club {
      font-size: 8pt;
      font-weight: 400;
      color: var(--gray-dark);
    }
    .score-box {
      border-left: 1px solid var(--border);
      border-right: 1px solid var(--border);
      height: 16mm;
      vertical-align: middle;
      text-align: center;
    }
    .sig-box { height: 16mm; vertical-align: middle; }
    .cards-box {
      border-right: 1px solid var(--border);
      padding: 1mm 1.5mm;
      vertical-align: middle;
      text-align: center;
      font-size: 7.5pt;
    }
    /* Cartons P à part des cartons de faute (t.124.3.e) */
    .cards-box .cards-std + .cards-p {
      border-top: 1px dashed var(--border);
      margin-top: 0.8mm;
      padding-top: 0.8mm;
    }
    .match-card-footer {
      background: var(--gray-xlight);
      border-top: 1px solid var(--border);
      padding: 1.5mm 4mm;
      display: flex;
      justify-content: space-between;
      font-size: 7.5pt;
      color: var(--gray-dark);
    }
  </style>
</head>
<body>
${body}
</body>
</html>`;
}

export async function exportTableauToPDF(
  matches: TableauMatchForPDF[],
  matchesPerPage: number,
  title: string = pdfT('tableau_title', 'Tableau Élimination Directe'),
  logoBase64?: string,
  template?: PdfTemplate,
  signatures?: Record<string, { A?: string; B?: string }>,
  options?: TableauSheetOptions
): Promise<boolean> {
  const real = realMatches(matches);
  if (real.length === 0) {
    throw new Error(
      pdfT(
        'tableau_no_match_export',
        'Aucun match à exporter (tous sont des exempts ou sans tireurs assignés)'
      )
    );
  }

  const html = generateTableauHTML(
    matches,
    matchesPerPage,
    title,
    logoBase64,
    template,
    false,
    signatures,
    options
  );
  return savePDF(html, options?.fileName ?? pdfFileName([title]));
}

export async function printTableauHTML(
  matches: TableauMatchForPDF[],
  matchesPerPage: number,
  title: string = pdfT('tableau_title', 'Tableau Élimination Directe'),
  logoBase64?: string,
  template?: PdfTemplate,
  signatures?: Record<string, { A?: string; B?: string }>,
  options?: TableauSheetOptions
): Promise<void> {
  const real = realMatches(matches);
  if (real.length === 0) {
    throw new Error(
      pdfT(
        'tableau_no_match_print',
        'Aucun match à imprimer (tous sont des exempts ou sans tireurs assignés)'
      )
    );
  }
  const html = generateTableauHTML(
    matches,
    matchesPerPage,
    title,
    logoBase64,
    template,
    false,
    signatures,
    options
  );
  return printHTML(html);
}
