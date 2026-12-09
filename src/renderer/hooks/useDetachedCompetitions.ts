/**
 * BPM - Escrime - Fenêtre principale : compétitions détachées dans leur propre fenêtre
 * (multi-écrans). Ouvre la fenêtre (window.open, autorisée par le main pour l'application
 * seulement), reçoit la demande de rattachement, constate la fermeture.
 * Une seule instance de l'application : toutes les fenêtres passent par le même contrat.
 * Licensed under GPL-3.0
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  detachedCompetitionUrl,
  detachedWindowName,
  isDetachedMessage,
} from '@shared/utils/detachedCompetition';

/** Intervalle de contrôle des fenêtres fermées (croix de la fenêtre) */
const CLOSED_POLL_MS = 800;

interface DetachedCompetitionsParams {
  /** « Rattacher » : l'épreuve revient en onglet de la fenêtre principale */
  onAttach: (competitionId: string) => void;
  /** Fenêtre fermée : même effet que la croix de l'onglet (épreuve fermée) */
  onClosed: (competitionId: string) => void;
  /** Ouverture d'une autre épreuve demandée par une fenêtre détachée (compétition fille) */
  onOpen: (competitionId: string) => void;
}

export interface DetachedCompetitions {
  detachedIds: string[];
  isDetached: (competitionId: string) => boolean;
  /** Ouvre la fenêtre de l'épreuve ; false si la fenêtre n'a pas pu s'ouvrir */
  detach: (competitionId: string) => boolean;
  /** Met la fenêtre de l'épreuve au premier plan ; false si elle n'est pas détachée */
  focus: (competitionId: string) => boolean;
  /** Ferme la fenêtre de l'épreuve (suppression de l'épreuve) */
  close: (competitionId: string) => void;
}

export function useDetachedCompetitions(params: DetachedCompetitionsParams): DetachedCompetitions {
  // Derniers rappels, lus au moment de l'événement (écouteurs montés une seule fois)
  const ref = useRef(params);
  useLayoutEffect(() => {
    ref.current = params;
  });
  const windows = useRef(new Map<string, Window>());
  const [detachedIds, setDetachedIds] = useState<string[]>([]);
  const sync = useCallback(() => setDetachedIds([...windows.current.keys()]), []);

  const forget = useCallback(
    (competitionId: string): Window | undefined => {
      const win = windows.current.get(competitionId);
      windows.current.delete(competitionId);
      sync();
      return win;
    },
    [sync]
  );

  const focus = useCallback((competitionId: string) => {
    const win = windows.current.get(competitionId);
    if (!win || win.closed) return false;
    win.focus();
    return true;
  }, []);

  const detach = useCallback(
    (competitionId: string) => {
      if (focus(competitionId)) return true;
      const win = window.open(
        detachedCompetitionUrl(window.location.href, competitionId),
        detachedWindowName(competitionId)
      );
      if (!win) return false;
      windows.current.set(competitionId, win);
      sync();
      return true;
    },
    [focus, sync]
  );

  const close = useCallback(
    (competitionId: string) => {
      const win = forget(competitionId);
      if (win && !win.closed) win.close();
    },
    [forget]
  );

  // Messages des fenêtres détachées : seule une fenêtre ouverte ici est écoutée (event.source)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isDetachedMessage(event.data)) return;
      const { type, competitionId } = event.data;
      const source = windows.current.get(competitionId);
      const known = [...windows.current.values()].includes(event.source as Window);
      if (!known) return;
      if (type === 'bpm:open-competition') {
        if (!focus(competitionId)) ref.current.onOpen(competitionId);
        return;
      }
      if (source !== event.source) return;
      forget(competitionId);
      source.close();
      ref.current.onAttach(competitionId);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [focus, forget]);

  // Croix de la fenêtre détachée : épreuve fermée
  useEffect(() => {
    if (detachedIds.length === 0) return undefined;
    const timer = window.setInterval(() => {
      for (const [id, win] of [...windows.current]) {
        if (!win.closed) continue;
        forget(id);
        ref.current.onClosed(id);
      }
    }, CLOSED_POLL_MS);
    return () => window.clearInterval(timer);
  }, [detachedIds.length, forget]);

  // Fenêtre principale rechargée ou fermée : les fenêtres détachées n'ont plus de principale
  useEffect(() => {
    const closeAll = () => {
      for (const win of windows.current.values()) if (!win.closed) win.close();
    };
    window.addEventListener('pagehide', closeAll);
    return () => window.removeEventListener('pagehide', closeAll);
  }, []);

  const isDetached = useCallback((id: string) => detachedIds.includes(id), [detachedIds]);
  return useMemo(
    () => ({ detachedIds, isDetached, detach, focus, close }),
    [detachedIds, isDetached, detach, focus, close]
  );
}
