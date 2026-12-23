/**
 * BPM - Escrime - Rapport de rotation des arbitres
 * Licensed under GPL-3.0
 */

import React from 'react';
import { TriangleAlert } from 'lucide-react';
import { Icon } from '../common/Icon';
import type { RefereeManagerState } from './useRefereeManager';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  rotationReport: RefereeManagerState['rotationReport'];
}

export const RotationReport: React.FC<Props> = ({ rotationReport }) => {
  const { t } = useTranslation();
  return (
    <div className="is-09ba80">
      <h3 className="is-dc953f">{t('refereeManager.rotation_report')}</h3>
      <table className="is-70851d">
        <thead>
          <tr className="is-5da7b0">
            {(
              [
                'col_referee',
                'col_matches',
                'col_consecutive',
                'col_fatigue',
                'col_violations',
                'col_conflicts',
              ] as const
            ).map(h => (
              <th
                scope="col"
                key={h}
                style={{
                  padding: '0.5rem',
                  textAlign: h === 'col_referee' ? 'left' : 'center',
                  borderBottom: '2px solid #86efac',
                }}
              >
                {t(`refereeManager.${h}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rotationReport.map((row, idx) => {
            const fatigueColor =
              row.fatigueScore >= 80 ? '#dc2626' : row.fatigueScore >= 50 ? '#d97706' : '#166534';
            return (
              <tr
                key={idx}
                style={{
                  borderBottom: '1px solid #bbf7d0',
                  background: row.needsRest ? '#fef9c3' : undefined,
                }}
              >
                <td className="is-986a03">
                  {row.needsRest && (
                    <span title={t('refereeManager.rest_recommended')}>
                      <Icon icon={TriangleAlert} />{' '}
                    </span>
                  )}
                  {row.refereeName}
                </td>
                <td className="is-748511">{row.matchesAssigned}</td>
                <td className="is-748511">{row.consecutiveMatches}</td>
                <td className="referee-manager-1">
                  <span
                    style={{
                      color: fatigueColor,
                      fontWeight: row.fatigueScore >= 80 ? 700 : 400,
                    }}
                  >
                    {row.fatigueScore}%
                  </span>
                </td>
                <td
                  style={{
                    padding: '0.5rem',
                    textAlign: 'center',
                    color: row.restViolations > 0 ? '#dc2626' : '#166534',
                  }}
                >
                  {row.restViolations}
                </td>
                <td
                  style={{
                    padding: '0.5rem',
                    textAlign: 'center',
                    color: row.conflicts > 0 ? '#dc2626' : '#166534',
                  }}
                >
                  {row.conflicts}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
