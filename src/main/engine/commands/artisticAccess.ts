/**
 * Escrime artistique : qui lit et qui écrit quel bulletin (docs/adr/0097, EA-12a #2315).
 * Le droit d'écriture du contrat (`score:write_*`) dit qu'un compte peut saisir ; le lien juge →
 * compte du jury dit pour quel juge. Seul le poste local (fenêtre, MCP, moteur) saisit pour un
 * juge quelconque : un compte du réseau (tablette) ne touche que le bulletin du juge qui lui est
 * lié, et ne voit que sa propre note.
 * Licensed under GPL-3.0
 */
import type { ArtisticState } from '../../../shared/domain/artistic';
import { effectiveAccountV2 } from '../../../shared/domain/stations/accountsV2';
import { scopeCovers } from '../../../shared/domain/stations/permissions';
import { GROUPE_COMPETITION } from '../../../shared/api/contractDef';
import { CommandError, type CommandContext } from './context';

/**
 * Qui regarde : le poste local (aucune limite), un compte de la Direction technique (droit de
 * composer l'épreuve), ou un autre compte du réseau (juge lié ou non).
 */
export type ArtisticViewer =
  | { kind: 'station' }
  | { kind: 'directorate'; accountId: string; judgeId: string | null }
  | { kind: 'account'; accountId: string; judgeId: string | null };

const accountIdOf = (ctx: CommandContext): string | null =>
  ctx.actor?.source === 'station' && ctx.actor.author ? ctx.actor.author.split('@')[0] : null;

/** Juge du jury lié à ce compte, sinon null (un compte lié à un seul juge, ADR-0097 § 1) */
export function judgeOfAccount(state: ArtisticState, accountId: string): string | null {
  const accounts = state.jury?.accounts ?? {};
  return state.jury?.judgeIds.find(j => accounts[j] === accountId) ?? null;
}

/**
 * Compte de la Direction technique de cette épreuve : une permission du groupe « composer
 * l'épreuve » dont la portée couvre l'épreuve et qu'aucun retrait couvrant l'épreuve n'annule.
 */
function isDirectorate(ctx: CommandContext, accountId: string, competitionId: string): boolean {
  const account = ctx.station?.accounts?.get(accountId);
  if (!account) return false;
  const effective = effectiveAccountV2(account);
  const target = { competitionId };
  return effective.grants.some(
    g =>
      GROUPE_COMPETITION.includes(g.permission) &&
      scopeCovers(g.scope, target) &&
      !effective.withdrawals.some(
        w => w.permission === g.permission && scopeCovers(w.scope, target)
      )
  );
}

export function viewerOf(
  ctx: CommandContext,
  competitionId: string,
  state: ArtisticState
): ArtisticViewer {
  const accountId = accountIdOf(ctx);
  if (accountId === null) return { kind: 'station' };
  // Accès révoqué (compte supprimé) : le lien au juge ne vaut plus rien, en lecture comme en écriture
  if (ctx.station?.accounts && !ctx.station.accounts.get(accountId)) {
    throw new CommandError(
      'artistic_judge_forbidden',
      "Ce compte n'existe plus : l'accès à la saisie artistique est révoqué"
    );
  }
  const judgeId = judgeOfAccount(state, accountId);
  if (isDirectorate(ctx, accountId, competitionId)) {
    return { kind: 'directorate', accountId, judgeId };
  }
  return { kind: 'account', accountId, judgeId };
}

/** Écriture ou lecture d'un bulletin au nom d'un juge : le compte doit lui être lié (ADR-0097 § 2) */
export function requireOwnJudge(
  ctx: CommandContext,
  competitionId: string,
  state: ArtisticState,
  judgeId: string
): void {
  const viewer = viewerOf(ctx, competitionId, state);
  if (viewer.kind === 'station') return;
  // Un compte de la Direction lié à un juge (président-juge) saisit pour ce juge, pas pour un autre
  if (viewer.judgeId === judgeId) return;
  throw new CommandError(
    'artistic_judge_forbidden',
    `Ce compte n'est pas lié au juge ${judgeId} : le bulletin d'un autre juge est refusé`
  );
}

/**
 * Juges dont le viewer peut lire le détail des notes : tous (poste, Direction), le sien (juge
 * lié), aucun (compte sans lien). Sert à filtrer les notes individuelles (ADR-0097 § 3).
 */
export function visibleJudgeIds(viewer: ArtisticViewer): 'all' | ReadonlySet<string> {
  if (viewer.kind !== 'account') return 'all';
  return new Set(viewer.judgeId === null ? [] : [viewer.judgeId]);
}

export function keepJudges<T extends { judgeId: string }>(
  rows: readonly T[],
  visible: 'all' | ReadonlySet<string>
): T[] {
  return visible === 'all' ? [...rows] : rows.filter(r => visible.has(r.judgeId));
}
