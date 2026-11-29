/**
 * BPM - Escrime - Ordre des barrages clos de la coupe, lu par l'écran (docs/adr/0049) :
 * même état (`barrages` de getCompetitionState) et même fonction du domaine que le moteur
 * (`closedBarrageOrder`), pour que le tableau composé par l'écran coupe comme lui (ADR-0040 :
 * même fonction, mêmes entrées). Relu à chaque changement de session.
 * Licensed under GPL-3.0
 */
import { useCallback, useEffect, useState } from 'react';
import {
  barragesStateOf,
  closedBarrageOrder,
  type BarrageState,
} from '../../../shared/domain/ranking/barrage';
import { useBpmClient } from '../../api/BpmClientContext';
import { useCompetitionEvent } from '../useCompetitionEvent';

export function useClosedBarrageOrder(
  competitionId: string,
  phase: string | undefined
): string[] | undefined {
  const client = useBpmClient();
  const [barrages, setBarrages] = useState<BarrageState[]>([]);
  const reload = useCallback(() => {
    try {
      void client
        .query('getCompetitionState', { competitionId })
        .then(r => setBarrages(barragesStateOf({ barrages: r.state?.barrages ?? [] })))
        .catch(() => setBarrages([]));
    } catch {
      // Contrat indisponible (hors Electron, tests sans client) : aucun barrage
      setBarrages([]);
    }
  }, [client, competitionId]);
  useEffect(reload, [reload]);
  useCompetitionEvent('session:changed', competitionId, reload);
  return phase ? closedBarrageOrder(barrages, phase) : undefined;
}
