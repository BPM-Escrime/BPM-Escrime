/**
 * BPM - Escrime - Aiguillage d'une épreuve ouverte (docs/adr/0088) : l'épreuve dont le journal
 * porte un profil artistique ouvre l'écran artistique, les autres l'écran sportif. Un compte du
 * réseau lié à un juge n'ouvre que sa feuille (docs/adr/0097 § 7).
 * Licensed under GPL-3.0
 */
import React, { Suspense } from 'react';
import type { Competition } from '../../../shared/types';
import { useArtisticSeat, useIsArtistic } from '../../hooks/useArtisticState';
import { useTranslation } from '../../hooks/useTranslation';
import { CompetitionViewSkeleton } from '../Skeleton';

const ArtisticView = React.lazy(() => import('./ArtisticView'));
const ArtisticJudgeView = React.lazy(() => import('./ArtisticJudgeView'));

/** Épreuve artistique : la place de l'appelant dans le jury décide de l'écran (lue une fois) */
const SeatGate: React.FC<{ competition: Competition }> = ({ competition }) => {
  const { t } = useTranslation();
  const seat = useArtisticSeat(competition.id);
  if (seat === null) return <CompetitionViewSkeleton />;
  if (seat?.kind === 'judge' && seat.judgeId) {
    return (
      <Suspense fallback={<CompetitionViewSkeleton />}>
        <ArtisticJudgeView
          competition={competition}
          judgeId={seat.judgeId}
          president={seat.president}
        />
      </Suspense>
    );
  }
  if (seat?.kind === 'none') {
    return <p className="artistic-empty">{t('artistic.tablet_unlinked')}</p>;
  }
  return (
    <Suspense fallback={<CompetitionViewSkeleton />}>
      <ArtisticView competition={competition} />
    </Suspense>
  );
};

const ArtisticGate: React.FC<{ competition: Competition; children: React.ReactNode }> = ({
  competition,
  children,
}) => {
  const artistic = useIsArtistic(competition.id);
  if (artistic === null) return <CompetitionViewSkeleton />;
  if (!artistic) return <>{children}</>;
  return <SeatGate competition={competition} />;
};

export default ArtisticGate;
