/**
 * BPM - Escrime - Vue poules du kiosque
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Competition, Pool, MatchStatus } from '../../../shared/types';
import { useTranslation } from '../../hooks/useTranslation';
import { KIOSK_STYLES } from './kioskStyles';

interface KioskPoolsViewProps {
  competition: Competition;
  pools: Pool[];
  currentPool: Pool;
  currentPoolIndex: number;
  onSelectPool: (index: number) => void;
  poolCompleted: number;
  poolTotal: number;
  poolProgress: number;
}

export const KioskPoolsView: React.FC<KioskPoolsViewProps> = ({
  competition,
  pools,
  currentPool,
  currentPoolIndex,
  onSelectPool,
  poolCompleted,
  poolTotal,
  poolProgress,
}) => {
  const { t } = useTranslation();

  return (
    <div style={KIOSK_STYLES.poolsWrapper}>
      {/* Header poule */}
      <div style={KIOSK_STYLES.poolsHeader}>
        <div>
          <h1 style={KIOSK_STYLES.poolsTitle}>{competition.title}</h1>
          <p style={KIOSK_STYLES.poolsSubtitle}>
            {t('pools.pool_number')} {currentPool.number} / {pools.length}
            <span style={KIOSK_STYLES.poolsNavHint}>
              {pools.length > 1 && t('kiosk.navigate_hint')}
            </span>
          </p>
        </div>
        <div style={KIOSK_STYLES.poolsScoreBox}>
          <div style={KIOSK_STYLES.poolsScoreNum}>
            {poolCompleted}/{poolTotal}
          </div>
          <div style={KIOSK_STYLES.poolsScoreLabel}>{t('kiosk.finished_matches')}</div>
        </div>
      </div>

      {/* Barre de progression */}
      <div style={KIOSK_STYLES.poolsProgressTrack}>
        <div
          style={{
            ...KIOSK_STYLES.poolsProgressFill,
            width: `${poolProgress}%`,
          }}
        />
      </div>

      {/* Contenu */}
      <div style={KIOSK_STYLES.poolsContent}>
        {/* Classement poule */}
        <div style={KIOSK_STYLES.poolsRankingCol}>
          <h2 style={KIOSK_STYLES.poolsRankingTitle}>{t('kiosk.ranking_label')}</h2>
          <div style={KIOSK_STYLES.poolsRankingList}>
            {currentPool.ranking?.slice(0, 8).map((rank, i) => (
              <div
                key={rank.fencer.id}
                style={{
                  ...KIOSK_STYLES.poolsRankRow,
                  backgroundColor: i < 3 ? '#1e3a5f' : '#1e293b',
                  border: i < 3 ? '2px solid #3b82f6' : '2px solid transparent',
                }}
              >
                <div
                  style={{
                    ...KIOSK_STYLES.poolsRankAvatar,
                    backgroundColor: i < 3 ? '#3b82f6' : '#475569',
                  }}
                >
                  {i + 1}
                </div>
                <div style={KIOSK_STYLES.poolsRankInfo}>
                  <div style={KIOSK_STYLES.poolsRankName}>
                    {rank.fencer.lastName} {rank.fencer.firstName}
                  </div>
                  <div style={KIOSK_STYLES.poolsRankClub}>
                    {rank.fencer.club || t('presentation.no_club')}
                  </div>
                </div>
                <div style={KIOSK_STYLES.poolsRankStats}>
                  <div style={KIOSK_STYLES.poolsRankScore}>
                    {rank.victories}
                    {t('kiosk.victory_short')} – {rank.defeats}
                    {t('kiosk.defeat_short')}
                  </div>
                  <div style={KIOSK_STYLES.poolsRankMatches}>
                    {t('changePool.matches_played_count', { count: rank.matchesPlayed })}
                  </div>
                  <div style={KIOSK_STYLES.poolsRankTouches}>
                    {t('ranking.touches_scored')} {rank.touchesScored} /{' '}
                    {t('ranking.touches_received')} {rank.touchesReceived}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Matchs en cours */}
        <div style={KIOSK_STYLES.poolsMatchesCol}>
          <h2 style={KIOSK_STYLES.poolsMatchesTitle}>{t('kiosk.matches_live')}</h2>
          <div style={KIOSK_STYLES.poolsMatchesList}>
            {currentPool.matches
              .filter(m => m.status === MatchStatus.IN_PROGRESS)
              .slice(0, 4)
              .map((match, idx) => (
                <div key={match.id} style={KIOSK_STYLES.poolsMatchCard}>
                  <div style={KIOSK_STYLES.poolsMatchCardRow}>
                    <span>{match.fencerA?.lastName || t('kiosk.tbd')}</span>
                    <span style={KIOSK_STYLES.poolsMatchVs}>VS</span>
                    <span>{match.fencerB?.lastName || t('kiosk.tbd')}</span>
                  </div>
                  <div style={KIOSK_STYLES.poolsMatchStrip}>
                    {t('remote_score.lane_number', { number: match.strip || idx + 1 })}
                  </div>
                </div>
              ))}
            {currentPool.matches.filter(m => m.status === MatchStatus.IN_PROGRESS).length === 0 && (
              <div style={KIOSK_STYLES.poolsMatchEmpty}>{t('kiosk.no_live')}</div>
            )}
          </div>
        </div>
      </div>

      {/* Navigation dots */}
      {pools.length > 1 && (
        <div style={KIOSK_STYLES.poolsDotsRow}>
          {pools.map((_, i) => (
            <div
              key={i}
              onClick={() => onSelectPool(i)}
              style={{
                width: '10px',
                height: '10px',
                borderRadius: '50%',
                backgroundColor: i === currentPoolIndex ? '#3b82f6' : '#334155',
                cursor: 'pointer',
                transition: 'background 0.2s',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
