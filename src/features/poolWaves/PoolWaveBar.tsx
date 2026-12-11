/**
 * BPM - Escrime - Pilotage des vagues d'un tour en vagues (phase Poules) (#1118, docs/adr/0043)
 * Le DT lance chaque vague (toutes les poules en même temps) une fois la précédente saisie,
 * et peut arrêter les vagues avant leur terme pour passer au classement.
 * Licensed under GPL-3.0
 */

import React, { useState } from 'react';
import type { Pool } from '../../shared/types';
import { useTranslation } from '../../renderer/hooks/useTranslation';
import { canLaunchNextWave, isWaveComplete, waveCount } from '../../shared/domain/pools/waves';
import PoolWavePrintDialog from './PoolWavePrintDialog';
import { Button } from '../../renderer/components/common/Button';

interface PoolWaveBarProps {
  pools: Pool[];
  launchedWave: number;
  wavesEnded: boolean;
  onLaunchWave: (wave: number) => void;
  onEndWaves: () => void;
  onResumeWaves: () => void;
  /** Imprime les feuilles de match de la vague active (même rendu que les feuilles du tableau) */
  onPrintWaveSheets?: () => void;
  /** Imprime les feuilles d'un intervalle de vagues (impression anticipée, #1441) */
  onPrintWaveRange?: (from: number, to: number) => void;
}

const PoolWaveBar: React.FC<PoolWaveBarProps> = ({
  pools,
  launchedWave,
  wavesEnded,
  onLaunchWave,
  onEndWaves,
  onResumeWaves,
  onPrintWaveSheets,
  onPrintWaveRange,
}) => {
  const { t } = useTranslation();
  const [showRangeDialog, setShowRangeDialog] = useState(false);
  const total = waveCount(pools);
  const next = launchedWave + 1;
  const canLaunch = canLaunchNextWave(pools, launchedWave);
  const allDone = launchedWave >= total && isWaveComplete(pools, launchedWave);

  return (
    <div className="card pool-wave-bar-1" role="region" aria-label={t('poolWaves.waves')}>
      <strong>
        {launchedWave === 0
          ? t('poolWaves.no_wave')
          : t('poolWaves.waves_progress', { current: String(launchedWave), total: String(total) })}
      </strong>
      {wavesEnded ? (
        <>
          <span className="text-muted">{t('poolWaves.waves_ended')}</span>
          <Button type="button" size="sm" onClick={onResumeWaves}>
            {t('poolWaves.resume_waves')}
          </Button>
        </>
      ) : (
        <>
          {launchedWave < total && (
            <Button
              type="button"
              variant="primary"
              disabledReason={!canLaunch && t('poolWaves.wave_incomplete')}
              onClick={() => onLaunchWave(next)}
            >
              {t('poolWaves.launch_wave', { n: String(next) })}
            </Button>
          )}
          {launchedWave > 0 && launchedWave < total && !canLaunch && (
            <span className="text-muted">{t('poolWaves.wave_incomplete')}</span>
          )}
          {allDone && <span className="text-muted">{t('poolWaves.all_waves_done')}</span>}
          {launchedWave > 0 && onPrintWaveSheets && (
            <Button type="button" onClick={onPrintWaveSheets}>
              {t('poolWaves.print_wave_sheets')}
            </Button>
          )}
          {onPrintWaveRange && total > 0 && (
            <Button
              type="button"

              onClick={() => setShowRangeDialog(true)}
            >
              {t('poolWaves.print_wave_range')}
            </Button>
          )}
          {launchedWave > 0 && !allDone && (
            <Button type="button" variant="warning" onClick={onEndWaves}>
              {t('poolWaves.end_waves')}
            </Button>
          )}
        </>
      )}
      {showRangeDialog && onPrintWaveRange && (
        <PoolWavePrintDialog
          total={total}
          defaultFrom={launchedWave + 1}
          onClose={() => setShowRangeDialog(false)}
          onConfirm={(from, to) => {
            setShowRangeDialog(false);
            onPrintWaveRange(from, to);
          }}
        />
      )}
      {launchedWave > 0 && !wavesEnded && !allDone && (
        <span className="pool-wave-bar-2">
          <span aria-hidden="true" className="pool-wave-bar-3" />
          <span className="text-muted">{t('poolWaves.wave_legend')}</span>
        </span>
      )}
    </div>
  );
};

export default PoolWaveBar;
