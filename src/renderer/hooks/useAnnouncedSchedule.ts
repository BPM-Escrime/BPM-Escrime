/**
 * BPM - Escrime - Horaire annoncé de l'épreuve (#2702, docs/adr/0079 §3, §9)
 * Lit la dernière version publiée du plan de la journée par la requête du contrat
 * `getAnnouncedSchedule` (jamais par window.electronAPI, ADR-0030) : l'heure imprimée sur les
 * feuilles de poule, de match et sur l'arbre, et comprise dans leur empreinte (docs/adr/0064).
 * Une publication n'écrit pas dans le journal de l'épreuve : l'horaire est relu à l'ouverture,
 * au retour sur la fenêtre et à intervalle régulier, comme l'onglet Salle (useDayTimeline).
 * Licensed under GPL-3.0
 */
import { useEffect, useState } from 'react';
import { useBpmClient } from '../api/BpmClientContext';
import type { AnnouncedSchedule } from '../../shared/types/eventDay';
import { logger, LogCategory } from '../../shared/services/logger';

/** Délai entre deux relectures (ms) */
export const ANNOUNCED_SCHEDULE_REFRESH_MS = 10000;

/** Même version publiée : on garde l'objet déjà lu, pour ne pas recalculer les empreintes */
const sameVersion = (a: AnnouncedSchedule | null, b: AnnouncedSchedule | null): boolean =>
  a === b ||
  (!!a &&
    !!b &&
    a.competitionId === b.competitionId &&
    a.version === b.version &&
    a.publishedAt === b.publishedAt);

/** Horaire annoncé de l'épreuve ; null sans version publiée, hors journée ou lecture refusée */
export function useAnnouncedSchedule(competitionId: string | undefined): AnnouncedSchedule | null {
  const client = useBpmClient();
  // Horaire lu et épreuve à laquelle il appartient : changer d'épreuve ne montre jamais l'ancien
  const [read, setRead] = useState<{ id: string; schedule: AnnouncedSchedule | null } | null>(null);

  useEffect(() => {
    if (!competitionId) return;
    let cancelled = false;
    const load = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const got = await client.query('getAnnouncedSchedule', { competitionId });
        // Réponse inattendue (client de test, ancien moteur) : traitée comme « pas de version »
        const next = got && Array.isArray(got.blocks) ? got : null;
        if (!cancelled)
          setRead(prev =>
            prev && prev.id === competitionId && sameVersion(prev.schedule, next)
              ? prev
              : { id: competitionId, schedule: next }
          );
      } catch (e) {
        // Moteur indisponible (tests, poste sans contrat) : pas d'heure, feuilles en blanc
        logger.debug(LogCategory.UI, 'getAnnouncedSchedule indisponible', e);
      }
    };
    void load();
    const timer = window.setInterval(load, ANNOUNCED_SCHEDULE_REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('focus', load);
    };
  }, [client, competitionId]);

  return read && read.id === competitionId ? read.schedule : null;
}
