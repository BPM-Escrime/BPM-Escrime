/**
 * BPM - Escrime - Arbitres et pistes des poules et des matchs (#1980, docs/adr/0017)
 * assignMatches : organisation de l'épreuve écrite par le moteur (état de session, base),
 * plus par l'écran. Pas d'événement : l'affectation des arbitres a aussi d'autres chemins
 * (tablettes, moteur ADR-0014) ; elle sera journalisée quand ils passeront tous par ici
 * (ADR-0005). Même règle que l'écran pour l'arbitre principal d'une poule
 * (propagatePoolReferee). Arbitres avec leur rôle (docs/adr/0083) : table referee_assignments,
 * l'état de session ne garde que les principaux.
 * Licensed under GPL-3.0
 */
import type { Pool, Referee, RefereeAssignment, RefereeRole } from '../../../shared/types';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { isSplitPool, restripPool } from '../../../shared/domain/pools/splitPool';
import {
  effectiveMatchRoles,
  inheritedMatchRoles,
  isRoleViolation,
  principalOf,
  rolesFromInput,
  rolesFromRefereeIds,
  sameRefereeRoles,
  withRefereeRole,
} from '../../../shared/domain/referees/refereeRoles';
import { principalReferees, withPoolReferees } from './poolReferees';
import {
  assertPoolRoles,
  assertRefereeRoles,
  readRoleBook,
  seriesOf,
  tableauTargetId,
  writeMatchRoles,
  writePoolRoles,
} from './refereeAssignments';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { readSession } from './sessionView';
import { emitSession, sessionPools, writeSession } from './sport';
import { cloneSlot, slotPatch, tableauSlots, type TableauSlot } from './groupTableaux';

/** Arbitre d'une rencontre avec son rôle (docs/adr/0083 §5) */
export interface RefereeRoleInput {
  refereeId: string;
  role: RefereeRole;
  /** Rang de la piste d'une poule dédoublée (0 à N − 1) ; absent : 0 */
  strip?: number;
}

export interface PoolAssignment {
  poolId: string;
  /** Piste ; null : aucune. Poule dédoublée : `strips` */
  strip?: number | null;
  /** Poule dédoublée (docs/adr/0074 §4) : autres pistes, même nombre */
  strips?: number[];
  /**
   * Arbitres de la poule, principal en tête, suivants assistants ([] : aucun) ; poule dédoublée :
   * un par piste. Compatibilité : `referees` porte le rôle (docs/adr/0083 §5)
   */
  refereeIds?: string[];
  /** Arbitres de la poule avec leur rôle : liste complète, qui remplace la précédente */
  referees?: RefereeRoleInput[];
}

export interface MatchAssignment {
  matchId: string;
  /** Piste d'un match de tableau ; null : aucune */
  strip?: number | null;
  /**
   * Arbitre principal ; les autres restent. null : aucun principal (match de poule : il reprend
   * les arbitres de sa poule). Compatibilité : `referees` porte le rôle (docs/adr/0083 §5)
   */
  refereeId?: string | null;
  /** Arbitres du match avec leur rôle : liste complète, qui remplace la précédente */
  referees?: Array<Omit<RefereeRoleInput, 'strip'>>;
}

export interface AssignMatchesInput {
  competitionId: string;
  pools?: PoolAssignment[];
  matches?: MatchAssignment[];
  dryRun?: boolean;
}

type RefLite = { id: string; firstName: string; lastName: string };
const lite = (r: Referee): RefLite => ({ id: r.id, firstName: r.firstName, lastName: r.lastName });

const bothForms = (label: string) =>
  new CommandError(
    'invalid_input',
    `${label} : « refereeIds » / « refereeId » ou « referees », pas les deux`
  );

/** Liste résultant d'un rôle posé, refus du domaine en erreur du contrat */
function applied(list: RefereeAssignment[], refereeId: string | null, label: string) {
  const next = withRefereeRole(list, refereeId, 'P');
  if (isRoleViolation(next)) throw new CommandError(next.code, `${label} : ${next.message}`);
  return next;
}

export function assignMatches(ctx: CommandContext, input: AssignMatchesInput) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const session = readSession(ctx, comp.id);
  const referees = new Map(ctx.db.getRefereesByCompetition(comp.id).map(r => [r.id, r]));
  const refereeOf = (id: string): Referee => {
    const r = referees.get(id);
    if (!r) throw new CommandError('referee_not_found', `Arbitre introuvable : ${id}`);
    return r;
  };
  // Arbitres de la table (docs/adr/0083) ; les écritures de cet appel les remplacent
  const book = readRoleBook(ctx, comp.id);
  const poolRoles = new Map<string, RefereeAssignment[]>();
  const matchRoles = new Map<string, { list: RefereeAssignment[]; principal?: string | null }>();
  const rolesOfPool = (id: string) => poolRoles.get(id) ?? book.pool(id);
  const rolesOfMatch = (id: string) => matchRoles.get(id)?.list ?? book.match(id);

  let pools: Pool[] = sessionPools(session);
  // Tableau unique ou tableaux des groupes (docs/adr/0024) : chacun réécrit s'il est touché
  const slots = tableauSlots(comp, session).map(cloneSlot);
  const touched = new Set<TableauSlot>();
  const poolWrites = new Set<string>();
  const stripWrites: Array<{ dbId: string; strip: number | null }> = [];

  for (const a of input.pools ?? []) {
    const pool = pools.find(p => p.id === a.poolId);
    if (!pool) throw new CommandError('pool_not_found', `Poule introuvable : ${a.poolId}`);
    let next: Pool = { ...pool };
    const split = isSplitPool(pool);
    // Poule dédoublée (docs/adr/0074 §4) : pistes changées en bloc, même nombre ; un autre
    // nombre change l'ordre des matchs : « Repréparer »
    if (a.strips !== undefined) {
      const width = split ? pool.strips!.length : 1;
      if (
        a.strips.length !== width ||
        new Set(a.strips).size !== a.strips.length ||
        a.strips.some(n => !Number.isInteger(n) || n < 1)
      ) {
        throw new CommandError(
          'invalid_input',
          `Poule ${pool.number} : ${width} piste(s) distincte(s) attendue(s) ; changer le nombre de pistes passe par « Repréparer » (docs/adr/0074)`
        );
      }
      if (split) {
        next = restripPool(next, a.strips);
        for (const m of next.matches) stripWrites.push({ dbId: m.id, strip: m.strip ?? null });
      } else next = { ...next, strip: a.strips[0] };
    }
    if (a.strip !== undefined) {
      if (split)
        throw new CommandError(
          'invalid_input',
          `Poule ${pool.number} dédoublée : ses pistes se donnent par « strips » (docs/adr/0074)`
        );
      next = { ...next, strip: a.strip ?? undefined };
    }
    if (a.refereeIds !== undefined && a.referees !== undefined)
      throw bothForms(`Poule ${pool.number}`);
    if (a.refereeIds !== undefined || a.referees !== undefined) {
      // Poule dédoublée : un arbitre par piste, sans assistant (docs/adr/0074 §5)
      if (split && a.refereeIds && a.refereeIds.length > next.strips!.length)
        throw new CommandError(
          'invalid_input',
          `Poule ${pool.number} dédoublée : un arbitre par piste, ${next.strips!.length} au plus`
        );
      // Compatibilité (`refereeIds`) : premier P, suivants A ; doublon d'une poule ordinaire ignoré
      const roles = a.referees
        ? rolesFromInput(a.referees)
        : rolesFromRefereeIds(split ? a.refereeIds! : [...new Set(a.refereeIds!)], split);
      for (const r of roles) refereeOf(r.refereeId);
      const checked = assertPoolRoles(roles, next, `Poule ${pool.number}`);
      const { pool: withRefs, changes } = withPoolReferees(
        next,
        principalReferees(checked, referees)
      );
      next = withRefs;
      poolRoles.set(pool.id, checked);
      // Matchs qui suivent le principal de la poule : plus d'arbitre propre
      for (const c of changes) matchRoles.set(c.matchId, { list: [], principal: c.refereeId });
    }
    pools = pools.map(p => (p.id === pool.id ? next : p));
    poolWrites.add(pool.id);
  }

  const applyToTableau = (m: TableauMatch, a: MatchAssignment): TableauMatch => {
    let next: TableauMatch = { ...m };
    if (a.strip !== undefined) next = { ...next, arena: a.strip };
    if (a.refereeId !== undefined && a.referees !== undefined) throw bothForms(`Match ${m.id}`);
    if (a.refereeId !== undefined || a.referees !== undefined) {
      const target = tableauTargetId(comp.id, m.id);
      const roles = assertRefereeRoles(
        a.referees
          ? rolesFromInput(a.referees)
          : applied(rolesOfMatch(target), a.refereeId ?? null, `Match ${m.id}`),
        { kind: 'tableauMatch' },
        `Match ${m.id}`
      );
      for (const r of roles) refereeOf(r.refereeId);
      const principal = principalOf(roles);
      // État de session : le principal seul (docs/adr/0083 §2)
      const p = principal ? lite(refereeOf(principal)) : null;
      next = { ...next, referee: p, referees: p ? [p] : [] };
      matchRoles.set(target, { list: roles });
    }
    return next;
  };

  for (const a of input.matches ?? []) {
    const pool = pools.find(p => p.matches.some(m => m.id === a.matchId));
    if (pool) {
      if (a.refereeId !== undefined && a.referees !== undefined)
        throw bothForms(`Match ${a.matchId}`);
      if (a.refereeId !== undefined || a.referees !== undefined) {
        const match = pool.matches.find(m => m.id === a.matchId)!;
        const series = seriesOf(pool, match);
        const fromPool = rolesOfPool(pool.id);
        const inherited = inheritedMatchRoles(fromPool, series);
        // Match de poule : affectation propre, sinon il reprend les arbitres de sa poule ; null
        // rend ceux de sa poule
        let own: RefereeAssignment[] = a.referees
          ? rolesFromInput(a.referees)
          : a.refereeId === null
            ? []
            : applied(
                effectiveMatchRoles(rolesOfMatch(a.matchId), fromPool, series),
                a.refereeId!,
                `Match ${a.matchId}`
              );
        own = assertRefereeRoles(
          own,
          { kind: 'poolMatch', split: series !== null },
          `Match ${a.matchId}`
        );
        for (const r of own) refereeOf(r.refereeId);
        if (sameRefereeRoles(own, inherited)) own = [];
        const principal = principalOf(own.length ? own : inherited);
        const ref = principal ? refereeOf(principal) : undefined;
        pools = pools.map(p =>
          p.id === pool.id
            ? {
                ...p,
                matches: p.matches.map(m => (m.id === a.matchId ? { ...m, referee: ref } : m)),
              }
            : p
        );
        matchRoles.set(a.matchId, { list: own, principal });
      }
      continue;
    }
    const slot = slots.find(
      s =>
        s.matches.some(m => m.id === a.matchId) ||
        s.brackets.some(b => b.matches.some(m => m.id === a.matchId)) ||
        !!s.plate?.matches.some(m => m.id === a.matchId)
    );
    if (!slot) throw new CommandError('match_not_found', `Match introuvable : ${a.matchId}`);
    if (slot.matches.some(m => m.id === a.matchId)) {
      slot.matches = slot.matches.map(m => (m.id === a.matchId ? applyToTableau(m, a) : m));
    } else if (slot.plate?.matches.some(m => m.id === a.matchId)) {
      // Consolante (docs/adr/0078) : arbitre et piste comme un match du tableau
      slot.plate = {
        ...slot.plate,
        matches: slot.plate.matches.map(m => (m.id === a.matchId ? applyToTableau(m, a) : m)),
      };
    } else {
      slot.brackets = slot.brackets.map(b =>
        b.matches.some(m => m.id === a.matchId)
          ? { ...b, matches: b.matches.map(m => (m.id === a.matchId ? applyToTableau(m, a) : m)) }
          : b
      );
    }
    touched.add(slot);
  }

  const report = {
    dryRun: !!input.dryRun,
    pools: (input.pools ?? []).length,
    matches: (input.matches ?? []).length,
  };
  if (input.dryRun) return report;
  ctx.db.transaction(() => {
    for (const p of pools) if (poolWrites.has(p.id)) ctx.db.updatePool(p);
    for (const w of stripWrites) ctx.db.updateMatch(w.dbId, { strip: w.strip ?? undefined });
    // Arbitres (docs/adr/0083) : table, et principal dans pools / matches.referee_id
    for (const [poolId, roles] of poolRoles) writePoolRoles(ctx, comp.id, poolId, roles);
    for (const [targetId, w] of matchRoles)
      writeMatchRoles(ctx, comp.id, targetId, w.list, w.principal);
    let patch: Record<string, unknown> = { pools };
    for (const slot of touched) {
      const view = { ...session, ...patch };
      patch = {
        ...patch,
        ...slotPatch(view, slot, {
          tableauMatches: slot.matches,
          consolationBrackets: slot.brackets,
          ...(slot.plate ? { plate: slot.plate } : {}),
        }),
      };
    }
    writeSession(ctx, comp.id, patch);
  });
  emitSession(ctx, comp.id);
  return report;
}
