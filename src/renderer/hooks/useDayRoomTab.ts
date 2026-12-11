/**
 * BPM - Escrime - Onglet Salle d'une journée (#2706, docs/adr/0067) côté fenêtre principale :
 * ouverture (un seul onglet Salle à la fois), fermeture, détachement dans sa propre fenêtre
 * (`#detached-day=<id>`, amendement de l'ADR-0061), rattachement, épreuve ouverte depuis la
 * fenêtre détachée. Lecture seule : fermer la fenêtre détachée ne demande rien.
 * Licensed under GPL-3.0
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DETACHED_WINDOW_FEATURES,
  detachedDayUrl,
  detachedDayWindowName,
  isDayWindowMessage,
  isDetachedMessage,
  postMessageTarget,
} from '@shared/utils/detachedCompetition';

/** Intervalle de contrôle de la fenêtre fermée (croix de la fenêtre) */
const CLOSED_POLL_MS = 800;

export interface DayTab {
  id: string;
  name: string;
}

interface DayRoomTabParams {
  /** Affiche l'onglet Salle (vue « day ») */
  showDay: () => void;
  /** Onglet Salle fermé alors qu'il était affiché : retour à l'accueil */
  showHome: () => void;
  isDayShown: () => boolean;
  /** Épreuve demandée par la fenêtre Salle détachée */
  openCompetition: (competitionId: string) => void;
  onError: (key: 'app.detach_failed') => void;
}

export function useDayRoomTab(params: DayRoomTabParams) {
  const ref = useRef(params);
  useLayoutEffect(() => {
    ref.current = params;
  });
  const [dayTab, setDayTab] = useState<DayTab | null>(null);
  /** Fenêtre détachée de l'onglet Salle (une à la fois) */
  const detached = useRef<{ day: DayTab; win: Window } | null>(null);
  const [detachedDay, setDetachedDay] = useState<DayTab | null>(null);

  const closeWindow = useCallback(() => {
    const current = detached.current;
    detached.current = null;
    setDetachedDay(null);
    if (current && !current.win.closed) {
      current.win.postMessage(
        { type: 'bpm:close-day-window', dayId: current.day.id },
        postMessageTarget(window.location.origin)
      );
    }
  }, []);

  /** Accueil, fenêtre Journées : ouvre (ou remplace) l'onglet Salle ; déjà détaché → premier plan */
  const openDay = useCallback((day: DayTab) => {
    const current = detached.current;
    if (current && current.day.id === day.id && !current.win.closed) {
      current.win.focus();
      return;
    }
    setDayTab(day);
    ref.current.showDay();
  }, []);

  const closeDay = useCallback(() => {
    setDayTab(null);
    if (ref.current.isDayShown()) ref.current.showHome();
  }, []);

  /** Bouton « Détacher » de l'onglet Salle */
  const detachDay = useCallback(() => {
    if (!dayTab) return;
    if (detached.current) closeWindow();
    const win = window.open(
      detachedDayUrl(window.location.href, dayTab.id),
      detachedDayWindowName(dayTab.id),
      DETACHED_WINDOW_FEATURES
    );
    if (!win) {
      ref.current.onError('app.detach_failed');
      return;
    }
    detached.current = { day: dayTab, win };
    setDetachedDay(dayTab);
    closeDay();
  }, [dayTab, closeDay, closeWindow]);

  // Messages de la fenêtre Salle : seule la fenêtre ouverte ici est écoutée (event.source)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const current = detached.current;
      if (!current || event.source !== current.win) return;
      if (isDetachedMessage(event.data) && event.data.type === 'bpm:open-competition') {
        ref.current.openCompetition(event.data.competitionId);
        return;
      }
      if (!isDayWindowMessage(event.data) || event.data.type !== 'bpm:attach-day') return;
      if (event.data.dayId !== current.day.id) return;
      detached.current = null;
      setDetachedDay(null);
      current.win.close();
      openDay(current.day);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [openDay]);

  // Croix de la fenêtre détachée : rien à confirmer, l'onglet n'est pas rouvert
  useEffect(() => {
    if (!detachedDay) return undefined;
    const timer = window.setInterval(() => {
      if (detached.current?.win.closed) {
        detached.current = null;
        setDetachedDay(null);
      }
    }, CLOSED_POLL_MS);
    return () => window.clearInterval(timer);
  }, [detachedDay]);

  // Fenêtre principale rechargée ou fermée : la fenêtre Salle se ferme aussi
  useEffect(() => {
    window.addEventListener('pagehide', closeWindow);
    return () => window.removeEventListener('pagehide', closeWindow);
  }, [closeWindow]);

  return { dayTab, openDay, closeDay, detachDay };
}
