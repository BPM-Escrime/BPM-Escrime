/**
 * BPM - Escrime - Kiosk Display Component
 * Affichage grand écran public avec menu auto-masquant
 * Vues : Poules / Classement provisoire / Tableau d'élimination
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Competition, Pool, PoolRanking, Weapon } from '../../shared/types';
import { TableauMatch } from '../../shared/domain/tableau/tableauTypes';
import { useKioskDisplay } from './kioskDisplay/useKioskDisplay';
import { KioskMenu } from './kioskDisplay/KioskMenu';
import { KioskPoolsView } from './kioskDisplay/KioskPoolsView';
import { KioskRankingView } from './kioskDisplay/KioskRankingView';
import { KioskTableauView } from './kioskDisplay/KioskTableauView';
import { KioskOrgNoteOverlay } from './kioskDisplay/KioskOrgNoteOverlay';
import { KIOSK_STYLES } from './kioskDisplay/kioskStyles';

interface KioskDisplayProps {
  competition: Competition;
  pools: Pool[];
  weapon?: Weapon;
  tableauMatches: TableauMatch[];
  onClose: () => void;
  /**
   * Classement général des poules de l'épreuve (session : tous les tours, clôture de chaque tour,
   * #2735) ; absent : poules affichées seules
   */
  ranking?: PoolRanking[];
}

const KioskDisplay: React.FC<KioskDisplayProps> = ({
  competition,
  pools,
  weapon,
  tableauMatches,
  onClose,
  ranking,
}) => {
  const {
    isLaserSabre,
    currentView,
    setCurrentView,
    menuVisible,
    showMenu,
    currentPoolIndex,
    setCurrentPoolIndex,
    rankingScrollRef,
    tableauScrollRef,
    overallRanking,
    activeRound,
    activeRoundMatches,
    podium,
    elimRanking,
    orgNote,
    orgNoteCountdown,
    currentPool,
    poolCompleted,
    poolTotal,
    poolProgress,
    hasPoolData,
    hasRankingData,
    hasTableauData,
  } = useKioskDisplay({ competition, pools, weapon, tableauMatches, onClose, ranking });

  return (
    <div onMouseMove={showMenu} style={KIOSK_STYLES.root}>
      {/* Menu auto-masquant */}
      <KioskMenu
        visible={menuVisible}
        currentView={currentView}
        hasPoolData={hasPoolData}
        hasRankingData={hasRankingData}
        hasTableauData={hasTableauData}
        onViewChange={setCurrentView}
        onClose={onClose}
      />

      {/* ===== VUE POULES ===== */}
      {currentView === 'pools' && currentPool && (
        <KioskPoolsView
          competition={competition}
          pools={pools}
          currentPool={currentPool}
          currentPoolIndex={currentPoolIndex}
          onSelectPool={setCurrentPoolIndex}
          poolCompleted={poolCompleted}
          poolTotal={poolTotal}
          poolProgress={poolProgress}
        />
      )}

      {/* ===== VUE CLASSEMENT ===== */}
      {currentView === 'ranking' && (
        <KioskRankingView
          competition={competition}
          overallRanking={overallRanking}
          isLaserSabre={isLaserSabre}
          scrollRef={rankingScrollRef}
        />
      )}

      {/* ===== VUE TABLEAU ===== */}
      {currentView === 'tableau' && (
        <KioskTableauView
          competition={competition}
          activeRound={activeRound}
          activeRoundMatches={activeRoundMatches}
          podium={podium}
          elimRanking={elimRanking}
          scrollRef={tableauScrollRef}
        />
      )}

      {/* ===== OVERLAY NOTE D'ORGANISATION ===== */}
      {orgNote && <KioskOrgNoteOverlay orgNote={orgNote} countdown={orgNoteCountdown} />}
    </div>
  );
};

export default React.memo(KioskDisplay);
