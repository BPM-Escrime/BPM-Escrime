/**
 * BPM - Escrime - Arbitres et pistes des poules et des matchs (#1980, docs/adr/0017)
 * assignMatches : organisation de l'épreuve écrite par le moteur (état de session, base),
 * plus par l'écran. Pas d'événement : l'affectation des arbitres a aussi d'autres chemins
 * (tablettes, moteur ADR-0014) ; elle sera journalisée quand ils passeront tous par ici
 * (ADR-0005). Même règle que l'écran pour l'arbitre principal d'une poule
 * (propagatePoolReferee).
 * Licensed under GPL-3.0
 */
import type { Pool, Referee } from '../../../shared/types';
import type { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import { isSplitPool, restripPool } from '../../../shared/domain/pools/splitPool';
import { withPoolReferees } from './poolReferees';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { readSession } from './sessionView';
import { emitSession, sessionPools, writeSession } from './sport';
import { cloneSlot, slotPatch, tableauSlots, type TableauSlot } from './groupTableaux';

export interface PoolAssignment {
  poolId: string;
  /** Piste ; null : aucune. Poule dédoublée : `strips` */
  strip?: number | null;
  /** Poule dédoublée (docs/adr/0074 §4) : autres pistes, même nombre */
  strips?: number[];
  /** Arbitres de la poule, principal en tête ([] : aucun) ; poule dédoublée : un par piste */
  refereeIds?: string[];
}

export interface MatchAssignment {
  matchId: string;
  /** Piste d'un match de tableau ; null : aucune */
  strip?: number | null;
  /** Arbitre principal ; null : aucun. Les arbitres secondaires d'un match de tableau restent */
  refereeId?: string | null;
}

export interface AssignMatchesInput {
  competitionId: string;
  pools?: PoolAssignment[];
  matches?: MatchAssignment[];
  dryRun?: boolean;
}

type RefLite = { id: string; firstName: string; lastName: string };
const lite = (r: Referee): RefLite => ({ id: r.id, firstName: r.firstName, lastName: r.lastName });

export function assignMatches(ctx: CommandContext, input: AssignMatchesInput) {
  const comp = getCompetitionOrThrow(ctx, input.competitionId);
  const session = readSession(ctx, comp.id);
  const referees = new Map(ctx.db.getRefereesByCompetition(comp.id).map(r => [r.id, r]));
  const refereeOf = (id: string): Referee => {
    const r = referees.get(id);
    if (!r) throw new CommandError('referee_not_found', `Arbitre introuvable : ${id}`);
    return r;
  };

  let pools: Pool[] = sessionPools(session);
  // Tableau unique ou tableaux des groupes (docs/adr/0024) : chacun réécrit s'il est touché
  const slots = tableauSlots(comp, session).map(cloneSlot);
  const touched = new Set<TableauSlot>();
  const poolWrites = new Set<string>();
  const matchWrites: Array<{ dbId: string; refereeId: string | null }> = [];
  const stripWrites: Array<{ dbId: string; strip: number | null }> = [];
  // Arbitres de la poule en base (lus par la journée : getAssignments, docs/adr/0074 §3)
  const refereeWrites = new Map<string, string[]>();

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
    if (a.refereeIds !== undefined) {
      const refs = a.refereeIds.map(refereeOf);
      // Poule dédoublée : un arbitre par piste, sans assistant (docs/adr/0074 §5)
      if (
        split &&
        (refs.length > next.strips!.length || new Set(a.refereeIds).size !== refs.length)
      )
        throw new CommandError(
          'invalid_input',
          `Poule ${pool.number} dédoublée : un arbitre par piste, ${next.strips!.length} au plus, sans doublon`
        );
      const { pool: withRefs, changes } = withPoolReferees(next, refs);
      next = withRefs;
      refereeWrites.set(
        pool.id,
        refs.map(r => r.id)
      );
      for (const c of changes) matchWrites.push({ dbId: c.matchId, refereeId: c.refereeId });
    }
    pools = pools.map(p => (p.id === pool.id ? next : p));
    poolWrites.add(pool.id);
  }

  const applyToTableau = (m: TableauMatch, a: MatchAssignment): TableauMatch => {
    let next: TableauMatch = { ...m };
    if (a.strip !== undefined) next = { ...next, arena: a.strip };
    if (a.refereeId !== undefined) {
      const principal = a.refereeId ? lite(refereeOf(a.refereeId)) : null;
      const others = (m.referees ?? []).slice(1).filter(r => r.id !== principal?.id);
      next = {
        ...next,
        referee: principal,
        referees: principal ? [principal, ...others] : others,
      };
      matchWrites.push({ dbId: `${comp.id}-${m.id}`, refereeId: a.refereeId });
    }
    return next;
  };

  for (const a of input.matches ?? []) {
    const pool = pools.find(p => p.matches.some(m => m.id === a.matchId));
    if (pool) {
      if (a.refereeId !== undefined) {
        const ref = a.refereeId ? refereeOf(a.refereeId) : undefined;
        pools = pools.map(p =>
          p.id === pool.id
            ? {
                ...p,
                matches: p.matches.map(m => (m.id === a.matchId ? { ...m, referee: ref } : m)),
              }
            : p
        );
        matchWrites.push({ dbId: a.matchId, refereeId: a.refereeId });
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
    for (const [poolId, ids] of refereeWrites) ctx.db.updatePoolReferees(poolId, ids);
    for (const w of stripWrites) ctx.db.updateMatch(w.dbId, { strip: w.strip ?? undefined });
    for (const w of matchWrites) {
      // Match de tableau absent de la base (jamais synchronisé) : l'état de session suffit
      try {
        ctx.db.updateMatch(w.dbId, { refereeId: w.refereeId });
      } catch {
        /* non bloquant */
      }
    }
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
