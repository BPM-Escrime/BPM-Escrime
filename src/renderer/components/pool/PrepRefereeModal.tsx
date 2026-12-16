/**
 * BPM - Escrime - Choix des arbitres d'une poule en préparation (#2487, docs/adr/0053, 0084)
 * Même modale que la poule lancée (PoolRefereeModal) ; rien n'est écrit : brouillon de la préparation.
 * Licensed under GPL-3.0
 */
import React from 'react';
import type { Pool, Referee } from '../../../shared/types';
import { PoolRefereeModal } from './PoolRefereeModal';
import { picksOfSelection, selectionOfPool, type PoolRefereePick } from './refereePicks';
import { useRefereeSelection } from './useRefereeSelection';

interface PrepRefereeModalProps {
  pool: Pool;
  competitionReferees: Referee[];
  /** Poule dédoublée : ses pistes, un P puis des A sur chacune (docs/adr/0074 §5, 0084 §1) */
  strips?: number[];
  /** Avertissement d'un arbitre sur la poule (neutralité, occupé ailleurs) : jamais bloquant */
  refereeWarning: (referee: Referee) => string | undefined;
  onApply: (picks: PoolRefereePick[]) => void;
  onClose: () => void;
}

export const PrepRefereeModal: React.FC<PrepRefereeModalProps> = ({
  pool,
  competitionReferees,
  strips,
  refereeWarning,
  onApply,
  onClose,
}) => {
  const count = strips && strips.length > 1 ? strips.length : 1;
  const assigned = pool.referees ?? [];
  const { selection, activeStrip, setActiveStrip, toggle } = useRefereeSelection(() =>
    selectionOfPool(pool, count)
  );
  // Arbitres non pointés masqués, sauf ceux déjà choisis (#977, comme la poule lancée)
  const referees = competitionReferees.filter(
    r => r.status !== 'unavailable' || assigned.some(a => a.id === r.id)
  );
  const confirm = () => {
    const byId = new Map([...competitionReferees, ...assigned].map(r => [r.id, r] as const));
    onApply(picksOfSelection(selection, byId));
  };
  return (
    <PoolRefereeModal
      poolNumber={pool.number}
      strips={count > 1 ? strips : undefined}
      competitionReferees={referees}
      isLoadingReferees={false}
      selection={selection}
      activeStrip={activeStrip}
      onActiveStripChange={setActiveStrip}
      onClose={onClose}
      onClear={() => onApply([])}
      onToggle={toggle}
      onConfirm={confirm}
      refereeWarning={refereeWarning}
    />
  );
};

export default PrepRefereeModal;
