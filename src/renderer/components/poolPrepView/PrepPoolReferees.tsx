/**
 * BPM - Escrime - Préparation des poules : arbitres d’une carte de poule (ADR-0053) (#2200)
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Gavel, TriangleAlert } from 'lucide-react';
import type { Pool, Referee } from '../../../shared/types';
import { Icon } from '../common/Icon';
import { picksOfPool, refereeRoleList } from '../pool/refereePicks';
import { useTranslation } from '../../hooks/useTranslation';

interface PrepPoolRefereesProps {
  pool: Pool;
  /** Nombre de pistes de la poule (poule dédoublée) */
  stripCount: number;
  /** Choix d'arbitres possible */
  canAssign: boolean;
  onOpen: () => void;
  refereeWarning: (pool: Pool, referee: Referee) => string | undefined;
}

export const PrepPoolReferees: React.FC<PrepPoolRefereesProps> = ({
  pool,
  stripCount,
  canAssign,
  onOpen,
  refereeWarning,
}) => {
  const { t } = useTranslation();
  return (
    <div className="pool-prep-referees">
      {/* Même pastille et même modale que la poule lancée (PoolView, #2487) */}
      <button
        type="button"
        onClick={onOpen}
        disabled={!canAssign}
        title={
          (pool.referees?.length ?? 0) > 0
            ? t('poolView.referees_title', {
                count: pool.referees!.length,
                list: refereeRoleList(picksOfPool(pool, stripCount)),
              })
            : t('poolView.assign_referees')
        }
        className={`pv-pill${pool.referees?.length ? ' is-assigned' : ''}`}
      >
        <Icon icon={Gavel} />{' '}
        {(pool.referees?.length ?? 0) > 0
          ? pool.referees!.map(r => r.lastName).join(' / ')
          : t('poolView.add_referee')}
      </button>
      {(pool.referees ?? []).map(referee => {
        const warning = refereeWarning(pool, referee);
        return warning ? (
          <span key={referee.id} className="pool-prep-referee-conflict" title={warning}>
            <Icon icon={TriangleAlert} /> {referee.lastName} : {warning}
          </span>
        ) : null;
      })}
    </div>
  );
};
