/**
 * BPM - Escrime - Competition Navigation Sub-component
 * Licensed under GPL-3.0
 */

import React, { useEffect, useId, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Swords,
  Target,
  Zap,
  Trophy,
  ScrollText,
  CalendarClock,
  Check,
  Lock,
  Settings,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Icon } from '../common/Icon';
import { Competition, MatchStatus, QuestPhaseConfig, Fencer } from '../../../shared/types';
import { Phase } from '../../hooks/useCompetitionSession';
import CoachMark from '../CoachMark';
import GuidedTour from '../GuidedTour';
import { usePhaseShortcuts } from './usePhaseShortcuts';
import { registerPhases } from './phaseRegistry';
import { phaseStepStates, nextBlockedReason, type PhaseStepState } from './phaseStepper';
import { Button } from '../common/Button';
import { countCompetitionBouts } from '../../../shared/domain/tableau/tableauBouts';
import { MIN_FENCERS_FOR_POOLS } from '../../../shared/domain/pools/poolOrchestration';
import { FencingMaskIcon } from '../common/FencingMaskIcon';
import { useTooltip } from '../useTooltip';

interface PhaseItem {
  id: string;
  label: string;
  icon: LucideIcon;
  disabled: boolean;
  title?: string;
  isSupplementary?: boolean;
}

interface PoolItem {
  isComplete: boolean;
  matches: Array<{ status: MatchStatus }>;
}

interface TableauMatchItem {
  round?: number;
  winner: unknown;
  fencerA: unknown;
  fencerB: unknown;
  isBye?: boolean;
  scoreA?: unknown;
  scoreB?: unknown;
}

interface PoolsNextAction {
  label: string;
  action: () => void;
}

interface PoolPrepLaunchItem {
  label: string;
  disabled: boolean;
  /** Pourquoi le lancement est impossible (bouton inactif qui le dit, #2638) */
  disabledReason?: string;
  action: () => void;
}

type Translate = (key: string, params?: { [key: string]: string | number }) => string;

/**
 * Étape de la barre des phases. Bloquée, elle reste atteignable au clavier et dit pourquoi :
 * le motif est sa description (lecteur d'écran) et s'affiche en infobulle au survol comme au
 * focus (#2638).
 */
const PhaseStep: React.FC<{
  phase: PhaseItem;
  state: PhaseStepState;
  active: boolean;
  highlighted: boolean;
  shortcut?: string;
  onSelect: () => void;
  t: Translate;
}> = ({ phase, state, active, highlighted, shortcut, onSelect, t }) => {
  const reasonId = useId();
  const reason = phase.disabled ? (phase.title ?? t('phases.unavailable')) : undefined;
  const tip = useTooltip<HTMLDivElement>(reason, 'bottom');
  return (
    <>
      <div
        ref={tip.triggerRef}
        data-state={state}
        className={`phase-step ${active ? 'phase-step-active' : ''} ${phase.disabled ? 'phase-step-disabled' : ''}${state === 'done' ? ' phase-step-completed' : ''}${highlighted ? ' tour-highlight' : ''}`}
        role="button"
        tabIndex={0}
        aria-current={active ? 'step' : undefined}
        aria-keyshortcuts={shortcut}
        aria-disabled={phase.disabled || undefined}
        aria-describedby={reason ? reasonId : undefined}
        onClick={() => !phase.disabled && onSelect()}
        onKeyDown={e => {
          tip.triggerProps.onKeyDown(e);
          if (!phase.disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onSelect();
          }
        }}
        onMouseEnter={tip.triggerProps.onMouseEnter}
        onMouseLeave={tip.triggerProps.onMouseLeave}
        onFocus={tip.triggerProps.onFocus}
        onBlur={tip.triggerProps.onBlur}
        title={reason ? undefined : (phase.title ?? phase.label)}
      >
        <span className="phase-step-number" aria-hidden="true">
          {state === 'done' ? (
            <Check size={12} />
          ) : state === 'blocked' ? (
            <Lock size={12} />
          ) : (
            <Icon icon={phase.icon} />
          )}
        </span>
        <span className="phase-step-label">{phase.label}</span>
        <span className="sr-only">{t(`phases.state_${state}`)}</span>
      </div>
      {/* Masqué, hors de l'étape : son texte reste son nom, le motif est lu comme description */}
      {reason && (
        <span id={reasonId} hidden>
          {reason}
        </span>
      )}
      {tip.portal}
    </>
  );
};

interface CompetitionNavProps {
  competition: Competition;
  phases: PhaseItem[];
  currentPhase: Phase;
  setCurrentPhase: (phase: Phase) => void;
  language: string;
  t: Translate;
  handleGoBack: () => void;
  handleGeneratePools: () => void;
  /** Libellé du bouton de l'appel (formule sans poules : classement d'entrée, ADR-0037) */
  generateLabelKey?: string;
  /** Appel inchangé depuis la préparation : « Aller à la préparation », sans régénérer (#1992) */
  checkinUnchanged?: boolean;
  poolsNextAction: PoolsNextAction | null;
  /** Classement : « Voir le tableau » entre « Retour » et « Journal » (#2008) */
  rankingTableauAction?: PoolsNextAction | null;
  poolPrepLaunch?: PoolPrepLaunchItem | null;
  questEnabled: boolean;
  questConfig: QuestPhaseConfig | undefined;
  fencers: Fencer[];
  getCheckedInFencers: () => Fencer[];
  pools: PoolItem[];
  tableauMatches: TableauMatchItem[];
  /** Consolantes du mode « toutes les places » (décompte des matchs, #1817) */
  consolationBrackets?: Array<{ matches: TableauMatchItem[] }>;
  /** Consolantes créées par le moteur (décompte des matchs, docs/adr/0078) */
  plates?: Array<{ matches: TableauMatchItem[] }>;
  playAllPositions?: boolean;
  /** Raccourci vers le tableau de bord analytique, onglet Organisation (#1817) */
  onOpenPlanning?: () => void;
  /** Engrenage avant l'appel : page Organisation (plan de salle, feuille de route) */
  onOpenOrganization?: () => void;
  /** Pastille sur l'engrenage : incidents et améliorations non traités (Notes & retours) */
  organizationBadge?: number;
  /** Compétition par équipes : l'appel mène à la composition des équipes (#1085) */
  isTeamEvent?: boolean;
  /** Compétition chargée : le parcours guidé (#1305) peut se proposer */
  tourReady?: boolean;
  /** Saisie distante active (étape « Saisie distante » du parcours guidé) */
  remoteActive?: boolean;
  poolsLaunched?: boolean;
}

const CompetitionNavComponent: React.FC<CompetitionNavProps> = ({
  competition,
  phases,
  currentPhase,
  setCurrentPhase,
  t,
  handleGoBack,
  handleGeneratePools,
  generateLabelKey,
  checkinUnchanged = false,
  poolsNextAction,
  rankingTableauAction = null,
  poolPrepLaunch,
  questEnabled,
  questConfig,
  fencers,
  getCheckedInFencers,
  pools,
  tableauMatches,
  consolationBrackets = [],
  plates = [],
  playAllPositions = false,
  onOpenPlanning,
  onOpenOrganization,
  organizationBadge = 0,
  isTeamEvent = false,
  tourReady = false,
  remoteActive = false,
  poolsLaunched = false,
}) => {
  const [tourHighlightPhase, setTourHighlightPhase] = useState<string | null>(null);
  usePhaseShortcuts(phases, currentPhase, id => setCurrentPhase(id as Phase));
  // Publie les phases pour la palette de commandes (Ctrl+K)
  useEffect(
    () =>
      registerPhases({
        phases,
        currentId: currentPhase,
        select: id => setCurrentPhase(id as Phase),
      }),
    [phases, currentPhase, setCurrentPhase]
  );
  // Dernière étape du flow visitée : référence d'avancement quand Historique/Arbitres est actif (#1650)
  const [lastFlowPhase, setLastFlowPhase] = useState<string | undefined>(undefined);
  const onFlowPhase = !phases.find(p => p.id === currentPhase)?.isSupplementary;
  if (onFlowPhase && lastFlowPhase !== currentPhase) setLastFlowPhase(currentPhase);
  const stepStates = phaseStepStates(
    phases,
    currentPhase,
    onFlowPhase ? currentPhase : lastFlowPhase
  );
  const blockedReason = nextBlockedReason(phases, currentPhase);
  // Tableau principal + compétition complète en « toutes les places » (#1817)
  const competitionBouts = countCompetitionBouts(
    tableauMatches,
    consolationBrackets,
    playAllPositions
  );
  const tableauBouts = competitionBouts.main;
  // Consolante (docs/adr/0078) : décompte à part du tableau
  const plateBouts = countCompetitionBouts([], [], false, plates);
  return (
    <>
      {tourReady && !isTeamEvent && (
        <GuidedTour
          t={t}
          onHighlightPhase={setTourHighlightPhase}
          fencersCount={fencers.length}
          checkedInCount={getCheckedInFencers().length}
          pools={pools}
          tableauMatchesCount={tableauMatches.length}
          tableauFinishedMatches={
            tableauMatches.filter(m => !m.isBye && m.scoreA != null && m.scoreB != null).length
          }
          remoteActive={remoteActive}
          poolsLaunched={poolsLaunched}
          prepOpen={currentPhase === 'poolprep'}
        />
      )}
      {/* Navigation */}
      <div className="phase-nav" role="navigation" aria-label={competition.title}>
        {onOpenOrganization && (
          <>
            <button
              type="button"
              className="phase-nav-org"
              data-testid="open-organization"
              onClick={onOpenOrganization}
              title={t('competitionNav.organization')}
              aria-label={t('competitionNav.organization')}
            >
              <Settings size={16} aria-hidden="true" />
              {organizationBadge > 0 && (
                <span className="phase-nav-org-badge" data-testid="organization-badge">
                  {organizationBadge}
                </span>
              )}
            </button>
            <div className="phase-step-connector" />
          </>
        )}
        {phases.map((phase, index) => (
          <React.Fragment key={phase.id}>
            <PhaseStep
              phase={phase}
              state={stepStates[index]}
              active={currentPhase === phase.id}
              highlighted={tourHighlightPhase === phase.id && currentPhase !== phase.id}
              shortcut={index < 8 ? `Control+${index + 1}` : undefined}
              onSelect={() => setCurrentPhase(phase.id as Phase)}
              t={t}
            />
            {index < phases.length - 1 && (
              <div
                className={`phase-step-connector${!phase.disabled && !phases[index + 1]?.disabled ? ' connector-done' : ''}`}
              />
            )}
          </React.Fragment>
        ))}
        <div className="competition-nav-1">
          {currentPhase !== 'checkin' && (
            <Button className="btn-icon-label" onClick={handleGoBack}>
              <ChevronLeft size={15} /> {t('competitionNav.back')}
            </Button>
          )}
          {currentPhase === 'checkin' &&
            !isTeamEvent &&
            questEnabled &&
            !questConfig?.hasPreliminaryPools && (
              <Button
                variant="primary"
                className="btn-icon-label"
                onClick={() => setCurrentPhase('quest')}
                disabledReason={
                  getCheckedInFencers().length < 2 &&
                  t('disabledReason.min_checked_in', {
                    n: 2,
                    count: getCheckedInFencers().length,
                  })
                }
              >
                {t('competitionNav.quest')} <ChevronRight size={15} />
              </Button>
            )}
          {currentPhase === 'checkin' && isTeamEvent && (
            <Button
              variant="primary"
              className="btn-icon-label"
              onClick={() => setCurrentPhase('teams')}
            >
              {t('teams.toCompose')} <ChevronRight size={15} />
            </Button>
          )}
          {currentPhase === 'checkin' &&
            !isTeamEvent &&
            (!questEnabled || questConfig?.hasPreliminaryPools) && (
              <CoachMark
                id="generate-pools"
                dismissLabel={t('competitionNav.coach_dismiss')}
                message={t('competitionNav.generate_hint')}
                position="bottom"
              >
                <Button
                  variant="primary"
                  className="btn-icon-label"
                  data-tour="generate-pools"
                  onClick={handleGeneratePools}
                  disabledReason={
                    getCheckedInFencers().length < MIN_FENCERS_FOR_POOLS &&
                    t('disabledReason.min_checked_in', {
                      n: MIN_FENCERS_FOR_POOLS,
                      count: getCheckedInFencers().length,
                    })
                  }
                  title={
                    getCheckedInFencers().length === fencers.length && fencers.length > 0
                      ? t('competitionNav.all_checked_in')
                      : undefined
                  }
                  style={
                    getCheckedInFencers().length === fencers.length &&
                    fencers.length >= MIN_FENCERS_FOR_POOLS
                      ? { background: '#16a34a', borderColor: '#15803d' }
                      : undefined
                  }
                >
                  {t(
                    generateLabelKey ??
                      (pools.length === 0
                        ? 'competitionNav.generate'
                        : checkinUnchanged
                          ? 'competitionNav.goto_prep'
                          : 'competitionNav.regenerate')
                  )}
                  {getCheckedInFencers().length < MIN_FENCERS_FOR_POOLS && (
                    <span className="btn-count-hint">
                      {getCheckedInFencers().length}/{MIN_FENCERS_FOR_POOLS}
                    </span>
                  )}
                  <ChevronRight size={15} />
                </Button>
              </CoachMark>
            )}
          {currentPhase === 'poolprep' && poolPrepLaunch && (
            <Button
              variant="primary"
              className="btn-icon-label"
              data-tour="launch-pools"
              onClick={poolPrepLaunch.action}
              disabledReason={
                poolPrepLaunch.disabled &&
                (poolPrepLaunch.disabledReason ?? t('disabledReason.pool_min_fencers'))
              }
            >
              {poolPrepLaunch.label} <ChevronRight size={15} />
            </Button>
          )}
          {currentPhase === 'pools' && poolsNextAction && (
            <CoachMark
              id="pools-next-action"
              dismissLabel={t('competitionNav.coach_dismiss')}
              message={t('competitionNav.next_step_hint')}
              position="bottom"
            >
              <Button variant="primary" data-tour="view-ranking" onClick={poolsNextAction.action}>
                {poolsNextAction.label}
              </Button>
            </CoachMark>
          )}
          {currentPhase === 'ranking' && rankingTableauAction && (
            <Button
              variant="primary"
              className="btn-icon-label"
              data-tour="go-tableau"
              onClick={rankingTableauAction.action}
            >
              {rankingTableauAction.label.replace(/\s*→$/, '')} <ChevronRight size={15} />
            </Button>
          )}
          {onOpenPlanning &&
            ((currentPhase === 'pools' && pools.length > 0) ||
              (currentPhase === 'tableau' && tableauMatches.length > 0)) && (
              <Button
                className="btn-icon-label"
                onClick={onOpenPlanning}
                title={t('analytics.tab_organisation')}
                style={{ fontSize: '0.8rem', padding: '0.3rem 0.6rem' }}
              >
                <CalendarClock size={14} /> {t('competitionNav.planning')}
              </Button>
            )}
          <Button
            className={`btn-icon-label${currentPhase === 'logs' ? ' btn-active' : ''}`}
            onClick={() => setCurrentPhase(currentPhase === 'logs' ? 'checkin' : 'logs')}
            title={t('competitionNav.log_title')}
            style={{ fontSize: '0.8rem', padding: '0.3rem 0.6rem' }}
          >
            <ScrollText size={14} /> {t('competitionNav.log')}
          </Button>
        </div>
      </div>

      {blockedReason && (
        <div className="phase-nav-reason" role="status">
          <Lock size={13} aria-hidden="true" /> <strong>{blockedReason.label}</strong> :{' '}
          {blockedReason.reason}
        </div>
      )}

      {/* Stats bar */}
      {(pools.length > 0 || tableauMatches.length > 0 || fencers.length > 0) && (
        <div className="comp-stats-bar">
          <div className="comp-stats-bar-item">
            <span className="comp-stats-bar-icon">
              <FencingMaskIcon size={16} />
            </span>
            <span>
              {t('competitionNav.fencers', { a: getCheckedInFencers().length, b: fencers.length })}
            </span>
          </div>
          {pools.length > 0 && (
            <>
              <div className="comp-stats-bar-sep" />
              <div className="comp-stats-bar-item">
                <span className="comp-stats-bar-icon">
                  <Target size={13} />
                </span>
                <span>
                  {t('competitionNav.pools', {
                    a: pools.filter(p => p.isComplete).length,
                    b: pools.length,
                  })}
                </span>
              </div>
              <div className="comp-stats-bar-sep" />
              <div className="comp-stats-bar-item">
                <span className="comp-stats-bar-icon">
                  <Zap size={13} />
                </span>
                <span>
                  {t('competitionNav.matches', {
                    a: pools.reduce(
                      (s, p) => s + p.matches.filter(m => m.status === MatchStatus.FINISHED).length,
                      0
                    ),
                    b: pools.reduce((s, p) => s + p.matches.length, 0),
                  })}
                </span>
              </div>
            </>
          )}
          {tableauMatches.length > 0 && (
            <>
              <div className="comp-stats-bar-sep" />
              <div className="comp-stats-bar-item">
                <span className="comp-stats-bar-icon">
                  <Trophy size={13} />
                </span>
                <span>
                  {t('competitionNav.tableau', {
                    a: tableauBouts.done,
                    b: tableauBouts.total,
                  })}
                </span>
              </div>
              {competitionBouts.allPlaces && (
                <>
                  <div className="comp-stats-bar-sep" />
                  <div
                    className="comp-stats-bar-item"
                    title={t('competitionNav.all_places_title')}
                    data-testid="stats-all-places"
                  >
                    <span className="comp-stats-bar-icon">
                      <Swords size={13} />
                    </span>
                    <span>
                      {t('competitionNav.all_places', {
                        a: competitionBouts.done,
                        b: competitionBouts.total,
                      })}
                    </span>
                  </div>
                </>
              )}
              {plateBouts.total > 0 && (
                <>
                  <div className="comp-stats-bar-sep" />
                  <div className="comp-stats-bar-item" data-testid="stats-plate">
                    <span className="comp-stats-bar-icon">
                      <Swords size={13} />
                    </span>
                    <span>
                      {t('competitionNav.plate', { a: plateBouts.done, b: plateBouts.total })}
                    </span>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
};

const CompetitionNav = React.memo(CompetitionNavComponent);
export default CompetitionNav;
