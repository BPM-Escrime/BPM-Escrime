/**
 * BPM - Escrime - Champ « Poule (P3…) » de la phase Poules
 * « 3 », « P3 » ou « poule 3 » + Entrée : la poule est affichée (vue « une poule ») ou amenée à
 * l'écran (grille), puis la saisie de son prochain match s'ouvre. À la fermeture de la saisie,
 * champ vidé et focus rendu (même boucle clavier que la recherche par code du tableau, #2476).
 * Licensed under GPL-3.0
 */
import { useCallback, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { Pool } from '../../../shared/types';
import { isPoolComplete } from '../../../shared/domain/pools/poolCompletion';
import type { PoolOpenNext } from '../pool/poolViewTypes';
import type { useTranslation } from '../../hooks/useTranslation';

/** Numéro de poule saisi : « 3 », « P3 », « p 3 », « poule 3 » ; null sinon */
export const parsePoolCode = (input: string): number | null => {
  const m = /^\s*(?:p(?:oule)?\s*)?(\d{1,3})\s*$/i.exec(input);
  return m ? Number(m[1]) : null;
};

type T = ReturnType<typeof useTranslation>['t'];

interface Options {
  pools: Pool[];
  poolsViewMode: 'grid' | 'single';
  setSinglePoolIndex: Dispatch<SetStateAction<number>>;
  t: T;
}

export const usePoolCodeSearch = ({ pools, poolsViewMode, setSinglePoolIndex, t }: Options) => {
  const [request, setRequest] = useState<{ poolId: string; token: number } | null>(null);
  const [searchReset, setSearchReset] = useState(0);

  const onDone = useCallback(() => {
    setRequest(null);
    setSearchReset(n => n + 1);
  }, []);

  /** Message (poule inconnue, terminée, saisie invalide) ou null quand la saisie s'ouvre */
  const handlePoolSearch = (input: string): string | null => {
    const n = parsePoolCode(input);
    if (n === null) return t('competitionView.pool_code_malformed', { code: input.trim() });
    const index = pools.findIndex(p => p.number === n);
    if (index < 0) return t('competitionView.pool_code_unknown', { n });
    const pool = pools[index];
    if (isPoolComplete(pool)) return t('competitionView.pool_code_complete', { n });
    if (poolsViewMode === 'single') setSinglePoolIndex(index);
    else
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(`[data-pool-id="${CSS.escape(pool.id)}"]`)
          ?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
      );
    setRequest(prev => ({ poolId: pool.id, token: (prev?.token ?? 0) + 1 }));
    return null;
  };

  /** Demande d'ouverture destinée à la poule `poolId` (undefined pour les autres) */
  const openNextFor = (poolId: string): PoolOpenNext | undefined =>
    request && request.poolId === poolId ? { token: request.token, onDone } : undefined;

  return { handlePoolSearch, searchReset, openNextFor };
};
