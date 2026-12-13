/**
 * BPM - Escrime - Phase « Poules » de la compétition (extrait de CompetitionView, #1599)
 * Licensed under GPL-3.0
 */
import React, { Suspense, useMemo } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { Pool, Weapon } from '../../../shared/types';
import PoolWaveBar from '../../../features/poolWaves/PoolWaveBar';
import { useTranslation } from '../../hooks/useTranslation';
import EmptyState from '../common/EmptyState';
import { PoolViewSkeleton } from '../Skeleton';
import { presetScale } from '../pool/WindowSizePresets';
import { PhaseEmptyIcon } from './phaseIcons';
import PoolsToolbar from './PoolsToolbar';
import SinglePoolNav from './SinglePoolNav';
import MatchCodeSearch from '../tableau/MatchCodeSearch';
import { usePoolCodeSearch } from './usePoolCodeSearch';
import type { PoolOpenNext } from '../pool/poolViewTypes';
import type { PrintTracking } from '../../hooks/usePrintTracking';
import {
  poolSheetDocument,
  type PrintedDocumentRef,
} from '../../../shared/domain/printing/printFingerprint';
import { summarizePrints } from '../../../shared/domain/printing/printStatus';

const PoolView = React.lazy(() => import('../PoolView'));

type ToolbarProps = React.ComponentProps<typeof PoolsToolbar>;

interface PoolsPhaseProps {
  poolRoundSelector: React.ReactNode;
  /** Tour courant non tiré (appel d'un tour suivant) : annonce, ou tour impossible */
  roundNotice?: React.ReactNode;
  /** Tour terminé consulté (lecture seule) ; null = tour courant */
  historyPools: Pool[] | null;
  pools: Pool[];
  weapon: Weapon;
  competitionId: string;
  competitionTitle: string;
  tieBreakByVictory: boolean;
  poolMaxScore: number;
  isLaserSabre: boolean;
  onBackToCheckin: () => void;
  renderPoolCard: (
    pool: Pool,
    poolIndex: number,
    openNext?: PoolOpenNext,
    onPrintPool?: () => void
  ) => React.ReactNode;
  /** Entrée en équipes : colonne « Cat. » des poules (#1864) */
  isTeamEntry: boolean;
  /** Tour en vagues (ordre « waves » de la formule) : barre des vagues */
  isWaves: boolean;
  launchedWave: number;
  wavesEnded: boolean;
  onLaunchWave: (wave: number) => void;
  onEndWaves: () => void | Promise<void>;
  onResumeWaves: () => void;
  onPrintWaveSheets: () => void;
  onPrintWaveRange: (from: number, to: number) => void | Promise<void>;
  // Affichage
  poolCardSize: ToolbarProps['poolCardSize'];
  onPoolCardSizeChange: ToolbarProps['onPoolCardSizeChange'];
  poolsViewMode: 'grid' | 'single';
  onPoolsViewModeChange: (mode: 'grid' | 'single') => void;
  singlePoolIndex: number;
  setSinglePoolIndex: Dispatch<SetStateAction<number>>;
  /** Boîte d'impression des feuilles de poule : choix des poules, aperçu, PDF (#2603) */
  onPrint: (numbers?: number[]) => void;
  /** Référence de la feuille telle qu'elle sort (piste imprimée, docs/adr/0064) */
  sheetDocument?: (pool: Pool) => PrintedDocumentRef;
  /** Suivi des impressions de l'épreuve (docs/adr/0064) */
  printTracking?: PrintTracking;
}

const PoolsPhase: React.FC<PoolsPhaseProps> = ({
  poolRoundSelector,
  roundNotice,
  historyPools,
  pools,
  weapon,
  competitionId,
  competitionTitle,
  tieBreakByVictory,
  poolMaxScore,
  isLaserSabre,
  onBackToCheckin,
  renderPoolCard,
  isTeamEntry,
  isWaves,
  launchedWave,
  wavesEnded,
  onLaunchWave,
  onEndWaves,
  onResumeWaves,
  onPrintWaveSheets,
  onPrintWaveRange,
  poolCardSize,
  onPoolCardSizeChange,
  poolsViewMode,
  onPoolsViewModeChange,
  singlePoolIndex,
  setSinglePoolIndex,
  onPrint,
  sheetDocument,
  printTracking,
}) => {
  const { t } = useTranslation();
  // Champ « Poule (P3…) » : Ctrl+F ou « / », numéro + Entrée → saisie du prochain match
  const { handlePoolSearch, searchReset, openNextFor } = usePoolCodeSearch({
    pools,
    poolsViewMode,
    setSinglePoolIndex,
    t,
  });
  // État d'impression des feuilles du tour (empreinte courante, docs/adr/0064)
  const printIndex = printTracking?.index;
  const poolDocs = useMemo(
    () => pools.map(p => (sheetDocument ? sheetDocument(p) : poolSheetDocument(p))),
    [pools, sheetDocument]
  );
  const printSummary = useMemo(
    () => (printIndex ? summarizePrints(poolDocs, printIndex) : null),
    [poolDocs, printIndex]
  );
  return (
    <div className="content">
      {poolRoundSelector}
      {roundNotice}
      {historyPools ? (
        <div className="pools-phase-1">
          <Suspense fallback={null}>
            {historyPools.map(pool => (
              <div key={pool.id} className="pools-phase-2">
                {/* Tour terminé : consultation seule */}
                <div inert>
                  <PoolView
                    pool={pool}
                    weapon={weapon}
                    tieBreakByVictory={tieBreakByVictory}
                    competitionName={competitionTitle}
                    maxScore={poolMaxScore}
                    competitionId={competitionId}
                    onScoreUpdate={() => {}}
                  />
                </div>
              </div>
            ))}
          </Suspense>
        </div>
      ) : pools.length === 0 ? (
        <EmptyState
          icon={<PhaseEmptyIcon />}
          title={t('competitionView.no_pools')}
          description={t('competitionView.no_pools_hint')}
          actionLabel={t('competitionView.back_checkin')}
          onAction={onBackToCheckin}
        />
      ) : (
        <>
          {isWaves && (
            <PoolWaveBar
              pools={pools}
              launchedWave={launchedWave}
              wavesEnded={wavesEnded}
              onLaunchWave={onLaunchWave}
              onEndWaves={onEndWaves}
              onResumeWaves={onResumeWaves}
              onPrintWaveSheets={onPrintWaveSheets}
              onPrintWaveRange={onPrintWaveRange}
            />
          )}
          <PoolsToolbar
            isLaserSabre={isLaserSabre}
            isTeamEntry={isTeamEntry}
            poolCardSize={poolCardSize}
            onPoolCardSizeChange={onPoolCardSizeChange}
            poolsViewMode={poolsViewMode}
            onPoolsViewModeChange={onPoolsViewModeChange}
            poolCount={pools.length}
            onPrint={() => onPrint()}
            printSummary={printSummary}
            codeSearch={
              <MatchCodeSearch
                onSearch={handlePoolSearch}
                resetToken={searchReset}
                placeholder={t('competitionView.pool_search_placeholder')}
                label={t('competitionView.pool_search_label')}
                className="pools-code-search"
              />
            }
          />
          {poolsViewMode === 'single' ? (
            <>
              <SinglePoolNav
                pools={pools}
                singlePoolIndex={singlePoolIndex}
                setSinglePoolIndex={setSinglePoolIndex}
              />
              {/* Largeur ajustée au contenu, plafonnée (#1502) ; la taille de carte agit comme un zoom (#1124) */}
              <div className="pools-phase-3">
                <div
                  className="pools-single-card"
                  style={{
                    maxWidth: `${100 / presetScale(poolCardSize)}%`,
                    zoom: presetScale(poolCardSize),
                  }}
                >
                  <Suspense fallback={null}>
                    {pools[singlePoolIndex] &&
                      renderPoolCard(
                        pools[singlePoolIndex],
                        singlePoolIndex,
                        openNextFor(pools[singlePoolIndex].id),
                        () => onPrint([pools[singlePoolIndex].number])
                      )}
                  </Suspense>
                </div>
              </div>
            </>
          ) : (
            <div
              style={{
                display: 'grid',
                gap: '2rem',
                width: '100%',
                boxSizing: 'border-box',
                gridTemplateColumns: `repeat(auto-fill, minmax(min(100%, ${Math.round(Math.max(480, 280 + (pools[0]?.fencers?.length ?? 6) * 38) * presetScale(poolCardSize))}px), 1fr))`,
              }}
            >
              <Suspense fallback={<PoolViewSkeleton />}>
                {pools.map((pool, poolIndex) =>
                  renderPoolCard(pool, poolIndex, openNextFor(pool.id), () =>
                    onPrint([pool.number])
                  )
                )}
              </Suspense>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default React.memo(PoolsPhase);
