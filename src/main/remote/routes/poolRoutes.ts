/**
 * BPM - Escrime - Routes du serveur distant (extraites de remoteScoreServer.ts, #1065).
 * Licensed under GPL-3.0
 */

import { recordFinishedScore, scoreRefusal } from '../scoreCommand';
import { runRemoteCommand } from '../remoteCommand';

/** Refus de signPoolSheet → réponse de la page (codes stables déjà traduits) */
const POOL_SIGNATURE_REFUSALS: Record<string, [number, string]> = {
  pool_not_found: [404, 'fencer_not_in_pool'],
  fencer_not_in_pool: [404, 'fencer_not_in_pool'],
  fencer_matches_pending: [403, 'fencer_matches_pending'],
  signatures_locked: [409, 'signatures_locked'],
};
import path from 'path';
import os from 'os';
import type { Server as SocketIOServer } from 'socket.io';
import { MatchStatus, Weapon, type Match, type Score } from '../../../shared/types';
import type { SessionMatch } from './context';
import type { RegistrationRouteContext } from './registrationRoutes';
import { baseArenaId } from '../arenaSlots';
import { stripsFromMatches } from '../../../shared/domain/pools/splitPool';
import { getSharedMainWindow } from '../../mainWindowRef';
import { logger, LogCategory, toError } from '../../../shared/services/logger';
import { notifyScreen } from '../remoteActivity';
import { onPoolSignaturesReset } from '../signatureReset';
import { readPools } from '../../engine/commands/sessionView';
import type { CommandContext } from '../../engine/commands/context';
import { checkSheetExercise, type SheetAnswers } from '../../../shared/domain/pools/sheetExercise';

/** Tireur d'une poule tel que transmis par le renderer. */
export type PoolFencer = Record<string, unknown> & { id: string };

/** État utilisé par l'authentification d'arène, la saisie et les signatures de poule. */
export interface PoolRouteContext extends RegistrationRouteContext {
  readonly io: SocketIOServer;
  readonly arenaTokens: Map<string, Map<string, number>>;
  readonly poolFencersCache: Map<string, PoolFencer[]>;
  readonly poolSignaturesCache: Map<string, Map<string, string>>;
  checkScoreRateLimit(ip: string): boolean;
  resolveReferee(refereeId?: string | null): { id: string; name: string } | null;
  broadcastDashboardUpdate(): void;
}

/** Authentification d'arène, saisie et signatures de poule, OCR. */
export function registerPoolRoutes(ctx: PoolRouteContext): void {
  // Remise à zéro d'une feuille signée (ADR-0072) : vide le cache des signatures de la poule
  onPoolSignaturesReset(ctx.poolSignaturesCache);
  // API: authentification par mot de passe pour une arène
  ctx.app.post('/api/auth/login/:arenaId', async (req, res) => {
    const rawId = req.params.arenaId;
    // Sous-piste des rapières : connexion à la piste (#1118)
    const fullId = baseArenaId(rawId.startsWith('arena') ? rawId : `arena${rawId}`);
    // Limites par IP et par arène + blocage progressif
    const ip = ctx.getClientIp(req);
    const limited = ctx.checkLoginAllowed(ip, fullId);
    if (limited) return ctx.sendLoginLimited(res, limited);

    const arena = ctx.arenas.get(fullId);
    if (!arena?.password) {
      return res.json({ success: true });
    }
    const { password } = (req.body ?? {}) as { password?: unknown };
    if (!(await ctx.verifyPassword(password, arena.password))) {
      await ctx.recordLoginFailure(ip, fullId);
      return res.status(401).json({ success: false, error: 'wrong_password' });
    }
    ctx.recordLoginSuccess(ip);
    if (!ctx.arenaTokens.has(fullId)) ctx.arenaTokens.set(fullId, new Map());
    const token = ctx.issueToken(ctx.arenaTokens.get(fullId)!);
    // Secure seulement en HTTPS : le serveur tourne en HTTP sur le LAN du gymnase
    res.setHeader(
      'Set-Cookie',
      `bp_token_${fullId}=${token}; HttpOnly; SameSite=Strict; Max-Age=${8 * 3600}; Path=/${req.secure ? '; Secure' : ''}`
    );
    res.json({ success: true });
  });

  // Matchs de la poule d'une arène : ceux de la session (scores en direct), sinon la base
  const arenaPoolMatches = (poolId: string) => {
    const inMemory = ctx.sessionMatches
      .filter(m => (m.poolId || m.pool?.id || `pool-${m.poolNumber || m.number}`) === poolId)
      .sort((a, b) => (a.number || 0) - (b.number || 0));
    if (inMemory.length === 0) return ctx.db.getMatchesByPool(poolId);
    return inMemory.map(m => {
      const update = ctx.sessionMatchScores.get(m.id);
      return update ? { ...m, ...update } : m;
    });
  };

  /** Un arbitre de la poule, principal ou assistant, est en formation (docs/adr/0115) */
  const hasTrainee = (poolId: string): boolean => {
    if (!ctx.session) return false;
    const comp = ctx.db.getCompetition(ctx.session.competitionId);
    const trainees = comp?.settings?.refereeing?.trainees;
    if (!trainees?.length || comp?.isTeamEvent) return false;
    return ctx.db.refereeAssignments
      .listForTarget('pool', poolId)
      .some(a => a.role !== 'V' && trainees.includes(a.refereeId));
  };

  /**
   * Poule de l'exercice : matchs officiels (moteur), jamais ceux gardés en mémoire par le
   * serveur ; undefined : non proposé (docs/adr/0115 §2, §3)
   */
  const exercisePool = (poolId: string) => {
    if (!hasTrainee(poolId)) return undefined;
    const pool = readPools({ db: ctx.db } as CommandContext, ctx.session!.competitionId).find(
      p => p.id === poolId
    );
    if (!pool?.matches.length || !pool.matches.every(m => m.status === MatchStatus.FINISHED)) {
      return undefined;
    }
    return pool;
  };

  // API: exercice de feuille de poule (docs/adr/0115) : cases fausses, aucune écriture
  ctx.app.post('/api/arenas/:arenaId/pool-exercise/check', (req, res) => {
    const rawId = req.params.arenaId;
    const arenaId = rawId.startsWith('arena') ? rawId : `arena${rawId}`;
    if (!ctx.checkArenaAuth(arenaId, req.headers.cookie)) {
      return res.status(401).json({ error: 'auth_required' });
    }
    try {
      const arena = ctx.arenas.get(arenaId);
      const poolId = arena?.currentMatch?.poolId ?? arena?.activePoolId;
      // Poule affichée par la tablette : jamais de correction d'une autre poule
      const { poolId: asked, answers } = (req.body ?? {}) as {
        poolId?: unknown;
        answers?: SheetAnswers;
      };
      const pool = poolId && asked === poolId ? exercisePool(poolId) : undefined;
      if (!pool) {
        return res.status(404).json({ error: 'no_pool_for_arena' });
      }
      const laser = ctx.db.getCompetition(ctx.session!.competitionId)?.weapon === Weapon.LASER;
      res.json({ wrong: checkSheetExercise(pool.fencers, pool.matches, laser, answers ?? {}) });
    } catch (err) {
      logger.error(LogCategory.NETWORK, '[RemoteScoreServer] Erreur exercice:', toError(err));
      res.status(500).json({ error: 'internal' });
    }
  });

  // API: données complètes de la poule pour une arène
  ctx.app.get('/api/arenas/:arenaId/pool-data', (req, res) => {
    const rawId = req.params.arenaId;
    // Accepte "1" ou "arena1" comme arenaId
    const arenaId = rawId.startsWith('arena') ? rawId : `arena${rawId}`;
    // Même protection que la page /poule qui consomme cette API
    if (!ctx.checkArenaAuth(arenaId, req.headers.cookie)) {
      return res.status(401).json({ error: 'auth_required' });
    }
    try {
      const arena = ctx.arenas.get(arenaId);
      const poolId = arena?.currentMatch?.poolId ?? arena?.activePoolId;
      if (!poolId) {
        return res.status(404).json({ error: 'no_pool_for_arena' });
      }

      // Priorité : cache en mémoire (matchs du renderer), fallback DB
      const fencers = ctx.poolFencersCache.get(poolId) ?? ctx.db.getPoolFencers(poolId);
      const matches = arenaPoolMatches(poolId);
      const isComplete =
        matches.length > 0 && matches.every(m => m.status === MatchStatus.FINISHED);

      const poolName = (() => {
        if (!ctx.session) return 'Poule';
        const allPools = ctx.db.getCompetitionPools(ctx.session.competitionId);
        return allPools.find(p => p.id === poolId)?.name ?? 'Poule';
      })();

      const cachedSigs = ctx.poolSignaturesCache.get(poolId);
      const signatures: Record<string, string> = cachedSigs
        ? Object.fromEntries(cachedSigs)
        : Object.fromEntries(
            ctx.db.getPoolSignatures(poolId).map(s => [s.fencerId, s.signatureData])
          );
      if (!cachedSigs && Object.keys(signatures).length > 0) {
        ctx.poolSignaturesCache.set(poolId, new Map(Object.entries(signatures)));
      }

      // Sabre Laser : un forfait en cours de match conserve les points marqués (#1144)
      const keepForfeitPoints =
        !!ctx.session && ctx.db.getCompetition(ctx.session.competitionId)?.weapon === Weapon.LASER;

      // Poule dédoublée (docs/adr/0074 §8) : pistes déduites de celles des matchs, `strip` par match
      const strips = stripsFromMatches(matches);

      res.json({
        poolId,
        poolName,
        arenaId,
        fencers,
        matches,
        ...(strips.length > 1 ? { strips } : {}),
        ...(exercisePool(poolId) ? { exercise: true } : {}),
        isComplete,
        signatures,
        keepForfeitPoints,
      });
    } catch (err) {
      logger.error(LogCategory.NETWORK, '[RemoteScoreServer] Erreur pool-data:', toError(err));
      res.status(500).json({ error: 'internal' });
    }
  });

  // API publique : ordre des matchs de la poule de l'arène (noms + scores uniquement, #911)
  ctx.app.get('/api/arenas/:arenaId/pool-order', (req, res) => {
    const rawId = req.params.arenaId;
    const arenaId = rawId.startsWith('arena') ? rawId : `arena${rawId}`;
    try {
      const arena = ctx.arenas.get(arenaId);
      const poolId = arena?.currentMatch?.poolId ?? arena?.activePoolId;
      if (!poolId) return res.json({ poolName: null, matches: [] });

      const inMemory = ctx.sessionMatches.filter(
        m => (m.poolId || m.pool?.id || `pool-${m.poolNumber || m.number}`) === poolId
      );
      const source: Array<Match | SessionMatch> =
        inMemory.length > 0
          ? inMemory.map(m => {
              const update = ctx.sessionMatchScores.get(m.id);
              return update ? { ...m, ...update } : m;
            })
          : ctx.db.getMatchesByPool(poolId);
      const fencerName = (f?: { lastName?: unknown; firstName?: unknown } | null) =>
        f ? [String(f.lastName ?? '').toUpperCase(), f.firstName].filter(Boolean).join(' ') : '—';
      const scoreValue = (sc: unknown) =>
        typeof sc === 'object' ? ((sc as { value?: number } | null)?.value ?? null) : (sc ?? null);
      // Poule dédoublée (docs/adr/0074 §8) : piste de chaque match, rien de plus pour une poule ordinaire
      const strips = stripsFromMatches(source);
      const split = strips.length > 1;
      const matches = [...source]
        .sort((a, b) => (a.number || 0) - (b.number || 0))
        .map((m, i: number) => {
          const finished = m.status === MatchStatus.FINISHED || m.status === 'finished';
          const current = arena?.currentMatch?.id === m.id && !finished;
          return {
            order: m.number || i + 1,
            ...(split && typeof m.strip === 'number' ? { strip: m.strip } : {}),
            fencerA: fencerName(m.fencerA),
            fencerB: fencerName(m.fencerB),
            scoreA: finished ? scoreValue(m.scoreA) : null,
            scoreB: finished ? scoreValue(m.scoreB) : null,
            status: finished ? 'finished' : current ? 'current' : 'pending',
          };
        });

      const poolName = (() => {
        if (!ctx.session) return 'Poule';
        const allPools = ctx.db.getCompetitionPools(ctx.session.competitionId);
        return allPools.find(p => p.id === poolId)?.name ?? 'Poule';
      })();

      res.json({ poolName, matches, ...(split ? { strips } : {}) });
    } catch (err) {
      logger.error(LogCategory.NETWORK, '[RemoteScoreServer] Erreur pool-order:', toError(err));
      res.status(500).json({ error: 'internal' });
    }
  });

  // API: saisir le score d'un match de poule
  ctx.app.post('/api/pools/:poolId/matches/:matchId/score', (req, res) => {
    if (!ctx.hasAnyValidToken(req.headers.cookie)) {
      return res.status(401).json({ error: 'auth_required' });
    }
    const clientIp = ctx.getClientIp(req);
    if (!ctx.checkScoreRateLimit(clientIp)) {
      return res.status(429).json({ error: 'rate_limited' });
    }
    const { poolId, matchId } = req.params;
    if (!/^[0-9a-f-]{36}$/i.test(matchId) && !/^[0-9a-f-]{36}$/i.test(poolId)) {
      // Accepter aussi des IDs non-UUID (matchs en mémoire) - on valide le format souple
    }
    const {
      scoreA,
      scoreB,
      specialStatus,
      refereeId: bodyRefereeId,
    } = req.body as {
      scoreA: number;
      scoreB: number;
      specialStatus?: string;
      refereeId?: string;
    };
    // Validation des scores
    const sA = Number(scoreA);
    const sB = Number(scoreB);
    if (!Number.isInteger(sA) || !Number.isInteger(sB) || sA < 0 || sB < 0 || sA > 50 || sB > 50) {
      return res.status(400).json({ error: 'invalid_scores' });
    }
    try {
      const winner = sA > sB ? 'A' : sB > sA ? 'B' : null;
      const scoreAObj: Score = {
        value: sA,
        isVictory: winner === 'A',
        isAbstention: specialStatus === 'abandon_A',
        isExclusion: specialStatus === 'exclusion_A',
        isForfait: specialStatus === 'forfait_A',
      };
      const scoreBObj: Score = {
        value: sB,
        isVictory: winner === 'B',
        isAbstention: specialStatus === 'abandon_B',
        isExclusion: specialStatus === 'exclusion_B',
        isForfait: specialStatus === 'forfait_B',
      };
      const previousMatch = ctx.db.getMatch(matchId);
      const resolvedRef = ctx.resolveReferee(bodyRefereeId ?? previousMatch?.referee?.id ?? null);

      // Détection conflit IP : alerte si une IP différente tente de modifier un score déjà saisi
      try {
        const existingLog = ctx.db.getScoreAuditLog(matchId);
        if (existingLog.length > 0) {
          const lastEntry = existingLog[existingLog.length - 1];
          if (lastEntry.ipAddress && lastEntry.ipAddress !== clientIp) {
            const mainWin = getSharedMainWindow();
            if (mainWin) {
              notifyScreen({
                kind: 'score_ip_conflict',
                competitionId: ctx.session?.competitionId ?? null,
                matchId,
                poolId,
                matchNumber: lastEntry.matchNumber,
                poolNumber: lastEntry.poolNumber,
                originalIp: lastEntry.ipAddress,
                originalReferee: lastEntry.refereeName ?? lastEntry.changedBy,
                attemptIp: clientIp,
                attemptReferee: resolvedRef?.name ?? 'inconnu',
                timestamp: new Date().toISOString(),
              });
            }
          }
        }
      } catch {
        /* non bloquant */
      }

      // Score par la commande recordScore (#1980, ADR-0005) ; statut spécial du tireur
      // concerné (abandon_A, forfait_B…) : score et retrait ensemble (docs/adr/0016).
      // Égalité sans vainqueur : refusée par le moteur comme tout score hors règle (#2151)
      const special = /^(abandon|forfait|exclusion)_(A|B)$/.exec(specialStatus ?? '');
      if (specialStatus && !special) return res.status(400).json({ error: 'invalid_params' });
      const specialKind = special?.[1] as 'abandon' | 'forfait' | 'exclusion' | undefined;
      const specialWinner: 'A' | 'B' | null = special ? (special[2] === 'A' ? 'B' : 'A') : null;
      const outcome = recordFinishedScore(ctx.db, {
        competitionId: ctx.session?.competitionId,
        matchId,
        scoreA: sA,
        scoreB: sB,
        winner: specialWinner ?? winner,
        ...(specialKind ? { specialStatus: specialKind } : {}),
        source: 'tablet',
        author: resolvedRef?.id ?? bodyRefereeId,
        audit: {
          reason: 'pool_remote_entry',
          refereeId: resolvedRef?.id ?? bodyRefereeId,
          refereeName: resolvedRef?.name,
          ipAddress: clientIp,
        },
      });
      // Refus (règle, match absent de la session, épreuve introuvable) : rien d'écrit, le DT
      // corrige au poste ; plus de chemin historique (#2151, étape 3)
      if (outcome.kind === 'refused') return res.status(409).json(scoreRefusal(outcome));

      // Mettre à jour le score en mémoire (pour les matchs du renderer non persistés en DB)
      ctx.sessionMatchScores.set(matchId, {
        scoreA: scoreAObj,
        scoreB: scoreBObj,
        status: MatchStatus.FINISHED,
      });

      // Broadcaster la mise à jour vers toutes les vues /poule connectées
      const fencers = ctx.poolFencersCache.get(poolId) ?? ctx.db.getPoolFencers(poolId);
      const matches = (() => {
        const inMemory = ctx.sessionMatches
          .filter(m => (m.poolId || m.pool?.id || `pool-${m.poolNumber || m.number}`) === poolId)
          .sort((a, b) => (a.number || 0) - (b.number || 0));
        if (inMemory.length > 0) {
          return inMemory.map(m => {
            const update = ctx.sessionMatchScores.get(m.id);
            return update ? { ...m, ...update } : m;
          });
        }
        return ctx.db.getMatchesByPool(poolId);
      })();
      const isComplete = matches.every(m => m.status === MatchStatus.FINISHED);
      const sigMap = ctx.poolSignaturesCache.get(poolId);
      const signatures: Record<string, string> = sigMap ? Object.fromEntries(sigMap) : {};
      for (const [aId, arena] of ctx.arenas) {
        if ((arena.currentMatch?.poolId ?? arena.activePoolId) === poolId) {
          ctx.io
            .to(`pool:${aId}`)
            .emit(`pool:${aId}:update`, { poolId, fencers, matches, isComplete, signatures });
        }
      }

      // Notifier le renderer de la mise à jour du score (pour affichage dans le tableau poule)
      const mainWindow = getSharedMainWindow();
      if (mainWindow) {
        notifyScreen({
          kind: 'match_finished',
          competitionId: ctx.session?.competitionId ?? null,
          matchId,
          // Scores saisis et validés plus haut : jamais null ici
          scoreA: scoreAObj.value as number,
          scoreB: scoreBObj.value as number,
          poolId,
          isTableau: false,
        });
      }

      ctx.broadcastDashboardUpdate();
      res.json({ success: true, isComplete });
    } catch (err) {
      logger.error(LogCategory.NETWORK, '[RemoteScoreServer] Erreur score poule:', toError(err));
      res.status(500).json({ error: 'score_save_failed' });
    }
  });

  // API: signature numérique d'un combattant pour une poule
  ctx.app.post('/api/pools/:poolId/fencers/:fencerId/signature', (req, res) => {
    if (!ctx.hasAnyValidToken(req.headers.cookie)) {
      return res.status(401).json({ error: 'auth_required' });
    }
    const { poolId, fencerId } = req.params;
    const { signatureData } = req.body as { signatureData: string };

    if (!signatureData || !signatureData.startsWith('data:image/png;base64,')) {
      return res.status(400).json({ error: 'invalid_signature' });
    }
    if (signatureData.length > 200_000) {
      return res.status(400).json({ error: 'signature_too_large' });
    }

    // Vérifier que le combattant a terminé tous ses matchs
    const allMatches = (() => {
      const inMemory = ctx.sessionMatches.filter(
        m => (m.poolId || m.pool?.id || `pool-${m.poolNumber || m.number}`) === poolId
      );
      if (inMemory.length > 0) {
        return inMemory.map(m => {
          const upd = ctx.sessionMatchScores.get(m.id);
          return upd ? { ...m, ...upd } : m;
        });
      }
      return ctx.db.getMatchesByPool(poolId);
    })();

    // Signature par la commande signPoolSheet (#2159) : tireur de la poule, matchs terminés,
    // feuille verrouillée une fois signée par tous (#1826) : règles du moteur
    const competitionId = ctx.session?.competitionId;
    if (!competitionId) return res.status(503).json({ error: 'no_session' });
    const run = runRemoteCommand(ctx.db, 'signPoolSheet', {
      competitionId,
      poolId,
      fencerId,
      signatureData,
    });
    if (!run.ok) {
      const refusal = POOL_SIGNATURE_REFUSALS[run.code];
      if (refusal) return res.status(refusal[0]).json({ error: refusal[1] });
      return res.status(500).json({ error: 'signature_save_failed' });
    }

    try {
      if (!ctx.poolSignaturesCache.has(poolId)) {
        ctx.poolSignaturesCache.set(poolId, new Map());
      }
      ctx.poolSignaturesCache.get(poolId)!.set(fencerId, signatureData);

      // Broadcaster la mise à jour avec signatures
      const fencers = ctx.poolFencersCache.get(poolId) ?? ctx.db.getPoolFencers(poolId);
      const signatures = Object.fromEntries(ctx.poolSignaturesCache.get(poolId)!);
      const isComplete = allMatches.every(m => m.status === MatchStatus.FINISHED);
      for (const [aId, arena] of ctx.arenas) {
        if ((arena.currentMatch?.poolId ?? arena.activePoolId) === poolId) {
          ctx.io.to(`pool:${aId}`).emit(`pool:${aId}:update`, {
            poolId,
            fencers,
            matches: allMatches,
            isComplete,
            signatures,
          });
        }
      }

      const mainWin = getSharedMainWindow();
      if (mainWin) {
        const sigs = ctx.poolSignaturesCache.get(poolId)!;
        const poolFencers = ctx.poolFencersCache.get(poolId) ?? ctx.db.getPoolFencers(poolId);
        notifyScreen({
          kind: 'pool_signature_updated',
          competitionId: ctx.session?.competitionId ?? null,
          poolId,
          signedFencerIds: Array.from(sigs.keys()),
          totalFencers: poolFencers.length,
        });
      }

      res.json({ success: true });
    } catch (err) {
      logger.error(LogCategory.NETWORK, '[RemoteScoreServer] Erreur signature:', toError(err));
      res.status(500).json({ error: 'signature_save_failed' });
    }
  });

  // API : données d'une poule par son ID (pour OCR — sans arène)
  ctx.app.get('/api/pools/:poolId/data', (req, res) => {
    if (!ctx.hasAnyValidToken(req.headers.cookie)) {
      return res.status(401).json({ error: 'auth_required' });
    }
    const { poolId } = req.params;
    try {
      const fencers = ctx.poolFencersCache.get(poolId) ?? ctx.db.getPoolFencers(poolId);
      const matches = (() => {
        const inMemory = ctx.sessionMatches
          .filter(m => (m.poolId || m.pool?.id) === poolId)
          .sort((a, b) => (a.number || 0) - (b.number || 0));
        if (inMemory.length > 0) {
          return inMemory.map(m => {
            const upd = ctx.sessionMatchScores.get(m.id);
            return upd ? { ...m, ...upd } : m;
          });
        }
        return ctx.db.getMatchesByPool(poolId);
      })();
      const poolName = (() => {
        if (!ctx.session) return 'Poule';
        const all = ctx.db.getCompetitionPools(ctx.session.competitionId);
        return all.find(p => p.id === poolId)?.name ?? 'Poule';
      })();
      res.json({ poolId, poolName, fencers, matches });
    } catch (err) {
      logger.error(
        LogCategory.NETWORK,
        '[RemoteScoreServer] Erreur /api/pools/:poolId/data:',
        toError(err)
      );
      res.status(500).json({ error: 'internal' });
    }
  });

  // API : reconnaissance OCR d'une image de feuille de poule
  ctx.app.post('/api/ocr/pool-sheet', async (req, res) => {
    if (!ctx.hasAnyValidToken(req.headers.cookie)) {
      return res.status(401).json({ error: 'auth_required' });
    }
    const { cells, n } = req.body as {
      cells: Array<{ row: number; col: number; data: string }>;
      n: number;
    };
    if (!Array.isArray(cells) || typeof n !== 'number' || n < 2 || n > 12) {
      return res.status(400).json({ error: 'invalid_params' });
    }
    if (cells.length > 120) {
      return res.status(400).json({ error: 'too_many_cells' });
    }

    try {
      const Tesseract = await import('tesseract.js');
      const worker = await Tesseract.createWorker('eng', 1, {
        cachePath: path.join(os.tmpdir(), 'bp-tessdata'),
        logger: () => {},
      });
      await worker.setParameters({
        tessedit_char_whitelist: 'VD0123456789',
        tessedit_pageseg_mode: Tesseract.PSM.RAW_LINE,
      });

      const results: Array<{ row: number; col: number; text: string; confidence: number }> = [];
      for (const cell of cells) {
        if (!cell.data || !cell.data.startsWith('data:image/')) continue;
        const base64 = cell.data.replace(/^data:image\/\w+;base64,/, '');
        const buf = Buffer.from(base64, 'base64');
        const { data } = await worker.recognize(buf);
        const raw = data.text.trim().replace(/\s+/g, '').toUpperCase();
        results.push({
          row: cell.row,
          col: cell.col,
          text: raw,
          confidence: Math.round(data.confidence),
        });
      }

      await worker.terminate();
      res.json({ cells: results });
    } catch (err) {
      logger.error(LogCategory.NETWORK, '[RemoteScoreServer] Erreur OCR:', toError(err));
      res.status(500).json({ error: 'ocr_failed', detail: toError(err).message });
    }
  });

  // API : signature numérique d'un combattant pour un match de tableau (élimination directe)
  ctx.app.post('/api/matches/:matchId/fencers/:fencerId/signature', (req, res) => {
    if (!ctx.hasAnyValidToken(req.headers.cookie)) {
      return res.status(401).json({ error: 'auth_required' });
    }
    const { matchId, fencerId } = req.params;
    const { signatureData } = req.body as { signatureData: string };

    if (!signatureData || !signatureData.startsWith('data:image/png;base64,')) {
      return res.status(400).json({ error: 'invalid_signature' });
    }
    if (signatureData.length > 200_000) {
      return res.status(400).json({ error: 'signature_too_large' });
    }

    // Signature par la commande signMatchSheet (#2159)
    const competitionId = ctx.session?.competitionId;
    if (!competitionId) return res.status(503).json({ error: 'no_session' });
    const run = runRemoteCommand(ctx.db, 'signMatchSheet', {
      competitionId,
      matchId,
      fencerId,
      signatureData,
    });
    if (!run.ok) {
      if (run.code === 'match_not_found') return res.status(404).json({ error: 'match_not_found' });
      if (run.code === 'signature_tableau_only') {
        return res.status(400).json({ error: 'signature_tableau_only' });
      }
      return res.status(500).json({ error: 'signature_save_failed' });
    }

    try {
      const mainWin = getSharedMainWindow();
      if (mainWin) {
        notifyScreen({
          kind: 'tableau_signature_updated',
          competitionId: ctx.session?.competitionId ?? null,
          matchId,
          fencerId,
        });
      }

      res.json({ success: true });
    } catch (err) {
      logger.error(
        LogCategory.NETWORK,
        '[RemoteScoreServer] Erreur signature tableau:',
        toError(err)
      );
      res.status(500).json({ error: 'signature_save_failed' });
    }
  });
}
