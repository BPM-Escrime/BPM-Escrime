/**
 * BPM - Escrime - Paramètres → Club : affichage du gâteau d'anniversaire (#2681).
 * Réglage du poste `clubBirthdayCake` : lu par le Mode Club à son affichage (en-tête,
 * annuaire, cartes de clubs).
 * Licensed under GPL-3.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { useToast } from './Toast';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { HINT, BOLD, TOGGLE_LABEL } from './settingsModal.styles';

export const ClubBirthdayCakeSettingsSection: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useStationApi().settings;
  /** Case « Masquer le gâteau » : null tant que le réglage n'est pas lu */
  const [hidden, setHidden] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void api
      .get()
      .then(s => {
        if (alive) setHidden(s.clubBirthdayCake === false);
      })
      .catch(() => {
        if (alive) setHidden(false);
      });
    return () => {
      alive = false;
    };
  }, [api]);

  if (!stationAvailable()) return null;

  const handleChange = async (checked: boolean) => {
    setHidden(checked);
    try {
      const s = await api.update({ clubBirthdayCake: !checked });
      setHidden(s.clubBirthdayCake === false);
    } catch {
      setHidden(!checked);
      showToast(t('settings.birthday_cake_error'), 'error');
    }
  };

  return (
    <div className="form-group">
      <label style={BOLD}>{t('settings.birthday_cake_title')}</label>
      <p style={HINT}>{t('settings.birthday_cake_hint')}</p>
      <label className="u-row cursor-pointer">
        <input
          type="checkbox"
          checked={hidden === true}
          disabled={hidden === null}
          onChange={e => void handleChange(e.target.checked)}
        />
        <span style={TOGGLE_LABEL}>{t('settings.birthday_cake_disable')}</span>
      </label>
    </div>
  );
};

export default ClubBirthdayCakeSettingsSection;
