/**
 * BPM - Escrime - Assignation des arbitres aux matchs de poule / tableau (extrait de
 * CompetitionView, #1599)
 * Licensed under GPL-3.0
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { MatchStatus } from '../../shared/types';
import type { Match, Pool, Referee } from '../../shared/types';
import { poolMatchesWithReferee, propagatePoolReferee } from '../../shared/utils/refereeStats';
import { isSplitPool, propagateSeriesReferees } from '../../shared/domain/pools/splitPool';
import type { ConsolationBracket, TableauMatch } from '../../shared/domain/tableau/tableauTypes';
import type { PlateTableau } from '../../shared/domain/tableau/plate';
import type { AssignmentsInput } from './usePoolsLaunch';
import { useRemoteApi } from '../api/remoteApi';
import { useBpmClient } from '../api/BpmClientContext';
import { loadCompetitionReferees } from '../api/refereeMapping';
import {
  picksOfPool,
  principalsByStrip,
  refereeInputsOfPicks,
  withPicks,
  type PoolRefereePick,
} from '../components/pool/refereePicks';

interface UseCompetitionRefereesParams {
  competitionId: string;
  pools: Pool[];
  setPools: Dispatch<SetStateAction<Pool[]>>;
  referees: Referee[];
  setReferees: Dispatch<SetStateAction<Referee[]>>;
  tableauMatches: TableauMatch[];
  setTableauMatches: Dispatch<SetStateAction<TableauMatch[]>>;
  consolationBrackets: ConsolationBracket[];
  setConsolationBrackets: Dispatch<SetStateAction<ConsolationBracket[]>>;
  tableMaxScore: number;
  /** Consolante du tableau affiché (docs/adr/0078) : ses matchs reçoivent des arbitres */
  plate?: PlateTableau | null;
  /** Arbitres écrits par le moteur (assignMatches, docs/adr/0017) ; absent : écran seul */
  assign?: (input: AssignmentsInput) => Promise<'recorded' | 'local' | 'refused'>;
}

/** Assignation d'arbitres : remplissage auto, arbitre de poule, changements depuis les tablettes. */
export function useCompetitionReferees({
  competitionId,
  pools,
  setPools,
  referees,
  setReferees,
  tableauMatches,
  setTableauMatches,
  consolationBrackets,
  setConsolationBrackets,
  tableMaxScore,
  plate,
  assign,
}: UseCompetitionRefereesParams) {
  const remote = useRemoteApi();
  const client = useBpmClient();
  // Applique des assignations d'arbitres (matchId → arbitre) aux matchs de poule
  const applyPoolRefereeAssignments = useCallback(
    (assignments: Map<string, Referee>) => {
      setPools(prev =>
        prev.map(pool => ({
          ...pool,
          matches: (pool.matches ?? []).map(m => {
            const ref = assignments.get(m.id);
            return ref !== undefined ? { ...m, referee: ref } : m;
          }),
        }))
      );
    },
    [setPools]
  );

  // Remplissage automatique des poules : assignation persistée en DB
  const handlePoolAutoFillReferees = useCallback(
    async (assignments: Map<string, Referee>) => {
      // Par le moteur (assignMatches) ; repli local hors moteur
      const outcome = assign
        ? await assign({
            matches: [...assignments].map(([matchId, ref]) => ({ matchId, refereeId: ref.id })),
          })
        : 'local';
      if (outcome !== 'local') return;
      // Hors moteur (hors Electron) : état local seulement, pas de base
      applyPoolRefereeAssignments(assignments);
    },
    [applyPoolRefereeAssignments, assign]
  );

  // Arbitre(s) assigné(s) à une poule entière : l'arbitre principal est répercuté
  // sur les matchs de la poule (onglet Assignations + statistiques) (#977)
  const handlePoolRefereeAssigned = useCallback(
    async (poolId: string, picks: PoolRefereePick[]) => {
      const pool = pools.find(p => p.id === poolId);
      if (!pool) return;
      // Par le moteur : arbitres de la poule avec leur rôle (P puis A, par piste d'une poule
      // dédoublée, docs/adr/0084), principal propagé aux matchs ; l'écran relit
      const outcome = assign
        ? await assign({ pools: [{ poolId, referees: refereeInputsOfPicks(picks) }] })
        : 'local';
      if (outcome !== 'local') return;
      const strips = isSplitPool(pool) ? pool.strips!.length : 1;
      const before = picksOfPool(pool, strips);
      // Poule dédoublée : le principal de chaque piste sur sa série (docs/adr/0074 §5)
      const { matches } = isSplitPool(pool)
        ? propagateSeriesReferees(
            pool.matches ?? [],
            pool.strips ?? [],
            principalsByStrip(before, strips),
            principalsByStrip(picks, strips)
          )
        : propagatePoolReferee(
            pool.matches ?? [],
            principalsByStrip(before, 1)[0]?.id,
            principalsByStrip(picks, 1)[0]
          );
      // Hors moteur (hors Electron) : état local seulement, pas de base
      setPools(prev => prev.map(p => (p.id === poolId ? { ...withPicks(p, picks), matches } : p)));
    },
    [pools, setPools, assign]
  );

  // Arbitre changé depuis une tablette : répercuté sur poules, tableau et consolantes (#977)
  const refereesRef = useRef(referees);
  refereesRef.current = referees;
  useEffect(() => {
    const off = remote.onActivity(
      'referee_changed',
      competitionId,
      async ({ matchId, refereeId }) => {
        let ref = refereesRef.current.find(r => r.id === refereeId);
        if (!ref) {
          const rows: Referee[] = await loadCompetitionReferees(client, competitionId).catch(
            () => []
          );
          setReferees(rows);
          ref = rows.find(r => r.id === refereeId);
        }
        if (!ref) return;
        const principal = ref;
        const withReferee = <T extends { id: string; referees?: Array<{ id: string }> }>(
          m: T
        ): T =>
          m.id !== matchId
            ? m
            : {
                ...m,
                referee: principal,
                ...(m.referees?.length ? { referees: [principal, ...m.referees.slice(1)] } : {}),
              };
        applyPoolRefereeAssignments(new Map([[matchId, principal]]));
        setTableauMatches(prev => prev.map(withReferee));
        setConsolationBrackets(prev =>
          prev.map(b =>
            b.matches.some(m => m.id === matchId)
              ? { ...b, matches: b.matches.map(withReferee) }
              : b
          )
        );
      }
    );
    return () => off();
  }, [client, competitionId, applyPoolRefereeAssignments, remote]);

  // Matchs proposés à l'assignation d'arbitres : poules + tableau + consolation + consolante
  const refereeAssignableMatches = useMemo<Match[]>(() => {
    const now = new Date();
    const toMatch = (m: TableauMatch, tableId: string): Match => ({
      id: m.id,
      number: m.position,
      fencerA: m.fencerA,
      fencerB: m.fencerB,
      scoreA: null,
      scoreB: null,
      maxScore: tableMaxScore === 0 ? 999 : tableMaxScore,
      status: m.winner || m.isBye ? MatchStatus.FINISHED : MatchStatus.NOT_STARTED,
      referee: m.referee ? referees.find(r => r.id === m.referee!.id) : undefined,
      refereeRoles: m.refereeRoles,
      tableId,
      round: m.round,
      position: m.position,
      createdAt: now,
      updatedAt: now,
    });
    return [
      ...pools.flatMap(poolMatchesWithReferee),
      ...tableauMatches.map(m => toMatch(m, competitionId)),
      ...consolationBrackets.flatMap(b => b.matches.map(m => toMatch(m, b.id))),
      // Consolante : comptée comme le tableau (docs/adr/0078)
      ...(plate ? plate.matches.map(m => toMatch(m, plate.id)) : []),
    ];
  }, [pools, tableauMatches, consolationBrackets, plate, referees, tableMaxScore, competitionId]);

  return {
    applyPoolRefereeAssignments,
    handlePoolAutoFillReferees,
    handlePoolRefereeAssigned,
    refereeAssignableMatches,
  };
}
