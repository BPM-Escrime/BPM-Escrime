/**
 * BPM - Escrime - Diagnostic des manques d'arbitres (#1959)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { TriangleAlert } from 'lucide-react';
import { Icon } from '../common/Icon';
import type { Match, Referee } from '../../../shared/types';
import type { SlotRef } from '../../../shared/domain/referees/refereeAutoAssign';
import { SUB_TEXT } from '../refereeManager.styles';
import type { RefereeManagerState } from './useRefereeManager';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  shortages: RefereeManagerState['shortages'];
  pendingMatches: Match[];
}

export const ShortageReport: React.FC<Props> = ({ shortages, pendingMatches }) => {
  const { t } = useTranslation();
  const refName = (r: Referee) => `${r.firstName} ${r.lastName}`.trim();
  const slotLabel = (s: SlotRef) =>
    s.kind === 'pool'
      ? t('refereeManager.pool_n', { n: s.number })
      : t('refereeManager.match_n', { n: s.number });

  return (
    <>
      {shortages && shortages.length > 0 && (
        <div role="alert" className="referee-manager-shortages">
          {shortages.map((sh, i) => (
            <div key={i} className="referee-manager-shortage">
              <strong>
                <Icon icon={TriangleAlert} />{' '}
                {t('refereeManager.shortage_title', {
                  slots: sh.slots.map(slotLabel).join(', '),
                  n: sh.missing,
                })}
              </strong>
              <div>
                {sh.compatible.length > 0
                  ? t('refereeManager.shortage_compatible', {
                      names: sh.compatible.map(refName).join(', '),
                    })
                  : t('refereeManager.shortage_no_compatible')}
              </div>
              {sh.conflicts.length > 0 && (
                <div>
                  {t('refereeManager.shortage_conflicts', {
                    list: sh.conflicts
                      .map(
                        c =>
                          `${refName(c.referee)} (${slotLabel(c.slot)} : ${c.reasons
                            .map(r => t(`refereeManager.reason_${r}`))
                            .join(', ')})`
                      )
                      .join(' · '),
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {shortages && shortages.length === 0 && pendingMatches.length > 0 && (
        <p style={SUB_TEXT}>{t('refereeManager.all_covered')}</p>
      )}
    </>
  );
};
