/**
 * BPM - Escrime - Suivi des impressions de l'épreuve (#2603, docs/adr/0064)
 * Lit les impressions (listPrints), les relit au signal journal:appended (autres postes
 * compris) et enregistre une impression (recordPrint). L'état d'un document est déduit de son
 * empreinte par le domaine (shared/domain/printing).
 * Licensed under GPL-3.0
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBpmClient } from '../api/BpmClientContext';
import type {
  PrintOutput,
  PrintedDocumentRef,
} from '../../shared/domain/printing/printFingerprint';
import { indexPrints, type PrintRecord } from '../../shared/domain/printing/printStatus';
import { logger, LogCategory } from '../../shared/services/logger';
import { useToast } from '../components/Toast';
import { useTranslation } from './useTranslation';
import { useAnnouncedSchedule } from './useAnnouncedSchedule';
import type { AnnouncedSchedule } from '../../shared/types/eventDay';

export interface PrintTracking {
  /** Impressions par document (indexPrints) */
  index: ReadonlyMap<string, readonly PrintRecord[]>;
  /** Enregistre une impression ; un refus est journalisé, jamais bloquant */
  record: (output: PrintOutput, documents: readonly PrintedDocumentRef[]) => Promise<void>;
  /**
   * Horaire annoncé de l'épreuve (dernière version publiée, docs/adr/0079 §9) : heure imprimée
   * sur les feuilles et comprise dans leur empreinte (docs/adr/0064) ; même source à l'impression
   * et dans l'état affiché. Absent ou null sans version : feuilles en blanc, empreintes d'avant
   */
  schedule?: AnnouncedSchedule | null;
}

const EMPTY: ReadonlyMap<string, readonly PrintRecord[]> = new Map();
/** Borne de recordPrint (docs/adr/0064) : au-delà, une tranche de 500 par appel */
const CHUNK = 500;

export function usePrintTracking(competitionId: string | undefined): PrintTracking {
  const client = useBpmClient();
  const { showToast } = useToast();
  const { t } = useTranslation();
  const [records, setRecords] = useState<PrintRecord[]>([]);
  const schedule = useAnnouncedSchedule(competitionId);
  const alive = useRef(true);

  const refresh = useCallback(async () => {
    if (!competitionId) return;
    try {
      const { prints } = await client.query('listPrints', { competitionId });
      if (alive.current) setRecords(prints);
    } catch (e) {
      // Moteur indisponible (tests, poste sans contrat) : pas de suivi
      logger.debug(LogCategory.UI, 'listPrints indisponible', e);
    }
  }, [client, competitionId]);

  useEffect(() => {
    alive.current = true;
    void refresh();
    let unsubscribe: (() => void) | undefined;
    try {
      unsubscribe = client.subscribe('onCompetitionEvents', { competitionId }, event => {
        if (event.type === 'journal:appended') void refresh();
      });
    } catch {
      unsubscribe = undefined;
    }
    return () => {
      alive.current = false;
      unsubscribe?.();
    };
  }, [client, competitionId, refresh]);

  const record = useCallback(
    async (output: PrintOutput, documents: readonly PrintedDocumentRef[]) => {
      if (!competitionId || documents.length === 0) return;
      try {
        for (let i = 0; i < documents.length; i += CHUNK) {
          await client.call('recordPrint', {
            competitionId,
            output,
            documents: documents.slice(i, i + CHUNK),
          });
        }
      } catch (e) {
        logger.warn(
          LogCategory.UI,
          'Impression non enregistrée (recordPrint)',
          undefined,
          e as Error
        );
        // Refus (droit, bail) : avertissement, document non marqué, état relu (docs/adr/0064)
        showToast(t('printTracking.record_failed'), 'warning');
      }
      await refresh();
    },
    [client, competitionId, refresh, showToast, t]
  );

  const index = useMemo(() => (records.length ? indexPrints(records) : EMPTY), [records]);
  return useMemo(() => ({ index, record, schedule }), [index, record, schedule]);
}
