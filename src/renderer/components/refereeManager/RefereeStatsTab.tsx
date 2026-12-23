/**
 * BPM - Escrime - Statistiques des arbitres
 * Licensed under GPL-3.0
 */

import React from 'react';
import {
  TD,
  TD_BOLD,
  TABLE,
  TH,
  MUTED_ITALIC,
  ROW_BORDER,
  ROW_ALT,
} from '../refereeManager.styles';
import type { RefereeManagerState } from './useRefereeManager';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  matchStats: RefereeManagerState['matchStats'];
}

export const RefereeStatsTab: React.FC<Props> = ({ matchStats }) => {
  const { t } = useTranslation();
  return (
    <div>
      {matchStats.length === 0 ? (
        <p style={MUTED_ITALIC}>{t('refereeManager.none')}</p>
      ) : (
        <table style={TABLE}>
          <thead>
            <tr style={ROW_ALT}>
              {[
                t('refereeManager.col_referee'),
                t('refereeManager.ph_club'),
                t('refereeManager.h_pools'),
                t('refereeManager.tableau'),
                t('refereeManager.h_total_refereed'),
                t('refereeManager.h_pending'),
              ].map(h => (
                <th scope="col" key={h} style={TH}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {matchStats.map(s => (
              <tr key={s.refereeId} style={ROW_BORDER}>
                <td style={TD_BOLD}>{s.refereeName}</td>
                <td style={TD}>{s.club ?? '—'}</td>
                <td style={{ ...TD, textAlign: 'center' }}>{s.poolMatches}</td>
                <td style={{ ...TD, textAlign: 'center' }}>{s.tableauMatches}</td>
                <td style={{ ...TD_BOLD, textAlign: 'center' }}>{s.totalMatches}</td>
                <td style={{ ...TD, textAlign: 'center', color: 'var(--color-text-light)' }}>
                  {s.pendingMatches}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="referee-stats-total">
              <td style={TD_BOLD} colSpan={2}>
                {t('refereeManager.total')}
              </td>
              {(['poolMatches', 'tableauMatches', 'totalMatches', 'pendingMatches'] as const).map(
                k => (
                  <td key={k} style={{ ...TD_BOLD, textAlign: 'center' }}>
                    {matchStats.reduce((sum, s) => sum + s[k], 0)}
                  </td>
                )
              )}
            </tr>
          </tfoot>
        </table>
      )}
    </div>
  );
};
