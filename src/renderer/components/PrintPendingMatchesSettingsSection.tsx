/**
 * BPM - Escrime - Paramètres → Exports PDF → Matchs déjà saisis (#2493)
 * Réglage du poste : les feuilles de match du tableau ne proposent que les matchs sans résultat
 * validé. Activé par défaut.
 * Licensed under GPL-3.0
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { useToast } from './Toast';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { APP_SETTINGS_DEFAULTS } from '../../shared/types/appSettings';
import { notifyPrintPendingMatchesOnlyChanged } from '../hooks/usePrintPendingMatchesOnly';
import { HINT, BOLD, TOGGLE_LABEL } from './settingsModal.styles';

export const PrintPendingMatchesSettingsSection: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useStationApi().settings;
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    void api
      .get()
      .then(s => {
        if (alive)
          setEnabled(s.printPendingMatchesOnly ?? APP_SETTINGS_DEFAULTS.printPendingMatchesOnly);
      })
      .catch(() => {
        if (alive) setEnabled(APP_SETTINGS_DEFAULTS.printPendingMatchesOnly);
      });
    return () => {
      alive = false;
    };
  }, [api]);

  if (!stationAvailable()) return null;

  const handleChange = async (checked: boolean) => {
    setEnabled(checked);
    try {
      const s = await api.update({ printPendingMatchesOnly: checked });
      const value = s.printPendingMatchesOnly !== false;
      setEnabled(value);
      notifyPrintPendingMatchesOnlyChanged(value);
    } catch {
      setEnabled(!checked);
      showToast(t('settings.print_pending_error'), 'error');
    }
  };

  return (
    <div className="form-group">
      <label style={BOLD}>{t('settings.print_pending_title')}</label>
      <p style={HINT}>{t('settings.print_pending_hint')}</p>
      <label className="u-row cursor-pointer">
        <input
          type="checkbox"
          data-testid="print-pending-toggle"
          checked={enabled === true}
          disabled={enabled === null}
          onChange={e => void handleChange(e.target.checked)}
        />
        <span style={TOGGLE_LABEL}>{t('settings.print_pending_enable')}</span>
      </label>
    </div>
  );
};

export default PrintPendingMatchesSettingsSection;
