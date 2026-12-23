/**
 * BPM - Escrime - Classement général après le tableau (kiosque)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { RankMedal } from '../common/RankMedal';
import { KIOSK_STYLES } from './kioskStyles';
import type { ElimRankingRow } from './useKioskDisplay';

interface KioskElimRankingProps {
  elimRanking: ElimRankingRow[];
  scrollRef: React.RefObject<HTMLDivElement | null>;
}

export const KioskElimRanking: React.FC<KioskElimRankingProps> = ({ elimRanking, scrollRef }) => {
  const { t } = useTranslation();

  return (
    <div ref={scrollRef} style={KIOSK_STYLES.elimRankingWrapper}>
      <div style={KIOSK_STYLES.elimRankingLabel}>{t('kiosk.general_ranking')}</div>
      <table style={KIOSK_STYLES.elimTable}>
        <thead>
          <tr style={KIOSK_STYLES.elimThead}>
            <th scope="col" style={KIOSK_STYLES.elimThRg}>
              {t('ranking.rank')}
            </th>
            <th scope="col" style={KIOSK_STYLES.elimThName}>
              {t('fencer.last_name')}
            </th>
            <th scope="col" style={KIOSK_STYLES.elimThName}>
              {t('fencer.first_name')}
            </th>
            <th scope="col" style={KIOSK_STYLES.elimThName}>
              {t('fencer.club')}
            </th>
            <th scope="col" style={KIOSK_STYLES.elimThElimAt}>
              {t('tableau.elimination_in')}
            </th>
          </tr>
        </thead>
        <tbody>
          {elimRanking.map(r => {
            return (
              <tr
                key={r.fencer.id}
                style={{
                  borderBottom: '1px solid #1e293b',
                  backgroundColor: r.place <= 3 ? 'rgba(251,191,36,0.06)' : 'transparent',
                }}
              >
                <td style={KIOSK_STYLES.elimTdRank}>
                  {r.place <= 3 ? (
                    <RankMedal rank={r.place} size={24} />
                  ) : (
                    <span style={KIOSK_STYLES.elimTdRankSmall}>{r.place}</span>
                  )}
                </td>
                <td style={KIOSK_STYLES.elimTdLast}>{r.fencer.lastName}</td>
                <td style={KIOSK_STYLES.elimTdFirst}>{r.fencer.firstName}</td>
                <td style={KIOSK_STYLES.elimTdClub}>{r.fencer.club || '–'}</td>
                <td style={KIOSK_STYLES.elimTdElimAt}>{r.eliminatedAt}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
