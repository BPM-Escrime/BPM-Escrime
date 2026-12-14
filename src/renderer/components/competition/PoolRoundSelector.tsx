/**
 * BPM - Escrime - Sélecteur de tour de poules (#1051) (extrait de CompetitionView, #1599)
 * Licensed under GPL-3.0
 */
import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { CV_STYLES } from './competitionViewStyles';

interface PoolRoundSelectorProps {
  currentPoolRound: number;
  viewedPoolRound: number | null;
  onViewRound: (round: number | null) => void;
  /**
   * Tour courant ouvert (poules lancées ou préparées). Faux : tour suivant pas encore tiré ; le
   * dernier tour joué est affiché, le tour courant reste visible mais non sélectionnable
   */
  roundOpen?: boolean;
}

/** Visible dès qu'un tour est terminé ; `null` = tour courant. */
const PoolRoundSelector: React.FC<PoolRoundSelectorProps> = ({
  currentPoolRound,
  viewedPoolRound,
  onViewRound,
  roundOpen = true,
}) => {
  const { t } = useTranslation();
  // Tour non tiré : la consultation porte sur le dernier tour joué (null = celui-ci)
  const shownRound = roundOpen ? currentPoolRound : Math.max(1, currentPoolRound - 1);
  return (
    <div style={CV_STYLES.roundSelector}>
      <label htmlFor="pool-round-select" className="pool-round-selector-1">
        {t('pools.round_select_label')}
      </label>
      <select
        id="pool-round-select"
        className="form-input pool-round-selector-2"
        value={viewedPoolRound ?? shownRound}
        onChange={e => {
          const r = Number(e.target.value);
          onViewRound(r === shownRound ? null : r);
        }}
      >
        {Array.from({ length: currentPoolRound }, (_, i) => i + 1).map(r => (
          <option key={r} value={r} disabled={!roundOpen && r === currentPoolRound}>
            {t('pools.round_option', { n: r })}
            {r === currentPoolRound
              ? ` (${t(roundOpen ? 'pools.round_current' : 'pools.round_not_drawn')})`
              : ''}
          </option>
        ))}
      </select>
    </div>
  );
};

export default React.memo(PoolRoundSelector);
