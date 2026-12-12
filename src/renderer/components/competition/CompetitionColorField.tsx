/**
 * BPM - Escrime - Couleur de l'épreuve (#2683) : palette ou couleur libre.
 * Liseré des cartes de l'accueil, bandeau de l'épreuve, onglet.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Check } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import { COMPETITION_COLORS } from '../../../shared/domain/competition/competitionColor';

export interface CompetitionColorFieldProps {
  id: string;
  value: string;
  onChange: (color: string) => void;
}

/** Couleur de la pastille par variable CSS (pas de style en ligne, cliquet inlineStyle) */
const swatchRef = (color: string) => (el: HTMLElement | null) =>
  el?.style.setProperty('--swatch-color', color);

export const CompetitionColorField: React.FC<CompetitionColorFieldProps> = ({
  id,
  value,
  onChange,
}) => {
  const { t } = useTranslation();
  const current = value.toUpperCase();
  return (
    <fieldset className="form-group competition-color-field">
      <legend className="form-label">{t('competition.color')}</legend>
      <div className="competition-color-swatches">
        {COMPETITION_COLORS.map(color => (
          <button
            key={color}
            type="button"
            ref={swatchRef(color)}
            className="competition-color-swatch"
            aria-pressed={current === color}
            aria-label={t('competition.color_swatch', { color })}
            title={color}
            onClick={() => onChange(color)}
          >
            {current === color && <Check size={14} aria-hidden="true" />}
          </button>
        ))}
        <label className="competition-color-custom" htmlFor={id}>
          {t('competition.color_custom')}
          <input
            id={id}
            type="color"
            className="competition-color-input"
            value={current.toLowerCase()}
            onChange={e => onChange(e.target.value.toUpperCase())}
          />
        </label>
      </div>
    </fieldset>
  );
};
