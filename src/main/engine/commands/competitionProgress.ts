/**
 * BPM - Escrime - Avancement des épreuves pour la carte d'accueil (#2533, docs/adr/0062)
 * Lit l'état projeté de chaque épreuve (competitionState) et le réduit à la règle du domaine
 * (shared/domain/progress). Une seule requête pour toutes les épreuves du poste.
 * Licensed under GPL-3.0
 */
import type { CompetitionProgressDTO } from '../../../shared/api/contractProgress';
import {
  competitionProgressOf,
  type CompetitionProgress,
  type ProgressInput,
} from '../../../shared/domain/progress/competitionProgress';
import type { Competition } from '../../../shared/types';
import type { CommandContext } from './context';
import { competitionState } from './competitionState';
import { readSession } from './sessionView';
import { teamsState } from './teams';

/** Entrée de la règle d'avancement tirée de l'état (null : épreuve jamais ouverte) */
export function progressInputOf(state: ReturnType<typeof competitionState>): ProgressInput | null {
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
    ...(state.teams
      ? { teams: { pool: state.teams.poolMatches, tableau: state.teams.tableauMatches } }
      : {}),
  };
}

/**
 * Avancement déjà calculé, par épreuve : relu tant que la révision du journal et celle de l'état
 * de session n'ont pas changé (ADR-0062, « bornée par la révision »).
 */
const caches = new WeakMap<
  CommandContext['db'],
  Map<string, { revision: number; sessionRevision: number; progress: CompetitionProgress }>
>();

/** Avancement de toutes les épreuves du poste, une ligne par épreuve */
export function listCompetitionProgress(ctx: CommandContext): CompetitionProgressDTO[] {
  // Cache par base ouverte : deux bases (tests, archives) ne partagent pas leurs résultats
  let cache = caches.get(ctx.db);
  if (!cache) {
    cache = new Map();
    caches.set(ctx.db, cache);
  }
  return ctx.db.getAllCompetitions().map((comp: Competition) => {
    const session = readSession(ctx, comp.id);
    const revision = ctx.db.eventLog.getRevision(comp.id);
    const sessionRevision = typeof session.revision === 'number' ? session.revision : 0;
    const hit = cache.get(comp.id);
    if (hit && hit.revision === revision && hit.sessionRevision === sessionRevision) {
      return { competitionId: comp.id, ...hit.progress };
    }
    const state = competitionState(session, comp, teamsState(ctx, comp));
    const progress = competitionProgressOf(progressInputOf(state));
    cache.set(comp.id, { revision, sessionRevision, progress });
    return { competitionId: comp.id, ...progress };
  });
}
