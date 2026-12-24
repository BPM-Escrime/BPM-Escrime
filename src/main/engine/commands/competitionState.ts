/**
 * BPM - Escrime - État de l'épreuve exposé par le contrat (#1980, docs/adr/0017, étape 4a)
 * Projection tenue par le moteur dans session_state, lue par getCompetitionState : l'écran la
 * relit quand le journal avance au lieu de relire le bloc par sa propre API.
 * Licensed under GPL-3.0
 */
import { tableauStagesOf } from '../../../shared/domain/tableau/tableauStage';
import { splitHistoryOf } from '../../../shared/domain/formula/splitPlan';
import type { CompetitionStateDTO } from '../../../shared/api/contract';
import type { Competition } from '../../../shared/types';
import type { TeamsStateDTO } from '../../../shared/api/contractTeams';
import { sessionGroupTableaux } from '../../../shared/domain/ranking/splitGroups';
import { poolWavesOf } from '../../../shared/domain/pools/waves';
import { groupTableauxView } from './groupTableaux';
import { tableauDrawStateOf } from '../../../shared/domain/tableau/tableauDraw';
import { barragesStateOf } from '../../../shared/domain/ranking/barrage';
import { plateRanking, plateStateOf } from '../../../shared/domain/tableau/plate';
import {
  competitionProgressOf,
  type ProgressInput,
} from '../../../shared/domain/progress/competitionProgress';
import { formulaEndOf, isLastPhaseSettled } from '../../../shared/domain/progress/competitionEnd';
import { resolveCompetitionSettings } from '../../../shared/domain/formula/customFormulaSettings';
import { PHASE } from './sport';

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const isString = (v: unknown): v is string => typeof v === 'string';

/** Numéros des phases d'une épreuve par équipes (useCompetitionSession, jamais renumérotés) */
const TEAM_PHASE = { checkin: 0, teams: 10, teampool: 11, teamtableau: 12 } as const;

/**
 * Phase d'une épreuve par équipes, déduite de ses tables : tableau tiré, poules tirées, équipes
 * inscrites. Borne l'onglet rouvert par le poste (posteUiState) ; l'écran n'écrit plus la phase
 */
function teamPhase(teams: TeamsStateDTO): number {
  if (teams.tableauMatches.length > 0) return TEAM_PHASE.teamtableau;
  if (teams.poolMatches.length > 0) return TEAM_PHASE.teampool;
  return teams.teams.length > 0 ? TEAM_PHASE.teams : TEAM_PHASE.checkin;
}

/** Entrée de la règle d'avancement tirée de l'état (null : épreuve jamais ouverte) */
export function progressInputOf(state: CompetitionStateDTO | null): ProgressInput | null {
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
      // Consolante (docs/adr/0078) : la phase du tableau reste ouverte jusqu'à sa fin
      ...(state.plate ? [state.plate.matches] : []),
      ...groups.flatMap(g => (g.plate ? [g.plate.matches] : [])),
    ],
    ...(state.teams
      ? { teams: { pool: state.teams.poolMatches, tableau: state.teams.tableauMatches } }
      : {}),
  };
}

/**
 * Phase relue d'une épreuve individuelle dont la formule s'arrête aux poules : « résultats » dès
 * que le dernier tour est réglé, jamais écrite (docs/adr/0073, ADR-0017 §4 amendée). Un score
 * effacé ou un tireur réintégré la ramène aux poules sans écriture.
 */
function deducedPhase(state: CompetitionStateDTO, comp: Competition): number {
  const end = formulaEndOf(resolveCompetitionSettings(comp.weapon, comp.settings));
  const progress = competitionProgressOf(progressInputOf(state));
  return isLastPhaseSettled(progress, end) ? PHASE.results : state.currentPhase;
}

/**
 * État d'une épreuve à partir du bloc de session ; null si l'épreuve n'a jamais été ouverte.
 * Tableaux séparés après les poules (docs/adr/0024) : un tableau par groupe dans
 * groupTableaux, tableau repris de la racine compris (rangé sous son groupe).
 */
export function competitionState(
  session: Record<string, unknown>,
  comp?: Competition,
  /** Épreuve par équipes : bloc lu dans les tables des équipes (docs/adr/0024) */
  teams?: TeamsStateDTO | null
): CompetitionStateDTO | null {
  // Jamais ouverte : pas d'état. Épreuve par équipes : l'état vient des tables des équipes,
  // écrites par les commandes seules ; il existe dès la création (docs/adr/0024, lot N)
  if (Object.keys(session).length === 0 && !teams) return null;
  const groups = comp ? groupTableauxView(comp, session) : null;
  // Tableau repris lu dans son groupe : la racine ne le montre plus
  const rootMoved =
    !!groups &&
    Array.isArray(session.tableauMatches) &&
    session.tableauMatches.length > 0 &&
    Object.values(groups).some(g => g.tableauMatches === session.tableauMatches);
  const plate = plateStateOf(session.plate);
  const ui = (session.uiState ?? {}) as { currentPoolRound?: number };
  const prep = session.poolPrepParams as CompetitionStateDTO['poolPrepParams'];
  const state: CompetitionStateDTO = {
    currentPhase: Math.max(
      typeof session.currentPhase === 'number' ? session.currentPhase : 0,
      teams ? teamPhase(teams) : 0
    ),
    pools: arr(session.pools),
    poolHistory: arr(session.poolHistory),
    appelHistory: arr(session.appelHistory),
    overallRanking: arr(session.overallRanking),
    tableauMatches: rootMoved ? [] : arr(session.tableauMatches),
    finalResults: rootMoved ? [] : arr(session.finalResults),
    consolationBrackets: rootMoved ? [] : arr(session.consolationBrackets),
    // Consolante du tableau unique (docs/adr/0078) ; groupes : dans groupTableaux
    ...(plate && !rootMoved ? { plate, plateRanking: plateRanking(plate) } : {}),
    // Tour courant : l'écran le range dans uiState, le moteur au premier niveau
    currentPoolRound: Number(ui.currentPoolRound ?? session.currentPoolRound ?? 1) || 1,
    skipPoolPhase: session.skipPoolPhase === true,
    ...(typeof session.poolsLaunched === 'boolean' ? { poolsLaunched: session.poolsLaunched } : {}),
    ...(typeof session.remoteArenaCount === 'number'
      ? { remoteArenaCount: session.remoteArenaCount }
      : {}),
    ...(session.rapieres ? { rapieres: session.rapieres as CompetitionStateDTO['rapieres'] } : {}),
    ...(session.waves ? { waves: poolWavesOf(session as Parameters<typeof poolWavesOf>[0]) } : {}),
    ...(prep ? { poolPrepParams: prep } : {}),
    // Préparation figée des poules lancées (docs/adr/0066)
    ...(session.poolPreparation
      ? { poolPreparation: session.poolPreparation as CompetitionStateDTO['poolPreparation'] }
      : {}),
    // Étapes closes (tableau arrêté, docs/adr/0037) : classement final de l'écran
    ...(Array.isArray(session.stageHistory) && session.stageHistory.length > 0
      ? { stageHistory: tableauStagesOf(session.stageHistory) }
      : {}),
    // Ordre d'entrée figé au premier tirage (entrées directes par rang d'entrée, docs/adr/0048)
    ...(Array.isArray(session.entryOrder)
      ? { entryOrder: (session.entryOrder as unknown[]).filter(isString) }
      : {}),
    // Barrages des ex aequo (docs/adr/0049) : un par coupe, poules de barrage affichées par l'écran
    ...(barragesStateOf(session).length > 0 ? { barrages: barragesStateOf(session) } : {}),
    // Scission de la formule (docs/adr/0039) : compétitions filles créées par splitCompetition
    ...(splitHistoryOf(session.splitHistory).length > 0
      ? { splitHistory: splitHistoryOf(session.splitHistory) }
      : {}),
    // Tableaux séparés après les poules (docs/adr/0024) : onglets de l'écran (lot A2)
    ...(groups
      ? { groupTableaux: groups }
      : session.groupTableaux && Object.keys(sessionGroupTableaux(session)).length > 0
        ? { groupTableaux: sessionGroupTableaux(session) }
        : {}),
    // Tirage du tableau unique ou du tableau d'équipes (docs/adr/0045) ; groupes : groupTableaux
    ...(tableauDrawStateOf(session.tableauDraw) && !rootMoved
      ? { tableauDraw: tableauDrawStateOf(session.tableauDraw)! }
      : {}),
    // Épreuve par équipes (docs/adr/0024) : équipes, rencontres, relais ; null : individuelle
    ...(teams !== undefined ? { teams } : {}),
  };
  // Épreuve individuelle : fin d'une formule sans suite (docs/adr/0073) ; équipes : teamPhase
  if (comp && !teams) state.currentPhase = Math.max(state.currentPhase, deducedPhase(state, comp));
  return state;
}
