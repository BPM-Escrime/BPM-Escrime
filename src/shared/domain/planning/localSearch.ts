/**
 * BPM - Escrime - Prototype (#2704) : plan par liste (`planDay`) amélioré par recherche locale
 * bornée. `planDay` reste le seul placement : la recherche ne fait varier que ses entrées (ordre
 * des épreuves, pistes par tour de tableau, début retardé), donc les règles dures sont les siennes.
 * Coût lexicographique. Pur et déterministe : graine injectée, horloge facultative et injectée.
 * Non branché à l'application. L'équité de charge des arbitres n'est pas mesurée (le plan ne
 * connaît que leur nombre par arme).
 * Licensed under GPL-3.0
 */
import { mulberry32 } from '../tableau/tableauDraw';
import { planDay, type DayPlan, type PlannerEvent, type PlannerInput } from './dayPlanner';

const DELAY_STEP_MS = 10 * 60_000;
const MAX_DELAY_STEPS = 6;
/** Essais sans gain avant de repartir du meilleur plan */
const STALL = 60;

export interface PlanGoals {
  /** Fermeture de la salle (ms) */
  closeAt?: number;
  /** Heure de fin visée par épreuve (ms) */
  targetEnds?: ReadonlyMap<string, number>;
  /** Poids du retard par épreuve ; défaut 1 */
  weights?: ReadonlyMap<string, number>;
  /** Début publié par bloc (ms) */
  published?: ReadonlyMap<string, number>;
}

/** Plus petit = meilleur, rang par rang */
export type PlanCost = [
  unplaced: number,
  pinShifted: number,
  afterClose: number,
  afterTarget: number,
  awayFromPublished: number,
  dayEnd: number,
  weightedEnds: number,
  stripChanges: number,
];

export function planCost(plan: DayPlan, goals: PlanGoals = {}): PlanCost {
  const over = (end: number, limit: number | undefined) =>
    limit === undefined ? 0 : Math.max(0, end - limit);
  let afterClose = 0;
  let afterTarget = 0;
  let dayEnd = 0;
  let weightedEnds = 0;
  for (const e of plan.events) {
    if (e.end === null) continue;
    afterClose += over(e.end, goals.closeAt);
    afterTarget += over(e.end, goals.targetEnds?.get(e.eventId));
    dayEnd = Math.max(dayEnd, e.end);
    weightedEnds += e.end * (goals.weights?.get(e.eventId) ?? 1);
  }
  let away = 0;
  for (const b of plan.blocks) {
    const at = goals.published?.get(b.id);
    if (at !== undefined) away += Math.abs(b.start - at);
  }
  // Pistes d'un tour absentes du tour précédent de la même épreuve
  let changes = 0;
  for (const e of plan.events) {
    const rounds = new Map<string, Set<number>>();
    for (const b of plan.blocks) {
      if (b.eventId !== e.eventId) continue;
      const key = b.kind === 'pool' ? 'pool' : `T${b.index}`;
      const set = rounds.get(key) ?? new Set<number>();
      for (const s of b.strips) set.add(s);
      rounds.set(key, set);
    }
    const list = [...rounds.values()];
    for (let i = 1; i < list.length; i++)
      changes += [...list[i]].filter(s => !list[i - 1].has(s)).length;
  }
  return [
    plan.alerts.filter(a => a.type === 'no_strip').length,
    // Ampleur des décalages des blocs déplacés, pas leur nombre
    plan.alerts.reduce((ms, a) => ms + (a.type === 'pin_shifted' ? a.start - a.requested : 0), 0),
    afterClose,
    afterTarget,
    away,
    dayEnd,
    weightedEnds,
    changes,
  ];
}

export function compareCosts(a: PlanCost, b: PlanCost): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

export interface SearchOptions {
  seed: number;
  goals?: PlanGoals;
  /** Plans essayés au plus (défaut 500) */
  iterations?: number;
  /** Arrêt anticipé : le résultat dépend alors de la machine */
  deadline?: { clock: () => number; budgetMs: number };
}

export interface SearchResult {
  plan: DayPlan;
  cost: PlanCost;
  /** Plan par liste de départ */
  initial: PlanCost;
  tried: number;
}

/** Réglages essayés, par épreuve (indices de `input.events`) */
interface Genes {
  order: number[];
  maxStrips: Array<number | undefined>;
  delay: number[];
}

export function improvePlan(input: PlannerInput, options: SearchOptions): SearchResult {
  const random = mulberry32(options.seed);
  const pick = (n: number) => Math.floor(random() * n);
  const base = input.events;
  // Épreuve commencée ou avec un bloc déplacé par le DT : son début n'est pas retardé
  const held = new Set(
    [...(input.fixed ?? []), ...(input.pinned ?? [])].map(b => b.id.split(':')[0])
  );
  const apply = (g: Genes): PlannerInput => ({
    ...input,
    events: base.map((e, i): PlannerEvent => ({
      ...e,
      order: g.order[i],
      tableauMaxStrips: g.maxStrips[i],
      scratchAt: e.scratchAt + g.delay[i] * DELAY_STEP_MS,
    })),
  });
  const mutate = (g: Genes): Genes => {
    const next = { order: [...g.order], maxStrips: [...g.maxStrips], delay: [...g.delay] };
    const i = pick(base.length);
    switch (pick(3)) {
      case 0: {
        const j = pick(base.length);
        [next.order[i], next.order[j]] = [next.order[j], next.order[i]];
        break;
      }
      case 1: {
        // Jamais au-dessus de la limite demandée par l'épreuve
        const top = base[i].tableauMaxStrips ?? input.strips.length;
        const n = 1 + pick(Math.max(1, top));
        next.maxStrips[i] = n >= top ? base[i].tableauMaxStrips : n;
        break;
      }
      default:
        if (!held.has(base[i].id)) next.delay[i] = pick(MAX_DELAY_STEPS + 1);
    }
    return next;
  };
  const evaluate = (g: Genes) => {
    const plan = planDay(apply(g));
    return { genes: g, plan, cost: planCost(plan, options.goals) };
  };

  // Départ : exactement le plan par liste (l'ordre d'origine est conservé)
  let best = evaluate({
    order: base.map(e => e.order ?? 0),
    maxStrips: base.map(e => e.tableauMaxStrips),
    delay: base.map(() => 0),
  });
  const initial = best.cost;
  let current = best;
  let stall = 0;
  let tried = 0;
  const { deadline } = options;
  const until = deadline ? deadline.clock() + deadline.budgetMs : Infinity;
  const limit = base.length ? (options.iterations ?? 500) : 0;
  while (tried < limit && !(deadline && deadline.clock() >= until)) {
    tried++;
    const candidate = evaluate(mutate(current.genes));
    // Égalité acceptée : traverse les plateaux
    if (compareCosts(candidate.cost, current.cost) <= 0) {
      stall = compareCosts(candidate.cost, current.cost) < 0 ? 0 : stall + 1;
      current = candidate;
      if (compareCosts(current.cost, best.cost) < 0) best = current;
    } else stall++;
    if (stall >= STALL) {
      current = evaluate(mutate(mutate(best.genes)));
      stall = 0;
    }
  }
  return { plan: best.plan, cost: best.cost, initial, tried };
}
