/**
 * BPM - Escrime - Classement de poule, arène Sabre Laser (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Competition } from '../../../shared/types';
import { exportFileName } from '../../../shared/utils/fileNames';
import { fileLabel } from '../../../shared/utils/pdfExport/fileLabels';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { TriangleAlert } from 'lucide-react';
import { Icon } from '../common/Icon';
import type { TeamRankingRow } from './teamManagerTypes';

interface Props {
  competition: Competition;
  rankings: TeamRankingRow[];
}

export const LaserArenaRanking: React.FC<Props> = ({ competition, rankings }) => {
  const { t } = useTranslation();
  return (
    <div>
      {rankings.length > 0 && (
        <div className="team-manager-view-1">
          <Button
            style={{ fontSize: '0.8rem', padding: '0.3rem 0.7rem' }}
            onClick={() => {
              const header = 'Rang,Équipe,Club,V,D,Points+,Points-,Ratio,Égalité\n';
              const rows = rankings
                .map((r, i) =>
                  [
                    i + 1,
                    `"${r.team.name}"`,
                    `"${r.team.club ?? ''}"`,
                    r.victories,
                    r.defeats,
                    r.pointsFor,
                    r.pointsAgainst,
                    r.pointsAgainst === 0
                      ? r.pointsFor
                      : (r.pointsFor / r.pointsAgainst).toFixed(2),
                    r.tied ? 'oui' : '',
                  ].join(',')
                )
                .join('\n');
              const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = exportFileName([fileLabel.teamRanking(), competition.title], 'csv');
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            {t('teamManager.export_csv')}
          </Button>
        </div>
      )}
      {rankings.length === 0 ? (
        <div className="text-center text-gray-400 py-10">{t('teamManager.no_match')}</div>
      ) : (
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-center w-8"
              >
                #
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-left"
              >
                {t('teamManager.team')}
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-center"
              >
                V
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-center"
              >
                D
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-center"
                title={t('teamManager.points_plus_title')}
              >
                {t('teamManager.points_plus')}
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-center"
              >
                {t('teamManager.points_minus')}
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-center"
                title={t('teamManager.ratio_title')}
              >
                {t('teamManager.ratio')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rankings.map((r, i) => (
              <tr
                key={r.team.id}
                className={i === 0 ? 'bg-yellow-50' : 'hover:bg-gray-50'}
                title={
                  r.tied
                    ? 'Égalité totale avec une équipe voisine — à départager par tirage au sort'
                    : undefined
                }
              >
                <td className="px-3 py-2 text-center font-bold text-gray-400">
                  {i + 1}
                  {r.tied && (
                    <span className="text-yellow-500 ml-1">
                      <Icon icon={TriangleAlert} />
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 font-semibold text-gray-900">
                  {r.team.name}
                  <span className="text-xs text-gray-400 font-normal ml-2">{r.team.club}</span>
                </td>
                <td className="px-3 py-2 text-center text-green-700 font-bold">{r.victories}</td>
                <td className="px-3 py-2 text-center text-red-500">{r.defeats}</td>
                <td className="px-3 py-2 text-center font-mono font-bold">{r.pointsFor}</td>
                <td className="px-3 py-2 text-center font-mono text-gray-400">{r.pointsAgainst}</td>
                <td className="px-3 py-2 text-center font-mono">
                  {r.pointsAgainst === 0 ? r.pointsFor : (r.pointsFor / r.pointsAgainst).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};
