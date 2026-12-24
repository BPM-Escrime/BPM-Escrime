/**
 * BPM - Escrime - Réglages d'affectation des arbitres d'une épreuve (docs/adr/0014)
 * Résolution des valeurs par défaut et fusion d'une modification : une seule règle pour
 * l'écran, le moteur et le MCP. Rôles posés par l'affectation automatique (assistant, vidéo,
 * docs/adr/0084 §4) : `refereeing.roles`, qui remplace maxRefereesPerPool (plus lu) et
 * maxRefereesPerMatch (relu en compatibilité).
 * Licensed under GPL-3.0
 */
import type { RefereeingSettings, RefereeRole, RefereeRolesSettings } from '../../types';
import { DEFAULT_NEUTRALITY, type NeutralityRules } from './refereeMatching';

/** Tour à partir duquel un rôle est posé : taille du tour, `'all'` (tout le tableau), null (jamais) */
export type FromRound = number | typeof WHOLE_TABLEAU | null;

/** Rôles en plus du principal, résolus (docs/adr/0084 §4) */
export interface ResolvedRefereeRoles {
  /** Assistant en poules ; dans le tableau à partir du tour `fromRound` */
  assistant: { pools: boolean; fromRound: FromRound };
  /** Arbitre vidéo dans le tableau à partir du tour `fromRound` (null : jamais) */
  video: { fromRound: number | null };
}

export interface ResolvedRefereeing {
  neutrality: NeutralityRules;
  balance: boolean;
  maxConsecutiveMatches: number;
  minRestTimeMinutes: number;
  roles: ResolvedRefereeRoles;
}

/** Réglage absent : ni assistant ni vidéo (docs/adr/0084 §4) */
export const NO_EXTRA_ROLES: ResolvedRefereeRoles = {
  assistant: { pools: false, fromRound: null },
  video: { fromRound: null },
};

/**
 * « Tout le tableau » : compatibilité de maxRefereesPerMatch, rendue par la lecture seulement,
 * jamais écrite (le réglage enregistré garde `fromRound` absent, docs/adr/0084 §4)
 */
export const WHOLE_TABLEAU = 'all' as const;

/**
 * Ancien réglage d'expert relu en compatibilité (docs/adr/0084 §4) ; maxRefereesPerPool n'est
 * plus lu (amendement du 2026-12-16)
 */
export interface LegacyRefereeCounts {
  maxRefereesPerMatch?: number | null;
}

export const DEFAULT_REFEREEING: ResolvedRefereeing = {
  neutrality: DEFAULT_NEUTRALITY,
  balance: true,
  maxConsecutiveMatches: 3,
  minRestTimeMinutes: 15,
  roles: NO_EXTRA_ROLES,
};

/**
 * Rôles effectifs (docs/adr/0084 §4) : champs enregistrés ; absents : ni assistant ni vidéo,
 * sauf `assistant.fromRound` absent (jamais enregistré), qui relit maxRefereesPerMatch (`≥ 2` :
 * assistant dans tout le tableau, `'all'`). null enregistré : jamais.
 */
export function resolveRefereeRoles(
  roles?: RefereeRolesSettings | null,
  legacy?: LegacyRefereeCounts | null
): ResolvedRefereeRoles {
  const stored = roles?.assistant?.fromRound;
  return {
    assistant: {
      pools: roles?.assistant?.pools ?? false,
      fromRound:
        stored !== undefined
          ? stored
          : (legacy?.maxRefereesPerMatch ?? 1) >= 2
            ? WHOLE_TABLEAU
            : null,
    },
    video: { fromRound: roles?.video?.fromRound ?? null },
  };
}

/**
 * Tours proposés par l'écran pour « à partir du tour » (taille du tableau, 8 = quarts), du plus
 * grand au plus petit
 */
export const ROLE_ROUND_CHOICES = [64, 32, 16, 8, 4, 2] as const;

/**
 * Valeur écrite par l'écran pour « tout le tableau » : une taille au-dessus de tout tableau, donc
 * un entier (le réglage enregistré n'écrit jamais `'all'`, docs/adr/0084 §4)
 */
export const WHOLE_TABLEAU_ROUND = 1024;

/** Choix de l'écran pour un tour de départ : `never`, `all` ou la taille du tour (« 8 ») */
export function fromRoundChoice(fromRound: FromRound | undefined): string {
  if (fromRound === null || fromRound === undefined) return 'never';
  if (fromRound === WHOLE_TABLEAU || fromRound > ROLE_ROUND_CHOICES[0]) return 'all';
  return String(fromRound);
}

/** Tour de départ enregistré pour un choix de l'écran (null : jamais) */
export function fromRoundOfChoice(choice: string): number | null {
  if (choice === 'never') return null;
  if (choice === 'all') return WHOLE_TABLEAU_ROUND;
  const n = Number(choice);
  return Number.isInteger(n) && n >= 2 ? n : null;
}

/** Un rôle demandé à partir du tour `fromRound` l'est-il pour ce tour (taille du tableau) ? */
const fromRoundReached = (fromRound: FromRound, round: number): boolean =>
  fromRound === WHOLE_TABLEAU || (fromRound !== null && round > 0 && round <= fromRound);

/** Rôles en plus du principal pour un match de tableau du tour `round`, dans l'ordre A, V */
export function extraRolesForRound(
  roles: ResolvedRefereeRoles,
  round: number
): Array<Exclude<RefereeRole, 'P'>> {
  const out: Array<Exclude<RefereeRole, 'P'>> = [];
  if (fromRoundReached(roles.assistant.fromRound, round)) out.push('A');
  if (fromRoundReached(roles.video.fromRound, round)) out.push('V');
  return out;
}

/** Réglages effectifs : enregistrés, sinon défauts ; `legacy` : anciens réglages d'expert */
export function resolveRefereeing(
  settings?: RefereeingSettings | null,
  legacy?: LegacyRefereeCounts | null
): ResolvedRefereeing {
  return {
    neutrality: { ...DEFAULT_REFEREEING.neutrality, ...(settings?.neutrality ?? {}) },
    balance: settings?.balance ?? DEFAULT_REFEREEING.balance,
    maxConsecutiveMatches:
      settings?.maxConsecutiveMatches ?? DEFAULT_REFEREEING.maxConsecutiveMatches,
    minRestTimeMinutes: settings?.minRestTimeMinutes ?? DEFAULT_REFEREEING.minRestTimeMinutes,
    roles: resolveRefereeRoles(settings?.roles, legacy),
  };
}

/**
 * Fusion d'une modification partielle (neutralité et rôles champ par champ). Rien n'est déduit
 * des anciens réglages : la compatibilité se relit (resolveRefereeRoles), jamais écrite.
 */
export function mergeRefereeing(
  current: RefereeingSettings | null | undefined,
  patch: RefereeingSettings
): RefereeingSettings {
  const out: RefereeingSettings = { ...(current ?? {}) };
  if (patch.neutrality) out.neutrality = { ...(current?.neutrality ?? {}), ...patch.neutrality };
  if (patch.balance !== undefined) out.balance = patch.balance;
  if (patch.maxConsecutiveMatches !== undefined)
    out.maxConsecutiveMatches = patch.maxConsecutiveMatches;
  if (patch.minRestTimeMinutes !== undefined) out.minRestTimeMinutes = patch.minRestTimeMinutes;
  if (patch.trainees !== undefined) out.trainees = [...new Set(patch.trainees)];
  if (patch.roles) {
    const base = current?.roles ?? {};
    const assistant = { ...(base.assistant ?? {}), ...(patch.roles.assistant ?? {}) };
    const video = { ...(base.video ?? {}), ...(patch.roles.video ?? {}) };
    out.roles = {
      ...(Object.keys(assistant).length ? { assistant } : {}),
      ...(Object.keys(video).length ? { video } : {}),
    };
  }
  return out;
}
