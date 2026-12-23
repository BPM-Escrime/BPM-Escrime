/**
 * BPM - Escrime - Saisie des équipes : création, rang d'entrée, affectation des tireurs (découpage de TeamManagerView, #2200)
 * Licensed under GPL-3.0
 */

import { useState } from 'react';
import { useToast } from '../Toast';
import { useTranslation } from '../../hooks/useTranslation';
import { parseRank, type RunTeamCommand } from './teamManagerUtils';

export function useTeamRoster(competitionId: string, run: RunTeamCommand) {
  const { showUndoToast } = useToast();
  const { t } = useTranslation();

  // Création équipe
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamClub, setNewTeamClub] = useState('');
  // Rang d'entrée (docs/adr/0044) : facultatif, 1 = la meilleure
  const [newTeamRanking, setNewTeamRanking] = useState('');
  const [rankDraft, setRankDraft] = useState('');
  const [creating, setCreating] = useState(false);

  // Edition fencer assignment
  const [editTeamId, setEditTeamId] = useState<string | null>(null);
  const [selectedFencerId, setSelectedFencerId] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(1);
  const [selectedIsReserve, setSelectedIsReserve] = useState(false);

  // ── Créer équipe ──────────────────────────────────────────────────────────────
  const handleCreateTeam = async () => {
    if (!newTeamName.trim()) return;
    setCreating(true);
    try {
      const club = newTeamClub.trim();
      const ranking = parseRank(newTeamRanking);
      const out = await run('registerTeam', {
        competitionId,
        name: newTeamName.trim(),
        ...(club ? { club } : {}),
        ...(ranking ? { ranking } : {}),
      });
      if (out) {
        setNewTeamName('');
        setNewTeamClub('');
        setNewTeamRanking('');
      }
    } finally {
      setCreating(false);
    }
  };

  // ── Rang d'entrée d'une équipe (updateTeam, avant le tirage ; vide : rang retiré) ──
  const handleSaveRanking = async (teamId: string) => {
    await run('updateTeam', { competitionId, teamId, ranking: parseRank(rankDraft) ?? null });
  };

  // ── Supprimer équipe ──────────────────────────────────────────────────────────
  const handleDeleteTeam = async (teamId: string) => {
    await run('unregisterTeam', { competitionId, teamId });
  };

  // ── Affecter tireur ───────────────────────────────────────────────────────────
  const handleUpsertFencer = async () => {
    if (!editTeamId || !selectedFencerId) return;
    const out = await run('assignTeamFencer', {
      competitionId,
      teamId: editTeamId,
      fencerId: selectedFencerId,
      teamOrder: selectedOrder,
      isReserve: selectedIsReserve,
    });
    if (out) setSelectedFencerId('');
  };

  const handleRemoveFencer = async (
    teamId: string,
    fencerId: string,
    teamOrder: number,
    isReserve: boolean
  ) => {
    const out = await run('unassignTeamFencer', { competitionId, teamId, fencerId });
    if (!out) return;
    // Retrait annulable sans confirmation modale (#1535)
    showUndoToast(t('teamManager.fencer_removed'), () => {
      void run('assignTeamFencer', { competitionId, teamId, fencerId, teamOrder, isReserve });
    });
  };

  return {
    newTeamName,
    setNewTeamName,
    newTeamClub,
    setNewTeamClub,
    newTeamRanking,
    setNewTeamRanking,
    rankDraft,
    setRankDraft,
    creating,
    editTeamId,
    setEditTeamId,
    selectedFencerId,
    setSelectedFencerId,
    selectedOrder,
    setSelectedOrder,
    selectedIsReserve,
    setSelectedIsReserve,
    handleCreateTeam,
    handleSaveRanking,
    handleDeleteTeam,
    handleUpsertFencer,
    handleRemoveFencer,
  };
}

export type TeamRoster = ReturnType<typeof useTeamRoster>;
