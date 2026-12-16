/**
 * BPM - Escrime - Paramètres → Affichage → Vision des couleurs et contraste (#2472)
 * Préférences de l'écran (localStorage, services/displayVision.ts), appliquées immédiatement.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { useTranslation } from '../hooks/useTranslation';
import {
  COLOR_VISIONS,
  CONTRASTS,
  normalizeColorVision,
  normalizeContrast,
  type ColorVision,
  type Contrast,
} from '../services/displayVision';
import { HINT } from './settingsModal.styles';

interface Props {
  colorVision: ColorVision;
  contrast: Contrast;
  onColorVisionChange: (value: ColorVision) => void;
  onContrastChange: (value: Contrast) => void;
}

export const VisionSettingsSection: React.FC<Props> = ({
  colorVision,
  contrast,
  onColorVisionChange,
  onContrastChange,
}) => {
  const { t } = useTranslation();
  return (
    <>
      <div className="form-group">
        <label htmlFor="settings-color-vision">{t('settings.color_vision')}</label>
        <select
          id="settings-color-vision"
          className="form-input form-select"
          value={colorVision}
          aria-describedby="settings-color-vision-hint"
          onChange={e => onColorVisionChange(normalizeColorVision(e.target.value))}
        >
          {COLOR_VISIONS.map(v => (
            <option key={v} value={v}>
              {t(`settings.color_vision_${v}`)}
            </option>
          ))}
        </select>
        <p id="settings-color-vision-hint" style={HINT}>
          {t('settings.color_vision_hint')}
        </p>
      </div>
      <div className="form-group">
        <label htmlFor="settings-contrast">{t('settings.contrast')}</label>
        <select
          id="settings-contrast"
          className="form-input form-select"
          value={contrast}
          onChange={e => onContrastChange(normalizeContrast(e.target.value))}
        >
          {CONTRASTS.map(c => (
            <option key={c} value={c}>
              {t(`settings.contrast_${c}`)}
            </option>
          ))}
        </select>
      </div>
    </>
  );
};
