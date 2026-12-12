/**
 * BPM - Escrime - Couche domaine : export des résultats depuis le main (#1880, lot 3)
 * XML BPM - Escrime/FFE, FFF (Windows-1252), CSV du classement après poules, HTML et PDF.
 * Mêmes générateurs que l'écran ; le PDF passe par une fenêtre cachée (injectée).
 * Licensed under GPL-3.0
 */
import type { Competition } from '../../../shared/types';
import {
  exportRankingCSV,
  exportResultsXMLFFE,
  type TableauMatchForXML,
} from '../../../shared/utils/multiFormatExport';
import { encodeFFFWin1252, exportResultsToFFF } from '../../../shared/utils/fencerExport';
import { generateResultsHTML } from '../../../shared/utils/pdfExport/resultsPdf';
import { CommandError, type CommandContext } from './context';
import { effectiveSettings, resultsData } from './sport';
import { resolveOutputPath, writeOutputFile } from './files';

export type ResultsFormat = 'xml' | 'fff' | 'csv' | 'html' | 'pdf';

const EXTENSION: Record<ResultsFormat, string> = {
  xml: '.xml',
  fff: '.fff',
  csv: '.csv',
  html: '.html',
  pdf: '.pdf',
};

export interface ExportResultsOptions {
  format: ResultsFormat;
  /** Fichier de sortie : chemin absolu, extension du format */
  outputPath: string;
  overwrite?: boolean;
  /** Rendu PDF (fenêtre cachée du main) ; absent : PDF indisponible */
  renderPdf?: (html: string) => Promise<Buffer>;
  /** Logo des documents (paramètres du poste) */
  logo?: string | null;
}

/** XML BPM - Escrime/FFE des résultats, depuis l'état en base (export, publication GREG / FTP) */
export function resultsXml(
  data: ReturnType<typeof resultsData>,
  /** Score cible et heure de début des matchs de tableau, par identifiant en base (#1957) */
  meta: ReturnType<CommandContext['db']['getTableauMatchMeta']> = new Map()
): string {
  const competitionId = data.competition.id;
  const forXml = (m: (typeof data.tableauMatches)[number]): TableauMatchForXML => {
    // Score cible et heure de début enregistrés du match (#1957), sinon le score cible du tableau
    const row = meta.get(`${competitionId}-${m.id}`);
    const maxScore =
      row?.maxScore ?? effectiveSettings(data.competition as Competition).tableMaxScore;
    return {
      round: m.round,
      fencerA: m.fencerA ? { ref: m.fencerA.ref, id: m.fencerA.id } : null,
      fencerB: m.fencerB ? { ref: m.fencerB.ref, id: m.fencerB.id } : null,
      scoreA: m.scoreA,
      scoreB: m.scoreB,
      isBye: m.isBye,
      specialStatus: m.specialStatus ?? null,
      arena: m.arena ?? null,
      referee: m.referee ? { id: m.referee.id } : null,
      referees: m.referees?.map(r => ({ id: r.id })),
      ...(maxScore > 0 ? { maxScore } : {}),
      ...(row?.startTime ? { startTime: row.startTime } : {}),
    };
  };
  return exportResultsXMLFFE(
    data.competition as Competition,
    data.overallRanking,
    data.finalResults,
    data.pools,
    data.tableauMatches.map(forXml),
    data.entrants,
    data.referees,
    // Tableaux de classement : une suite chacun (docs/adr/0046)
    data.consolationBrackets.map(b => ({ ...b, matches: b.matches.map(forXml) }))
  );
}

export async function exportResults(
  ctx: CommandContext,
  competitionId: string,
  options: ExportResultsOptions
): Promise<{ path: string; format: ResultsFormat; bytes: number }> {
  const overwrite = !!options.overwrite;
  const target = resolveOutputPath(options.outputPath, EXTENSION[options.format], {
    overwrite,
    roots: ctx.allowedRoots?.(),
  });
  const data = resultsData(ctx, competitionId);
  const competition = data.competition as Competition;
  const needFinal =
    options.format === 'fff' || options.format === 'html' || options.format === 'pdf';
  if (needFinal && data.finalResults.length === 0) {
    throw new CommandError(
      'no_final_results',
      'Classement final indisponible : tableau non terminé'
    );
  }
  if (options.format === 'csv' && data.overallRanking.length === 0) {
    throw new CommandError('no_ranking', 'Classement après poules indisponible');
  }
  let content: string | Uint8Array;
  switch (options.format) {
    case 'xml':
      content = resultsXml(data, ctx.db.getTableauMatchMeta(competitionId));
      break;
    case 'fff':
      content = encodeFFFWin1252(exportResultsToFFF(competition, data.finalRanking));
      break;
    case 'csv':
      content = exportRankingCSV(data.overallRanking);
      break;
    case 'html':
    case 'pdf': {
      const html = generateResultsHTML(
        data.finalRanking,
        competition.title,
        options.logo ?? undefined
      );
      if (options.format === 'html') {
        content = html;
        break;
      }
      if (!options.renderPdf) throw new CommandError('pdf_unavailable', 'Rendu PDF indisponible');
      content = await options.renderPdf(html);
      break;
    }
  }
  await writeOutputFile(target, content, overwrite);
  return {
    path: target,
    format: options.format,
    bytes: typeof content === 'string' ? Buffer.byteLength(content) : content.byteLength,
  };
}
