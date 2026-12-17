/**
 * BPM - Escrime - Aiguillage d'une épreuve ouverte (docs/adr/0088) : l'épreuve dont le journal
 * porte un profil artistique ouvre l'écran artistique, les autres l'écran sportif.
 * Licensed under GPL-3.0
 */
import React, { Suspense } from 'react';
import type { Competition } from '../../../shared/types';
import { useIsArtistic } from '../../hooks/useArtisticState';
import { CompetitionViewSkeleton } from '../Skeleton';

const ArtisticView = React.lazy(() => import('./ArtisticView'));

const ArtisticGate: React.FC<{ competition: Competition; children: React.ReactNode }> = ({
  competition,
  children,
}) => {
  const artistic = useIsArtistic(competition.id);
  if (artistic === null) return <CompetitionViewSkeleton />;
  if (!artistic) return <>{children}</>;
  return (
    <Suspense fallback={<CompetitionViewSkeleton />}>
      <ArtisticView competition={competition} />
    </Suspense>
  );
};

export default ArtisticGate;
