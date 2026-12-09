/**
 * BPM - Escrime - Multi-écrans (ADR-0061) : onglets et fenêtres de compétition détachées.
 * Fenêtre principale : détacher un onglet, rattacher, fermer, premier plan. Fenêtre détachée :
 * ouvrir son épreuve, se rattacher, renvoyer les autres épreuves à la principale ; sa croix vaut
 * la croix de l'onglet (même confirmation si l'épreuve est modifiée).
 * Licensed under GPL-3.0
 */

import { useCallback, useEffect, useRef } from 'react';
import type { Competition } from '../../shared/types';
import {
  detachedCompetitionDirty,
  isDetachedMessage,
  postMessageTarget,
  type DetachedMessage,
} from '@shared/utils/detachedCompetition';
import { useDetachedCompetitions } from './useDetachedCompetitions';
import type { OpenCompetition } from './useAppState';
import { DIRTY_CLOSE_MESSAGE } from './dirtyCloseMessage';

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
  /** Marque l'épreuve modifiée (état « modifiée » transporté au détachement / rattachement) */
  markDirty: (competitionId: string) => void;
  /** Confirmation de l'application (croix d'une épreuve modifiée) */
  confirm: (message: string) => Promise<boolean>;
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

  const isDirty = (id: string) =>
    ref.current.openCompetitions.some(o => o.competition.id === id && o.isDirty);
  /** Ouvre l'épreuve, puis lui rend son état « modifiée » */
  const reopen = async (id: string, dirty: boolean) => {
    await ref.current.openCompetitionById(id);
    if (dirty) ref.current.markDirty(id);
  };

  const windows = useDetachedCompetitions({
    onAttach: (id, dirty) => void reopen(id, dirty),
    onClosed: id => ref.current.releaseCompetition(id),
    onOpen: id => void ref.current.openCompetitionById(id),
  });

  /** Bouton « Détacher » : onglet retiré sans fermer l'épreuve (la saisie distante continue) */
  const detachTab = useCallback(
    (competitionId: string) => {
      if (!windows.detach(competitionId, isDirty(competitionId))) {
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
      if (isDetachedWindow) {
        // Jamais une autre épreuve dans la fenêtre détachée, même sans principale
        if (!postToMain({ type: 'bpm:open-competition', competitionId })) {
          ref.current.onError('app.attach_unavailable');
        }
        return;
      }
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

  // Fenêtre détachée : fermetures commandées par l'application, sans confirmation
  const allowClose = useRef(false);
  const closeWithoutConfirm = () => {
    allowClose.current = true;
    window.close();
  };

  /** Fenêtre détachée : « Rattacher à la fenêtre principale » (la principale la ferme) */
  const attachToMain = useCallback(() => {
    if (!detachedId) return;
    allowClose.current = true;
    const message: DetachedMessage = {
      type: 'bpm:attach-competition',
      competitionId: detachedId,
      dirty: isDirty(detachedId),
    };
    if (!postToMain(message)) {
      allowClose.current = false;
      ref.current.onError('app.attach_unavailable');
    }
  }, [detachedId]);

  // Fenêtre détachée : son épreuve ouverte au démarrage, modifiée si l'onglet l'était
  useEffect(() => {
    if (detachedId) void reopen(detachedId, detachedCompetitionDirty(window.location.href));
  }, [detachedId]);
  // … et la fenêtre se ferme si l'épreuve n'est plus ouverte (supprimée, fermée)
  const loaded = useRef(false);
  useEffect(() => {
    if (!detachedId) return;
    if (openCompetitions.some(o => o.competition.id === detachedId)) loaded.current = true;
    else if (loaded.current) closeWithoutConfirm();
  }, [detachedId, openCompetitions]);

  // Croix de la fenêtre détachée = croix de l'onglet : épreuve modifiée → même confirmation.
  // Fermeture suspendue (beforeunload), puis reprise si l'utilisateur confirme
  useEffect(() => {
    if (!detachedId) return undefined;
    let asking = false;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (allowClose.current || !isDirty(detachedId)) return;
      event.preventDefault();
      if (asking) return;
      asking = true;
      void ref.current
        .confirm(DIRTY_CLOSE_MESSAGE)
        .then(ok => {
          if (ok) closeWithoutConfirm();
        })
        .finally(() => {
          asking = false;
        });
    };
    // Principale : fermer sans confirmation (suppression, principale fermée ou rechargée)
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.opener || !isDetachedMessage(event.data)) return;
      const { type, competitionId } = event.data;
      if (type === 'bpm:close-window' && competitionId === detachedId) closeWithoutConfirm();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('message', onMessage);
    };
  }, [detachedId]);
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
