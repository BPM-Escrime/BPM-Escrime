import { describe, expect, it } from 'vitest';
import { compareCosts, improvePlan, planCost } from './localSearch';
import { planDay, type PlannerEvent, type PlannerInput } from './dayPlanner';

const HOUR = 3_600_000;
const event = (id: string, fencers: number, order: number): PlannerEvent => ({
  id,
  weapon: 'E',
  fencers,
  order,
  scratchAt: 9 * HOUR,
});
// La petite épreuve passe d'abord dans la liste : la grande finit tard
const input: PlannerInput = {
  events: [event('a', 14, 0), event('b', 56, 1), event('c', 28, 2)],
  strips: Array.from({ length: 6 }, (_, i) => ({ number: i + 1 })),
  referees: { E: 6 },
};

describe('recherche locale du planning (#2704)', () => {
  it('ne fait jamais pire que le plan par liste', () => {
    const r = improvePlan(input, { seed: 1, iterations: 200 });
    expect(r.initial).toEqual(planCost(planDay(input)));
    expect(compareCosts(r.cost, r.initial)).toBeLessThanOrEqual(0);
    expect(r.tried).toBe(200);
  });

  it('même graine, même plan', () => {
    const a = improvePlan(input, { seed: 7, iterations: 150 });
    const b = improvePlan(input, { seed: 7, iterations: 150 });
    expect(a.plan).toEqual(b.plan);
  });

  it("ne sacrifie jamais la fermeture à l'écart avec le plan publié", () => {
    const plan = planDay(input);
    const published = new Map(plan.blocks.map(b => [b.id, b.start]));
    const closeAt = Math.max(...plan.events.map(e => e.end!));
    const r = improvePlan(input, { seed: 3, iterations: 200, goals: { published, closeAt } });
    expect(r.cost[2]).toBe(0);
    expect(r.cost[4]).toBe(0);
  });

  it("s'arrête au budget de temps donné par l'horloge injectée", () => {
    let t = 0;
    const r = improvePlan(input, { seed: 1, deadline: { clock: () => t++, budgetMs: 5 } });
    expect(r.tried).toBeLessThan(10);
  });

  it("ne retarde pas une épreuve dont le DT a déplacé un bloc, ni ne l'aggrave", () => {
    const pinned = [{ id: 'b:pool:1', strips: [1], start: 9 * HOUR }];
    const r = improvePlan({ ...input, pinned }, { seed: 2, iterations: 200 });
    expect(r.cost[1]).toBeLessThanOrEqual(r.initial[1]);
    expect(Math.min(...r.plan.blocks.filter(x => x.eventId === 'b').map(x => x.start))).toBe(
      9 * HOUR
    );
  });

  it("n'aggrave pas un bloc déplacé déjà décalé au départ", () => {
    const pinned = [{ id: 'b:pool:1', strips: [1], start: 8 * HOUR }];
    const r = improvePlan({ ...input, pinned }, { seed: 2, iterations: 200 });
    expect(r.initial[1]).toBe(HOUR);
    expect(r.cost[1]).toBe(HOUR);
    expect(r.plan.blocks.find(x => x.id === 'b:pool:1')).toMatchObject({
      strips: [1],
      start: 9 * HOUR,
    });
  });

  it('journée vide : plan vide', () => {
    expect(improvePlan({ events: [], strips: [] }, { seed: 1 }).plan.blocks).toEqual([]);
  });
});
