/**
 * BPM - Escrime - Avancement des épreuves pour la carte d'accueil (#2533, docs/adr/0062)
 * Lit l'état projeté de chaque épreuve (competitionState) et le réduit à la règle du domaine
 * (shared/domain/progress). Une seule requête pour toutes les épreuves du poste.
 * Licensed under GPL-3.0
 */
import type { CompetitionProgressDTO } from '../../../shared/api/contract';
import {
  competitionProgressOf,
  type ProgressInput,
} from '../../../shared/domain/progress/competitionProgress';
import type { Competition } from '../../../shared/types';
import type { CommandContext } from './context';
import { competitionState } from './competitionState';
import { readSession } from './sessionView';
import { teamsState } from './teams';

/** Entrée de la règle d'avancement tirée de l'état (null : épreuve jamais ouverte) */
function progressInputOf(state: ReturnType<typeof competitionState>): ProgressInput | null {
  if (!state) return null;
  const groups = Object.values(state.groupTableaux ?? {});
  return {
    currentPhase: state.currentPhase,
    currentPoolRound: state.currentPoolRound,
    pools: state.pools,
    barrages: state.barrages ?? [],
    tableaux: [
      ...(state.tableauMatches.length > 0 ? [state.tableauMatches] : []),
      ...groups.map(g => g.tableauMatches),
    ],
    consolations: [
      ...state.consolationBrackets.map(b => b.matches),
      ...groups.flatMap(g => g.consolationBrackets.map(b => b.matches)),
    ],
  };
}

/** Avancement de toutes les épreuves du poste, une ligne par épreuve */
export function listCompetitionProgress(ctx: CommandContext): CompetitionProgressDTO[] {
  return ctx.db.getAllCompetitions().map((comp: Competition) => {
    const state = competitionState(readSession(ctx, comp.id), comp, teamsState(ctx, comp));
    return { competitionId: comp.id, ...competitionProgressOf(progressInputOf(state)) };
  });
}
