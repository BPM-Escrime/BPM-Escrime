/**
 * Escrime artistique : contrôles communs aux commandes (profil posé, prestation ouverte, juge du jury,
 * programme et motif de carton, autorité du président par code).
 * Licensed under GPL-3.0
 */
import {
  getArtisticProfile,
  isPerformanceOpen,
  penaltyReasonsOf,
  programsOf,
  rulesOf,
  rulesReasonsOf,
  rulesScaleOf,
  type ArtisticState,
  type LabelledReason,
  type PerformanceStatus,
} from '../../../shared/domain/artistic';
import { juryAuthorOf, juryJudgeOf } from './artisticAccess';
import { CommandError, type CommandContext } from './context';

/** Règlement générique de l'épreuve ; null : profil publié ou aucun profil */
export function genericRulesOf({ profile: config }: ArtisticState) {
  const rules = config ? rulesOf(config) : undefined;
  if (!config || !rules) return null;
  const profile = rulesScaleOf(rules, config.rulesRevision);
  return { profile, rules, reasons: rulesReasonsOf(rules) };
}

export function requireProfile(state: ArtisticState) {
  const generic = genericRulesOf(state);
  if (generic) return generic;
  const config = state.profile;
  const profile = config && !config.rules ? getArtisticProfile(config.profileId) : undefined;
  if (!profile) {
    throw new CommandError('artistic_profile_not_set', 'Profil de notation non posé');
  }
  const reasons: readonly LabelledReason[] = penaltyReasonsOf(profile.scoreFormulaId);
  return { profile, rules: null, reasons };
}

export function requireOpen(status: PerformanceStatus) {
  if (!isPerformanceOpen(status)) {
    throw new CommandError('artistic_performance_closed', 'Prestation validée, publiée ou sortie');
  }
}

/** Juge du jury : seul un juge composé signale (docs/adr/0090) */
export function requireJuror(state: ArtisticState, judgeId: string) {
  if (!state.jury?.judgeIds.includes(judgeId)) {
    throw new CommandError('artistic_judge_not_in_jury', `Juge absent du jury : ${judgeId}`);
  }
}

/** Programme de la formule et motif du catalogue : signalement et vote (docs/adr/0090 § 2) */
export function requireFault(
  state: ArtisticState,
  { program, reason }: { program: string; reason: string }
) {
  const { profile } = requireProfile(state);
  if (!(programsOf(profile.scoreFormulaId) as string[]).includes(program)) {
    throw new CommandError('artistic_program_invalid', `Programme non prévu : ${program}`);
  }
  requireReason(state, reason);
}

/** Programme d'un passage (docs/adr/0127 § 6) : un règlement à un seul programme n'en a pas */
export function requirePassageProgram(state: ArtisticState, program: string) {
  const programs: string[] = programsOf(requireProfile(state).profile.scoreFormulaId);
  if (programs.length < 2 || !programs.includes(program)) {
    throw new CommandError('artistic_program_invalid', `Passage non prévu : ${program}`);
  }
}

export function requireReason(state: ArtisticState, reason: string) {
  if (!requireProfile(state).reasons.some(r => r.code === reason)) {
    throw new CommandError('artistic_penalty_reason_invalid', `Motif inconnu : ${reason}`);
  }
}

/**
 * Autorité d'une décision d'incident. Juré connecté par code : seul le président du jury tranche
 * et lit la délibération ; l'autorité journalisée est son auteur `jury:<judgeId>`, jamais la valeur
 * envoyée (ADR-0098 §§ 4 et 5). Poste et comptes : l'autorité déclarée.
 */
export function juryAuthority(ctx: CommandContext, state: ArtisticState, declared: string): string {
  const judge = juryJudgeOf(ctx);
  if (judge === null) return declared;
  if (!state.jury || state.jury.presidentId !== judge) {
    throw new CommandError(
      'artistic_judge_forbidden',
      'Seul le président du jury voit la délibération et tranche les incidents'
    );
  }
  return juryAuthorOf(judge);
}
