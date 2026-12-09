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
  detachedWindowFeatures,
  detachedWindowName,
  isDetachedMessage,
  postMessageTarget,
} from '@shared/utils/detachedCompetition';

/** Intervalle de contrôle des fenêtres fermées (croix de la fenêtre) */
const CLOSED_POLL_MS = 800;
/** Fenêtre qui n'a pas répondu à la demande de fermeture (page pas encore chargée) : fermée */
export const CLOSE_FALLBACK_MS = 2000;

/** Fermeture sans confirmation : la fenêtre détachée se ferme elle-même (ADR-0061) */
function requestClose(win: Window, competitionId: string): void {
  win.postMessage(
    { type: 'bpm:close-window', competitionId },
    postMessageTarget(window.location.origin)
  );
}

interface DetachedCompetitionsParams {
  /** « Rattacher » : l'épreuve revient en onglet de la fenêtre principale, modifiée ou non */
  onAttach: (competitionId: string, dirty: boolean) => void;
  /** Fenêtre fermée : même effet que la croix de l'onglet (épreuve fermée) */
  onClosed: (competitionId: string) => void;
  /** Ouverture d'une autre épreuve demandée par une fenêtre détachée (compétition fille) */
  onOpen: (competitionId: string) => void;
}

export interface DetachedCompetitions {
  detachedIds: string[];
  isDetached: (competitionId: string) => boolean;
  /** Ouvre la fenêtre de l'épreuve (modifiée : même confirmation à la croix) ; false si refusée */
  detach: (competitionId: string, dirty?: boolean) => boolean;
  /** Met la fenêtre de l'épreuve au premier plan ; false si elle n'est pas détachée */
  focus: (competitionId: string) => boolean;
  /** Ferme la fenêtre de l'épreuve sans confirmation (suppression de l'épreuve) */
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
    (competitionId: string, dirty = false) => {
      if (focus(competitionId)) return true;
      const win = window.open(
        detachedCompetitionUrl(window.location.href, competitionId, dirty),
        detachedWindowName(competitionId),
        detachedWindowFeatures(window.screen.availWidth, window.screen.availHeight)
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
      if (!win || win.closed) return;
      requestClose(win, competitionId);
      window.setTimeout(() => {
        if (!win.closed) win.close();
      }, CLOSE_FALLBACK_MS);
    },
    [forget]
  );

  // Messages des fenêtres détachées : seule une fenêtre ouverte ici est écoutée (event.source)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isDetachedMessage(event.data)) return;
      const { type, competitionId } = event.data;
      if (type === 'bpm:close-window') return;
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
      ref.current.onAttach(competitionId, event.data.dirty === true);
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

  // Fenêtre principale rechargée ou fermée : les fenêtres détachées n'ont plus de principale.
  // Fermées sans confirmation ; le main les détruit aussi quand la principale se ferme
  useEffect(() => {
    const closeAll = () => {
      for (const [id, win] of windows.current) if (!win.closed) requestClose(win, id);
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
