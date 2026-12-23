/**
 * BPM - Escrime - Préparation des poules : conflits de séparation (#2200)
 * Licensed under GPL-3.0
 */
import React from 'react';
import type { SeparationCriterionKey } from '../../../shared/domain/pools/poolDistribution';
import { Button } from '../common/Button';
import { CRITERION_NOUN } from './poolPrepHelpers';
import { useTranslation } from '../../hooks/useTranslation';

interface PrepConflictSummaryProps {
  conflictSummary: Array<{ key: SeparationCriterionKey; current: number; min: number }>;
  locked: boolean;
  canOptimize: boolean;
  onOptimize: () => void;
}

export const PrepConflictSummary: React.FC<PrepConflictSummaryProps> = ({
  conflictSummary,
  locked,
  canOptimize,
  onOptimize,
}) => {
  const { t } = useTranslation();
  return (
    <div className="pool-prep-conflict-summary">
      {conflictSummary.map(c => (
        <span
          key={c.key}
          className={c.current > c.min ? 'over' : undefined}
          title={t('pools.prep_conflicts_title', {
            crit: t(CRITERION_NOUN[c.key]),
            n: c.current,
            min: c.min,
          })}
        >
          {t(CRITERION_NOUN[c.key])} {c.current}
          <span className="is-bfc11c"> / min {c.min}</span>
        </span>
      ))}
      {!locked && (
        <Button
          className="is-8ee77f"
          onClick={onOptimize}
          disabledReason={!canOptimize && t('pools.prep_optimize_min')}
          title={t('pools.prep_optimize_title')}
        >
          {t('pools.prep_optimize')}
        </Button>
      )}
    </div>
  );
};
