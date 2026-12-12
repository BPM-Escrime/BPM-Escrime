/**
 * BPM - Escrime - Choix des arbitres d'une poule en préparation (#2487, docs/adr/0053)
 * Même modale que la poule lancée (PoolRefereeModal) ; rien n'est écrit : brouillon de la préparation.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import type { Pool, Referee } from '../../../shared/types';
import { PoolRefereeModal } from './PoolRefereeModal';

interface PrepRefereeModalProps {
  pool: Pool;
  competitionReferees: Referee[];
  maxRefereesPerPool: number;
  /** Poule dédoublée : ses pistes, un arbitre par piste (docs/adr/0072 §5) */
  strips?: number[];
  /** Avertissement d'un arbitre sur la poule (neutralité, occupé ailleurs) : jamais bloquant */
  refereeWarning: (referee: Referee) => string | undefined;
  onApply: (referees: Referee[]) => void;
  onClose: () => void;
}

export const PrepRefereeModal: React.FC<PrepRefereeModalProps> = ({
  pool,
  competitionReferees,
  maxRefereesPerPool,
  strips,
  refereeWarning,
  onApply,
  onClose,
}) => {
  const assigned = pool.referees ?? [];
  const [pendingIds, setPendingIds] = useState<string[]>(() => assigned.map(r => r.id));
  // Arbitres non pointés masqués, sauf ceux déjà choisis (#977, comme la poule lancée)
  const referees = competitionReferees.filter(
    r => r.status !== 'unavailable' || assigned.some(a => a.id === r.id)
  );
  const toggle = (refereeId: string) =>
    setPendingIds(prev => {
      if (prev.includes(refereeId)) return prev.filter(id => id !== refereeId);
      if (prev.length >= maxRefereesPerPool) return prev;
      return [...prev, refereeId];
    });
  const confirm = () => {
    const byId = new Map([...competitionReferees, ...assigned].map(r => [r.id, r] as const));
    onApply(pendingIds.map(id => byId.get(id)).filter((r): r is Referee => !!r));
  };
  return (
    <PoolRefereeModal
      poolNumber={pool.number}
      isMultiReferee={maxRefereesPerPool > 1}
      maxRefereesPerPool={maxRefereesPerPool}
      strips={strips}
      assignedReferee={assigned[0] ?? null}
      competitionReferees={referees}
      isLoadingReferees={false}
      pendingRefereeIds={pendingIds}
      onClose={onClose}
      onAssign={referee => onApply(referee ? [referee] : [])}
      onToggle={toggle}
      onConfirm={confirm}
      refereeWarning={refereeWarning}
    />
  );
};

export default PrepRefereeModal;
