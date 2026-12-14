/**
 * BPM - Escrime - Onglet Salle (#2706, docs/adr/0067) : état temporel d'une journée.
 * Une requête du contrat (getDayTimeline), relue toutes les 5 s et au retour sur la fenêtre,
 * comme l'avancement de l'accueil (docs/adr/0062).
 * Licensed under GPL-3.0
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DayTimeline } from '../../../shared/types/eventDay';
import { useStationApi } from '../../../renderer/api/stationApi';

/** Délai entre deux relectures (ms) */
export const DAY_TIMELINE_REFRESH_MS = 5000;

export interface DayTimelineState {
  timeline: DayTimeline | null;
  /** Journée introuvable ou lecture refusée */
  error: boolean;
  /** Relit aussitôt (après un déplacement ou une publication, docs/adr/0077) */
  reload: () => Promise<void>;
}

export function useDayTimeline(dayId: string): DayTimelineState {
  const api = useStationApi().eventDay;
  const [state, setState] = useState<{ timeline: DayTimeline | null; error: boolean }>({
    timeline: null,
    error: false,
  });
  const loadRef = useRef<() => Promise<void>>(async () => {});
  const reload = useCallback(() => loadRef.current(), []);

  useEffect(() => {
    let cancelled = false;
    setState({ timeline: null, error: false });
    const load = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const timeline = await api.getTimeline(dayId);
        if (!cancelled) setState({ timeline, error: false });
      } catch {
        if (!cancelled) setState(s => ({ timeline: s.timeline, error: true }));
      }
    };
    loadRef.current = load;
    void load();
    const timer = window.setInterval(load, DAY_TIMELINE_REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('focus', load);
    };
  }, [api, dayId]);

  return { ...state, reload };
}
