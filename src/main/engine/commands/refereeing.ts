/**
 * BPM - Escrime - Commandes des arbitres (docs/adr/0014) : réglages d'affectation
 * (fusion côté moteur dans competitions.settings.refereeing), affectation automatique des
 * poules par le moteur unique (shared/domain/referees), affectation à la main.
 * Licensed under GPL-3.0
 */
import { slotOfPools } from '../../../shared/domain/availability/refereeSlots';
import { absenceNote } from './refereeFencing';
import type { Competition, Pool, Referee, RefereeingSettings } from '../../../shared/types';
import { autoAssignReferees } from '../../../shared/domain/referees/refereeAutoAssign';
import { neutralityConflicts } from '../../../shared/domain/referees/refereeMatching';
import {
  composePools,
  type PoolCompositionInput,
} from '../../../shared/domain/pools/poolComposition';
import {
  mergeRefereeing,
  resolveRefereeing,
  type ResolvedRefereeing,
} from '../../../shared/domain/referees/refereeingSettings';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { readSession } from './sessionView';
import {
  assertScoreSupported,
  assertSupported,
  emitSession,
  sessionPools,
  sessionTableau,
  writeSession,
} from './sport';
import {
  composedReferees,
  poolRefereeConflicts,
  refereesAbsent,
  refereesBusyElsewhere,
  withPoolReferees,
  writePoolReferees,
} from './poolReferees';

/**
 * Poules provisoires de la préparation (docs/adr/0053) : composées comme au lancement, avec
 * leurs arbitres prévus ; rien n'est lu des poules lancées.
 */
function draftPools(
  ctx: CommandContext,
  comp: Competition,
  composition: PoolCompositionInput[]
): Pool[] {
  assertScoreSupported(comp);
  const fencers = new Map(ctx.db.getFencersByCompetition(comp.id).map(f => [f.id, f]));
  const composed = composePools(composition, fencers, {
    poolMaxScore: comp.settings?.defaultPoolMaxScore ?? 5,
    round: 1,
    now: new Date(),
  });
  if (!composed.ok) {
    throw new CommandError(
      'invalid_composition',
      `Composition refusée : ${composed.code} (${composed.detail})`
    );
  }
  return composedReferees(ctx, comp, composition, composed.pools).pools;
}

export function setRefereeingSettings(
  ctx: CommandContext,
  competitionId: string,
  patch: RefereeingSettings & { dryRun?: boolean }
): { dryRun: boolean; refereeing: ResolvedRefereeing } {
  const { dryRun, ...change } = patch;
  // Relu en base : jamais d'écriture depuis un état d'écran périmé
  const comp = getCompetitionOrThrow(ctx, competitionId);
  const refereeing = mergeRefereeing(comp.settings?.refereeing, change);
  const out = { dryRun: !!dryRun, refereeing: resolveRefereeing(refereeing) };
  if (dryRun) return out;
  ctx.db.updateCompetition(competitionId, {
    settings: { ...comp.settings, refereeing } as Competition['settings'],
  });
  ctx.emitChange?.({ scope: 'competitions', competitionIds: [competitionId] });
  return out;
}

/**
 * Arbitres des poules : un arbitre principal par poule sans arbitre (ou toutes avec
 * replace), parmi les arbitres pointés, par le moteur d'affectation unique (couplage
 * optimal, neutralité club / nation / ligue selon l'épreuve, docs/adr/0014). Un arbitre
 * peut enchaîner plusieurs poules s'il en manque ; une poule sans arbitre neutre reste
 * sans arbitre et est expliquée (« unassigned »).
 */
export function assignPoolReferees(
  ctx: CommandContext,
  competitionId: string,
  options: {
    replace?: boolean;
    includeUnchecked?: boolean;
    dryRun?: boolean;
    /** Poules provisoires de la préparation : aperçu seulement (docs/adr/0053) */
    composition?: PoolCompositionInput[];
  } = {}
) {
  const comp = getCompetitionOrThrow(ctx, competitionId);
  if (options.composition && !options.dryRun) {
    throw new CommandError(
      'invalid_composition',
      'Poules provisoires : aperçu seulement (dryRun: true) ; les arbitres s’écrivent au lancement (generatePools)'
    );
  }
  let pools: Pool[];
  if (options.composition) {
    pools = draftPools(ctx, comp, options.composition);
  } else {
    assertSupported(comp);
    pools = sessionPools(readSession(ctx, competitionId));
  }
  if (pools.length === 0)
    throw new CommandError('no_pools', 'Aucune poule : generate_pools d’abord');
  const referees = ctx.db.getRefereesByCompetition(competitionId);
  const candidates = options.includeUnchecked
    ? referees.map(r => ({ ...r, status: 'available' as const }))
    : referees.filter(r => r.status !== 'unavailable');
  if (candidates.length === 0) {
    throw new CommandError(
      'no_referees',
      options.includeUnchecked ? 'Aucun arbitre dans l’épreuve' : 'Aucun arbitre pointé'
    );
  }
  const targets = pools.filter(p => options.replace || !p.referees?.length);
  // Charge : poules déjà arbitrées et conservées
  const load = new Map<string, number>();
  for (const p of pools) {
    const id = p.referees?.[0]?.id;
    if (id && !targets.includes(p)) load.set(id, (load.get(id) ?? 0) + 1);
  }
  const rules = resolveRefereeing(comp.settings?.refereeing);
  const result = autoAssignReferees(
    targets.flatMap(p => p.matches.map(m => ({ ...m, poolId: p.id }))),
    targets,
    candidates,
    {
      neutrality: rules.neutrality,
      balance: rules.balance,
      matchesToday: load,
      reuseReferees: true,
      // Occupés ailleurs dans la journée, ou absents sur le créneau (docs/adr/0068, RG-A04)
      busyElsewhere: new Set([
        ...refereesBusyElsewhere(ctx, competitionId),
        ...refereesAbsent(ctx, comp, slotOfPools(targets.map(p => p.matches.length))).keys(),
      ]),
    }
  );
  const refOfPool = (pool: Pool): Referee | undefined =>
    pool.matches.map(m => result.assignments.get(m.id)).find((r): r is Referee => !!r);

  const assignments: Array<{ poolNumber: number; referee: string; refereeId: string }> = [];
  const warnings: string[] = [];
  const matchChanges: Array<{ matchId: string; refereeId: string | null }> = [];
  const nextPools = pools.map(pool => {
    if (!targets.includes(pool)) return pool;
    const found = refOfPool(pool);
    // Poule sans match (rare) : pas de créneau, l'arbitre n'est pas choisi
    if (!found) return pool;
    const ref = referees.find(r => r.id === found.id) ?? found;
    const name = `${ref.firstName} ${ref.lastName}`.trim();
    assignments.push({ poolNumber: pool.number, referee: name, refereeId: ref.id });
    const { pool: next, changes } = withPoolReferees(pool, [ref]);
    matchChanges.push(...changes);
    return next;
  });
  // Poules restées sans arbitre : raisons (neutralité) pour le DT ou l'agent
  const unassigned = result.shortages.flatMap(sh =>
    sh.slots
      .filter(sl => sl.kind === 'pool')
      .map(sl => ({
        poolNumber: sl.number,
        conflicts: sh.conflicts
          .filter(c => c.slot.kind === 'pool' && c.slot.number === sl.number)
          .map(c => ({
            referee: `${c.referee.firstName} ${c.referee.lastName}`.trim(),
            refereeId: c.referee.id,
            reasons: c.reasons,
          })),
      }))
  );
  for (const u of unassigned) {
    warnings.push(
      u.conflicts.length > 0
        ? `Poule ${u.poolNumber} : aucun arbitre neutre (${u.conflicts
            .map(c => `${c.referee} : ${c.reasons.join(', ')}`)
            .join(' ; ')})`
        : `Poule ${u.poolNumber} : aucun arbitre disponible`
    );
  }
  const out = { dryRun: !!options.dryRun, assignments, unassigned, warnings };
  if (options.dryRun || assignments.length === 0) return out;
  ctx.db.transaction(() => {
    for (const pool of nextPools) {
      const a = assignments.find(x => x.poolNumber === pool.number);
      if (a) writePoolReferees(ctx, pool.id, [a.refereeId], []);
    }
    for (const c of matchChanges) ctx.db.updateMatch(c.matchId, { refereeId: c.refereeId });
    writeSession(ctx, competitionId, { pools: nextPools });
  });
  emitSession(ctx, competitionId);
  return out;
}

/** Arbitre de l'épreuve, null pour « sans arbitre » ; refus s'il est inconnu */
function refereeOrNull(ctx: CommandContext, competitionId: string, refereeId: string | null) {
  if (refereeId === null) return null;
  const ref = ctx.db.getRefereesByCompetition(competitionId).find(r => r.id === refereeId);
  if (!ref) throw new CommandError('referee_not_found', `Arbitre ${refereeId} introuvable`);
  return ref;
}

const refereeName = (ref: Referee | null) =>
  ref ? `${ref.firstName} ${ref.lastName}`.trim() : null;

/**
 * Arbitre d'un match choisi à la main (docs/adr/0014 : `assignReferee` sur `matchId`) :
 * match de poule ou du tableau principal, ce match seulement. Tablette (« changer
 * d'arbitre ») et écran passent par ici (#2151). Neutralité signalée sans bloquer.
 */
function assignMatchReferee(
  ctx: CommandContext,
  competitionId: string,
  input: { matchId: string; refereeId: string | null; dryRun?: boolean }
) {
  const comp = getCompetitionOrThrow(ctx, competitionId);
  assertScoreSupported(comp);
  const session = readSession(ctx, competitionId);
  const ref = refereeOrNull(ctx, competitionId, input.refereeId);
  const pools = sessionPools(session);
  const pool = pools.find(p => p.matches.some(m => m.id === input.matchId));
  const tableau = sessionTableau(session);
  const tMatch = pool ? undefined : tableau.find(m => m.id === input.matchId);
  const match = pool?.matches.find(m => m.id === input.matchId) ?? tMatch;
  if (!match) {
    throw new CommandError(
      'match_not_found',
      `Match introuvable : ${input.matchId} (list_matches)`
    );
  }
  const fencers = [match.fencerA, match.fencerB].filter((f): f is NonNullable<typeof f> => !!f);
  const conflicts = ref
    ? neutralityConflicts(
        ref,
        {
          id: match.id,
          clubs: fencers.map(f => f.club),
          nationalities: fencers.map(f => f.nationality),
          regions: fencers.map(f => f.region),
        },
        resolveRefereeing(comp.settings?.refereeing).neutrality
      )
    : [];
  const name = refereeName(ref);
  const absentCause =
    ref && refereesAbsent(ctx, comp, { matches: 1, kind: pool ? 'pool' : 'tableau' }).get(ref.id);
  const out = {
    dryRun: !!input.dryRun,
    poolNumber: pool?.number ?? null,
    matchId: match.id,
    referee: name,
    conflicts,
    warnings: [
      ...(conflicts.length
        ? [`Match ${match.id} : ${name} n’est pas neutre (${conflicts.join(', ')})`]
        : []),
      ...(ref && absentCause
        ? [
            `Match ${match.id} : ${name} est indisponible sur ce créneau (${absenceNote(ctx, competitionId, ref.id, absentCause)})`,
          ]
        : []),
    ],
  };
  if (input.dryRun) return out;
  // Ligne en base : identifiant brut, ou composite pour un match de tableau
  const dbId = [match.id, `${competitionId}-${match.id}`].find(id => ctx.db.getMatch(id));
  const brief = ref ? { id: ref.id, firstName: ref.firstName, lastName: ref.lastName } : null;
  ctx.db.transaction(() => {
    if (dbId) ctx.db.updateMatch(dbId, { refereeId: ref?.id ?? null });
    if (pool) {
      writeSession(ctx, competitionId, {
        pools: pools.map(p =>
          p.id !== pool.id
            ? p
            : {
                ...p,
                matches: p.matches.map(m =>
                  m.id === match.id ? { ...m, referee: ref ?? undefined } : m
                ),
              }
        ),
      });
    } else {
      writeSession(ctx, competitionId, {
        tableauMatches: tableau.map(m =>
          m.id !== match.id
            ? m
            : {
                ...m,
                referee: brief,
                referees: brief ? [brief, ...(m.referees ?? []).slice(1)] : [],
              }
        ),
      });
    }
  });
  emitSession(ctx, competitionId);
  return out;
}

/**
 * Arbitre choisi à la main (docs/adr/0014) : pour un match (`matchId`, voir
 * assignMatchReferee) ou pour une poule (`poolNumber`) : il remplace l'arbitre principal et
 * passe sur les matchs de la poule. La neutralité est contrôlée et signalée sans bloquer :
 * le DT tranche. refereeId null : sans arbitre.
 */
export function assignPoolReferee(
  ctx: CommandContext,
  competitionId: string,
  input: { poolNumber?: number; matchId?: string; refereeId: string | null; dryRun?: boolean }
) {
  if (input.matchId !== undefined) {
    return assignMatchReferee(ctx, competitionId, { ...input, matchId: input.matchId });
  }
  const comp = getCompetitionOrThrow(ctx, competitionId);
  const session = readSession(ctx, competitionId);
  assertSupported(comp);
  const pools = sessionPools(session);
  const pool = pools.find(p => p.number === input.poolNumber);
  if (!pool) throw new CommandError('pool_not_found', `Poule ${input.poolNumber} introuvable`);
  const ref = refereeOrNull(ctx, competitionId, input.refereeId);
  const conflicts = ref
    ? poolRefereeConflicts(ref, pool, resolveRefereeing(comp.settings?.refereeing).neutrality)
    : [];
  const name = refereeName(ref);
  const warnings = conflicts.length
    ? [`Poule ${pool.number} : ${name} n’est pas neutre (${conflicts.join(', ')})`]
    : [];
  const absentCause =
    ref && refereesAbsent(ctx, comp, { matches: pool.matches.length, kind: 'pool' }).get(ref.id);
  if (ref && absentCause)
    warnings.push(
      `Poule ${pool.number} : ${name} est indisponible sur ce créneau (${absenceNote(ctx, competitionId, ref.id, absentCause)})`
    );
  const out = {
    dryRun: !!input.dryRun,
    poolNumber: pool.number,
    matchId: null,
    referee: name,
    conflicts,
    warnings,
  };
  if (input.dryRun) return out;
  const { pool: updated, changes } = withPoolReferees(pool, ref ? [ref] : []);
  const nextPools = pools.map(p => (p.id === pool.id ? updated : p));
  ctx.db.transaction(() => {
    writePoolReferees(ctx, pool.id, ref ? [ref.id] : [], changes);
    writeSession(ctx, competitionId, { pools: nextPools });
  });
  emitSession(ctx, competitionId);
  return out;
}
