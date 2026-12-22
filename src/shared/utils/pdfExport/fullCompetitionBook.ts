/**
 * BPM - Escrime - Dossier complet d'une compétition : sections HTML (appel, poules, classements,
 * tableaux, résultats), sans rendu ni accès au poste. Partagé par l'écran (fullCompetitionPdf) et
 * le moteur (export_results, format book).
 * Licensed under GPL-3.0
 */

import { Fencer, Pool, PoolRanking } from '../../types';
import { compareEntryRank } from '../../domain/fencers/entryRank';
import type { PdfTemplate } from '../../types/pdfTemplate.types';
import { MAX_MATCHES_PER_PAGE_TABLEAU } from '../pdfConstants';
import { pdfT } from './core';
import { generatePoolHTML } from './poolHtml';
import { TableauMatchForPDF, generateTableauHTML, getTableauRoundName } from './tableauHtml';
import { generateRankingHTML } from './rankingHtml';
import { FinalResultForPDF, generateResultsHTML } from './resultsHtml';
import type { RankingOriginLine } from '../../domain/ranking/rankingOrigin';
import { generateAppelHTML } from './appelHtml';
import { escHtml, type BookSectionKind } from './bookToc';
import { extractBodyContent, extractStyleContent, type BookItem } from './bookAssembly';
import type { BookCoverSource } from './bookCover';
import type { AnnouncedSchedule } from '../../types/eventDay';
import { announcedPoolStarts, announcedRoundBlock } from '../../domain/dayPlan/announcedSchedule';

export interface FullCompetitionExportData {
  fencers: Fencer[];
  /** Colonnes visibles de la feuille d'appel (respecte la config UI) */
  appelVisibleColumns?: string[];
  /** Appel figé de chaque tour de poules terminé ; `fencers` = appel du dernier tour (#1051) */
  appelHistory?: Fencer[][];
  pools: Pool[];
  /**
   * Poules rangées par tour (tours clos puis tour courant) : à la place de `pools`, titres
   * « Tour N — Poule M » dès deux tours ; absent : `pools`, titres « Poule M »
   */
  poolRounds?: Pool[][];
  overallRanking: PoolRanking[];
  /** Origine du classement général des poules tirée de la formule (#2746) */
  overallRankingOrigin?: readonly RankingOriginLine[];
  tableauMatches: TableauMatchForPDF[];
  consolationBrackets: { id: string; name: string; matches: TableauMatchForPDF[] }[];
  finalResults: FinalResultForPDF[];
  /** Origine du classement final tirée de la formule (#2740) */
  finalResultsOrigin?: readonly RankingOriginLine[];
  competitionTitle: string;
  /** Date, lieu, organisateur et horaires de l'épreuve : page de garde du dossier */
  coverInfo?: BookCoverSource;
  /** Catégorie et sexe de l'épreuve, en-tête des feuilles de tableau (#2491) */
  epreuveTag?: string;
  isLaserSabre?: boolean;
  template?: PdfTemplate;
  /** Signatures des poules : poolId → (fencerId → data URL PNG) */
  poolSignatures?: Record<string, Record<string, string>>;
  /** Signatures des matchs de tableau : matchId → { A, B } data URL PNG */
  tableauSignatures?: Record<string, { A?: string; B?: string }>;
  /** Types de sections inclus, dans l'ordre d'impression (#1325) ; défaut : tout, ordre d'origine */
  sectionOrder?: BookSectionKind[];
  /**
   * Horaire annoncé de l'épreuve (dernière version publiée du plan, docs/adr/0079 §9) : heure
   * imprimée sur les feuilles de poule du tour courant et les feuilles de match du tableau
   * principal ; absent ou null : case blanche. Pas d'empreinte, le dossier n'est pas suivi
   */
  announcedSchedule?: AnnouncedSchedule | null;
  /** Poules du tour courant, celles des blocs de poule du plan (docs/adr/0079 §9) */
  announcedPools?: ReadonlyArray<{ id: string; number: number }>;
}

/**
 * Heure annoncée des feuilles du PDF complet, avec ou sans signatures (docs/adr/0079 §9, #2813) :
 * poules du tour courant (identifiant → ISO), tours du tableau principal. Tableaux de classement
 * et consolante : pas de bloc propre dans le plan, `withRoundStart` ne leur est pas appliqué
 */
export function announcedSheetTimes(
  schedule: AnnouncedSchedule | null | undefined,
  currentPools: ReadonlyArray<{ id: string; number: number }> | undefined
): {
  poolStarts: Record<string, string>;
  withRoundStart: (m: TableauMatchForPDF) => TableauMatchForPDF;
} {
  const s = schedule ?? null;
  return {
    poolStarts: announcedPoolStarts(s, currentPools ?? []),
    withRoundStart: m => ({ ...m, announcedStart: announcedRoundBlock(s, m.round)?.start ?? null }),
  };
}

/** Titre du dossier complet (onglet du PDF) */
export const fullCompetitionBookTitle = (competitionTitle: string): string =>
  `${pdfT('full_export', 'Export complet')} — ${competitionTitle}`;

/**
 * Sections du dossier complet (appel, poules, classement provisoire, tableaux, classement
 * final), en HTML, sans rendu ni accès au poste : commun à l'écran et au moteur (export_results,
 * format book). Le logo est fourni par l'appelant.
 */
export function fullCompetitionBookItems(
  data: FullCompetitionExportData,
  logo?: string
): BookItem[] {
  const {
    fencers,
    appelVisibleColumns,
    appelHistory = [],
    pools,
    poolRounds,
    overallRanking,
    overallRankingOrigin,
    tableauMatches,
    consolationBrackets,
    finalResults,
    finalResultsOrigin,
    competitionTitle,
    epreuveTag,
    isLaserSabre = false,
    template,
    poolSignatures,
    tableauSignatures,
    announcedSchedule = null,
    announcedPools = [],
  } = data;

  const { poolStarts, withRoundStart } = announcedSheetTimes(announcedSchedule, announcedPools);

  const items: BookItem[] = [];
  const add = (kind: BookSectionKind, title: string, html: string) => {
    items.push({ kind, title, html });
  };

  // Licence toujours sur l'appel du dossier, avant le statut : pièce de contrôle de l'épreuve
  const baseAppelCols = appelVisibleColumns ?? [
    'ref',
    'lastName',
    'firstName',
    'birthDate',
    'club',
    'ranking',
    'status',
  ];
  const appelCols = baseAppelCols.includes('license')
    ? baseAppelCols
    : baseAppelCols.includes('status')
      ? baseAppelCols.flatMap(c => (c === 'status' ? ['license', c] : [c]))
      : [...baseAppelCols, 'license'];
  const byRanking = (list: Fencer[]) =>
    [...list].sort((a, b) => compareEntryRank(a, b) || a.lastName.localeCompare(b.lastName));
  // Plusieurs tours : une feuille d'appel par tour terminé, puis celle du tour courant
  const appelRounds = appelHistory.filter(r => r.length > 0);
  appelRounds.forEach((roundFencers, i) => {
    const title = `${pdfT('appel_sheet', "Feuille d'appel")} — ${pdfT('round_n', 'Tour {{n}}', { n: i + 1 })}`;
    add(
      'appel',
      title,
      generateAppelHTML(
        byRanking(roundFencers),
        appelCols,
        `${title} — ${competitionTitle}`,
        competitionTitle,
        logo,
        undefined
      )
    );
  });

  if (fencers.length > 0) {
    // Si les tireurs viennent de l'appel, ils sont déjà triés ; sinon tri par défaut
    const appelFencerList = appelVisibleColumns ? fencers : byRanking(fencers);
    const roundLabel =
      appelRounds.length > 0
        ? `${pdfT('round_n', 'Tour {{n}}', { n: appelRounds.length + 1 })} — `
        : '';
    add(
      'appel',
      `${pdfT('appel_sheet', "Feuille d'appel")}${roundLabel ? ` — ${roundLabel.replace(/ — $/, '')}` : ''}`,
      generateAppelHTML(
        appelFencerList,
        appelCols,
        `${pdfT('appel_sheet', "Feuille d'appel")} — ${roundLabel}${competitionTitle}`,
        competitionTitle,
        logo,
        undefined
      )
    );
  }

  // Poules par tour : les feuilles d'un tour se suivent, sans saut de page forcé (une feuille
  // n'est jamais coupée) ; une entrée du sommaire par tour, « Tour N — Poules » dès deux tours
  const poolRoundList = (poolRounds ?? [pools]).filter(r => r.length > 0);
  const roundTagged = !!poolRounds && poolRoundList.length > 1;
  poolRoundList.forEach((round, i) => {
    const poolsLabel = pdfT('pools_file', 'Poules');
    const label = roundTagged
      ? `${pdfT('round_n', 'Tour {{n}}', { n: i + 1 })} — ${poolsLabel}`
      : poolsLabel;
    const sheets = round.map(pool => {
      const poolLabel = pdfT('pool_n', 'Poule {{n}}', { n: pool.number });
      return generatePoolHTML(
        pool,
        {
          title: `${roundTagged ? `${pdfT('round_n', 'Tour {{n}}', { n: i + 1 })} — ` : ''}${poolLabel} — ${competitionTitle}`,
          logoBase64: logo,
          competitionName: competitionTitle,
          signatures: poolSignatures?.[pool.id],
          ocrMarks: false,
          omitResultsList: true,
          announcedStart: poolStarts[pool.id] ?? null,
        },
        undefined
      );
    });
    add('pools', label, poolsRoundHTML(sheets, label));
  });

  if (overallRanking.length > 0) {
    const rankCols = isLaserSabre
      ? [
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
        ]
      : ['rank', 'lastName', 'firstName', 'club', 'victories', 'ratio', 'td', 'tr', 'index'];
    add(
      'ranking',
      pdfT('provisional_ranking', 'Classement provisoire'),
      generateRankingHTML(
        overallRanking,
        `${pdfT('provisional_ranking', 'Classement provisoire')} — ${competitionTitle}`,
        isLaserSabre,
        rankCols,
        logo,
        template,
        undefined,
        overallRankingOrigin
      )
    );
  }

  const rounds = [...new Set(tableauMatches.map(m => m.round))].sort((a, b) => b - a);
  for (const round of rounds) {
    const roundMatches = tableauMatches
      .filter(m => m.round === round && !m.isBye)
      .map(withRoundStart);
    if (roundMatches.length === 0) continue;
    add(
      'tableau',
      getTableauRoundName(round),
      generateTableauHTML(
        roundMatches,
        MAX_MATCHES_PER_PAGE_TABLEAU,
        `${getTableauRoundName(round)} — ${competitionTitle}`,
        logo,
        undefined,
        true,
        tableauSignatures,
        { epreuveTag }
      )
    );
  }

  for (const bracket of consolationBrackets) {
    const bRounds = [...new Set(bracket.matches.map(m => m.round))].sort((a, b) => b - a);
    for (const round of bRounds) {
      const roundMatches = bracket.matches.filter(m => m.round === round && !m.isBye);
      if (roundMatches.length === 0) continue;
      add(
        'consolation',
        `${bracket.name} — ${getTableauRoundName(round)}`,
        generateTableauHTML(
          roundMatches,
          MAX_MATCHES_PER_PAGE_TABLEAU,
          `${bracket.name} — ${getTableauRoundName(round)} — ${competitionTitle}`,
          logo,
          undefined,
          true,
          tableauSignatures,
          { epreuveTag }
        )
      );
    }
  }

  if (finalResults.length > 0) {
    add(
      'results',
      pdfT('final_ranking', 'Classement final'),
      generateResultsHTML(
        finalResults,
        `${pdfT('final_ranking', 'Classement final')} — ${competitionTitle}`,
        logo,
        undefined,
        finalResultsOrigin
      )
    );
  }

  return items;
}

/** Feuilles de poule d'un tour en un document : à la suite, jamais coupées */
function poolsRoundHTML(sheets: string[], title: string): string {
  const styles = [...new Set(sheets.map(extractStyleContent).filter(Boolean))].join('\n');
  const bodies = sheets
    .map(h => `<div class="book-pool">${extractBodyContent(h)}</div>`)
    .join('\n');
  return `<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>${escHtml(title)}</title><style>
${styles}
.book-pool { break-inside: avoid; page-break-inside: avoid; margin-bottom: 5mm; }
.book-pool .pool-sheet-header { padding: 1.5mm 4mm; }
.book-pool .pool-sheet-title h1 { font-size: 12pt; }
.book-pool .pool-sheet-title .subtitle { font-size: 10pt; margin-top: 0.5mm; }
.book-pool .gold-bar { margin-bottom: 2mm; }
.book-pool .score-grid { --mx: 6.5mm !important; margin-bottom: 1mm; }
.book-pool .pool-info-blank-tall { height: 6mm; }
.book-pool .score-grid tbody .mx { font-size: 9pt; }
.book-pool .score-grid thead tr th { padding: 1.5mm 1mm; }
.book-pool .score-grid tbody td { padding: 1mm; }
.book-pool .score-grid thead .stat-header { min-width: 8mm; }
.book-pool .score-grid .sig-cell, .book-pool .score-grid thead .sig-header { min-width: 22mm; }
.book-pool .doc-footer { margin-top: 1mm; padding-top: 1mm; }
</style></head><body>
${bodies}
</body></html>`;
}
