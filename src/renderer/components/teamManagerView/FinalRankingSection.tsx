/**
 * BPM - Escrime - Classement final du moteur (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import type { FinalRow } from './teamManagerTypes';

interface Props {
  finalRows: FinalRow[];
  provisional: boolean;
}

export const FinalRankingSection: React.FC<Props> = ({ finalRows, provisional }) => {
  const { t } = useTranslation();
  return (
    <section className="mt-4" aria-label={t('results.final_ranking')}>
      <h3 className="text-sm font-semibold text-gray-700 mb-2">
        {t('results.final_ranking')}
        {provisional && (
          <span className="ml-2 text-xs text-gray-400 font-normal">
            {t('teamManager.final_ranking_provisional')}
          </span>
        )}
      </h3>
      <table className="min-w-full text-sm" data-testid="team-final-ranking">
        <tbody className="divide-y divide-gray-100">
          {finalRows.map(r => (
            <tr key={r.team.id}>
              <td className="px-3 py-2 text-center font-bold text-gray-400 w-8">{r.rank}</td>
              <td className="px-3 py-2 font-semibold text-gray-900">
                {r.team.name}
                <span className="text-xs text-gray-400 font-normal ml-2">{r.team.club}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};
