/**
 * BPM - Escrime - Mode Club (#2681) : le gâteau d'anniversaire est-il affiché ? Réglage du poste
 * `clubBirthdayCake` (Paramètres → Club), activé par défaut tant qu'il n'est pas lu.
 * Licensed under GPL-3.0
 */

import { useEffect, useState } from 'react';
import { stationAvailable, useStationApi } from '../../api/stationApi';

export function useClubBirthdayCake(): boolean {
  const api = useStationApi();
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    if (!stationAvailable()) return;
    let alive = true;
    void api.settings
      .get()
      .then(s => {
        if (alive) setEnabled(s.clubBirthdayCake !== false);
      })
      .catch(() => {
        /* réglage illisible : gâteau affiché (valeur par défaut) */
      });
    return () => {
      alive = false;
    };
  }, [api]);

  return enabled;
}
