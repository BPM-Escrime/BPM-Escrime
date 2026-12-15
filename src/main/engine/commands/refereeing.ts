/**
 * BPM - Escrime - Commandes des arbitres (docs/adr/0014) : réglages d'affectation
 * (fusion côté moteur dans competitions.settings.refereeing), affectation automatique des
 * poules par le moteur unique (shared/domain/referees), affectation à la main.
 * Licensed under GPL-3.0
 */
import { slotOfPools } from '../../../shared/domain/availability/refereeSlots';
import { absenceNote } from './refereeFencing';
import type {
  Competition,
  Pool,
  Referee,
  RefereeAssignment,
  RefereeingSettings,
  RefereeRole,
} from '../../../shared/types';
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
  principalReferees,
  refereesAbsent,
  refereesBusyElsewhere,
  withPoolReferees,
  writePoolReferees,
} from './poolReferees';
import {
  effectiveMatchRoles,
  inheritedMatchRoles,
  isRoleViolation,
  principalOf,
  sameRefereeRoles,
  withRefereeRole,
} from '../../../shared/domain/referees/refereeRoles';
import {
  assertPoolRoles,
  assertRefereeRoles,
  readRoleBook,
  seriesOf,
  tableauTargetId,
  writeMatchRoles,
} from './refereeAssignments';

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
  // Arbitres écrits par poule : principaux trouvés, assistants gardés (docs/adr/0084)
  const book = options.dryRun ? null : readRoleBook(ctx, competitionId);
  const written = new Map<
    string,
    { roles: RefereeAssignment[]; changes: Array<{ matchId: string; refereeId: string | null }> }
  >();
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
    const split = isSplitPool(pool);
    const assistants = (book?.pool(pool.id) ?? []).filter(
      a => a.role === 'A' && !refs.some(r => r.id === a.refereeId)
    );
    const { pool: next, changes } = withPoolReferees(pool, refs);
    written.set(pool.id, {
      roles: [
        ...refs.map((r, i) => ({
          refereeId: r.id,
          role: 'P' as const,
          strip: split ? i : 0,
          position: 0,
        })),
        ...assistants,
      ],
      changes,
    });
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
    for (const [poolId, w] of written)
      writePoolReferees(ctx, competitionId, poolId, w.roles, w.changes);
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

/** Principal d'un match de tableau dans l'état de session : lui seul (docs/adr/0084 §2) */
const withReferee = <M extends { referees?: RefereeBrief[] }>(
  m: M,
  brief: RefereeBrief | null
) => ({
  ...m,
  referee: brief,
  referees: brief ? [brief] : [],
});

/** Liste après un rôle posé ; refus du domaine en erreur du contrat */
function roleApplied(
  list: RefereeAssignment[],
  refereeId: string | null,
  role: RefereeRole,
  strip: number,
  label: string
): RefereeAssignment[] {
  const next = withRefereeRole(list, refereeId, role, strip);
  if (isRoleViolation(next)) throw new CommandError(next.code, `${label} : ${next.message}`);
  return next;
}

type RefereeBrief = { id: string; firstName: string; lastName: string };

/**
 * Arbitre d'un match choisi à la main (docs/adr/0014 : `assignReferee` sur `matchId`) :
 * match de poule, du tableau principal ou de la consolante (docs/adr/0078), ce match
 * seulement. Tablette (« changer d'arbitre ») et écran passent par ici (#2151). Neutralité
 * signalée sans bloquer. Rôle (docs/adr/0084 §5) : P remplace le principal, A ou V ajoute
 * l'arbitre dans ce rôle ou l'y déplace ; match de poule : ni V, ni rôle autre que P en poule
 * dédoublée ; un match de poule sans arbitre propre reprend ceux de sa poule.
 */
function assignMatchReferee(
  ctx: CommandContext,
  competitionId: string,
  input: { matchId: string; refereeId: string | null; role?: RefereeRole; dryRun?: boolean }
) {
  const comp = getCompetitionOrThrow(ctx, competitionId);
  assertScoreSupported(comp);
  const session = readSession(ctx, competitionId);
  const ref = refereeOrNull(ctx, competitionId, input.refereeId);
  const role = input.role ?? 'P';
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
  // Arbitres du match (table, docs/adr/0084) après ce choix, contrôlés par le domaine
  const book = readRoleBook(ctx, competitionId);
  const label = `Match ${match.id}`;
  const poolMatch = pool ? (match as Pool['matches'][number]) : undefined;
  const series = pool && poolMatch ? seriesOf(pool, poolMatch) : null;
  const inherited = pool ? inheritedMatchRoles(book.pool(pool.id), series) : [];
  const target = pool ? match.id : tableauTargetId(competitionId, match.id);
  const current = pool
    ? effectiveMatchRoles(book.match(target), book.pool(pool.id), series)
    : book.match(target);
  // Match de poule, principal retiré : il reprend les arbitres de sa poule
  const cleared = !!pool && !ref && role === 'P';
  let roles = assertRefereeRoles(
    cleared ? [] : roleApplied(current, ref?.id ?? null, role, 0, label),
    pool ? { kind: 'poolMatch', split: series !== null } : { kind: 'tableauMatch' },
    label
  );
  if (pool && sameRefereeRoles(roles, inherited)) roles = [];
  const principal = principalOf(pool && roles.length === 0 ? inherited : roles);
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
    role,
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
  const pRef = principal
    ? ctx.db.getRefereesByCompetition(competitionId).find(r => r.id === principal)
    : undefined;
  const brief = pRef ? { id: pRef.id, firstName: pRef.firstName, lastName: pRef.lastName } : null;
  ctx.db.transaction(() => {
    // Table et principal en base (matches.referee_id, identifiant brut ou composite)
    writeMatchRoles(ctx, competitionId, target, roles, principal);
    if (pool) {
      writeSession(ctx, competitionId, {
        pools: pools.map(p =>
          p.id !== pool.id
            ? p
            : {
                ...p,
                matches: p.matches.map(m =>
                  m.id === match.id ? { ...m, referee: pRef ?? undefined } : m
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
 * assignMatchReferee) ou pour une poule (`poolNumber`). Rôle (docs/adr/0084 §5) : P (défaut)
 * remplace le principal, qui passe sur les matchs de la poule ; A ajoute un assistant ou y
 * déplace l'arbitre ; une poule n'a jamais de V ; poule dédoublée : `strip` désigne la piste,
 * principal seulement. La neutralité est contrôlée et signalée sans bloquer : le DT tranche.
 * refereeId null : retire le principal (ou les assistants avec le rôle A).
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
    role?: RefereeRole;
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
  const role = input.role ?? 'P';
  // Poule dédoublée : un arbitre par piste, la piste est exigée (docs/adr/0074 §5)
  const split = isSplitPool(pool);
  const series = split ? pool.strips!.indexOf(input.strip ?? -1) : 0;
  if (split && role !== 'P')
    throw new CommandError(
      'invalid_input',
      `Poule ${pool.number} dédoublée : un principal par piste, ni assistant ni vidéo (docs/adr/0074 §5)`
    );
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
  const label = `Poule ${pool.number}`;
  const current = readRoleBook(ctx, competitionId).pool(pool.id);
  const roles = assertPoolRoles(
    roleApplied(current, ref?.id ?? null, role, series, label),
    pool,
    label
  );
  const conflicts = ref
    ? poolRefereeConflicts(ref, pool, resolveRefereeing(comp.settings?.refereeing).neutrality)
    : [];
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
    role,
    conflicts,
    warnings,
  };
  if (input.dryRun) return out;
  // État de session : les principaux, alignés sur les pistes (docs/adr/0074 §5, 0084 §2)
  const index = new Map(ctx.db.getRefereesByCompetition(competitionId).map(r => [r.id, r]));
  const { pool: updated, changes } = withPoolReferees(pool, principalReferees(roles, index));
  const nextPools = pools.map(p => (p.id === pool.id ? updated : p));
  ctx.db.transaction(() => {
    writePoolReferees(ctx, competitionId, pool.id, roles, changes);
    writeSession(ctx, competitionId, { pools: nextPools });
  });
  emitSession(ctx, competitionId);
  return out;
}
