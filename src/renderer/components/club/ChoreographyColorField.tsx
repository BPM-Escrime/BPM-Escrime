/**
 * BPM - Escrime - Couleur facultative : sans choix, celle par défaut ; le bouton y revient.
 * Licensed under GPL-3.0
 */
import React from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from '../common/Button';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  label: string;
  /** Précise à qui s'applique la couleur, pour les lecteurs d'écran */
  context?: string;
  value: string | undefined;
  fallback: string;
  onChange: (color: string | undefined) => void;
}

export const ColorField: React.FC<Props> = ({ label, context, value, fallback, onChange }) => {
  const { t } = useTranslation();
  const name = context ? `${context} · ${label}` : label;
  return (
    <div className="choreo-field">
      <span>{label}</span>
      <div className="club-row">
        <input
          type="color"
          aria-label={name}
          value={value ?? fallback}
          onChange={e => onChange(e.target.value)}
        />
        {value && (
          <Button
            icon={<RotateCcw size={15} />}
            aria-label={`${name} · ${t('choreo.look_reset')}`}
            onClick={() => onChange(undefined)}
          />
        )}
      </div>
    </div>
  );
};
