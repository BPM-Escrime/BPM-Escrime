/**
 * BPM - Escrime - Appels du DT suivis par l'écran (docs/adr/0059 §3, docs/adr/0062 §4)
 * Un seul état pour le panneau des appels (DTCallNotification) et le badge « Appel DT » des
 * cartes d'accueil : relu par listDtCalls au montage et à la reconnexion au poste serveur, puis
 * tenu à jour par onDtCalls. Une seule alerte sonore par appel, quel que soit le lecteur.
 * Sans fournisseur (tests, composant isolé) : aucun appel.
 * Licensed under GPL-3.0
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useBpmClient } from '../api/BpmClientContext';
import type { DtCall, DtCallChange } from '../../shared/domain/dtCalls/dtCalls';

export interface DtCallEntry extends DtCall {
  /** Acquittement envoyé, réponse attendue */
  acknowledging: boolean;
}

export interface DtCallsState {
  calls: readonly DtCallEntry[];
  /** Acquitte l'appel (acknowledgeDtCall) ; refus : l'appel reste affiché */
  acknowledge: (call: DtCallEntry) => Promise<void>;
}

const EMPTY: DtCallsState = { calls: [], acknowledge: async () => undefined };

const DtCallsContext = createContext<DtCallsState>(EMPTY);

export const useDtCalls = (): DtCallsState => useContext(DtCallsContext);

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
  children: React.ReactNode;
}

export const DtCallsProvider: React.FC<Props> = ({ competitionIds, children }) => {
  const client = useBpmClient();
  const [calls, setCalls] = useState<DtCallEntry[]>([]);
  const sounded = useRef(new Set<string>());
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

  const acknowledge = useCallback(
    async (call: DtCallEntry) => {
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

  const value = useMemo(() => ({ calls, acknowledge }), [calls, acknowledge]);
  return <DtCallsContext.Provider value={value}>{children}</DtCallsContext.Provider>;
};
