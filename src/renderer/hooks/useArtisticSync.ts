/**
 * BPM - Escrime - Envoi des notes d'un juge sur tablette (docs/adr/0097 § 7, EA-12b #2315).
 * Une action du juge = une commande avec son `commandId` : un renvoi après coupure ne crée aucun
 * doublon (idempotence du moteur, ADR-0007). Rien n'est gardé hors de la page : pas de brouillon
 * persistant, pas de file ; une note non confirmée est annoncée comme telle et rendue au juge.
 * Licensed under GPL-3.0
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBpmClient } from '../api/BpmClientContext';
import { useToast } from '../components/Toast';
import type { CommandName, Input, Output } from '../../shared/api/contract';

/** `synced` : tout est confirmé ; `pending` : envoi en cours ; `offline` ; `error` : refus ou échec */
export type ArtisticSyncState = 'synced' | 'pending' | 'offline' | 'error';

/** Essais d'un même envoi (même `commandId`) quand le serveur est injoignable */
export const SYNC_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [400, 1200];

const newCommandId = (): string =>
  typeof globalThis.crypto?.randomUUID === 'function'
    ? globalThis.crypto.randomUUID()
    : `cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const isOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

interface Options {
  /** Relecture de l'état après un envoi (confirmé ou non) */
  reload: () => Promise<void>;
  /** Texte d'un refus du moteur */
  errorText: (e: unknown) => string;
  /** Attente entre deux essais (injectable pour les tests) */
  sleep?: (ms: number) => Promise<void>;
}

export function useArtisticSync({ reload, errorText, sleep }: Options) {
  const client = useBpmClient();
  const { showToast } = useToast();
  const [state, setState] = useState<ArtisticSyncState>(isOnline() ? 'synced' : 'offline');
  const pending = useRef(0);
  const wait = sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)));

  useEffect(() => {
    const down = () => setState('offline');
    const up = () => setState(s => (s === 'offline' ? 'synced' : s));
    window.addEventListener('offline', down);
    window.addEventListener('online', up);
    return () => {
      window.removeEventListener('offline', down);
      window.removeEventListener('online', up);
    };
  }, []);

  /** Même signature que `run` de `useArtisticState` : rend null quand rien n'est confirmé */
  const run = useCallback(
    async <K extends CommandName>(name: K, input: Input<K>): Promise<Output<K> | null> => {
      if (!isOnline()) {
        setState('offline');
        return null;
      }
      const commandId = newCommandId();
      pending.current += 1;
      setState('pending');
      const finish = (next: ArtisticSyncState) => {
        pending.current -= 1;
        if (pending.current === 0) setState(next);
      };
      for (let attempt = 0; ; attempt++) {
        try {
          const out = await client.call(name, { ...input, commandId } as Input<K>);
          finish('synced');
          await reload();
          return out;
        } catch (e) {
          const code = (e as { code?: string }).code;
          // Déjà appliqué par un envoi précédent dont la réponse s'est perdue : confirmé
          if (code === 'command_already_applied') {
            finish('synced');
            await reload();
            return {} as Output<K>;
          }
          if (code === 'unavailable' && attempt < SYNC_ATTEMPTS - 1) {
            await wait(RETRY_DELAYS_MS[attempt] ?? 1200);
            continue;
          }
          finish(code === 'unavailable' ? 'offline' : 'error');
          showToast(errorText(e), 'error');
          await reload();
          return null;
        }
      }
    },
    [client, reload, errorText, showToast, wait]
  );

  return { run, state };
}
