/**
 * BPM - Escrime - Composition du jury : nombre de juges et président noteur (docs/adr/0127 § 2)
 * Licensed under GPL-3.0
 */
import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { MAX_JUDGES } from '../../../shared/domain/artistic/participants';

const ArtisticJuryFields: React.FC<{
  count: number;
  presidentScores: boolean;
  onCount: (count: number) => void;
  onPresidentScores: (scores: boolean) => void;
}> = ({ count, presidentScores, onCount, onPresidentScores }) => {
  const { t } = useTranslation();
  return (
    <div className="artistic-toolbar">
      <label className="artistic-field artistic-field--narrow">
        <span className="artistic-field-label">{t('artistic.judge_count')}</span>
        <input
          type="number"
          min={1}
          max={MAX_JUDGES}
          value={count}
          onChange={e => onCount(Number(e.target.value))}
        />
      </label>
      <label className="artistic-field artistic-field--inline">
        <input
          type="checkbox"
          checked={presidentScores}
          onChange={e => onPresidentScores(e.target.checked)}
        />
        <span className="artistic-field-label">{t('artistic.president_scores')}</span>
      </label>
    </div>
  );
};

export default ArtisticJuryFields;
