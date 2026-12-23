/**
 * BPM - Escrime - Menu auto-masquant du kiosque
 * Licensed under GPL-3.0
 */

import React from 'react';
import { ChartColumn, Medal, Trophy } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import { Icon } from '../common/Icon';
import { KIOSK_STYLES } from './kioskStyles';
import type { KioskView } from './useKioskDisplay';

interface KioskMenuProps {
  visible: boolean;
  currentView: KioskView;
  hasPoolData: boolean;
  hasRankingData: boolean;
  hasTableauData: boolean;
  onViewChange: (view: KioskView) => void;
  onClose: () => void;
}

export const KioskMenu: React.FC<KioskMenuProps> = ({
  visible,
  currentView,
  hasPoolData,
  hasRankingData,
  hasTableauData,
  onViewChange,
  onClose,
}) => {
  const { t } = useTranslation();
  const btnStyle = (active: boolean, disabled: boolean) => ({
    padding: '0.5rem 1.25rem',
    borderRadius: '8px',
    border: 'none',
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontWeight: 600,
    fontSize: '0.95rem',
    background: active ? '#3b82f6' : disabled ? '#1e293b' : '#334155',
    color: disabled ? '#475569' : 'white',
    opacity: disabled ? 0.5 : 1,
    transition: 'background 0.2s',
  });

  return (
    <div
      style={{
        ...KIOSK_STYLES.menu,
        opacity: visible ? 1 : 0,
        pointerEvents: visible ? 'auto' : 'none',
        transition: 'opacity 0.4s ease',
      }}
    >
      <span style={KIOSK_STYLES.menuLabel}>{t('competitionHeader.kiosk_mode')}</span>
      <button
        style={btnStyle(currentView === 'pools', !hasPoolData)}
        disabled={!hasPoolData}
        onClick={() => {
          if (hasPoolData) onViewChange('pools');
        }}
      >
        <Icon icon={Trophy} /> {t('kiosk.pools')}
      </button>
      <button
        style={btnStyle(currentView === 'ranking', !hasRankingData)}
        disabled={!hasRankingData}
        onClick={() => {
          if (hasRankingData) onViewChange('ranking');
        }}
      >
        <Icon icon={ChartColumn} /> {t('kiosk.ranking')}
      </button>
      <button
        style={btnStyle(currentView === 'tableau', !hasTableauData)}
        disabled={!hasTableauData}
        onClick={() => {
          if (hasTableauData) onViewChange('tableau');
        }}
      >
        <Icon icon={Medal} className="medal-gold" /> {t('kiosk.tableau')}
      </button>
      <div style={KIOSK_STYLES.menuFlex} />
      <span style={KIOSK_STYLES.menuEscHint}>{t('kiosk.esc_exit')}</span>
      <button onClick={onClose} style={KIOSK_STYLES.menuCloseBtn}>
        ✕ {t('kiosk.close')}
      </button>
    </div>
  );
};
