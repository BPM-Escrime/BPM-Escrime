/**
 * BPM - Escrime - Mode développeur (#2378)
 * Réglage du poste `developerMode`, lu par le contrat (réglages du poste, `getStationSettings`).
 * Éteint par défaut, et hors poste (navigateur, tests sans pont). Donne le remplissage
 * automatique des scores (démonstration, tests, formation) ; ne change aucune règle.
 * Licensed under GPL-3.0
 */

import { useEffect, useState } from 'react';
import { APP_SETTINGS_DEFAULTS } from '../../shared/types/appSettings';
import { stationAvailable, useStationApi } from '../api/stationApi';

/** Événement de fenêtre émis par Paramètres ▸ Système quand le réglage change */
export const DEVELOPER_MODE_EVENT = 'bpm:developer-mode';

export function notifyDeveloperModeChanged(enabled: boolean): void {
  window.dispatchEvent(new CustomEvent<boolean>(DEVELOPER_MODE_EVENT, { detail: enabled }));
}

export function useDeveloperMode(): boolean {
  const api = useStationApi().settings;
  const [enabled, setEnabled] = useState(APP_SETTINGS_DEFAULTS.developerMode);

  useEffect(() => {
    let alive = true;
    if (stationAvailable()) {
      void api
        .get()
        .then(s => {
          if (alive) setEnabled(s.developerMode === true);
        })
        .catch(() => undefined);
    }
    const onChange = (e: Event) => setEnabled((e as CustomEvent<boolean>).detail === true);
    window.addEventListener(DEVELOPER_MODE_EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(DEVELOPER_MODE_EVENT, onChange);
    };
  }, [api]);

  return enabled;
}
