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
import { MatchStatus } from '../../../shared/types';
import { isSplitPool } from '../../../shared/domain/pools/splitPool';
import {
  autoAssignReferees,
  poolSlotKey,
  type AutoAssignShortage,
} from '../../../shared/domain/referees/refereeAutoAssign';
import {
  neutralityConflicts,
  type NeutralityCriterion,
} from '../../../shared/domain/referees/refereeMatching';
import {
  composePools,
  type PoolCompositionInput,
} from '../../../shared/domain/pools/poolComposition';
import {
  extraRolesForRound,
  mergeRefereeing,
  resolveRefereeing,
  type ResolvedRefereeing,
} from '../../../shared/domain/referees/refereeingSettings';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { readSession } from './sessionView';
import { cloneSlot, slotPatch, tableauSlots, type TableauSlot } from './groupTableaux';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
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
  normalizeRefereeRoles,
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
  // Rôles champ par champ ; maxRefereesPerMatch relu, jamais écrit (docs/adr/0084 §4)
  const refereeing = mergeRefereeing(comp.settings?.refereeing, change);
  const out = { dryRun: !!dryRun, refereeing: resolveRefereeing(refereeing, comp.settings) };
  if (dryRun) return out;
  ctx.db.updateCompetition(competitionId, {
    settings: { ...comp.settings, refereeing } as Competition['settings'],
  });
  ctx.emitChange?.({ scope: 'competitions', competitionIds: [competitionId] });
  return out;
}

export interface AssignPoolOptions {
  replace?: boolean;
  includeUnchecked?: boolean;
  dryRun?: boolean;
  /** Poules provisoires de la préparation : aperçu seulement (docs/adr/0053) */
  composition?: PoolCompositionInput[];
  /** Matchs qui gardent leurs arbitres (docs/adr/0084 §5) */
  lockedMatchIds?: string[];
}

/** Lecture : poules à pourvoir, candidats, charge et verrous d'une épreuve */
export function preparePoolReferees(
  ctx: CommandContext,
  competitionId: string,
  options: AssignPoolOptions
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
  // replace : les poules ayant un match à jouer seulement (docs/adr/0084 §5)
  const toPlay = (p: Pool) =>
    p.matches.some(m => m.status !== MatchStatus.FINISHED && m.status !== MatchStatus.CANCELLED);
  const targets = pools.filter(p => (options.replace ? toPlay(p) : !p.referees?.length));
  // Charge : poules déjà arbitrées et conservées
  const load = new Map<string, number>();
  for (const p of pools) {
    if (targets.includes(p)) continue;
    // Poule dédoublée : chaque arbitre de piste compte une poule (docs/adr/0074 §5)
    for (const r of p.referees ?? []) load.set(r.id, (load.get(r.id) ?? 0) + 1);
  }
  // Rôles (docs/adr/0084 §4) : réglage, sinon anciens réglages d'expert relus en compatibilité
  const rules = resolveRefereeing(comp.settings?.refereeing, comp.settings);
  const book = options.composition ? null : readRoleBook(ctx, competitionId);
  // Arbitres des poules gardées, tous rôles : pas d'assistant pris parmi eux (simultanéité)
  const keptReferees = new Set(
    pools
      .filter(p => !targets.includes(p))
      .flatMap(p => [
        ...(p.referees ?? []).map(r => r.id),
        ...(book?.pool(p.id) ?? []).map(a => a.refereeId),
      ])
  );
  // Matchs verrouillés : arbitres effectifs avant l'affectation, et poules où ils sont tenus
  const locked = new Set(options.lockedMatchIds ?? []);
  const lockedRoles = new Map<string, RefereeAssignment[]>();
  const current = new Map<string, Referee>();
  const heldSlots = new Map<string, Set<string>>();
  for (const p of pools) {
    for (const m of p.matches) {
      if (!locked.has(m.id) || !book) continue;
      const roles = effectiveMatchRoles(book.match(m.id), book.pool(p.id), seriesOf(p, m));
      lockedRoles.set(m.id, roles);
      const principal = referees.find(r => r.id === principalOf(roles));
      if (principal) current.set(m.id, principal);
      const key = poolSlotKey(p.id, isSplitPool(p) ? (m.strip ?? null) : null);
      for (const a of roles)
        heldSlots.set(a.refereeId, (heldSlots.get(a.refereeId) ?? new Set()).add(key));
    }
  }
  // Occupés ailleurs dans la journée, ou absents sur le créneau (docs/adr/0068, RG-A04)
  const slot = slotOfPools(targets.map(p => p.matches.length));
  const absent = () => refereesAbsent(ctx, comp, slot);
  return {
    comp,
    competitionId,
    options,
    pools,
    targets,
    referees,
    // Arbitre verrouillé non pointé : gardé sur son match, proposé nulle part ailleurs
    candidates,
    load,
    rules,
    book,
    keptReferees,
    locked,
    lockedRoles,
    current,
    heldSlots,
    absent,
  };
}

export type PoolRefereePlan = ReturnType<typeof preparePoolReferees>;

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
  options: AssignPoolOptions = {}
) {
  const plan = preparePoolReferees(ctx, competitionId, options);
  const { targets, candidates, current, rules, load, keptReferees, locked, heldSlots } = plan;
  const result = autoAssignReferees(
    targets.flatMap(p => p.matches.map(m => ({ ...m, poolId: p.id }))),
    targets,
    // Arbitre verrouillé non pointé : gardé sur son match, proposé nulle part ailleurs
    [
      ...candidates,
      ...[...new Set(current.values())]
        .filter(r => !candidates.some(c => c.id === r.id))
        .map(r => ({ ...r, status: 'unavailable' as const })),
    ],
    {
      neutrality: rules.neutrality,
      balance: rules.balance,
      matchesToday: load,
      reuseReferees: true,
      roles: rules.roles,
      busyInRound: keptReferees,
      lockedMatchIds: locked,
      current,
      heldSlots,
      busyElsewhere: new Set([
        ...refereesBusyElsewhere(ctx, competitionId),
        ...plan.absent().keys(),
      ]),
    }
  );
  return applyPoolReferees(ctx, plan, result);
}

/** Arbitres trouvés par le moteur : sortie, et écriture dans une transaction (sauf aperçu) */
export function applyPoolReferees(
  ctx: CommandContext,
  plan: PoolRefereePlan,
  result: ReturnType<typeof autoAssignReferees>
) {
  const { competitionId, options, pools, targets, referees, rules, book, locked, lockedRoles } =
    plan;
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

  const assignments: Array<{
    poolNumber: number;
    referee: string;
    refereeId: string;
    role: RefereeRole;
    strip: number;
  }> = [];
  const warnings: string[] = [];
  const named = (r: Referee): Referee => referees.find(x => x.id === r.id) ?? r;
  /**
   * Assistant trouvé par la seconde passe (docs/adr/0084 §3) sur les matchs d'une piste : un par
   * poule, ou un par piste d'une poule dédoublée
   */
  const assistantOf = (ms: Pool['matches']): Referee | undefined => {
    const a = ms.flatMap(m => result.roleAssignments.get(m.id) ?? []).find(e => e.role === 'A');
    return a ? named(a.referee) : undefined;
  };
  // Arbitres écrits par poule : principaux trouvés ; assistants de la seconde passe si le
  // réglage en demande, sinon gardés (docs/adr/0084)
  const written = new Map<
    string,
    { roles: RefereeAssignment[]; changes: Array<{ matchId: string; refereeId: string | null }> }
  >();
  const inherited: Array<{ matchId: string; roles: RefereeAssignment[] }> = [];
  const nextPools = pools.map(pool => {
    if (!targets.includes(pool)) return pool;
    const found = refsOfPool(pool);
    // Poule sans match (rare) : pas de créneau, l'arbitre n'est pas choisi
    if (found.length === 0) return pool;
    const refs = found.map(named);
    const split = isSplitPool(pool);
    // Matchs de la piste de rang i (poule ordinaire : tous)
    const seriesMatches = (i: number) =>
      split ? pool.matches.filter(m => m.strip === pool.strips![i]) : pool.matches;
    const assistantsFound = rules.roles.assistant.pools
      ? refs.flatMap((_, i) => {
          const a = assistantOf(seriesMatches(i));
          return a ? [{ referee: a, strip: i }] : [];
        })
      : [];
    for (const [i, ref] of refs.entries()) {
      const name = `${ref.firstName} ${ref.lastName}`.trim();
      assignments.push({
        poolNumber: pool.number,
        referee: name,
        refereeId: ref.id,
        role: 'P',
        strip: i,
      });
    }
    for (const a of assistantsFound) {
      const name = `${a.referee.firstName} ${a.referee.lastName}`.trim();
      assignments.push({
        poolNumber: pool.number,
        referee: name,
        refereeId: a.referee.id,
        role: 'A',
        strip: a.strip,
      });
    }
    if (rules.roles.assistant.pools)
      for (const i of refs.keys())
        if (!assistantsFound.some(a => a.strip === i))
          warnings.push(
            split
              ? `Poule ${pool.number} : aucun assistant disponible sur la piste ${pool.strips![i]}`
              : `Poule ${pool.number} : aucun assistant disponible`
          );
    if (split && refs.length < pool.strips!.length)
      warnings.push(
        `Poule ${pool.number} : piste ${pool.strips![refs.length]} sans arbitre (un par piste)`
      );
    const assistants: RefereeAssignment[] = rules.roles.assistant.pools
      ? assistantsFound.map(a => ({
          refereeId: a.referee.id,
          role: 'A',
          strip: a.strip,
          position: 0,
        }))
      : (book?.pool(pool.id) ?? []).filter(
          a => a.role === 'A' && !refs.some(r => r.id === a.refereeId) && a.strip < refs.length
        );
    const propagated = withPoolReferees(pool, refs);
    // Matchs verrouillés : inchangés ; ceux qui reprenaient leur poule gardent leurs arbitres
    const next = {
      ...propagated.pool,
      matches: propagated.pool.matches.map(m =>
        locked.has(m.id) ? pool.matches.find(x => x.id === m.id)! : m
      ),
    };
    const changes = propagated.changes.filter(c => !locked.has(c.matchId));
    for (const m of pool.matches)
      if (locked.has(m.id) && book && book.match(m.id).length === 0)
        inherited.push({ matchId: m.id, roles: lockedRoles.get(m.id) ?? [] });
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
  const out = {
    dryRun: !!options.dryRun,
    assignments,
    matchAssignments: [] as TableauRoundAssignment[],
    shortages: shortagesOf(result.shortages),
    unassigned,
    unassignedMatches: [] as TableauRoundUnassigned[],
    warnings,
  };
  if (options.dryRun || assignments.length === 0) return out;
  ctx.db.transaction(() => {
    for (const [poolId, w] of written)
      writePoolReferees(ctx, competitionId, poolId, w.roles, w.changes);
    for (const m of inherited)
      if (m.roles.length > 0) writeMatchRoles(ctx, competitionId, m.matchId, m.roles);
    writeSession(ctx, competitionId, { pools: nextPools });
  });
  emitSession(ctx, competitionId);
  return out;
}

/** Manques d'arbitres en identifiants (sortie d'assignReferees, docs/adr/0084 §5) */
const shortagesOf = (list: AutoAssignShortage[]) =>
  list.map(s => ({
    slots: s.slots,
    missing: s.missing,
    compatible: s.compatible.map(r => r.id),
    conflicts: s.conflicts.map(c => ({
      refereeId: c.referee.id,
      slot: c.slot,
      reasons: c.reasons,
    })),
  }));

/** Matchs d'un tableau, de ses tableaux de classement et de sa consolante */
const slotMatches = (slot: TableauSlot): TableauMatch[] => [
  ...slot.matches,
  ...slot.brackets.flatMap(b => b.matches),
  ...(slot.plate?.matches ?? []),
];

/** Remplace des matchs d'un tableau (copie modifiable), où qu'ils soient */
function mapSlotMatches(slot: TableauSlot, id: string, f: (m: TableauMatch) => TableauMatch) {
  const map = (list: TableauMatch[]) => list.map(x => (x.id === id ? f(x) : x));
  slot.matches = map(slot.matches);
  slot.brackets = slot.brackets.map(b => ({ ...b, matches: map(b.matches) }));
  if (slot.plate) slot.plate = { ...slot.plate, matches: map(slot.plate.matches) };
}

/** Arbitre posé sur un match d'un tour de tableau (assignReferees, scope tableauRound) */
export interface TableauRoundAssignment {
  matchId: string;
  round: number;
  referee: string;
  refereeId: string;
  role: RefereeRole;
}

/** Match d'un tour de tableau resté sans arbitre dans un rôle, et pourquoi */
export interface TableauRoundUnassigned {
  matchId: string;
  role: RefereeRole;
  conflicts: Array<{ referee: string; refereeId: string; reasons: NeutralityCriterion[] }>;
}

/**
 * Arbitres d'un tour de tableau (docs/adr/0014 `scope: 'tableauRound'`, livré par
 * docs/adr/0084 §5) : un principal par match à arbitrer du tour (tableau unique ou tableaux des
 * groupes, ni exempt ni match joué), puis assistant et vidéo selon le réglage des rôles, par le
 * moteur unique. Un tour est un créneau (finale et petite finale : le même) : un arbitre déjà posé sur un match gardé du tour, ou
 * posé par cette commande dans un rôle, n'est pris dans aucun autre rôle du tour (docs/adr/0084
 * §3, §6). Sans `replace`, seuls les matchs sans arbitre sont affectés (un match qui a déjà son
 * principal n'est pas complété d'un assistant ou d'une vidéo) ; avec `replace`, un match sans
 * principal trouvé perd ses anciens arbitres. Écriture : table des rôles et principal en session, une transaction.
 */
export function assignTableauRoundReferees(
  ctx: CommandContext,
  competitionId: string,
  options: {
    round: number;
    replace?: boolean;
    includeUnchecked?: boolean;
    dryRun?: boolean;
    lockedMatchIds?: string[];
  }
) {
  const comp = getCompetitionOrThrow(ctx, competitionId);
  assertScoreSupported(comp);
  const session = readSession(ctx, competitionId);
  const slots = tableauSlots(comp, session).map(cloneSlot);
  const inRound = slots.flatMap(slot =>
    slotMatches(slot)
      .filter(m => m.round === options.round)
      .map(m => ({ slot, m }))
  );
  if (inRound.length === 0)
    throw new CommandError(
      'match_not_found',
      `Aucun match au tour de ${options.round} du tableau (get_competition_state)`
    );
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
  const book = readRoleBook(ctx, competitionId);
  const rolesOf = (m: TableauMatch) => book.match(tableauTargetId(competitionId, m.id));
  // À arbitrer : ni exempt ni joué
  const live = inRound.filter(({ m }) => !m.isBye && !m.winner);
  const locked = new Set(options.lockedMatchIds ?? []);
  const targets = live.filter(
    ({ m }) => !locked.has(m.id) && (options.replace || rolesOf(m).length === 0)
  );
  const targetIds = new Set(targets.map(({ m }) => tableauTargetId(competitionId, m.id)));
  // Matchs gardés du tour : leurs arbitres, tous rôles, sont occupés sur ce créneau
  // La petite finale (3) va avec la finale (2), docs/adr/0070 §1 : leurs arbitres sont occupés
  const paired = options.round === 2 ? 3 : options.round === 3 ? 2 : null;
  const keptReferees = [
    ...live.filter(x => !targets.includes(x)).map(({ m }) => m),
    ...slots.flatMap(slot =>
      slotMatches(slot).filter(m => m.round === paired && !m.isBye && !m.winner)
    ),
  ].flatMap(m => rolesOf(m).map(a => a.refereeId));
  // Charge : rencontres déjà arbitrées dans l'épreuve, hors matchs réaffectés
  const load = new Map<string, number>();
  for (const a of ctx.db.refereeAssignments?.listByCompetition(competitionId) ?? []) {
    if (a.targetKind === 'match' && targetIds.has(a.targetId)) continue;
    load.set(a.refereeId, (load.get(a.refereeId) ?? 0) + 1);
  }
  const rules = resolveRefereeing(comp.settings?.refereeing, comp.settings);
  const result = autoAssignReferees(
    targets.map(({ m }) => ({ ...m, poolId: null })),
    [],
    candidates,
    {
      neutrality: rules.neutrality,
      balance: rules.balance,
      matchesToday: load,
      roles: rules.roles,
      busyElsewhere: new Set([
        ...refereesBusyElsewhere(ctx, competitionId),
        ...refereesAbsent(ctx, comp, { matches: 1, kind: 'tableau' }).keys(),
        ...keptReferees,
      ]),
    }
  );

  const byId = new Map(referees.map(r => [r.id, r]));
  const nameOf = (r: Referee) => `${r.firstName} ${r.lastName}`.trim();
  const matchAssignments: TableauRoundAssignment[] = [];
  const writes: Array<{ target: string; roles: RefereeAssignment[] }> = [];
  const touched = new Set<TableauSlot>();
  for (const { slot, m } of targets) {
    const found = result.assignments.get(m.id);
    if (!found) {
      // replace : le match perd ses anciens arbitres (candidats ailleurs dans le tour, ils ne
      // peuvent pas y rester : jamais deux rencontres simultanées, docs/adr/0084 §6)
      if (options.replace && rolesOf(m).length > 0) {
        writes.push({ target: tableauTargetId(competitionId, m.id), roles: [] });
        mapSlotMatches(slot, m.id, x => withReferee(x, null));
        touched.add(slot);
      }
      continue;
    }
    const principal = byId.get(found.id) ?? found;
    const extra = (result.roleAssignments.get(m.id) ?? []).map(e => ({
      role: e.role,
      referee: byId.get(e.referee.id) ?? e.referee,
    }));
    const roles = normalizeRefereeRoles([
      { refereeId: principal.id, role: 'P', strip: 0, position: 0 },
      ...extra.map(e => ({ refereeId: e.referee.id, role: e.role, strip: 0, position: 0 })),
    ]);
    for (const e of [{ role: 'P' as const, referee: principal }, ...extra])
      matchAssignments.push({
        matchId: m.id,
        round: options.round,
        referee: nameOf(e.referee),
        refereeId: e.referee.id,
        role: e.role,
      });
    writes.push({
      target: tableauTargetId(competitionId, m.id),
      roles: assertRefereeRoles(roles, { kind: 'tableauMatch' }, `Match ${m.id}`),
    });
    // État de session : le principal seul (docs/adr/0084 §2)
    const brief = {
      id: principal.id,
      firstName: principal.firstName,
      lastName: principal.lastName,
    };
    mapSlotMatches(slot, m.id, x => withReferee(x, brief));
    touched.add(slot);
  }

  // Rôles restés vides, par match : raisons (neutralité) tirées du diagnostic du moteur
  const conflictsOf = (shs: typeof result.shortages, matchId: string) =>
    shs
      .flatMap(sh => sh.conflicts)
      .filter(c => c.slot.matchId === matchId)
      .map(c => ({ referee: nameOf(c.referee), refereeId: c.referee.id, reasons: c.reasons }));
  const wanted = extraRolesForRound(rules.roles, options.round);
  const unassignedMatches = targets.flatMap(({ m }): TableauRoundUnassigned[] => {
    if (!result.assignments.has(m.id))
      return [
        { matchId: m.id, role: 'P' as const, conflicts: conflictsOf(result.shortages, m.id) },
      ];
    const got = (result.roleAssignments.get(m.id) ?? []).map(e => e.role);
    return wanted
      .filter(role => !got.includes(role))
      .map(role => ({
        matchId: m.id,
        role,
        conflicts: conflictsOf(
          result.roleShortages.filter(sh => sh.role === role),
          m.id
        ),
      }));
  });
  const ROLE_NAME: Record<RefereeRole, string> = {
    P: 'arbitre',
    A: 'assistant',
    V: 'arbitre vidéo',
  };
  const warnings = unassignedMatches.map(u =>
    u.conflicts.length > 0
      ? `Match ${u.matchId} : aucun ${ROLE_NAME[u.role]} neutre (${u.conflicts
          .map(c => `${c.referee} : ${c.reasons.join(', ')}`)
          .join(' ; ')})`
      : `Match ${u.matchId} : aucun ${ROLE_NAME[u.role]} disponible`
  );
  const out = {
    dryRun: !!options.dryRun,
    assignments: [] as Array<{
      poolNumber: number;
      referee: string;
      refereeId: string;
      role: RefereeRole;
      strip: number;
    }>,
    matchAssignments,
    shortages: shortagesOf(result.shortages),
    unassigned: [] as Array<{
      poolNumber: number;
      conflicts: TableauRoundUnassigned['conflicts'];
    }>,
    unassignedMatches,
    warnings,
  };
  if (options.dryRun || writes.length === 0) return out;
  ctx.db.transaction(() => {
    for (const w of writes) writeMatchRoles(ctx, competitionId, w.target, w.roles);
    let patch: Record<string, unknown> = {};
    for (const slot of touched) {
      patch = {
        ...patch,
        ...slotPatch({ ...session, ...patch }, slot, {
          tableauMatches: slot.matches,
          consolationBrackets: slot.brackets,
          ...(slot.plate ? { plate: slot.plate } : {}),
        }),
      };
    }
    writeSession(ctx, competitionId, patch);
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
 * qui a son principal et ses assistants (docs/adr/0084 §1). La neutralité est contrôlée et signalée sans bloquer : le DT tranche.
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
  // Poule dédoublée : la piste est exigée ; son principal et ses assistants (docs/adr/0084 §1)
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
