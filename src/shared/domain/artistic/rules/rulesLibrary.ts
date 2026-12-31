/**
 * BPM - Escrime - Règlements officiels et copies personnalisées (docs/adr/0125 § 1, § 3, § 7).
 * Licensed under GPL-3.0
 */

import { listArtisticProfiles } from '../profiles';
import type { RulesProfile, UnconfirmedRulesTopic } from './rulesProfile.types';

/** Officiels au format générique : constantes figées du dépôt, livrées par le lot S5. */
export const OFFICIAL_RULES_PROFILES: readonly RulesProfile[] = [];

/** Identifiant d'un règlement livré avec BPM : officiel générique ou profil publié (docs/adr/0087). */
export function isOfficialRulesId(id: string): boolean {
  return [...OFFICIAL_RULES_PROFILES, ...listArtisticProfiles()].some(p => p.id === id);
}

/** Copie personnalisée : jamais officielle, règles non confirmées gardées telles quelles. */
export function personalRulesCopy(source: RulesProfile, id: string, name?: string): RulesProfile {
  return { ...source, id, name: name ?? source.name, builtin: false };
}

/** Règles non confirmées qu'une nouvelle version retirerait : seul un référent les lève. */
export function liftedUnconfirmedRules(
  before: RulesProfile,
  after: RulesProfile
): UnconfirmedRulesTopic[] {
  return before.unconfirmedRules.filter(topic => !after.unconfirmedRules.includes(topic));
}
