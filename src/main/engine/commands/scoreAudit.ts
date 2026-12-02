/**
 * BPM - Escrime - Auteur au journal des scores (score_audit_log) selon l'origine de la commande
 * Extrait de sport.ts : poules, tableau et barrage (docs/adr/0049) l'écrivent de même.
 * Licensed under GPL-3.0
 */
import type { CommandContext } from './context';

/**
 * Auteur au journal des scores (score_audit_log), selon l'origine de la commande : mêmes
 * valeurs qu'avant le passage par recordScore (écran « ui », tablette « referee » ou nom de
 * l'arbitre, appareil de piste « device », agent « mcp »).
 */
export function scoreAudit(ctx: CommandContext): {
  changedBy: string;
  reason?: string;
  refereeId?: string;
  refereeName?: string;
  ipAddress?: string;
} {
  const base = scoreAuditBase(ctx);
  const extra = ctx.scoreAudit;
  return {
    ...base,
    ...extra,
    // Nom de l'arbitre au journal des scores comme avant ; le journal d'épreuve n'a que l'id
    changedBy: extra?.refereeName || base.changedBy,
    reason: extra?.reason ?? base.reason,
  };
}

function scoreAuditBase(ctx: CommandContext): { changedBy: string; reason?: string } {
  const by = ctx.actor;
  switch (by?.source) {
    case 'screen':
      return { changedBy: 'ui' };
    case 'tablet':
      return { changedBy: 'referee', reason: 'arena_finish' };
    case 'cyrano':
    case 'opp2':
      return { changedBy: 'device', reason: 'arena_finish' };
    default:
      return { changedBy: 'mcp', reason: 'mcp_entry' };
  }
}
