/**
 * BPM - Escrime - Paramètres → Club / Entraînement → Animation de la salve
 * Réglage du poste `salveAnimation` : lu par la tablette arbitre et l'écran d'arène du serveur
 * d'entraînement (Mode Club compris) à leur chargement (/api/session).
 * Licensed under GPL-3.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { useToast } from './Toast';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { HINT, BOLD, TOGGLE_LABEL } from './settingsModal.styles';

export const SalveAnimationSettingsSection: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useStationApi().settings;
  /** Case « Désactiver l'animation » : null tant que le réglage n'est pas lu */
  const [disabled, setDisabled] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void api
      .get()
      .then(s => {
        if (alive) setDisabled(s.salveAnimation === false);
      })
      .catch(() => {
        if (alive) setDisabled(false);
      });
    return () => {
      alive = false;
    };
  }, [api]);

  if (!stationAvailable()) return null;

  const handleChange = async (checked: boolean) => {
    setDisabled(checked);
    try {
      const s = await api.update({ salveAnimation: !checked });
      setDisabled(s.salveAnimation === false);
    } catch {
      setDisabled(!checked);
      showToast(t('settings.salve_animation_error'), 'error');
    }
  };

  return (
    <div className="form-group">
      <label style={BOLD}>{t('settings.salve_animation_title')}</label>
      <p style={HINT}>{t('settings.salve_animation_hint')}</p>
      <label className="u-row cursor-pointer">
        <input
          type="checkbox"
          checked={disabled === true}
          disabled={disabled === null}
          onChange={e => void handleChange(e.target.checked)}
        />
        <span style={TOGGLE_LABEL}>{t('settings.salve_animation_disable')}</span>
      </label>
    </div>
  );
};

export default SalveAnimationSettingsSection;
