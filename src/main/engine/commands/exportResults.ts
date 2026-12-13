/**
 * BPM - Escrime - Couche domaine : export des résultats depuis le main (#1880, lot 3)
 * XML BPM - Escrime/FFE, FFF (Windows-1252), CSV du classement après poules, HTML et PDF.
 * Mêmes générateurs que l'écran ; le PDF passe par une fenêtre cachée (injectée).
 * Licensed under GPL-3.0
 */
import { FencerStatus, type Competition, type Fencer } from '../../../shared/types';
import type { TeamsStateDTO } from '../../../shared/api/contractTeams';
import {
  exportRankingCSV,
  exportResultsXMLFFE,
  exportTeamResultsXMLFFE,
  type TableauMatchForXML,
  type TeamXmlMatch,
} from '../../../shared/utils/multiFormatExport';
import type { TeamResultForFFF } from '../../../shared/utils/fencerExport';
import { teamsState } from './teams';
import { fencersWithoutSplit } from '../../../shared/domain/formula/splitPlan';
import { encodeFFFWin1252, exportResultsToFFF } from '../../../shared/utils/fencerExport';
import { generateResultsHTML } from '../../../shared/utils/pdfExport/resultsPdf';
import { CommandError, type CommandContext } from './context';
import { effectiveSettings, isLaser, resultsData } from './sport';
import { rankingOrigin } from '../../../shared/domain/ranking/rankingOrigin';
import { formulaOf } from '../../../shared/domain/formula/formulaV2';
import { resolveOutputPath, writeOutputFile } from './files';
import { competitionState } from './competitionState';
import { progressInputOf } from './competitionProgress';
import { readSession } from './sessionView';
import { competitionProgressOf } from '../../../shared/domain/progress/competitionProgress';
import { formulaEndOf, isLastPhaseSettled } from '../../../shared/domain/dayTimeline/dayTimeline';
import { resolveCompetitionSettings } from '../../../shared/utils/customFormulaSettings';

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
    // Liste d'appel : sans les tireurs passés dans une branche (ADR-0039, #2719)
    fencersWithoutSplit(data.fencers, data.splitHistory),
    data.referees,
    // Tableaux de classement : une suite chacun (docs/adr/0046)
    data.consolationBrackets.map(b => ({ ...b, matches: b.matches.map(forXml) }))
  );
}

/** Rencontre de l'état au format du XML : case toujours posée au tableau (comme l'écran) */
const teamXmlMatch = (m: TeamsStateDTO['tableauMatches'][number]): TeamXmlMatch => ({
  ...m,
  round: m.round ?? 0,
  position: m.position ?? 0,
});

/**
 * XML d'une épreuve par équipes (#2719) depuis l'état du moteur (getCompetitionState.teams) :
 * `<Equipes>` et leurs tireurs, `<Arbitres>`, phases du tableau (docs/adr/0046). Même générateur
 * que la vue des équipes. Classement final du moteur (docs/adr/0044), puis les équipes sans rang
 * (inscription, poules en cours) : toutes les inscrites partent, comme les tireurs en individuel.
 */
export function teamResultsXml(ctx: CommandContext, competition: Competition): string {
  const state = teamsState(ctx, competition);
  if (!state) throw new CommandError('unsupported_format', 'Épreuve individuelle');
  const fencerById = new Map<string, Fencer>(
    ctx.db.getFencersByCompetition(competition.id).map((f: Fencer) => [f.id, f])
  );
  const rankOf = new Map(state.finalRanking.rows.map(r => [r.teamId, r.rank]));
  const results: TeamResultForFFF[] = state.teams.map(team => ({
    id: team.id,
    rank: rankOf.get(team.id) ?? null,
    name: team.name,
    club: team.club,
    // Titulaires puis remplaçants, dans l'ordre de l'équipe (comme la vue des équipes)
    fencers: [...team.fencers]
      .sort((a, b) => Number(a.isReserve) - Number(b.isReserve) || a.teamOrder - b.teamOrder)
      .map(tf => fencerById.get(tf.fencerId))
      .filter((f): f is Fencer => !!f),
  }));
  return exportTeamResultsXMLFFE(
    competition,
    results,
    ctx.db.getRefereesByCompetition(competition.id),
    // Phases : tableau tiré seulement ; avant, rien à publier (inscription, poules)
    state.tableauMatches.length === 0
      ? undefined
      : {
          placement: state.tableauPlacement,
          seeds: state.tableauSeeds,
          matches: state.tableauMatches.map(teamXmlMatch),
          classificationTables: (state.classificationTables ?? []).map(c => ({
            ...c,
            matches: c.matches.map(teamXmlMatch),
          })),
        }
  );
}

/**
 * Formule sans suite (ni tableau, ni quête, ni scission) dont le dernier tour de poules est
 * entièrement réglé : le classement final est celui des poules, comme à l'écran (même règle que
 * l'onglet Salle, ADR-0067 §4, amendement du 2026-12-13)
 */
function poolsOnlyFormulaDone(ctx: CommandContext, competition: Competition): boolean {
  const state = competitionState(
    readSession(ctx, competition.id),
    competition,
    teamsState(ctx, competition)
  );
  return isLastPhaseSettled(
    competitionProgressOf(progressInputOf(state)),
    formulaEndOf(resolveCompetitionSettings(competition.weapon, competition.settings))
  );
}

/** XML des résultats de l'épreuve (export, GREG, FTP) : individuel ou par équipes (#2719) */
export function competitionResultsXml(ctx: CommandContext, competitionId: string): string {
  const data = resultsData(ctx, competitionId);
  const competition = data.competition as Competition;
  if (competition.isTeamEvent) return teamResultsXml(ctx, competition);
  return resultsXml(data, ctx.db.getTableauMatchMeta(competitionId));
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
  // Classement final : tableau terminé, ou dernier tour de poules réglé d'une formule sans tableau
  if (needFinal && data.finalResults.length === 0 && !poolsOnlyFormulaDone(ctx, competition)) {
    throw new CommandError(
      'no_final_results',
      'Classement final indisponible : tableau ou dernier tour de poules non terminé'
    );
  }
  if (options.format === 'csv' && data.overallRanking.length === 0) {
    throw new CommandError('no_ranking', 'Classement après poules indisponible');
  }
  let content: string | Uint8Array;
  switch (options.format) {
    case 'xml':
      content = competitionResultsXml(ctx, competitionId);
      break;
    case 'fff':
      content = encodeFFFWin1252(exportResultsToFFF(competition, data.finalRanking));
      break;
    case 'csv':
      content = exportRankingCSV(data.overallRanking);
      break;
    case 'html':
    case 'pdf': {
      // Origine du classement tirée de la formule (#2740), comme à l'écran
      const origin = rankingOrigin({
        formula: formulaOf(competition),
        isLaserSabre: isLaser(competition),
        hasExcluded: data.finalRanking.some(r => r.fencer.status === FencerStatus.EXCLUDED),
      });
      const html = generateResultsHTML(
        data.finalRanking,
        competition.title,
        options.logo ?? undefined,
        undefined,
        origin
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
