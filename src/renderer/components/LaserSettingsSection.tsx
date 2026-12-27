/**
 * BPM - Escrime - Paramètres → Sabre Laser
 * Réglages du poste de la contre-attaque (bouton « CA » par tireur) et de la salve, chacun pour
 * l'entraînement et pour la compétition, lus par la tablette arbitre à son chargement (/api/session). `StationToggle` sert aussi à la
 * correction d'un carton (Paramètres → Arbitrage).
 * Licensed under GPL-3.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { useToast } from './Toast';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { HINT, BOLD, TOGGLE_LABEL } from './settingsModal.styles';

type LaserKey =
  | 'laserCounterAttack'
  | 'laserCounterAttackCompetition'
  | 'laserSalve'
  | 'laserSalveCompetition'
  | 'cardCorrection';

interface LaserToggleProps {
  settingKey: LaserKey;
  /** Valeur par défaut du code si le réglage n'est pas lu */
  defaultOn: boolean;
  titleKey: string;
  hintKey: string;
  enableKey: string;
}

export const StationToggle: React.FC<LaserToggleProps> = ({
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
    defaultOn ? s[settingKey] !== false : s[settingKey] === true;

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
      const s = await api.update({ [settingKey]: checked });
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

const ITEMS = {
  laser_counter_attack: { settingKey: 'laserCounterAttack', defaultOn: false },
  laser_counter_attack_competition: {
    settingKey: 'laserCounterAttackCompetition',
    defaultOn: false,
  },
  laser_salve: { settingKey: 'laserSalve', defaultOn: true },
  laser_salve_competition: { settingKey: 'laserSalveCompetition', defaultOn: false },
} as const;

/** Section « Sabre Laser » : un réglage par item (contre-attaque, salve ; entraînement et compétition) */
export const LaserSettingsSection: React.FC<{ item: keyof typeof ITEMS }> = ({ item }) => (
  <StationToggle
    key={item}
    {...ITEMS[item]}
    titleKey={`settings.${item}_title`}
    hintKey={`settings.${item}_hint`}
    enableKey={`settings.${item}_enable`}
  />
);

export default LaserSettingsSection;
