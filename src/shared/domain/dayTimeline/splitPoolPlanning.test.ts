/**
 * Poule dédoublée dans le plan de la journée (#2714, docs/adr/0072 §6) : bloc sur N pistes,
 * consécutives, durée ⌈matchs ÷ N⌉, N arbitres ; poule commencée ; heure prévue par série.
 */
import { describe, expect, it } from 'vitest';
import { MatchStatus } from '../../types';
import { occupiedBy, planDay, unitMs, type PlannerInput } from '../planning/dayPlanner';
import {
  fixedBlocksOf,
  formulaFactsOf,
  plannerInputOf,
  poolFactsOf,
  type CompetitionFacts,
  type DayFacts,
} from './dayTimeline';
import { matchTimesOf } from './matchSchedule';
import type { PlannedBlock } from '../planning/dayPlanner';

const MIN = 60_000;
const H9 = 9 * 60 * MIN;
const NOW = Date.UTC(2026, 11, 12, 10, 0);
const strips = (n: number) => Array.from({ length: n }, (_, i) => ({ number: i + 1 }));

const facts = (over: Partial<CompetitionFacts> = {}): CompetitionFacts => ({
  id: 'c1',
  weapon: 'E',
  fencers: 8,
  team: false,
  scratchAt: null,
  order: 0,
  pools: true,
  poolSize: 8,
  poolMaxScore: 5,
  tableau: false,
  tableauMaxScore: 15,
  poolFacts: [],
  tableauFacts: [],
  lastActivityAt: null,
  finished: false,
  ...over,
});
const day = (competitions: CompetitionFacts[]): DayFacts => ({
  competitions,
  stripCount: 6,
  now: NOW,
});

/** Poule de 8 du CD44 : 28 matchs */
const cd44 = (over: Partial<PlannerInput['events'][number]> = {}): PlannerInput => ({
  events: [
    {
      id: 'cd44',
      weapon: 'E',
      gender: 'M',
      fencers: 8,
      scratchAt: H9,
      order: 1,
      poolSizes: [8],
      tableau: false,
      ...over,
    },
  ],
  strips: strips(6),
});

describe('planificateur : poule dédoublée (docs/adr/0072 §6)', () => {
  it('poule tirée sur 2 pistes : exactement 2 pistes consécutives, ⌈28 ÷ 2⌉ × durée unitaire', () => {
    const one = planDay(cd44()).blocks.find(b => b.id === 'cd44:pool:1')!;
    const two = planDay(cd44({ poolStrips: [2] })).blocks.find(b => b.id === 'cd44:pool:1')!;
    expect(one.strips).toHaveLength(1);
    expect(two.strips).toHaveLength(2);
    expect(two.strips[1]).toBe(two.strips[0] + 1);
    expect(two.end - two.start).toBe(Math.ceil(28 / 2) * ((one.end - one.start) / 28));
    // N arbitres de l'arme
    expect(occupiedBy(two)).toBe(2);
  });

  it('avant le tirage : pistes par poule de la formule ; au plus ⌊n ÷ 2⌋', () => {
    const plan = planDay(cd44({ poolSizes: [8, 3], stripsPerPool: 3 }));
    expect(plan.blocks.find(b => b.id === 'cd44:pool:1')!.strips).toHaveLength(3);
    expect(plan.blocks.find(b => b.id === 'cd44:pool:2')!.strips).toHaveLength(1);
  });

  it('à court d’arbitres : la poule garde ses pistes, alerte referees_short', () => {
    const plan = planDay({ ...cd44({ poolStrips: [2] }), referees: { E: 1 } });
    expect(plan.blocks.find(b => b.id === 'cd44:pool:1')!.strips).toHaveLength(2);
    expect(plan.alerts.some(a => a.type === 'referees_short')).toBe(true);
  });
});

describe('faits de la journée : poule dédoublée', () => {
  it('pistes lues sur la poule, passées au planificateur ; formule lue', () => {
    const pools = poolFactsOf([
      { fencers: Array(8).fill(0), matches: [], strip: 4, strips: [4, 5] },
      { fencers: Array(6).fill(0), matches: [], strip: 6 },
    ]);
    expect(pools[0].strips).toEqual([4, 5]);
    expect(pools[1].strips).toBeUndefined();
    const event = plannerInputOf(day([facts({ poolFacts: pools })])).events[0];
    expect(event.poolStrips).toEqual([2, 1]);
    expect(
      formulaFactsOf({ formula: { phases: [{ kind: 'pool', stripsPerPool: 2 }] } }).stripsPerPool
    ).toBe(2);
    expect(formulaFactsOf({}).stripsPerPool).toBeUndefined();
  });

  it('poule commencée : maintenant + ⌈restants ÷ pistes⌉ × durée unitaire, sur ses pistes', () => {
    const c = facts({
      poolFacts: [{ number: 1, size: 8, entered: 10, total: 28, strip: 4, strips: [4, 5] }],
    });
    const event = plannerInputOf(day([c])).events[0];
    const [started] = fixedBlocksOf(c, event, 6, NOW);
    expect(started).toEqual({
      id: 'c1:pool:1',
      strips: [4, 5],
      start: NOW,
      end: NOW + Math.ceil(18 / 2) * unitMs(event, 'pool'),
    });
  });
});

describe('heure prévue : le k-ième de sa série (ADR-0070 §1 amendée, ADR-0072 §6)', () => {
  it('deux séries : rangs comptés par piste', () => {
    const t0 = NOW + 30 * MIN;
    const unit = 4 * MIN;
    const block: PlannedBlock = {
      id: 'c1:pool:1',
      eventId: 'c1',
      kind: 'pool',
      index: 1,
      matches: 6,
      strips: [4, 5],
      start: t0,
      end: t0 + 3 * unit,
      fixed: false,
    };
    const m = (id: string, strip: number, status = MatchStatus.NOT_STARTED) => ({
      id,
      strip,
      status,
    });
    const times = matchTimesOf([block], { pool: unit, tableau: 12 * MIN }, 'c1', {
      pools: [
        {
          number: 1,
          strips: [4, 5],
          matches: [
            m('a', 4, MatchStatus.FINISHED),
            m('b', 5),
            m('c', 4),
            m('d', 5),
            m('e', 4),
            m('f', 5),
          ],
        },
      ],
      tableau: [],
    });
    expect(times.get('c')).toBe(t0);
    expect(times.get('e')).toBe(t0 + unit);
    expect(times.get('b')).toBe(t0);
    expect(times.get('d')).toBe(t0 + unit);
    expect(times.get('f')).toBe(t0 + 2 * unit);
  });
});
