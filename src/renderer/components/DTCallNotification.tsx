/**
 * BPM - Escrime - DT Call Notification
 * Persistent alert panel shown when a referee requests DT intervention
 * Licensed under GPL-3.0
 */

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { formatTime } from '../../shared/utils/localeFormat';
import { requestBlackCardReport, requestConfirmAbandon } from '../services/dtCallEvents';
import { useBpmClient } from '../api/BpmClientContext';
import type { DtCall, DtCallChange } from '../../shared/domain/dtCalls/dtCalls';

interface DTCallEntry extends DtCall {
  acknowledging: boolean;
}

/** Alerte sonore de l'appel */
function playAlert(): void {
  try {
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(660, ctx.currentTime + 0.15);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.3);
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.5);
  } catch {
    // AudioContext non disponible
  }
}

const sameArena = (a: DtCall, b: DtCall): boolean =>
  a.competitionId === b.competitionId && a.arenaId === b.arenaId;

interface Props {
  /** Épreuves suivies (onglets ouverts, épreuves du jour : services/dtCallScope) */
  competitionIds: readonly string[];
}

/**
 * Appels du DT en cours (docs/adr/0059 §3) : relus par listDtCalls au montage et à la
 * reconnexion au poste serveur, puis tenus à jour par onDtCalls. Même composant sur le poste
 * serveur et sur un poste client (opérations relayées). Une seule alerte sonore par appel.
 */
const DTCallNotification: React.FC<Props> = ({ competitionIds }) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const [calls, setCalls] = useState<DTCallEntry[]>([]);
  /** Noms des tireurs par épreuve, résolus dans l'épreuve (l'appel ne porte que l'identifiant) */
  const [names, setNames] = useState<Record<string, Record<string, string>>>({});
  const sounded = useRef(new Set<string>());
  const namesAsked = useRef(new Set<string>());
  const key = competitionIds.join('\n');
  const ids = useMemo(() => (key ? key.split('\n') : []), [key]);

  /** Alerte pour les appels encore jamais sonnés sur cet écran */
  const announce = useCallback((list: readonly DtCall[]) => {
    const fresh = list.filter(c => !sounded.current.has(c.id));
    for (const c of fresh) sounded.current.add(c.id);
    if (fresh.length > 0) playAlert();
  }, []);

  const load = useCallback(async () => {
    const read = await Promise.all(
      ids.map(competitionId =>
        client.query('listDtCalls', { competitionId }).then(
          list => ({ competitionId, list }),
          // Épreuve hors de la portée du compte, poste sans droit de saisie : rien à suivre
          () => null
        )
      )
    );
    const fresh = read.filter((r): r is { competitionId: string; list: DtCall[] } => !!r?.list);
    const relu = new Set(fresh.map(r => r.competitionId));
    setCalls(prev => {
      const pending = new Set(prev.filter(c => c.acknowledging).map(c => c.id));
      const kept = prev.filter(c => ids.includes(c.competitionId) && !relu.has(c.competitionId));
      const reread = fresh.flatMap(r =>
        r.list.map(c => ({ ...c, acknowledging: pending.has(c.id) }))
      );
      return [...kept, ...reread];
    });
    announce(fresh.flatMap(r => r.list));
  }, [client, ids, announce]);

  const apply = useCallback(
    ({ change, call }: DtCallChange) => {
      if (change === 'raised') {
        setCalls(prev => [
          ...prev.filter(c => !sameArena(c, call)),
          { ...call, acknowledging: false },
        ]);
        announce([call]);
      } else {
        setCalls(prev => prev.filter(c => c.id !== call.id));
      }
    },
    [announce]
  );

  useEffect(() => {
    setCalls(prev => prev.filter(c => ids.includes(c.competitionId)));
    void load();
    const offs = ids.map(competitionId => {
      try {
        return client.subscribe('onDtCalls', { competitionId }, e => {
          if (e.call.competitionId === competitionId) apply(e);
        });
      } catch {
        return () => undefined;
      }
    });
    return () => offs.forEach(off => off());
  }, [client, ids, load, apply]);

  // Reconnexion au poste serveur : les avis manqués pendant la coupure sont relus
  useEffect(() => {
    let off: () => void = () => undefined;
    try {
      off = client.subscribe('onClientConnection', {}, s => {
        if (s.status === 'connected') void load();
      });
    } catch {
      /* hors Electron : pas de poste client */
    }
    return off;
  }, [client, load]);

  // Nom du tireur : lu dans l'épreuve, une fois par appel qui le demande
  useEffect(() => {
    for (const call of calls) {
      if (!call.fencerId || names[call.competitionId]?.[call.fencerId]) continue;
      if (namesAsked.current.has(call.id)) continue;
      namesAsked.current.add(call.id);
      const competitionId = call.competitionId;
      client.query('listFencers', { competitionId }).then(
        fencers =>
          setNames(prev => ({
            ...prev,
            [competitionId]: Object.fromEntries(
              fencers.map(f => [f.id, `${f.lastName ?? ''} ${f.firstName ?? ''}`.trim()])
            ),
          })),
        () => undefined
      );
    }
  }, [calls, names, client]);

  const acknowledge = useCallback(
    async (call: DTCallEntry) => {
      setCalls(prev => prev.map(c => (c.id === call.id ? { ...c, acknowledging: true } : c)));
      try {
        await client.call('acknowledgeDtCall', {
          competitionId: call.competitionId,
          arenaId: call.arenaId,
        });
        setCalls(prev => prev.filter(c => c.id !== call.id));
      } catch {
        // Refus (droit, poste serveur injoignable) : l'appel reste affiché
        setCalls(prev => prev.map(c => (c.id === call.id ? { ...c, acknowledging: false } : c)));
      }
    },
    [client]
  );

  // Abandon signalé par l'appareil : le DT confirme, puis l'appel est soldé (#2000)
  const confirmAbandon = useCallback(
    (call: DTCallEntry) => {
      if (!call.fencerId) return;
      if (requestConfirmAbandon(call.fencerId, call.competitionId)) void acknowledge(call);
    },
    [acknowledge]
  );

  const nameOf = (call: DTCallEntry): string | null =>
    (call.fencerId && names[call.competitionId]?.[call.fencerId]) || null;

  if (calls.length === 0) return null;

  return (
    <div className="dt-call-notification-1">
      {calls.map(call => (
        <div
          key={call.id}
          style={{
            backgroundColor: '#1f2937',
            borderLeft: call.reason === 'black_card' ? '4px solid #000' : '4px solid #f97316',
            borderRadius: '8px',
            padding: '14px 16px',
            boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            color: '#f9fafb',
            animation: 'slideInRight 0.3s ease-out',
          }}
        >
          <div className="dt-call-notification-2">
            {t('dtCall.title')}
            {call.arenaNumber != null ? t('dtCall.strip', { n: call.arenaNumber }) : ''}
          </div>
          {call.reason === 'black_card' && (
            <div className="dt-call-notification-3">
              {t('dtCall.black_card')}
              {nameOf(call) ? ` — ${nameOf(call)}` : ''} {t('dtCall.black_card_note')}
            </div>
          )}
          {call.reason === 'abandon' && (
            <div className="dt-call-notification-3">
              {t('dtCall.abandon')}
              {nameOf(call) ? ` — ${nameOf(call)}` : ''} {t('dtCall.abandon_note')}
            </div>
          )}
          {call.matchNumber != null && (
            <div className="dt-call-notification-4">
              {t('dtCall.match_n', { n: call.matchNumber })}
            </div>
          )}
          <div className="dt-call-notification-5">{formatTime(call.timestamp)}</div>
          {call.reason === 'black_card' && (
            <button
              onClick={() => requestBlackCardReport(call.fencerId ?? null, call.competitionId)}
              className="dt-call-notification-confirm"
              title={t('dtCall.black_card_report_title')}
            >
              {t('dtCall.black_card_report')}
            </button>
          )}
          {call.reason === 'abandon' && call.fencerId && (
            <button
              onClick={() => confirmAbandon(call)}
              disabled={call.acknowledging}
              className="dt-call-notification-confirm"
            >
              {t('dtCall.confirm_abandon')}
            </button>
          )}
          <button
            onClick={() => acknowledge(call)}
            disabled={call.acknowledging}
            style={{
              backgroundColor: call.acknowledging ? '#374151' : '#f97316',
              color: 'white',
              border: 'none',
              borderRadius: '6px',
              padding: '8px 14px',
              fontSize: '0.8125rem',
              cursor: call.acknowledging ? 'not-allowed' : 'pointer',
              fontWeight: 'bold',
              width: '100%',
            }}
          >
            {call.acknowledging ? t('dtCall.pending') : t('dtCall.resolve')}
          </button>
        </div>
      ))}
    </div>
  );
};

export default React.memo(DTCallNotification);
