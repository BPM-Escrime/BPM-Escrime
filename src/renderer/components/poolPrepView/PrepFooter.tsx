/**
 * BPM - Escrime - Préparation des poules : pied (annulation, lancement) (#2200)
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Button } from '../common/Button';
import { RESTORE_WINDOW_MINUTES, formatElapsedTime } from './poolPrepHelpers';
import { useTranslation } from '../../hooks/useTranslation';

interface PrepFooterProps {
  locked: boolean;
  canRestore: boolean;
  timeSinceLastChange: number;
  onRestore: () => void;
  onCancelReprepare?: () => void;
  /** Faux quand la barre de navigation porte déjà le bouton (#945) */
  showLaunch: boolean;
  onLaunch: () => void;
  launchDisabled: boolean;
  launchDisabledReason: string;
  launchLabel: string;
}

export const PrepFooter: React.FC<PrepFooterProps> = ({
  locked,
  canRestore,
  timeSinceLastChange,
  onRestore,
  onCancelReprepare,
  showLaunch,
  onLaunch,
  launchDisabled,
  launchDisabledReason,
  launchLabel,
}) => {
  const { t } = useTranslation();
  return (
    <div className="pool-prep-footer is-045666">
      {!locked && (
        <div className="is-d06f59">
          <Button
            onClick={onRestore}
            disabledReason={!canRestore && t('disabledReason.nothing_to_undo')}
            style={{
              fontSize: '0.875rem',
              padding: '0.5rem 1rem',
            }}
          >
            {t('pools.prep_undo')}
          </Button>
          {canRestore && (
            <div className="is-9a904f">
              <div className="pool-prep-undo-bar">
                <div
                  className={`pool-prep-undo-bar-fill${timeSinceLastChange > RESTORE_WINDOW_MINUTES * 60 - 60 ? ' expiring' : ''}`}
                  style={{
                    width: `${Math.max(0, (1 - timeSinceLastChange / (RESTORE_WINDOW_MINUTES * 60)) * 100)}%`,
                  }}
                />
              </div>
              <span
                style={{
                  fontSize: '0.75rem',
                  color:
                    timeSinceLastChange > RESTORE_WINDOW_MINUTES * 60 - 60
                      ? 'var(--color-danger)'
                      : 'var(--color-text-muted)',
                }}
              >
                {t('pools.prep_window', {
                  elapsed: formatElapsedTime(timeSinceLastChange),
                  max: RESTORE_WINDOW_MINUTES,
                })}
              </span>
            </div>
          )}
        </div>
      )}

      {onCancelReprepare && (
        <Button
          onClick={onCancelReprepare}
          title={t('pools.prep_reprepare_cancel_title')}
          className="pool-prep-discard-btn"
          data-testid="pool-prep-reprepare-cancel"
        >
          {t('pools.prep_reprepare_cancel')}
        </Button>
      )}

      {/* Bouton déjà présent dans la barre de navigation (#945) : pas de doublon */}
      {showLaunch && (
        <Button
          variant="primary"
          className="is-be99a9"
          onClick={onLaunch}
          disabledReason={launchDisabled && launchDisabledReason}
        >
          {launchLabel} →
        </Button>
      )}
    </div>
  );
};
