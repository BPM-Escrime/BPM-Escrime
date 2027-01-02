/**
 * BPM - Escrime - Routes du serveur distant (extraites de remoteScoreServer.ts, #1065).
 * Licensed under GPL-3.0
 */

import { FencerStatus, MatchStatus } from '../../../shared/types';
import type { Competition, Fencer, PoolRanking } from '../../../shared/types';
import { finalRanking, type TableauResult } from '../../../shared/domain/ranking/finalRanking';
import { originFinalRanking, splitHistoryOf } from '../../../shared/domain/formula/splitPlan';
import { tableauStagesOf } from '../../../shared/domain/tableau/tableauStage';
import { sessionAbandonLast, sessionLaterIds } from '../../engine/commands/directEntries';
import type { RouteContext } from './context';
import { publicStage, type PublicStage } from '../../../shared/domain/competition/publicStage';
import { registerArtisticPublicRoute } from './artisticPublic';
import { isoDay } from '../../../shared/utils/birthDate';
import { matchCodeOf } from '../matchCodeLookup';
import {
  scoreValue,
  type FencerView,
  type RankingRowView,
  type SessionStateView,
  type TableauMatchView,
} from '../sessionStateView';
import { logger, LogCategory, toError } from '../../../shared/services/logger';
import {
  allTableauMatches,
  filterSplitGroup,
  sessionGroupTableaux,
} from '../../../shared/domain/ranking/splitGroups';

/** Matchs de tous les tableaux de l'épreuve (tableau unique ou tableaux des groupes) */
const sessionTableauMatches = (state: SessionStateView | null): TableauMatchView[] =>
  state
    ? (allTableauMatches(state as Record<string, unknown>) as unknown as TableauMatchView[])
    : [];

/** Case du tableau renvoyée au kiosque (/api/bracket) */
interface BracketCell {
  id: string;
  position: number;
  /** Code court du match (#2476) */
  code: string | null;
  fencerA: { lastName?: string; firstName?: string; club: string; id?: string } | null;
  fencerB: { lastName?: string; firstName?: string; club: string; id?: string } | null;
  scoreA: number | null;
  scoreB: number | null;
  winnerId: string | null;
  status: 'finished' | 'live' | 'pending';
  isBye: boolean;
  arenaName: string | null;
}

/** N° de poule d'un match en mémoire : champ poolNumber, sinon chiffres du poolId */
const poolNumberOf = (m: { poolNumber?: unknown; poolId?: string }): number =>
  typeof m.poolNumber === 'number'
    ? m.poolNumber
    : parseInt(String(m.poolId || '').replace(/\D/g, '') || '0', 10);

/** Tireur réduit exposé par la page publique des résultats */
const publicFencer = (f: FencerView | null | undefined) =>
  f?.id
    ? { id: f.id, lastName: f.lastName ?? '', firstName: f.firstName ?? '', club: f.club ?? '' }
    : null;

/** Groupe d'un match de tableau séparé (identifiant préfixé « F:32-0 », docs/adr/0024) */
const matchGroup = (id: string): string | null => /^([^:]+):/.exec(id)?.[1] ?? null;

/**
 * Tours du tableau pour la page publique des résultats (#1858) : exempts exclus,
 * du plus récent (finale) au premier tour. Tableaux séparés après les poules
 * (docs/adr/0024) : tours de chaque groupe, groupe par groupe, avec leur groupe.
 */
export function publicTableauRounds(matches: TableauMatchView[] | undefined) {
  const byRound = new Map<
    string,
    { round: number; group: string | null; list: ReturnType<typeof toMatch>[] }
  >();
  function toMatch(m: TableauMatchView) {
    const finished = m.status === MatchStatus.FINISHED || m.status === 'finished' || !!m.winner;
    return {
      id: m.id,
      position: m.position,
      fencerA: publicFencer(m.fencerA),
      fencerB: publicFencer(m.fencerB),
      scoreA: scoreValue(m.scoreA),
      scoreB: scoreValue(m.scoreB),
      winnerId: m.winner?.id ?? null,
      finished,
    };
  }
  for (const m of matches ?? []) {
    if (m.isBye || !m.fencerA?.id || !m.fencerB?.id) continue;
    const round = m.round || 1;
    const group = matchGroup(m.id);
    const key = `${group ?? ''}|${round}`;
    if (!byRound.has(key)) byRound.set(key, { round, group, list: [] });
    byRound.get(key)!.list.push(toMatch(m));
  }
  return Array.from(byRound.values())
    .sort((a, b) => (a.group ?? '').localeCompare(b.group ?? '') || a.round - b.round)
    .map(({ round, group, list }) => ({
      round,
      ...(group ? { group } : {}),
      matches: list.sort((a, b) => a.position - b.position),
    }));
}

/**
 * Classement final de la page publique : tableau unique, ou classements des groupes à la
 * suite, chacun avec son groupe (docs/adr/0024). Même règle que l'écran et les exports
 * (`originFinalRanking` puis `finalRanking`, docs/adr/0043 amendée, F4d) : le tableau, puis les
 * non-qualifiés (éliminés du tableau arrêté avant ceux des poules, sans les tireurs partis dans une
 * branche, entrées directes et `abandonLast` comme `resultsData`) ; un exclu au bas sans rang (`rank: null`, « - »), les autres renumérotés.
 * `fencers` : liste courante, qui rafraîchit le statut des instantanés de l'état de session.
 */
export function publicFinalResults(
  state: SessionStateView | null,
  fencers: readonly FencerView[] = [],
  /** Épreuve : formule des entrées directes et de `abandonLast` (docs/adr/0048, 0083) */
  competition?: Competition | null
) {
  const live = new Map(fencers.map(f => [f.id, f]));
  const refresh = (f: Fencer): Fencer => {
    const l = live.get(f.id);
    return l ? { ...f, status: l.status as Fencer['status'] } : f;
  };
  const rows = (
    list: RankingRowView[] | undefined,
    overall: PoolRanking[],
    group: string | null,
    stageEliminatedAt?: ReadonlyMap<string, string>,
    split = false
  ) => {
    const results = (list || []).filter(
      r => !!r?.fencer?.id && typeof r.rank === 'number'
    ) as unknown as TableauResult[];
    // Pas de résultats du tableau : pas de classement final, sauf après une scission (ADR-0039,
    // Q5 d'ADR-0037) : les éliminés restés dans l'origine sont classés
    if (results.length === 0 && !split) return [];
    return finalRanking({
      finalResults: results,
      poolRanking: overall,
      stageEliminatedAt,
      refresh,
    }).map(r => ({
      rank: r.rank as number | null,
      fencer: publicFencer(r.fencer as FencerView),
      ...(group ? { group } : {}),
    }));
  };
  const session = (state ?? {}) as unknown as Record<string, unknown>;
  const members = fencers as unknown as Fencer[];
  const origin = originFinalRanking(
    (state?.overallRanking || []).filter(r => !!r?.fencer?.id) as unknown as PoolRanking[],
    tableauStagesOf(session.stageHistory),
    splitHistoryOf(session.splitHistory),
    competition ? sessionLaterIds(competition, session, members) : undefined,
    competition ? sessionAbandonLast(competition, session, members) : undefined
  );
  const overall = origin.ranking;
  const groups = sessionGroupTableaux(session);
  return [
    ...rows(
      state?.finalResults,
      overall,
      null,
      origin.eliminatedAt,
      splitHistoryOf(session.splitHistory).length > 0
    ),
    ...Object.keys(groups)
      .sort()
      .flatMap(g =>
        rows(
          groups[g].finalResults as unknown as RankingRowView[],
          filterSplitGroup(overall, 'gender', g, undefined),
          g,
          origin.eliminatedAt
        )
      ),
  ];
}

/**
 * Classement final du kiosque (`/api/bracket`) : celui de la page publique, tableau principal
 * seulement (les tours affichés par le kiosque sont ceux du tableau principal).
 */
export function kioskFinalResults(
  state: SessionStateView | null,
  fencers: readonly FencerView[] = [],
  competition?: Competition | null
) {
  return publicFinalResults(state, fencers, competition).filter(r => !r.group && r.fencer);
}

/** Résultats, tableau, historique d'entraînement et journal des matchs. */
/** Avancement public d'une épreuve : état de la séance, sinon poules enregistrées (#2499) */
export function competitionStage(db: RouteContext['db'], competitionId: string): PublicStage {
  const state = db.getSessionState(competitionId) as SessionStateView | null;
  const rounds = publicTableauRounds(sessionTableauMatches(state));
  return publicStage({
    pools: state?.pools?.length || db.getCompetitionPools(competitionId).length,
    tableau: rounds.flatMap(r => r.matches),
    results:
      publicFinalResults(
        state,
        db.getFencersByCompetition(competitionId),
        db.getCompetition(competitionId)
      )?.length ?? 0,
  });
}

export function registerResultsRoutes(ctx: RouteContext): void {
  registerArtisticPublicRoute(ctx);
  // API : données de résultats d'une compétition (classements de poules)
  ctx.app.get('/api/competitions/:competitionId/results-data', (req, res) => {
    try {
      const { competitionId } = req.params;
      const competition = ctx.db.getCompetition(competitionId);
      if (!competition) {
        return res.status(404).json({ error: 'competition_not_found' });
      }

      // Priorité : lire les poules depuis le session_state (elles ne sont pas dans les tables SQL)
      const sessionState = ctx.db.getSessionState(competitionId) as SessionStateView | null;
      const sessionPools = sessionState?.pools || [];
      // Tableau seul (sans poules) : session_state également prioritaire (#1858)
      const tableauMatches = sessionTableauMatches(sessionState);
      if (sessionPools.length > 0 || tableauMatches.length > 0) {
        const poolResults = sessionPools.map(pool => {
          const rankings = (pool.ranking || []).map(r => ({
            id: r.fencer?.id ?? '',
            lastName: r.fencer?.lastName ?? '',
            firstName: r.fencer?.firstName ?? '',
            club: r.fencer?.club ?? '',
            matchesPlayed: r.matchesPlayed ?? 0,
            victories: r.victories ?? 0,
            touchesFor: r.touchesScored ?? 0,
            touchesAgainst: r.touchesReceived ?? 0,
            index: r.index ?? 0,
          }));
          // Poule terminée : plus aucun match jouable (forfait/abandon/exclusion : matchs restants annulés, #1144)
          type Side = { id?: string; status?: string } | null | undefined;
          const outStatuses: string[] = [
            FencerStatus.FORFAIT,
            FencerStatus.ABANDONED,
            FencerStatus.EXCLUDED,
          ];
          const fencers: Side[] = pool.fencers || [];
          const outIds = new Set(
            fencers.filter(f => outStatuses.includes(f?.status ?? '')).map(f => f?.id)
          );
          const matches: { status?: string; fencerA?: Side; fencerB?: Side }[] = pool.matches || [];
          const isComplete =
            matches.length > 0 &&
            matches.every(
              m =>
                m.status === MatchStatus.FINISHED ||
                m.status === MatchStatus.CANCELLED ||
                outIds.has(m.fencerA?.id) ||
                outIds.has(m.fencerB?.id)
            );
          return {
            id: pool.id,
            number: pool.number,
            name: 'Poule ' + pool.number,
            isComplete,
            rankings,
          };
        });
        const overallRanking = (sessionState?.overallRanking || []).map(r => ({
          id: r.fencer?.id ?? '',
          lastName: r.fencer?.lastName ?? '',
          firstName: r.fencer?.firstName ?? '',
          club: r.fencer?.club ?? '',
          victories: r.victories ?? 0,
          index: r.index ?? 0,
          touchesFor: r.touchesScored ?? 0,
          touchesAgainst: r.touchesReceived ?? 0,
        }));
        return res.json({
          competition: {
            id: competition.id,
            title: competition.title,
            date: competition.date,
            // Jour AAAA-MM-JJ enregistré : affiché sans décalage de fuseau par la page distante
            day: isoDay(competition.date),
            weapon: competition.weapon,
          },
          pools: poolResults,
          overallRanking,
          // Tableau unique ou tableaux des groupes (docs/adr/0024)
          tableau: publicTableauRounds(tableauMatches),
          finalResults: publicFinalResults(
            sessionState,
            ctx.db.getFencersByCompetition(competitionId),
            competition
          ),
        });
      }

      // Fallback : tables SQL (cas import/legacy)
      const pools = ctx.db.getCompetitionPools(competitionId);
      const poolResults = pools.map(pool => {
        const fencers = ctx.db.getPoolFencers(pool.id);
        const matches = ctx.db.getMatchesByPool(pool.id);

        // Calcul des statistiques par tireur
        const stats: Record<
          string,
          { matchesPlayed: number; victories: number; touchesFor: number; touchesAgainst: number }
        > = {};
        for (const f of fencers) {
          stats[f.id] = { matchesPlayed: 0, victories: 0, touchesFor: 0, touchesAgainst: 0 };
        }

        for (const match of matches) {
          if (match.status !== MatchStatus.FINISHED) continue;
          const sA = match.scoreA;
          const sB = match.scoreB;
          if (!sA || !sB || !match.fencerA || !match.fencerB) continue;
          const idA = match.fencerA.id;
          const idB = match.fencerB.id;
          if (stats[idA]) {
            stats[idA].matchesPlayed += 1;
            stats[idA].touchesFor += sA.value ?? 0;
            stats[idA].touchesAgainst += sB.value ?? 0;
            if (sA.isVictory) stats[idA].victories += 1;
          }
          if (stats[idB]) {
            stats[idB].matchesPlayed += 1;
            stats[idB].touchesFor += sB.value ?? 0;
            stats[idB].touchesAgainst += sA.value ?? 0;
            if (sB.isVictory) stats[idB].victories += 1;
          }
        }

        const rankings = fencers
          .map(f => ({
            id: f.id,
            lastName: f.lastName,
            firstName: f.firstName,
            club: f.club ?? '',
            matchesPlayed: stats[f.id]?.matchesPlayed ?? 0,
            victories: stats[f.id]?.victories ?? 0,
            touchesFor: stats[f.id]?.touchesFor ?? 0,
            touchesAgainst: stats[f.id]?.touchesAgainst ?? 0,
            index: (stats[f.id]?.touchesFor ?? 0) - (stats[f.id]?.touchesAgainst ?? 0),
          }))
          .sort(
            (a, b) => b.victories - a.victories || b.index - a.index || b.touchesFor - a.touchesFor
          );

        return { id: pool.id, name: pool.name, rankings };
      });

      res.json({
        competition: {
          id: competition.id,
          title: competition.title,
          date: competition.date,
          day: isoDay(competition.date),
          weapon: competition.weapon,
        },
        pools: poolResults,
      });
    } catch (error) {
      logger.error(LogCategory.NETWORK, '[RemoteScoreServer] Erreur résultats:', toError(error));
      res.status(500).json({ error: 'results_fetch_failed' });
    }
  });

  // API : historique combats entraînement
  ctx.app.get('/api/training/history', (req, res) => {
    if (!ctx.isTrainingMode) return res.status(404).json({ error: 'not_training' });
    res.json({ history: ctx.trainingHistory });
  });

  // API : tournoi de la démo autonome (page /demo : poules, classements, tableau)
  ctx.app.get('/api/demo/state', (_req, res) => {
    const state = ctx.demoPlayer?.tournamentState();
    if (!ctx.isTrainingMode || !state) return res.status(404).json({ error: 'not_training' });
    res.json(state);
  });

  // API : matchs à venir dans l'ordre de passage (kiosk vue suivants)
  ctx.app.get('/api/session/upcoming-matches', (req, res) => {
    if (!ctx.session) {
      return res.status(404).json({ error: 'no_session' });
    }
    try {
      // Construire un index des matchs actuellement sur une piste
      const arenaByMatchId = new Map<string, string>();
      for (const [, arena] of ctx.arenas) {
        if (arena.currentMatch?.id) {
          arenaByMatchId.set(arena.currentMatch.id, arena.name);
        }
      }

      const upcoming: Record<string, unknown>[] = [];

      // Priorité : session_state (pools du renderer avec leurs matchs)
      const sessionState = ctx.db.getSessionState(
        ctx.session.competitionId
      ) as SessionStateView | null;
      const sessionPools = sessionState?.pools || [];

      if (sessionPools.length > 0) {
        for (const pool of sessionPools) {
          const poolName = 'Poule ' + pool.number;
          const matches = (pool.matches || [])
            .filter(m => m.status !== MatchStatus.FINISHED && m.status !== 'finished')
            .sort((a, b) => (a.number || 0) - (b.number || 0));
          for (const m of matches) {
            upcoming.push({
              id: m.id,
              number: m.number,
              poolName,
              poolNumber: pool.number,
              fencerA: m.fencerA
                ? {
                    lastName: m.fencerA.lastName,
                    firstName: m.fencerA.firstName,
                    club: m.fencerA.club ?? '',
                  }
                : null,
              fencerB: m.fencerB
                ? {
                    lastName: m.fencerB.lastName,
                    firstName: m.fencerB.firstName,
                    club: m.fencerB.club ?? '',
                  }
                : null,
              status: m.status,
              arenaName: arenaByMatchId.get(m.id) ?? null,
            });
          }
        }
      }

      // Matchs du tableau d'élimination directe (toutes phases confondues)
      // Tableau unique ou tableaux des groupes (docs/adr/0024)
      const tableauMatches = sessionTableauMatches(sessionState);
      if (tableauMatches.length > 0) {
        const roundLabels: Record<number, string> = {
          2: 'Finale',
          3: 'Petite finale',
          4: 'Demi-finales',
          8: 'Quarts de finale',
          16: 'Tableau de 16',
          32: 'Tableau de 32',
          64: 'Tableau de 64',
          128: 'Tableau de 128',
        };
        const pendingTableau = tableauMatches
          .filter(
            (m): m is TableauMatchView & { fencerA: object; fencerB: object } =>
              !!m.fencerA && !!m.fencerB && !m.isBye && !m.winner
          )
          .sort((a, b) => b.round - a.round || a.position - b.position);
        for (const m of pendingTableau) {
          const inArena = arenaByMatchId.has(m.id);
          upcoming.push({
            id: m.id,
            number: (m.position ?? 0) + 1,
            poolName: roundLabels[m.round] || `Tour de ${m.round}`,
            // Code court du match (#2476)
            code: matchCodeOf(ctx.db, ctx.session?.competitionId, m.id) ?? null,
            poolNumber: null,
            fencerA: {
              lastName: m.fencerA.lastName,
              firstName: m.fencerA.firstName,
              club: m.fencerA.club ?? '',
            },
            fencerB: {
              lastName: m.fencerB.lastName,
              firstName: m.fencerB.firstName,
              club: m.fencerB.club ?? '',
            },
            status: inArena ? 'in_progress' : 'not_started',
            arenaName: arenaByMatchId.get(m.id) ?? null,
            isTableau: true,
          });
        }
      }

      if (upcoming.length === 0 && ctx.sessionMatches.length > 0) {
        // Fallback : matchs en mémoire passés depuis le renderer
        const pending = ctx.sessionMatches
          .filter(
            m =>
              m.status !== MatchStatus.FINISHED && m.status !== 'finished' && m.fencerA && m.fencerB
          )
          .sort((a, b) => {
            const pA = poolNumberOf(a);
            const pB = poolNumberOf(b);
            return pA !== pB ? pA - pB : (a.number || 0) - (b.number || 0);
          });
        for (const m of pending) {
          const poolNum = poolNumberOf(m);
          upcoming.push({
            id: m.id,
            number: m.number,
            poolName: 'Poule ' + (poolNum || '?'),
            poolNumber: poolNum,
            fencerA: m.fencerA
              ? {
                  lastName: m.fencerA.lastName,
                  firstName: m.fencerA.firstName,
                  club: m.fencerA.club ?? '',
                }
              : null,
            fencerB: m.fencerB
              ? {
                  lastName: m.fencerB.lastName,
                  firstName: m.fencerB.firstName,
                  club: m.fencerB.club ?? '',
                }
              : null,
            status: m.status,
            arenaName: arenaByMatchId.get(m.id) ?? null,
          });
        }
      }

      res.json({ upcoming });
    } catch (error) {
      logger.error(
        LogCategory.NETWORK,
        '[RemoteScoreServer] Erreur upcoming-matches:',
        toError(error)
      );
      res.status(500).json({ error: 'internal' });
    }
  });

  // Données du tableau d'élimination directe pour le kiosk
  ctx.app.get('/api/bracket', (req, res) => {
    try {
      if (!ctx.session) return res.status(404).json({ error: 'no_session' });

      // Lire depuis la DB (inclut les matchs terminés) ; fallback sur sessionMatches (pending only)
      const sessionState = ctx.db.getSessionState(
        ctx.session.competitionId
      ) as SessionStateView | null;
      const dbTableauMatches = sessionTableauMatches(sessionState);
      const deMatches: TableauMatchView[] =
        dbTableauMatches.length > 0
          ? dbTableauMatches
          : (ctx.sessionMatches.filter(m => m.isTableau) as unknown as TableauMatchView[]);

      if (deMatches.length === 0) {
        return res.json({ tableSize: 0, currentRound: null, rounds: [] });
      }

      const roundLabels: Record<number, string> = {
        2: 'Finale',
        3: 'Petite finale',
        4: 'Demi-finales',
        8: 'Quarts de finale',
        16: '1/8 de finale',
        32: '1/16 de finale',
        64: '1/32 de finale',
        128: '1/64 de finale',
      };

      // Arène par matchId pour l'affichage
      const arenaByMatchId = new Map<string, string>();
      for (const [arenaId, arena] of ctx.arenas.entries()) {
        if (arena.currentMatch) {
          const num = parseInt(arenaId.replace('arena', ''), 10);
          arenaByMatchId.set(arena.currentMatch.id, `Piste ${num}`);
        }
      }

      // Déterminer la taille du tableau (plus grande puissance de 2 couvrant tous les rounds)
      // maxRound (sans petite finale round=3) = taille du tableau (puissance de 2)
      const mainRounds = deMatches.filter(m => m.round !== 3);
      const maxRound = mainRounds.length > 0 ? Math.max(...mainRounds.map(m => m.round || 1)) : 4;
      const tableSize = maxRound;

      // Grouper par round, enrichir avec scores live
      const roundMap = new Map<number, BracketCell[]>();
      for (const m of deMatches) {
        const round = m.round || 1;
        if (!roundMap.has(round)) roundMap.set(round, []);
        const live = ctx.sessionMatchScores.get(m.id);
        const isFinished =
          (live?.status ?? m.status) === 'finished' ||
          (live?.status ?? m.status) === MatchStatus.FINISHED ||
          !!m.winner;
        const isLive =
          !isFinished &&
          ((live?.status ?? m.status) === 'in_progress' ||
            (live?.status ?? m.status) === MatchStatus.IN_PROGRESS ||
            arenaByMatchId.has(m.id));
        roundMap.get(round)!.push({
          id: m.id,
          position: m.position + 1,
          fencerA: m.fencerA
            ? {
                lastName: m.fencerA.lastName,
                firstName: m.fencerA.firstName,
                club: m.fencerA.club ?? '',
                id: m.fencerA.id,
              }
            : null,
          fencerB: m.fencerB
            ? {
                lastName: m.fencerB.lastName,
                firstName: m.fencerB.firstName,
                club: m.fencerB.club ?? '',
                id: m.fencerB.id,
              }
            : null,
          scoreA: scoreValue(live?.scoreA ?? m.scoreA),
          scoreB: scoreValue(live?.scoreB ?? m.scoreB),
          winnerId: m.winner?.id ?? null,
          status: isFinished ? 'finished' : isLive ? 'live' : 'pending',
          isBye: !!m.isBye,
          arenaName: arenaByMatchId.get(m.id) ?? null,
          code: matchCodeOf(ctx.db, ctx.session?.competitionId, m.id) ?? null,
        });
      }

      // Trier les rounds du plus grand (tour initial) au plus petit (finale)
      const rounds = Array.from(roundMap.entries())
        .sort(([a], [b]) => b - a)
        .map(([round, matches]) => ({
          round,
          label: roundLabels[round] ?? `Tour de ${round}`,
          matches: matches.sort((a, b) => a.position - b.position),
        }));

      // Round actif = premier round non entièrement terminé (du plus grand au plus petit)
      const currentRound =
        rounds.find(r => r.matches.some(m => m.status !== 'finished' && !m.isBye))?.round ?? null;

      // Classement final : même règle que la page publique et l'écran (`publicFinalResults`,
      // docs/adr/0043 amendée, F4d) : le tableau, puis les non-qualifiés ; un exclu au bas
      // sans rang (#1013)
      const finalResults = kioskFinalResults(
        sessionState,
        ctx.db.getFencersByCompetition(ctx.session.competitionId),
        ctx.db.getCompetition(ctx.session.competitionId)
      );

      res.json({ tableSize, currentRound, rounds, finalResults });
    } catch (error) {
      logger.error(LogCategory.NETWORK, '[RemoteScoreServer] Erreur /api/bracket:', toError(error));
      res.status(500).json({ error: 'internal' });
    }
  });

  // Page HTML : résultats d'une compétition (pour les spectateurs)
  ctx.app.get('/competition/:competitionId/results', (req, res) => {
    const { competitionId } = req.params;
    // Identifiant réinjecté dans la page : format strict (anti-XSS réfléchie, #997)
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(competitionId)) {
      return res.status(400).send('Identifiant invalide');
    }
    ctx.sendHtmlFromMemory('results.html', res);
  });

  // Page HTML : écran de projecteur d'une épreuve artistique (docs/adr/0128 § 9)
  ctx.app.get('/competition/:competitionId/ecran', (req, res) => {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(req.params.competitionId)) {
      return res.status(400).send('Identifiant invalide');
    }
    ctx.sendHtmlFromMemory('ecran.html', res);
  });

  // Journal du match en cours (tablette arbitre - lecture seule)
  ctx.app.get('/api/arena/:arenaId/current-match/events', (req, res) => {
    const arena = ctx.arenas.get(req.params.arenaId);
    if (!arena?.currentMatch?.id) {
      return res.json({ success: true, events: [], matchId: null });
    }
    try {
      // Id DB : composite pour un match de tableau, comme à l'écriture (#1031)
      const matchId = ctx.resolveDbMatchId(arena.currentMatch);
      res.json({ success: true, events: ctx.db.getMatchTimeline(matchId), matchId });
    } catch (e) {
      res.status(500).json({ success: false, error: String(e) });
    }
  });

  // Page HTML journal (match en cours uniquement)
  ctx.app.get('/arene:arenaId/journal', (req, res) => {
    const arenaNum = req.params.arenaId;
    // Numéro réinjecté dans le HTML et le JS : chiffres uniquement (anti-XSS réfléchie, #997)
    if (!/^\d{1,3}$/.test(arenaNum)) {
      return res.status(400).send('Numéro de piste invalide');
    }
    ctx.sendHtmlFromMemory('journal.html', res);
  });
}
