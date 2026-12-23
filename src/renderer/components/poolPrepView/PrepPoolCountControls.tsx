/**
 * BPM - Escrime - Préparation des poules : nombre et taille des poules (#2200)
 * Licensed under GPL-3.0
 */
import React, { useId } from 'react';
import { Button } from '../common/Button';
import { ReasonButton } from '../common/ReasonButton';
import { useTranslation } from '../../hooks/useTranslation';

interface PrepPoolCountControlsProps {
  fencerCount: number;
  poolCount: number;
  suggestedPoolCount: number;
  minFencersPerPool: number;
  maxFencersPerPool: number;
  sizeBounds: { min: number; max: number };
  onPoolCountChange: (count: number) => void;
  onMinChange: (value: number) => void;
  onMaxChange: (value: number) => void;
}

export const PrepPoolCountControls: React.FC<PrepPoolCountControlsProps> = ({
  fencerCount,
  poolCount,
  suggestedPoolCount,
  minFencersPerPool,
  maxFencersPerPool,
  sizeBounds,
  onPoolCountChange,
  onMinChange,
  onMaxChange,
}) => {
  const { t } = useTranslation();
  const uid = useId();
  return (
    <>
      <div>
        <label className="is-4a41e7">{t('pools.prep_pool_count')}</label>
        <div className="u-row">
          <div className="pool-prep-stepper">
            <ReasonButton
              aria-label={t('actions.decrease')}
              className="pool-prep-stepper-btn"
              onClick={() => onPoolCountChange(poolCount - 1)}
              disabledReason={poolCount <= 0 && t('disabledReason.min_reached')}
            >
              −
            </ReasonButton>
            <span className="pool-prep-stepper-value">{poolCount}</span>
            <ReasonButton
              aria-label={t('actions.increase')}
              className="pool-prep-stepper-btn"
              onClick={() => onPoolCountChange(poolCount + 1)}
              disabledReason={
                poolCount >= Math.ceil(fencerCount / 3) && t('disabledReason.max_reached')
              }
            >
              +
            </ReasonButton>
          </div>
          {poolCount !== 1 && (
            <Button
              className="is-8ee77f"
              onClick={() => onPoolCountChange(1)}
              title={t('pools.prep_single_title')}
            >
              {t('pools.prep_single')}
            </Button>
          )}
          {poolCount > 0 && suggestedPoolCount > 0 && suggestedPoolCount !== poolCount && (
            <Button
              className="is-8ee77f"
              onClick={() => onPoolCountChange(suggestedPoolCount)}
              title={t('pools.prep_suggested_title', {
                min: minFencersPerPool,
                max: maxFencersPerPool,
              })}
            >
              {t('pools.prep_suggested', { n: suggestedPoolCount })}
            </Button>
          )}
        </div>
      </div>

      {/* Min / Max fencers */}
      <div className="pool-prep-minmax">
        <div>
          <label className="is-4a41e7" htmlFor={`${uid}-min`}>
            {t('pools.prep_min')}
          </label>
          <input
            id={`${uid}-min`}
            type="number"
            value={minFencersPerPool}
            onChange={e => onMinChange(parseInt(e.target.value) || 5)}
            min={sizeBounds.min}
            max={maxFencersPerPool}
            className="is-e30a97"
          />
        </div>
        <span className="pool-prep-minmax-sep" aria-hidden="true" />
        <div>
          <label className="is-4a41e7" htmlFor={`${uid}-max`}>
            {t('pools.prep_max')}
          </label>
          <input
            id={`${uid}-max`}
            type="number"
            value={maxFencersPerPool}
            onChange={e => onMaxChange(parseInt(e.target.value) || 7)}
            min={minFencersPerPool}
            max={sizeBounds.max}
            className="is-e30a97"
          />
        </div>
      </div>
    </>
  );
};
