/**
 * BPM - Escrime - Bouton d'assignation de piste pour toute une poule (#1501)
 * Même principe que le bouton de désignation d'arbitre ; lié à la sélection de
 * piste de l'onglet Préparation (pool.strip).
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import Modal from '../common/Modal';
import { useTranslation } from '../../hooks/useTranslation';
import { stripNumbers } from '../../../shared/domain/planning/stripRange';
import { useStripAvailability } from '../../hooks/useStripAvailability';
import { Button } from '../common/Button';
import { MapPin } from 'lucide-react';
import { Icon } from '../common/Icon';
import { stripsLabel } from '../../../shared/domain/pools/splitPool';

interface PoolStripButtonProps {
  poolNumber: number;
  /** Piste actuelle de la poule (undefined = automatique) */
  strip?: number | null;
  /** Poule dédoublée : ses pistes ; le choix donne la première, les autres suivent (ADR-0074) */
  strips?: number[];
  /** Intervalle de pistes de la saisie distante */
  stripRange: { start: number; end: number };
  onChange: (strip: number | undefined) => void;
}

const GRID: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(4, 1fr)',
  gap: '0.5rem',
};

export const PoolStripButton: React.FC<PoolStripButtonProps> = ({
  poolNumber,
  strip,
  strips,
  stripRange,
  onChange,
}) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const unavailable = useStripAvailability(s => s.unavailable);
  const split = !!strips && strips.length > 1;
  const pick = (value: number | undefined) => {
    onChange(value);
    setOpen(false);
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t('poolView.assign_strip')}
        className={`pv-pill${strip != null ? ' is-assigned' : ''}${strip != null && unavailable.includes(strip) ? ' is-unavailable' : ''}`}
      >
        <Icon icon={MapPin} />{' '}
        {split
          ? t('poolView.strips_n', { list: stripsLabel(strips!) })
          : strip != null
            ? t('poolView.strip_n', { n: strip })
            : t('poolView.add_strip')}
      </button>
      {open && (
        <Modal title={t('poolView.assign_strip')} onClose={() => setOpen(false)} size="sm">
          <p className="u-hint mb-4">
            {split
              ? t('poolView.select_strips', { n: poolNumber, count: strips!.length })
              : t('poolView.select_strip', { n: poolNumber })}
          </p>
          <div style={GRID}>
            {/* Poule dédoublée : pas de retrait, le nombre de pistes change par « Repréparer » */}
            {!split && (
              <Button
                aria-label={t('actions.no_selection')}
                type="button"
                variant={strip == null ? 'primary' : 'secondary'}
                onClick={() => pick(undefined)}
              >
                –
              </Button>
            )}
            {stripNumbers(stripRange.start, stripRange.end).map(n => (
              <Button
                type="button"
                key={n}
                variant={strip === n ? 'primary' : 'secondary'}
                className={`${unavailable.includes(n) ? ' is-unavailable' : ''}`}
                onClick={() => pick(n)}
              >
                {n}
              </Button>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
};
