/**
 * BPM - Escrime - Badge « Appel DT » sur la carte d'accueil d'une épreuve (#2533, docs/adr/0062 §4)
 * Lu dans l'état des appels que suit l'écran (contexts/DtCallsContext, droits de l'ADR-0059) :
 * libellé en texte avec les numéros de piste, annoncé aux lecteurs d'écran. Rien sans appel.
 * Licensed under GPL-3.0
 */
import React from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { useDtCalls } from '../contexts/DtCallsContext';
import { dtCallStrips } from '../../shared/domain/dtCalls/dtCalls';

interface CompetitionDtCallBadgeProps {
  competitionId: string;
}

export const CompetitionDtCallBadge: React.FC<CompetitionDtCallBadgeProps> = ({
  competitionId,
}) => {
  const { t } = useTranslation();
  const { calls } = useDtCalls();
  if (!calls.some(c => c.competitionId === competitionId)) return null;
  const strips = dtCallStrips(calls, competitionId);
  const label =
    strips.length === 0
      ? t('competitionList.dt_call_badge')
      : strips.length === 1
        ? t('competitionList.dt_call_badge_strip', { n: strips[0] })
        : t('competitionList.dt_call_badge_strips', { list: strips.join(', ') });
  return (
    <div className="comp-card-dt-call" role="status">
      {label}
    </div>
  );
};
