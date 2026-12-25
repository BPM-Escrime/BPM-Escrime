/**
 * BPM - Escrime - Démarrage d’une session de saisie distante (#1240)
 * Extrait de RemoteScoreServer : l'état reste dans le serveur, exposé par accesseurs (contexte).
 * Licensed under GPL-3.0
 */
import { RemoteSession, ArenaMatch } from '../../shared/types/remote';
import type { Fencer } from '../../shared/types';
import { remoteCustomScoring } from '../../shared/domain/formula/customFormulaSettings';
import type { RendererMatch, SessionMatch } from './types';
import type { RemoteScoreServer } from '../remoteScoreServer';
import { logger, LogCategory } from '../../shared/services/logger';
import { nextFreeStrip } from '../../shared/domain/planning/stripPlan';
import { stripsFromMatches } from '../../shared/domain/pools/splitPool';
import { nextSeriesBout, seriesBouts } from '../../shared/domain/pools/splitPoolQueue';
import { toSeriesArenaMatch } from './splitPoolArenas';

type S = RemoteScoreServer;

/** État et services du serveur utilisés par ce module (accesseurs : valeurs toujours à jour). */
export interface SessionStartContext {
  readonly applyCompetitionSettings: S['applyCompetitionSettings'];
  readonly arenaMatchQueue: S['arenaMatchQueue'];
  readonly arenaNextMatchIndex: S['arenaNextMatchIndex'];
  readonly arenas: S['arenas'];
  readonly assignMatchToArena: S['assignMatchToArena'];
  readonly db: S['db'];
  readonly loadSessionReferees: S['loadSessionReferees'];
  readonly notifyKioskData: S['notifyKioskData'];
  readonly poolFencersCache: S['poolFencersCache'];
  readonly poolSignaturesCache: S['poolSignaturesCache'];
  readonly resolvePoolMatchReferees: S['resolvePoolMatchReferees'];
  session: S['session'];
  sessionBlackCardEnabled: S['sessionBlackCardEnabled'];
  sessionCardAnnounce: S['sessionCardAnnounce'];
  sessionCardCorrection: S['sessionCardCorrection'];
  sessionMultiAccess: S['sessionMultiAccess'];
  sessionCustomScoring: S['sessionCustomScoring'];
  sessionKioskViews: S['sessionKioskViews'];
  readonly sessionMatchScores: S['sessionMatchScores'];
  sessionMatches: S['sessionMatches'];
  sessionPoolArenas: S['sessionPoolArenas'];
  sessionRefereeFeatureEnabled: S['sessionRefereeFeatureEnabled'];
  sessionShowPhotos: S['sessionShowPhotos'];
  sessionWeapon: S['sessionWeapon'];
  readonly setArenaCount: S['setArenaCount'];
  readonly stripPlan: S['stripPlan'];
}

export async function startSession(
  ctx: SessionStartContext,
  competitionId: string,
  strips: number,
  matchesFromRenderer?: RendererMatch[],
  showPhotos?: boolean,
  kioskViews?: { poules: boolean; classement: boolean; direct: boolean; suivants: boolean },
  cardAnnounce?: boolean
): Promise<RemoteSession> {
  if (ctx.session) throw new Error('Session déjà active');

  const competition = ctx.db.getCompetition(competitionId);
  if (!competition) throw new Error('Compétition non trouvée');

  // Stocker le réglage d'affichage des photos
  ctx.sessionShowPhotos = showPhotos ?? false;

  // Stocker le réglage d'annonce de carton
  ctx.sessionCardAnnounce = cardAnnounce ?? false;
  ctx.sessionCardCorrection = false;

  // Un appareil par piste par défaut (ADR-0101) : l'écran renvoie son réglage après le démarrage
  ctx.sessionMultiAccess = false;

  // Stocker l'activation de la gestion des arbitres
  ctx.sessionRefereeFeatureEnabled = competition.settings?.refereeFeatureEnabled ?? false;

  // Carton noir : désactivé par défaut, activable dans les propriétés de la compétition
  ctx.sessionBlackCardEnabled = competition.settings?.blackCardEnabled === true;

  // Stocker les vues kiosk activées
  ctx.sessionKioskViews = {
    tableau: true,
    ...(kioskViews ?? {
      poules: true,
      classement: true,
      direct: true,
      suivants: true,
    }),
  };

  // Stocker le type d'arme pour l'arrêt automatique à 15 points en Laser Sabre
  ctx.sessionWeapon = competition.weapon || null;
  // Armes modernes en barème standard : vue olympique, sans barème personnalisé (#1936)
  ctx.sessionCustomScoring = remoteCustomScoring(competition.weapon, competition.settings);
  ctx.applyCompetitionSettings(competition);
  logger.info(
    LogCategory.NETWORK,
    `[RemoteScoreServer] Type d'arme de la compétition: ${ctx.sessionWeapon}`
  );

  // Auto-detect number of strips from pool count if not specified or too small.
  // Ne pas ajuster pour une session DE pure (uniquement des matchs tableau) car le nombre de
  // poules de la phase précédente ne doit pas gonfler le nombre d'arènes d'élimination.
  const poolCount = ctx.db.getPoolCount(competitionId);
  const isDeOnlySession =
    matchesFromRenderer &&
    matchesFromRenderer.length > 0 &&
    matchesFromRenderer.every(m => m.isTableau || m.__poolFencers);
  if (!isDeOnlySession && strips <= 0) {
    const actualStrips = poolCount > 0 ? poolCount : 1;
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Strips invalide (${strips}), ajustement automatique: ${actualStrips} (basé sur ${poolCount} poules)`
    );
    strips = actualStrips;
  }

  // Pistes assignées aux poules (pool.strip) : poolId → n° de piste.
  // Le nombre d'arènes est étendu si une poule vise une piste au-delà du nombre configuré.
  const poolStripMap = new Map<string, number>();
  for (const m of matchesFromRenderer ?? []) {
    const s = Number(m.__poolFencers ? m.strip : NaN);
    if (m.poolId && Number.isInteger(s) && s > 0 && s <= 20) poolStripMap.set(m.poolId, s);
  }
  // Poule dédoublée (docs/adr/0074 §8) : ses pistes se déduisent de celles de ses matchs
  const splitStrips = splitStripsByPool(matchesFromRenderer ?? []);
  const maxPoolStrip = Math.max(0, ...poolStripMap.values(), ...[...splitStrips.values()].flat());
  if (maxPoolStrip > strips) {
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Nombre d'arènes étendu de ${strips} à ${maxPoolStrip} (piste assignée à une poule)`
    );
    strips = maxPoolStrip;
  }

  // Configurer le nombre d'arènes
  ctx.setArenaCount(strips);

  // Réinitialiser les caches pour éviter toute pollution d'une session précédente
  ctx.poolFencersCache.clear();
  ctx.poolSignaturesCache.clear();

  // Utiliser les matches passés depuis le renderer si disponibles, sinon chercher dans la DB
  let allMatches: SessionMatch[];
  const poolNumberMap = new Map<string, number>();
  if (matchesFromRenderer && matchesFromRenderer.length > 0) {
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] ${matchesFromRenderer.length} matchs reçus du renderer`
    );

    // Extraire les marqueurs d'ordre des tireurs injectés par le renderer (__poolFencers)
    // Nécessaire car l'ordre FIE (ex: 4 tireurs: [1,4],[2,3],...) ne permet pas de reconstruire
    // l'ordre correct par simple extraction des paires de matchs.
    const fencerOrderMap = new Map<string, Fencer[]>();
    const realMatches: SessionMatch[] = [];
    for (const m of matchesFromRenderer) {
      if (m.__poolFencers && m.poolId) {
        fencerOrderMap.set(m.poolId, m.fencers ?? []);
        if (m.poolNumber != null) poolNumberMap.set(m.poolId, m.poolNumber);
      } else if (!m.__poolFencers) {
        realMatches.push(m as SessionMatch);
      }
    }
    // Numéro de poule sur chaque match : l'overlay affiche « Poule N » (#2846)
    for (const m of realMatches) {
      const n = m.poolId ? poolNumberMap.get(m.poolId) : undefined;
      if (n != null && m.poolNumber == null) m.poolNumber = n;
    }
    // Pré-remplir le cache uniquement si la liste de tireurs est non vide
    for (const [poolId, fencers] of fencerOrderMap) {
      if (fencers && fencers.length > 0) {
        ctx.poolFencersCache.set(poolId, fencers);
        logger.info(
          LogCategory.NETWORK,
          `[RemoteScoreServer] Cache tireurs pre-rempli pour pool ${poolId}: ${fencers.length} tireurs`
        );
      } else {
        logger.warn(
          LogCategory.NETWORK,
          `[RemoteScoreServer] Marqueur __poolFencers vide pour pool ${poolId}, fallback DB`
        );
      }
    }

    allMatches = realMatches.filter(
      m =>
        m.isTableau
          ? (!m.status || m.status === 'not_started' || m.status === 'in_progress') &&
            m.fencerA &&
            m.fencerB
          : true // Tous les matchs de poule, y compris finished (nécessaires pour la grille)
    );
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] ${allMatches.length} matchs après filtrage`
    );
  } else {
    // Récupérer les matchs en attente depuis la DB
    logger.info(
      LogCategory.NETWORK,
      '[RemoteScoreServer] Pas de matches reçus, recherche dans la DB...'
    );
    const pendingMatches = ctx.db.getPendingMatches(competitionId);
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] ${pendingMatches.length} matchs en attente trouvés pour la compétition ${competitionId}`
    );

    // Si pas de matchs trouvés via getPendingMatches (phases), essayer de récupérer via pool_fencers
    allMatches = pendingMatches;
    if (pendingMatches.length === 0) {
      logger.info(
        LogCategory.NETWORK,
        '[RemoteScoreServer] Tentative de récupération des matchs via pool_fencers...'
      );
      allMatches = ctx.db.getAllPendingMatchesFromPools(competitionId);
      logger.info(
        LogCategory.NETWORK,
        `[RemoteScoreServer] ${allMatches.length} matchs trouvés via fallback`
      );
    }
  }

  // Stocker les matches pour pouvoir les utiliser pour charger le match suivant
  ctx.sessionMatches = allMatches;
  logger.info(
    LogCategory.NETWORK,
    `[RemoteScoreServer] ${ctx.sessionMatches.length} matches stockés en mémoire`
  );

  // Grouper les matches par pool
  const matchesByPool = new Map<string, SessionMatch[]>();
  for (const match of allMatches) {
    if (match.isTableau) continue; // Les matchs DE sont traités séparément plus bas
    const poolId = match.poolId || match.pool?.id || `pool-${match.poolNumber || match.number}`;
    if (!matchesByPool.has(poolId)) {
      matchesByPool.set(poolId, []);
    }
    matchesByPool.get(poolId)!.push(match);
  }
  logger.info(
    LogCategory.NETWORK,
    `[RemoteScoreServer] ${matchesByPool.size} pools trouvées:`,
    Array.from(matchesByPool.keys())
  );

  // Construire le cache des tireurs par pool depuis la DB (ordre par position)
  // Note: les pools déjà remplis via les marqueurs __poolFencers du renderer sont conservés.
  ctx.sessionMatchScores.clear();
  for (const [poolId, poolMatches] of matchesByPool) {
    // Déjà rempli par les marqueurs du renderer → ordre correct garanti
    if (ctx.poolFencersCache.has(poolId)) continue;
    const dbFencers = ctx.db.getPoolFencers(poolId);
    if (dbFencers.length > 0) {
      ctx.poolFencersCache.set(poolId, dbFencers);
    } else {
      // Fallback si poolId synthétique (pool-N) sans correspondance DB.
      // Trier par number avant d'extraire pour reconstruire l'ordre naturel du pool :
      // la première apparition de chaque tireur dans l'ordre des matchs FIE correspond
      // à sa position dans la poule (match 1 : pos1 vs pos4, match 2 : pos2 vs pos3…).
      const sortedMatches = [...poolMatches].sort(
        (a: SessionMatch, b: SessionMatch) => (a.number || 0) - (b.number || 0)
      );
      const fencerMap = new Map<string, Fencer>();
      for (const match of sortedMatches) {
        if (match.fencerA?.id) fencerMap.set(match.fencerA.id, match.fencerA);
        if (match.fencerB?.id) fencerMap.set(match.fencerB.id, match.fencerB);
      }
      ctx.poolFencersCache.set(poolId, Array.from(fencerMap.values()));
    }
  }

  // Assigner les matchs aux arènes par pool (Pool 1 -> Arena 1, Pool 2 -> Arena 2, etc.)
  logger.info(
    LogCategory.NETWORK,
    `[RemoteScoreServer] Assignation des matches par pool aux ${strips} arènes`
  );

  // Trier les poules par numéro pour garantir Poule 1 → Arène 1, Poule 2 → Arène 2, etc.
  // poolNumberMap est peuplé par les marqueurs __poolFencers du renderer ;
  // le fallback extrait les chiffres du poolId (ex: "pool-0" → 0, "pool-1" → 1).
  const sortedPoolEntries = Array.from(matchesByPool.entries()).sort((a, b) => {
    const numA = poolNumberMap.get(a[0]) ?? parseInt(a[0].replace(/\D/g, '') || '999', 10);
    const numB = poolNumberMap.get(b[0]) ?? parseInt(b[0].replace(/\D/g, '') || '999', 10);
    return numA - numB;
  });

  // Piste cible par poule : pool.strip si défini, sinon première piste libre (ordre des poules)
  const poolArenaMap = new Map<string, number>();
  const usedStrips = new Set([...poolStripMap.values(), ...[...splitStrips.values()].flat()]);
  for (const [poolId] of sortedPoolEntries) {
    const split = splitStrips.get(poolId);
    if (split) {
      poolArenaMap.set(poolId, split[0]);
      continue;
    }
    const assigned = poolStripMap.get(poolId);
    if (assigned) {
      poolArenaMap.set(poolId, assigned);
      continue;
    }
    // Dans l'intervalle de l'épreuve seulement : sinon la poule attend une piste (#1878)
    const free = nextFreeStrip(ctx.stripPlan, usedStrips, strips);
    if (free === null) continue;
    poolArenaMap.set(poolId, free);
    usedStrips.add(free);
  }

  ctx.sessionPoolArenas = poolArenaMap;

  for (const [poolId, poolMatches] of sortedPoolEntries) {
    const split = splitStrips.get(poolId);
    if (split) {
      startSplitPool(ctx, poolId, poolMatches, split);
      continue;
    }
    const arenaNumber = poolArenaMap.get(poolId);
    if (!arenaNumber) continue;

    const arenaId = `arena${arenaNumber}`;

    // Premier match non terminé et non en cours (évite le curseur orange au démarrage)
    const firstMatch = poolMatches.find(m => m.status !== 'finished' && m.status !== 'in_progress');

    if (!firstMatch) {
      // Tous les matchs sont terminés ou en cours : lier la pool à l'arène sans assigner de match
      const anyMatch = poolMatches[0];
      const arena = ctx.arenas.get(arenaId);
      if (anyMatch && arena && !arena.currentMatch) {
        arena.activePoolId = poolId;
        ctx.arenaNextMatchIndex.set(arenaId, poolMatches.length);
      }
      continue;
    }

    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Pool ${poolId} -> Arène ${arenaId}, ${poolMatches.length} matches`
    );

    const arenaMatch: ArenaMatch = {
      id: firstMatch.id,
      poolId: poolId,
      fencerA: firstMatch.fencerA!,
      fencerB: firstMatch.fencerB!,
      scoreA: (typeof firstMatch.scoreA === 'object' && firstMatch.scoreA?.value) || 0,
      scoreB: (typeof firstMatch.scoreB === 'object' && firstMatch.scoreB?.value) || 0,
      status: 'not_started',
      startTime: null,
      endTime: null,
    };

    if (ctx.arenas.get(arenaId)?.currentMatch) {
      // Piste déjà occupée par une autre poule → cette poule enchaîne ensuite (file)
      const queue = ctx.arenaMatchQueue.get(arenaId) || [];
      ctx.arenaMatchQueue.set(arenaId, [...queue, arenaMatch]);
      logger.info(
        LogCategory.NETWORK,
        `[RemoteScoreServer] Pool ${poolId} mise en file sur l'arène ${arenaId} (piste partagée)`
      );
      continue;
    }

    ctx.assignMatchToArena(arenaId, arenaMatch);

    // Index du prochain match = position de firstMatch + 1 dans la liste originale
    const firstMatchIndex = poolMatches.findIndex(m => m.id === firstMatch.id);
    ctx.arenaNextMatchIndex.set(arenaId, firstMatchIndex + 1);

    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Match ${firstMatch.id} (Pool ${poolId}) assigné à l'arène ${arenaId}`
    );
  }

  // Distribuer les matchs d'élimination directe (sans poolId) dans les files par arène
  // Tri décroissant : 8ès en premier, finale en dernier → pistes chargées dans l'ordre logique
  const deMatches = allMatches
    .filter(m => !m.poolId && (m.round !== undefined || m.isTableau) && m.fencerA && m.fencerB)
    .sort((a: SessionMatch, b: SessionMatch) => (b.round || 0) - (a.round || 0));

  if (deMatches.length > 0) {
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] ${deMatches.length} matchs DE à distribuer sur ${strips} arènes`
    );
    const queuesByArena = new Map<string, ArenaMatch[]>();
    for (let i = 1; i <= strips; i++) queuesByArena.set(`arena${i}`, []);

    for (const match of deMatches) {
      if (!match.arena) continue; // pas de piste assignée → ne pas distribuer
      const targetArenaId = `arena${match.arena}`;
      if (!queuesByArena.has(targetArenaId)) continue; // hors plage → ignorer
      queuesByArena.get(targetArenaId)!.push({
        id: match.id,
        fencerA: match.fencerA!,
        fencerB: match.fencerB!,
        scoreA: 0,
        scoreB: 0,
        status: 'not_started',
        startTime: null,
        endTime: null,
        isTableau: true,
      });
    }

    for (const [arenaId, queue] of queuesByArena) {
      const arena = ctx.arenas.get(arenaId);
      if (!arena) continue;
      const firstPlayable = !arena.currentMatch && queue.length > 0 ? queue[0] : undefined;
      if (firstPlayable) {
        // Arène libre → charger le premier match non bloqué directement
        ctx.assignMatchToArena(arenaId, firstPlayable);
        ctx.arenaMatchQueue.set(
          arenaId,
          queue.filter(m => m.id !== firstPlayable.id)
        );
        logger.info(
          LogCategory.NETWORK,
          `[RemoteScoreServer] Match DE ${firstPlayable.id} chargé sur arène ${arenaId}, ${queue.length - 1} en file`
        );
      } else {
        // Arène occupée ou tous les matchs bloqués → tout en file
        const existing = ctx.arenaMatchQueue.get(arenaId) || [];
        ctx.arenaMatchQueue.set(arenaId, [...existing, ...queue]);
        logger.info(
          LogCategory.NETWORK,
          `[RemoteScoreServer] ${queue.length} matchs DE mis en file sur arène ${arenaId}`
        );
      }
    }
  }

  // Créer la session - utiliser allMatches au lieu de pendingMatches
  const assignedMatchCount = Math.min(allMatches.length, strips);
  const sessionReferees = ctx.loadSessionReferees(competitionId);
  ctx.notifyKioskData();
  ctx.session = {
    competitionId,
    strips: Array.from({ length: strips }, (_, i) => ({
      number: i + 1,
      status: i < assignedMatchCount ? 'occupied' : 'available',
    })),
    referees: sessionReferees,
    activeMatches: [],
    isRunning: true,
    startTime: new Date(),
  };

  logger.info(
    LogCategory.NETWORK,
    `[RemoteScoreServer] Session créée avec ${assignedMatchCount} matchs assignés`
  );

  seriesRefereesAtStart(ctx);
  restoreArenaStates(ctx, competitionId);

  return ctx.session;
}

/**
 * Reprise de l'état des arènes (#1829) : `persistArenaState` sauvegarde chaque arène ; au
 * redémarrage, une arène qui était en cours reprend son match et son score, tant que ce match
 * n'est pas terminé en base. La file DE sauvegardée est rétablie. Le match repris remplace
 * l'affectation faite par défaut : le match écarté reste « à jouer » et reste sélectionnable.
 */
function restoreArenaStates(ctx: SessionStartContext, competitionId: string): void {
  for (const arenaId of ctx.arenas.keys()) {
    const saved = ctx.db.getArenaState(arenaId);
    if (!saved || saved.competitionId !== competitionId || saved.status !== 'in_progress') continue;
    const match = saved.currentMatch as ArenaMatch | null;
    if (!match?.id || !match.fencerA || !match.fencerB) continue;
    const dbMatch = ctx.db.getMatch(match.id) as { status?: string } | null | undefined;
    if (dbMatch?.status === 'finished') continue;

    const arena = ctx.arenas.get(arenaId);
    if (!arena) continue;
    arena.currentMatch = { ...match, status: 'in_progress' };
    arena.status = 'in_progress';
    if (Array.isArray(saved.matchQueue) && saved.matchQueue.length > 0) {
      ctx.arenaMatchQueue.set(arenaId, saved.matchQueue as ArenaMatch[]);
    }
    logger.info(
      LogCategory.NETWORK,
      `[RemoteScoreServer] Arène ${arenaId} reprise : match ${match.id} en cours (${match.scoreA}-${match.scoreB})`
    );
  }
}

/** Champs et méthodes du serveur exposés à ce contexte via liveContext (#1896) */
export const SESSION_START_CONTEXT_KEYS = {
  state: [
    'arenaMatchQueue',
    'arenaNextMatchIndex',
    'arenas',
    'db',
    'poolFencersCache',
    'poolSignaturesCache',
    'session',
    'sessionBlackCardEnabled',
    'sessionCardAnnounce',
    'sessionCardCorrection',
    'sessionMultiAccess',
    'sessionCustomScoring',
    'sessionKioskViews',
    'sessionMatchScores',
    'sessionMatches',
    'sessionPoolArenas',
    'sessionRefereeFeatureEnabled',
    'sessionShowPhotos',
    'sessionWeapon',
    'stripPlan',
  ],
  methods: [
    'applyCompetitionSettings',
    'assignMatchToArena',
    'loadSessionReferees',
    'notifyKioskData',
    'resolvePoolMatchReferees',
    'setArenaCount',
  ],
} as const;

/** Pistes des poules dédoublées (≥ 2 pistes distinctes sur leurs matchs), par poule */
function splitStripsByPool(matches: RendererMatch[]): Map<string, number[]> {
  const byPool = new Map<string, RendererMatch[]>();
  for (const m of matches) {
    if (m.__poolFencers || m.isTableau || !m.poolId) continue;
    byPool.set(m.poolId, [...(byPool.get(m.poolId) ?? []), m]);
  }
  const out = new Map<string, number[]>();
  for (const [poolId, list] of byPool) {
    const strips = stripsFromMatches(list).filter(s => Number.isInteger(s) && s <= 20);
    if (strips.length > 1) out.set(poolId, strips);
  }
  return out;
}

/**
 * Poule dédoublée au démarrage (docs/adr/0074 §8) : chaque arène de ses pistes reçoit le premier
 * match de sa série dont aucun tireur n'est déjà sur une autre arène de la poule.
 */
function startSplitPool(
  ctx: SessionStartContext,
  poolId: string,
  poolMatches: SessionMatch[],
  strips: number[]
): void {
  const onStrip = new Set<string>();
  for (const strip of strips) {
    const arenaId = `arena${strip}`;
    const arena = ctx.arenas.get(arenaId);
    if (!arena) continue;
    const next = nextSeriesBout(
      seriesBouts(poolMatches, m => m.strip === strip),
      m => m.status !== 'finished' && m.status !== 'in_progress',
      onStrip
    );
    arena.activePoolId = poolId;
    if (next.kind !== 'match') {
      if (next.kind === 'waiting') arena.waiting = true;
      continue;
    }
    const m = next.match;
    const am = toSeriesArenaMatch(m, poolId, ctx.resolvePoolMatchReferees(m));
    if (arena.currentMatch) {
      ctx.arenaMatchQueue.set(arenaId, [...(ctx.arenaMatchQueue.get(arenaId) || []), am]);
      continue;
    }
    if (m.fencerA) onStrip.add(m.fencerA.id);
    if (m.fencerB) onStrip.add(m.fencerB.id);
    ctx.assignMatchToArena(arenaId, am);
  }
}

/**
 * Poule dédoublée (docs/adr/0074 §5, §8) : arbitre de la série du premier match de chaque arène,
 * résolu une fois la séance créée (arbitres de la séance connus).
 */
function seriesRefereesAtStart(ctx: SessionStartContext): void {
  for (const arena of ctx.arenas.values()) {
    const m = arena.currentMatch;
    if (!m?.poolId || m.strip === undefined || m.referee) continue;
    const sm = ctx.sessionMatches.find(s => s.id === m.id);
    const referee = ctx.resolvePoolMatchReferees({
      id: m.id,
      poolId: m.poolId,
      strip: m.strip,
      refereeId: sm?.refereeId,
      referee: sm?.referee,
    });
    if (referee) ctx.assignMatchToArena(arena.id, { ...m, referee });
  }
}
