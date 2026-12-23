/**
 * BPM - Escrime - Vue tableau d'élimination du kiosque
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Trophy } from 'lucide-react';
import { Competition } from '../../../shared/types';
import { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { useTranslation } from '../../hooks/useTranslation';
import { Icon } from '../common/Icon';
import { KIOSK_STYLES } from './kioskStyles';
import { getRoundLabel } from './roundLabel';
import { KioskMatchCard } from './KioskMatchCard';
import { KioskPodium } from './KioskPodium';
import { KioskElimRanking } from './KioskElimRanking';
import type { ElimRankingRow, KioskPodiumData } from './useKioskDisplay';

interface KioskTableauViewProps {
  competition: Competition;
  activeRound: number | null;
  activeRoundMatches: TableauMatch[];
  podium: KioskPodiumData | null;
  elimRanking: ElimRankingRow[];
  scrollRef: React.RefObject<HTMLDivElement | null>;
}

export const KioskTableauView: React.FC<KioskTableauViewProps> = ({
  competition,
  activeRound,
  activeRoundMatches,
  podium,
  elimRanking,
  scrollRef,
}) => {
  const { t } = useTranslation();

  return (
    <div style={KIOSK_STYLES.tableauWrapper}>
      {/* Header */}
      <div style={KIOSK_STYLES.tableauHeader}>
        <h1 style={KIOSK_STYLES.tableauTitle}>{competition.title}</h1>
        <p style={KIOSK_STYLES.tableauRoundLabel}>
          {activeRound !== null ? getRoundLabel(activeRound, t) : t('kiosk.tableau_done')}
        </p>
      </div>

      {/* Contenu */}
      {activeRound !== null ? (
        <div ref={scrollRef} data-kiosk-scroll="" style={KIOSK_STYLES.tableauScrollArea}>
          <div style={KIOSK_STYLES.tableauGrid}>
            {activeRoundMatches.map(match => (
              <KioskMatchCard key={match.id} match={match} />
            ))}
          </div>
        </div>
      ) : (
        /* Tableau terminé – podium + classement */
        <div style={KIOSK_STYLES.finishedWrapper}>
          {/* Titre */}
          <div style={KIOSK_STYLES.finishedTitle}>
            <Icon icon={Trophy} /> {t('kiosk.final_results')}
          </div>

          {/* Podium visuel */}
          {podium ? (
            <KioskPodium podium={podium} />
          ) : (
            <div style={KIOSK_STYLES.podiumEmpty}>{t('kiosk.tableau_done')}</div>
          )}

          {/* Classement général */}
          {elimRanking.length > 0 && (
            <KioskElimRanking elimRanking={elimRanking} scrollRef={scrollRef} />
          )}
        </div>
      )}
    </div>
  );
};
