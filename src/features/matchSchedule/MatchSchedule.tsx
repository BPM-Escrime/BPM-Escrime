/**
 * BPM - Escrime - Heure prévue de chaque match sur l'écran de l'épreuve (#2473, docs/adr/0070 §3)
 * Une requête du contrat (getMatchSchedule), relue toutes les 30 s et au retour sur la fenêtre ;
 * affichée « ≈ HH:MM » pour un match ni joué ni en cours. Écran du DT seul : rien sur le réseau ;
 * rien non plus sur un poste client, la journée étant sur le poste serveur (#2725).
 * Licensed under GPL-3.0
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { formatTime } from '../../shared/utils/localeFormat';
import { useTranslation } from '../../renderer/hooks/useTranslation';
import { useStationApi } from '../../renderer/api/stationApi';
import { useIsClientStation } from '../../renderer/components/app/ClientConnectionControl';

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
  // Poste client (#2725) : journée du poste serveur, absente de la base locale → pas d'estimation
  const clientStation = useIsClientStation();

  useEffect(() => {
    let cancelled = false;
    setTimes(NONE);
    if (clientStation !== false) return;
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
  }, [api, competitionId, clientStation]);

  return <MatchScheduleContext.Provider value={times}>{children}</MatchScheduleContext.Provider>;
};

/** Heure prévue (ISO) d'un match ; null : réglé, en cours, sans estimation ou hors journée */
export const usePlannedAt = (matchId: string): string | null =>
  useContext(MatchScheduleContext)[matchId] ?? null;

/** HH:MM sur 24 h dans toutes les langues (zh-HK passerait sinon sur 12 h : « 下午10:05 ») */
export const plannedClock = (at: string): string =>
  formatTime(at, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const PlannedLabel: React.FC<{ at: string }> = ({ at }) => {
  const { t } = useTranslation();
  const time = plannedClock(at);
  return (
    <span className="planned-time" title={t('matchSchedule.planned_hint', { time })}>
      {t('matchSchedule.planned', { time })}
    </span>
  );
};

/**
 * « ≈ HH:MM », rien sans heure prévue (ni traduction requise hors de l'écran de l'épreuve).
 * `open` : le match n'est ni joué ni commencé d'après l'écran, qui le sait avant la relecture
 * suivante (30 s) ; faux → rien, même si la dernière relecture donnait une heure.
 */
export const PlannedTime: React.FC<{ matchId: string; open?: boolean }> = ({
  matchId,
  open = true,
}) => {
  const at = usePlannedAt(matchId);
  return at && open ? <PlannedLabel at={at} /> : null;
};
