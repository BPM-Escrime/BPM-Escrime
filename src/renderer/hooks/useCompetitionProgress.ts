/**
 * BPM - Escrime - Avancement des épreuves de l'accueil (#2533, docs/adr/0062)
 * Une seule requête (listCompetitionProgress) pour toutes les cartes, relue à intervalle court
 * et au retour sur la fenêtre. Pas de lecture par carte.
 * Licensed under GPL-3.0
 */
import { useEffect, useState } from 'react';
import type { CompetitionProgressDTO } from '../../shared/api/contractProgress';
import { useBpmClient } from '../api/BpmClientContext';

/** Délai entre deux relectures de l'accueil (ms) */
const REFRESH_MS = 5000;

/** Avancement par identifiant d'épreuve ; vide tant que la première lecture n'a pas répondu */
export function useCompetitionProgress(
  enabled: boolean,
  /** Change quand la liste des épreuves change : relecture immédiate */
  refreshKey: number
): Map<string, CompetitionProgressDTO> {
  const client = useBpmClient();
  const [byId, setById] = useState<Map<string, CompetitionProgressDTO>>(() => new Map());

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    const load = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const rows = await client.query('listCompetitionProgress', {});
        if (!cancelled) setById(new Map(rows.map(row => [row.competitionId, row])));
      } catch {
        // Avancement facultatif : la carte reste utilisable sans lui
      }
    };
    void load();
    const timer = window.setInterval(load, REFRESH_MS);
    // Retour sur la fenêtre : visibilitychange (onglet) et focus (fenêtre Electron)
    document.addEventListener('visibilitychange', load);
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('focus', load);
    };
  }, [client, enabled, refreshKey]);

  return byId;
}
