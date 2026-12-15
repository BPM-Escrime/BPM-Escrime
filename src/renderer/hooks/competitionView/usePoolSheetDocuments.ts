/**
 * BPM - Escrime - Feuilles de poule telles qu'elles sortent : piste imprimée et début annoncé
 * Une seule source pour l'impression groupée (empreinte de chaque feuille, docs/adr/0064) et pour
 * la carte de chaque poule (pastille « à réimprimer ») : le début annoncé par le plan publié
 * (docs/adr/0079 §9) est le même des deux côtés.
 * Licensed under GPL-3.0
 */
import { useCallback, useMemo } from 'react';
import type { Pool } from '../../../shared/types';
import type { AnnouncedSchedule } from '../../../shared/types/eventDay';
import { announcedPoolStarts } from '../../../shared/domain/dayPlan/announcedSchedule';
import { poolSheetDocument } from '../../../shared/domain/printing/printFingerprint';
import { buildStripQrs, type PoolsRemoteInfo } from '../useExport';
import { useStripAvailability } from '../useStripAvailability';

export function usePoolSheetDocuments(
  pools: Pool[],
  poolsRemoteInfo: PoolsRemoteInfo | undefined,
  schedule: AnnouncedSchedule | null
) {
  // Piste imprimée de chaque poule (saisie distante : départ, pistes indisponibles)
  const unavailableStrips = useStripAvailability(s => s.unavailable);
  const printedStrips = useMemo(() => {
    void unavailableStrips; // buildStripQrs lit les pistes indisponibles du magasin
    const qrs = buildStripQrs(pools, poolsRemoteInfo) ?? {};
    return new Map(Object.entries(qrs).map(([id, qr]) => [id, qr.strip]));
  }, [pools, poolsRemoteInfo, unavailableStrips]);
  // Début annoncé de chaque poule par la dernière version publiée ; vide sans version
  const announcedStarts = useMemo(() => announcedPoolStarts(schedule, pools), [schedule, pools]);
  const sheetDocument = useCallback(
    (pool: Pool) =>
      poolSheetDocument(pool, printedStrips.get(pool.id), announcedStarts[pool.id] ?? null),
    [printedStrips, announcedStarts]
  );
  return { printedStrips, announcedStarts, sheetDocument };
}
