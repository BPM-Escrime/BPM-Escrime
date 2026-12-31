/**
 * BPM - Escrime - Tableau provisoire pendant les poules (#1966, docs/adr/0126)
 * Lu dans « tableauSkeleton » de getCompetitionState ; rangs sans noms, impression vierge.
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import type {
  SkeletonSlot,
  TableauSkeletonView,
} from '../../../shared/domain/tableau/tableauSkeleton';
import { calculateTableSize } from '../../../shared/domain/tableau/tableSeeding';
import { generateTableauSkeletonHTML } from '../../../shared/utils/pdfExport/tableauSkeletonPdf';
import { useBpmClient } from '../../api/BpmClientContext';
import { useCompetitionEvent } from '../../hooks/useCompetitionEvent';
import { useTranslation } from '../../hooks/useTranslation';
import { usePlatform } from '../../platform/PlatformContext';
import { Button } from '../common/Button';
import { useToast } from '../Toast';

interface Props {
  competitionId: string;
  competitionTitle: string;
}

export const TableauSkeletonPanel: React.FC<Props> = ({ competitionId, competitionTitle }) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const platform = usePlatform();
  const { showToast } = useToast();
  const [skeleton, setSkeleton] = useState<TableauSkeletonView | null>(null);

  const reload = useCallback(() => {
    void Promise.resolve(client.query('getCompetitionState', { competitionId }))
      .then(r => setSkeleton(r?.state?.tableauSkeleton ?? null))
      .catch(() => setSkeleton(null));
  }, [client, competitionId]);
  useEffect(reload, [reload]);
  useCompetitionEvent('session:changed', competitionId, reload);
  useCompetitionEvent('fencers:changed', competitionId, reload);

  const run = async (name: 'createTableauSkeleton' | 'deleteTableauSkeleton') => {
    try {
      await client.call(name, { competitionId });
      reload();
    } catch (e) {
      showToast((e as Error).message, 'error');
    }
  };

  if (!skeleton) {
    return (
      <div className="tableau-skeleton">
        <Button onClick={() => void run('createTableauSkeleton')}>
          {t('tableauSkeleton.prepare')}
        </Button>
      </div>
    );
  }

  const { size, estimate, expectedSize, sizeIsCertain, slots } = skeleton;
  const rank = (n: number) => t('tableauSkeleton.rank', { n });
  /** Côtés d'un match : le rang au-delà de l'effectif attendu est un exempt prévu */
  const sides = (s: SkeletonSlot) =>
    [s.seedA, s.seedB].map(seed => {
      if (seed > estimate.expected) {
        return s.byePossible ? t('tableauSkeleton.bye_possible') : t('tableauSkeleton.bye');
      }
      return s.byePossible && seed === s.byeIfQualifiedBelow
        ? `${rank(seed)} (${t('tableauSkeleton.bye_possible')})`
        : rank(seed);
    });
  const summary = t('tableauSkeleton.summary', { size, ...estimate });

  const print = () =>
    platform
      .print(
        generateTableauSkeletonHTML({
          title: t('tableauSkeleton.title'),
          competition: competitionTitle,
          note: summary,
          rows: slots.map(s => {
            const [top, bottom] = sides(s);
            return { top, bottom };
          }),
        })
      )
      .catch(e => showToast((e as Error).message, 'error'));

  return (
    <section className="tableau-skeleton" data-testid="tableau-skeleton">
      {!sizeIsCertain && (
        <p role="status">
          {t('tableauSkeleton.uncertain', {
            small: calculateTableSize(Math.max(estimate.min, 2)),
            large: calculateTableSize(Math.max(estimate.max, 2)),
          })}
        </p>
      )}
      {expectedSize !== size && (
        <p role="alert">{t('tableauSkeleton.mismatch', { size: expectedSize })}</p>
      )}
      {/* Replié par défaut : les poules restent à l'écran */}
      <details>
        <summary>
          <strong>{t('tableauSkeleton.title')}</strong> · {summary}
        </summary>
        <ol>
          {slots.map(s => (
            <li key={s.matchId}>{sides(s).join(' – ')}</li>
          ))}
        </ol>
        <Button onClick={() => void print()}>{t('tableauSkeleton.print')}</Button>
        {expectedSize !== size && (
          <Button onClick={() => void run('createTableauSkeleton')}>
            {t('tableauSkeleton.update')}
          </Button>
        )}
        <Button onClick={() => void run('deleteTableauSkeleton')}>
          {t('tableauSkeleton.delete')}
        </Button>
      </details>
    </section>
  );
};

export default TableauSkeletonPanel;
