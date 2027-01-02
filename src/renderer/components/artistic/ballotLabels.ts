/**
 * BPM - Escrime - Noms du règlement sur la feuille « bulletin » (docs/adr/0092 § 5) : ceux du
 * règlement personnalisé de l'épreuve, sinon les libellés traduits de la feuille du juge.
 * Licensed under GPL-3.0
 */
import type { ArtisticProfileDTO, ArtisticStateDTO } from '../../hooks/useArtisticState';
import type { ArtisticBallotLabels } from '../../../shared/utils/pdfExport/artisticPdf';
import { kataOrderOf } from '../../../shared/domain/artistic/kataSheet';
import { elementLabel } from './elementLabel';
import { kataCellLabel } from './kataLabels';

export function ballotLabelsOf(
  t: (key: string, params?: Record<string, string | number>) => string,
  profile: ArtisticProfileDTO,
  performances: ArtisticStateDTO['performances']
): ArtisticBallotLabels {
  const { kata } = profile;
  const criteria = [
    ...(profile.criteria ?? []),
    ...(profile.phraseCriteria ?? []),
    ...(kata?.criteria ?? []),
  ];
  const cells = kata?.cells ?? [];
  return {
    criterion: id => criteria.find(c => c.id === id)?.label ?? t(`artistic.criterion_${id}`),
    difficulty: id =>
      profile.difficultyLabels?.[id as keyof typeof profile.difficultyLabels] ??
      t(`artistic.difficulty_${id}`),
    element: (performanceId, phraseId) => {
      const el = performances
        .find(p => p.performanceId === performanceId)
        ?.elements.find(x => x.elementId === phraseId);
      return el && `${el.elementId} · ${elementLabel(t, el)} (${el.baseValue})`;
    },
    cell: id => kataCellLabel(t, cells, id),
    nextCell: (performanceId, id) => {
      const { order } = kataOrderOf(
        cells.map(c => c.id),
        performances.find(p => p.performanceId === performanceId)?.declared?.cells
      );
      const next = order[order.indexOf(id) + 1];
      return next && kataCellLabel(t, cells, next);
    },
    fault: id => kata?.deductions.find(d => d.id === id)?.label ?? t(`artistic.deduction_${id}`),
  };
}
