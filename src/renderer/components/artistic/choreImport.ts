/**
 * BPM - Escrime - Import de fichiers .chore (docs/adr/0089) : une commande par fichier, dans
 * l'ordre choisi. Un fichier : avis à l'écran ; plusieurs : une ligne par fichier. Avec une prestation :
 * un seul fichier, qui la met à jour (docs/adr/0127 § 4).
 * Licensed under GPL-3.0
 */
import { useState } from 'react';
import { DATA_FILE_FILTERS, openDataFile, openDataFiles } from '../../api/filesApi';
import type { ArtisticStateDTO, useArtisticState } from '../../hooks/useArtisticState';
import { useTranslation } from '../../hooks/useTranslation';
import { usePlatform } from '../../platform/PlatformContext';
import { useToast } from '../Toast';

type Cells = NonNullable<
  NonNullable<ArtisticStateDTO['performances'][number]['declared']>['cells']
>;

/** « F2 + F1 · F4 » : + pour une connexion déclarée, ? pour une cellule sans forme */
export const formsText = (cells: Cells): string =>
  cells
    .map((c, i) => (c.form ?? '?') + (i === cells.length - 1 ? '' : c.connected ? ' + ' : ' · '))
    .join('');

export function useChoreImport(
  competitionId: string,
  run: ReturnType<typeof useArtisticState>['run']
) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const platform = usePlatform();
  const [report, setReport] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const importFiles = async (performanceId?: string) => {
    const options = {
      title: t(performanceId ? 'artistic.attach_chore' : 'artistic.import_chore'),
      filters: DATA_FILE_FILTERS.chore,
    };
    const files = performanceId
      ? [await openDataFile(platform, options)].filter(f => f !== null)
      : await openDataFiles(platform, options);
    if (!files?.length) return;
    const lines: string[] = [];
    setReport([]);
    setBusy(true);
    for (const { name, content } of files) {
      const out = await run('importArtisticChoreography', {
        competitionId,
        content,
        ...(performanceId ? { performanceId } : {}),
      });
      if (!out) {
        lines.push(t('artistic.chore_refused', { name }));
        continue;
      }
      const done = t('artistic.chore_imported', {
        title: out.title,
        matched: out.matchedFighters,
        unmatched: out.unmatchedFighters,
      });
      const warnings = out.warnings.map(w => t(`artistic.chore_warning_${w}`));
      lines.push([`${name} :`, done, ...warnings].join(' '));
      if (files.length > 1) continue;
      showToast(done, warnings.length > 0 ? 'warning' : 'success');
      for (const w of warnings) showToast(w, 'warning');
    }
    setBusy(false);
    if (files.length > 1) setReport(lines);
  };

  return { importFiles, busy, report };
}
