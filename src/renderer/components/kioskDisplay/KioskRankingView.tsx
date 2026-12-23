/**
 * BPM - Escrime - Vue classement provisoire du kiosque
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Competition, PoolRanking } from '../../../shared/types';
import { formatRatio, formatIndex } from '../../../shared/utils/poolCalculations';
import { useTranslation } from '../../hooks/useTranslation';
import { KIOSK_STYLES } from './kioskStyles';

interface KioskRankingViewProps {
  competition: Competition;
  overallRanking: PoolRanking[];
  isLaserSabre: boolean;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}

export const KioskRankingView: React.FC<KioskRankingViewProps> = ({
  competition,
  overallRanking,
  isLaserSabre,
  scrollRef,
}) => {
  const { t } = useTranslation();

  return (
    <div style={KIOSK_STYLES.rankingWrapper}>
      {/* Header */}
      <div style={KIOSK_STYLES.rankingHeader}>
        <h1 style={KIOSK_STYLES.rankingTitle}>{competition.title}</h1>
        <p style={KIOSK_STYLES.rankingSubtitle}>
          {t('kiosk.provisional_ranking')} ·{' '}
          {t('poolView.fencers_count_suffix', { count: overallRanking.length })}
        </p>
      </div>

      {/* Tableau défilant */}
      <div ref={scrollRef} data-kiosk-scroll="" style={KIOSK_STYLES.rankingScrollArea}>
        <table style={KIOSK_STYLES.rankingTable}>
          <thead>
            <tr style={KIOSK_STYLES.rankingThead}>
              <th scope="col" style={KIOSK_STYLES.rankingThRg}>
                {t('ranking.rank')}
              </th>
              <th scope="col" style={KIOSK_STYLES.rankingThName}>
                {t('fencer.last_name')}
              </th>
              <th scope="col" style={KIOSK_STYLES.rankingThName}>
                {t('fencer.first_name')}
              </th>
              <th scope="col" style={KIOSK_STYLES.rankingThName}>
                {t('fencer.club')}
              </th>
              <th scope="col" style={KIOSK_STYLES.rankingThVm}>
                {t('ranking.ratio')}
              </th>
              <th scope="col" style={KIOSK_STYLES.rankingThTd}>
                {t('ranking.touches_scored')}
              </th>
              <th scope="col" style={KIOSK_STYLES.rankingThTr}>
                {t('ranking.touches_received')}
              </th>
              {isLaserSabre && (
                <th scope="col" style={KIOSK_STYLES.rankingThQuest}>
                  {t('quest.label')}
                </th>
              )}
              <th scope="col" style={KIOSK_STYLES.rankingThIndice}>
                {t('ranking.index')}
              </th>
            </tr>
          </thead>
          <tbody>
            {overallRanking.map((r, i) => (
              <tr
                key={r.fencer.id}
                style={{
                  borderBottom: '1px solid #1e293b',
                  backgroundColor: i % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)',
                }}
              >
                <td
                  style={{
                    ...KIOSK_STYLES.rankingTdRank,
                    color: i < 3 ? '#3b82f6' : 'white',
                  }}
                >
                  {r.rank}
                </td>
                <td style={KIOSK_STYLES.rankingTdLast}>{r.fencer.lastName}</td>
                <td style={KIOSK_STYLES.rankingTdFirst}>{r.fencer.firstName}</td>
                <td style={KIOSK_STYLES.rankingTdClub}>{r.fencer.club || '–'}</td>
                <td style={KIOSK_STYLES.rankingTdRatio}>{formatRatio(r.ratio)}</td>
                <td style={KIOSK_STYLES.rankingTdTouches}>{r.touchesScored}</td>
                <td style={KIOSK_STYLES.rankingTdTouches}>{r.touchesReceived}</td>
                {isLaserSabre && <td style={KIOSK_STYLES.rankingTdQuest}>{r.questPoints || 0}</td>}
                <td
                  style={{
                    ...KIOSK_STYLES.rankingTdIndice,
                    color: r.index >= 0 ? '#10b981' : '#f87171',
                  }}
                >
                  {formatIndex(r.index)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
