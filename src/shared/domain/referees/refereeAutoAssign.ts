/**
 * BPM - Escrime - Affectation automatique des arbitres d'une épreuve (#1959)
 *
 * Construit les créneaux (une poule = un créneau par piste : un, ou N pour une poule dédoublée,
 * docs/adr/0074 §5 ; un match de tableau = un créneau, tour par tour) et résout chaque tour par
 * appariement optimal (refereeMatching). Les matchs d'un créneau reçoivent son arbitre.
 * Seconde passe (docs/adr/0084 §3) : après les principaux, une passe par rôle (A, puis V) avec
 * les arbitres restants du tour, mêmes règles ; un arbitre posé sur un tour, dans n'importe quel
 * rôle, n'est plus candidat pour ce tour. Au plus un A par poule, et par piste d'une poule
 * dédoublée (amendement du 2026-12-16) ; jamais de V en poule.
 * Licensed under GPL-3.0
 */

import type { Pool, Referee, RefereeRole } from '../../types';
import { entryRankOf } from '../fencers/entryRank';
import {
  MatchingReferee,
  MatchingSlot,
  neutralityConflicts,
  MatchingWeights,
  NeutralityCriterion,
  NeutralityRules,
  refereeLevelFromCategory,
  solveRefereeMatching,
} from './refereeMatching';
import { shareReferees } from './refereeGroups';
import { extraRolesForRound, type ResolvedRefereeRoles } from './refereeingSettings';

/** Rôle posé par la seconde passe */
export type ExtraRefereeRole = Exclude<RefereeRole, 'P'>;

/** Tireur vu par l'affectation : seuls club, nation et ligue comptent */
export interface AssignableFencer {
  club?: string | null;
  nationality?: string | null;
  region?: string | null;
}

/**
 * Match à arbitrer : match de poule (poolId) ou de tableau (round = taille du tour).
 * Couvre Match (base) et TableauMatch (écran du tableau, remplissage automatique).
 */
export interface AssignableMatch {
  id: string;
  poolId?: string | null;
  round?: number | null;
  /** Numéro du match (diagnostic) ; à défaut position + 1 */
  number?: number;
  position?: number;
  strip?: number | null;
  arena?: number | null;
  fencerA?: AssignableFencer | null;
  fencerB?: AssignableFencer | null;
}

export interface AutoAssignOptions {
  neutrality: NeutralityRules;
  weights?: Partial<MatchingWeights>;
  /** Matchs dont l'arbitre a été choisi à la main : conservé */
  lockedMatchIds?: ReadonlySet<string>;
  /** Affectations actuelles (pour les verrous) */
  current?: ReadonlyMap<string, Referee>;
  /** Arbitres occupés dans une autre épreuve de la journée */
  busyElsewhere?: ReadonlySet<string>;
  /** Matchs déjà arbitrés (rotation) : par défaut referee.assignedMatches */
  matchesToday?: ReadonlyMap<string, number>;
  /** Équilibrer la charge (poids rotation) */
  balance?: boolean;
  /**
   * Créneaux restés sans arbitre faute d'arbitres en nombre (pas de neutralité) : nouvelles
   * passes avec les mêmes arbitres, le moins chargé d'abord (un arbitre enchaîne plusieurs
   * poules). Faux par défaut : une passe, créneaux simultanés.
   */
  reuseReferees?: boolean;
  /**
   * Seconde passe (docs/adr/0084 §3-4) : assistant en poules, assistant et vidéo dans le tableau
   * selon le tour ; absent : principaux seulement
   */
  roles?: ResolvedRefereeRoles;
  /**
   * Arbitres déjà posés sur une rencontre du même tour, gardée telle quelle : ni assistant ni
   * vidéo dans ce tour (simultanéité, docs/adr/0084 §6)
   */
  busyInRound?: ReadonlySet<string>;
  /**
   * Arbitres des matchs de poule verrouillés : arbitre → créneaux où ils sont tenus
   * (`poolSlotKey`). Écartés des autres créneaux, candidats pour le leur (docs/adr/0084 §5)
   */
  heldSlots?: ReadonlyMap<string, ReadonlySet<string>>;
  /** Résolution commune de plusieurs épreuves (docs/adr/0114) : règles propres à chaque poule */
  poolOptions?: ReadonlyMap<string, PoolAssignOptions>;
}

export interface PoolAssignOptions {
  /** Épreuve de la poule : un arbitre n'enchaîne jamais des poules de deux épreuves */
  group: string;
  neutrality: NeutralityRules;
  /** Assistant demandé en poules */
  assistant: boolean;
  /** Arbitres écartés de cette épreuve */
  excluded: ReadonlySet<string>;
}

/** Créneau décrit pour l'affichage du diagnostic */
export interface SlotRef {
  kind: 'pool' | 'tableau';
  /** Numéro de poule, ou numéro de match de tableau */
  number: number;
  round?: number;
  /** Poule : son identifiant */
  poolId?: string;
  /** Match de tableau : son identifiant */
  matchId?: string;
}

export interface AutoAssignShortage {
  slots: SlotRef[];
  missing: number;
  compatible: Referee[];
  conflicts: { referee: Referee; slot: SlotRef; reasons: NeutralityCriterion[] }[];
}

export interface AutoAssignResult {
  assignments: Map<string, Referee>;
  shortages: AutoAssignShortage[];
  /** Seconde passe : arbitres en plus du principal, par match, dans l'ordre A, V */
  roleAssignments: Map<string, Array<{ role: ExtraRefereeRole; referee: Referee }>>;
  /** Créneaux restés sans assistant ou sans vidéo */
  roleShortages: Array<AutoAssignShortage & { role: ExtraRefereeRole }>;
}

const STRONG_ROUND = 4; // quarts de finale et au-delà

function poolStrengths(pools: Pool[]): Map<string, number> {
  // Moyenne des classements (plus petit = plus fort) ; sans classement : neutre
  const means = pools.map(p => {
    const ranks = p.fencers.map(entryRankOf).filter((r): r is number => r !== null);
    return {
      id: p.id,
      mean: ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : null,
    };
  });
  const ranked = means
    .filter(m => m.mean !== null)
    .sort((a, b) => (a.mean as number) - (b.mean as number));
  const out = new Map<string, number>();
  for (const m of means) out.set(m.id, 0.5);
  ranked.forEach((m, i) => out.set(m.id, ranked.length > 1 ? 1 - i / (ranked.length - 1) : 0.5));
  return out;
}

function tableauStrength(round: number | undefined): number {
  if (!round) return 0;
  if (round <= STRONG_ROUND) return 1;
  if (round <= 16) return 0.5;
  return 0;
}

/** Créneau d'une poule, ou d'une piste d'une poule dédoublée */
export const poolSlotKey = (poolId: string, strip: number | null): string =>
  strip === null ? `pool:${poolId}` : `pool:${poolId}:${strip}`;

export function autoAssignReferees<M extends AssignableMatch>(
  pendingMatches: M[],
  pools: Pool[],
  referees: Referee[],
  options: AutoAssignOptions
): AutoAssignResult {
  const locked = options.lockedMatchIds ?? new Set<string>();
  const current = options.current ?? new Map<string, Referee>();
  const refById = new Map(referees.map(r => [r.id, r]));
  const matchingRefs: MatchingReferee[] = referees.map(r => ({
    id: r.id,
    club: r.club,
    nationality: r.nationality,
    region: r.region,
    level: refereeLevelFromCategory(r.category),
    available: r.status !== 'unavailable' && !options.busyElsewhere?.has(r.id),
    matchesToday: options.matchesToday?.get(r.id) ?? r.assignedMatches ?? 0,
    maxMatchesPerDay: r.maxMatchesPerDay,
  }));
  const weights: Partial<MatchingWeights> = {
    ...(options.balance === false ? { load: 0 } : {}),
    ...options.weights,
  };

  const assignments = new Map<string, Referee>();
  const shortages: AutoAssignShortage[] = [];
  const roleAssignments: AutoAssignResult['roleAssignments'] = new Map();
  const roleShortages: AutoAssignResult['roleShortages'] = [];

  const toShortage = (
    sh: ReturnType<typeof solveRefereeMatching>['shortages'][number],
    slotRefs: Map<string, SlotRef>
  ): AutoAssignShortage => ({
    slots: sh.slotIds.map(id => slotRefs.get(id) as SlotRef),
    missing: sh.missing,
    compatible: sh.compatibleRefereeIds.map(id => refById.get(id) as Referee),
    conflicts: sh.conflicts.map(c => ({
      referee: refById.get(c.refereeId) as Referee,
      slot: slotRefs.get(c.slotId) as SlotRef,
      reasons: c.reasons,
    })),
  });

  const refOf = new Map(matchingRefs.map(r => [r.id, r]));
  const slotGroups = new Map<string, string>();
  /**
   * Un tour (créneaux simultanés) : principaux, puis une passe par rôle demandé (`extra`), avec
   * les arbitres que le tour n'a pas encore posés
   */
  const solve = (
    allSlots: MatchingSlot[],
    slotMatches: Map<string, M[]>,
    slotRefs: Map<string, SlotRef>,
    extra: Map<string, ExtraRefereeRole[]> = new Map()
  ) => {
    // Arbitres posés sur ce tour, tous rôles : plus candidats pour ce tour (docs/adr/0084 §3)
    const used = new Set<string>(options.busyInRound ?? []);
    const covered = solvePrincipals(allSlots, slotMatches, slotRefs, used);
    for (const role of ['A', 'V'] as const) {
      // Créneaux pourvus d'un principal seulement : jamais d'assistant sans principal
      const slots = allSlots
        .filter(sl => covered.has(sl.id) && extra.get(sl.id)?.includes(role))
        .map(sl => ({ ...sl, lockedRefereeId: null }));
      if (slots.length === 0) continue;
      const res = solveRefereeMatching(
        slots,
        matchingRefs.filter(r => !used.has(r.id)),
        { neutrality: options.neutrality, weights }
      );
      for (const [slotId, refId] of res.assignments) {
        const ref = refById.get(refId);
        if (!ref) continue;
        used.add(refId);
        for (const m of slotMatches.get(slotId) ?? [])
          roleAssignments.set(m.id, [...(roleAssignments.get(m.id) ?? []), { role, referee: ref }]);
      }
      for (const sh of res.shortages) roleShortages.push({ ...toShortage(sh, slotRefs), role });
    }
  };

  const solvePrincipals = (
    allSlots: MatchingSlot[],
    slotMatches: Map<string, M[]>,
    slotRefs: Map<string, SlotRef>,
    used: Set<string>
  ): Set<string> => {
    const covered = new Set<string>();
    // Arbitre → épreuve où il a déjà un créneau (résolution commune, docs/adr/0114)
    const groupOf = new Map<string, string>();
    const group = (slotId: string) => slotGroups.get(slotId);
    let slots = allSlots;
    // Moins d'arbitres que de créneaux à plusieurs épreuves : chacun son épreuve dès le départ
    if (options.reuseReferees && slotGroups.size > 0) {
      const free = matchingRefs.filter(r => r.available !== false);
      if (slots.length > free.length) {
        const byId = new Map(slots.map(sl => [sl.id, sl]));
        const share = shareReferees(
          slots.map(sl => ({ id: sl.id, group: slotGroups.get(sl.id) ?? '' })),
          free.map(r => r.id),
          (refereeId, slotId) => {
            const sl = byId.get(slotId)!;
            const ref = refOf.get(refereeId)!;
            if (sl.lockedRefereeId === refereeId) return true;
            if (sl.excludedRefereeIds?.has(refereeId)) return false;
            const rules = { ...options.neutrality, ...sl.neutrality };
            return neutralityConflicts(ref, sl, rules).length === 0;
          }
        );
        slots = slots.map(sl => {
          const other = [...share].filter(([, g]) => g !== slotGroups.get(sl.id)).map(([id]) => id);
          return {
            ...sl,
            excludedRefereeIds: new Set([...(sl.excludedRefereeIds ?? []), ...other]),
          };
        });
      }
    }
    let res: ReturnType<typeof solveRefereeMatching> | null = null;
    for (;;) {
      if (slots.length === 0) return covered;
      res = solveRefereeMatching(slots, matchingRefs, {
        neutrality: options.neutrality,
        weights,
      });
      for (const [slotId, refId] of res.assignments) {
        const ref = refById.get(refId);
        if (!ref) continue;
        used.add(refId);
        covered.add(slotId);
        const g = group(slotId);
        if (g !== undefined) groupOf.set(refId, g);
        for (const m of slotMatches.get(slotId) ?? []) assignments.set(m.id, ref);
        // Charge à jour pour la passe suivante (réutilisation seulement)
        const mr = options.reuseReferees ? refOf.get(refId) : undefined;
        if (mr) mr.matchesToday = (mr.matchesToday ?? 0) + 1;
      }
      const left = slots.filter(sl => !res!.assignments.has(sl.id));
      if (!options.reuseReferees || left.length === 0 || left.length === slots.length) break;
      slots = left.map(sl => {
        const other = [...groupOf].filter(([, g]) => g !== group(sl.id)).map(([id]) => id);
        return other.length
          ? { ...sl, excludedRefereeIds: new Set([...(sl.excludedRefereeIds ?? []), ...other]) }
          : sl;
      });
    }
    for (const sh of res.shortages) shortages.push(toShortage(sh, slotRefs));
    return covered;
  };

  const lockOf = (ms: M[]): string | null => {
    for (const m of ms) {
      if (locked.has(m.id)) {
        const r = current.get(m.id);
        if (r) return r.id;
      }
    }
    return null;
  };

  const heldElsewhere = (slotId: string) =>
    new Set(
      [...(options.heldSlots ?? [])]
        .filter(([, slots]) => !slots.has(slotId))
        .map(([refereeId]) => refereeId)
    );

  // Poules : un créneau par poule, une seule résolution
  const byPool = new Map<string, M[]>();
  const tableau = new Map<number, M[]>();
  for (const m of pendingMatches) {
    if (m.poolId && pools.some(p => p.id === m.poolId)) {
      const list = byPool.get(m.poolId) ?? [];
      list.push(m);
      byPool.set(m.poolId, list);
    } else if (!m.poolId) {
      const key = m.round ?? 0;
      const list = tableau.get(key) ?? [];
      list.push(m);
      tableau.set(key, list);
    }
  }

  const strengths = poolStrengths(pools.filter(p => byPool.has(p.id)));
  const poolSlots: MatchingSlot[] = [];
  const poolSlotMatches = new Map<string, M[]>();
  const poolSlotRefs = new Map<string, SlotRef>();
  const poolExtra = new Map<string, ExtraRefereeRole[]>();
  for (const pool of [...pools].sort((a, b) => a.number - b.number)) {
    const ms = byPool.get(pool.id);
    if (!ms) continue;
    // Poule dédoublée : un créneau par piste, ses matchs (série), neutralité sur toute la poule
    const strips = pool.strips && pool.strips.length > 1 ? pool.strips : [null];
    // Un arbitre sur une seule piste de la poule (docs/adr/0084 §1)
    const lockedHere = new Set<string>();
    const rules = options.poolOptions?.get(pool.id);
    for (const strip of strips) {
      const own = strip === null ? ms : ms.filter(m => m.strip === strip);
      if (own.length === 0) continue;
      const id = poolSlotKey(pool.id, strip);
      let lock = lockOf(own);
      if (lock && lockedHere.has(lock)) lock = null;
      if (lock) lockedHere.add(lock);
      poolSlots.push({
        id,
        clubs: pool.fencers.map(f => f.club),
        nationalities: pool.fencers.map(f => f.nationality),
        regions: pool.fencers.map(f => f.region),
        strength: strengths.get(pool.id),
        strip: strip ?? pool.strip ?? null,
        lockedRefereeId: lock,
        excludedRefereeIds: rules
          ? new Set([...heldElsewhere(id), ...rules.excluded])
          : heldElsewhere(id),
        neutrality: rules?.neutrality,
      });
      if (rules) slotGroups.set(id, rules.group);
      poolSlotMatches.set(id, own);
      poolSlotRefs.set(id, {
        kind: 'pool',
        number: pool.number,
        ...(rules ? { poolId: pool.id } : {}),
      });
      // Assistant en poules, un par piste d'une poule dédoublée ; jamais de V (docs/adr/0084 §3)
      if (rules?.assistant ?? options.roles?.assistant.pools) poolExtra.set(id, ['A']);
    }
  }
  solve(poolSlots, poolSlotMatches, poolSlotRefs, poolExtra);

  // Tableau : tour par tour, neutralité sur les deux tireurs du match
  for (const [round, ms] of [...tableau.entries()].sort((a, b) => b[0] - a[0])) {
    const slots: MatchingSlot[] = [];
    const slotMatches = new Map<string, M[]>();
    const slotRefs = new Map<string, SlotRef>();
    const extra = new Map<string, ExtraRefereeRole[]>();
    const roles = options.roles ? extraRolesForRound(options.roles, round) : [];
    for (const m of ms) {
      const id = `match:${m.id}`;
      const fencers = [m.fencerA, m.fencerB];
      slots.push({
        id,
        clubs: fencers.map(f => f?.club),
        nationalities: fencers.map(f => f?.nationality),
        regions: fencers.map(f => f?.region),
        strength: tableauStrength(round),
        strip: m.strip ?? m.arena ?? null,
        lockedRefereeId: lockOf([m]),
      });
      slotMatches.set(id, [m]);
      slotRefs.set(id, {
        kind: 'tableau',
        number: m.number ?? (m.position ?? 0) + 1,
        round: round || undefined,
        matchId: m.id,
      });
      if (roles.length) extra.set(id, roles);
    }
    solve(slots, slotMatches, slotRefs, extra);
  }

  return { assignments, shortages, roleAssignments, roleShortages };
}
