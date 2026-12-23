/**
 * BPM - Escrime - Préparation des poules : critères de séparation et leur priorité (#2200)
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { CRITERION_LABEL } from './poolPrepHelpers';
import type { SeparationCriterion } from './types';
import { useTranslation } from '../../hooks/useTranslation';

interface PrepSeparationCriteriaProps {
  separationCriteria: SeparationCriterion[];
  locked: boolean;
  byRank: boolean;
  /** Critères déplacés ou activés */
  onChange: (next: SeparationCriterion[]) => void;
}

export const PrepSeparationCriteria: React.FC<PrepSeparationCriteriaProps> = ({
  separationCriteria,
  locked,
  byRank,
  onChange,
}) => {
  const { t } = useTranslation();
  const [dragCriterionIdx, setDragCriterionIdx] = useState<number | null>(null);
  return (
    <div>
      <label className="is-4a41e7">
        {t('pools.prep_separation')}{' '}
        {!locked && !byRank && <span className="is-a1a583">{t('pools.prep_drag_priority')}</span>}
      </label>
      <div className="is-d105ea">
        {separationCriteria.map((criterion, idx) => (
          <button
            key={criterion.key}
            draggable={!locked && !byRank}
            disabled={locked || byRank}
            onDragStart={() => setDragCriterionIdx(idx)}
            onDragOver={e => {
              e.preventDefault();
            }}
            onDrop={e => {
              e.preventDefault();
              if (dragCriterionIdx === null || dragCriterionIdx === idx) return;
              const next = [...separationCriteria];
              const [moved] = next.splice(dragCriterionIdx, 1);
              next.splice(idx, 0, moved);
              setDragCriterionIdx(null);
              onChange(next);
            }}
            onDragEnd={() => setDragCriterionIdx(null)}
            onClick={() => {
              if (criterion.key === 'byRanking') return;
              const next = separationCriteria.map((c, i) =>
                i === idx ? { ...c, enabled: !c.enabled } : c
              );
              onChange(next);
            }}
            className={`pool-prep-pill-toggle${criterion.enabled ? ' active' : ''} is-4b8e01`}
            aria-pressed={criterion.enabled}
            title={t(
              byRank
                ? 'pools.prep_sep_by_rank'
                : criterion.key === 'byRanking'
                  ? 'pools.prep_sep_title_ranking'
                  : criterion.enabled
                    ? 'pools.prep_sep_title_on'
                    : 'pools.prep_sep_title_off',
              { n: String(idx + 1) }
            )}
          >
            <span className="pool-prep-pill-grip" aria-hidden="true">
              ⠿
            </span>
            <span className="is-d68a6d">{idx + 1}.</span>
            {t(
              criterion.key === 'byLevel'
                ? 'teamEntry.level'
                : criterion.key === 'byRanking'
                  ? 'pools.prep_sep_ranking'
                  : CRITERION_LABEL[criterion.key]
            )}
          </button>
        ))}
      </div>
      {byRank && <small className="u-hint">{t('pools.prep_sep_by_rank')}</small>}
    </div>
  );
};
