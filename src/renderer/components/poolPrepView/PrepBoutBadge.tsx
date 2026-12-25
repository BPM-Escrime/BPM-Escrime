/**
 * BPM - Escrime - Préparation des poules : table des matchs retenue (#1964) (#2200)
 * Licensed under GPL-3.0
 */
import React from 'react';
import type { Pool } from '../../../shared/types';
import type { SeparationCriterionKey } from '../../../shared/domain/pools/poolDistribution';
import { planPoolBouts, type PoolBoutOrderMode } from '../../../shared/domain/pools/poolBoutOrder';
import { useTranslation } from '../../hooks/useTranslation';

interface PrepBoutBadgeProps {
  pool: Pool;
  criteria: SeparationCriterionKey[];
  boutOrderMode: PoolBoutOrderMode;
}

/** Table retenue et coéquipiers placés (o.70), ex. « Ordre trio (poule de 7) » (#1964) */
export const PrepBoutBadge: React.FC<PrepBoutBadgeProps> = ({ pool, criteria, boutOrderMode }) => {
  const { t } = useTranslation();
  const plan = planPoolBouts(pool.fencers, criteria, {
    mode: boutOrderMode,
    keepPositions: true,
  });
  if (plan.table === 'waves' || (plan.table === 'standard' && plan.groups.length === 0))
    return null;
  const detail = plan.groups
    .map(g => t('matchOrder.group', { value: g.value, positions: g.positions.join(', ') }))
    .join(' · ');
  // Ligne à part, sous l'en-tête : ne recouvre ni le titre ni les pistes (#2300, point 6)
  return (
    <div className="pool-prep-card-subtitle">
      <span
        className="pool-prep-badge-unique pool-prep-badge-order"
        title={detail || undefined}
        data-testid="pool-bout-table"
      >
        {t(`matchOrder.table_${plan.table}`)}
      </span>
    </div>
  );
};
