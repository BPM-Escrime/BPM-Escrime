/**
 * BPM - Escrime - Couche domaine : export des résultats depuis le main (#1880, lot 3)
 * XML BPM - Escrime/FFE, FFF (Windows-1252), CSV du classement après poules, HTML et PDF.
 * Mêmes générateurs que l'écran ; le PDF passe par une fenêtre cachée (injectée).
 * Licensed under GPL-3.0
 */
import {
  Category,
  FencerStatus,
  Gender,
  type Competition,
  type Fencer,
  type Pool,
} from '../../../shared/types';
import type { TeamsStateDTO } from '../../../shared/api/contractTeams';
import {
  exportRankingCSV,
  exportResultsXMLFFE,
  exportTeamResultsXMLFFE,
  type TableauMatchForXML,
  type TeamXmlMatch,
  type XmlExportOptions,
} from '../../../shared/utils/multiFormatExport';
import type { TeamResultForFFF } from '../../../shared/utils/fencerExport';
import { teamsState } from './teams';
import { fencersWithoutSplit } from '../../../shared/domain/formula/splitPlan';
import {
  encodeFFFWin1252,
  exportFilteredResultsToFFF,
  exportResultsToFFF,
  hasFFFResults,
} from '../../../shared/utils/fencerExport';
import { generateResultsHTML } from '../../../shared/utils/pdfExport/resultsHtml';
import {
  fullCompetitionBookItems,
  fullCompetitionBookTitle,
} from '../../../shared/utils/pdfExport/fullCompetitionBook';
import {
  assembleBookHTML,
  bookPartsForCount,
  type BookAssembly,
} from '../../../shared/utils/pdfExport/bookAssembly';
import { bookCoverLines } from '../../../shared/utils/pdfExport/bookCover';
import type { TableauMatchForPDF } from '../../../shared/utils/pdfExport/tableauHtml';
import { poolRankingOrigin } from '../../../shared/domain/ranking/rankingOrigin';
import { epreuveTagOf } from '../../../shared/utils/epreuveTag';
import { countPdfPages } from '../../pdfPages';
import { CommandError, type CommandContext } from './context';
import { effectiveSettings, isLaser, resultsData, sessionPools } from './sport';
import { rankingOrigin } from '../../../shared/domain/ranking/rankingOrigin';
import {
  entryOf,
  formulaOf,
  rankingFiltersOf,
  readableFormulaOf,
} from '../../../shared/domain/formula/formulaV2';
import {
  RANKING_FILTER_KEYS,
  allowedRankingFilterKeys,
  filterRanking,
  subjectOfFencer,
  type RankingFilter,
  type RankingFilterKey,
} from '../../../shared/domain/ranking/rankingFilters';
import { DEFAULT_TEAM_LEVELS, levelLabel } from '../../../shared/domain/fencers/teamEntry';
import { categoryLabel, genderLabel } from '../../../shared/utils/categoryLabel';
import { resolveOutputPath, writeOutputFile } from './files';
import { readJournal } from './eventLog';
import { isArtisticJournal } from '../../../shared/domain/artistic/artisticCompetition';
import { competitionState } from './competitionState';
import { progressInputOf } from './competitionProgress';
import { readSession } from './sessionView';
import { readAnnouncedSchedule } from './dayPlan';
import { competitionProgressOf } from '../../../shared/domain/progress/competitionProgress';
import {
  formulaEndOf,
  isPoolsOnlyFormulaDone,
} from '../../../shared/domain/progress/competitionEnd';
import { resolveCompetitionSettings } from '../../../shared/domain/formula/customFormulaSettings';

/**
 * book : dossier complet en PDF (appel, poules, classements, tableaux), comme l'écran ; xml :
 * profil `ffe`, xml-fie : profil `fie`, valide contre le schéma FIE 3.3 (docs/adr/0076)
 */
export type ResultsFormat = 'xml' | 'xml-fie' | 'fff' | 'csv' | 'html' | 'pdf' | 'book';

const EXTENSION: Record<ResultsFormat, string> = {
  xml: '.xml',
  'xml-fie': '.xml',
  fff: '.fff',
  csv: '.csv',
  html: '.html',
  pdf: '.pdf',
  book: '.pdf',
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
  /**
   * Classement dérivé filtré (docs/adr/0043, F4d, amendée le 2026-12-13) : html, pdf et fff ;
   * critères de `rankingFilters` de la formule, plus le sexe d'une épreuve mixte
   */
  rankingFilter?: RankingFilter;
}

/** Libellés français des critères (documents du moteur, comme les replis de pdfT) */
const FR_LABELS: Record<string, string> = {
  'genders.male': 'Masculin',
  'genders.female': 'Féminin',
  'genders.mixed': 'Mixte',
  'categories.U9': 'M9',
  'categories.U11': 'M11',
  'categories.U13': 'M13',
  'categories.U15': 'M15',
  'categories.U17': 'M17',
  'categories.U20': 'M20',
  'categories.U23': 'M23',
  'categories.senior': 'Seniors',
  'categories.V35': '+35',
  'categories.V1': 'Vétérans 1',
  'categories.V2': 'Vétérans 2',
  'categories.V3': 'Vétérans 3',
  'categories.V4': 'Vétérans 4',
  beginner: 'Débutants',
  intermediate: 'Intermédiaires',
  expert: 'Experts',
};
const fr = (key: string) => FR_LABELS[key] ?? key;

const filterUnavailable = (message: string) =>
  new CommandError('ranking_filter_unavailable', message);

/** Critères admis à l'export : mêmes que l'écran (ADR-0043 F4d, #2734) */
function allowedFilterKeys(competition: Competition): Set<RankingFilterKey> {
  return new Set(
    allowedRankingFilterKeys(
      rankingFiltersOf(readableFormulaOf(competition.settings)),
      competition.gender
    )
  );
}

/** Critères retenus : vérifiés contre la formule et les valeurs admises, sinon erreur */
function checkedFilter(competition: Competition, filter: RankingFilter): RankingFilter {
  const unknownKey = Object.keys(filter).find(
    k => !(RANKING_FILTER_KEYS as readonly string[]).includes(k)
  );
  if (unknownKey) throw filterUnavailable(`Critère inconnu : ${unknownKey}`);
  if (filter.handicap !== undefined && typeof filter.handicap !== 'boolean')
    throw filterUnavailable('HANDI : vrai ou faux');
  const allowed = allowedFilterKeys(competition);
  const used: RankingFilterKey[] = [];
  if (filter.category !== undefined) used.push('category');
  if (filter.gender !== undefined) used.push('gender');
  if (filter.level !== undefined) used.push('level');
  if (filter.handicap) used.push('handicap');
  const refused = used.filter(k => !allowed.has(k));
  if (refused.length > 0)
    throw filterUnavailable(
      `Critère non proposé pour cette épreuve : ${refused.join(', ')} (formule : rankingFilters)`
    );
  if (
    filter.category !== undefined &&
    !(Object.values(Category) as string[]).includes(filter.category)
  )
    throw filterUnavailable(`Catégorie inconnue : ${filter.category}`);
  if (filter.gender !== undefined && !(Object.values(Gender) as string[]).includes(filter.gender))
    throw filterUnavailable(`Sexe inconnu : ${filter.gender} (M, F ou X)`);
  if (
    filter.level !== undefined &&
    !(typeof filter.level === 'number' && Number.isInteger(filter.level) && filter.level > 0)
  )
    throw filterUnavailable(`Niveau invalide : ${String(filter.level)}`);
  return {
    ...(filter.category !== undefined ? { category: filter.category } : {}),
    ...(filter.gender !== undefined ? { gender: filter.gender } : {}),
    ...(filter.level !== undefined ? { level: filter.level } : {}),
    ...(filter.handicap ? { handicap: true } : {}),
  };
}

/** Critères retenus en clair, ex. « Féminin · M11 » (titre du HTML / PDF, comme l'écran) */
function filterSuffix(competition: Competition, filter: RankingFilter): string {
  const entry = entryOf(readableFormulaOf(competition.settings));
  const levels = entry.kind === 'team' ? entry.levels : DEFAULT_TEAM_LEVELS;
  return [
    filter.category !== undefined ? categoryLabel(filter.category, fr) : '',
    filter.gender !== undefined ? genderLabel(filter.gender, fr) : '',
    typeof filter.level === 'number'
      ? levelLabel(filter.level, levels, fr) || String(filter.level)
      : '',
    filter.handicap ? 'HANDI' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** XML BPM - Escrime/FFE des résultats, depuis l'état en base (export, publication GREG / FTP) */
export function resultsXml(
  data: ReturnType<typeof resultsData>,
  /** Score cible et heure de début des matchs de tableau, par identifiant en base (#1957) */
  meta: ReturnType<CommandContext['db']['getTableauMatchMeta']> = new Map(),
  /** Profil du XML (docs/adr/0076) ; absent : `ffe` */
  options?: XmlExportOptions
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
      // Rôles enregistrés (docs/adr/0084 §8)
      ...(m.refereeRoles ? { refereeRoles: m.refereeRoles } : {}),
      ...(maxScore > 0 ? { maxScore } : {}),
      ...(row?.startTime ? { startTime: row.startTime } : {}),
    };
  };
  return exportResultsXMLFFE(
    data.competition as Competition,
    data.overallRanking,
    data.finalResults,
    data.pools,
    // Tableau en cours, sinon tableau arrêté clos (ADR-0076 décision 6)
    data.xmlTableauMatches.map(forXml),
    // Liste d'appel : sans les tireurs passés dans une branche (ADR-0039, #2719)
    fencersWithoutSplit(data.fencers, data.splitHistory),
    data.referees,
    // Tableaux de classement : une suite chacun (docs/adr/0046)
    data.consolationBrackets.map(b => ({ ...b, matches: b.matches.map(forXml) })),
    // Tous les tours de poules : tours clos avant le tour courant (#1957)
    {
      ...options,
      previousPoolRounds: data.poolHistory,
      stageEntrantIds: data.stageEntrantIds,
    }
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
export function teamResultsXml(
  ctx: CommandContext,
  competition: Competition,
  /** Profil du XML (docs/adr/0076) ; absent : `ffe` */
  options?: XmlExportOptions
): string {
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
        },
    options
  );
}

/**
 * Formule sans suite (ni tableau, ni quête, ni scission) terminée : le classement final est celui
 * des poules, comme à l'écran. Règle complète (phase relue « finie » comprise, docs/adr/0073),
 * la même que l'onglet Salle (ADR-0067 §4)
 */
function poolsOnlyFormulaDone(ctx: CommandContext, competition: Competition): boolean {
  const state = competitionState(
    readSession(ctx, competition.id),
    competition,
    teamsState(ctx, competition)
  );
  return isPoolsOnlyFormulaDone(
    competitionProgressOf(progressInputOf(state)),
    formulaEndOf(resolveCompetitionSettings(competition.weapon, competition.settings))
  );
}

/**
 * Dossier complet de l'épreuve (format book) : mêmes sections et générateurs que « PDF complet
 * avec signatures » de l'écran (fullCompetitionBookItems), relus depuis l'état du moteur.
 * Poules rangées par tour (« Tour N — Poule M » dès deux tours), feuille d'appel du tour courant
 * seulement s'il est tiré, classement final seulement s'il est acquis. Toujours complet : pas de
 * filtre (docs/adr/0043, F4d), pas d'impression enregistrée (docs/adr/0064, l'agent n'imprime pas).
 */
async function competitionBookPdf(
  ctx: CommandContext,
  data: ReturnType<typeof resultsData>,
  options: ExportResultsOptions,
  finalAvailable: boolean
): Promise<Buffer> {
  const competition = data.competition as Competition;
  if (competition.isTeamEvent)
    throw new CommandError(
      'unsupported_format',
      'Dossier complet des épreuves par équipes : depuis l’écran (Équipes)'
    );
  const render = options.renderPdf;
  if (!render) throw new CommandError('pdf_unavailable', 'Rendu PDF indisponible');
  const session = readSession(ctx, competition.id);
  // Poules lues avec leurs arbitres (table, docs/adr/0084)
  const history = data.poolHistory.filter(r => Array.isArray(r) && r.length > 0);
  const closedIds = new Set(history.flat().map(p => p.id));
  // Tour courant : ses poules, sauf celles déjà rangées dans l'historique (dernier tour clos)
  const current = data.pools.filter(p => !closedIds.has(p.id));
  const poolRounds: Pool[][] = current.length > 0 ? [...history, current] : history;
  const appelHistory = Array.isArray(session.appelHistory)
    ? (session.appelHistory as Fencer[][])
    : [];
  const signatures: Record<string, Record<string, string>> = {};
  for (const pool of poolRounds.flat()) {
    const rows = ctx.db.getPoolSignatures(pool.id);
    if (rows.length > 0)
      signatures[pool.id] = Object.fromEntries(rows.map(r => [r.fencerId, r.signatureData]));
  }
  const tableauMatches = data.tableauMatches as unknown as TableauMatchForPDF[];
  const brackets = data.consolationBrackets.map(b => ({
    id: b.id,
    name: b.name,
    matches: b.matches as unknown as TableauMatchForPDF[],
  }));
  const allMatches = [...tableauMatches, ...brackets.flatMap(b => b.matches)];
  const tableauSignatures: Record<string, { A?: string; B?: string }> = {};
  const matchIds = allMatches.map(m => m.id).filter(Boolean);
  if (matchIds.length > 0) {
    for (const row of ctx.db.getDEMatchSignaturesByMatchIds(matchIds)) {
      const match = allMatches.find(m => m.id === row.matchId);
      const slot =
        match?.fencerA?.id === row.fencerId
          ? 'A'
          : match?.fencerB?.id === row.fencerId
            ? 'B'
            : null;
      if (slot) (tableauSignatures[row.matchId] ??= {})[slot] = row.signatureData;
    }
  }
  const laser = isLaser(competition);
  const formula = formulaOf(competition);
  const ranking = data.finalRanking;
  const logo = options.logo ?? undefined;
  const items = fullCompetitionBookItems(
    {
      // Feuille d'appel du tour courant : avant le premier tour, ou tour courant tiré
      fencers:
        appelHistory.length === 0 || current.length > 0
          ? fencersWithoutSplit(data.fencers, data.splitHistory)
          : [],
      appelHistory,
      pools: [],
      poolRounds,
      overallRanking: data.overallRanking,
      overallRankingOrigin: poolRankingOrigin({ formula, isLaserSabre: laser }),
      tableauMatches,
      consolationBrackets: brackets,
      finalResults: finalAvailable ? ranking : [],
      finalResultsOrigin: rankingOrigin({
        formula,
        isLaserSabre: laser,
        hasExcluded: ranking.some(r => r.fencer.status === FencerStatus.EXCLUDED),
      }),
      competitionTitle: competition.title,
      epreuveTag: epreuveTagOf(competition.category, competition.gender),
      isLaserSabre: laser,
      poolSignatures: signatures,
      tableauSignatures,
      // Heure annoncée (docs/adr/0079 §9, #2813) : même lecture que l'écran et le réseau
      announcedSchedule: readAnnouncedSchedule(ctx.db, competition.id),
      announcedPools: sessionPools(session),
    },
    logo
  );
  if (items.length === 0)
    throw new CommandError('no_ranking', 'Dossier vide : ni tireur, ni poule, ni classement');
  // Sommaire numéroté (#1325) : chaque partie comptée par un rendu, avec les styles du dossier
  // entier (mêmes pages qu'une fois assemblée), page de garde comprise (sommaire long)
  const book: BookAssembly = {
    chosen: items,
    competitionTitle: competition.title,
    bookTitle: fullCompetitionBookTitle(competition.title),
    logo,
    // Date, lieu, organisateur et horaires de l'épreuve sous le titre
    cover: bookCoverLines(competition),
  };
  const parts = bookPartsForCount(book);
  const pageCounts: number[] = [];
  for (const html of parts.sections) pageCounts.push(countPdfPages(await render(html)));
  const counted = pageCounts.every(n => n > 0);
  const frontPages = counted ? countPdfPages(await render(parts.front)) : 0;
  return render(
    assembleBookHTML({
      ...book,
      pageCounts: counted ? pageCounts : undefined,
      frontPages: frontPages || undefined,
    })
  );
}

/**
 * Refuse une épreuve artistique (docs/adr/0128 § 1, § 2) : aucun format sportif ni fédéral ne
 * sait porter sa note, le fichier partirait sans résultat
 */
export function assertSportResults(ctx: CommandContext, competitionId: string): void {
  if (!isArtisticJournal(readJournal(ctx, competitionId))) return;
  throw new CommandError(
    'unsupported_format',
    'Épreuve artistique : aucun format sportif ni fédéral ne porte ses notes. Fichiers CSV, XLSX et JSON : getArtisticResultsFile ; feuilles : getArtisticReport'
  );
}

/**
 * XML des résultats de l'épreuve (export, GREG, FTP) : individuel ou par équipes (#2719). Profil
 * absent : `ffe`, celui de la publication GREG / FTP (docs/adr/0076)
 */
export function competitionResultsXml(
  ctx: CommandContext,
  competitionId: string,
  options?: XmlExportOptions
): string {
  assertSportResults(ctx, competitionId);
  const data = resultsData(ctx, competitionId);
  const competition = data.competition as Competition;
  if (competition.isTeamEvent) return teamResultsXml(ctx, competition, options);
  return resultsXml(data, ctx.db.getTableauMatchMeta(competitionId), options);
}

export async function exportResults(
  ctx: CommandContext,
  competitionId: string,
  options: ExportResultsOptions
): Promise<{ path: string; format: ResultsFormat; bytes: number }> {
  assertSportResults(ctx, competitionId);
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
  // Classement dérivé filtré (docs/adr/0043, F4d, amendée le 2026-12-13) : html, pdf, fff
  const requested = options.rankingFilter;
  let filter: RankingFilter | undefined;
  // Critère posé : toute clé valuée, sauf HANDI à faux (aucun filtre)
  const posed =
    !!requested &&
    Object.entries(requested).some(
      ([k, v]) => v !== undefined && !(k === 'handicap' && v === false)
    );
  if (posed) {
    if (!needFinal)
      throw filterUnavailable(
        `Filtre du classement refusé pour le format ${options.format} (html, pdf, fff)`
      );
    filter = checkedFilter(competition, requested!);
  }
  let ranking = data.finalRanking;
  if (filter) {
    // Valeurs à jour du tireur (catégorie, sexe, niveau, HANDI), comme l'écran
    const live = new Map(data.fencers.map(f => [f.id, f]));
    ranking = filterRanking(
      data.finalRanking,
      r => subjectOfFencer(live.get(r.fencer.id) ?? r.fencer),
      filter
    );
    if (!hasFFFResults(ranking)) throw filterUnavailable('Aucun classé pour ce filtre');
  }
  if (options.format === 'csv' && data.overallRanking.length === 0) {
    throw new CommandError('no_ranking', 'Classement après poules indisponible');
  }
  let content: string | Uint8Array;
  switch (options.format) {
    case 'book':
      content = await competitionBookPdf(
        ctx,
        data,
        options,
        data.finalResults.length > 0 || poolsOnlyFormulaDone(ctx, competition)
      );
      break;
    case 'xml':
      content = competitionResultsXml(ctx, competitionId);
      break;
    case 'xml-fie':
      // Profil FIE 3.3 (docs/adr/0076), sans filtre du classement, comme xml
      content = competitionResultsXml(ctx, competitionId, { profile: 'fie' });
      break;
    case 'fff':
      // Filtré : même construction que l'écran (docs/adr/0043, F4d, #2734)
      content = encodeFFFWin1252(
        filter
          ? exportFilteredResultsToFFF(competition, ranking, filter)
          : exportResultsToFFF(competition, ranking)
      );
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
        hasExcluded: ranking.some(r => r.fencer.status === FencerStatus.EXCLUDED),
      });
      const suffix = filter ? filterSuffix(competition, filter) : '';
      const html = generateResultsHTML(
        ranking,
        suffix ? `${competition.title} — ${suffix}` : competition.title,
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
