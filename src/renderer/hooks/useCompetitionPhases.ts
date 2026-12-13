/**
 * BPM - Escrime - Phases d'une compétition : ordre, onglets et verrouillages (extrait de
 * CompetitionView, #1599)
 * Licensed under GPL-3.0
 */
import { useEffect, useMemo } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { Pool, QuestPhaseConfig } from '../../shared/types';
import type { FinalResult, TableauMatch } from '../../shared/domain/tableau/tableauTypes';
import { PHASE_ICONS, TEAM_PHASE_ICONS } from '../components/competition/phaseIcons';
import { TEAM_PHASE_VIEWS, isTeamPhase } from '../components/competition/teamPhases';
import type { TeamPhase } from '../components/competition/teamPhases';
import { poolTabLock, shownPoolRound } from '../components/poolLaunchState';
import { useTranslation } from './useTranslation';
import type { Phase } from './useCompetitionSession';

interface UseCompetitionPhasesParams {
  isTeamEvent: boolean;
  currentPhase: Phase;
  setCurrentPhase: Dispatch<SetStateAction<Phase>>;
  setRankingValidated: (v: boolean) => void;
  rankingValidated: boolean;
  skipPoolPhase: boolean;
  poolsLaunched: boolean;
  pools: Pool[];
  poolHistory: Pool[][];
  areAllPoolsComplete: () => boolean;
  /** Tour en vagues (formule) : vagues arrêtées avant leur terme (docs/adr/0043) */
  isWaves: boolean;
  wavesEnded: boolean;
  currentPoolRound: number;
  poolRounds: number;
  hasDirectElimination: boolean;
  finalResults: FinalResult[];
  tableauMatches: TableauMatch[];
  questEnabled: boolean;
  questNoPool: boolean;
  questConfig: QuestPhaseConfig | undefined;
  auditLogEnabled: boolean;
  refereeFeatureEnabled: boolean;
  /**
   * Formule sans tour de poules (ADR-0037, 0 tour) : ni préparation ni poules, le tableau part
   * du classement d'entrée
   */
  tableauFirst?: boolean;
  /** Tableau arrêté déjà clos (docs/adr/0037) : onglet gardé, en consultation */
  closedTableau?: boolean;
  /**
   * Tableau arrêté clos suivi d'un tableau (ADR-0048) : onglet « Tableau (clos) » en
   * consultation, à côté de l'onglet du tableau en cours (ADR-0037 amendée le 2026-11-29)
   */
  stageBeforeTableau?: boolean;
  /**
   * Épreuve par équipes : phase teampool affichée (ADR-0044) ; false : formule d'équipe sans
   * tour de poules (tableau seul). Défaut : affichée (épreuve sans formule d'équipe)
   */
  teamPoolPhase?: boolean;
}

/** Ordre des phases, onglets de navigation, accessibilité des étapes (poules, tableau, résultats). */
export function useCompetitionPhases({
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
  wavesEnded,
  currentPoolRound,
  poolRounds,
  hasDirectElimination,
  finalResults,
  tableauMatches,
  questEnabled,
  questNoPool,
  questConfig,
  auditLogEnabled,
  refereeFeatureEnabled,
  tableauFirst = false,
  closedTableau = false,
  stageBeforeTableau = false,
  teamPoolPhase = true,
}: UseCompetitionPhasesParams) {
  const { t } = useTranslation();
  const basePhaseOrder = useMemo<Phase[]>(() => {
    // Équipes : phases de la formule d'équipe, teampool seulement avec un tour de poules
    if (isTeamEvent)
      return teamPoolPhase
        ? ['checkin', 'teams', 'teampool', 'teamtableau', 'teamranking']
        : ['checkin', 'teams', 'teamtableau', 'teamranking'];
    if (tableauFirst) return ['checkin', 'ranking', 'tableau', 'results'];
    if (!questEnabled) return ['checkin', 'poolprep', 'pools', 'ranking', 'tableau', 'results'];
    if (questConfig?.hasPreliminaryPools)
      return ['checkin', 'poolprep', 'pools', 'quest', 'ranking', 'tableau', 'results'];
    return ['checkin', 'quest', 'ranking', 'tableau', 'results'];
  }, [isTeamEvent, teamPoolPhase, tableauFirst, questEnabled, questConfig?.hasPreliminaryPools]);
  // Tableau arrêté clos suivi d'un tableau : son onglet de consultation avant le tableau en cours
  const phaseOrder = useMemo<Phase[]>(
    () =>
      stageBeforeTableau && !isTeamEvent
        ? basePhaseOrder.flatMap(p => (p === 'tableau' ? ['stagetableau', p] : [p]) as Phase[])
        : basePhaseOrder,
    [basePhaseOrder, stageBeforeTableau, isTeamEvent]
  );

  // Réinitialiser currentPhase si elle n'existe plus dans le nouveau phaseOrder
  useEffect(() => {
    if (!phaseOrder.includes(currentPhase)) {
      setCurrentPhase('checkin');
    }
  }, [phaseOrder]);

  const handleGoBack = () => {
    if (skipPoolPhase && currentPhase === 'ranking') {
      setCurrentPhase(tableauFirst ? 'checkin' : 'poolprep');
      return;
    }
    // Onglet de consultation du tableau clos : hors du retour en arrière (tableau → classement)
    const order = currentPhase === 'stagetableau' ? phaseOrder : basePhaseOrder;
    const currentIndex = order.indexOf(currentPhase);
    if (currentIndex > 0) {
      setCurrentPhase(order[currentIndex - 1]);
    }
  };

  // Phases dynamiques
  const canAdvanceFromPools =
    skipPoolPhase || (pools.length > 0 && (areAllPoolsComplete() || (isWaves && wavesEnded)));
  const isLastPoolRound = currentPoolRound >= poolRounds;
  const isResultsLocked = hasDirectElimination && finalResults.length === 0;
  // En mode quest-sans-poules, le tableau se débloque par la complétion de la quête (rankingValidated)
  // Le tableau reste accessible en lecture seule si les résultats finaux existent déjà
  // ou si des matchs de tableau ont déjà été générés (session restaurée même sans poules chargées)
  const isTableauUnlocked =
    finalResults.length > 0 ||
    tableauMatches.length > 0 ||
    (questNoPool ? rankingValidated : canAdvanceFromPools && rankingValidated);

  // Réinitialiser la validation du classement si les poules ne sont plus toutes terminées
  // (sauf en mode quest-sans-poules ou si on est déjà en phase tableau/résultats)
  useEffect(() => {
    const postPoolPhase = ['tableau', 'results', 'remote'].includes(currentPhase);
    if (!canAdvanceFromPools && !questNoPool && !postPoolPhase) {
      setRankingValidated(false);
    }
  }, [canAdvanceFromPools, questNoPool, currentPhase]);

  const teamPhases = (Object.keys(TEAM_PHASE_VIEWS) as TeamPhase[])
    .map((id, i) => ({
      id,
      label: t(`phases.${id}`),
      icon: TEAM_PHASE_ICONS[i],
      disabled: false,
      title: undefined as string | undefined,
    }))
    .filter(p => teamPoolPhase || p.id !== 'teampool');

  const { prepLocked, poolsLocked } = poolTabLock({
    pools,
    poolHistory,
    skipPoolPhase,
    poolsLaunched,
  });

  const phases = [
    {
      id: 'checkin',
      label: t('phases.checkin'),
      icon: PHASE_ICONS.checkin,
      disabled: false,
      title: undefined as string | undefined,
    },
    ...(isTeamEvent ? teamPhases : []),
    // Phases de poules : masquées en mode Quest sans poules préliminaires
    ...(!tableauFirst && (!questEnabled || questConfig?.hasPreliminaryPools)
      ? [
          {
            id: 'poolprep',
            label: t('phases.poolprep'),
            icon: PHASE_ICONS.poolprep,
            disabled: prepLocked,
            title: prepLocked ? t('phases.poolprep_locked_tooltip') : undefined,
          },
          {
            id: 'pools',
            label: skipPoolPhase
              ? t('phases.pools_skip')
              : poolRounds > 1
                ? // Tour suivant pas encore tiré (appel) : l'onglet montre le dernier tour tiré
                  t('phases.pools_round', {
                    current: shownPoolRound(currentPoolRound, { pools, poolsLaunched }),
                    total: poolRounds,
                  })
                : t('phases.pools'),
            icon: skipPoolPhase ? PHASE_ICONS.skipPools : PHASE_ICONS.pools,
            disabled: skipPoolPhase || poolsLocked,
            title: skipPoolPhase
              ? t('phases.pools_skip_tooltip')
              : poolsLocked
                ? t('phases.pools_locked_tooltip')
                : (undefined as string | undefined),
          },
        ]
      : []),
    ...(questEnabled
      ? [
          {
            id: 'quest',
            label: 'Tour Quest',
            icon: PHASE_ICONS.quest,
            disabled: false,
            title: undefined as string | undefined,
          },
        ]
      : []),
    // Classement : toujours présent (désactivé en mode quest-sans-poules jusqu'à fin de quête)
    {
      id: 'ranking',
      label: t('phases.ranking'),
      icon: PHASE_ICONS.ranking,
      disabled: questNoPool && !rankingValidated,
      title:
        questNoPool && !rankingValidated
          ? t('phases.tableau_locked_tooltip')
          : (undefined as string | undefined),
    },
    ...(stageBeforeTableau
      ? [
          {
            id: 'stagetableau',
            label: t('phases.tableau_closed'),
            icon: PHASE_ICONS.tableau,
            disabled: false,
            title: undefined as string | undefined,
          },
        ]
      : []),
    ...(hasDirectElimination || closedTableau
      ? [
          {
            id: 'tableau',
            label: closedTableau ? t('phases.tableau_closed') : t('phases.tableau'),
            icon: PHASE_ICONS.tableau,
            disabled: !closedTableau && !isTableauUnlocked && finalResults.length === 0,
            // Formule sans poule (tableau au rang d'entrée) : rien à terminer, le classement
            // d'entrée se valide
            title:
              !closedTableau && !isTableauUnlocked && finalResults.length === 0
                ? t(
                    tableauFirst
                      ? 'phases.tableau_locked_entry_tooltip'
                      : 'phases.tableau_locked_tooltip'
                  )
                : (undefined as string | undefined),
          },
        ]
      : []),
    {
      id: 'results',
      label: t('phases.results'),
      icon: PHASE_ICONS.results,
      disabled: isResultsLocked,
      title: isResultsLocked
        ? t('phases.results_locked_tooltip')
        : (undefined as string | undefined),
    },
    ...(refereeFeatureEnabled
      ? [
          {
            id: 'referees',
            label: t('phases.referees') || 'Arbitres',
            icon: PHASE_ICONS.referees,
            disabled: false,
            title: undefined as string | undefined,
            isSupplementary: true,
          },
        ]
      : []),
    ...(auditLogEnabled
      ? [
          {
            id: 'logs',
            label: t('phases.logs'),
            icon: PHASE_ICONS.logs,
            disabled: false,
            title: undefined as string | undefined,
            isSupplementary: true,
          },
        ]
      : []),
  ].filter(
    // Équipes : les phases individuelles (poules, tableau…) laissent place aux phases équipes
    p =>
      !isTeamEvent || isTeamPhase(p.id) || ['checkin', 'remote', 'logs', 'referees'].includes(p.id)
  );

  return {
    phaseOrder,
    phases,
    handleGoBack,
    canAdvanceFromPools,
    isLastPoolRound,
  };
}
