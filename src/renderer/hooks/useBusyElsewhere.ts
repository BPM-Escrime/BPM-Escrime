/**
 * BPM - Escrime - Arbitres de l'épreuve occupés dans une autre épreuve
 * de la même journée (#1714). Clé = id d'arbitre de l'épreuve.
 * Licensed under GPL-3.0
 */
import { useEffect, useState } from 'react';
import type { DayRefereeAssignment } from '../../shared/types/eventDay';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { useIsClientStation } from '../components/app/ClientConnectionControl';

const POLL_MS = 10_000;

/** Sans épreuve (préparation sans arbitres), rien n'est lu */
export function useBusyElsewhere(
  competitionId: string | undefined
): Record<string, DayRefereeAssignment[]> {
  const [busy, setBusy] = useState<Record<string, DayRefereeAssignment[]>>({});
  const api = useStationApi().eventDay;
  // Poste client (#2725) : la journée est sur le poste serveur, pas dans la base locale ; rien
  // n'est lu plutôt qu'un faux « rien à signaler » (fonction du poste, jamais relayée)
  const clientStation = useIsClientStation();
  useEffect(() => {
    if (!competitionId || !stationAvailable() || clientStation !== false) return;
    let alive = true;
    const load = () =>
      api
        .getBusyElsewhere(competitionId)
        .then(r => {
          if (alive) setBusy(r ?? {});
        })
        .catch(() => {
          /* journée indisponible : rien à signaler */
        });
    void load();
    const timer = setInterval(load, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [api, competitionId, clientStation]);
  return busy;
}
