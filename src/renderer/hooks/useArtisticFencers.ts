/**
 * BPM - Escrime - Tireurs et arbitres d'une épreuve artistique, par le contrat (`listFencers`,
 * `listReferees`, docs/adr/0127 § 3, § 8)
 * Licensed under GPL-3.0
 */
import { useCallback, useEffect, useState } from 'react';
import { useBpmClient } from '../api/BpmClientContext';
import type { Output } from '../../shared/api/contract';

export type ArtisticFencerDTO = Output<'listFencers'>[number];
export type ArtisticRefereeDTO = Output<'listReferees'>[number];

function useEntrants<K extends 'listFencers' | 'listReferees'>(name: K, competitionId: string) {
  const client = useBpmClient();
  const [rows, setRows] = useState<Output<K>[number][]>([]);

  const reload = useCallback(async () => {
    try {
      const read = client.query as (
        n: K,
        input: { competitionId: string }
      ) => Promise<Output<K> | undefined>;
      setRows([...((await read.call(client, name, { competitionId })) ?? [])]);
    } catch {
      // Droit absent : l'écran reste affiché, sans noms
    }
  }, [client, competitionId, name]);

  useEffect(() => {
    void reload();
    try {
      return client.subscribe('onCompetitionEvents', { competitionId }, event => {
        if (event.competitionId && event.competitionId !== competitionId) return;
        if (event.type === 'session:changed') void reload();
      });
    } catch {
      return undefined;
    }
  }, [client, competitionId, reload]);

  return { rows, reload };
}

export function useArtisticFencers(competitionId: string) {
  const { rows: fencers, reload } = useEntrants('listFencers', competitionId);
  return { fencers, reload };
}

export const useArtisticReferees = (competitionId: string): readonly ArtisticRefereeDTO[] =>
  useEntrants('listReferees', competitionId).rows;

/** Noms affichés à côté d'une prestation ou d'un juge, sur l'écran du poste seulement (docs/adr/0088). */
export const fencerNames = (
  ids: readonly string[],
  people: readonly { id: string; lastName: string; firstName: string }[]
): string =>
  ids
    .flatMap(id => {
      const f = people.find(x => x.id === id);
      return f ? [`${f.lastName} ${f.firstName}`.trim()] : [];
    })
    .join(', ');
