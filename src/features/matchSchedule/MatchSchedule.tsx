/**
 * BPM - Escrime - Heure prévue de chaque match sur l'écran de l'épreuve (#2473, docs/adr/0070 §3)
 * Une requête du contrat (getMatchSchedule), relue toutes les 30 s et au retour sur la fenêtre ;
 * affichée « ≈ HH:MM » pour un match ni joué ni en cours. Écran du DT seul : rien sur le réseau.
 * Licensed under GPL-3.0
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { formatTime } from '../../shared/utils/localeFormat';
import { useTranslation } from '../../renderer/hooks/useTranslation';
import { useStationApi } from '../../renderer/api/stationApi';

/** Délai entre deux relectures (ms) : le calcul porte sur la journée entière */
export const MATCH_SCHEDULE_REFRESH_MS = 30_000;

type Times = Readonly<Record<string, string>>;
const NONE: Times = {};
const MatchScheduleContext = createContext<Times>(NONE);

/** Heures prévues des matchs de l'épreuve, pour les listes de matchs et les cartes du tableau */
export const MatchScheduleProvider: React.FC<{
  competitionId: string;
  children: React.ReactNode;
}> = ({ competitionId, children }) => {
  const api = useStationApi().eventDay;
  const [times, setTimes] = useState<Times>(NONE);

  useEffect(() => {
    let cancelled = false;
    setTimes(NONE);
    const load = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const schedule = await api.getMatchSchedule(competitionId);
        if (!cancelled) setTimes(schedule.matches);
      } catch {
        /* estimation indisponible : rien d'affiché */
      }
    };
    void load();
    const timer = window.setInterval(load, MATCH_SCHEDULE_REFRESH_MS);
    document.addEventListener('visibilitychange', load);
    window.addEventListener('focus', load);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('focus', load);
    };
  }, [api, competitionId]);

  return <MatchScheduleContext.Provider value={times}>{children}</MatchScheduleContext.Provider>;
};

/** Heure prévue (ISO) d'un match ; null : réglé, en cours, sans estimation ou hors journée */
export const usePlannedAt = (matchId: string): string | null =>
  useContext(MatchScheduleContext)[matchId] ?? null;

const PlannedLabel: React.FC<{ at: string }> = ({ at }) => {
  const { t } = useTranslation();
  const time = formatTime(at, { hour: '2-digit', minute: '2-digit' });
  return (
    <span className="planned-time" title={t('matchSchedule.planned_hint', { time })}>
      {t('matchSchedule.planned', { time })}
    </span>
  );
};

/** « ≈ HH:MM », rien sans heure prévue (ni traduction requise hors de l'écran de l'épreuve) */
export const PlannedTime: React.FC<{ matchId: string }> = ({ matchId }) => {
  const at = usePlannedAt(matchId);
  return at ? <PlannedLabel at={at} /> : null;
};
