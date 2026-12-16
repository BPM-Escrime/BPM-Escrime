/**
 * BPM - Escrime - Arbitres d'une rencontre avec leur rôle (docs/adr/0084) côté moteur : lecture
 * de la table referee_assignments, écriture dans la transaction de la commande, et superposition
 * des rôles sur les poules et les matchs lus (état de l'épreuve, export XML). Les règles sont
 * celles du domaine (shared/domain/referees/refereeRoles) ; l'état de session ne garde que les
 * principaux, projection écrite dans la même transaction.
 * Licensed under GPL-3.0
 */
import type {
  Match,
  Pool,
  Referee,
  RefereeAssignment,
  RefereeRoleEntry,
} from '../../../shared/types';
import type { CompetitionStateDTO } from '../../../shared/api/contract';
import type { ConsolationBracket, TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import type { PlateTableau } from '../../../shared/domain/tableau/plate';
import { isSplitPool } from '../../../shared/domain/pools/splitPool';
import {
  checkRefereeRoles,
  effectiveMatchRoles,
  normalizeRefereeRoles,
  principalIds,
  principalOf,
  type RefereeTarget,
} from '../../../shared/domain/referees/refereeRoles';
import { CommandError, type CommandContext } from './context';

/** Rencontre d'un match de tableau (tableau, classement, consolante, groupes) dans la table */
export const tableauTargetId = (competitionId: string, matchId: string): string =>
  `${competitionId}-${matchId}`;

/** Affectations d'une épreuve, par rencontre */
export interface RoleBook {
  pool(poolId: string): RefereeAssignment[];
  match(targetId: string): RefereeAssignment[];
}

export function readRoleBook(ctx: CommandContext, competitionId: string): RoleBook {
  const byTarget = new Map<string, RefereeAssignment[]>();
  for (const a of ctx.db.refereeAssignments?.listByCompetition(competitionId) ?? []) {
    const key = `${a.targetKind}:${a.targetId}`;
    const list = byTarget.get(key) ?? [];
    list.push({ refereeId: a.refereeId, role: a.role, strip: a.strip, position: a.position });
    byTarget.set(key, list);
  }
  return {
    pool: id => byTarget.get(`pool:${id}`) ?? [],
    match: id => byTarget.get(`match:${id}`) ?? [],
  };
}

/** Rencontre d'une poule, au sens des règles du domaine */
export const poolTarget = (pool: Pick<Pool, 'strips'>): RefereeTarget => ({
  kind: 'pool',
  strips: isSplitPool(pool) ? pool.strips!.length : 1,
});

/** Contrôle d'une liste par le domaine ; refus en erreur du contrat (docs/adr/0009) */
export function assertRefereeRoles(
  list: readonly RefereeAssignment[],
  target: RefereeTarget,
  label: string
): RefereeAssignment[] {
  const v = checkRefereeRoles(list, target);
  if (v) throw new CommandError(v.code, `${label} : ${v.message}`);
  return normalizeRefereeRoles(list);
}

/**
 * Arbitres d'une poule contrôlés : règles du domaine ; poule dédoublée, principaux alignés sur
 * les pistes sans trou (l'état de session les range par piste, docs/adr/0074 §5), assistants
 * rattachés à leur piste (docs/adr/0084 §1)
 */
export function assertPoolRoles(
  list: readonly RefereeAssignment[],
  pool: Pick<Pool, 'number' | 'strips'>,
  label: string
): RefereeAssignment[] {
  const roles = assertRefereeRoles(list, poolTarget(pool), label);
  if (isSplitPool(pool)) {
    // Principaux d'abord (liste rangée) : le i-ème tient la piste de rang i
    const hole = roles.filter(a => a.role === 'P').findIndex((a, i) => a.strip !== i);
    if (hole >= 0)
      throw new CommandError(
        'invalid_input',
        `${label} : choisir d’abord l’arbitre de la piste ${pool.strips![hole]} (un par piste, sans trou)`
      );
  }
  return roles;
}

/**
 * Rang de la piste d'un match dans sa poule dédoublée (docs/adr/0074 §5) ; null : poule
 * ordinaire ; -1 : piste hors de la poule
 */
export const seriesOf = (pool: Pick<Pool, 'strips'>, match: Pick<Match, 'strip'>): number | null =>
  isSplitPool(pool) ? pool.strips!.indexOf(match.strip ?? -1) : null;

/** Arbitres d'une poule (dans la transaction appelante) ; principal écrit dans pools.referee_id */
export function writePoolRoles(
  ctx: CommandContext,
  competitionId: string,
  poolId: string,
  list: readonly RefereeAssignment[]
): void {
  ctx.db.refereeAssignments.replace(competitionId, 'pool', poolId, normalizeRefereeRoles(list));
}

/**
 * Arbitres propres d'un match (dans la transaction appelante) ; `principal` : principal effectif
 * écrit dans matches.referee_id (match de poule qui reprend ceux de sa poule)
 */
export function writeMatchRoles(
  ctx: CommandContext,
  competitionId: string,
  targetId: string,
  list: readonly RefereeAssignment[],
  principal?: string | null
): void {
  ctx.db.refereeAssignments.replace(
    competitionId,
    'match',
    targetId,
    normalizeRefereeRoles(list),
    principal
  );
}

// ─── Lecture : rôles superposés aux poules et aux matchs ────────────────────

type Lite = { id: string; firstName: string; lastName: string };
const lite = (r: Lite): Lite => ({ id: r.id, firstName: r.firstName, lastName: r.lastName });

/** Arbitres d'une épreuve par identifiant */
export const refereeIndex = (ctx: CommandContext, competitionId: string): Map<string, Referee> =>
  new Map(ctx.db.getRefereesByCompetition(competitionId).map(r => [r.id, r]));

function roleEntries(
  list: readonly RefereeAssignment[],
  refs: ReadonlyMap<string, Referee>
): RefereeRoleEntry[] {
  return normalizeRefereeRoles(list).flatMap(a => {
    const r = refs.get(a.refereeId);
    return r ? [{ referee: lite(r), role: a.role, strip: a.strip }] : [];
  });
}

/** Principaux par piste, puis assistants : liste de compatibilité (`referees`, principal en tête) */
const compatIds = (list: readonly RefereeAssignment[]): string[] => [
  ...principalIds(list),
  ...normalizeRefereeRoles(list)
    .filter(a => a.role === 'A')
    .map(a => a.refereeId),
];

/**
 * Poules lues avec leurs arbitres de la table : `refereeRoles`, `referees` (principaux, puis
 * assistants) ; chaque match : ses arbitres propres, sinon ceux de sa poule (poule dédoublée :
 * le principal et les assistants de sa piste), et son principal en `referee`.
 */
export function poolsWithRoles(
  book: RoleBook,
  refs: ReadonlyMap<string, Referee>,
  pools: readonly Pool[]
): Pool[] {
  return pools.map(pool => {
    if (!pool || typeof pool !== 'object') return pool;
    const roles = book.pool(pool.id);
    const matches = (pool.matches ?? []).map(m => {
      const own = book.match(m.id);
      const eff = effectiveMatchRoles(own, roles, seriesOf(pool, m));
      const principal = principalOf(eff);
      return {
        ...m,
        referee: principal ? refs.get(principal) : undefined,
        refereeRoles: roleEntries(eff, refs),
      };
    });
    return {
      ...pool,
      referees: compatIds(roles).flatMap(id => refs.get(id) ?? []),
      refereeRoles: roleEntries(roles, refs),
      matches,
    };
  });
}

/** Matchs de tableau lus avec leurs arbitres de la table (`referees` : principal, puis assistants) */
export function tableauWithRoles(
  book: RoleBook,
  refs: ReadonlyMap<string, Referee>,
  competitionId: string,
  matches: readonly TableauMatch[]
): TableauMatch[] {
  return matches.map(m => {
    const roles = book.match(tableauTargetId(competitionId, m.id));
    const principal = principalOf(roles);
    const p = principal ? refs.get(principal) : undefined;
    return {
      ...m,
      referee: p ? lite(p) : null,
      referees: compatIds(roles).flatMap(id => {
        const r = refs.get(id);
        return r ? [lite(r)] : [];
      }),
      refereeRoles: roleEntries(roles, refs),
    };
  });
}

const bracketsWithRoles = (
  book: RoleBook,
  refs: ReadonlyMap<string, Referee>,
  competitionId: string,
  brackets: readonly ConsolationBracket[]
): ConsolationBracket[] =>
  brackets.map(b => ({ ...b, matches: tableauWithRoles(book, refs, competitionId, b.matches) }));

const plateWithRoles = (
  book: RoleBook,
  refs: ReadonlyMap<string, Referee>,
  competitionId: string,
  plate: PlateTableau
): PlateTableau => ({
  ...plate,
  matches: tableauWithRoles(book, refs, competitionId, plate.matches),
});

/** État de l'épreuve lu avec les arbitres de la table (getCompetitionState, docs/adr/0084 §5) */
export function stateWithRoles(
  ctx: CommandContext,
  competitionId: string,
  state: CompetitionStateDTO
): CompetitionStateDTO {
  const book = readRoleBook(ctx, competitionId);
  const refs = refereeIndex(ctx, competitionId);
  const groups = state.groupTableaux
    ? Object.fromEntries(
        Object.entries(state.groupTableaux).map(([g, t]) => [
          g,
          {
            ...t,
            tableauMatches: tableauWithRoles(book, refs, competitionId, t.tableauMatches ?? []),
            consolationBrackets: bracketsWithRoles(
              book,
              refs,
              competitionId,
              t.consolationBrackets ?? []
            ),
            ...(t.plate ? { plate: plateWithRoles(book, refs, competitionId, t.plate) } : {}),
          },
        ])
      )
    : undefined;
  return {
    ...state,
    pools: poolsWithRoles(book, refs, state.pools),
    poolHistory: state.poolHistory.map(round => poolsWithRoles(book, refs, round)),
    tableauMatches: tableauWithRoles(book, refs, competitionId, state.tableauMatches),
    consolationBrackets: bracketsWithRoles(book, refs, competitionId, state.consolationBrackets),
    ...(state.plate ? { plate: plateWithRoles(book, refs, competitionId, state.plate) } : {}),
    ...(groups ? { groupTableaux: groups } : {}),
  };
}

/**
 * Matchs arbitrés d'une épreuve (listRefereeMatches) avec leurs arbitres et rôles (docs/adr/0084
 * §5) : match de poule, arbitres propres sinon ceux de sa poule ; match de tableau, ceux de sa case.
 */
export function refereeMatchesWithRoles<R extends { matchId: string; refereeId: string | null }>(
  ctx: CommandContext,
  competitionId: string,
  rows: readonly R[],
  pools: readonly Pool[]
): Array<
  R & {
    referees: Array<{ refereeId: string; refereeName: string; role: RefereeAssignment['role'] }>;
  }
> {
  const book = readRoleBook(ctx, competitionId);
  const refs = refereeIndex(ctx, competitionId);
  const poolOf = new Map<string, Pool>();
  for (const p of pools) for (const m of p.matches ?? []) poolOf.set(m.id, p);
  return rows.map(row => {
    const pool = poolOf.get(row.matchId);
    const match = pool?.matches.find(m => m.id === row.matchId);
    const own = book.match(row.matchId);
    // La table seule fait foi (docs/adr/0084 §2), jamais la colonne recopiée
    const roles =
      pool && match
        ? effectiveMatchRoles(own, book.pool(pool.id), seriesOf(pool, match))
        : normalizeRefereeRoles(own);
    return {
      ...row,
      referees: roles.flatMap(a => {
        const r = refs.get(a.refereeId);
        return r
          ? [{ refereeId: r.id, refereeName: `${r.firstName} ${r.lastName}`.trim(), role: a.role }]
          : [];
      }),
    };
  });
}
