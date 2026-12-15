/**
 * BPM - Escrime - Enchaînement des phases : navigation, arbitres, groupes, valeurs dérivées et carte de poule
 * Licensed under GPL-3.0
 */

import { useState, useEffect, useMemo, useRef } from 'react';
import type { Fencer } from '../../../shared/types';
import { teamCategoryAbbr } from '../../../shared/domain/fencers/teamEntry';
import { legacyRapieresRead } from '../../../shared/domain/formula/rapieresFormula';
import type { PoolPrepLaunchAction } from '../../components/PoolPrepView';
import { buildStripQrs } from '../useExport';
import { usePoolStripChange } from '../usePoolStripChange';
import { useCompetitionPhases } from '../useCompetitionPhases';
import { useRemoteCheckinSync } from '../useRemoteCheckinSync';
import { buildMatchAuditOptions } from '../../components/competition/matchAuditOptions';
import { announcedPoolStarts } from '../../../shared/domain/dayPlan/announcedSchedule';
import CompetitionPoolCard from '../../components/competition/CompetitionPoolCard';
import type { PoolOpenNext } from '../../components/pool/poolViewTypes';
import PoolRoundSelector from '../../components/competition/PoolRoundSelector';
import { computeMatchProgress } from '../../../shared/domain/ranking/tableauRanking';
import { useScreenTableauRanking } from './useScreenTableauRanking';
import type { CompetitionViewProps } from '../../components/competition/competitionViewTypes';
import { useCompetitionSessionSync } from './useCompetitionSessionSync';
import { useCompetitionCore } from './useCompetitionCore';
import { usePoolCorrection } from './usePoolCorrection';
import { useToast } from '../../components/Toast';
import { startsWithTableau } from '../../../shared/domain/formula/formulaSteps';
import { hasTeamPools } from '../../../shared/domain/teams/teamMatchRule';
import { tableauQualificationOf } from '../../../shared/domain/formula/formulaV2';
import { useDirectEntries } from './useDirectEntries';
import { useClosedBarrageOrder } from './useClosedBarrageOrder';
import { cutPhaseKey } from '../../../shared/domain/formula/directEntries';
import { poolRoundBlock } from '../../../shared/domain/pools/poolRoundFeasibility';
import { poolRoundOpen } from '../../components/poolLaunchState';

type Ctx = CompetitionViewProps &
  ReturnType<typeof useCompetitionCore> &
  ReturnType<typeof useCompetitionSessionSync>;

/** Enchaînement des phases : navigation, arbitres, groupes, valeurs dérivées et carte de poule (extrait de CompetitionView, #1599) */
export function useCompetitionPhaseFlow(ctx: Ctx) {
  const {
    competition,
    currentPhase,
    setCurrentPhase,
    setRankingValidated,
    rankingValidated,
    skipPoolPhase,
    poolsLaunched,
    pools,
    poolHistory,
    areAllPoolsComplete,
    isTeamEntry,
    legacyTableauMode,
    withTeams,
    isWaves,
    waves,
    currentPoolRound,
    poolRounds,
    hasDirectElimination,
    finalResults,
    tableauMatches,
    questEnabled,
    questNoPool,
    questConfig,
    auditLogEnabled,
    isRemoteActive,
    remoteServerUrl,
    loadFencers,
    setReferees,
    t,
    handleGoToRanking,
    setShowConfetti,
    modals,
    setShowActionsMenu,
    overallRanking,
    poolWinnersOnly,
    customFormula,
    postPoolSplitCriteria,
    activeSplitGroup,
    splitOffCompetitionIds,
    consolationBrackets,
    viewedRoundPools,
    viewedPoolRound,
    setViewedPoolRound,
    setPools,
    poolsRemoteInfo,
    tieBreakByVictory,
    poolMaxScore,
    maxRefereesPerPool,
    updateScore,
    resetMatch,
    cancelMatch,
    computePoolRanking,
    fireWebhookNotif,
    remoteStripStart,
    remoteArenaCount,
    arenaStates,
    poolCardSize,
    autoFillReferees,
    handlePoolAutoFillReferees,
    handlePoolRefereeAssigned,
    currentWaveMatchIds,
    setTableauMatches,
    setConsolationBrackets,
    setFinalResults,
    groupTableaux,
    isLaserSabre,
    getCheckedInFencers,
    roundPoolSizeMin,
    roundPoolSizeMax,
  } = ctx;
  const { showToast } = useToast();

  // Tableau tiré : poules figées, correction vérifiée (#1996)
  const {
    poolsFrozen,
    freezeFor,
    requestScore,
    poolCorrectionDialog,
    tableauDrift,
    requestRebuild,
  } = usePoolCorrection({
    pools,
    poolHistory,
    overallRanking,
    tableauMatches,
    consolationBrackets,
    groupTableaux,
    isLaserSabre,
    formula: competition.settings?.formula,
    setTableauMatches,
    setConsolationBrackets,
    setFinalResults,
    setCurrentPhase,
    showToast,
    t,
    clearTableau: () => ctx.runCompetitionCommand('clearTableau', {}),
  });

  const isTeamEvent = !!competition.isTeamEvent;
  const { phases, handleGoBack, canAdvanceFromPools, isLastPoolRound } = useCompetitionPhases({
    isTeamEvent,
    currentPhase,
    setCurrentPhase,
    setRankingValidated,
    rankingValidated,
    skipPoolPhase,
    poolsLaunched,
    pools,
    poolHistory,
    areAllPoolsComplete,
    isWaves,
    wavesEnded: waves.ended,
    currentPoolRound,
    poolRounds,
    hasDirectElimination,
    finalResults,
    tableauMatches,
    questEnabled,
    questNoPool,
    questConfig,
    auditLogEnabled,
    refereeFeatureEnabled: !!competition.settings?.refereeFeatureEnabled,
    // Formule enregistrée sans tour de poules : le tableau suit l'appel (ADR-0037)
    tableauFirst:
      !!competition.settings?.formula && startsWithTableau(competition.settings.formula),
    closedTableau: !hasDirectElimination && ctx.stageHistory.length > 0,
    stageBeforeTableau: hasDirectElimination && ctx.stageHistory.length > 0,
    // Équipes : phase teampool seulement si la formule d'équipe a un tour de poules (ADR-0044)
    teamPoolPhase: hasTeamPools(competition),
  });
  useRemoteCheckinSync({
    competitionId: competition.id,
    currentPhase,
    isRemoteActive,
    remoteServerUrl,
    loadFencers,
    setReferees,
  });

  const getPoolsNextAction = () => {
    if (!canAdvanceFromPools) return null;

    // Tour intermédiaire : classement du tour d'abord, passage au tour suivant depuis
    // l'écran de classement (#1051)
    return {
      label: t('pools.view_ranking_action'),
      action: handleGoToRanking,
    };
  };

  const poolsNextAction = getPoolsNextAction();
  const [poolPrepLaunch, setPoolPrepLaunch] = useState<PoolPrepLaunchAction | null>(null);

  // Confetti + menu état
  const prevAllPoolsComplete = useRef(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  // Détecter complétion des poules → confetti
  useEffect(() => {
    const allDone = canAdvanceFromPools && pools.length > 0;
    if (allDone && !prevAllPoolsComplete.current) {
      setShowConfetti(true);
      setTimeout(() => setShowConfetti(false), 3200);
    }
    prevAllPoolsComplete.current = allDone;
  }, [canAdvanceFromPools, pools.length, setShowConfetti]);

  // Fermer le menu actions au clic extérieur
  useEffect(() => {
    if (!modals.showActionsMenu) return;
    const handler = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setShowActionsMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [modals.showActionsMenu, setShowActionsMenu]);

  // Qualification vers le tableau de la formule v2, toutes armes (#2013 R1)
  const storedFormula = competition.settings?.formula;
  // Entrées directes et tableau qui suit un tableau arrêté (docs/adr/0048)
  const directEntries = useDirectEntries({
    formula: storedFormula,
    fencers: ctx.fencers,
    entryOrder: ctx.entryOrder,
    pools,
    poolHistory,
    stageHistory: ctx.stageHistory,
    overallRanking,
    isLaserSabre,
  });
  // Après un tableau arrêté (pas de tableau à venir) : plus de qualification (ADR-0037) ; tableau
  // suivant : qualification qui y mène (ADR-0048)
  const tableauQualification = useMemo(
    () =>
      storedFormula && hasDirectElimination
        ? tableauQualificationOf(storedFormula, directEntries.stages)
        : undefined,
    [storedFormula, hasDirectElimination, directEntries.stages]
  );

  // Barrage clos de la coupe du tableau (docs/adr/0049) : même ordre que le moteur
  const barrageOrder = useClosedBarrageOrder(
    competition.id,
    cutPhaseKey(storedFormula, currentPoolRound)
  );

  // Classement effectif pour le tableau (vainqueurs de poule, groupe actif, ex aequo à la barre)
  const effectiveTableauRanking = useScreenTableauRanking({
    competitionId: competition.id,
    overallRanking,
    pools,
    tableauMatches,
    options: {
      // Épreuve enregistrée en mode spécial : lue comme avant (docs/adr/0043, F4e)
      legacyRapieres: legacyRapieresRead(
        competition.settings,
        legacyTableauMode ? { rapieres: { tableauMode: legacyTableauMode } } : undefined
      ),
      // Sans tableau à venir (après un tableau arrêté) : classement complet (ADR-0037)
      poolWinnersOnly: poolWinnersOnly && hasDirectElimination,
      customFormula: hasDirectElimination ? customFormula : undefined,
      tableauQualification,
      postPoolSplitCriteria,
      activeSplitGroup,
      splitOffCompetitionIds,
      entries: directEntries.tableauEntries,
      barrageOrder,
    },
  });

  // Calcul progression matchs
  const matchProgress = useMemo(
    () => computeMatchProgress(pools, tableauMatches),
    [pools, tableauMatches]
  );

  // Matchs + arbitres assignés pour l'onglet Historique
  const matchAuditOptions = useMemo(
    () =>
      buildMatchAuditOptions(
        [...poolHistory.flat(), ...pools],
        [...tableauMatches, ...consolationBrackets.flatMap(b => b.matches)],
        competition.id
      ),
    [poolHistory, pools, tableauMatches, consolationBrackets, competition.id]
  );

  // Tireurs déjà placés dans une poule (exclus de l'ajout en cours de compétition)
  const assignedPoolFencerIds = useMemo(
    () => new Set(pools.flatMap(p => p.fencers.map(f => f.id))),
    [pools]
  );

  // Rendu d'une carte de poule (réutilisé par la vue grille et la vue poule unique)
  // Pools en consultation : tour sélectionné, ou dernier tour terminé pendant l'appel (#1051)
  const historyPoolsToShow =
    viewedRoundPools ??
    (pools.length === 0 && poolHistory.length > 0 ? poolHistory[poolHistory.length - 1] : null);

  // Tour courant tiré ? Sinon (appel d'un tour suivant) il ne se montre pas comme joué
  const roundOpen = poolRoundOpen({ pools, poolsLaunched });
  // Sélecteur de tour (#1051) : visible dès qu'un tour est terminé. À l'appel, le tour courant
  // est celui de l'appel ; à l'onglet Poules, un tour non tiré n'est pas sélectionnable
  const poolRoundSelector =
    poolRounds > 1 && poolHistory.length > 0 ? (
      <PoolRoundSelector
        currentPoolRound={currentPoolRound}
        viewedPoolRound={viewedPoolRound}
        onViewRound={setViewedPoolRound}
        roundOpen={currentPhase === 'checkin' || roundOpen}
      />
    ) : null;

  // Tour suivant non tiré et impossible : trop peu de tireurs pointés pour la taille de poule
  // du tour (formule), même règle que les contrôles S3 / S4 (docs/adr/0041)
  const checkedInCount = getCheckedInFencers().length;
  const nextRoundBlock = useMemo(
    () =>
      currentPoolRound > 1 && !roundOpen
        ? poolRoundBlock(checkedInCount, roundPoolSizeMin, roundPoolSizeMax)
        : null,
    [currentPoolRound, roundOpen, checkedInCount, roundPoolSizeMin, roundPoolSizeMax]
  );

  const handlePoolStripChange = usePoolStripChange(pools, setPools, ctx.assignMatches);

  const stripQrs = buildStripQrs(pools, poolsRemoteInfo);
  // Début annoncé de chaque poule par le plan publié (docs/adr/0079 §9) : feuille et état d'impression
  const announcedStarts = announcedPoolStarts(ctx.printTracking?.schedule ?? null, pools);
  // Équipes (binômes) : colonne « Cat. » des poules (#1864), catégorie d'équipe portée par le tireur
  const poolCategoryOf = useMemo(
    () => (isTeamEntry ? (f: Fencer) => teamCategoryAbbr(withTeams([f])[0] ?? f) : undefined),
    [isTeamEntry, withTeams]
  );
  const renderPoolCard = (
    pool: (typeof pools)[number],
    poolIndex: number,
    openNext?: PoolOpenNext,
    onPrintPool?: () => void
  ) => (
    <CompetitionPoolCard
      key={pool.id}
      openNext={openNext}
      onPrintPool={onPrintPool}
      pool={pool}
      poolIndex={poolIndex}
      weapon={competition.weapon}
      competitionId={competition.id}
      competitionTitle={competition.title}
      tieBreakByVictory={tieBreakByVictory}
      poolMaxScore={poolMaxScore}
      maxRefereesPerPool={maxRefereesPerPool}
      updateScore={updateScore}
      resetMatch={resetMatch}
      cancelMatch={cancelMatch}
      computePoolRanking={computePoolRanking}
      setPools={setPools}
      addPoolFencer={ctx.addPoolFencer}
      clearScore={ctx.clearScore}
      fireWebhookNotif={fireWebhookNotif}
      assignedPoolFencerIds={assignedPoolFencerIds}
      remoteStripStart={remoteStripStart}
      remoteArenaCount={remoteArenaCount}
      onStripChange={handlePoolStripChange}
      arenaStates={arenaStates}
      isRemoteActive={isRemoteActive}
      remoteServerUrl={remoteServerUrl}
      poolCardSize={poolCardSize}
      stripQrs={stripQrs}
      autoFillReferees={autoFillReferees}
      onAutoFillReferees={handlePoolAutoFillReferees}
      onRefereeAssigned={handlePoolRefereeAssigned}
      waveMatchIds={currentWaveMatchIds}
      categoryOf={poolCategoryOf}
      tableauFreeze={freezeFor(pool.id)}
      requestScore={requestScore}
      printTracking={ctx.printTracking}
      announcedStart={announcedStarts[pool.id]}
    />
  );

  return {
    isTeamEvent,
    directEntries,
    phases,
    handleGoBack,
    canAdvanceFromPools,
    isLastPoolRound,
    poolsNextAction,
    poolPrepLaunch,
    setPoolPrepLaunch,
    actionsMenuRef,
    effectiveTableauRanking,
    matchProgress,
    matchAuditOptions,
    historyPoolsToShow,
    poolRoundSelector,
    nextRoundBlock,
    handlePoolStripChange,
    renderPoolCard,
    poolsFrozen,
    poolCorrectionDialog,
    tableauDrift,
    requestRebuild,
  };
}
