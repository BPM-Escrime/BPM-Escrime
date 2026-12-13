/**
 * BPM - Escrime - Tour de poules suivant impossible : trop peu de tireurs pointés pour la taille
 * de poule du tour (formule). Annoncé en texte (role="alert"), pas seulement en couleur.
 * Licensed under GPL-3.0
 */
import React from 'react';
import type { PoolRoundBlock } from '../../../shared/domain/pools/poolRoundFeasibility';
import { useTranslation } from '../../hooks/useTranslation';

interface PoolRoundBlockNoticeProps {
  round: number;
  block: PoolRoundBlock;
}

const PoolRoundBlockNotice: React.FC<PoolRoundBlockNoticeProps> = ({ round, block }) => {
  const { t } = useTranslation();
  return (
    <div className="alert alert--error competition-view-1" role="alert">
      {t(
        block.reason === 'below_pool_min' ? 'pools.round_blocked_min' : 'pools.round_blocked_split',
        { n: round, count: block.fencerCount, min: block.sizeMin, max: block.sizeMax }
      )}
    </div>
  );
};

export default React.memo(PoolRoundBlockNotice);
