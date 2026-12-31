/**
 * BPM - Escrime - Profils de notation figés (docs/adr/0087). Un profil publié ne se modifie plus.
 * Licensed under GPL-3.0
 */

import type { ArtisticConfig, ArtisticProfile, ScoreFormulaId } from './artistic.types';

export function deepFreeze<T extends object>(o: T): T {
  for (const v of Object.values(o)) if (v && typeof v === 'object') deepFreeze(v);
  return Object.freeze(o);
}

export const LASER_ASL_FFE_2026_2027: ArtisticProfile = deepFreeze<ArtisticProfile>({
  id: 'laser-asl-ffe-2026-2027',
  version: '1',
  discipline: 'laser_choreography',
  scoreFormulaId: 'laser_nfj_2n1_n2',
  label: 'Sabre laser chorégraphié ASL-FFE 2026-2027',
  source: 'FFE/ASL, Livret 4 — Combat chorégraphié, saison 2026-2027, § 3 et 7',
  allowsN3: false,
  difficultyCoefficients: { simple: 0.8, complex: 0.9, advanced: 1 },
  phraseMax: 10,
  artisticCriteria: ['story', 'scenography', 'space', 'harmony', 'interpretation'],
  artisticCriterionMax: 10,
  bonusEnabled: false,
  extremesRemovalAllowed: true,
  minJudgesForExtremes: 5,
  unconfirmed: ['extremes_removal'],
  tieBreakers: ['no_penalty', 'n1', 'n2', 'jury'],
});

export const CLASSICAL_FFE_2024_V4_1: ArtisticProfile = deepFreeze<ArtisticProfile>({
  id: 'classical-ffe-2024-v4.1',
  version: '1',
  discipline: 'classical',
  scoreFormulaId: 'classical_two_programs',
  label: 'Escrime artistique classique FFE, règlement v4.1 (juin 2024)',
  source: 'FFE, Règlement des championnats d’escrime artistique, v4.1, juin 2024',
  allowsN3: false,
  difficultyCoefficients: { simple: 0.8, complex: 0.9, advanced: 1 },
  phraseMax: 10,
  artisticCriteria: ['scenario', 'staging', 'costumes', 'theatrical', 'physical', 'space'],
  artisticCriterionMax: 10,
  bonusEnabled: false,
  extremesRemovalAllowed: true,
  minJudgesForExtremes: 3,
  unconfirmed: ['extremes_removal', 'level_aggregation', 'free_criteria_scale'],
  tieBreakers: ['no_penalty', 'technical', 'jury'],
});

/** Proposition de jugement, non validée : tout résultat est provisoire (docs/adr/0124). */
export const LASER_ART_PROPOSAL_2026: ArtisticProfile = deepFreeze<ArtisticProfile>({
  id: 'laser-art-proposal-2026',
  version: '1',
  discipline: 'laser_artistic',
  scoreFormulaId: 'laser_elements_art20',
  label: 'Sabre laser artistique /20 (proposition 2026)',
  source: 'Proposition de jugement SL artistique, 2026 (non validée)',
  allowsN3: false,
  // Sans coefficient de difficulté : la valeur de base de l'élément le remplace
  difficultyCoefficients: { simple: 1, complex: 1, advanced: 1 },
  // Note d'un élément : niveau d'exécution en pour cent
  phraseMax: 100,
  artisticCriteria: ['composition', 'musicality', 'interpretation', 'flow', 'visualSpace'],
  artisticCriterionMax: 3,
  criterionStep: 0.5,
  technicalMax: 5,
  bonusEnabled: false,
  extremesRemovalAllowed: true,
  minJudgesForExtremes: 5,
  unconfirmed: ['draft_proposal', 'extremes_removal'],
  tieBreakers: ['no_penalty', 'n2', 'n1', 'jury'],
});

const PROFILES: readonly ArtisticProfile[] = [
  LASER_ASL_FFE_2026_2027,
  CLASSICAL_FFE_2024_V4_1,
  LASER_ART_PROPOSAL_2026,
];

export function listArtisticProfiles(): readonly ArtisticProfile[] {
  return PROFILES;
}

export function getArtisticProfile(id: string): ArtisticProfile | undefined {
  return PROFILES.find(p => p.id === id);
}

export type ConfigIssue =
  | 'unknown_profile'
  | 'n3_not_allowed'
  | 'formula_mismatch'
  | 'profile_mismatch'
  | 'formula_mismatch'
  | 'profile_mismatch';

/** Refuse une configuration que le profil n'autorise pas (N3 sur un profil officiel, etc.). */
export function checkArtisticConfig(config: ArtisticConfig): ConfigIssue | null {
  const profile = getArtisticProfile(config.profileId);
  if (!profile) return 'unknown_profile';
  if (config.n3Enabled === true && !profile.allowsN3) return 'n3_not_allowed';
  return null;
}

export class ArtisticConfigError extends Error {
  constructor(readonly issue: ConfigIssue) {
    super(issue);
  }
}

/** Refuse la configuration (lève) ; le profil reçu doit être celui de la config et porter la formule. */
export function assertArtisticConfig(config: ArtisticConfig, profile: ArtisticProfile): void {
  const issue = checkArtisticConfig(config);
  if (issue) throw new ArtisticConfigError(issue);
  if (profile.id !== config.profileId) throw new ArtisticConfigError('profile_mismatch');
}

/** Une fonction de notation n'accepte que le profil de sa formule. */
export function assertProfileFormula(profile: ArtisticProfile, formula: ScoreFormulaId): void {
  if (profile.scoreFormulaId !== formula) throw new ArtisticConfigError('formula_mismatch');
}
