/**
 * BPM - Escrime - Préparation des poules : ligne d’un tireur (#2200)
 * Licensed under GPL-3.0
 */
import React from 'react';
import type { Fencer } from '../../../shared/types';
import type { SeparationCriterionKey } from '../../../shared/domain/pools/poolDistribution';
import { formatFencerName, primaryValueOf, shortClub } from './poolPrepHelpers';
import type { DraggedFencer, DropTarget, PoolPrepViewProps } from './types';
import { useTranslation } from '../../hooks/useTranslation';

interface PrepFencerRowProps {
  fencer: Fencer;
  fencerIndex: number;
  /** Effectif de la poule */
  fencerCount: number;
  poolIndex: number;
  locked: boolean;
  namesSwapped: boolean;
  clubConflicts: Map<string, number>;
  primaryKey: SeparationCriterionKey | undefined;
  primaryConflicts: Map<string, number>;
  draggedFencer: DraggedFencer | null;
  dropTarget: DropTarget | null;
  setDropTarget: (target: DropTarget) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: (e: React.DragEvent, index: number) => void;
  fencerDisplay: PoolPrepViewProps['fencerDisplay'];
  positionOf: PoolPrepViewProps['positionOf'];
}

export const PrepFencerRow: React.FC<PrepFencerRowProps> = ({
  fencer,
  fencerIndex,
  fencerCount,
  poolIndex,
  locked,
  namesSwapped,
  clubConflicts,
  primaryKey,
  primaryConflicts,
  draggedFencer,
  dropTarget,
  setDropTarget,
  onDragStart,
  onDragEnd,
  onDrop,
  fencerDisplay,
  positionOf,
}) => {
  const { t } = useTranslation();
  const hasClubConflict = fencer.club ? clubConflicts.has(fencer.club.trim()) : false;
  // Pastille = critère de priorité 1, en orange s'il est en conflit (#1440)
  const pillValue = primaryValueOf(primaryKey, fencer)?.trim();
  const hasPrimaryConflict = !!primaryKey && !!pillValue && primaryConflicts.has(pillValue);
  const display = fencerDisplay?.(fencer);
  return (
    <div
      draggable={!locked}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={e => {
        e.preventDefault();
        e.stopPropagation();
        if (locked) return;
        const r = e.currentTarget.getBoundingClientRect();
        const index = e.clientY < r.top + r.height / 2 ? fencerIndex : fencerIndex + 1;
        if (dropTarget?.poolIndex !== poolIndex || dropTarget.index !== index) {
          setDropTarget({ poolIndex, index });
        }
      }}
      onDrop={e => onDrop(e, dropTarget?.index ?? fencerIndex)}
      className={`pool-prep-fencer-row${draggedFencer?.fencer.id === fencer.id ? ' pool-prep-fencer-row-dragging' : ''}${dropTarget?.poolIndex === poolIndex && dropTarget.index === fencerIndex ? ' drop-before' : ''}${dropTarget?.poolIndex === poolIndex && dropTarget.index === fencerIndex + 1 && fencerIndex === fencerCount - 1 ? ' drop-after' : ''}`}
    >
      {!locked && <span className="pool-prep-drag-handle">⠿</span>}
      <span className="pool-prep-position">{positionOf?.(fencer) ?? fencerIndex + 1}</span>
      <span className="is-b2764b">
        {display ? display.label : formatFencerName(fencer, namesSwapped)}
      </span>
      {fencer.ranking != null && fencer.ranking > 0 && (
        <span className="pool-prep-ranking" title={t('pools.prep_initial_ranking')}>
          #{fencer.ranking}
        </span>
      )}
      {display?.pill && (
        <span
          className={`pool-prep-club-pill${hasClubConflict ? ' conflict' : ''}`}
          title={display.pillTitle ?? display.pill}
        >
          {display.pill}
        </span>
      )}
      {!display && pillValue && (
        <span
          className={`pool-prep-club-pill${hasPrimaryConflict ? ' conflict' : ''}`}
          title={[fencer.club, fencer.region, fencer.nationality].filter(Boolean).join(' — ')}
        >
          {primaryKey && primaryKey !== 'byClub' ? pillValue : shortClub(pillValue)}
        </span>
      )}
    </div>
  );
};
