/**
 * BPM - Escrime - Affectation des arbitres d'une poule (#1241, docs/adr/0084 §9)
 * Sort de PoolView la modale de désignation (état regroupé + actions). Sans plafond : l'ordre
 * de sélection donne le rôle (P puis A1, A2…), par piste pour une poule dédoublée.
 * Licensed under GPL-3.0
 */
import { useCallback, useEffect, useMemo } from 'react';
import type { Pool, Referee } from '../../../shared/types';
import { emptySelection } from '../../../shared/domain/referees/refereeSelection';
import { useStateGroup } from '../../hooks/useStateGroup';
import { POOL_REFEREE_INIT } from './poolViewState';
import { useBpmClient } from '../../api/BpmClientContext';
import { refereeFromDTO } from '../../api/refereeMapping';
import {
  picksOfPool,
  picksOfSelection,
  selectionOfPicks,
  selectionOfPool,
  type PoolRefereePick,
} from './refereePicks';
import { useRefereeSelection } from './useRefereeSelection';

interface UsePoolRefereesOptions {
  poolId: string;
  /** Arbitres de la poule (`referees`, et `refereeRoles` quand le moteur les donne) */
  pool: Pick<Pool, 'referees' | 'refereeRoles'>;
  /** Poule dédoublée : nombre de pistes (une sélection par piste) ; 1 sinon */
  stripCount?: number;
  competitionId?: string;
  onRefereeAssigned?: (poolId: string, picks: PoolRefereePick[]) => void;
}

export function usePoolReferees({
  poolId,
  pool,
  stripCount = 1,
  competitionId,
  onRefereeAssigned,
}: UsePoolRefereesOptions) {
  const client = useBpmClient();
  const {
    showRefereeModal,
    setShowRefereeModal,
    competitionReferees,
    setCompetitionReferees,
    isLoadingReferees,
    setIsLoadingReferees,
    assignedPicks,
    setAssignedPicks,
  } = useStateGroup({
    ...POOL_REFEREE_INIT,
    assignedPicks: picksOfPool(pool, stripCount),
  });
  const { selection, activeStrip, setActiveStrip, toggle, reset } = useRefereeSelection(() =>
    selectionOfPool(pool, stripCount)
  );
  const assignedReferees = useMemo(() => assignedPicks.map(p => p.referee), [assignedPicks]);

  // Poule relue (autre poste, moteur) : les arbitres affichés suivent
  const poolKey = JSON.stringify([
    pool.referees?.map(r => r.id),
    pool.refereeRoles?.map(e => [e.referee.id, e.role, e.strip]),
    stripCount,
  ]);
  useEffect(() => {
    setAssignedPicks(picksOfPool(pool, stripCount));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- poolKey résume les arbitres de la poule
  }, [poolKey]);

  const openRefereeModal = useCallback(() => {
    reset(
      assignedPicks.length
        ? selectionOfPicks(assignedPicks, stripCount)
        : emptySelection(stripCount)
    );
    setShowRefereeModal(true);
    if (competitionId) {
      setIsLoadingReferees(true);
      client
        .query('listReferees', { competitionId })
        .then(dtos => dtos.map(refereeFromDTO))
        .then(refs =>
          // Arbitres non pointés masqués, sauf ceux déjà assignés (#977)
          setCompetitionReferees(
            refs.filter(
              r => r.status !== 'unavailable' || assignedPicks.some(a => a.referee.id === r.id)
            )
          )
        )
        .catch(() => setCompetitionReferees([]))
        .finally(() => setIsLoadingReferees(false));
    }
  }, [
    client,
    competitionId,
    assignedPicks,
    stripCount,
    reset,
    setShowRefereeModal,
    setIsLoadingReferees,
    setCompetitionReferees,
  ]);

  const closeRefereeModal = useCallback(() => setShowRefereeModal(false), [setShowRefereeModal]);

  const applyPicks = useCallback(
    (picks: PoolRefereePick[]) => {
      // Écrit par le moteur (assignMatches) via onRefereeAssigned
      setAssignedPicks(picks);
      setShowRefereeModal(false);
      onRefereeAssigned?.(poolId, picks);
    },
    [poolId, onRefereeAssigned, setAssignedPicks, setShowRefereeModal]
  );

  const clearReferees = useCallback(() => applyPicks([]), [applyPicks]);

  const confirmPendingReferees = useCallback(() => {
    const byId = new Map<string, Referee>(
      [...competitionReferees, ...(pool.referees ?? []), ...assignedPicks.map(p => p.referee)].map(
        r => [r.id, r] as const
      )
    );
    applyPicks(picksOfSelection(selection, byId));
  }, [competitionReferees, pool.referees, assignedPicks, selection, applyPicks]);

  return {
    showRefereeModal,
    competitionReferees,
    isLoadingReferees,
    selection,
    activeStrip,
    setActiveStrip,
    assignedPicks,
    assignedReferees,
    openRefereeModal,
    closeRefereeModal,
    clearReferees,
    togglePendingReferee: toggle,
    confirmPendingReferees,
  };
}
