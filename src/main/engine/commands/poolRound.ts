/**
 * BPM - Escrime - Clôture d'un tour de poules (#1051, #1980, docs/adr/0017)
 * closePoolRound : qualifiés selon le classement du tour terminé (formule ou nombre de
 * qualifiés réglé), non-qualifiés éliminés, tour archivé avec son appel figé, nouveau tour à
 * pointer puis à tirer. Mêmes fonctions que l'écran (selectNextRoundFencers…).
 * Écritures dans la transaction de runCommand : tireurs, état de session, PoolRoundClosed.
 * Licensed under GPL-3.0
 */
import {
  appliedBarragePatch,
  withdrawnFencerOf,
  assertBarrage,
  barrageOrderFor,
  cutBarrage,
  cutPhaseOf,
  entryBarragePending,
  simulatedTiedAtBar,
} from './barrage';
import { FencerStatus, type Fencer, type Pool, type TiesAtBar } from '../../../shared/types';
import { assertTies } from './ties';
import { selectNextRoundFencers } from '../../../shared/utils/poolRounds';
import { computeOverallRankingAllRoundsFor } from '../../../shared/utils/poolOrchestration';
import { isPoolRoundFinished, poolWavesOf } from '../../../shared/domain/pools/waves';
import { isWavesRound } from '../../../shared/domain/formula/formulaV2';
import { nextRoundPlan } from '../../../shared/domain/pools/roundSeeding';
import { isTableauEligible } from '../../../shared/domain/fencers/fencerStatus';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { EVENT, recordEvents } from './eventLog';
import { readSession } from './sessionView';
import {
  PHASE,
  assertScoreSupported,
  emitSession,
  isLaser,
  sessionPoolHistory,
  sessionPools,
  writeSession,
} from './sport';
import { allTableauMatches } from '../../../shared/domain/ranking/splitGroups';
import { nextPhaseEntries } from './directEntries';

/** Au moins 4 qualifiés pour un nouveau tour (règle de l'écran) */
export const MIN_ROUND_QUALIFIERS = 4;

export interface ClosePoolRoundInput {
  competitionId: string;
  /** Nombre de qualifiés imposé (défaut : formule, puis réglage poolRoundQualifiers) */
  qualifierCount?: number;
  /** Ex aequo à la barre pour cette coupe (docs/adr/0040), prime sur la formule */
  ties?: TiesAtBar;
  dryRun?: boolean;
}

export function closePoolRound(ctx: CommandContext, input: ClosePoolRoundInput) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  assertScoreSupported(comp);
  const session = readSession(ctx, comp.id);
  const pools = sessionPools(session);
  if (allTableauMatches(session).length > 0) {
    throw new CommandError('bracket_exists', 'Tableau déjà tiré : plus de tour de poules');
  }
  const round = Math.max(1, Number(session.currentPoolRound ?? 1) || 1);
  // Tour en vagues : vagues arrêtées = tour terminé (docs/adr/0043)
  if (
    !isPoolRoundFinished(
      pools,
      poolWavesOf(session as Parameters<typeof poolWavesOf>[0]),
      isWavesRound(comp.settings, round)
    )
  ) {
    throw new CommandError(
      'pools_not_complete',
      'Toutes les poules du tour doivent être terminées'
    );
  }
  // Classement du tour ou cumul des tours (Q4), qualifiés de la formule (ADR-0036)
  const plan = nextRoundPlan({
    weapon: comp.weapon,
    settings: comp.settings,
    round,
    pools,
    history: sessionPoolHistory(session),
    isLaserSabre: isLaser(comp),
  });
  const fencers = ctx.db.getFencersByCompetition(comp.id);
  // Entrées directes (ADR-0048) : effectif cible de la phase suivante, tireurs qui la rejoignent
  const entries = nextPhaseEntries(comp, session, round, fencers);
  const ranking = entries.ranking(plan.ranking);
  const qualifierCount = input.qualifierCount ?? entries.qualifierCount ?? plan.qualifierCount;
  const ties = assertTies(input.ties) ?? plan.ties;
  const phase = cutPhaseOf(comp, round);
  const cut = selectNextRoundFencers(
    ranking,
    qualifierCount,
    ties,
    // Tirage au sort des ex aequo (ADR-0040) : hasard de la coupe, figé par PoolRoundClosed
    Math.random,
    // Barrage clos (docs/adr/0049) : ordre des ex aequo
    barrageOrderFor(session, phase)
  );
  // Barrage en attente (coupe ou borne d'une entrée directe) : refus, ou rendu en simulation
  const barrage =
    cutBarrage(ties, cut.tiedAtBar, phase, session) ?? entryBarragePending(ctx, comp, session);
  assertBarrage(barrage, input.dryRun);
  const { qualified } = cut;
  const tiedAtBar = simulatedTiedAtBar(cut.tiedAtBar, barrage);
  // Tireurs qui rejoignent directement une phase ultérieure : jamais éliminés par la coupe
  const eliminated = cut.eliminated.filter(f => !entries.kept.has(f.id));
  if (qualified.length + entries.direct < MIN_ROUND_QUALIFIERS) {
    throw new CommandError(
      'not_enough_qualifiers',
      `Il faut au moins ${MIN_ROUND_QUALIFIERS} qualifiés pour un nouveau tour de poules`
    );
  }
  const byId = new Map(fencers.map(f => [f.id, f]));
  // Retirés (abandon, forfait, exclusion) : statut conservé, seuls les actifs sont éliminés
  const toEliminate = eliminated.filter(f => {
    const status = byId.get(f.id)?.status;
    return status !== undefined && isTableauEligible({ status });
  });
  const report = {
    dryRun: !!input.dryRun,
    round,
    nextRound: round + 1,
    qualifierCount: qualifierCount ?? null,
    qualified: qualified.length,
    eliminated: toEliminate.length,
    tiedAtBar,
    barrage,
  };
  if (input.dryRun) return report;

  // Appel figé du tour terminé (consultation, export PDF par tour) : comme l'écran
  const appelSnapshot: Fencer[] =
    round > 1 ? fencers.filter(f => f.status !== FencerStatus.ELIMINATED) : fencers;
  const history: Pool[][] = [...sessionPoolHistory(session), pools];
  const appelHistory = Array.isArray(session.appelHistory)
    ? (session.appelHistory as Fencer[][]).slice(0, history.length - 1)
    : [];
  appelHistory[history.length - 1] = appelSnapshot;

  ctx.db.transaction(() => {
    for (const f of toEliminate) ctx.db.updateFencer(f.id, { status: FencerStatus.ELIMINATED });
    // Qualifiés : classement = place au tour terminé (seed du tirage suivant)
    for (const f of qualified) {
      if (byId.get(f.id)?.ranking !== f.ranking) ctx.db.updateFencer(f.id, { ranking: f.ranking });
    }
    writeSession(ctx, comp.id, {
      currentPhase: PHASE.checkin,
      currentPoolRound: round + 1,
      pools: [],
      // Tour suivant pas encore préparé (docs/adr/0066)
      poolPreparation: undefined,
      poolHistory: history,
      appelHistory,
      overallRanking: computeOverallRankingAllRoundsFor([], history, isLaser(comp)),
      poolsLaunched: false,
      ...appliedBarragePatch(session, phase, withdrawnFencerOf(ctx, comp.id)),
    });
    // Tablettes : chrono et score max du nouveau tour (formule lue par phase, ADR-0036)
    if (comp.settings?.formula) ctx.remote?.settingsChanged(comp.id, {});
    recordEvents(ctx, comp.id, [
      {
        type: EVENT.poolRoundClosed,
        payload: {
          round,
          qualifierCount: qualifierCount ?? null,
          qualifiedIds: qualified.map(f => f.id),
          eliminatedIds: toEliminate.map(f => f.id),
        },
      },
    ]);
  });
  ctx.emitChange?.({ scope: 'fencers', competitionIds: [comp.id] });
  emitSession(ctx, comp.id);
  return report;
}
