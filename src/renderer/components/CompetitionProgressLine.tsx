/**
 * BPM - Escrime - Avancement d'une épreuve sur sa carte d'accueil (#2533, docs/adr/0062)
 * Phase en cours en texte, puis matchs saisis / total et barre de progression annoncée.
 * Licensed under GPL-3.0
 */
import React from 'react';
import type { CompetitionProgressDTO } from '../../shared/api/contract';
import { useTranslation } from '../hooks/useTranslation';

interface CompetitionProgressLineProps {
  /** Absent tant que l'avancement n'a pas été lu : rien n'est affiché */
  progress: CompetitionProgressDTO | null;
}

export const CompetitionProgressLine: React.FC<CompetitionProgressLineProps> = ({ progress }) => {
  const { t } = useTranslation();
  if (!progress) return null;
  const { phase, matchesEntered, matchesTotal } = progress;

  const phaseText = (() => {
    switch (phase.kind) {
      case 'not_started':
        return t('competitionList.progress_not_started');
      case 'check_in':
        return t('phases.checkin');
      case 'pools':
        return phase.round
          ? t('competitionList.progress_pools_round', { n: phase.round })
          : t('phases.pools');
      case 'tableau':
        return phase.tableauSize
          ? t('competitionList.progress_tableau_size', { n: phase.tableauSize })
          : t('phases.tableau');
      case 'placement':
        return t('phases.ranking');
      case 'finished':
        return t('competitionList.progress_finished');
    }
  })();

  const hasCount = matchesEntered !== null && matchesTotal !== null && matchesTotal > 0;
  const percent = hasCount ? Math.round((matchesEntered / matchesTotal) * 100) : 0;

  return (
    <div className="comp-card-progress">
      <span className="comp-progress-phase">{phaseText}</span>
      {hasCount && (
        <>
          <span className="comp-progress-count">
            {t('competitionList.progress_count', {
              entered: matchesEntered,
              total: matchesTotal,
            })}
          </span>
          <div
            className="comp-progress-bar"
            role="progressbar"
            aria-label={t('competitionList.progress_bar_aria', {
              phase: phaseText,
              entered: matchesEntered,
              total: matchesTotal,
            })}
            aria-valuemin={0}
            aria-valuemax={matchesTotal}
            aria-valuenow={matchesEntered}
          >
            <span className="comp-progress-fill" style={{ width: `${percent}%` }} />
          </div>
        </>
      )}
    </div>
  );
};
