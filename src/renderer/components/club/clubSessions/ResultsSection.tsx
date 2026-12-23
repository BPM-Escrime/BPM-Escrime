/**
 * BPM - Escrime - Mode Club (#1872) : résultats des combats de la séance.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Trash2 } from 'lucide-react';
import type { ClubBout } from '../../../../shared/types/club';
import { useTranslation } from '../../../hooks/useTranslation';
import { useConfirm } from '../../ConfirmDialog';
import { Button } from '../../common/Button';
import { ClubFoldSection } from '../ClubFoldSection';
import type { ClubApi, RunAction } from './sessionUtils';

interface ResultsSectionProps {
  api: ClubApi;
  run: RunAction;
  finished: ClubBout[];
  name: (id: string | null) => string;
}

export const ResultsSection: React.FC<ResultsSectionProps> = ({ api, run, finished, name }) => {
  const { t } = useTranslation();
  const { confirm } = useConfirm();

  /** Annule un combat terminé : il quitte les résultats et toutes les statistiques */
  const cancelFinished = async (b: ClubBout) => {
    const ok = await confirm({
      message: t('clubSession.cancel_bout_confirm'),
      confirmLabel: t('clubSession.cancel_bout'),
    });
    if (ok) await run(() => api.cancelBout(b.id));
  };

  return (
    <ClubFoldSection
      id="club-results"
      tone="rose"
      title={t('clubSession.results', { count: finished.length })}
    >
      {finished.length > 0 && (
        <table className="table">
          <thead>
            <tr>
              <th scope="col">{t('clubSession.col_strip')}</th>
              <th scope="col">{t('clubSession.col_bout')}</th>
              <th scope="col">{t('clubSession.col_score')}</th>
              <th scope="col">
                <span className="sr-only">{t('clubSession.cancel_bout')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {finished.map(b => (
              <tr key={b.id}>
                <td className="text-sm text-muted">{b.strip ?? '-'}</td>
                <td>
                  <span className={b.winnerId === b.memberAId ? 'font-medium' : undefined}>
                    {name(b.memberAId)}
                  </span>
                  {' – '}
                  <span className={b.winnerId === b.memberBId ? 'font-medium' : undefined}>
                    {name(b.memberBId)}
                  </span>
                </td>
                <td>
                  {b.scoreA} – {b.scoreB}
                </td>
                <td>
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 size={14} aria-hidden="true" />}
                    aria-label={t('clubSession.cancel_bout')}
                    title={t('clubSession.cancel_bout')}
                    onClick={() => void cancelFinished(b)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ClubFoldSection>
  );
};
