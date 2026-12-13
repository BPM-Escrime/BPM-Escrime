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
import { generatePoolHTML } from './poolPdf';
import { TableauMatchForPDF, generateTableauHTML, getTableauRoundName } from './tableauPdf';
import { generateRankingHTML } from './rankingPdf';
import { FinalResultForPDF, generateResultsHTML } from './resultsPdf';
import type { RankingOriginLine } from '../../domain/ranking/rankingOrigin';
import { generateAppelHTML } from './appelPdf';
import type { BookSectionKind } from './bookToc';
import type { BookItem } from './bookAssembly';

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
  } = data;

  const items: BookItem[] = [];
  const add = (kind: BookSectionKind, title: string, html: string) => {
    items.push({ kind, title, html });
  };

  const appelCols = appelVisibleColumns ?? [
    'ref',
    'lastName',
    'firstName',
    'birthDate',
    'club',
    'ranking',
    'status',
  ];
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

  // Poules par tour quand l'appelant les connaît : « Tour 2 — Poule 1 » dès deux tours joués
  const poolRoundList = (poolRounds ?? [pools]).filter(r => r.length > 0);
  const roundTagged = !!poolRounds && poolRoundList.length > 1;
  const poolEntries = poolRoundList.flatMap((round, i) =>
    round.map(pool => {
      const poolLabel = pdfT('pool_n', 'Poule {{n}}', { n: pool.number });
      return {
        pool,
        label: roundTagged
          ? `${pdfT('round_n', 'Tour {{n}}', { n: i + 1 })} — ${poolLabel}`
          : poolLabel,
      };
    })
  );
  for (const { pool, label } of poolEntries) {
    add(
      'pools',
      label,
      generatePoolHTML(
        pool,
        {
          title: `${label} — ${competitionTitle}`,
          logoBase64: logo,
          competitionName: competitionTitle,
          signatures: poolSignatures?.[pool.id],
          ocrMarks: false,
        },
        undefined
      )
    );
  }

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
    const roundMatches = tableauMatches.filter(m => m.round === round && !m.isBye);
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
