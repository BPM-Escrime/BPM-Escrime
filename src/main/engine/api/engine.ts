/**
 * BPM - Escrime - Moteur du contrat d'API (#1981)
 * Implémentation de chaque opération du contrat, validation des entrées et forme d'erreur
 * unique (ApiError) : les adaptateurs IPC, MCP et (lot 3) WebSocket passent tous par ici.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import {
  contract,
  type Contract,
  type OperationName,
  type Output,
  type ParsedInput,
} from '../../../shared/api/contract';
import { isStationOperation } from '../../../shared/api/contractDef';
import { ApiError } from '../../../shared/api/client';
import { CommandError, type CommandContext } from '../commands/context';
import { lastScoreAuthors, SCORE_AUTHOR_EVENTS } from '../../../shared/domain/journal/scoreAuthors';
import { preparedPoolsApply } from '../../../shared/domain/pools/preparedPools';
import { buildBracket, generatePools, recordScore } from '../commands/sport';
import { separationFromKeys } from '../commands/poolSeparation';
import {
  assignPoolReferee,
  assignPoolReferees,
  assignTableauRoundReferees,
  setRefereeingSettings,
} from '../commands/refereeing';
import { checkInFencers } from '../commands/checkIn';
import { checkInByMemberCard, listCheckInCandidates } from '../commands/memberCardCheckIn';
import { reinstateFencer, withdrawFencer } from '../commands/withdrawal';
import { addPoolFencer } from '../commands/poolComposition';
import { closePoolRound } from '../commands/poolRound';
import { closeTableauStage } from '../commands/tableauStage';
import { competitionResultsXml } from '../commands/exportResults';
import { endPoolWaves, launchPoolWave } from '../commands/poolWaves';
import { getArenaPlan, saveArenaPlan } from '../commands/arenaPlan';
import { clearScore } from '../commands/scoreClear';
import { assignMatches } from '../commands/assignments';
import { refereeMatchesWithRoles, stateWithRoles } from '../commands/refereeAssignments';
import { adjustRanking, clearTableau, skipPools } from '../commands/ranking';
import {
  createTableauSkeleton,
  deleteTableauSkeleton,
  tableauSkeletonOf,
} from '../commands/tableauSkeleton';
import { splitOffGroup } from '../commands/splitOff';
import { splitCompetition } from '../commands/splitCompetition';
import { generateBarrage } from '../commands/barrage';
import { teamHandlers, teamsState } from '../commands/teams';
import { teamRelayHandlers } from '../commands/teamRelays';
import { teamCardHandlers } from '../commands/teamCards';
import { matchCardHandlers } from '../commands/matchCards';
import { stripHandlers } from '../commands/strips';
import { printHandlers } from '../commands/prints';
import { artisticHandlers, redactArtisticEvents } from '../commands/artistic';
import { rebuildCompetitionState } from '../commands/rebuild';
import {
  fencerDTO,
  registerFencers,
  setFencerRankings,
  unregisterFencers,
  updateFencerDetails,
} from '../commands/fencers';
import {
  addRefereeComment,
  refereeDTO,
  registerReferees,
  setRefereeAvailability,
  unregisterReferee,
  updateRefereeDetails,
} from '../commands/referees';
import {
  competitionDTO,
  createCompetition,
  deleteCompetition,
  updateCompetitionDetails,
  updateCompetitionSettings,
} from '../commands/competitionSetup';
import { configureDtView, getDtViewStatus } from '../commands/dtView';
import {
  configureArtisticJuryAccess,
  getArtisticJuryAccessStatus,
} from '../commands/artisticJuryAccess';
import { choreographyHandlers } from '../commands/choreography';
import { rulesProfileHandlers } from '../commands/rulesProfiles';
import { clubHandlers } from '../commands/club';
import { simulateClubSeason } from '../commands/clubSimulation';
import { clubStationHandlers, onClubSynced } from '../commands/clubStation';
import { eventDayRefereeHandlers } from '../commands/eventDayReferees';
import { onStationSettingsChanged, stationHandlers } from '../commands/station';
import { stationAccountHandlers } from '../commands/stationAccounts';
import { clientHandlers, onClientConnection } from '../commands/clientConnection';
import {
  applyFormulaTemplate,
  getCompetitionFormula,
  updateCompetitionFormula,
} from '../commands/competitionFormula';
import { remoteHandlers } from '../commands/remote';
import { remoteDisplayHandlers } from '../commands/remoteDisplay';
import {
  onRemoteActivity,
  onRemoteClients,
  remoteClientsHandlers,
} from '../commands/remoteClients';
import { onTrainingActivity, trainingHandlers } from '../commands/training';
import { devicesHandlers } from '../commands/devices';
import {
  applyFencerPhotos,
  dataFileHandlers,
  decodeFencersArchive,
  decodePhotosZip,
  importArchiveFencers,
} from '../commands/dataFiles';
import { devicesControlHandlers, onStripControlChanged } from '../commands/devicesControl';
import { dtCallHandlers, onDtCalls } from '../commands/dtCalls';
import { competitionStats } from '../commands/competitionStats';
import { resetPoolSignatures, signMatchSheet, signPoolSheet } from '../commands/signatures';
import { recordMatchEvents, replaceSimulatedMatchEvents } from '../commands/simulation';
import { excludeFromSeason, includeInSeason, resetSeason } from '../commands/season';
import { getCompetitionOrThrow } from '../commands/competitions';
import { readPools, readSession } from '../commands/sessionView';
import { competitionState } from '../commands/competitionState';
import { listCompetitionProgress } from '../commands/competitionProgress';
import { v4 as uuidv4 } from 'uuid';
import type { StoredJournalEvent } from '../../../database/repos/eventLogRepo';
import { onCompetitionEvent, publishCompetitionEvent } from './events';
import { logger, LogCategory, toError } from '../../../shared/services/logger';

/** Événement du journal tel que le contrat l'expose (sans l'épreuve, déjà connue) */
const publicEvent = ({ competitionId: _c, ...e }: StoredJournalEvent) => e;

/** Événements manquants joints au refus revision_conflict (borne : le client relit au-delà) */
const CONFLICT_EVENTS = 200;

type Handler<N extends OperationName> = Contract[N]['kind'] extends 'subscription'
  ? (ctx: CommandContext, input: ParsedInput<N>, emit: (event: Output<N>) => void) => () => void
  : (ctx: CommandContext, input: ParsedInput<N>) => Output<N> | Promise<Output<N>>;

export const handlers: { [N in OperationName]: Handler<N> } = {
  checkIn: (ctx, input) => checkInFencers(ctx, input),
  // docs/adr/0051 : carte de membre → licence → pointage, même transaction (runCommand)
  checkInByMemberCard: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    checkInByMemberCard(ctx, input),
  listCheckInCandidates: (ctx, input) => listCheckInCandidates(ctx, input),
  recordScore: (ctx, { competitionId, ...rest }) => recordScore(ctx, competitionId, rest),
  generatePools: (
    ctx,
    { competitionId, expectedRevision: _r, commandId: _c, separation, ...options }
  ) =>
    generatePools(ctx, competitionId, { ...options, separation: separationFromKeys(separation) }),
  addPoolFencer: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    addPoolFencer(ctx, input),
  closePoolRound: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    closePoolRound(ctx, input),
  generateTableau: (ctx, { competitionId, expectedRevision: _r, commandId: _c, ...options }) =>
    buildBracket(ctx, competitionId, options),
  launchPoolWave: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    launchPoolWave(ctx, input),
  endPoolWaves: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    endPoolWaves(ctx, input),
  clearScore: (ctx, { expectedRevision: _r, commandId: _c, ...input }) => clearScore(ctx, input),
  assignMatches: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    assignMatches(ctx, input),
  adjustRanking: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    adjustRanking(ctx, input),
  skipPools: (ctx, { expectedRevision: _r, commandId: _c, ...input }) => skipPools(ctx, input),
  createTableauSkeleton: (ctx, { competitionId }) => createTableauSkeleton(ctx, { competitionId }),
  deleteTableauSkeleton: (ctx, { competitionId }) => deleteTableauSkeleton(ctx, { competitionId }),
  clearTableau: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    clearTableau(ctx, input),
  splitOffGroup: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    splitOffGroup(ctx, input),
  // Scission de la formule en compétitions filles (docs/adr/0039)
  splitCompetition: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    splitCompetition(ctx, input),
  // Barrage des ex aequo à une barre (docs/adr/0049) : coupe désignée par les simulations
  generateBarrage: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    generateBarrage(ctx, input, [
      id => closePoolRound(ctx, { competitionId: id, dryRun: true }).barrage,
      id => buildBracket(ctx, id, { dryRun: true }).barrage,
      id => splitCompetition(ctx, { competitionId: id, dryRun: true }).barrage,
    ]),
  rebuildCompetitionState: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    rebuildCompetitionState(ctx, input),
  createCompetition: (ctx, { commandId: _c, ...input }) => createCompetition(ctx, input),
  updateCompetitionDetails: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    updateCompetitionDetails(ctx, input),
  saveArenaPlan: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    saveArenaPlan(ctx, input),
  updateCompetitionSettings: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    updateCompetitionSettings(ctx, input),
  // Formule d'une épreuve (docs/adr/0033)
  getCompetitionFormula: (ctx, input) => getCompetitionFormula(ctx, input),
  applyFormulaTemplate: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    applyFormulaTemplate(ctx, input),
  updateCompetitionFormula: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    updateCompetitionFormula(ctx, input),
  // Tableau arrêté à N tireurs (docs/adr/0037)
  closeTableauStage: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    closeTableauStage(ctx, input),
  deleteCompetition: (ctx, { commandId: _c, ...input }) => deleteCompetition(ctx, input),
  configureDtView: (ctx, { commandId: _c, ...input }) => configureDtView(ctx, input),
  getDtViewStatus: (ctx, input) => getDtViewStatus(ctx, input),
  configureArtisticJuryAccess: (ctx, { commandId: _c, ...input }) =>
    configureArtisticJuryAccess(ctx, input),
  getArtisticJuryAccessStatus: (ctx, input) => getArtisticJuryAccessStatus(ctx, input),
  includeInSeason: (ctx, { commandId: _c, ...input }) => includeInSeason(ctx, input),
  excludeFromSeason: (ctx, { commandId: _c, ...input }) => excludeFromSeason(ctx, input),
  resetSeason: (ctx, { commandId: _c, ...input }) => resetSeason(ctx, input),
  registerFencers: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    registerFencers(ctx, input),
  updateFencerDetails: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    updateFencerDetails(ctx, input),
  setFencerRankings: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    setFencerRankings(ctx, input),
  unregisterFencers: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    unregisterFencers(ctx, input),
  registerReferees: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    registerReferees(ctx, input),
  updateRefereeDetails: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    updateRefereeDetails(ctx, input),
  setRefereeAvailability: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    setRefereeAvailability(ctx, input),
  unregisterReferee: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    unregisterReferee(ctx, input),
  withdrawFencer: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    withdrawFencer(ctx, input),
  reinstateFencer: (ctx, { expectedRevision: _r, commandId: _c, ...input }) =>
    reinstateFencer(ctx, input),
  setRefereeingSettings: (ctx, { competitionId, expectedRevision: _r, ...patch }) =>
    setRefereeingSettings(ctx, competitionId, patch),
  assignReferees: (ctx, { competitionId, expectedRevision: _r, scope, round, ...options }) =>
    scope === 'tableauRound'
      ? assignTableauRoundReferees(ctx, competitionId, { ...options, round: round! })
      : assignPoolReferees(ctx, competitionId, options),
  assignReferee: (ctx, { competitionId, expectedRevision: _r, ...input }) =>
    assignPoolReferee(ctx, competitionId, input),
  listFencers: (ctx, { competitionId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return ctx.db
      .getFencersByCompetition(competitionId)
      .sort((x, y) => x.ref - y.ref)
      .map(fencerDTO);
  },
  getSeasonRanking: ctx => ({
    ranking: ctx.db.getSeasonRanking(),
    competitions: ctx.db.getSeasonCompetitions(),
  }),
  getArenaPlan: (ctx, { competitionId }) => getArenaPlan(ctx, competitionId),
  getCompetition: (ctx, { competitionId }) =>
    competitionDTO(getCompetitionOrThrow(ctx, competitionId)),
  listCompetitions: ctx => ctx.db.getAllCompetitions().map(competitionDTO),
  listCompetitionProgress: ctx => listCompetitionProgress(ctx),
  listReferees: (ctx, { competitionId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return ctx.db.getRefereesByCompetition(competitionId).map(refereeDTO);
  },
  listRefereeMatches: (ctx, { competitionId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    // Arbitres et rôles de chaque match (docs/adr/0084 §5)
    return refereeMatchesWithRoles(
      ctx,
      competitionId,
      ctx.db.getMatchesWithReferees(competitionId),
      readPools(ctx, competitionId)
    );
  },
  getMatchTimeline: (ctx, { matchId }) => ctx.db.getMatchTimeline(matchId),
  getCompetitionTimeline: (ctx, { competitionId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return ctx.db.getCompetitionTimeline(competitionId);
  },
  getPoolSignatures: (ctx, { poolId }) => ctx.db.getPoolSignatures(poolId),
  getTableauSignatures: (ctx, { matchIds }) => ctx.db.getDEMatchSignaturesByMatchIds(matchIds),
  listScoreAudit: (ctx, { competitionId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return ctx.db.getScoreAuditLogByCompetition(competitionId);
  },
  listScoreAuthors: (ctx, { competitionId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    const authors = lastScoreAuthors(
      ctx.db.eventLog.getByTypes(competitionId, SCORE_AUTHOR_EVENTS)
    );
    return Object.fromEntries(
      Object.entries(authors).map(([matchId, a]) => {
        // Poste client : auteur « compte@session » (wsAdapter) ; seul le nom du compte sort
        const account =
          a.source === 'station' && a.author
            ? ctx.station?.accounts?.get(a.author.split('@')[0])
            : null;
        return [matchId, { source: a.source, name: account?.login ?? null }];
      })
    );
  },
  // XML des résultats : même fichier que export_results et publishResults (docs/adr/0076)
  getResultsXml: (ctx, { competitionId, profile }) => ({
    content: competitionResultsXml(ctx, competitionId, { profile }),
  }),
  listRefereeComments: (ctx, { competitionId, refereeId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return ctx.db.getRefereeComments(competitionId, refereeId);
  },
  addRefereeComment: (ctx, input) => addRefereeComment(ctx, input),
  signPoolSheet: (ctx, input) => signPoolSheet(ctx, input),
  signMatchSheet: (ctx, input) => signMatchSheet(ctx, input),
  resetPoolSignatures: (ctx, { expectedRevision: _r, ...input }) => resetPoolSignatures(ctx, input),
  getCompetitionStats: (ctx, input) => competitionStats(ctx, input),
  // Remplissage automatique : données d'essai, rien au journal
  replaceSimulatedMatchEvents: (ctx, input) => replaceSimulatedMatchEvents(ctx, input),
  recordMatchEvents: (ctx, input) => recordMatchEvents(ctx, input),
  listFencerStats: (ctx, { competitionId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return ctx.db.getCompetitionFencerStats(competitionId);
  },
  getFencerStats: (ctx, { fencerId }) =>
    ctx.db.getFencer(fencerId) ? ctx.db.getFencerCompetitionStats(fencerId) : null,
  getFencerHistory: (ctx, { fencerId }) => ctx.db.getFencerHistory(fencerId),
  listRefereeStats: (ctx, { competitionId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return ctx.db.getRefereeStats(competitionId);
  },
  listMatchTimings: (ctx, { competitionId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return ctx.db.getMatchTimings(competitionId);
  },
  listRemoteEvents: (ctx, { competitionId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return ctx.db.getRemoteEvents(competitionId);
  },
  getMatchCards: (ctx, { matchId }) => ctx.db.getCards(matchId),
  getCardsByMatchIds: (ctx, { matchIds }) => ctx.db.getCardsByMatchIds(matchIds),
  getCompetitionEvents: (ctx, { competitionId, since, limit }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return {
      revision: ctx.db.eventLog.getRevision(competitionId),
      events: redactArtisticEvents(
        ctx,
        competitionId,
        ctx.db.eventLog.getSince(competitionId, since ?? 0, limit ?? 1000).map(publicEvent)
      ),
    };
  },
  getCompetitionState: (ctx, { competitionId }) => {
    const comp = getCompetitionOrThrow(ctx, competitionId);
    const session = readSession(ctx, competitionId);
    const raw = competitionState(session, comp, teamsState(ctx, comp));
    // Arbitres avec leur rôle, lus dans la table (docs/adr/0084 §5)
    const withRoles = raw && !comp.isTeamEvent ? stateWithRoles(ctx, competitionId, raw) : raw;
    // Tableau provisoire : cases et estimation recalculées, jamais écrites (docs/adr/0126)
    const skeleton = withRoles ? tableauSkeletonOf(ctx, comp, session) : null;
    const state = skeleton && withRoles ? { ...withRoles, tableauSkeleton: skeleton } : withRoles;
    return {
      revision: ctx.db.eventLog.getRevision(competitionId),
      sessionRevision: typeof session.revision === 'number' ? session.revision : 0,
      state,
      // Poules d'une préparation écrite en base par une version précédente (lecture seule) :
      // tour 1 seulement, jamais pour un tour suivant non tiré (poules du tour 1)
      preparedPools:
        state?.pools.length || !preparedPoolsApply(state) ? [] : readPools(ctx, competitionId),
    };
  },
  getMatchHistory: (ctx, { competitionId, matchId }) => {
    getCompetitionOrThrow(ctx, competitionId);
    return ctx.db.eventLog.getMatchHistory(competitionId, matchId).map(publicEvent);
  },
  onCompetitionEvents: (_ctx, { competitionId }, emit) =>
    onCompetitionEvent(e => {
      if (!competitionId || !e.competitionId || e.competitionId === competitionId) emit(e);
    }),
  // Mode Club (docs/adr/0022) : données du poste, sans journal
  ...clubHandlers,
  ...choreographyHandlers,
  simulateClubSeason,
  ...clubStationHandlers,
  onClubSynced,
  // Poste (docs/adr/0022) : réglages, salles, thèmes, journée, RGPD, agent ; sans journal
  ...stationHandlers,
  ...rulesProfileHandlers,
  ...stationAccountHandlers,
  ...clientHandlers,
  onClientConnection,
  onStationSettingsChanged,
  // Serveur distant (docs/adr/0022) : pilotage, thèmes, clients, avis ; sans journal
  ...remoteHandlers,
  ...remoteDisplayHandlers,
  ...remoteClientsHandlers,
  onRemoteActivity,
  onRemoteClients,
  // Appels du DT (docs/adr/0059) : registre en mémoire, relayé aux postes clients ; sans journal
  ...dtCallHandlers,
  onDtCalls,
  // Serveur d'entraînement (docs/adr/0022) : pilotage et avis ; sans journal
  ...trainingHandlers,
  onTrainingActivity,
  // Appareils de piste (docs/adr/0023) : salle, pilotes Cyrano et OPP2 ; sans journal
  ...devicesHandlers,
  // Fichiers de données (ADR-0021) : contenu base64, jamais de chemin ; sans journal
  ...dataFileHandlers,
  // Imports dans une épreuve : décodage (asynchrone) puis écriture par runCommand (ADR-0006)
  importFencersArchive: async (ctx, { competitionId, content }) => {
    getCompetitionOrThrow(ctx, competitionId);
    const fencers = await decodeFencersArchive(content);
    return runCommand(ctx, competitionId, {}, c => importArchiveFencers(c, competitionId, fencers))
      .result;
  },
  importFencerPhotos: async (ctx, { competitionId, content }) => {
    getCompetitionOrThrow(ctx, competitionId);
    const photos = await decodePhotosZip(content);
    return runCommand(ctx, competitionId, {}, c => applyFencerPhotos(c, competitionId, photos))
      .result;
  },
  ...devicesControlHandlers,
  // Épreuves par équipes : inscription, poules, relais, tableau (docs/adr/0024)
  ...teamHandlers,
  ...teamRelayHandlers,
  // Cartons des épreuves par équipes (docs/adr/0028)
  ...teamCardHandlers,
  ...matchCardHandlers,
  // Plan des pistes de l'épreuve (docs/adr/0015) ; journée : une runCommand par épreuve
  ...stripHandlers(runCommandAcross),
  // Arbitres de plusieurs épreuves d'une journée (docs/adr/0114)
  ...eventDayRefereeHandlers(runCommandAcross),
  onStripControlChanged,
  // Suivi des impressions (docs/adr/0064)
  ...printHandlers,
  // Escrime artistique (docs/adr/0088)
  ...artisticHandlers,
};

export const isOperation = (name: unknown): name is OperationName =>
  typeof name === 'string' && Object.prototype.hasOwnProperty.call(contract, name);

/** Message d'entrée invalide, identique pour tous les transports */
export function formatIssues(name: string, error: z.ZodError): string {
  const details = error.issues
    .slice(0, 5)
    .map(i => (i.path.length ? `${i.path.join('.')} : ${i.message}` : i.message))
    .join(' ; ');
  return `Entrée invalide pour « ${name} » — ${details}`;
}

/** Valide l'entrée d'une opération ; ApiError sinon */
export function parseInput<N extends OperationName>(name: N, raw: unknown): ParsedInput<N> {
  const parsed = contract[name].input.safeParse(raw ?? {});
  if (!parsed.success) throw new ApiError('invalid_input', formatIssues(name, parsed.error));
  return parsed.data as ParsedInput<N>;
}

/** Toute erreur → ApiError (code stable, message pour l'opérateur ou l'agent) */
export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  if (e instanceof CommandError) return new ApiError(e.code, e.message, e.data);
  logger.error(LogCategory.SYSTEM, '[api] erreur interne', toError(e));
  return new ApiError('internal', 'Erreur interne');
}

export function resolveOperation(name: unknown): OperationName {
  if (!isOperation(name))
    throw new ApiError('unknown_operation', `Opération inconnue : ${String(name)}`);
  return name;
}

/** Commande ou requête : validation puis exécution ; lève ApiError */
export async function invoke(ctx: CommandContext, name: unknown, raw: unknown): Promise<unknown> {
  const op = resolveOperation(name);
  if (contract[op].kind === 'subscription') {
    throw new ApiError('unknown_operation', `« ${op} » est un abonnement`);
  }
  const input = parseInput(op, raw);
  const handler = handlers[op] as (c: CommandContext, i: unknown) => unknown;
  // Fonctions du poste (docs/adr/0022) : pas de journal, ni transaction du journal
  const log =
    contract[op].kind === 'command' && !isStationOperation(contract[op])
      ? journalOf(ctx, input)
      : null;
  if (!log) {
    try {
      return await handler(ctx, input);
    } catch (e) {
      throw toApiError(e);
    }
  }
  return runJournaled(ctx, handler, input, log);
}

/** Commande d'épreuve journalisée : transaction, révision, diffusion aux abonnés */
function runJournaled(
  ctx: CommandContext,
  handler: (c: CommandContext, i: unknown) => unknown,
  input: unknown,
  log: { competitionId: string; expected?: number; commandId?: string }
): unknown {
  let run: CommandRun<unknown>;
  try {
    run = runCommand(
      ctx,
      log.competitionId,
      { expected: log.expected, commandId: log.commandId },
      commandCtx => handler(commandCtx, input)
    );
  } catch (e) {
    throw toApiError(e);
  }
  const { result, before, after } = run;
  if (after === before) return result;
  // Diffusion à tous les abonnés de l'épreuve (#1980)
  publishCompetitionEvent({
    type: 'journal:appended',
    competitionId: log.competitionId,
    revision: after,
  });
  return result && typeof result === 'object' && !Array.isArray(result)
    ? { ...result, revision: after }
    : result;
}

/**
 * Commande d'épreuve appelée de façon synchrone dans le main (serveur distant, appareils
 * de piste, #1980) : mêmes validation, transaction, journal et diffusion que `invoke`.
 */
export function invokeCommandSync<N extends OperationName>(
  ctx: CommandContext,
  name: N,
  raw: unknown
): Output<N> {
  if (contract[name].kind !== 'command') {
    throw new ApiError('unknown_operation', `« ${name} » n’est pas une commande`);
  }
  const input = parseInput(name, raw);
  const handler = handlers[name] as (c: CommandContext, i: unknown) => unknown;
  const log = journalOf(ctx, input);
  if (!log) throw new ApiError('internal', `« ${name} » : journal de l’épreuve indisponible`);
  return runJournaled(ctx, handler, input, log) as Output<N>;
}

/**
 * Toute commande appelée de façon synchrone dans le main (outils MCP composés, #2134) :
 * même chemin que `invoke` (validation, journal de l'épreuve ou fonction du poste), sans
 * promesse, pour s'insérer dans une transaction englobante. Commande asynchrone refusée.
 */
export function invokeSync<N extends OperationName>(
  ctx: CommandContext,
  name: N,
  raw: unknown
): Output<N> {
  if (contract[name].kind !== 'command') {
    throw new ApiError('unknown_operation', `« ${name} » n’est pas une commande`);
  }
  const input = parseInput(name, raw);
  const handler = handlers[name] as (c: CommandContext, i: unknown) => unknown;
  const log = isStationOperation(contract[name]) ? null : journalOf(ctx, input);
  if (log) return runJournaled(ctx, handler, input, log) as Output<N>;
  let result: unknown;
  try {
    result = handler(ctx, input);
  } catch (e) {
    throw toApiError(e);
  }
  if (result && typeof (result as { then?: unknown }).then === 'function') {
    (result as Promise<unknown>).catch(() => undefined);
    throw new ApiError('internal', `« ${name} » : commande asynchrone, appel synchrone impossible`);
  }
  return result as Output<N>;
}

/** Commande portant sur une épreuve dont le journal est disponible */
function journalOf(ctx: CommandContext, input: unknown) {
  const { competitionId, expectedRevision, commandId } = (input ?? {}) as {
    competitionId?: unknown;
    expectedRevision?: unknown;
    commandId?: unknown;
  };
  if (typeof competitionId !== 'string' || !ctx.db.eventLog) return null;
  return {
    competitionId,
    expected: typeof expectedRevision === 'number' ? expectedRevision : undefined,
    commandId: typeof commandId === 'string' ? commandId : undefined,
  };
}

export interface CommandRun<T> {
  result: T;
  /** Révision du journal avant et après la commande */
  before: number;
  after: number;
}

/**
 * Exécute une commande d'épreuve dans UNE transaction (docs/adr/0006) : lecture de la
 * révision, contrôle de `expectedRevision`, écritures (tables et journal), révision
 * finale. Une commande rejouée (même `commandId`, déjà au journal) est refusée par
 * `command_already_applied` sans rien réécrire (docs/adr/0007).
 * Aucune autre écriture ne peut s'intercaler entre le contrôle et l'ajout au
 * journal ; un refus ou une erreur annule tout. La commande doit être synchrone : un
 * `await` ferait valider la transaction avant ses écritures, elle est refusée.
 */
export function runCommand<T>(
  ctx: CommandContext,
  competitionId: string,
  options: { expected?: number; commandId?: string },
  fn: (commandCtx: CommandContext) => T
): CommandRun<T> {
  const body = (): CommandRun<T> => {
    // Idempotence (ADR-0007) : une commande rejouée (même commandId) n'écrit rien
    if (options.commandId && ctx.db.eventLog.hasCommand(competitionId, options.commandId)) {
      const revision = ctx.db.eventLog.getRevision(competitionId);
      throw new ApiError(
        'command_already_applied',
        `Commande ${options.commandId} déjà appliquée : rien de réécrit (révision ${revision})`,
        { revision, commandId: options.commandId }
      );
    }
    const before = checkRevision(ctx, competitionId, options.expected);
    // Identifiant de la commande : commun à ses événements (corrélation, ADR-0007)
    const result = fn({ ...ctx, commandId: options.commandId ?? uuidv4() });
    if (result && typeof (result as { then?: unknown }).then === 'function') {
      // Rejet éventuel de la promesse ignoré : la commande est refusée de toute façon
      (result as unknown as Promise<unknown>).catch(() => undefined);
      throw new ApiError(
        'internal',
        'Commande asynchrone : interdite dans la transaction du journal (ADR-0006)'
      );
    }
    return { result, before, after: ctx.db.eventLog.getRevision(competitionId) };
  };
  // Contexte sans transaction (tests sans base) : même enchaînement, sans atomicité
  return typeof ctx.db.transaction === 'function' ? ctx.db.transaction(body) : body();
}

/**
 * Même commande sur plusieurs épreuves (journée, docs/adr/0015) : une `runCommand` par épreuve,
 * toutes dans UNE transaction englobante (un refus ou une erreur sur une épreuve annule les
 * autres), sous un `commandId` commun. Idempotence : si une des épreuves porte déjà ce
 * `commandId`, `command_already_applied` et rien n'est réécrit. `journal:appended` part
 * pour chaque journal qui avance, après validation, comme pour `invoke`.
 */
export function runCommandAcross<T>(
  ctx: CommandContext,
  competitionIds: readonly string[],
  options: { commandId?: string },
  fn: (commandCtx: CommandContext, competitionId: string) => T
): { commandId: string; results: Array<{ competitionId: string; result: T }> } {
  const commandId = options.commandId ?? uuidv4();
  const body = () => {
    const done = competitionIds.find(id => ctx.db.eventLog.hasCommand(id, commandId));
    if (done) {
      throw new ApiError(
        'command_already_applied',
        `Commande ${commandId} déjà appliquée (épreuve ${done}) : rien de réécrit`,
        { commandId }
      );
    }
    return competitionIds.map(id => ({
      competitionId: id,
      run: runCommand(ctx, id, { commandId }, c => fn(c, id)),
    }));
  };
  const runs = typeof ctx.db.transaction === 'function' ? ctx.db.transaction(body) : body();
  for (const { competitionId, run } of runs) {
    if (run.after !== run.before) {
      publishCompetitionEvent({ type: 'journal:appended', competitionId, revision: run.after });
    }
  }
  return {
    commandId,
    results: runs.map(r => ({ competitionId: r.competitionId, result: r.run.result })),
  };
}

/** Révision attendue périmée : refus explicite, avec les événements manquants. */
function checkRevision(ctx: CommandContext, competitionId: string, expected?: number): number {
  const current = ctx.db.eventLog.getRevision(competitionId);
  if (expected === undefined || expected === current) return current;
  const missing =
    expected < current
      ? redactArtisticEvents(
          ctx,
          competitionId,
          ctx.db.eventLog.getSince(competitionId, expected, CONFLICT_EVENTS).map(publicEvent)
        )
      : [];
  throw new ApiError(
    'revision_conflict',
    `Révision attendue ${expected}, actuelle ${current} : relire le journal (getCompetitionEvents) puis renvoyer`,
    { revision: current, missing }
  );
}

/** Abonnement : validation puis inscription ; retourne la fonction de désabonnement */
export function subscribe(
  ctx: CommandContext,
  name: unknown,
  raw: unknown,
  emit: (event: unknown) => void
): () => void {
  const op = resolveOperation(name);
  if (contract[op].kind !== 'subscription') {
    throw new ApiError('unknown_operation', `« ${op} » n'est pas un abonnement`);
  }
  const input = parseInput(op, raw);
  return (handlers[op] as (c: CommandContext, i: unknown, e: (v: unknown) => void) => () => void)(
    ctx,
    input,
    emit
  );
}
