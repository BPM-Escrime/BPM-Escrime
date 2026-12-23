/**
 * BPM - Escrime - Carte de match du tableau (kiosque)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { useTranslation } from '../../hooks/useTranslation';
import { KIOSK_STYLES } from './kioskStyles';

interface KioskMatchCardProps {
  match: TableauMatch;
}

export const KioskMatchCard: React.FC<KioskMatchCardProps> = ({ match }) => {
  const { t } = useTranslation();
  if (match.isBye) {
    return (
      <div style={KIOSK_STYLES.matchCardBye}>
        <div style={KIOSK_STYLES.matchCardByeLabel}>{t('kiosk.bye')}</div>
        <div style={KIOSK_STYLES.matchCardByeName}>
          {match.fencerA?.lastName || match.fencerB?.lastName || '–'}
        </div>
      </div>
    );
  }

  const winnerIsA = match.winner && match.fencerA && match.winner.id === match.fencerA.id;
  const winnerIsB = match.winner && match.fencerB && match.winner.id === match.fencerB.id;
  const isFinished = match.winner !== null;

  return (
    <div
      style={{
        padding: '20px 24px',
        backgroundColor: '#1e293b',
        borderRadius: '12px',
        border: `2px solid ${isFinished ? '#334155' : '#3b82f6'}`,
      }}
    >
      {/* Tireur A */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 12px',
          borderRadius: '8px',
          marginBottom: '6px',
          backgroundColor: winnerIsA
            ? 'rgba(16,185,129,0.2)'
            : winnerIsB
              ? 'rgba(255,255,255,0.03)'
              : 'transparent',
          border: winnerIsA ? '1px solid #10b981' : '1px solid transparent',
        }}
      >
        <span
          style={{
            fontSize: '1.2rem',
            fontWeight: 600,
            color: winnerIsB ? '#475569' : 'white',
          }}
        >
          {match.fencerA
            ? `${match.fencerA.lastName} ${match.fencerA.firstName.charAt(0)}.`
            : t('kiosk.tbd')}
          {match.fencerA?.club && <span className="is-5ccb82">{match.fencerA.club}</span>}
        </span>
        {isFinished && match.scoreA !== null && (
          <span
            style={{
              fontSize: '1.6rem',
              fontWeight: 'bold',
              color: winnerIsA ? '#10b981' : '#475569',
            }}
          >
            {match.scoreA}
          </span>
        )}
      </div>

      {/* Séparateur */}
      <div className="is-8d619e">VS</div>

      {/* Tireur B */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '10px 12px',
          borderRadius: '8px',
          marginTop: '6px',
          backgroundColor: winnerIsB
            ? 'rgba(16,185,129,0.2)'
            : winnerIsA
              ? 'rgba(255,255,255,0.03)'
              : 'transparent',
          border: winnerIsB ? '1px solid #10b981' : '1px solid transparent',
        }}
      >
        <span
          style={{
            fontSize: '1.2rem',
            fontWeight: 600,
            color: winnerIsA ? '#475569' : 'white',
          }}
        >
          {match.fencerB
            ? `${match.fencerB.lastName} ${match.fencerB.firstName.charAt(0)}.`
            : t('kiosk.tbd')}
          {match.fencerB?.club && <span className="is-5ccb82">{match.fencerB.club}</span>}
        </span>
        {isFinished && match.scoreB !== null && (
          <span
            style={{
              fontSize: '1.6rem',
              fontWeight: 'bold',
              color: winnerIsB ? '#10b981' : '#475569',
            }}
          >
            {match.scoreB}
          </span>
        )}
      </div>
    </div>
  );
};
