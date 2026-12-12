/**
 * BPM - Escrime - Indisponibilités datées des arbitres de l'épreuve (#2700, docs/adr/0068) :
 * arrivée, départ, pauses, par arbitre de l'épreuve (même clé que useBusyElsewhere).
 * Licensed under GPL-3.0
 */
import { useEffect, useState } from 'react';
import type { DayUnavailability } from '../../shared/types/eventDay';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { useIsClientStation } from '../components/app/ClientConnectionControl';

const POLL_MS = 30_000;

/** Hors journée ou hors poste : aucune fenêtre */
export function useRefereeAbsences(
  competitionId: string | undefined
): Record<string, DayUnavailability[]> {
  const [absences, setAbsences] = useState<Record<string, DayUnavailability[]>>({});
  const api = useStationApi().eventDay;
  // Poste client (#2725) : la journée est sur le poste serveur, pas dans la base locale ; rien
  // n'est lu plutôt qu'un faux « rien à signaler » (fonction du poste, jamais relayée)
  const clientStation = useIsClientStation();
  useEffect(() => {
    if (!competitionId || !stationAvailable() || clientStation !== false) return;
    let alive = true;
    const load = () =>
      api
        .getRefereeAbsences(competitionId)
        .then(r => {
          if (alive) setAbsences(r ?? {});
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
  return absences;
}
