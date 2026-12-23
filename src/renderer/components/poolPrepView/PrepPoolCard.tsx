/**
 * BPM - Escrime - Préparation des poules : carte d’une poule (#2200)
 * Licensed under GPL-3.0
 */
import React from 'react';
import { TriangleAlert } from 'lucide-react';
import type { Fencer, Pool, Referee } from '../../../shared/types';
import type { PoolBoutOrderMode } from '../../../shared/domain/pools/poolBoutOrder';
import { Icon } from '../common/Icon';
import { PrepPoolStrips, type usePrepStrips } from '../pool/PrepPoolStrips';
import { PrepBoutBadge } from './PrepBoutBadge';
import { PrepFencerRow } from './PrepFencerRow';
import { PrepPoolReferees } from './PrepPoolReferees';
import {
  POOL_ACCENTS,
  POOL_ACCENT_BGS,
  formatConflicts,
  getActiveCriteria,
  getPoolAvgRanking,
  getPoolConflicts,
  isCriterionEnabled,
  primaryKeyOf,
  primaryValueOf,
  shortClub,
} from './poolPrepHelpers';
import type { DraggedFencer, DropTarget, PoolPrepViewProps, SeparationCriterion } from './types';
import { useTranslation } from '../../hooks/useTranslation';

interface PrepPoolCardProps {
  pool: Pool;
  poolIndex: number;
  pools: Pool[];
  separationCriteria: SeparationCriterion[];
  minFencersPerPool: number;
  maxFencersPerPool: number;
  locked: boolean;
  frozen: boolean;
  expertMode: boolean;
  stripRefereeEditable: boolean;
  competitionId: string | undefined;
  prepStrips: ReturnType<typeof usePrepStrips>;
  refereeWarning: (pool: Pool, referee: Referee) => string | undefined;
  onOpenReferees: (poolIndex: number) => void;
  customMatchOrder: PoolPrepViewProps['customMatchOrder'];
  boutOrderMode: PoolBoutOrderMode;
  namesSwapped: boolean;
  draggedFencer: DraggedFencer | null;
  setDraggedFencer: (dragged: DraggedFencer | null) => void;
  dropTarget: DropTarget | null;
  setDropTarget: (target: DropTarget | null) => void;
  onDragStartFencer: (fencer: Fencer, poolIndex: number) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent, poolIndex: number, targetIndex?: number) => void;
  fencerDisplay: PoolPrepViewProps['fencerDisplay'];
  positionOf: PoolPrepViewProps['positionOf'];
}

export const PrepPoolCard: React.FC<PrepPoolCardProps> = ({
  pool,
  poolIndex,
  pools,
  separationCriteria,
  minFencersPerPool,
  maxFencersPerPool,
  locked,
  frozen,
  expertMode,
  stripRefereeEditable,
  competitionId,
  prepStrips,
  refereeWarning,
  onOpenReferees,
  customMatchOrder,
  boutOrderMode,
  namesSwapped,
  draggedFencer,
  setDraggedFencer,
  dropTarget,
  setDropTarget,
  onDragStartFencer,
  onDragOver,
  onDrop,
  fencerDisplay,
  positionOf,
}) => {
  const { t } = useTranslation();
  const primaryKey = primaryKeyOf(separationCriteria);
  const accent = POOL_ACCENTS[poolIndex % POOL_ACCENTS.length];
  const accentBg = POOL_ACCENT_BGS[poolIndex % POOL_ACCENT_BGS.length];
  const clubConflicts = isCriterionEnabled(separationCriteria, 'byClub')
    ? getPoolConflicts(pools, pool, f => f.club)
    : new Map<string, number>();
  const regionConflicts = isCriterionEnabled(separationCriteria, 'byRegion')
    ? getPoolConflicts(pools, pool, f => f.region)
    : new Map<string, number>();
  const primaryConflicts = primaryKey
    ? getPoolConflicts(pools, pool, f => primaryValueOf(primaryKey, f))
    : new Map<string, number>();
  const topClubConflict = [...clubConflicts.entries()].sort((a, b) => b[1] - a[1])[0];
  const avgRanking = getPoolAvgRanking(pool);
  const isOutOfRange =
    pools.length > 1 &&
    (pool.fencers.length < minFencersPerPool || pool.fencers.length > maxFencersPerPool);

  return (
    <div
      onDragOver={onDragOver}
      onDrop={e => onDrop(e, poolIndex)}
      className={`pool-prep-card${draggedFencer?.poolIndex === poolIndex ? ' pool-prep-card-active' : ''}`}
      style={{ '--pool-accent': accent, '--pool-accent-bg': accentBg } as React.CSSProperties}
    >
      <div className="pool-prep-card-header u-row-between">
        <div className="is-5c17a8 pool-prep-card-title">
          <h3
            style={{
              fontSize: '0.95rem',
              fontWeight: 700,
              margin: 0,
              color: accent,
              whiteSpace: 'nowrap',
            }}
          >
            {t('pools.prep_pool_n', { n: pool.number })}
          </h3>
          {pools.length === 1 && (
            <span className="pool-prep-badge-unique">{t('pools.prep_unique')}</span>
          )}
          {topClubConflict && (
            <span
              className="pool-prep-conflict-warning"
              title={t('pools.prep_same_club', { list: formatConflicts(clubConflicts) })}
            >
              <Icon icon={TriangleAlert} /> {topClubConflict[1]}× {shortClub(topClubConflict[0])}
              {clubConflicts.size > 1 && ` +${clubConflicts.size - 1}`}
            </span>
          )}
          {regionConflicts.size > 0 && (
            <span
              className="pool-prep-conflict-warning"
              title={t('pools.prep_same_region', {
                list: formatConflicts(regionConflicts),
              })}
            >
              {t('pools.prep_region_warn')}
            </span>
          )}
          {!customMatchOrder && (
            <PrepBoutBadge
              pool={pool}
              criteria={getActiveCriteria(separationCriteria)}
              boutOrderMode={boutOrderMode}
            />
          )}
        </div>
        <div className="u-row pool-prep-card-meta">
          {avgRanking != null && (
            <span className="pool-prep-strength" title={t('pools.prep_avg_ranking_title')}>
              {t('pools.prep_avg', { n: avgRanking })}
            </span>
          )}
          <PrepPoolStrips
            pool={pool}
            index={poolIndex}
            expertMode={expertMode}
            editable={stripRefereeEditable}
            frozen={frozen}
            strips={prepStrips}
          />
          <span className={`pool-prep-count-badge${isOutOfRange ? ' danger' : ''}`}>
            {pool.fencers.length}
          </span>
        </div>
      </div>

      {(competitionId || (pool.referees?.length ?? 0) > 0) && (
        <PrepPoolReferees
          pool={pool}
          stripCount={prepStrips.prepared[poolIndex]?.length ?? 1}
          canAssign={!!competitionId && stripRefereeEditable}
          onOpen={() => onOpenReferees(poolIndex)}
          refereeWarning={refereeWarning}
        />
      )}

      <div className="is-146dad">
        {pool.fencers.map((fencer, fencerIndex) => (
          <PrepFencerRow
            key={fencer.id}
            fencer={fencer}
            fencerIndex={fencerIndex}
            fencerCount={pool.fencers.length}
            poolIndex={poolIndex}
            locked={locked}
            namesSwapped={namesSwapped}
            clubConflicts={clubConflicts}
            primaryKey={primaryKey}
            primaryConflicts={primaryConflicts}
            draggedFencer={draggedFencer}
            dropTarget={dropTarget}
            setDropTarget={setDropTarget}
            onDragStart={() => onDragStartFencer(fencer, poolIndex)}
            onDragEnd={() => {
              setDraggedFencer(null);
              setDropTarget(null);
            }}
            onDrop={(e, index) => onDrop(e, poolIndex, index)}
            fencerDisplay={fencerDisplay}
            positionOf={positionOf}
          />
        ))}
      </div>

      {pool.fencers.length === 0 && !locked && (
        <div className="is-ac92cf">{t('pools.prep_drop_here')}</div>
      )}
    </div>
  );
};
