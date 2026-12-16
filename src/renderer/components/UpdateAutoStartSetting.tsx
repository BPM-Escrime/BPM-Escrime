/**
 * BPM - Escrime - Paramètres → Système → Mises à jour : installation automatique au démarrage
 * Licensed under GPL-3.0
 *
 * Windows seul (docs/adr/0077) : opérations getUpdateAutoOnStart et setUpdateAutoOnStart du
 * contrat. Masqué hors poste (navigateur) et hors Windows. Sans « Vérifier automatiquement »,
 * aucun contrôle de démarrage n'a lieu : la case est alors inactive.
 */

import React, { useEffect, useState } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { HINT, BOLD, TOGGLE_LABEL } from './settingsModal.styles';

interface Props {
  /** « Vérifier automatiquement » est actif : condition du contrôle de démarrage */
  autoCheckEnabled: boolean;
}

const UpdateAutoStartSetting: React.FC<Props> = ({ autoCheckEnabled }) => {
  const { t } = useTranslation();
  const station = useStationApi();
  const [state, setState] = useState<{ enabled: boolean; supported: boolean } | null>(null);

  useEffect(() => {
    if (!stationAvailable()) return; // hors poste (navigateur, tests sans pont)
    station.updater
      .getAutoOnStart()
      .then(setState)
      .catch(() => {
        // poste indisponible : réglage masqué
      });
  }, [station]);

  if (!state?.supported) return null;

  const change = (enabled: boolean) => {
    setState({ ...state, enabled });
    station.updater.setAutoOnStart(enabled).catch(() => {
      setState(current => (current ? { ...current, enabled: !enabled } : current));
    });
  };

  return (
    <div className="form-group">
      <label style={BOLD}>{t('settings.updates_auto_start_title')}</label>
      <p style={HINT}>{t('settings.updates_auto_start_hint')}</p>
      <label className="u-row cursor-pointer">
        <input
          type="checkbox"
          checked={state.enabled}
          disabled={!autoCheckEnabled}
          onChange={e => change(e.target.checked)}
        />
        <span style={TOGGLE_LABEL}>{t('settings.updates_auto_start_enable')}</span>
      </label>
      {!autoCheckEnabled && <p style={HINT}>{t('settings.updates_auto_start_needs_check')}</p>}
    </div>
  );
};

export default UpdateAutoStartSetting;
