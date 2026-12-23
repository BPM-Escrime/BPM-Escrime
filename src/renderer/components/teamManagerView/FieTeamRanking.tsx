/**
 * BPM - Escrime - Classement de poule, relais FIE, et exports fédéraux (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Competition } from '../../../shared/types';
import { exportFileName } from '../../../shared/utils/fileNames';
import { fileLabel } from '../../../shared/utils/pdfExport/fileLabels';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import type { useTeamCompetition } from '../../hooks/useTeamCompetition';
import type { FinalRow, TeamRankingRow } from './teamManagerTypes';

interface Props {
  competition: Competition;
  rankings: TeamRankingRow[];
  finalRows: FinalRow[];
  withdrawn: ReturnType<typeof useTeamCompetition>['withdrawn'];
  onExportFederal: (kind: 'fff' | 'xml' | 'xml-fie') => Promise<void>;
}

export const FieTeamRanking: React.FC<Props> = ({
  competition,
  rankings,
  finalRows,
  withdrawn,
  onExportFederal,
}) => {
  const { t } = useTranslation();
  return (
    <div>
      {(rankings.length > 0 || finalRows.length > 0) && (
        <div className="team-manager-view-1">
          {rankings.length > 0 && (
            <Button
              style={{ fontSize: '0.8rem', padding: '0.3rem 0.7rem' }}
              onClick={() => {
                const header = 'Rang,Équipe,Club,V,D,RelaisG,RelaisP,Ind.,Touches+,Touches-\n';
                const rows = rankings
                  .map((r, i) =>
                    [
                      i + 1,
                      `"${r.team.name}"`,
                      `"${r.team.club ?? ''}"`,
                      r.victories,
                      r.defeats,
                      r.relaysWon,
                      r.relaysLost,
                      r.relaysWon - r.relaysLost,
                      r.pointsFor,
                      r.pointsAgainst,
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
          )}
          {/* Résultats fédéraux : classement final de l'état, aussi sans poule (docs/adr/0044) */}
          {finalRows.length > 0 && (
            <>
              <Button
                className="team-manager-export-btn"
                onClick={() => void onExportFederal('xml')}
              >
                {t('results.export_xml_ffe')}
              </Button>
              <Button
                className="team-manager-export-btn"
                onClick={() => void onExportFederal('xml-fie')}
              >
                {t('results.export_xml_fie')}
              </Button>
              <Button
                className="team-manager-export-btn"
                onClick={() => void onExportFederal('fff')}
              >
                {t('results.export_fff')}
              </Button>
            </>
          )}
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
                title={t('teams.relaysTooltip')}
              >
                {t('teams.relaysWon')}
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-center"
                title={t('teams.relaysTooltip')}
              >
                {t('teams.relaysLost')}
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-center"
              >
                {t('teamManager.ind')}
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-center"
                title={t('teamManager.fie_title')}
              >
                {t('teamManager.touches_plus')}
              </th>
              <th
                scope="col"
                className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase text-center"
                title={t('teamManager.fie_title')}
              >
                {t('teamManager.touches_minus')}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {rankings.map((r, i) => (
              <tr key={r.team.id} className={i === 0 ? 'bg-yellow-50' : 'hover:bg-gray-50'}>
                <td className="px-3 py-2 text-center font-bold text-gray-400">{i + 1}</td>
                <td className="px-3 py-2 font-semibold text-gray-900">
                  {r.team.name}
                  <span className="text-xs text-gray-400 font-normal ml-2">{r.team.club}</span>
                  {withdrawn[r.team.id]?.reason === 'abandon' && (
                    <span className="ml-2 text-xs text-red-600 font-semibold">
                      {t('teams.statusAbandoned')}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-center text-green-700 font-bold">{r.victories}</td>
                <td className="px-3 py-2 text-center text-red-500">{r.defeats}</td>
                <td className="px-3 py-2 text-center">{r.relaysWon}</td>
                <td className="px-3 py-2 text-center">{r.relaysLost}</td>
                <td
                  className={`px-3 py-2 text-center font-bold ${r.relaysWon - r.relaysLost >= 0 ? 'text-green-600' : 'text-red-500'}`}
                >
                  {r.relaysWon - r.relaysLost > 0 ? '+' : ''}
                  {r.relaysWon - r.relaysLost}
                </td>
                <td className="px-3 py-2 text-center font-mono">{r.pointsFor}</td>
                <td className="px-3 py-2 text-center font-mono text-gray-400">{r.pointsAgainst}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};
