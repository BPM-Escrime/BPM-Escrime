/**
 * BPM - Escrime - Commandes des arbitres (docs/adr/0014) : réglages d'affectation
 * (fusion côté moteur dans competitions.settings.refereeing), affectation automatique des
 * poules par le moteur unique (shared/domain/referees), affectation à la main.
 * Licensed under GPL-3.0
 */
import { slotOfPools } from '../../../shared/domain/availability/refereeSlots';
import { absenceNote } from './refereeFencing';
import type { Competition, Pool, Referee, RefereeingSettings } from '../../../shared/types';
import { isSplitPool } from '../../../shared/domain/pools/splitPool';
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
import { slotPatch, tableauSlots } from './groupTableaux';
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
    if (targets.includes(p)) continue;
    // Poule dédoublée : chaque arbitre de piste compte une poule (docs/adr/0074 §5)
    for (const r of p.referees ?? []) load.set(r.id, (load.get(r.id) ?? 0) + 1);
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
  const refOfMatches = (ms: Pool['matches']): Referee | undefined =>
    ms.map(m => result.assignments.get(m.id)).find((r): r is Referee => !!r);
  /**
   * Arbitres trouvés pour une poule : un, ou un par piste d'une poule dédoublée (docs/adr/0074
   * §5), alignés sur les pistes, sans trou ni doublon (une piste sans arbitre arrête la liste)
   */
  const refsOfPool = (pool: Pool): Referee[] => {
    if (!isSplitPool(pool)) {
      const one = refOfMatches(pool.matches);
      return one ? [one] : [];
    }
    const out: Referee[] = [];
    for (const strip of pool.strips!) {
      const r = refOfMatches(pool.matches.filter(m => m.strip === strip));
      if (!r || out.some(o => o.id === r.id)) break;
      out.push(r);
    }
    return out;
  };

  const assignments: Array<{ poolNumber: number; referee: string; refereeId: string }> = [];
  const warnings: string[] = [];
  const matchChanges: Array<{ matchId: string; refereeId: string | null }> = [];
  const written = new Map<string, string[]>();
  const nextPools = pools.map(pool => {
    if (!targets.includes(pool)) return pool;
    const found = refsOfPool(pool);
    // Poule sans match (rare) : pas de créneau, l'arbitre n'est pas choisi
    if (found.length === 0) return pool;
    const refs = found.map(f => referees.find(r => r.id === f.id) ?? f);
    for (const ref of refs) {
      const name = `${ref.firstName} ${ref.lastName}`.trim();
      assignments.push({ poolNumber: pool.number, referee: name, refereeId: ref.id });
    }
    if (isSplitPool(pool) && refs.length < pool.strips!.length)
      warnings.push(
        `Poule ${pool.number} : piste ${pool.strips![refs.length]} sans arbitre (un par piste)`
      );
    written.set(
      pool.id,
      refs.map(r => r.id)
    );
    const { pool: next, changes } = withPoolReferees(pool, refs);
    matchChanges.push(...changes);
    return next;
  });
  // Poules restées sans arbitre : raisons (neutralité) pour le DT ou l'agent
  const unassignedAll = result.shortages.flatMap(sh =>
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
  // Poule dédoublée : un créneau par piste, une seule ligne par poule
  const unassigned = unassignedAll.filter(
    (u, i) => unassignedAll.findIndex(x => x.poolNumber === u.poolNumber) === i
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
      const ids = written.get(pool.id);
      if (ids) writePoolReferees(ctx, pool.id, ids, []);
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

/** Arbitre principal d'un match de tableau remplacé, les autres gardés */
const withReferee = <M extends { referees?: RefereeBrief[] }>(
  m: M,
  brief: RefereeBrief | null
) => ({
  ...m,
  referee: brief,
  referees: brief ? [brief, ...(m.referees ?? []).slice(1)] : [],
});

type RefereeBrief = { id: string; firstName: string; lastName: string };

/**
 * Arbitre d'un match choisi à la main (docs/adr/0014 : `assignReferee` sur `matchId`) :
 * match de poule, du tableau principal ou de la consolante (docs/adr/0078), ce match
 * seulement. Tablette (« changer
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
  // Consolante (docs/adr/0078) : arbitre comme un match du tableau
  const plateSlot =
    pool || tMatch
      ? undefined
      : tableauSlots(comp, session).find(s => !!s.plate?.matches.some(m => m.id === input.matchId));
  const pMatch = plateSlot?.plate?.matches.find(m => m.id === input.matchId);
  const match = pool?.matches.find(m => m.id === input.matchId) ?? tMatch ?? pMatch;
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
    } else if (plateSlot?.plate) {
      const plate = plateSlot.plate;
      writeSession(
        ctx,
        competitionId,
        slotPatch(session, plateSlot, {
          plate: {
            ...plate,
            matches: plate.matches.map(m => (m.id === match.id ? withReferee(m, brief) : m)),
          },
        })
      );
    } else {
      writeSession(ctx, competitionId, {
        tableauMatches: tableau.map(m => (m.id !== match.id ? m : withReferee(m, brief))),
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
  input: {
    poolNumber?: number;
    matchId?: string;
    /** Poule dédoublée (docs/adr/0074 §5) : piste dont on choisit l'arbitre */
    strip?: number;
    refereeId: string | null;
    dryRun?: boolean;
  }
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
  // Poule dédoublée : un arbitre par piste, la piste est exigée (docs/adr/0074 §5)
  const split = isSplitPool(pool);
  const series = split ? pool.strips!.indexOf(input.strip ?? -1) : 0;
  if (split && series < 0)
    throw new CommandError(
      'invalid_input',
      `Poule ${pool.number} dédoublée : préciser la piste (« strip » parmi ${pool.strips!.join(', ')})`
    );
  if (!split && input.strip !== undefined && input.strip !== pool.strip)
    throw new CommandError(
      'invalid_input',
      `Poule ${pool.number} : une seule piste, « strip » réservé aux poules dédoublées`
    );
  const ref = refereeOrNull(ctx, competitionId, input.refereeId);
  const conflicts = ref
    ? poolRefereeConflicts(ref, pool, resolveRefereeing(comp.settings?.refereeing).neutrality)
    : [];
  if (split && ref && pool.referees?.some((r, i) => i !== series && r?.id === ref.id))
    throw new CommandError(
      'invalid_input',
      `Poule ${pool.number} : ${refereeName(ref)} arbitre déjà une autre piste de la poule`
    );
  const name = refereeName(ref);
  const warnings = conflicts.length
    ? [`Poule ${pool.number} : ${name} n’est pas neutre (${conflicts.join(', ')})`]
    : [];
  // Créneau d'une piste : les matchs de sa série (poule dédoublée)
  const slotMatches = split
    ? pool.matches.filter(m => m.strip === pool.strips![series]).length
    : pool.matches.length;
  const absentCause =
    ref && refereesAbsent(ctx, comp, { matches: slotMatches, kind: 'pool' }).get(ref.id);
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
  // Poule dédoublée : l'arbitre de la piste change, les autres restent (liste alignée sur les
  // pistes, sans trou : docs/adr/0074 §5)
  const refs: Referee[] = split ? seriesReferees(pool, series, ref) : ref ? [ref] : [];
  const { pool: updated, changes } = withPoolReferees(pool, refs);
  const nextPools = pools.map(p => (p.id === pool.id ? updated : p));
  ctx.db.transaction(() => {
    writePoolReferees(
      ctx,
      pool.id,
      refs.map(r => r.id),
      changes
    );
    writeSession(ctx, competitionId, { pools: nextPools });
  });
  emitSession(ctx, competitionId);
  return out;
}

/**
 * Arbitres d'une poule dédoublée après le choix de la piste `series` (docs/adr/0074 §5) : liste
 * alignée sur les pistes, sans trou ; choisir la piste i demande celles d'avant, retirer une piste
 * demande que les suivantes soient vides.
 */
function seriesReferees(pool: Pool, series: number, ref: Referee | null): Referee[] {
  const current = [...(pool.referees ?? [])];
  if (ref) {
    if (series > current.length)
      throw new CommandError(
        'invalid_input',
        `Poule ${pool.number} : choisir d’abord l’arbitre de la piste ${pool.strips![current.length]}`
      );
    current[series] = ref;
    return current;
  }
  if (series < current.length - 1)
    throw new CommandError(
      'invalid_input',
      `Poule ${pool.number} : retirer d’abord l’arbitre de la piste ${pool.strips![current.length - 1]}`
    );
  return current.slice(0, Math.min(series, current.length));
}
