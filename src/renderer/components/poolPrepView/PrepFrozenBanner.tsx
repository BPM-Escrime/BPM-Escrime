/**
 * BPM - Escrime - Préparation des poules : bandeau de la vue figée (ADR-0066) (#2200)
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Button } from '../common/Button';
import type { PoolPrepFrozen } from './types';
import { useTranslation } from '../../hooks/useTranslation';

interface PrepFrozenBannerProps {
  frozen: PoolPrepFrozen;
  count: number;
  launchedSizes: number[];
  minFencersPerPool: number;
  maxFencersPerPool: number;
  settingsUnknown: boolean;
}

export const PrepFrozenBanner: React.FC<PrepFrozenBannerProps> = ({
  frozen,
  count,
  launchedSizes,
  minFencersPerPool,
  maxFencersPerPool,
  settingsUnknown,
}) => {
  const { t } = useTranslation();
  return (
    <div className="pool-prep-frozen" role="status" data-testid="pool-prep-frozen">
      <div className="pool-prep-frozen-text">
        <strong>{t('pools.prep_frozen')}</strong>
        <span>
          {t('pools.prep_frozen_summary', {
            count,
            min:
              frozen.preparation?.minPerPool ??
              (launchedSizes.length ? Math.min(...launchedSizes) : minFencersPerPool),
            max:
              frozen.preparation?.maxPerPool ??
              (launchedSizes.length ? Math.max(...launchedSizes) : maxFencersPerPool),
          })}
        </span>
        <span className="u-hint">
          {t(frozen.editable ? 'pools.prep_frozen_hint' : 'pools.prep_frozen_closed')}
        </span>
        {settingsUnknown && <span className="u-hint">{t('pools.prep_settings_unknown')}</span>}
      </div>
      {frozen.onReprepare && frozen.editable && (
        <Button
          onClick={frozen.onReprepare}
          title={t('pools.prep_reprepare_title')}
          data-testid="pool-prep-reprepare"
        >
          {t('pools.prep_reprepare')}
        </Button>
      )}
    </div>
  );
};
