/**
 * BPM - Escrime - Fenêtre détachée de l'onglet Salle d'une journée (#2706, docs/adr/0067 §6,
 * amendement de l'ADR-0061) : bandeau « Rattacher à la fenêtre principale » et vue simple.
 * Une épreuve demandée ici s'ouvre dans la fenêtre principale (`bpm:open-competition`).
 * Lecture seule : la fenêtre se ferme sans confirmation.
 * Licensed under GPL-3.0
 */
import React, { useEffect } from 'react';
import { SquareArrowDownLeft } from 'lucide-react';
import {
  isDayWindowMessage,
  postMessageTarget,
  type DayWindowMessage,
  type DetachedMessage,
} from '@shared/utils/detachedCompetition';
import { Button } from '../common/Button';
import { useTranslation } from '../../hooks/useTranslation';
import { useToast } from '../Toast';
import { useRelinkDayReferees } from '../../hooks/useRelinkDayReferees';
import { DayRoomView } from '../../../features/dayRoom/components/DayRoomView';

/** Message à la fenêtre principale (opener) ; false si elle n'est plus là */
function postToMain(message: DetachedMessage | DayWindowMessage): boolean {
  const opener = window.opener as Window | null;
  if (!opener || opener.closed) return false;
  opener.postMessage(message, postMessageTarget(window.location.origin));
  return true;
}

export const DetachedDayApp: React.FC<{ dayId: string }> = ({ dayId }) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  useRelinkDayReferees(dayId);
  useEffect(() => {
    document.title = `${t('dayRoom.tab')} — BPM - Escrime`;
  }, [t]);

  // Principale : fermer (rattachement, principale fermée ou rechargée)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.opener || !isDayWindowMessage(event.data)) return;
      if (event.data.type === 'bpm:close-day-window' && event.data.dayId === dayId) window.close();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [dayId]);

  const unavailable = () => showToast(t('app.attach_unavailable'), 'error');

  return (
    <div className="app">
      <div className="detached-bar">
        <span className="detached-bar__title">{t('dayRoom.tab')}</span>
        <Button
          variant="secondary"
          size="sm"
          icon={<SquareArrowDownLeft size={14} aria-hidden="true" />}
          onClick={() => {
            if (!postToMain({ type: 'bpm:attach-day', dayId })) unavailable();
          }}
        >
          {t('app.attach_window')}
        </Button>
      </div>
      <main className="main">
        <DayRoomView
          dayId={dayId}
          onOpenCompetition={competitionId => {
            if (!postToMain({ type: 'bpm:open-competition', competitionId })) unavailable();
          }}
        />
      </main>
    </div>
  );
};

export default DetachedDayApp;
