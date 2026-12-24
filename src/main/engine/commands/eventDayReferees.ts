/**
 * BPM - Escrime - Arbitres des poules de plusieurs épreuves d'une journée, en une seule
 * résolution (#2427, docs/adr/0114). Un arbitre est la même personne d'une épreuve à l'autre par
 * son lien avec l'arbitre de journée ; chaque poule garde les règles de son épreuve.
 * Licensed under GPL-3.0
 */
import type { Referee } from '../../../shared/types';
import { busyElsewhere } from '../../../shared/utils/eventDay';
import { autoAssignReferees } from '../../../shared/domain/referees/refereeAutoAssign';
import type {
  AutoAssignResult,
  AutoAssignShortage,
  PoolAssignOptions,
} from '../../../shared/domain/referees/refereeAutoAssign';
import { CommandError, type CommandContext } from './context';
import { applyPoolReferees, preparePoolReferees, type PoolRefereePlan } from './refereeing';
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
  const ids = [...new Set(input.competitionIds)];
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

/** Un seul appel du moteur pour toutes les épreuves ; résultat rendu à chacune */
function solveTogether(ctx: CommandContext, dayId: string, plans: PoolRefereePlan[]) {
  const repo = ctx.db.eventDays;
  const links = repo.getLinks({ dayId });
  const uid = (localId: string) => links[localId] ?? localId;
  const selected = new Set(plans.map(p => p.competitionId));
  const outside = repo.getAssignments(dayId).filter(a => !selected.has(a.competitionId));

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
      kept: new Set([...plan.keptReferees].map(uid)),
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
  const results = input.dryRun
    ? ids.map(id => ({ competitionId: id, result: apply(ctx, id) }))
    : across(ctx, ids, { commandId: input.commandId }, apply).results;
  return {
    dryRun: input.dryRun,
    competitions: results.map(r => ({
      ...r.result,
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
