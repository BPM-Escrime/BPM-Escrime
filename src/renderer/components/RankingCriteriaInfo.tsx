/**
 * BPM - Escrime - Bouton ⓘ : ordre des critères du classement appliqué (#2363)
 * La liste vient de shared/domain/pools/rankingCriteria (jamais en dur ici).
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { useTranslation } from '../hooks/useTranslation';
import {
  rankingCriteriaFor,
  type RankingCriterionId,
} from '../../shared/domain/pools/rankingCriteria';

interface RankingCriteriaInfoProps {
  /** Sabre Laser : classement avec points Quest */
  quest: boolean;
}

/** Libellé de chaque critère : abréviation (optionnelle) + libellé complet, clés existantes de la légende */
const CRITERION_LABELS: Record<RankingCriterionId, { abbr?: string; full: string }> = {
  victory_ratio: { abbr: 'poolRanking.legend_vm', full: 'poolRanking.legend_vm_full' },
  quest_per_match: { abbr: 'poolRanking.qm', full: 'poolRanking.legend_qm_full' },
  index: { abbr: 'poolRanking.legend_index', full: 'poolRanking.legend_index_full' },
  touches_scored: { abbr: 'poolRanking.legend_td', full: 'poolRanking.legend_td_full' },
  quest_victories: { full: 'poolRanking.criteria_quest_victories' },
};

export const RankingCriteriaInfo: React.FC<RankingCriteriaInfoProps> = ({ quest }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, close]);

  const criteria = rankingCriteriaFor(quest);

  return (
    <span className="ranking-criteria-info">
      <button
        ref={buttonRef}
        type="button"
        className="ranking-criteria-info-btn"
        aria-label={t('poolRanking.criteria_button')}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(v => !v)}
        data-testid="ranking-criteria-info"
      >
        <Info size={15} aria-hidden="true" />
      </button>
      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label={t('poolRanking.criteria_title')}
          className="ranking-criteria-info-panel"
          data-testid="ranking-criteria-panel"
        >
          <p className="ranking-criteria-info-title">{t('poolRanking.criteria_title')}</p>
          <ol className="ranking-criteria-info-list">
            {criteria.map(id => {
              const label = CRITERION_LABELS[id];
              return (
                <li key={id}>
                  {label.abbr && <strong>{t(label.abbr)}</strong>} {t(label.full)}
                </li>
              );
            })}
            <li className="ranking-criteria-info-tie">{t('poolRanking.criteria_tie')}</li>
          </ol>
          <button type="button" className="ranking-criteria-info-close" onClick={close}>
            {t('poolRanking.criteria_close')}
          </button>
        </div>
      )}
    </span>
  );
};

export default RankingCriteriaInfo;
