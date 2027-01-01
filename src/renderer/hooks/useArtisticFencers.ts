/**
 * BPM - Escrime - Tireurs d'une épreuve artistique, par le contrat (`listFencers`, docs/adr/0127 § 3)
 * Licensed under GPL-3.0
 */
import { useCallback, useEffect, useState } from 'react';
import { useBpmClient } from '../api/BpmClientContext';
import type { Output } from '../../shared/api/contract';

export type ArtisticFencerDTO = Output<'listFencers'>[number];

export function useArtisticFencers(competitionId: string) {
  const client = useBpmClient();
  const [fencers, setFencers] = useState<ArtisticFencerDTO[]>([]);

  const reload = useCallback(async () => {
    try {
      setFencers((await client.query('listFencers', { competitionId })) ?? []);
    } catch {
      // Droit absent : les prestations restent affichées, sans noms
    }
  }, [client, competitionId]);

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

  return { fencers, reload };
}

/** Noms affichés à côté d'une prestation, sur l'écran du poste seulement (docs/adr/0088). */
export const fencerNames = (
  fencerIds: readonly string[],
  fencers: readonly ArtisticFencerDTO[]
): string =>
  fencerIds
    .flatMap(id => {
      const f = fencers.find(x => x.id === id);
      return f ? [`${f.lastName} ${f.firstName}`] : [];
    })
    .join(', ');
