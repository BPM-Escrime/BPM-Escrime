/**
 * BPM - Escrime - Paramètres → Système → Mode développeur (#2378)
 * Réglage du poste, éteint par défaut : remplissage automatique des scores (poule et tableau)
 * et bouton « Match précédent » de la tablette d'arbitre, pour la démonstration, les tests et la
 * formation. Ne change aucune règle.
 * Licensed under GPL-3.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { useToast } from './Toast';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { notifyDeveloperModeChanged } from '../hooks/useDeveloperMode';
import { HINT, BOLD, TOGGLE_LABEL } from './settingsModal.styles';

export const DeveloperModeSettingsSection: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useStationApi().settings;
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void api
      .get()
      .then(s => {
        if (alive) setEnabled(s.developerMode === true);
      })
      .catch(() => {
        if (alive) setEnabled(false);
      });
    return () => {
      alive = false;
    };
  }, [api]);

  if (!stationAvailable()) return null;

  const handleChange = async (checked: boolean) => {
    setEnabled(checked);
    try {
      const s = await api.update({ developerMode: checked });
      const value = s.developerMode === true;
      setEnabled(value);
      notifyDeveloperModeChanged(value);
    } catch {
      setEnabled(!checked);
      showToast(t('settings.developer_mode_error'), 'error');
    }
  };

  return (
    <div className="form-group">
      <label style={BOLD}>{t('settings.developer_mode_title')}</label>
      <p style={HINT}>{t('settings.developer_mode_hint')}</p>
      <label className="u-row cursor-pointer">
        <input
          type="checkbox"
          data-testid="developer-mode-toggle"
          checked={enabled === true}
          disabled={enabled === null}
          onChange={e => void handleChange(e.target.checked)}
        />
        <span style={TOGGLE_LABEL}>{t('settings.developer_mode_enable')}</span>
      </label>
    </div>
  );
};

export default DeveloperModeSettingsSection;
