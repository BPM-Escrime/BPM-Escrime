/**
 * BPM - Escrime - Pool Preparation View Component
 * Allows configuring pools before starting matches
 * État et actions : poolPrepView/usePoolPrep ; blocs : poolPrepView/ (#2200).
 * Licensed under GPL-3.0
 */

import React, { useState } from 'react';
import PoolMatchOrderModal from './pool/PoolMatchOrderModal';
import { PrepRefereeModal } from './pool/PrepRefereeModal';
import { useTranslation } from '../hooks/useTranslation';
import { Button } from './common/Button';
import { SkipForward, UserRound } from 'lucide-react';
import { Icon } from './common/Icon';
import { usePoolPrep } from './poolPrepView/usePoolPrep';
import { usePrepPreferences } from './poolPrepView/usePrepPreferences';
import { PrepFrozenBanner } from './poolPrepView/PrepFrozenBanner';
import { PrepPoolCountControls } from './poolPrepView/PrepPoolCountControls';
import { PrepSeparationCriteria } from './poolPrepView/PrepSeparationCriteria';
import { PrepConflictSummary } from './poolPrepView/PrepConflictSummary';
import { PrepPoolCard } from './poolPrepView/PrepPoolCard';
import { PrepFooter } from './poolPrepView/PrepFooter';
import type { PoolPrepViewProps } from './poolPrepView/types';

export type { PoolPrepDraft, PoolPrepFrozen, PoolPrepLaunchAction } from './poolPrepView/types';

const PoolPrepView: React.FC<PoolPrepViewProps> = props => {
  const {
    fencers,
    competitionId: launchCompetitionId,
    refereePlanning = true,
    expertMode = false,
    frozen,
    onCancelReprepare,
    onLaunchActionChange,
    customDistribution,
    customMatchOrder,
    boutOrderMode = 'fie',
    fencerDisplay,
    positionOf,
  } = props;
  const { t } = useTranslation();
  const prep = usePoolPrep(props);
  const { namesSwapped, toggleNamesSwapped, hintDismissed, dismissHint } = usePrepPreferences();
  const [showMatchOrderModal, setShowMatchOrderModal] = useState(false);
  const {
    locked,
    pools,
    poolCount,
    minFencersPerPool,
    maxFencersPerPool,
    competitionId,
    settingsUnknown,
    conflictSummary,
    stats,
    unplacedCount,
    hasConflictWarning,
    preparedStrips,
  } = prep;
  const {
    competitionReferees,
    proposing,
    setPoolReferees,
    refereeWarning,
    refereeModalIndex,
    setRefereeModalIndex,
    refereeModalPool,
    handleProposeReferees,
  } = prep.referees;

  return (
    <>
      <div className="is-b80bf3">
        {/* Configuration Panel */}
        <div className="pool-prep-config is-73233b">
          {frozen && (
            <PrepFrozenBanner
              frozen={frozen}
              count={pools.length}
              launchedSizes={prep.launchedSizes}
              minFencersPerPool={minFencersPerPool}
              maxFencersPerPool={maxFencersPerPool}
              settingsUnknown={settingsUnknown}
            />
          )}
          {/* Pool count stepper */}
          {!locked && (
            <PrepPoolCountControls
              fencerCount={fencers.length}
              poolCount={poolCount}
              suggestedPoolCount={prep.suggestedPoolCount}
              minFencersPerPool={minFencersPerPool}
              maxFencersPerPool={maxFencersPerPool}
              sizeBounds={prep.sizeBounds}
              onPoolCountChange={prep.handlePoolCountChange}
              onMinChange={prep.handleMinFencersChange}
              onMaxChange={prep.handleMaxFencersChange}
            />
          )}

          {/* Separation pill toggles with drag-and-drop priority */}
          {!customDistribution && !settingsUnknown && (
            <PrepSeparationCriteria
              separationCriteria={prep.separationCriteria}
              locked={locked}
              byRank={prep.byRank}
              onChange={prep.applyCriteria}
            />
          )}

          <Button
            className="is-e39735"
            onClick={() => setShowMatchOrderModal(true)}
            title={t('pools.prep_match_order_title')}
          >
            {t('pools.prep_match_order')}
          </Button>

          {!refereePlanning && launchCompetitionId && poolCount > 0 && (
            <p className="pool-prep-referee-hint">{t('pools.prep_referee_after_launch')}</p>
          )}
          {competitionId && poolCount > 0 && !locked && (
            <Button
              className="is-e39735"
              onClick={handleProposeReferees}
              disabled={proposing}
              disabledReason={pools.length === 0 && t('disabledReason.no_pool')}
              title={t('pools.prep_referee_propose_title')}
            >
              {t('pools.prep_referee_propose')}
            </Button>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={toggleNamesSwapped}
            aria-label={t('pools.prep_swap_names')}
            aria-pressed={namesSwapped}
            title={t('pools.prep_swap_names_title')}
            icon={<Icon icon={UserRound} />}
            className={`pool-prep-swap-names${namesSwapped ? ' active' : ''}`}
          />

          {conflictSummary.length > 0 && pools.length > 1 && !settingsUnknown && (
            <PrepConflictSummary
              conflictSummary={conflictSummary}
              locked={locked}
              canOptimize={prep.canOptimize}
              onOptimize={prep.handleOptimize}
            />
          )}

          <div className="pool-prep-stats-badge is-538764">
            <span className="is-e65801">
              {t('pools.prep_pools', { count: pools.length })} ·{' '}
              {t('pools.prep_fencers', { count: fencers.length })}
            </span>
            <span className="is-7718ed">
              {t('pools.prep_stats', { min: stats.min, max: stats.max, avg: stats.avg })}
            </span>
          </div>
          {unplacedCount > 0 && (
            <div className="pool-prep-unplaced" role="status">
              {t('pools.prep_unplaced', { count: unplacedCount })}
            </div>
          )}
        </div>

        {/* Pools Grid */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: poolCount === 0 ? 'flex' : 'grid',
            gridTemplateColumns:
              poolCount === 0
                ? undefined
                : `repeat(auto-fill, minmax(${hasConflictWarning ? 360 : 280}px, 1fr))`,
            alignItems: poolCount === 0 ? 'center' : undefined,
            justifyContent: poolCount === 0 ? 'center' : undefined,
            gap: '1rem',
            padding: '0.5rem',
          }}
        >
          {poolCount === 0 ? (
            <div className="is-4019f6">
              <div className="is-a4f6e6">
                <Icon icon={SkipForward} />
              </div>
              <div className="is-fa1333">{t('pools.prep_no_pool')}</div>
              <div className="is-27895a">{t('pools.prep_no_pool_hint')}</div>
            </div>
          ) : null}

          {pools.map((pool, poolIndex) => (
            <PrepPoolCard
              key={pool.id}
              pool={pool}
              poolIndex={poolIndex}
              pools={pools}
              separationCriteria={prep.separationCriteria}
              minFencersPerPool={minFencersPerPool}
              maxFencersPerPool={maxFencersPerPool}
              locked={locked}
              frozen={!!frozen}
              expertMode={expertMode}
              stripRefereeEditable={prep.stripRefereeEditable}
              competitionId={competitionId}
              prepStrips={prep.prepStrips}
              refereeWarning={refereeWarning}
              onOpenReferees={setRefereeModalIndex}
              customMatchOrder={customMatchOrder}
              boutOrderMode={boutOrderMode}
              namesSwapped={namesSwapped}
              draggedFencer={prep.draggedFencer}
              setDraggedFencer={prep.setDraggedFencer}
              dropTarget={prep.dropTarget}
              setDropTarget={prep.setDropTarget}
              onDragStartFencer={prep.handleDragStart}
              onDragOver={prep.handleDragOver}
              onDrop={prep.handleDrop}
              fencerDisplay={fencerDisplay}
              positionOf={positionOf}
            />
          ))}
        </div>

        {/* Instructions (masquables) */}
        {!hintDismissed && !locked && (
          <div className="pool-prep-hint">
            <span>{t('pools.prep_hint')}</span>
            <button
              className="pool-prep-hint-close"
              onClick={dismissHint}
              aria-label={t('pools.prep_hide_help')}
              title={t('pools.prep_hide_help')}
            >
              ×
            </button>
          </div>
        )}

        {/* Footer */}
        <PrepFooter
          locked={locked}
          canRestore={prep.canRestore()}
          timeSinceLastChange={prep.timeSinceLastChange}
          onRestore={prep.handleRestore}
          onCancelReprepare={onCancelReprepare}
          showLaunch={!onLaunchActionChange}
          onLaunch={prep.handleLaunch}
          launchDisabled={prep.launchDisabled}
          launchDisabledReason={prep.launchDisabledReason}
          launchLabel={prep.launchLabel}
        />
      </div>
      {showMatchOrderModal && <PoolMatchOrderModal onClose={() => setShowMatchOrderModal(false)} />}
      {refereeModalPool && refereeModalIndex != null && (
        <PrepRefereeModal
          pool={refereeModalPool}
          competitionReferees={competitionReferees}
          // Poule dédoublée : sur chaque piste son P puis ses A (docs/adr/0074 §5)
          strips={preparedStrips[refereeModalIndex]}
          refereeWarning={referee => refereeWarning(refereeModalPool, referee)}
          onApply={picks => {
            if (frozen) {
              // Poule lancée : écrite par le moteur, comme dans l'onglet Poules (ADR-0066) ;
              // affichée d'après l'état relu (initialPools), jamais avant la réponse
              const pool = pools[refereeModalIndex];
              if (pool) frozen.onRefereesChange?.(pool.id, picks);
            } else setPoolReferees(refereeModalIndex, picks);
            setRefereeModalIndex(null);
          }}
          onClose={() => setRefereeModalIndex(null)}
        />
      )}
    </>
  );
};

export default React.memo(PoolPrepView);
