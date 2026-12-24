/**
 * BPM - Escrime - Entrées directes et effectif cible lus dans l'état de session (docs/adr/0048)
 * Les règles sont dans le domaine (shared/domain/formula/directEntries) ; ici, leur contexte :
 * tours joués ou en cours, tableaux arrêtés clos, ordre d'entrée figé au premier tirage
 * (`entryOrder`, état de session, sans événement : la composition des poules et des tableaux
 * est déjà au journal).
 * Licensed under GPL-3.0
 */
import {
  Weapon,
  type Competition,
  type Fencer,
  type Pool,
  type PoolRanking,
} from '../../../shared/types';
import {
  currentTableauRef,
  phaseSettings,
  type TableauPhase,
} from '../../../shared/domain/formula/formulaV2';
import {
  directEntrantsAfterStages,
  directFromPhase,
  entrantQualifiers,
  entryContextOf,
  entryOrderIssue,
  hasDirectEntries,
  initialEntryOrder,
  isPresentFencer,
  isEntryTableau,
  phaseEntrants,
  poolEntryOrder,
  poolPhaseIndex,
  poolRoundEntrants,
  tableauEntriesOf,
  type EntryContext,
  type TableauEntries,
} from '../../../shared/domain/formula/directEntries';
import { sortByEntryRank } from '../../../shared/domain/tableau/tableauDraw';
import { seedFencersFromRanking } from '../../../shared/domain/pools/poolRounds';
import { barragesStateOf } from '../../../shared/domain/ranking/barrage';
import { tableauStagesOf } from '../../../shared/domain/tableau/tableauStage';
import {
  abandonLastPlacements,
  type AbandonLastPlacement,
} from '../../../shared/domain/ranking/abandonLast';
import { CommandError, type CommandContext } from './context';
import { readSession } from './sessionView';

type Session = Record<string, unknown>;

const poolsOf = (v: unknown): Pool[] => (Array.isArray(v) ? (v as Pool[]) : []);

/** Tableaux arrêtés clos (ADR-0037) */
export const closedStagesOf = (session: Session): number =>
  tableauStagesOf(session.stageHistory).length;

/** Contexte des entrées directes : tours joués et tour en cours, étapes closes, ordre figé */
export function sessionEntryContext(
  comp: Competition,
  session: Session,
  fencers: readonly Fencer[]
): EntryContext | null {
  const formula = comp.settings?.formula;
  if (!formula) return null;
  const pools = poolsOf(session.pools);
  const history = Array.isArray(session.poolHistory) ? (session.poolHistory as Pool[][]) : [];
  return entryContextOf({
    formula,
    fencers,
    entryOrder: session.entryOrder,
    // Tour en cours : poules tirées, pas encore archivées
    rounds: pools.length > 0 ? [...history, pools] : history,
    stages: tableauStagesOf(session.stageHistory),
    isLaserSabre: comp.weapon === Weapon.LASER,
    // Barrage à la borne d'une entrée directe (docs/adr/0049)
    barrages: barragesStateOf(session),
  });
}

/** Entrées du tableau à tirer (blocs, effectif cible, restants du tableau arrêté) ; undefined : aucune */
export function sessionTableauEntries(
  comp: Competition,
  session: Session,
  fencers: readonly Fencer[]
): TableauEntries | undefined {
  const formula = comp.settings?.formula;
  const stages = closedStagesOf(session);
  if (!isEntryTableau(formula, stages)) return undefined;
  const ctx = sessionEntryContext(comp, session, fencers);
  if (!ctx) return undefined;
  return tableauEntriesOf({
    formula,
    closedStages: stages,
    ctx,
    overallRanking: Array.isArray(session.overallRanking)
      ? (session.overallRanking as PoolRanking[])
      : [],
    stages: tableauStagesOf(session.stageHistory),
  });
}

/**
 * Tireurs du tour de poules `round` d'une formule à entrées directes (blocs, réservés écartés) ;
 * null : tirage habituel
 */
export function sessionPoolEntrants(
  comp: Competition,
  session: Session,
  round: number,
  candidates: Fencer[],
  all: readonly Fencer[],
  qualifiers: PoolRanking[] | null
): Fencer[] | null {
  const ctx = sessionEntryContext(comp, session, all);
  if (!ctx) return null;
  return poolRoundEntrants({
    formula: comp.settings?.formula,
    round,
    candidates,
    ctx,
    qualifiers,
  });
}

/**
 * Tireurs du tour de poules `round` dans l'ordre du serpentin, même lecture que l'écran
 * (getSeededCheckedInFencers) : entrées directes en tête (ADR-0048), sinon classement du tour
 * précédent (`seed`), sinon ordre d'entrée de l'épreuve figé au premier tirage (`entryOrder`,
 * ex aequo et non classés tirés au sort, FIE o.68.1 ; pointés après le gel tirés à la suite)
 */
export function sessionPoolOrder(
  comp: Competition,
  session: Session,
  round: number,
  candidates: Fencer[],
  all: readonly Fencer[],
  seed: PoolRanking[] | null,
  random: () => number = Math.random
): Fencer[] {
  return (
    sessionPoolEntrants(comp, session, round, candidates, all, seed) ??
    (seed
      ? seedFencersFromRanking(candidates, seed)
      : poolEntryOrder(candidates, session.entryOrder, random))
  );
}

/**
 * Ordre d'entrée figé au premier tirage de l'épreuve (ADR-0048 : plage du rang d'entrée), écrit
 * une fois dans l'état de session, que la formule ait ou non une entrée par rang d'entrée (une
 * entrée ajoutée ensuite lit le même ordre) ; vide : déjà figé. Ex aequo départagés et non
 * classés ordonnés par tirage (hasard du moteur, comme la coupe des poules). Le gel précède toute
 * lecture du tirage : écartés et composition sont calculés sur l'ordre figé (`withEntryOrder`).
 * Premier tirage d'un tableau d'épreuve sans poules : voir `entryOrderOfBracket`
 */
export function entryOrderPatch(
  session: Session,
  fencers: readonly Fencer[],
  random: () => number = Math.random
): { entryOrder?: string[] } {
  if (Array.isArray(session.entryOrder)) return {};
  return { entryOrder: initialEntryOrder(fencers, undefined, random) };
}

/**
 * Ordre d'entrée figé par le tableau tiré en premier (épreuve sans poules, ADR-0048) : l'ordre
 * d'entrée du tirage (`draw.order`, ADR-0045 : ex aequo et non classés départagés par la graine
 * du tableau, ou ordre du tirage manuel), un seul départage ; tireurs présents hors tirage à la
 * suite, par rang d'entrée. Vide : déjà figé
 */
export function entryOrderOfBracket(
  session: Session,
  fencers: readonly Fencer[],
  order: readonly string[]
): { entryOrder?: string[] } {
  if (Array.isArray(session.entryOrder)) return {};
  const drawn = new Set(order);
  const rest = sortByEntryRank(fencers.filter(f => isPresentFencer(f) && !drawn.has(f.id)));
  return { entryOrder: [...order, ...rest.map(f => f.id)] };
}

/**
 * État de session lu par un tirage (generatePools, generateTableau), ordre d'entrée figé d'abord
 * s'il ne l'est pas (ADR-0048) : écartés, entrées et composition sont calculés sur cet ordre, et
 * `frozen` s'écrit avec le tirage, dans la même transaction. `pools` : un tour de poules suivant
 * n'est pas un premier tirage. `tableau` d'une épreuve sans poules : pas de gel ici, le tableau
 * fige l'ordre de son tirage (`entryOrderOfBracket`). `proposed` : ordre d'entrée de l'écran
 * (generatePools, ADR-0048 amendée le 2026-12-11) ; figé à la place du tirage du moteur, ou
 * identique à l'ordre déjà figé, sinon `invalid_composition`
 */
export function readDrawSession(
  ctx: CommandContext,
  competitionId: string,
  kind: 'pools' | 'tableau' = 'tableau',
  proposed?: readonly string[]
): {
  session: Session;
  frozen: { entryOrder?: string[] };
  /** Gel écrit avec un tableau d'ordre d'entrée `order` : figé avant le tirage, sinon `order` */
  frozenAt: (order: readonly string[]) => { entryOrder?: string[] };
} {
  const stored = readSession(ctx, competitionId);
  const fencers = ctx.db.getFencersByCompetition(competitionId);
  if (proposed) assertProposedEntryOrder(stored, fencers, proposed);
  const first =
    kind === 'tableau'
      ? stored.skipPoolPhase !== true
      : Math.max(1, Number(stored.currentPoolRound ?? 1) || 1) === 1;
  const frozen = !first
    ? {}
    : proposed && !Array.isArray(stored.entryOrder)
      ? { entryOrder: [...proposed] }
      : entryOrderPatch(stored, fencers);
  return {
    session: frozen.entryOrder ? { ...stored, entryOrder: frozen.entryOrder } : stored,
    frozen,
    frozenAt: order =>
      frozen.entryOrder
        ? frozen
        : entryOrderOfBracket(stored, ctx.db.getFencersByCompetition(competitionId), order),
  };
}

/** Ordre d'entrée de l'écran : identique à l'ordre figé, sinon recevable (`entryOrderIssue`) */
function assertProposedEntryOrder(
  session: Session,
  fencers: readonly Fencer[],
  proposed: readonly string[]
): void {
  if (Array.isArray(session.entryOrder)) {
    const frozen = session.entryOrder as unknown[];
    if (frozen.length !== proposed.length || frozen.some((id, i) => id !== proposed[i])) {
      throw new CommandError(
        'invalid_composition',
        'Ordre d’entrée différent de l’ordre figé au premier tirage (ADR-0048) : relire l’épreuve'
      );
    }
    return;
  }
  const issue = entryOrderIssue(proposed, fencers);
  if (issue === 'fencers') {
    throw new CommandError(
      'invalid_composition',
      'Ordre d’entrée refusé : chaque tireur présent une fois, et lui seul'
    );
  }
  if (issue === 'rank') {
    throw new CommandError(
      'invalid_composition',
      'Ordre d’entrée refusé : rang d’entrée croissant, non classés à la fin (seuls ex aequo et non classés permutés)'
    );
  }
}

/**
 * Réglages du tableau qui suit les étapes closes (ADR-0048), lus par l'entrée unique
 * `phaseSettings` (ADR-0036) ; undefined sans étape close : réglages effectifs de l'épreuve
 */
export function currentTableauPhase(comp: Competition, session: Session): TableauPhase | undefined {
  const formula = comp.settings?.formula;
  const stages = closedStagesOf(session);
  return formula && stages > 0 ? phaseSettings(formula, currentTableauRef(stages)) : undefined;
}

/** Classement final : entrées directes des phases après le dernier tableau arrêté clos */
export function sessionLaterIds(
  comp: Competition,
  session: Session,
  fencers: readonly Fencer[]
): Set<string> {
  const ctx = sessionEntryContext(comp, session, fencers);
  return ctx
    ? directEntrantsAfterStages(comp.settings?.formula, closedStagesOf(session), ctx)
    : new Set();
}

/**
 * Classement final : tireurs issus d'une phase antérieure qui abandonnent pendant un tour
 * `abandonLast`, classés derniers de ce tour (docs/adr/0083) ; tours joués et tour en cours
 */
export function sessionAbandonLast(
  comp: Competition,
  session: Session,
  fencers: readonly Fencer[]
): AbandonLastPlacement[] {
  const pools = poolsOf(session.pools);
  const history = Array.isArray(session.poolHistory) ? (session.poolHistory as Pool[][]) : [];
  return abandonLastPlacements({
    formula: comp.settings?.formula,
    rounds: pools.length > 0 ? [...history, pools] : history,
    stages: tableauStagesOf(session.stageHistory),
    fencers,
  });
}

/**
 * Clôture du tour de poules `round` (closePoolRound) devant une phase à entrées directes
 * (ADR-0048) : effectif cible (qualifiés = cible − entrées présentes, pris sans les entrées ni
 * les réservés), tireurs qui rejoignent directement une phase ultérieure (jamais éliminés),
 * entrées directes présentes de la phase suivante
 */
export function nextPhaseEntries(
  comp: Competition,
  session: Session,
  round: number,
  fencers: readonly Fencer[]
): {
  ranking: (ranking: PoolRanking[]) => PoolRanking[];
  qualifierCount?: number;
  kept: Set<string>;
  direct: number;
} {
  const formula = comp.settings?.formula;
  const ctx = hasDirectEntries(formula) ? sessionEntryContext(comp, session, fencers) : null;
  const index = formula ? poolPhaseIndex(formula, round) : -1;
  if (!formula || !ctx || index < 0 || !formula.phases[index + 1])
    return { ranking: r => r, kept: new Set(), direct: 0 };
  const plan = phaseEntrants(formula, index + 1, ctx);
  const kept = directFromPhase(formula, index, ctx);
  const direct = plan.blocks.reduce((n, b) => n + b.length, 0);
  if (plan.qualifierCount === undefined) return { ranking: r => r, kept, direct };
  return {
    ranking: r => entrantQualifiers(r, plan),
    qualifierCount: plan.qualifierCount,
    kept,
    direct,
  };
}
