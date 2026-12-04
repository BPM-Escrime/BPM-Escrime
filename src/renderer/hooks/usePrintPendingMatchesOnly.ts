/**
 * BPM - Escrime - Feuilles de match du tableau : matchs sans résultat validé seulement (#2493)
 * Réglage du poste `printPendingMatchesOnly`, lu et écrit par le contrat (docs/adr/0022).
 * Valeur par défaut du code tant que le réglage n'est pas lu, et hors poste : activé.
 * Licensed under GPL-3.0
 */

import { useEffect, useState } from 'react';
import { APP_SETTINGS_DEFAULTS } from '../../shared/types/appSettings';
import { stationAvailable, useStationApi } from '../api/stationApi';

/** Événement de fenêtre émis par Paramètres ▸ Exports PDF quand le réglage change */
export const PRINT_PENDING_MATCHES_EVENT = 'bpm:print-pending-matches-only';

export function notifyPrintPendingMatchesOnlyChanged(enabled: boolean): void {
  window.dispatchEvent(new CustomEvent<boolean>(PRINT_PENDING_MATCHES_EVENT, { detail: enabled }));
}

export function usePrintPendingMatchesOnly(): boolean {
  const api = useStationApi().settings;
  const [enabled, setEnabled] = useState(APP_SETTINGS_DEFAULTS.printPendingMatchesOnly);

  useEffect(() => {
    if (!stationAvailable()) return;
    let alive = true;
    void api
      .get()
      .then(s => {
        if (alive)
          setEnabled(s.printPendingMatchesOnly ?? APP_SETTINGS_DEFAULTS.printPendingMatchesOnly);
      })
      .catch(() => undefined);
    const onChange = (e: Event) => setEnabled((e as CustomEvent<boolean>).detail === true);
    window.addEventListener(PRINT_PENDING_MATCHES_EVENT, onChange);
    return () => {
      alive = false;
      window.removeEventListener(PRINT_PENDING_MATCHES_EVENT, onChange);
    };
  }, [api]);

  return enabled;
}
