/**
 * BPM - Escrime - Arbitres d'une poule : neutralité et écriture, communes à l'affectation à la
 * main (`assignReferee`, poule), à l'affectation automatique (`assignReferees`) et au lancement
 * des poules avec arbitres prévus (`generatePools`, composition, docs/adr/0053).
 * Licensed under GPL-3.0
 */
import type { Competition, Pool, Referee, RefereeAssignment } from '../../../shared/types';
import type { NeutralityCriterion } from '../../../shared/domain/referees/refereeMatching';
import { neutralityConflicts } from '../../../shared/domain/referees/refereeMatching';
import { propagatePoolReferee } from '../../../shared/utils/refereeStats';
import { isSplitPool, propagateSeriesReferees } from '../../../shared/domain/pools/splitPool';
import type { PoolCompositionInput } from '../../../shared/domain/pools/poolComposition';
import { resolveRefereeing } from '../../../shared/domain/referees/refereeingSettings';
import { busyElsewhere } from '../../../shared/utils/eventDay';
import { durationSources } from '../../../shared/domain/durations/matchDurations';
import {
  absenceCausesForSlot,
  type AbsenceCause,
  type RefereeSlot,
} from '../../../shared/domain/availability/refereeSlots';
import {
  principalIds,
  rolesFromInput,
  rolesFromRefereeIds,
} from '../../../shared/domain/referees/refereeRoles';
import { CommandError, type CommandContext } from './context';
import { refereeAbsencesWithFencing } from './refereeFencing';
import { assertPoolRoles, writeMatchRoles, writePoolRoles } from './refereeAssignments';

type Neutrality = Parameters<typeof neutralityConflicts>[2];

/** Raison d'avertir sur un arbitre prévu (docs/adr/0053, amendement) */
export type PoolRefereeConflictReason = NeutralityCriterion | 'busy_elsewhere';

/** Arbitres de l'épreuve occupés sur une autre épreuve de la même journée (#1714, ADR-0014) */
export function refereesBusyElsewhere(ctx: CommandContext, competitionId: string): Set<string> {
  const repo = ctx.db.eventDays;
  const dayId = repo?.getCompetitionDayId(competitionId);
  if (!dayId) return new Set();
  return new Set(
    Object.keys(
      busyElsewhere(repo.getAssignments(dayId), competitionId, repo.getLinks({ competitionId }))
    )
  );
}

/**
 * Arbitres de l'épreuve indisponibles sur le créneau [maintenant, fin estimée[ (RG-A04, dure ;
 * docs/adr/0068) : pas encore arrivés, partis avant la fin, en pause, en train de tirer (poule et
 * 20 min avant, docs/adr/0071 §4). Durée du créneau : matchs ×
 * durée unitaire de la phase (durées de référence du poste, #1965). Clé : arbitre de l'épreuve ;
 * valeur : cause (présence, ou poule où il tire), pour le motif de l'avertissement.
 */
export function refereesAbsent(
  ctx: CommandContext,
  comp: Competition,
  slot: RefereeSlot,
  now: number = Date.now()
): Map<string, AbsenceCause> {
  // Fenêtres de la journée et créneaux de poule des arbitres qui tirent (docs/adr/0071 §4)
  const windows = refereeAbsencesWithFencing(ctx, comp.id, now);
  if (Object.keys(windows).length === 0) return new Map();
  let durations;
  try {
    durations = durationSources(ctx.db.settings.getSetting('matchDurations'));
  } catch {
    durations = undefined;
  }
  return absenceCausesForSlot(
    windows,
    {
      id: comp.id,
      weapon: comp.weapon,
      gender: comp.gender,
      category: comp.category,
      poolMaxScore: comp.settings?.defaultPoolMaxScore,
      tableauMaxScore: comp.settings?.defaultTableMaxScore,
    },
    slot,
    now,
    durations
  );
}

/** Critères de neutralité qu'un arbitre ne respecte pas sur une poule (seule fonction : ADR-0014) */
export function poolRefereeConflicts(
  ref: Referee,
  pool: Pick<Pool, 'id' | 'fencers'>,
  neutrality: Neutrality
): NeutralityCriterion[] {
  return neutralityConflicts(
    ref,
    {
      id: pool.id,
      clubs: pool.fencers.map(f => f.club),
      nationalities: pool.fencers.map(f => f.nationality),
      regions: pool.fencers.map(f => f.region),
    },
    neutrality
  );
}

/**
 * Poule avec ses arbitres (principal d'abord) ; le principal passe sur les matchs qui avaient
 * l'ancien principal ou aucun arbitre. Poule dédoublée (docs/adr/0074 §5) : un arbitre par piste,
 * chacun sur les matchs de sa série. `changes` : matchs à réécrire en base.
 */
export function withPoolReferees(pool: Pool, referees: Referee[]) {
  if (isSplitPool(pool)) {
    const { matches, changes } = propagateSeriesReferees(
      pool.matches,
      pool.strips!,
      pool.referees ?? [],
      referees
    );
    return { pool: { ...pool, referees, matches }, changes };
  }
  const { matches, changes } = propagatePoolReferee(
    pool.matches,
    pool.referees?.[0]?.id,
    referees[0]
  );
  return { pool: { ...pool, referees, matches }, changes };
}

/**
 * Écriture en base des arbitres d'une poule (table referee_assignments, docs/adr/0084) et de ses
 * matchs, dans la transaction appelante : les matchs dont le principal a suivi celui de la poule
 * (`changes`) n'ont plus d'arbitre propre, ils reprennent ceux de leur poule.
 */
export function writePoolReferees(
  ctx: CommandContext,
  competitionId: string,
  poolId: string,
  roles: readonly RefereeAssignment[],
  changes: Array<{ matchId: string; refereeId: string | null }>
): void {
  writePoolRoles(ctx, competitionId, poolId, roles);
  for (const c of changes) writeMatchRoles(ctx, competitionId, c.matchId, [], c.refereeId);
}

/** Principaux d'une liste, arbitres de l'épreuve (projection de l'état de session) */
export const principalReferees = (
  roles: readonly RefereeAssignment[],
  referees: ReadonlyMap<string, Referee>
): Referee[] => principalIds(roles).flatMap(id => referees.get(id) ?? []);

/**
 * Arbitres prévus par la composition (docs/adr/0053, 0084) : arbitres de l'épreuve, au plus
 * maxRefereesPerPool par poule (poule dédoublée : un principal par piste) ; `refereeIds` :
 * principal d'abord, suivants assistants ; `referees` : avec leur rôle. Un arbitre non neutre
 * ou occupé sur une autre épreuve de la journée est accepté et signalé.
 */
export function composedReferees(
  ctx: CommandContext,
  comp: Competition,
  composition: PoolCompositionInput[],
  pools: Pool[]
) {
  const conflicts: Array<{
    poolNumber: number;
    refereeId: string;
    reasons: PoolRefereeConflictReason[];
  }> = [];
  const byPool = new Map<
    string,
    { roles: RefereeAssignment[]; changes: Array<{ matchId: string; refereeId: string | null }> }
  >();
  if (!composition.some(c => c.refereeIds?.length || c.referees?.length))
    return { pools, conflicts, byPool };
  const referees = new Map(ctx.db.getRefereesByCompetition(comp.id).map(r => [r.id, r]));
  const rules = resolveRefereeing(comp.settings?.refereeing, comp.settings);
  // Réglage des rôles (docs/adr/0084 §4) : un assistant en poules admis ; ancien plafond relu
  const max = Math.max(
    1,
    comp.settings?.maxRefereesPerPool ?? 1,
    rules.roles.assistant.pools ? 2 : 1
  );
  const neutrality = rules.neutrality;
  const busy = refereesBusyElsewhere(ctx, comp.id);
  const next = pools.map(pool => {
    const input = composition.find(c => c.poolId === pool.id);
    const ids = input?.refereeIds ?? [];
    const given = input?.referees ?? [];
    if (ids.length === 0 && given.length === 0) return pool;
    if (ids.length > 0 && given.length > 0)
      throw new CommandError(
        'invalid_composition',
        `Poule ${pool.number} : « refereeIds » ou « referees », pas les deux`
      );
    const split = isSplitPool(pool);
    // Poule dédoublée : un arbitre par piste, sans assistant (docs/adr/0074 §5)
    const cap = split ? pool.strips!.length : max;
    const count = ids.length || given.length;
    if (count > cap) {
      throw new CommandError(
        'invalid_composition',
        `Poule ${pool.number} : ${count} arbitres pour ${cap} au plus (${split ? 'un par piste' : 'maxRefereesPerPool'})`
      );
    }
    const roles = assertPoolRoles(
      ids.length ? rolesFromRefereeIds(ids, split) : rolesFromInput(given),
      pool,
      `Poule ${pool.number}`
    );
    const refs: Referee[] = roles.map(a => {
      const ref = referees.get(a.refereeId);
      if (!ref) throw new CommandError('referee_not_found', `Arbitre ${a.refereeId} introuvable`);
      return ref;
    });
    for (const ref of refs) {
      const reasons: PoolRefereeConflictReason[] = poolRefereeConflicts(ref, pool, neutrality);
      if (busy.has(ref.id)) reasons.push('busy_elsewhere');
      if (reasons.length) conflicts.push({ poolNumber: pool.number, refereeId: ref.id, reasons });
    }
    const { pool: withRefs, changes } = withPoolReferees(pool, principalReferees(roles, referees));
    byPool.set(pool.id, { roles, changes });
    return withRefs;
  });
  return { pools: next, conflicts, byPool };
}
