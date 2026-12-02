/**
 * BPM - Escrime - Codes courts des matchs de tableau d'une épreuve (#2476)
 * Lecture seule : règle du domaine (shared/domain/tableau/matchCode, teams/teamMatchCode)
 * appliquée à l'état (tableau unique ou tableaux des groupes, tableaux de classement) et à la
 * formule (« toutes les places », `placesUpTo`), comme l'écran. Servi aux tablettes, à l'écran
 * d'arène, à l'affichage public, au MCP et aux appareils de piste.
 * Licensed under GPL-3.0
 */
import type { Competition } from '../../../shared/types';
import { individualMatchCodes } from '../../../shared/domain/tableau/matchCode';
import { tableauPlacesUpToOf } from '../../../shared/domain/formula/formulaV2';
import { teamAllPlacesOf, teamMatchCoder } from '../../../shared/domain/teams/teamMatchCode';
import { closedStagesOf, currentTableauPhase } from './directEntries';
import { tableauSlots } from './groupTableaux';
import { tableauOf } from './teams';
import type { CommandContext } from './context';

/** Codes des matchs de tableau individuels, par identifiant de match */
export function individualTableauCodes(
  comp: Competition,
  session: Record<string, unknown>
): Map<string, string> {
  const next = currentTableauPhase(comp, session);
  const allPlaces = next ? next.allPlaces : !!comp.settings?.playAllPositions;
  const placesUpTo = tableauPlacesUpToOf(comp.settings, closedStagesOf(session));
  const out = new Map<string, string>();
  for (const slot of tableauSlots(comp, session))
    for (const [id, code] of individualMatchCodes(slot.matches, slot.brackets, {
      allPlaces,
      placesUpTo,
    }))
      out.set(id, code);
  return out;
}

/** Codes des rencontres de tableau par équipes, par identifiant de rencontre */
export function teamTableauCodes(ctx: CommandContext, comp: Competition): Map<string, string> {
  const out = new Map<string, string>();
  const main = ctx.db.teams.getTeamTableauMatches(comp.id, comp.id) as Array<{
    id: string;
    round: number | null;
    position: number | null;
  }>;
  if (main.length === 0) return out;
  // Tableau tiré (journal) : taille et équipes placées, exempts compris
  const plan = tableauOf(ctx, comp);
  const entrants = plan.slots.reduce((n, s) => n + (s.teamAId ? 1 : 0) + (s.teamBId ? 1 : 0), 0);
  const size = plan.size;
  const coder = teamMatchCoder(comp.id, size, entrants, teamAllPlacesOf(comp));
  for (const m of main) {
    const code = coder({ table: null, round: m.round, position: m.position });
    if (code) out.set(m.id, code);
  }
  for (const m of ctx.db.teams.getTeamClassificationMatches(comp.id)) {
    const code = coder({ table: m.tableId, round: m.round, position: m.position });
    if (code) out.set(m.id, code);
  }
  return out;
}

/** Codes de tous les matchs de tableau de l'épreuve (individuel ou équipes) */
export function tableauMatchCodes(
  ctx: CommandContext,
  comp: Competition,
  session: Record<string, unknown>
): Map<string, string> {
  return comp.isTeamEvent ? teamTableauCodes(ctx, comp) : individualTableauCodes(comp, session);
}
