/**
 * BPM - Escrime - Arbitres des poules de plusieurs épreuves d'une journée, en une seule
 * résolution (#2427, docs/adr/0114). Un arbitre est la même personne d'une épreuve à l'autre par
 * son lien avec l'arbitre de journée ; chaque poule garde les règles de son épreuve.
 * Licensed under GPL-3.0
 */
import type { Referee } from '../../../shared/types';
import { isSplitPool } from '../../../shared/domain/pools/splitPool';
import { busyElsewhere } from '../../../shared/utils/eventDay';
import { autoAssignReferees } from '../../../shared/domain/referees/refereeAutoAssign';
import type {
  AutoAssignResult,
  AutoAssignShortage,
  PoolAssignOptions,
} from '../../../shared/domain/referees/refereeAutoAssign';
import { CommandError, type CommandContext } from './context';
import { applyPoolReferees, preparePoolReferees, type PoolRefereePlan } from './refereeing';
import { poolRefereeConflicts } from './poolReferees';
import type { RunAcross } from './strips';

export interface EventDayRefereesInput {
  dayId: string;
  competitionIds: string[];
  replace?: boolean;
  lockedMatchIds?: string[];
  dryRun: boolean;
  commandId?: string;
}

/** Épreuves sans poules ou sans arbitre pointé : signalées, les autres sont résolues */
const SKIPPED = new Set(['no_pools', 'no_referees']);

function plansOf(ctx: CommandContext, input: EventDayRefereesInput) {
  // Ordre fixe : le résultat ne dépend pas de l'ordre de la demande
  const ids = [...new Set(input.competitionIds)].sort();
  for (const id of ids)
    if (ctx.db.eventDays.getCompetitionDayId(id) !== input.dayId)
      throw new CommandError('invalid_input', 'Épreuve hors de la journée');
  const plans: PoolRefereePlan[] = [];
  const skipped: Array<{ competitionId: string; reason: string }> = [];
  let refusal: CommandError | undefined;
  for (const id of ids) {
    try {
      plans.push(
        preparePoolReferees(ctx, id, {
          replace: input.replace,
          lockedMatchIds: input.lockedMatchIds,
          dryRun: input.dryRun,
        })
      );
    } catch (e) {
      if (!(e instanceof CommandError) || !SKIPPED.has(e.code)) throw e;
      refusal = e;
      skipped.push({ competitionId: id, reason: e.message });
    }
  }
  if (plans.length === 0) throw refusal!;
  return { plans, skipped };
}

/**
 * Poule réécrite en entier : un match a un principal, ou chaque piste d'une poule dédoublée
 * (sinon ses arbitres en base peuvent rester, docs/adr/0074 §5)
 */
function isStaffed(pool: PoolRefereePlan['targets'][number], result: AutoAssignResult) {
  const found = (ms: typeof pool.matches) => ms.some(m => result.assignments.has(m.id));
  return isSplitPool(pool)
    ? pool.strips!.every(strip => found(pool.matches.filter(m => m.strip === strip)))
    : found(pool.matches);
}

/**
 * Une poule à remplacer qui ne reçoit personne garde son arbitre : s'il est posé sur une autre
 * épreuve, elle est retirée des poules à pourvoir, son arbitre réservé, et tout est résolu à
 * nouveau (chaque tour retire au moins une poule).
 */
function solveTogether(ctx: CommandContext, dayId: string, plans: PoolRefereePlan[]) {
  const links = ctx.db.eventDays.getLinks({ dayId });
  const uid = (localId: string) => links[localId] ?? localId;
  let current = plans;
  for (;;) {
    const solved = solveOnce(ctx, dayId, current);
    const takenBy = new Map<string, Set<string>>();
    for (const { plan, result } of solved)
      for (const r of [
        ...result.assignments.values(),
        ...[...result.roleAssignments.values()].flat().map(e => e.referee),
      ])
        takenBy.set(uid(r.id), (takenBy.get(uid(r.id)) ?? new Set()).add(plan.competitionId));
    /** Arbitres en base d'une poule, tous rôles */
    const holders = (plan: PoolRefereePlan, p: PoolRefereePlan['targets'][number]) => [
      ...(p.referees ?? []).map(r => r.id),
      ...(plan.book?.pool(p.id) ?? []).map(a => a.refereeId),
    ];
    const stuck = new Set(
      solved.flatMap(({ plan, result }) =>
        plan.targets
          .filter(
            p =>
              !isStaffed(p, result) &&
              holders(plan, p).some(id =>
                [...(takenBy.get(uid(id)) ?? [])].some(c => c !== plan.competitionId)
              )
          )
          .map(p => p.id)
      )
    );
    if (stuck.size === 0) return solved;
    current = current.map(plan => ({
      ...plan,
      targets: plan.targets.filter(p => !stuck.has(p.id)),
      keptReferees: new Set([
        ...plan.keptReferees,
        ...plan.targets
          .filter(p => stuck.has(p.id))
          .flatMap(p => [
            ...(p.referees ?? []).map(r => r.id),
            ...(plan.book?.pool(p.id) ?? []).map(a => a.refereeId),
          ]),
      ]),
    }));
  }
}

/** Un seul appel du moteur pour toutes les épreuves ; résultat rendu à chacune */
function solveOnce(ctx: CommandContext, dayId: string, plans: PoolRefereePlan[]) {
  const repo = ctx.db.eventDays;
  const links = repo.getLinks({ dayId });
  const uid = (localId: string) => links[localId] ?? localId;
  const selected = new Set(plans.map(p => p.competitionId));
  // Poules des épreuves cochées : résolues ici ; leurs matchs de tableau restent occupés
  const outside = repo
    .getAssignments(dayId)
    .filter(a => !selected.has(a.competitionId) || a.kind !== 'pool');

  const views = plans.map(plan => {
    const busy = busyElsewhere(
      outside,
      plan.competitionId,
      repo.getLinks({ competitionId: plan.competitionId })
    );
    const absent = plan.absent();
    return {
      plan,
      local: new Map(plan.referees.map(r => [uid(r.id), r])),
      available: new Set(
        plan.candidates
          .filter(r => r.status !== 'unavailable' && !busy[r.id] && !absent.has(r.id))
          .map(r => uid(r.id))
      ),
      kept: new Set([
        ...[...plan.keptReferees].map(uid),
        // Assistants d'une poule à pourvoir, gardés quand l'épreuve n'en demande pas
        ...(plan.rules.roles.assistant.pools
          ? []
          : plan.targets.flatMap(p =>
              (plan.book?.pool(p.id) ?? []).filter(a => a.role === 'A').map(a => uid(a.refereeId))
            )),
      ]),
    };
  });

  const merged = new Map<string, Referee>();
  for (const v of views)
    for (const r of [...v.plan.candidates, ...v.plan.current.values()]) {
      const id = uid(r.id);
      const free = views.some(x => x.available.has(id));
      if (!merged.has(id)) merged.set(id, { ...r, id, status: free ? 'available' : 'unavailable' });
    }

  const poolOptions = new Map<string, PoolAssignOptions>();
  const load = new Map<string, number>();
  const current = new Map<string, Referee>();
  const heldSlots = new Map<string, Set<string>>();
  for (const v of views) {
    const keptElsewhere = views.filter(x => x !== v).flatMap(x => [...x.kept]);
    const excluded = new Set([
      ...[...merged.keys()].filter(id => !v.available.has(id)),
      ...keptElsewhere,
    ]);
    for (const p of v.plan.targets)
      poolOptions.set(p.id, {
        group: v.plan.competitionId,
        neutrality: v.plan.rules.neutrality,
        assistant: v.plan.rules.roles.assistant.pools,
        excluded,
      });
    for (const [id, n] of v.plan.load) load.set(uid(id), (load.get(uid(id)) ?? 0) + n);
    for (const [matchId, r] of v.plan.current) current.set(matchId, merged.get(uid(r.id))!);
    for (const [id, slots] of v.plan.heldSlots)
      heldSlots.set(uid(id), new Set([...(heldSlots.get(uid(id)) ?? []), ...slots]));
  }

  const targets = views.flatMap(v => v.plan.targets);
  const result = autoAssignReferees(
    targets.flatMap(p => p.matches.map(m => ({ ...m, poolId: p.id }))),
    targets,
    [...merged.values()],
    {
      neutrality: plans[0].rules.neutrality,
      balance: plans.some(p => p.rules.balance),
      matchesToday: load,
      reuseReferees: true,
      busyInRound: new Set(views.flatMap(v => [...v.kept])),
      lockedMatchIds: new Set(plans.flatMap(p => [...p.locked])),
      current,
      heldSlots,
      poolOptions,
    }
  );
  return views.map(v => ({ plan: v.plan, result: localResult(v.plan, v.local, result) }));
}

/** Part d'une épreuve dans le résultat commun, avec les arbitres de cette épreuve */
function localResult(
  plan: PoolRefereePlan,
  local: ReadonlyMap<string, Referee>,
  result: AutoAssignResult
): AutoAssignResult {
  const matchIds = new Set(plan.targets.flatMap(p => p.matches.map(m => m.id)));
  const poolIds = new Set(plan.targets.map(p => p.id));
  const shortageOf = <S extends AutoAssignShortage>(s: S): S[] => {
    const slots = s.slots.filter(sl => poolIds.has(sl.poolId!));
    if (slots.length === 0) return [];
    return [
      {
        ...s,
        slots,
        missing: Math.min(s.missing, slots.length),
        compatible: s.compatible.flatMap(r => local.get(r.id) ?? []),
        conflicts: s.conflicts
          .filter(c => poolIds.has(c.slot.poolId!))
          .flatMap(c => {
            const referee = local.get(c.referee.id);
            return referee ? [{ ...c, referee }] : [];
          }),
      },
    ];
  };
  return {
    assignments: new Map(
      [...result.assignments].flatMap(([matchId, r]) =>
        matchIds.has(matchId) ? [[matchId, local.get(r.id) ?? r] as const] : []
      )
    ),
    roleAssignments: new Map(
      [...result.roleAssignments].flatMap(([matchId, list]) =>
        matchIds.has(matchId)
          ? [
              [
                matchId,
                list.map(e => ({ ...e, referee: local.get(e.referee.id) ?? e.referee })),
              ] as const,
            ]
          : []
      )
    ),
    shortages: result.shortages.flatMap(shortageOf),
    roleShortages: result.roleShortages.flatMap(shortageOf),
  };
}

/** Poules sans arbitre : arbitres neutres retenus par une autre épreuve cochée */
function takenElsewhere(
  ctx: CommandContext,
  dayId: string,
  solved: ReturnType<typeof solveTogether>
): Map<string, string[]> {
  const links = ctx.db.eventDays.getLinks({ dayId });
  const uid = (localId: string) => links[localId] ?? localId;
  const where = new Map<string, { competitionId: string; title: string; name: string }>();
  for (const { plan, result } of solved)
    for (const r of result.assignments.values())
      where.set(uid(r.id), {
        competitionId: plan.competitionId,
        title: plan.comp.title,
        name: `${r.firstName} ${r.lastName}`.trim(),
      });
  return new Map(
    solved.map(({ plan, result }) => [
      plan.competitionId,
      plan.targets
        .filter(p => !p.matches.some(m => result.assignments.has(m.id)))
        .flatMap(p => {
          const list = plan.candidates.flatMap(r => {
            const at = where.get(uid(r.id));
            if (!at || at.competitionId === plan.competitionId) return [];
            if (poolRefereeConflicts(r, p, plan.rules.neutrality).length) return [];
            return [`${at.name} (${at.title})`];
          });
          return list.length
            ? [`Poule ${p.number} : arbitres possibles déjà pris : ${list.join(', ')}`]
            : [];
        }),
    ])
  );
}

export function assignEventDayReferees(
  ctx: CommandContext,
  input: EventDayRefereesInput,
  across: RunAcross
) {
  const run = (c: CommandContext) => {
    const { plans, skipped } = plansOf(c, input);
    return { skipped, solved: solveTogether(c, input.dayId, plans) };
  };
  const { skipped, solved } = run(ctx);
  const byId = new Map(solved.map(s => [s.plan.competitionId, s]));
  const apply = (c: CommandContext, id: string) => {
    const { plan, result } = byId.get(id)!;
    return applyPoolReferees(c, plan, result);
  };
  const ids = [...byId.keys()];
  // Lecture, résolution et écritures sans point d'attente : une seule transaction (ADR-0005)
  const taken = takenElsewhere(ctx, input.dayId, solved);
  const results = input.dryRun
    ? ids.map(id => ({ competitionId: id, result: apply(ctx, id) }))
    : across(ctx, ids, { commandId: input.commandId }, apply).results;
  return {
    dryRun: input.dryRun,
    competitions: results.map(r => ({
      ...r.result,
      warnings: [...r.result.warnings, ...(taken.get(r.competitionId) ?? [])],
      competitionId: r.competitionId,
      title: byId.get(r.competitionId)!.plan.comp.title,
    })),
    skipped,
  };
}

export const eventDayRefereeHandlers = (across: RunAcross) => ({
  assignEventDayReferees: (ctx: CommandContext, input: EventDayRefereesInput) =>
    assignEventDayReferees(ctx, input, across),
});
