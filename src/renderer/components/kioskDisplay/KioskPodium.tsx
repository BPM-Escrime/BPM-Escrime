/**
 * BPM - Escrime - Podium du kiosque
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Medal } from 'lucide-react';
import { Icon } from '../common/Icon';
import { KIOSK_STYLES } from './kioskStyles';
import type { KioskPodiumData } from './useKioskDisplay';

interface KioskPodiumProps {
  podium: KioskPodiumData;
}

export const KioskPodium: React.FC<KioskPodiumProps> = ({ podium }) => {
  return (
    <div style={KIOSK_STYLES.podiumRow}>
      {/* 2e place */}
      <div style={KIOSK_STYLES.podiumCol}>
        <div style={KIOSK_STYLES.podiumMedal2}>
          <Icon icon={Medal} className="medal-silver" />
        </div>
        <div style={KIOSK_STYLES.podiumName2}>
          {podium.second ? `${podium.second.lastName} ${podium.second.firstName}` : '–'}
        </div>
        {podium.second?.club && <div style={KIOSK_STYLES.podiumClub2}>{podium.second.club}</div>}
        <div style={KIOSK_STYLES.podiumBlock2}>2</div>
      </div>
      {/* 1re place */}
      <div style={KIOSK_STYLES.podiumCol}>
        <div style={KIOSK_STYLES.podiumMedal1}>
          <Icon icon={Medal} className="medal-gold" />
        </div>
        <div style={KIOSK_STYLES.podiumName1}>
          {podium.first.lastName} {podium.first.firstName}
        </div>
        {podium.first.club && <div style={KIOSK_STYLES.podiumClub1}>{podium.first.club}</div>}
        <div style={KIOSK_STYLES.podiumBlock1}>1</div>
      </div>
      {/* 3e place */}
      <div style={KIOSK_STYLES.podiumCol}>
        <div style={KIOSK_STYLES.podiumMedal3}>
          <Icon icon={Medal} className="medal-bronze" />
        </div>
        <div style={KIOSK_STYLES.podiumName3}>
          {podium.third ? `${podium.third.lastName} ${podium.third.firstName}` : '–'}
        </div>
        {podium.third?.club && <div style={KIOSK_STYLES.podiumClub3}>{podium.third.club}</div>}
        <div style={KIOSK_STYLES.podiumBlock3}>3</div>
      </div>
    </div>
  );
};
