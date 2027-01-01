/**
 * BPM - Escrime - Liens d'un juge du jury : compte du poste (docs/adr/0097 § 1), arbitre inscrit à
 * l'épreuve (docs/adr/0127 § 8). Identifiants seulement.
 * Licensed under GPL-3.0
 */
import { CommandError, type CommandContext } from './context';

/**
 * Liens d'un juge du jury à un compte (ADR-0097 § 1) ou à un arbitre (ADR-0127 § 8) : un par juge, un
 * juge par compte ou par arbitre
 */
export function judgeLinksOf(
  judgeIds: readonly string[],
  links: ReadonlyArray<readonly [judgeId: string, targetId: string]>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [judgeId, targetId] of links) {
    if (!judgeIds.includes(judgeId)) {
      throw new CommandError('artistic_judge_not_in_jury', `Juge absent du jury : ${judgeId}`);
    }
    if (out[judgeId] !== undefined || Object.values(out).includes(targetId)) {
      throw new CommandError(
        'artistic_jury_link_invalid',
        `Lien en double : un compte et un arbitre par juge, un juge par compte et par arbitre (${judgeId})`
      );
    }
    out[judgeId] = targetId;
  }
  return out;
}

/** Arbitre de chaque juge nommé : inscrit à l'épreuve, sinon `referee_not_found` */
export function refereeLinksOf(
  ctx: CommandContext,
  competitionId: string,
  judgeIds: readonly string[],
  links: ReadonlyArray<{ judgeId: string; refereeId: string }>
): Record<string, string> {
  const out = judgeLinksOf(
    judgeIds,
    links.map(l => [l.judgeId, l.refereeId])
  );
  const known = new Set(ctx.db.getRefereesByCompetition(competitionId).map(r => r.id));
  const unknown = Object.values(out).find(r => !known.has(r));
  if (unknown !== undefined) {
    throw new CommandError('referee_not_found', `Arbitre introuvable : ${unknown}`);
  }
  return out;
}
