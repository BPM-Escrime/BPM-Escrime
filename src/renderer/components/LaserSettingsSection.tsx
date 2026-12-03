/**
 * BPM - Escrime - Paramètres → Sabre Laser
 * Réglages du poste `laserCounterAttack` (bouton « CA » par tireur) et `laserSalve` (bouton Salve),
 * lus par la tablette arbitre à son chargement (/api/session).
 * Licensed under GPL-3.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { useToast } from './Toast';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { HINT, BOLD, TOGGLE_LABEL } from './settingsModal.styles';

type LaserKey = 'laserCounterAttack' | 'laserSalve';

interface LaserToggleProps {
  settingKey: LaserKey;
  /** Valeur par défaut du code si le réglage n'est pas lu */
  defaultOn: boolean;
  titleKey: string;
  hintKey: string;
  enableKey: string;
}

const LaserToggle: React.FC<LaserToggleProps> = ({
  settingKey,
  defaultOn,
  titleKey,
  hintKey,
  enableKey,
}) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useStationApi().settings;
  /** null tant que le réglage n'est pas lu */
  const [enabled, setEnabled] = useState<boolean | null>(null);

  const readEnabled = (s: Partial<Record<LaserKey, boolean>>): boolean =>
    settingKey === 'laserSalve' ? s[settingKey] !== false : s[settingKey] === true;

  useEffect(() => {
    let alive = true;
    void api
      .get()
      .then(s => {
        if (alive) setEnabled(readEnabled(s));
      })
      .catch(() => {
        if (alive) setEnabled(defaultOn);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lecture unique au montage
  }, [api]);

  if (!stationAvailable()) return null;

  const handleChange = async (checked: boolean) => {
    setEnabled(checked);
    try {
      const s = await api.update(
        settingKey === 'laserSalve' ? { laserSalve: checked } : { laserCounterAttack: checked }
      );
      setEnabled(readEnabled(s));
    } catch {
      setEnabled(!checked);
      showToast(t('settings.laser_save_error'), 'error');
    }
  };

  return (
    <div className="form-group">
      <label style={BOLD}>{t(titleKey)}</label>
      <p style={HINT}>{t(hintKey)}</p>
      <label className="u-row cursor-pointer">
        <input
          type="checkbox"
          checked={enabled === true}
          disabled={enabled === null}
          onChange={e => void handleChange(e.target.checked)}
        />
        <span style={TOGGLE_LABEL}>{t(enableKey)}</span>
      </label>
    </div>
  );
};

/** Section « Sabre Laser » : un réglage par item (contre-attaque, salve) */
export const LaserSettingsSection: React.FC<{ item: 'laser_counter_attack' | 'laser_salve' }> = ({
  item,
}) =>
  item === 'laser_counter_attack' ? (
    <LaserToggle
      settingKey="laserCounterAttack"
      defaultOn={false}
      titleKey="settings.laser_counter_attack_title"
      hintKey="settings.laser_counter_attack_hint"
      enableKey="settings.laser_counter_attack_enable"
    />
  ) : (
    <LaserToggle
      settingKey="laserSalve"
      defaultOn
      titleKey="settings.laser_salve_title"
      hintKey="settings.laser_salve_hint"
      enableKey="settings.laser_salve_enable"
    />
  );

export default LaserSettingsSection;
