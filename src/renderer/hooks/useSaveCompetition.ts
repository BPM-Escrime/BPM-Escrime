/**
 * BPM - Escrime - Enregistre le .bpm d'une épreuve : contenu par le contrat, fichier par la
 * plateforme (docs/adr/0021), avec barre de progression et avis.
 * Licensed under GPL-3.0
 */
import { useCallback } from 'react';
import { saveCompetitionFile, useFilesApi } from '../api/filesApi';
import { useOperation } from '../components/common/OperationProgress';
import { useToast } from '../components/Toast';
import { usePlatform } from '../platform/PlatformContext';

export function useSaveCompetition(): (competitionId: string) => Promise<void> {
  const files = useFilesApi();
  const platform = usePlatform();
  const { runOperation } = useOperation();
  const { showToast, showActionableError } = useToast();
  return useCallback(
    async id => {
      try {
        const saved = await runOperation('export', () => saveCompetitionFile(files, platform, id));
        if (saved) showToast('Compétition exportée', 'success');
      } catch (err) {
        showActionableError('messages.export_competition_failed', err);
      }
    },
    [files, platform, runOperation, showToast, showActionableError]
  );
}
