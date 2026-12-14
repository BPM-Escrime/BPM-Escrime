/**
 * BPM - Escrime - Couche domaine : orchestration sportive (#1880, lot 3)
 * Poules, arbitres de poule, scores, tableau, export des résultats, dans le main.
 * Mêmes fonctions pures que l'écran (poolOrchestration, tableauCalculations) ; l'état de
 * session est réécrit puis l'écran ouvert le relit (competition:event « session:changed »).
 *
 * Formats pris en charge : épreuve individuelle, un tour de poules, tableau simple
 * (avec ou sans petite finale). Équipes, rapières, tours multiples et « toutes les
 * places » restent pilotés à l'écran (erreur explicite), sauf pour la saisie des scores
 * (recordScore, #1980) : tours multiples, rapières et « toutes les places » y sont admis ;
 * seules les épreuves par équipes (modèle de relais distinct) restent refusées. Tableaux
 * séparés après les poules : un tableau par groupe (docs/adr/0024, groupTableaux.ts).
 * Licensed under GPL-3.0
 */
import { overallRankingOf } from './overallRanking';
import { recordMatchDurationHistorySafely } from './matchDurations';
import { v4 as uuidv4 } from 'uuid';
import {
  FencerStatus,
  MatchStatus,
  Weapon,
  type Competition,
  type Fencer,
  type Pool,
  type PoolRanking,
  type TiesAtBar,
} from '../../../shared/types';
import {
  applyScoreToPool,
  buildMatchScores,
  buildPools,
  validatePoolScore,
  type PoolSpecialStatus,
} from '../../../shared/utils/poolOrchestration';
import { allowsVictoryTieBreak } from '../../../shared/utils/tieBreak';
import { planWithdrawal, WITHDRAWAL_STATUS } from '../../../shared/domain/fencers/withdrawal';
import { isWithdrawn } from '../../../shared/domain/fencers/fencerStatus';
import { entryRankValue } from '../../../shared/domain/fencers/entryRank';
import { isTieAtScoreLimit } from '../../../shared/domain/match/matchEndValidation';
import {
  getActiveFormula,
  resolveCompetitionSettings,
} from '../../../shared/utils/customFormulaSettings';
import { getDefaultMaxScores } from '../../../shared/utils/defaultMaxScores';
import {
  planTableau,
  calculateFinalResults,
  isTableauDone,
  placeBarrageWinners,
  syncConsolationBrackets,
  buildCombinedResults,
  allPlacesDone,
} from '../../../shared/domain/tableau/tableauCalculations';
import {
  deriveFirstRound,
  isBracketComplete,
  propagateWinners,
  resetTableauMatch,
  resolveTableauWinner,
  type ConsolationBracket,
  type TableauMatch,
} from '../../../shared/domain/tableau/tableauTypes';
import type { RapieresSession } from '../../../shared/domain/rapieres/rapieres.types';
import { rapieresLevelNumber } from '../../../shared/domain/rapieres/rapieresEntry';
import { rankingOfDrawnTableau, tableauCut } from '../../../shared/domain/ranking/tableauRanking';
import type { TiedAtBar } from '../../../shared/domain/ranking/advancement';
import { assertTies } from './ties';
import { composedReferees, writePoolReferees } from './poolReferees';
import {
  allTableauMatches,
  filterSplitGroup,
  prefixBrackets,
  prefixTableau,
} from '../../../shared/domain/ranking/splitGroups';
import { CommandError, type CommandContext } from './context';
import { scoreAudit } from './scoreAudit';
import {
  appliedBarragePatch,
  assertBarrage,
  barrageOrderFor,
  openBarrageDropPatch,
  simulatedTiedAtBar,
  withdrawnFencerOf,
} from './barrage';
import { assertCompositionFollowsBarrage, tableauBarrage } from './barrage';
import { tableauCutPhase, recordBarrageScore, barrageMatchItems } from './barrage';
import { getCompetitionOrThrow } from './competitions';
import {
  allTableauxDone,
  assertTableauGroup,
  cloneSlot,
  slotOfGroup,
  slotOfMatch,
  slotPatch,
  splitCriteria,
  tableauSlots,
  type TableauSlot,
} from './groupTableaux';
import { EVENT, recordEvents } from './eventLog';
import { resolveSetting } from './settings';
import { bracketMatchView, fencerRef, readSession, summarizePool } from './sessionView';
import { individualTableauCodes } from './matchCodes';
import { areAllPoolsComplete, isPoolComplete } from '../../../shared/domain/pools/poolCompletion';
import { clearActiveWave, pushActiveWave } from './wavesRemote';
import { isPoolRoundFinished, poolWavesOf } from '../../../shared/domain/pools/waves';
import {
  phaseSettings,
  isWavesRound,
  stripsPerPoolOfRound,
  poolBoutOrderOfRound,
  poolDistributionOfRound,
  tableauQualificationOf,
  tableauPlacesUpToOf,
} from '../../../shared/domain/formula/formulaV2';
import {
  drawKind,
  entryOrderOfComposition,
  tableauDrawSetup,
  withManualDraw,
} from './tableauDrawSetup';
import type { TableauDrawState } from '../../../shared/domain/tableau/tableauDraw';
import type { ManualDrawBlock } from '../../../shared/domain/tableau/tableauManualDraw';
import { legacyRapieresRead } from '../../../shared/domain/formula/rapieresFormula';
import {
  plateDone,
  syncPlate,
  takesFirstRoundLosers,
  type PlateTableau,
} from '../../../shared/domain/tableau/plate';
import { plateInput, type PlateInput } from './plate';
import { stoppedTableauOf } from '../../../shared/domain/formula/formulaSteps';
import { drawnEntryRanking, isEntryTableau } from '../../../shared/domain/formula/directEntries';
import {
  closedStagesOf,
  currentTableauPhase,
  readDrawSession,
  sessionPoolOrder,
  sessionTableauEntries,
} from './directEntries';
import {
  seedRankingForNextRound,
  tableauStagesOf,
} from '../../../shared/domain/tableau/tableauStage';
import type { PoolSeparation } from '../../../shared/domain/pools/poolDraw';
import { drawPoolStrips, isSplitPool } from '../../../shared/domain/pools/splitPool';
import type { PoolPreparation } from '../../../shared/api/events';
import { launchPreparation, poolPrepParamsOf } from './poolSeparation';
import {
  composePools,
  type PoolCompositionInput,
} from '../../../shared/domain/pools/poolComposition';
import {
  composeTableau,
  tableauComposition,
  type TableauMatchInput,
} from '../../../shared/domain/tableau/tableauComposition';

/** Numéros de phase de l'état de session (useCompetitionSession.PHASE_NUMBERS) */
export const PHASE = {
  checkin: 0,
  poolprep: 1,
  pools: 2,
  ranking: 3,
  quest: 4,
  tableau: 5,
  results: 6,
} as const;
const PHASE_LABEL: Record<number, string> = {
  0: 'checkin',
  1: 'poolprep',
  2: 'pools',
  3: 'ranking',
  5: 'tableau',
  6: 'results',
};

export const isLaser = (c: Competition) => c.weapon === Weapon.LASER;

/** Tour de poules en cours (1 = 1er) d'après l'état de session */
export const sessionRound = (session: Record<string, unknown>): number =>
  Math.max(1, Number(session.currentPoolRound ?? 1) || 1);

/**
 * Réglages effectifs, comme l'écran (useCompetitionCore) : formule personnalisée prioritaire,
 * scores max par défaut selon arme et catégorie (Sabre Laser : 25 / 25, #2208). 0 = illimité.
 */
export function effectiveSettings(comp: Competition, round = 1) {
  const eff = resolveCompetitionSettings(comp.weapon, comp.settings);
  const defaults = getDefaultMaxScores(comp.weapon, comp.category);
  // Formule enregistrée : score max du tour `round` (ADR-0036), sinon réglage commun
  const formula = comp.settings?.formula;
  const roundPool = formula?.phases.some(p => p.kind === 'pool')
    ? phaseSettings(formula, { kind: 'pool', round: round - 1 })
    : undefined;
  return {
    poolMaxScore: roundPool?.maxScore ?? eff?.defaultPoolMaxScore ?? defaults.pool,
    tableMaxScore: eff?.defaultTableMaxScore ?? defaults.table,
    poolRounds: eff?.poolRounds ?? 1,
    hasDirectElimination: eff?.hasDirectElimination ?? true,
    thirdPlaceMatch: eff?.thirdPlaceMatch ?? false,
    poolWinnersOnly: eff?.poolWinnersOnly ?? false,
    playAllPositions: comp.settings?.playAllPositions ?? false,
  };
}

/**
 * Formats non pilotables hors écran : erreur explicite. Seules restent refusées les épreuves par
 * équipes (commandes d'équipe, ADR-0024) ; les formules à plusieurs tours (ADR-0042) et le tour en
 * vagues des rapières (ADR-0043, F4e) sont pilotés par le moteur.
 */
export function assertSupported(comp: Competition): void {
  if (comp.isTeamEvent) {
    throw new CommandError('unsupported_format', 'Épreuve par équipes : à piloter à l’écran');
  }
}

/**
 * Formats admis pour la saisie d'un score (#1980, ADR-0005) : tous sauf les épreuves par
 * équipes, dont les matchs sont des relais portés par leur propre modèle (teamArena).
 */
export function assertScoreSupported(comp: Competition): void {
  if (comp.isTeamEvent) {
    throw new CommandError(
      'unsupported_format',
      'Épreuve par équipes : scores par l’arène d’équipe ou l’écran'
    );
  }
}

/** Écrit l'état de session (fusion) et prévient l'écran, qui le relit */
export function writeSession(
  ctx: CommandContext,
  competitionId: string,
  patch: Record<string, unknown>
): void {
  const current = readSession(ctx, competitionId);
  const next: Record<string, unknown> = { ...current, ...patch };
  const phase = typeof next.currentPhase === 'number' ? next.currentPhase : PHASE.checkin;
  next.currentPhase = phase;
  // Révision : une sauvegarde de l'écran faite sur un état antérieur est refusée (#1880)
  next.revision = (typeof current.revision === 'number' ? current.revision : 0) + 1;
  next.uiState = {
    ...((current.uiState as Record<string, unknown>) ?? {}),
    currentPhase: PHASE_LABEL[phase] ?? 'checkin',
    currentPoolRound: Number(next.currentPoolRound ?? 1),
    pools: Array.isArray(next.pools) ? next.pools.length : 0,
  };
  ctx.db.saveSessionState(competitionId, next);
}

export const emitSession = (ctx: CommandContext, competitionId: string) =>
  ctx.emitChange?.({ scope: 'session', competitionIds: [competitionId] });

/**
 * Équipes d'une épreuve enregistrée en mode spécial rapières : leur niveau n'est que dans l'état
 * de session (`rapieres.teams`, avant la migration 54), lu en alias du niveau du tireur
 * (docs/adr/0043, F4e) pour le tirage « par niveau ».
 */
function withLegacyTeamLevels(fencers: Fencer[], session: Record<string, unknown>): Fencer[] {
  const teams = (session.rapieres as Partial<RapieresSession> | undefined)?.teams;
  if (!teams) return fencers;
  return fencers.map(f =>
    f.level === undefined && teams[f.id]
      ? { ...f, level: rapieresLevelNumber(teams[f.id].level) }
      : f
  );
}

export const sessionPools = (session: Record<string, unknown>): Pool[] =>
  Array.isArray(session.pools) ? (session.pools as Pool[]) : [];
export const sessionTableau = (session: Record<string, unknown>): TableauMatch[] =>
  Array.isArray(session.tableauMatches) ? (session.tableauMatches as TableauMatch[]) : [];
export const sessionConsolation = (session: Record<string, unknown>): ConsolationBracket[] =>
  Array.isArray(session.consolationBrackets)
    ? (session.consolationBrackets as ConsolationBracket[])
    : [];
export const sessionPoolHistory = (session: Record<string, unknown>): Pool[][] =>
  Array.isArray(session.poolHistory) ? (session.poolHistory as Pool[][]) : [];

// ─── Poules ──────────────────────────────────────────────────────────────────

export interface GeneratePoolsOptions {
  poolCount?: number;
  minPerPool?: number;
  maxPerPool?: number;
  /** Remplacer des poules dont des matchs sont déjà joués (destructif) */
  replace?: boolean;
  dryRun?: boolean;
  /** Critères de séparation ordonnés, comme la préparation des poules de l'écran */
  separation?: PoolSeparation[];
  /**
   * Composition retenue par le DT à la préparation (écran, docs/adr/0017) : pas de tirage,
   * poules et ordre des matchs tels quels. Admise pour tous les formats individuels, tour
   * courant compris (tours multiples, rapières).
   */
  composition?: PoolCompositionInput[];
  /** Ordre d'entrée de l'écran, figé au premier tirage (ADR-0048 amendée le 2026-12-11) */
  entryOrder?: string[];
  /** Réglages de la préparation qui ont produit `composition` (docs/adr/0066) */
  preparation?: PoolPreparation;
}

/**
 * Tirage des poules sur les tireurs pointés, comme « Générer les poules » de l'écran,
 * puis poules lancées (phase Poules). Pistes : poule n sur la piste n (salle / journée).
 */
export function generatePools(
  ctx: CommandContext,
  competitionId: string,
  options: GeneratePoolsOptions = {}
) {
  const comp = getCompetitionOrThrow(ctx, competitionId);
  const { session, frozen } = readDrawSession(ctx, competitionId, 'pools', options.entryOrder);
  // Épreuve par équipes : la commande d'équipe tire les poules (docs/adr/0024)
  if (comp.isTeamEvent) {
    throw new CommandError(
      'unsupported_format',
      'Épreuve par équipes : poules d’équipes par generateTeamPools'
    );
  }
  if (options.composition) assertScoreSupported(comp);
  else assertSupported(comp);
  const existing = sessionPools(session);
  const played = existing.some(p => p.matches?.some(m => m.status === MatchStatus.FINISHED));
  if (played && !options.replace) {
    throw new CommandError(
      'pools_have_scores',
      'Des matchs de poule sont déjà joués : relancer avec replace=true pour les effacer'
    );
  }
  if (allTableauMatches(session).length > 0 && !options.replace) {
    throw new CommandError('bracket_exists', 'Le tableau est déjà construit : replace=true requis');
  }
  const round = Math.max(1, Number(session.currentPoolRound ?? 1) || 1);
  const poolHistory = sessionPoolHistory(session);
  // Tour suivant (ADR-0042) : tailles du tour lues dans la formule, comme l'écran (ADR-0036)
  const roundPool =
    round > 1 && comp.settings?.formula?.phases.some(p => p.kind === 'pool')
      ? phaseSettings(comp.settings.formula, { kind: 'pool', round: round - 1 })
      : undefined;
  const min =
    options.minPerPool ??
    (round > 1 ? (roundPool?.sizeMin ?? comp.settings?.poolSizeMin) : undefined) ??
    5;
  const max =
    options.maxPerPool ??
    (round > 1 ? (roundPool?.sizeMax ?? comp.settings?.poolSizeMax) : undefined) ??
    7;
  let pools: Pool[];
  let fencers: Fencer[];
  // Arbitres prévus à la préparation (docs/adr/0053) : composition seulement
  let refereeWrites: ReturnType<typeof composedReferees> | null = null;
  const all = ctx.db.getFencersByCompetition(competitionId);
  if (options.composition) {
    const composed = composePools(options.composition, new Map(all.map(f => [f.id, f])), {
      poolMaxScore: effectiveSettings(comp, round).poolMaxScore,
      round,
      now: new Date(),
    });
    if (!composed.ok) {
      throw new CommandError(
        'invalid_composition',
        `Composition refusée : ${composed.code} (${composed.detail})`
      );
    }
    pools = composed.pools;
    fencers = pools.flatMap(p => p.fencers);
    refereeWrites = composedReferees(ctx, comp, options.composition, pools);
    pools = refereeWrites.pools;
  } else {
    fencers = all.filter(f => f.status === FencerStatus.CHECKED_IN);
    // Tour suivant : répartition par le classement du tour précédent, ou par le rang d'entrée au
    // tableau après un tableau arrêté (Q5, ADR-0037) ; mêmes fonctions que l'écran (ADR-0042)
    const seed =
      round > 1 && poolHistory.length > 0
        ? seedRankingForNextRound({
            formula: comp.settings?.formula,
            history: poolHistory,
            stages: tableauStagesOf(session.stageHistory),
            isLaserSabre: isLaser(comp),
          })
        : null;
    // Entrées directes en tête (ADR-0048), sinon classement du tour précédent, sinon ordre
    // d'entrée figé : ex aequo et non classés tirés au sort (o.68.1), comme l'écran
    fencers = sessionPoolOrder(comp, session, round, fencers, all, seed);
    if (min > max) throw new CommandError('invalid_pool_size', 'minPerPool > maxPerPool');
    // Tour en vagues : poules de 2 tireurs au moins (docs/adr/0043) ; sinon 3
    const wavesRound = isWavesRound(comp.settings, round);
    if (
      options.poolCount !== undefined &&
      options.poolCount > Math.floor(fencers.length / (wavesRound ? 2 : 3))
    ) {
      throw new CommandError(
        'invalid_pool_count',
        'Trop de poules pour le nombre de tireurs pointés'
      );
    }
    try {
      pools = buildPools(withLegacyTeamLevels(fencers, session), {
        poolMaxScore: effectiveSettings(comp, round).poolMaxScore,
        round,
        poolCount: options.poolCount,
        minPerPool: min,
        maxPerPool: max,
        // Ordre des matchs du tour tiré (formule), comme l'écran (ADR-0042)
        boutOrder: poolBoutOrderOfRound(comp.settings, round),
        // Répartition du tour (formule) : par niveau pour l'entrée en équipes (docs/adr/0043)
        distribution: poolDistributionOfRound(comp.settings, round),
        separation: options.separation,
        newId: uuidv4,
      });
    } catch (e) {
      throw new CommandError('not_enough_fencers', (e as Error).message);
    }
    const strips = resolveSetting(ctx, 'stripCount', { competitionId });
    // Poule dédoublée (docs/adr/0074 §1) : N pistes consécutives par poule, poule après poule
    pools = drawPoolStrips(
      pools,
      wavesRound ? 1 : stripsPerPoolOfRound(comp.settings, round),
      strips
    );
  }
  if (isWavesRound(comp.settings, round) && pools.some(isSplitPool)) {
    throw new CommandError(
      'invalid_composition',
      'Composition refusée : une poule en vagues reste sur une piste (docs/adr/0074)'
    );
  }
  // Réglages enregistrés avec les poules (docs/adr/0066)
  const preparation = launchPreparation(options, comp.settings, round, { min, max, pools });
  // Tours multiples (#1051) : classement du tour tiré, puis éliminés des tours précédents
  const overallRanking = overallRankingOf(comp, pools, poolHistory);
  const summary = {
    dryRun: !!options.dryRun,
    round,
    fencerCount: fencers.length,
    poolCount: pools.length,
    pools: pools.map(p => ({
      number: p.number,
      strip: p.strip ?? null,
      ...(isSplitPool(p) ? { strips: [...p.strips!] } : {}),
      fencers: p.fencers.map(f => ({ ...fencerRef(f)!, ranking: f.ranking ?? null })),
      matchCount: p.matches.length,
    })),
    refereeConflicts: refereeWrites?.conflicts ?? [],
  };
  if (options.dryRun) return summary;

  ctx.db.transaction(() => {
    const phases = ctx.db.getPhasesByCompetition(competitionId);
    const phase =
      phases.find(p => p.type === 'pool') ?? ctx.db.createPhase(competitionId, 'pool', 1, 'Poules');
    ctx.db.clearPoolsForPhase(phase.id);
    for (const pool of pools) {
      ctx.db.createPool(phase.id, pool.number, pool.id);
      pool.fencers.forEach((f, pos) => ctx.db.addFencerToPool(pool.id, f.id, pos));
      for (const m of pool.matches) {
        ctx.db.createMatch(
          {
            id: m.id,
            number: m.number,
            fencerA: m.fencerA,
            fencerB: m.fencerB,
            maxScore: m.maxScore,
            ...(m.strip !== undefined ? { strip: m.strip } : {}),
          },
          pool.id
        );
      }
      if (pool.strip) ctx.db.updatePool(pool);
      // Même écriture que assignReferee sur une poule (docs/adr/0053)
      const planned = refereeWrites?.byPool.get(pool.id);
      if (planned) writePoolReferees(ctx, pool.id, planned.refereeIds, planned.changes);
    }
    // Vagues du tour remises à zéro par un nouveau tirage (docs/adr/0043) ; ancienne clé des
    // rapières (épreuve enregistrée avant F4a) remise à zéro aussi tant qu'elle existe (alias de `waves`)
    const rapieres = session.rapieres as Record<string, unknown> | undefined;
    writeSession(ctx, competitionId, {
      currentPhase: PHASE.pools,
      currentPoolRound: round,
      // Ordre d'entrée figé au premier tirage (ADR-0048), lu par le tirage ci-dessus
      ...frozen,
      pools,
      poolHistory,
      overallRanking,
      ...(isWavesRound(comp.settings, round) || session.waves
        ? { waves: { launched: 0, ended: false } }
        : {}),
      ...(rapieres && ('launchedWave' in rapieres || 'wavesEnded' in rapieres)
        ? { rapieres: { ...rapieres, launchedWave: 0, wavesEnded: false } }
        : {}),
      tableauMatches: [],
      finalResults: [],
      consolationBrackets: [],
      groupTableaux: {},
      // Tirage effacé avec le tableau (docs/adr/0045), consolante aussi (docs/adr/0078)
      tableauDraw: undefined,
      plate: undefined,
      skipPoolPhase: false,
      poolsLaunched: true,
      // Barrage ouvert devenu inutile effacé (docs/adr/0049, amendée le 2026-11-30)
      ...openBarrageDropPatch(session, withdrawnFencerOf(ctx, competitionId)),
      // Composition de l'écran : bornes de taille choisies à la préparation conservées
      poolPrepParams: poolPrepParamsOf(session, options, preparation, { min, max, pools }),
      // Préparation figée du tour (docs/adr/0066) ; absente : réglages inconnus
      poolPreparation: preparation,
    });
    recordEvents(ctx, competitionId, [
      {
        type: EVENT.poolsGenerated,
        payload: {
          round,
          pools: pools.map(p => ({
            poolId: p.id,
            number: p.number,
            strip: p.strip ?? null,
            // Poule dédoublée (docs/adr/0074 §3) : champ facultatif ; absent = [strip]
            ...(isSplitPool(p) ? { strips: [...p.strips!] } : {}),
            fencerIds: p.fencers.map(f => f.id),
            matches: p.matches.map(m => ({
              matchId: m.id,
              fencerAId: m.fencerA!.id,
              fencerBId: m.fencerB!.id,
            })),
          })),
          ...(preparation ? { preparation } : {}),
        },
      },
    ]);
  });
  emitSession(ctx, competitionId);
  // Tablettes : vagues remises à zéro par le tirage (docs/adr/0043)
  if (isWavesRound(comp.settings, round))
    pushActiveWave(ctx, competitionId, readSession(ctx, competitionId));
  else if (session.waves) clearActiveWave(ctx, competitionId);
  return summary;
}

// ─── Matchs ──────────────────────────────────────────────────────────────────

export interface MatchListItem {
  matchId: string;
  kind: 'pool' | 'bracket' | 'barrage';
  poolNumber: number | null;
  round: number | null;
  fencerA: ReturnType<typeof fencerRef>;
  fencerB: ReturnType<typeof fencerRef>;
  scoreA: number | null;
  scoreB: number | null;
  state: 'pending' | 'ready' | 'done';
  strip: number | null;
  /** Tableau de classement (« toutes les places ») : nom ; null pour le tableau principal */
  bracket?: string | null;
  /** Code court du match de tableau (#2476) : F, D1, Q3, CD1, 128M1… */
  code?: string;
}

const scoreNum = (s: unknown): number | null =>
  s == null ? null : typeof s === 'number' ? s : ((s as { value?: number | null }).value ?? null);

/** Matchs de poule et de tableau, avec leur identifiant pour record_score */
export function listMatches(
  ctx: CommandContext,
  competitionId: string,
  filter: { poolNumber?: number; state?: 'pending' | 'ready' | 'done' } = {}
): MatchListItem[] {
  const comp = getCompetitionOrThrow(ctx, competitionId);
  const session = readSession(ctx, competitionId);
  const out: MatchListItem[] = [];
  for (const pool of sessionPools(session)) {
    if (filter.poolNumber !== undefined && pool.number !== filter.poolNumber) continue;
    for (const m of pool.matches ?? []) {
      out.push({
        matchId: m.id,
        kind: 'pool',
        poolNumber: pool.number,
        round: null,
        fencerA: fencerRef(m.fencerA),
        fencerB: fencerRef(m.fencerB),
        scoreA: scoreNum(m.scoreA),
        scoreB: scoreNum(m.scoreB),
        state: m.status === MatchStatus.FINISHED ? 'done' : 'ready',
        strip: pool.strip ?? null,
      });
    }
  }
  if (filter.poolNumber === undefined) {
    out.push(...barrageMatchItems(session)); // Barrage des ex aequo (docs/adr/0049)
    // Tableau unique ou tableaux des groupes (docs/adr/0024)
    const slots = tableauSlots(comp, session);
    const codes = individualTableauCodes(comp, session);
    for (const m of slots.flatMap(s => s.matches)) {
      if (m.isBye) continue;
      const v = bracketMatchView(m);
      out.push({
        matchId: m.id,
        kind: 'bracket',
        poolNumber: null,
        round: m.round,
        fencerA: v.fencerA,
        fencerB: v.fencerB,
        scoreA: v.scoreA,
        scoreB: v.scoreB,
        state: v.state,
        strip: v.strip,
        bracket: null,
        ...(codes.has(m.id) ? { code: codes.get(m.id) } : {}),
      });
    }
    for (const b of slots.flatMap(s => s.brackets)) {
      for (const m of b.matches) {
        if (m.isBye) continue;
        const v = bracketMatchView(m);
        out.push({
          matchId: m.id,
          kind: 'bracket',
          poolNumber: null,
          round: m.round,
          fencerA: v.fencerA,
          fencerB: v.fencerB,
          scoreA: v.scoreA,
          scoreB: v.scoreB,
          state: v.state,
          strip: v.strip,
          bracket: b.name,
          ...(codes.has(m.id) ? { code: codes.get(m.id) } : {}),
        });
      }
    }
  }
  return out.filter(m => !filter.state || m.state === filter.state);
}

export interface RecordScoreInput {
  matchId: string;
  scoreA: number;
  scoreB: number;
  /** Vainqueur imposé (égalité tranchée par V, abandon, forfait, exclusion) */
  winner?: 'A' | 'B';
  /** Statut du perdant */
  specialStatus?: PoolSpecialStatus;
  /** Exclusion sur carton noir (motif black_card, docs/adr/0016) */
  blackCard?: boolean;
  /**
   * Correction d'un score de poule après le tirage du tableau (#1996, docs/adr/0017) : motif
   * inscrit au journal des scores ; `rebuildTableau` retire le tableau, à refaire sur le
   * classement corrigé (sinon il est gardé tel quel)
   */
  correction?: { reason: string; rebuildTableau?: boolean };
  /** Égalité : tireur prioritaire (minute supplémentaire) */
  priority?: 'A' | 'B';
  /** Simulation : contrôles et résultat (classement, vainqueur) sans rien écrire */
  dryRun?: boolean;
}

/** Saisie d'un score, mêmes validations que l'écran ; poules et tableau */
export function recordScore(ctx: CommandContext, competitionId: string, input: RecordScoreInput) {
  const comp = getCompetitionOrThrow(ctx, competitionId);
  const session = readSession(ctx, competitionId);
  // Épreuve par équipes : le relais a sa commande (docs/adr/0024)
  if (comp.isTeamEvent) {
    throw new CommandError(
      'unsupported_format',
      'Épreuve par équipes : score d’un relais par recordRelayScore'
    );
  }
  const pools = sessionPools(session);
  const poolIndex = pools.findIndex(p => p.matches?.some(m => m.id === input.matchId));
  if (poolIndex >= 0) return recordPoolScore(ctx, comp, session, pools, poolIndex, input);
  const barrage = recordBarrageScore(ctx, comp, session, input); // docs/adr/0049
  if (barrage) return barrage;
  // Le match désigne son tableau : unique, ou celui de son groupe (docs/adr/0024)
  const slot = slotOfMatch(comp, session, input.matchId);
  if (slot) {
    // Tableau arrêté à N (ADR-0037) : seuls les tours où il reste plus de N tireurs se jouent
    const stopped = comp.settings?.formula
      ? stoppedTableauOf(comp.settings.formula, closedStagesOf(session))
      : null;
    const round = slot.matches.find(m => m.id === input.matchId)?.round;
    if (stopped?.stopAt && round !== undefined && round <= stopped.stopAt) {
      throw new CommandError(
        'tableau_round_after_stop',
        `Tableau arrêté à ${stopped.stopAt} tireurs : ce tour ne se tire pas`
      );
    }
    return recordBracketScore(ctx, comp, session, slot, input);
  }
  if (
    sessionPoolHistory(session).some(r => r.some(p => p.matches?.some(m => m.id === input.matchId)))
  ) {
    throw new CommandError('round_closed', 'Match d’un tour de poules terminé : score figé');
  }
  throw new CommandError('match_not_found', `Match introuvable : ${input.matchId} (list_matches)`);
}

function recordPoolScore(
  ctx: CommandContext,
  comp: Competition,
  session: Record<string, unknown>,
  pools: Pool[],
  poolIndex: number,
  input: RecordScoreInput
) {
  const tableauDrawn = allTableauMatches(session).length > 0;
  if (tableauDrawn && !input.correction) {
    throw new CommandError('bracket_exists', 'Tableau déjà construit : score de poule figé');
  }
  if (tableauDrawn && input.specialStatus) {
    throw new CommandError(
      'correction_special_refused',
      'Correction après tirage : pas de statut spécial (retrait du tireur à part)'
    );
  }
  const correction = tableauDrawn ? input.correction : undefined;
  const pool = pools[poolIndex];
  const matchIndex = pool.matches.findIndex(m => m.id === input.matchId);
  const match = pool.matches[matchIndex];
  const error = validatePoolScore({
    scoreA: input.scoreA,
    scoreB: input.scoreB,
    maxScore: effectiveSettings(comp, sessionRound(session)).poolMaxScore,
    winner: input.winner,
    priority: input.priority,
    specialStatus: input.specialStatus,
    isLaserSabre: isLaser(comp),
    tieByVictory: allowsVictoryTieBreak(comp.weapon),
  });
  if (error) throw new CommandError(error, `Score refusé : ${error}`);
  const scores = buildMatchScores(
    input.scoreA,
    input.scoreB,
    input.winner,
    input.specialStatus,
    input.priority
  );
  const applied = applyScoreToPool(pool, matchIndex, scores, isLaser(comp));
  // Match corrigé : motif et heure affichés à l'écran, comme une correction locale (#1996)
  const scoredPool = correction
    ? {
        ...applied,
        matches: applied.matches.map((m, i) =>
          i === matchIndex
            ? { ...m, correction: { reason: correction.reason, at: new Date().toISOString() } }
            : m
        ),
      }
    : applied;
  let nextPools = pools.map((p, i) => (i === poolIndex ? scoredPool : p));
  // Abandon, forfait, exclusion : comme l'écran, statut du perdant propagé et ses autres
  // matchs perdus (handleFencerForfeit), liste d'appel alignée (specialStatusPatch)
  const loser = input.specialStatus
    ? scores.scoreA.isVictory
      ? match.fencerB
      : match.fencerA
    : null;
  // Retrait du perdant : même règle que withdrawFencer (docs/adr/0016), même transaction
  const withdrawal =
    loser && input.specialStatus
      ? planWithdrawal(
          { pools: nextPools, tableau: [], consolation: [], isLaserSabre: isLaser(comp) },
          {
            fencerId: loser.id,
            currentStatus: ctx.db.getFencer(loser.id)?.status,
            reason: input.specialStatus,
            blackCard: input.blackCard,
            now: new Date(),
          }
        )
      : null;
  if (withdrawal?.ok) nextPools = withdrawal.pools;
  const updatedPool = nextPools[poolIndex];
  // Tours multiples (#1051) : classement du tour courant, puis éliminés des tours précédents
  const overallRanking = overallRankingOf(comp, nextPools, sessionPoolHistory(session));
  if (!input.dryRun)
    ctx.db.transaction(() => {
      ctx.db.updateMatch(match.id, {
        scoreA: scores.scoreA,
        scoreB: scores.scoreB,
        status: MatchStatus.FINISHED,
      });
      if (loser && input.specialStatus && withdrawal?.ok) {
        const previous = pools.flatMap(p => p.matches);
        ctx.db.saveAbandonSnapshot(
          loser.id,
          comp.id,
          pools.flatMap(p => p.fencers).find(f => f.id === loser.id)?.status ??
            FencerStatus.CHECKED_IN,
          input.specialStatus,
          previous
            .filter(m => m.fencerA?.id === loser.id || m.fencerB?.id === loser.id)
            .map(m => ({
              matchId: m.id,
              status: m.status as string,
              scoreA: m.scoreA ? { ...m.scoreA } : null,
              scoreB: m.scoreB ? { ...m.scoreB } : null,
            }))
        );
        ctx.db.updateFencer(loser.id, {
          status: withdrawal.status,
          exclusionReason: withdrawal.exclusionReason,
        });
        // Matchs du perdant modifiés (dont ce match, remis à 0 pour un forfait) : miroir en base
        const before = new Map(previous.map(m => [m.id, m]));
        const same = (a: unknown, b: unknown) =>
          JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
        for (const m of nextPools.flatMap(p => p.matches)) {
          const old = before.get(m.id);
          if (!old) continue;
          const changed =
            m.id === match.id ||
            old.status !== m.status ||
            !same(old.scoreA, m.scoreA) ||
            !same(old.scoreB, m.scoreB);
          if (changed) {
            ctx.db.updateMatch(m.id, { scoreA: m.scoreA, scoreB: m.scoreB, status: m.status });
          }
        }
      }
      ctx.db.logScoreChange({
        matchId: match.id,
        previousScoreA: match.scoreA ?? undefined,
        previousScoreB: match.scoreB ?? undefined,
        newScoreA: scores.scoreA,
        newScoreB: scores.scoreB,
        ...scoreAudit(ctx),
        ...(correction ? { changedBy: 'correction', reason: correction.reason } : {}),
        poolId: pool.id,
      });
      const completed: string[] = [];
      for (const p of nextPools) {
        const old = pools.find(x => x.id === p.id);
        const complete = isPoolComplete(p);
        if (old && complete !== old.isComplete) ctx.db.updatePool({ ...p, isComplete: complete });
        const wasComplete = !!old && isPoolComplete(old);
        if (complete && !wasComplete) completed.push(p.id);
      }
      writeSession(ctx, comp.id, {
        pools: nextPools,
        overallRanking,
        // Tableau retiré : refait sur le classement corrigé à l'ouverture de l'onglet Tableau
        ...(correction?.rebuildTableau
          ? {
              tableauMatches: [],
              consolationBrackets: [],
              finalResults: [],
              groupTableaux: {},
              tableauDraw: undefined,
              plate: undefined,
            }
          : {}),
      });
      recordEvents(ctx, comp.id, [
        {
          type: EVENT.scoreRecorded,
          payload: {
            matchId: match.id,
            poolId: pool.id,
            scoreA: input.scoreA,
            scoreB: input.scoreB,
            winnerId: (scores.scoreA.isVictory ? match.fencerA : match.fencerB)?.id ?? null,
            ...(correction
              ? {
                  correction: {
                    reason: correction.reason,
                    rebuildTableau: !!correction.rebuildTableau,
                  },
                }
              : {}),
            ...(input.specialStatus
              ? { specialStatus: input.specialStatus, fencerId: loser?.id ?? null }
              : {}),
          },
        },
        ...(loser && input.specialStatus && withdrawal?.ok
          ? [
              {
                type: EVENT.fencerWithdrawn,
                payload: {
                  fencerId: loser.id,
                  reason: input.specialStatus,
                  blackCard: input.specialStatus === 'exclusion' && !!input.blackCard,
                  matchId: match.id,
                  forfeitedMatchIds: [
                    match.id,
                    ...withdrawal.forfeitedMatchIds.filter(id => id !== match.id),
                  ],
                },
              },
            ]
          : []),
        ...completed.map(poolId => ({ type: EVENT.poolCompleted, payload: { poolId } })),
      ]);
    });
  if (!input.dryRun) {
    emitSession(ctx, comp.id);
    if (loser) ctx.emitChange?.({ scope: 'fencers', competitionIds: [comp.id] });
  }
  return {
    dryRun: !!input.dryRun,
    kind: 'pool' as const,
    poolNumber: pool.number,
    pool: summarizePool(updatedPool),
    allPoolsComplete: areAllPoolsComplete(nextPools),
  };
}

/**
 * Classement d'entrée du tableau, comme l'écran (vainqueurs de poule, formule) ; tableaux
 * séparés : tireurs du groupe, rangs renumérotés (docs/adr/0024)
 */
export function tableauRanking(
  comp: Competition,
  session: Record<string, unknown>,
  group: string | null = null,
  ties?: TiesAtBar
): PoolRanking[] {
  return tableauRankingCut(comp, session, group, ties).ranking;
}

/** Classement d'entrée du tableau et ex aequo à la barre au-delà du quota (docs/adr/0040) */
export function tableauRankingCut(
  comp: Competition,
  session: Record<string, unknown>,
  group: string | null = null,
  ties?: TiesAtBar,
  /** Tireurs de l'épreuve : entrées directes du tableau (ADR-0048) */
  fencers?: Fencer[]
): { ranking: PoolRanking[]; tiedAtBar: TiedAtBar | null } {
  const overall = Array.isArray(session.overallRanking)
    ? (session.overallRanking as PoolRanking[])
    : [];
  const { ranking, tiedAtBar } = tableauCut(overall, sessionPools(session), {
    legacyRapieres: legacyRapieresRead(comp.settings, session as { rapieres?: RapieresSession }),
    poolWinnersOnly: effectiveSettings(comp).poolWinnersOnly,
    customFormula: getActiveFormula(comp.weapon, comp.settings),
    tableauQualification: comp.settings?.formula
      ? tableauQualificationOf(comp.settings.formula, closedStagesOf(session))
      : undefined,
    entries: fencers ? sessionTableauEntries(comp, session, fencers) : undefined,
    ties,
    // Tirage au sort des ex aequo (ADR-0040) : hasard de la coupe, figé par TableauGenerated
    random: Math.random,
    barrageOrder: barrageOrderFor(session, tableauCutPhase(comp, session)), // ADR-0049
    postPoolSplitCriteria: undefined,
    activeSplitGroup: null,
    splitOffCompetitionIds: undefined,
  });
  return {
    ranking: group ? filterSplitGroup(ranking, splitCriteria(comp), group, undefined) : ranking,
    tiedAtBar,
  };
}

export function persistTableau(
  ctx: CommandContext,
  comp: Competition,
  matches: TableauMatch[],
  /** Score maximum du tableau (tableau qui suit un tableau arrêté : le sien, ADR-0048) */
  maxScore = effectiveSettings(comp).tableMaxScore
): void {
  const { changedBy, reason } = scoreAudit(ctx);
  const audit = { changedBy, reason: reason ?? 'tableau_entry' };
  ctx.db.upsertMultipleTableauMatches(
    comp.id,
    matches.map(m => ({
      matchId: m.id,
      round: m.round,
      position: m.position,
      fencerAId: m.fencerA?.id ?? null,
      fencerBId: m.fencerB?.id ?? null,
      scoreA:
        m.scoreA != null ? { value: m.scoreA, isVictory: m.winner?.id === m.fencerA?.id } : null,
      scoreB:
        m.scoreB != null ? { value: m.scoreB, isVictory: m.winner?.id === m.fencerB?.id } : null,
      status: m.winner || m.isBye ? 'finished' : 'not_started',
      maxScore,
      isBye: m.isBye,
    })),
    audit
  );
}

/** Groupe du tableau exigé ou refusé selon les tableaux séparés (docs/adr/0024) */
export { assertTableauGroup } from './groupTableaux';

/**
 * Tableau d'élimination directe depuis le classement après poules (tireurs éliminés,
 * abandons, forfaits et exclus écartés), avec ou sans petite finale. Tableaux séparés :
 * tableau du groupe « group », identifiants de match préfixés (docs/adr/0024).
 */
export function buildBracket(
  ctx: CommandContext,
  competitionId: string,
  options: {
    thirdPlaceMatch?: boolean;
    replace?: boolean;
    dryRun?: boolean;
    /**
     * Placement calculé par l'écran (docs/adr/0017) : pas de planification ; admis pour tous
     * les formats individuels (rapières, tours multiples, « toutes les places »), hors
     * tableaux séparés après les poules.
     */
    composition?: TableauMatchInput[];
    /** Tableaux séparés après les poules : groupe du tableau (docs/adr/0024) */
    group?: string;
    /** Ex aequo à la barre pour ce tableau, prime sur la formule (docs/adr/0040) */
    ties?: TiesAtBar;
    /** Graine du tirage (docs/adr/0045) ; absente : tirée par le moteur */
    seed?: number;
    /** Tirage manuel saisi par le DT : qualifiés par emplacement (exclut `seed`) */
    manualOrder?: string[];
  } = {},
  /** Heure du tirage (état `tableauDraw.at`) */
  now: Date = new Date()
) {
  const comp = getCompetitionOrThrow(ctx, competitionId);
  const { session, frozenAt } = readDrawSession(ctx, competitionId);
  // Épreuve par équipes : le tableau d'équipes a sa commande (docs/adr/0024)
  if (comp.isTeamEvent) {
    throw new CommandError(
      'unsupported_format',
      'Épreuve par équipes : tableau d’équipes par generateTeamTableau'
    );
  }
  if (options.composition) assertScoreSupported(comp);
  else assertSupported(comp);
  // Tirage (docs/adr/0045) : mode, tableau au rang d'entrée, graine ; composition refusée
  const setup = tableauDrawSetup(comp, session, options);
  const { mode, bounds, byEntryRank, seed, manualOrder } = setup;
  const group = assertTableauGroup(comp, session, options.group);
  const eff = effectiveSettings(comp);
  if (!eff.hasDirectElimination) {
    throw new CommandError('no_direct_elimination', 'Épreuve sans élimination directe');
  }
  // Après un tableau arrêté clos : le tableau suivant de la formule (ADR-0048), sinon les tours
  // de poules qui suivent terminent l'épreuve (ADR-0037, ADR-0042), placement de l'écran compris
  const stages = closedStagesOf(session);
  const next = currentTableauPhase(comp, session);
  if (stages > 0 && !next) {
    throw new CommandError(
      'no_direct_elimination',
      'Tableau arrêté déjà clos : les tours de poules qui suivent terminent l’épreuve'
    );
  }
  const pools = sessionPools(session);
  // Épreuve séparée (docs/adr/0024, lot A3) : classement après poules importé, sans poules
  const imported = !!comp.settings?.splitFromCompetitionId && pools.length === 0;
  if (
    !options.composition &&
    !session.skipPoolPhase &&
    !imported &&
    !isPoolRoundFinished(
      pools,
      poolWavesOf(session as Parameters<typeof poolWavesOf>[0]),
      isWavesRound(comp.settings, sessionRound(session))
    )
  ) {
    throw new CommandError('pools_not_complete', 'Toutes les poules doivent être terminées');
  }
  const previous = slotOfGroup(comp, session, group);
  if (previous.matches.some(m => m.winner && !m.isBye) && !options.replace) {
    throw new CommandError(
      'bracket_has_scores',
      'Des matchs du tableau sont joués : replace=true requis'
    );
  }
  // Statuts à jour (abandon, exclusion après les poules)
  // Statuts du classement (comme l'écran) : un décompte différent ferait régénérer le tableau
  // « Tirer toutes les places » : petite finale imposée, comme à l'écran (#2013, F4g) ; tableau
  // qui suit un tableau arrêté : ses propres réglages (ADR-0048)
  const playAll = next ? next.allPlaces : !!comp.settings?.playAllPositions;
  const formulaThird = next ? next.thirdPlace : eff.thirdPlaceMatch;
  const thirdPlace = playAll || (options.thirdPlaceMatch ?? formulaThird);
  // Génération unique écran / moteur (#1979, lot 4) ; ou placement de l'écran, contrôlé
  let qualified: { length: number };
  let size: number;
  let matches: TableauMatch[];
  let tiedAtBar: TiedAtBar | null = null;
  // Ordre d'entrée retenu (journal, état) : ordre tiré, ou rang du placement de l'écran
  let order: string[];
  // Blocs de la saisie manuelle (aperçu, écran du tirage manuel)
  let blocks: ManualDrawBlock[] = [];
  const ties = assertTies(options.ties);
  if (options.composition) {
    const all = ctx.db.getFencersByCompetition(competitionId);
    const composed = composeTableau(options.composition, new Map(all.map(f => [f.id, f])));
    if (!composed.ok) {
      throw new CommandError(
        'invalid_composition',
        `Tableau refusé : ${composed.code} (${composed.detail})`
      );
    }
    matches = group ? prefixTableau(composed.matches, group) : composed.matches;
    size = deriveFirstRound(matches);
    const placed = new Set(
      matches
        .filter(m => m.round === size || m.round === size * 2)
        .flatMap(m => [m.fencerA?.id, m.fencerB?.id])
        .filter(Boolean)
    );
    qualified = { length: placed.size };
    assertCompositionFollowsBarrage(comp, session, placed, () =>
      tableauRankingCut(comp, session, group, ties).ranking.map(r => r.fencer.id)
    );
    order = entryOrderOfComposition(matches, size);
  } else {
    const cut = tableauRankingCut(
      comp,
      session,
      group,
      ties,
      ctx.db.getFencersByCompetition(comp.id)
    );
    tiedAtBar = cut.tiedAtBar;
    // Rang d'entrée du tableau sans poule : classement saisi du tireur (non classé : null)
    const entryRanks = byEntryRank
      ? new Map(ctx.db.getFencersByCompetition(competitionId).map(f => [f.id, f.ranking]))
      : null;
    // Même planification que l'écran, « toutes les places » comprise (barrages, #2013, F4g) ;
    // tirage du mode de la formule sur la grille unique (docs/adr/0045)
    const plan = withManualDraw(() =>
      planTableau(
        cut.ranking,
        { playAllPositions: playAll, thirdPlaceMatch: thirdPlace },
        {
          mode,
          seed,
          bounds,
          manualOrder,
          ...(entryRanks
            ? { entryRankOf: r => entryRankValue(entryRanks.get(r.fencer.id) ?? r.fencer.ranking) }
            : {}),
        }
      )
    );
    ({ qualified, size, matches } = plan);
    blocks = plan.blocks ?? [];
    order = plan.qualified.map(r => r.fencer.id);
    if (group) matches = prefixTableau(matches, group);
  }
  // Barrage en attente (docs/adr/0049) : coupe de qualification ou borne d'une entrée directe
  const barrage = tableauBarrage(
    ctx,
    comp,
    session,
    ties,
    options.composition ? tableauRankingCut(comp, session, group, ties).tiedAtBar : tiedAtBar
  );
  assertBarrage(barrage, options.dryRun);
  const kind = drawKind(setup);
  const draw: TableauDrawState = { mode, ...kind, at: now.toISOString(), order };
  if (qualified.length < 2) {
    throw new CommandError('not_enough_fencers', 'Moins de 2 tireurs qualifiés pour le tableau');
  }
  const summary = {
    dryRun: !!options.dryRun,
    size,
    qualified: qualified.length,
    tiedAtBar: simulatedTiedAtBar(tiedAtBar, barrage),
    barrage,
    thirdPlaceMatch: thirdPlace,
    firstRound: matches
      .filter(m => m.round === size)
      .map(bracketMatchView)
      .sort((a, b) => a.position - b.position),
    // Rejouer la commande avec cette graine donne ce tableau (docs/adr/0045) ; blocs du tirage manuel
    draw: { mode, ...kind, blocks },
  };
  if (options.dryRun) return summary;
  ctx.db.transaction(() => {
    if (!next && thirdPlace !== eff.thirdPlaceMatch) {
      ctx.db.updateCompetition(comp.id, {
        settings: { ...comp.settings, thirdPlaceMatch: thirdPlace } as Competition['settings'],
      });
    }
    persistTableau(ctx, comp, matches, next?.maxScore);
    // Consolante des éliminés des poules : construite au tirage (docs/adr/0078) ; celle des
    // perdants du premier tour attend la fin de ce tour (settleBracket)
    const plateIn = plateInput(ctx, comp, session, { group, atRoot: !group, plate: null });
    const plate = syncPlate(null, plateIn.settings, matches, plateIn.eliminated(matches), plateIn.group);
    const fresh = {
      tableauMatches: matches,
      finalResults: [],
      consolationBrackets: [],
      tableauDraw: draw,
      plate: plate ?? undefined,
    };
    writeSession(ctx, competitionId, {
      ...appliedBarragePatch(
        session,
        tableauCutPhase(comp, session),
        withdrawnFencerOf(ctx, comp.id)
      ),
      currentPhase: PHASE.tableau,
      ...frozenAt(order), // ordre d'entrée figé avant le tirage, sinon celui du tirage (ADR-0048)
      // Groupe : rangé dans groupTableaux ; un tableau repris du même groupe quitte la racine
      ...(group
        ? {
            ...slotPatch(session, { group, atRoot: false }, fresh),
            ...(previous.atRoot
              ? {
                  tableauMatches: [],
                  consolationBrackets: [],
                  finalResults: [],
                  tableauDraw: undefined,
                  plate: undefined,
                }
              : {}),
          }
        : fresh),
    });
    recordEvents(ctx, competitionId, [
      {
        type: EVENT.tableauGenerated,
        payload: {
          ...(group ? { group } : {}),
          size,
          thirdPlaceMatch: thirdPlace,
          playAllPositions: playAll,
          matches: tableauComposition(matches).map(m => ({
            ...m,
            seedA: m.seedA ?? null,
            seedB: m.seedB ?? null,
          })),
          // Tirage (docs/adr/0045) : identifiants et nombres seulement
          draw: { mode, ...kind, order },
        },
      },
    ]);
  });
  emitSession(ctx, competitionId);
  if (!next && thirdPlace !== eff.thirdPlaceMatch) {
    ctx.emitChange?.({ scope: 'competitions', competitionIds: [comp.id] });
  }
  return summary;
}

/**
 * Tableau après une décision (score, retrait) : propagation du tableau principal (et
 * barrages), tableaux de classement créés au fil des tours, achèvement et classement final.
 * Les tableaux de classement modifiés ont déjà propagé leurs vainqueurs.
 */
export function settleBracket(
  comp: Competition,
  session: Record<string, unknown>,
  matches: TableauMatch[],
  brackets: ConsolationBracket[],
  mainChanged: boolean,
  /** Tableau d'un groupe (docs/adr/0024) : classement du groupe, identifiants préfixés */
  slot: Pick<TableauSlot, 'group' | 'atRoot'> = { group: null, atRoot: true },
  /** Consolante du tableau (docs/adr/0078) ; absente : aucune */
  plateIn?: PlateInput
): {
  brackets: ConsolationBracket[];
  /** Consolante créée dès que ses entrants sont connus, puis tenue à jour (docs/adr/0078) */
  plate: PlateTableau | null;
  done: boolean;
  finalResults: ReturnType<typeof calculateFinalResults>;
} {
  const next = currentTableauPhase(comp, session);
  const playAll = next ? next.allPlaces : !!comp.settings?.playAllPositions;
  const size = deriveFirstRound(matches);
  // Coupe figée par le tableau tiré (docs/adr/0040), quel que soit le choix des ex aequo ;
  // entrées directes : ordre d'entrée relu sur les matchs (seedA, seedB, ADR-0048)
  const cut = tableauRankingCut(comp, session, slot.group, 'all');
  const ranking = isEntryTableau(comp.settings?.formula, closedStagesOf(session))
    ? drawnEntryRanking(matches, cut.ranking)
    : rankingOfDrawnTableau(cut, matches);
  if (mainChanged) {
    propagateWinners(matches, size);
    if (playAll) placeBarrageWinners(matches, size);
  }
  // Places tirées (docs/adr/0046) : borne de la formule, même lecture qu'à l'écran
  const placesUpTo = tableauPlacesUpToOf(comp.settings, closedStagesOf(session));
  if (playAll) {
    // Perdants des tours terminés versés dans les tableaux de classement (useTableauViewScoring)
    brackets = syncConsolationBrackets(matches, brackets, size, ranking, placesUpTo).brackets;
    // Tableau de groupe : tableaux de classement préfixés, uniques dans l'épreuve
    if (slot.group && !slot.atRoot) brackets = prefixBrackets(brackets, slot.group);
  }
  // Consolante (docs/adr/0078) : créée par le moteur seul ; la phase tableau l'attend
  const eliminated = plateIn ? plateIn.eliminated(matches) : [];
  const plate = plateIn
    ? syncPlate(plateIn.current, plateIn.settings, matches, eliminated, plateIn.group)
    : null;
  const plateFinished = plateIn ? plateDone(plate, plateIn.settings, matches, eliminated) : true;
  const done =
    (playAll ? allPlacesDone(matches, brackets, size, placesUpTo) : isTableauDone(matches)) &&
    plateFinished;
  const finalResults = done
    ? playAll
      ? buildCombinedResults(matches, brackets, ranking)
      : calculateFinalResults(matches, ranking, size)
    : [];
  return { brackets, plate, done, finalResults };
}

/**
 * Tableau principal, tableau de classement (« toutes les places ») ou consolante (docs/adr/0078)
 * contenant le match
 */
function locateBracketMatch(
  main: TableauMatch[],
  brackets: ConsolationBracket[],
  matchId: string,
  plate: PlateTableau | null
): { list: TableauMatch[]; bracket: ConsolationBracket | null; inPlate: boolean } {
  if (main.some(m => m.id === matchId)) return { list: main, bracket: null, inPlate: false };
  const bracket = brackets.find(b => b.matches.some(m => m.id === matchId));
  if (bracket) return { list: bracket.matches, bracket, inPlate: false };
  return { list: plate!.matches, bracket: null, inPlate: true };
}

function recordBracketScore(
  ctx: CommandContext,
  comp: Competition,
  session: Record<string, unknown>,
  slot: TableauSlot,
  input: RecordScoreInput
) {
  const playAll = !!comp.settings?.playAllPositions;
  const copy = cloneSlot(slot);
  let matches = copy.matches;
  let brackets = copy.brackets;
  let plate = copy.plate;
  const plateIn = plateInput(ctx, comp, session, copy);
  const size = deriveFirstRound(matches);
  let { list, bracket, inPlate } = locateBracketMatch(matches, brackets, input.matchId, plate);
  const target = list.find(m => m.id === input.matchId)!;
  if (target.isBye || !target.fencerA || !target.fencerB) {
    throw new CommandError('match_not_ready', 'Match incomplet (tireur attendu) ou exempt');
  }
  if (target.winner) {
    // « Toutes les places » : perdants déjà versés dans un tableau de classement, ou
    // vainqueur de barrage déjà placé au premier tour : correction à l'écran
    const parentId = bracket?.id ?? 'main';
    const isBarrage = !bracket && target.round === size * 2;
    // La consolante n'a pas de tableau de classement (docs/adr/0078)
    if (
      playAll &&
      !inPlate &&
      (isBarrage ||
        brackets.some(b => b.parentBracketId === parentId && b.sourceRound === target.round))
    ) {
      throw new CommandError(
        'next_match_played',
        'Tableau de classement déjà construit depuis ce tour : correction à l’écran'
      );
    }
    // Consolante construite depuis les perdants du premier tour : ses entrants sont figés
    // (docs/adr/0078)
    if (!bracket && !inPlate && plate && target.round === size && plateIn.settings) {
      if (takesFirstRoundLosers(plateIn.settings))
        throw new CommandError(
          'next_match_played',
          'Consolante déjà construite depuis le premier tour : ses entrants ne changent plus'
        );
    }
    // Correction : possible tant que le vainqueur n'a pas tiré le tour suivant
    const reset = resetTableauMatch(list, target.id);
    if (!reset) throw new CommandError('next_match_played', 'Le tour suivant est déjà joué');
    if (bracket) {
      brackets = brackets.map(b => (b.id === bracket!.id ? { ...b, matches: reset } : b));
      ({ list, bracket, inPlate } = locateBracketMatch(matches, brackets, input.matchId, plate));
    } else if (inPlate) {
      plate = { ...plate!, matches: reset };
      ({ list, bracket, inPlate } = locateBracketMatch(matches, brackets, input.matchId, plate));
    } else {
      matches = reset;
      list = matches;
    }
  }
  const { scoreA, scoreB } = input;
  if (![scoreA, scoreB].every(s => Number.isInteger(s) && s >= 0)) {
    throw new CommandError('score_invalid', 'Score refusé : score_invalid');
  }
  // Tableau qui suit un tableau arrêté : son score maximum (ADR-0048)
  const max = currentTableauPhase(comp, session)?.maxScore ?? effectiveSettings(comp).tableMaxScore;
  // Sabre Laser compris : réglage de l'épreuve, 25 par défaut (provisoire, #2208)
  if (!input.specialStatus && max > 0 && (scoreA > max || scoreB > max)) {
    throw new CommandError('score_above_max', `Score refusé : ${max} touches maximum`);
  }
  if (!input.specialStatus && !isLaser(comp) && isTieAtScoreLimit(scoreA, scoreB, max)) {
    throw new CommandError('tie_at_max', `Score refusé : égalité impossible à ${max} touches`);
  }
  if (scoreA === scoreB && !input.winner) {
    throw new CommandError(
      'draw_needs_winner',
      'Égalité : préciser le vainqueur (winner), pas de match nul au tableau'
    );
  }
  if (input.specialStatus && !input.winner) {
    throw new CommandError('winner_required', 'Abandon, forfait ou exclusion : préciser winner');
  }
  const m = list.find(x => x.id === input.matchId)!;
  const tieWinner = input.winner ?? null;
  const winner = input.specialStatus
    ? input.winner === 'A'
      ? m.fencerA
      : m.fencerB
    : resolveTableauWinner(m.fencerA, m.fencerB, scoreA, scoreB, tieWinner);
  if (!winner) throw new CommandError('winner_unresolved', 'Vainqueur indéterminé');
  if (!input.specialStatus && input.winner && scoreA !== scoreB) {
    const expected = scoreA > scoreB ? 'A' : 'B';
    if (expected !== input.winner) {
      throw new CommandError('winner_contradicts_score', 'Vainqueur contraire au score');
    }
  }
  const loser = winner.id === m.fencerA!.id ? m.fencerB! : m.fencerA!;
  Object.assign(m, {
    scoreA,
    scoreB,
    winner,
    specialStatus: input.specialStatus ? { fencerId: loser.id, status: input.specialStatus } : null,
  });
  if (bracket) {
    // Tableau de classement : propagation interne, comme updateConsolationMatch à l'écran
    propagateWinners(bracket.matches, bracket.size);
    bracket.isComplete = isBracketComplete(bracket.matches);
  } else if (inPlate) {
    // Consolante : propagation interne (docs/adr/0078)
    propagateWinners(plate!.matches, plate!.size);
    plate!.isComplete = isBracketComplete(plate!.matches);
  }
  const settled = settleBracket(comp, session, matches, brackets, !bracket && !inPlate, slot, {
    ...plateIn,
    current: plate,
  });
  brackets = settled.brackets;
  const { done, finalResults } = settled;
  const patch = slotPatch(session, slot, {
    tableauMatches: matches,
    ...(playAll ? { consolationBrackets: brackets } : {}),
    ...(plateIn.settings || plate ? { plate: settled.plate } : {}),
    finalResults,
  });
  const allDone = allTableauxDone(comp, session, patch, done);
  if (!input.dryRun)
    ctx.db.transaction(() => {
      // Journal des scores : écrit par l'upsert (auteur « mcp ») ; les tableaux de
      // classement ne vivent que dans l'état de session, comme à l'écran
      persistTableau(ctx, comp, matches, max);
      // Retrait du perdant : même règle que withdrawFencer (docs/adr/0016)
      const withdrawn = input.specialStatus && !isWithdrawn(ctx.db.getFencer(loser.id));
      if (input.specialStatus && withdrawn) {
        ctx.db.saveAbandonSnapshot(
          loser.id,
          comp.id,
          ctx.db.getFencer(loser.id)?.status ?? FencerStatus.QUALIFIED,
          input.specialStatus,
          [{ matchId: m.id, status: 'tableau', scoreA: null, scoreB: null }]
        );
        ctx.db.updateFencer(loser.id, {
          status: WITHDRAWAL_STATUS[input.specialStatus],
          exclusionReason:
            input.specialStatus === 'exclusion' && input.blackCard ? 'black_card' : null,
        });
      }
      // Tableau terminé : phase Résultats, comme onComplete à l'écran (tous les groupes)
      writeSession(ctx, comp.id, { ...patch, ...(allDone ? { currentPhase: PHASE.results } : {}) });
      recordEvents(ctx, comp.id, [
        {
          type: EVENT.scoreRecorded,
          payload: {
            matchId: m.id,
            scoreA,
            scoreB,
            winnerId: winner.id,
            ...(input.specialStatus
              ? { specialStatus: input.specialStatus, fencerId: loser.id }
              : {}),
          },
        },
        { type: EVENT.tableauMatchDecided, payload: { matchId: m.id, winnerId: winner.id } },
        ...(input.specialStatus && withdrawn
          ? [
              {
                type: EVENT.fencerWithdrawn,
                payload: {
                  fencerId: loser.id,
                  reason: input.specialStatus,
                  blackCard: input.specialStatus === 'exclusion' && !!input.blackCard,
                  matchId: m.id,
                  forfeitedMatchIds: [m.id],
                },
              },
            ]
          : []),
        ...(done ? [tableauCompletedEvent(slot.group)] : []),
      ]);
    });
  if (!input.dryRun) {
    emitSession(ctx, comp.id);
    if (input.specialStatus) ctx.emitChange?.({ scope: 'fencers', competitionIds: [comp.id] });
    // Tableau terminé : durées mesurées versées à l'historique du poste (#1965)
    if (done) recordMatchDurationHistorySafely(ctx, comp.id);
  }
  return {
    dryRun: !!input.dryRun,
    kind: 'bracket' as const,
    match: bracketMatchView(m),
    bracket: bracket?.name ?? (inPlate ? 'Consolante' : null),
    bracketComplete: done,
    podium: finalResults.slice(0, 4).map(r => ({ rank: r.rank, fencer: fencerRef(r.fencer) })),
  };
}

/** Tableau terminé ; group : tableau d'un groupe (docs/adr/0024) */
export const tableauCompletedEvent = (group: string | null) => ({
  type: EVENT.tableauCompleted,
  payload: group ? { group } : {},
});

// ─── Résultats ──────────────────────────────────────────────────────────────

export { resultsData } from './resultsData';
