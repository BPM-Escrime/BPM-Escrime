/**
 * BPM - Escrime - Multi-écrans (ADR-0061) : onglets et fenêtres de compétition détachées.
 * Fenêtre principale : détacher un onglet, rattacher, fermer, premier plan. Fenêtre détachée :
 * ouvrir son épreuve, se rattacher, renvoyer les autres épreuves à la principale.
 * Licensed under GPL-3.0
 */

import { useCallback, useEffect, useRef } from 'react';
import type { Competition } from '../../shared/types';
import { postMessageTarget, type DetachedMessage } from '@shared/utils/detachedCompetition';
import { useDetachedCompetitions } from './useDetachedCompetitions';
import type { OpenCompetition } from './useAppState';

interface CompetitionWindowsParams {
  /** Épreuve de la fenêtre détachée ; null : fenêtre principale */
  detachedId: string | null;
  view: string;
  openCompetitions: OpenCompetition[];
  currentCompetition: Competition | null;
  /** Retire l'onglet sans fermer l'épreuve */
  removeTab: (competitionId: string) => void;
  /** Épreuve fermée : saisie distante arrêtée (comme la croix de l'onglet) */
  releaseCompetition: (competitionId: string) => void;
  selectCompetition: (competition: Competition) => unknown;
  openCompetitionById: (competitionId: string) => Promise<unknown>;
  deleteCompetition: (competitionId: string) => Promise<unknown>;
  /** Épreuve affichée → main (« Enregistrer sous ») ; absent hors application de bureau */
  setCurrentCompetition?: (competitionId: string | null) => void;
  onError: (key: 'app.detach_failed' | 'app.attach_unavailable') => void;
}

/** Message à la fenêtre principale (opener) ; false si elle n'est plus là */
function postToMain(message: DetachedMessage): boolean {
  const opener = window.opener as Window | null;
  if (!opener || opener.closed) return false;
  opener.postMessage(message, postMessageTarget(window.location.origin));
  return true;
}

export function useCompetitionWindows(p: CompetitionWindowsParams) {
  const { detachedId, view, openCompetitions, currentCompetition } = p;
  const isDetachedWindow = detachedId !== null;
  const ref = useRef(p);
  useEffect(() => {
    ref.current = p;
  });

  const windows = useDetachedCompetitions({
    onAttach: id => void ref.current.openCompetitionById(id),
    onClosed: id => ref.current.releaseCompetition(id),
    onOpen: id => void ref.current.openCompetitionById(id),
  });

  /** Bouton « Détacher » : onglet retiré sans fermer l'épreuve (la saisie distante continue) */
  const detachTab = useCallback(
    (competitionId: string) => {
      if (!windows.detach(competitionId)) {
        ref.current.onError('app.detach_failed');
        return;
      }
      ref.current.removeTab(competitionId);
    },
    [windows]
  );

  /** Accueil : épreuve déjà détachée → sa fenêtre au premier plan, pas de second onglet */
  const selectCompetition = useCallback(
    (competition: Competition) => {
      if (!windows.focus(competition.id)) void ref.current.selectCompetition(competition);
    },
    [windows]
  );

  /** Palette, commandes, compétition fille : même règle ; fenêtre détachée → la principale */
  const openCompetitionById = useCallback(
    async (competitionId: string) => {
      if (windows.focus(competitionId)) return;
      if (isDetachedWindow && postToMain({ type: 'bpm:open-competition', competitionId })) return;
      await ref.current.openCompetitionById(competitionId);
    },
    [windows, isDetachedWindow]
  );

  /** Suppression : la fenêtre de l'épreuve se ferme */
  const deleteCompetition = useCallback(
    async (competitionId: string) => {
      windows.close(competitionId);
      await ref.current.deleteCompetition(competitionId);
    },
    [windows]
  );

  /** Fenêtre détachée : « Rattacher à la fenêtre principale » */
  const attachToMain = useCallback(() => {
    if (!detachedId) return;
    if (!postToMain({ type: 'bpm:attach-competition', competitionId: detachedId })) {
      ref.current.onError('app.attach_unavailable');
    }
  }, [detachedId]);

  // Fenêtre détachée : son épreuve ouverte au démarrage
  useEffect(() => {
    if (detachedId) void ref.current.openCompetitionById(detachedId);
  }, [detachedId]);
  // … et la fenêtre se ferme si l'épreuve n'est plus ouverte (supprimée, fermée)
  const loaded = useRef(false);
  useEffect(() => {
    if (!detachedId) return;
    if (openCompetitions.some(o => o.competition.id === detachedId)) loaded.current = true;
    else if (loaded.current) window.close();
  }, [detachedId, openCompetitions]);
  useEffect(() => {
    if (detachedId && currentCompetition) {
      document.title = `${currentCompetition.title} — BPM - Escrime`;
    }
  }, [detachedId, currentCompetition]);

  // Épreuve affichée → main : la dernière fenêtre mise au premier plan l'emporte
  const shownId = view === 'competition' && currentCompetition ? currentCompetition.id : null;
  useEffect(() => {
    const announce = () => ref.current.setCurrentCompetition?.(shownId);
    announce();
    window.addEventListener('focus', announce);
    return () => window.removeEventListener('focus', announce);
  }, [shownId]);

  return {
    isDetachedWindow,
    detachTab,
    selectCompetition,
    openCompetitionById,
    deleteCompetition,
    attachToMain,
  };
}
