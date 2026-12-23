/**
 * BPM - Escrime - Historique des matchs arbitrés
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
  historyRows: RefereeManagerState['historyRows'];
  loadHistory: RefereeManagerState['loadHistory'];
}

export const RefereeHistoryTab: React.FC<Props> = ({ historyRows, loadHistory }) => {
  const { t } = useTranslation();
  return (
    <div>
      <div className="is-0178f7">
        <button onClick={loadHistory} className="is-1c376e">
          {t('refereeManager.refresh')}
        </button>
      </div>
      {historyRows.length === 0 ? (
        <p style={MUTED_ITALIC}>{t('refereeManager.no_history')}</p>
      ) : (
        <table style={TABLE}>
          <thead>
            <tr style={ROW_ALT}>
              {[
                t('refereeManager.h_pool'),
                t('refereeManager.h_match'),
                t('refereeManager.h_fencer_a'),
                t('refereeManager.h_fencer_b'),
                t('refereeManager.h_score'),
                t('refereeManager.h_status'),
                t('refereeManager.col_referee'),
              ].map(h => (
                <th scope="col" key={h} style={TH}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {historyRows.map(row => (
              <tr key={row.matchId} style={ROW_BORDER}>
                <td style={TD}>{row.poolName ?? '—'}</td>
                <td style={TD}>#{row.matchNumber}</td>
                <td style={TD}>{row.fencerAName}</td>
                <td style={TD}>{row.fencerBName}</td>
                <td className="is-805c7a">
                  {row.scoreA !== null && row.scoreB !== null
                    ? `${row.scoreA} – ${row.scoreB}`
                    : '—'}
                </td>
                <td
                  style={{
                    padding: '0.45rem 0.75rem',
                    color: row.status === 'finished' ? '#166534' : 'var(--color-text-light)',
                  }}
                >
                  {row.status === 'finished' ? '✓ Terminé' : row.status}
                </td>
                <td style={TD_BOLD}>{row.refereeName ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};
