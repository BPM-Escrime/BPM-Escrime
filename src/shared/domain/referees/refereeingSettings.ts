/**
 * BPM - Escrime - Réglages d'affectation des arbitres d'une épreuve (docs/adr/0014)
 * Résolution des valeurs par défaut et fusion d'une modification : une seule règle pour
 * l'écran, le moteur et le MCP. Rôles posés par l'affectation automatique (assistant, vidéo,
 * docs/adr/0084 §4) : `refereeing.roles`, qui remplace maxRefereesPerPool / maxRefereesPerMatch,
 * relus en compatibilité.
 * Licensed under GPL-3.0
 */
import type { RefereeingSettings, RefereeRole, RefereeRolesSettings } from '../../types';
import { DEFAULT_NEUTRALITY, type NeutralityRules } from './refereeMatching';

/** Rôles en plus du principal, résolus (docs/adr/0084 §4) */
export interface ResolvedRefereeRoles {
  /** Assistant en poules ; dans le tableau à partir du tour `fromRound` (null : jamais) */
  assistant: { pools: boolean; fromRound: number | null };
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

/** « Tout le tableau » (compatibilité de maxRefereesPerMatch) : tout tour est plus petit */
export const WHOLE_TABLEAU = Number.MAX_SAFE_INTEGER;

/** Anciens réglages d'expert, relus en compatibilité (docs/adr/0084 §4) */
export interface LegacyRefereeCounts {
  maxRefereesPerPool?: number | null;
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
 * Rôles effectifs : `roles` enregistré ; sinon compatibilité des anciens réglages (`≥ 2` :
 * assistant en poules, ou dans tout le tableau ; jamais de vidéo) ; sinon ni assistant ni vidéo.
 */
export function resolveRefereeRoles(
  roles?: RefereeRolesSettings | null,
  legacy?: LegacyRefereeCounts | null
): ResolvedRefereeRoles {
  if (roles) {
    return {
      assistant: {
        pools: roles.assistant?.pools ?? false,
        fromRound: roles.assistant?.fromRound ?? null,
      },
      video: { fromRound: roles.video?.fromRound ?? null },
    };
  }
  return {
    assistant: {
      pools: (legacy?.maxRefereesPerPool ?? 1) >= 2,
      fromRound: (legacy?.maxRefereesPerMatch ?? 1) >= 2 ? WHOLE_TABLEAU : null,
    },
    video: { fromRound: null },
  };
}

/** Un rôle demandé à partir du tour `fromRound` l'est-il pour ce tour (taille du tableau) ? */
const fromRoundReached = (fromRound: number | null, round: number): boolean =>
  fromRound !== null && round > 0 && round <= fromRound;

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
 * Fusion d'une modification partielle (neutralité et rôles champ par champ). Premiers rôles
 * enregistrés : ils partent de la compatibilité des anciens réglages (`legacy`).
 */
export function mergeRefereeing(
  current: RefereeingSettings | null | undefined,
  patch: RefereeingSettings,
  legacy?: LegacyRefereeCounts | null
): RefereeingSettings {
  const out: RefereeingSettings = { ...(current ?? {}) };
  if (patch.neutrality) out.neutrality = { ...(current?.neutrality ?? {}), ...patch.neutrality };
  if (patch.balance !== undefined) out.balance = patch.balance;
  if (patch.maxConsecutiveMatches !== undefined)
    out.maxConsecutiveMatches = patch.maxConsecutiveMatches;
  if (patch.minRestTimeMinutes !== undefined) out.minRestTimeMinutes = patch.minRestTimeMinutes;
  if (patch.roles) {
    const base = current?.roles ?? resolveRefereeRoles(null, legacy);
    out.roles = {
      assistant: { ...(base.assistant ?? {}), ...(patch.roles.assistant ?? {}) },
      video: { ...(base.video ?? {}), ...(patch.roles.video ?? {}) },
    };
  }
  return out;
}
