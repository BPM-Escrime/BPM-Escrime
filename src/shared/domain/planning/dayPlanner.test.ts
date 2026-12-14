import { describe, expect, it } from 'vitest';
import {
  DEFAULT_REST_MS,
  planDay,
  splitPools,
  tableauRounds,
  type PlannerInput,
  unitMs,
} from './dayPlanner';

const MIN = 60_000;
const H9 = 9 * 60 * MIN;
const strips = (n: number) => Array.from({ length: n }, (_, i) => ({ number: i + 1 }));

/** Journée type de #1958 : M15 H (40) et M17 D (12) à l'épée sur 4 pistes */
const day = (over: Partial<PlannerInput> = {}): PlannerInput => ({
  events: [
    { id: 'm15h', weapon: 'E', gender: 'M', fencers: 40, scratchAt: H9, order: 1 },
    { id: 'm17d', weapon: 'E', gender: 'F', fencers: 12, scratchAt: H9 + 80 * MIN, order: 2 },
  ],
  strips: strips(4),
  ...over,
});

const overlaps = (a: { start: number; end: number }, b: { start: number; end: number }) =>
  a.start < b.end && b.start < a.end;

describe('splitPools / tableauRounds', () => {
  it('répartit en poules équilibrées', () => {
    expect(splitPools(40)).toEqual([7, 7, 7, 7, 6, 6]);
    expect(splitPools(12)).toEqual([6, 6]);
    expect(splitPools(1)).toEqual([]);
  });

  it('ne compte pas les exempts', () => {
    expect(tableauRounds(12)).toEqual([
      { size: 16, matches: 4 },
      { size: 8, matches: 4 },
      { size: 4, matches: 2 },
      { size: 2, matches: 1 },
    ]);
    expect(tableauRounds(32)[0]).toEqual({ size: 32, matches: 16 });
  });
});

describe('planDay', () => {
  it('donne une fin estimée à chaque épreuve et occupe les 4 pistes', () => {
    const plan = planDay(day());
    expect(plan.events).toHaveLength(2);
    for (const e of plan.events) {
      expect(e.end).not.toBeNull();
      expect(e.finalAt).not.toBeNull();
      expect(e.finalAt!).toBeGreaterThanOrEqual(e.tableauStart!);
    }
    const used = new Set(plan.blocks.flatMap(b => b.strips));
    expect([...used].sort()).toEqual([1, 2, 3, 4]);
    // Poule de 7 à l'épée : 21 × (3 min 30 + 1 min)
    const p1 = plan.blocks.find(b => b.id === 'm15h:pool:1')!;
    expect(p1.start).toBe(H9);
    expect(p1.end - p1.start).toBe(21 * 4.5 * MIN);
    expect(plan.alerts).toEqual([]);
  });

  it('ne met jamais deux blocs sur la même piste en même temps', () => {
    const { blocks } = planDay(day());
    for (const a of blocks)
      for (const b of blocks)
        if (a !== b && a.strips.some(s => b.strips.includes(s))) expect(overlaps(a, b)).toBe(false);
  });

  it('sépare deux tours d’une même épreuve du temps de repos', () => {
    const plan = planDay(day({ restMs: 15 * MIN }));
    for (const id of ['m15h', 'm17d']) {
      const own = plan.blocks.filter(b => b.eventId === id);
      const pools = own.filter(b => b.kind === 'pool');
      const rounds = own.filter(b => b.kind === 'tableau').sort((a, b) => b.index - a.index);
      let prevEnd = Math.max(...pools.map(b => b.end));
      for (const r of rounds) {
        expect(r.start - prevEnd).toBeGreaterThanOrEqual(15 * MIN);
        prevEnd = r.end;
      }
    }
    expect(DEFAULT_REST_MS).toBe(10 * MIN);
  });

  it('ne commence pas une épreuve avant son scratch', () => {
    const plan = planDay(day());
    const m17 = plan.blocks.filter(b => b.eventId === 'm17d');
    expect(Math.min(...m17.map(b => b.start))).toBeGreaterThanOrEqual(H9 + 80 * MIN);
  });

  it('respecte les réservations de pistes (#1878)', () => {
    const plan = planDay(
      day({
        strips: [
          ...strips(3),
          { number: 4, rule: { competitions: null, pools: false, tableau: true, tableauMax: 4 } },
        ],
      })
    );
    for (const b of plan.blocks.filter(x => x.strips.includes(4))) {
      expect(b.kind).toBe('tableau');
      expect(b.index).toBeLessThanOrEqual(4);
    }
    expect(plan.blocks.some(b => b.strips.includes(4))).toBe(true);
  });

  it('alerte quand aucune piste n’autorise un bloc', () => {
    const plan = planDay(
      day({
        strips: strips(2).map(s => ({
          ...s,
          rule: { competitions: ['m15h'], pools: true, tableau: true, tableauMax: null },
        })),
      })
    );
    expect(plan.alerts.filter(a => a.type === 'no_strip').length).toBeGreaterThan(0);
    expect(plan.blocks.some(b => b.eventId === 'm17d')).toBe(false);
  });

  it('alerte et réduit les pistes quand les arbitres de l’arme manquent', () => {
    const plan = planDay(day({ referees: { E: 2 } }));
    expect(plan.alerts.some(a => a.type === 'referees_short' && a.weapon === 'E')).toBe(true);
    // Jamais plus de 2 pistes d'épée en même temps
    const pts = plan.blocks.flatMap(b => [b.start, b.end]);
    for (const t of pts) {
      const load = plan.blocks
        .filter(b => b.start <= t && t < b.end)
        .reduce((n, b) => n + b.strips.length, 0);
      expect(load).toBeLessThanOrEqual(2);
    }
    const free = planDay(day());
    expect(plan.events[0].end!).toBeGreaterThan(free.events[0].end!);
  });

  it('ignore les arbitres d’une autre arme', () => {
    expect(planDay(day({ referees: { S: 0 } }))).toEqual(planDay(day()));
  });

  it('recalage en direct : un retard sur les poules décale le tableau, sans toucher aux blocs commencés', () => {
    const before = planDay(day());
    const p1 = before.blocks.find(b => b.id === 'm15h:pool:1')!;
    const now = p1.start + 60 * MIN;
    const late = { ...p1, end: p1.end + 25 * MIN };
    const after = planDay(
      day({ now, fixed: [{ id: late.id, strips: late.strips, start: late.start, end: late.end }] })
    );
    const p1After = after.blocks.find(b => b.id === p1.id)!;
    expect(p1After).toMatchObject({ start: p1.start, end: late.end, fixed: true });
    const t = (plan: typeof before) => plan.events.find(e => e.eventId === 'm15h')!.tableauStart!;
    expect(t(after)).toBeGreaterThan(t(before));
    for (const b of after.blocks.filter(x => !x.fixed)) expect(b.start).toBeGreaterThanOrEqual(now);
  });

  it('les durées mesurées allongent l’estimation', () => {
    const slow = day();
    slow.events[0].measuredMs = { pool: Array(20).fill(6 * MIN) };
    const p = (plan: ReturnType<typeof planDay>) => plan.blocks.find(b => b.id === 'm15h:pool:1')!;
    const a = p(planDay(day()));
    const b = p(planDay(slow));
    expect(b.end - b.start).toBeGreaterThan(a.end - a.start);
  });

  it('épreuve en élimination directe seule, finale sur une piste', () => {
    const plan = planDay({
      events: [{ id: 'x', weapon: 'S', fencers: 16, scratchAt: H9, pools: false }],
      strips: strips(4),
    });
    expect(plan.blocks.map(b => b.id)).toEqual(['x:T16', 'x:T8', 'x:T4', 'x:T2']);
    expect(plan.blocks[plan.blocks.length - 1].strips).toHaveLength(1);
    expect(plan.blocks[0].strips).toHaveLength(4);
  });

  it('est déterministe', () => {
    expect(planDay(day())).toEqual(planDay(day()));
  });
});

describe('planDay : indisponibilités datées (#2700, docs/adr/0068)', () => {
  const loadAt = (plan: ReturnType<typeof planDay>, t: number) =>
    plan.blocks.filter(b => b.start <= t && t < b.end).reduce((n, b) => n + b.strips.length, 0);

  it('rien n’est placé sur une piste pendant sa fenêtre (échauffement, cérémonie)', () => {
    const closed = { start: H9, end: H9 + 90 * MIN };
    const plan = planDay(
      day({ strips: strips(4).map(s => (s.number === 1 ? { ...s, closed: [closed] } : s)) })
    );
    for (const b of plan.blocks.filter(b => b.strips.includes(1))) {
      expect(overlaps(b, closed)).toBe(false);
    }
    expect(plan.blocks.some(b => b.strips.includes(1))).toBe(true);
    expect(plan.alerts).toEqual([]);
  });

  it('un bloc ne commence pas sur une piste qui ferme avant sa fin estimée', () => {
    const cut = { start: H9 + 30 * MIN, end: H9 + 40 * MIN };
    const plan = planDay(day({ strips: strips(4).map(s => ({ ...s, closed: [cut] })) }));
    const p1 = plan.blocks.find(b => b.id === 'm15h:pool:1')!;
    expect(p1.start).toBe(cut.end);
  });

  it('piste fermée jusqu’à nouvel ordre : jamais utilisée', () => {
    const plan = planDay(
      day({
        strips: strips(4).map(s =>
          s.number === 4 ? { ...s, closed: [{ start: -Infinity, end: Infinity }] } : s
        ),
      })
    );
    expect(plan.blocks.some(b => b.strips.includes(4))).toBe(false);
    expect(plan.events.every(e => e.end !== null)).toBe(true);
  });

  it('toutes les pistes fermées jusqu’à nouvel ordre : alerte « aucune piste »', () => {
    const plan = planDay(
      day({ strips: strips(2).map(s => ({ ...s, closed: [{ start: H9, end: Infinity }] })) })
    );
    expect(plan.blocks).toEqual([]);
    expect(plan.alerts.every(a => a.type === 'no_strip')).toBe(true);
    expect(plan.alerts.length).toBeGreaterThan(0);
  });

  it('piste hors service pour une épreuve (setStripAvailability) : fermée à cette épreuve seulement', () => {
    const base = day();
    const plan = planDay({
      ...base,
      events: base.events.map(e => (e.id === 'm15h' ? { ...e, closedStrips: [1, 2] } : e)),
    });
    for (const b of plan.blocks.filter(b => b.eventId === 'm15h')) {
      expect(b.strips.some(s => s === 1 || s === 2)).toBe(false);
    }
    expect(plan.blocks.some(b => b.eventId === 'm17d' && b.strips.includes(1))).toBe(true);
  });

  it('arbitres arrivés à 10:00 : la capacité de l’arme baisse avant, alerte « arbitres »', () => {
    const late = { weapon: 'E', start: -Infinity, end: H9 + 60 * MIN };
    const plan = planDay(day({ referees: { E: 4 }, refereeAbsences: [late, late] }));
    for (const t of plan.blocks.flatMap(b => [b.start])) {
      if (t < late.end) expect(loadAt(plan, t)).toBeLessThanOrEqual(2);
    }
    expect(plan.alerts.some(a => a.type === 'referees_short')).toBe(true);
    const full = planDay(day({ referees: { E: 4 } }));
    expect(plan.events[0].end!).toBeGreaterThan(full.events[0].end!);
  });

  it('bloc figé sans piste connue : ses arbitres sont occupés (ADR-0069 §3)', () => {
    const end = H9 + 120 * MIN;
    const fixed = (referees?: number) =>
      planDay(
        day({
          now: H9,
          referees: { E: 4 },
          fixed: [
            {
              id: 'm15h:pool:1',
              strips: [],
              start: H9,
              end,
              ...(referees !== undefined ? { referees } : {}),
            },
          ],
        })
      );
    const busy = fixed(3);
    expect(busy.blocks.find(b => b.id === 'm15h:pool:1')).toMatchObject({
      strips: [],
      fixed: true,
      referees: 3,
    });
    // 4 arbitres d'épée, 3 pris par le bloc : une seule autre piste tant qu'il dure
    for (const b of busy.blocks.filter(b => !b.fixed && b.start < end))
      expect(loadAt(busy, b.start)).toBeLessThanOrEqual(1);
    expect(
      fixed().blocks.some(b => !b.fixed && b.start < end && loadAt(fixed(), b.start) > 1)
    ).toBe(true);
  });

  it('bloc commencé sur une piste fermée ensuite : reste figé, la fenêtre vaut pour la suite', () => {
    const p1 = planDay(day()).blocks.find(b => b.id === 'm15h:pool:1')!;
    const now = p1.start + 10 * MIN;
    const closed = { start: now, end: Infinity };
    const plan = planDay(
      day({
        now,
        strips: strips(4).map(s => (p1.strips.includes(s.number) ? { ...s, closed: [closed] } : s)),
        fixed: [{ id: p1.id, strips: p1.strips, start: p1.start, end: p1.end }],
      })
    );
    expect(plan.blocks.find(b => b.id === p1.id)).toMatchObject({
      strips: p1.strips,
      start: p1.start,
      end: p1.end,
      fixed: true,
    });
    for (const b of plan.blocks.filter(x => !x.fixed))
      expect(b.strips.some(n => p1.strips.includes(n))).toBe(false);
  });

  it('piste mise hors service pendant un bloc (setStripAvailability) : le bloc commencé reste figé', () => {
    const base = day();
    const p1 = planDay(base).blocks.find(b => b.id === 'm15h:pool:1')!;
    const now = p1.start + 10 * MIN;
    const plan = planDay({
      ...base,
      now,
      fixed: [{ id: p1.id, strips: p1.strips, start: p1.start, end: p1.end }],
      events: base.events.map(e => (e.id === 'm15h' ? { ...e, closedStrips: p1.strips } : e)),
    });
    expect(plan.blocks.find(b => b.id === p1.id)).toMatchObject({
      strips: p1.strips,
      start: p1.start,
      end: p1.end,
      fixed: true,
    });
    for (const b of plan.blocks.filter(x => x.eventId === 'm15h' && !x.fixed))
      expect(b.strips.some(n => p1.strips.includes(n))).toBe(false);
  });

  it('absence d’une autre arme : sans effet', () => {
    const away = { weapon: 'S', start: -Infinity, end: Infinity };
    expect(planDay(day({ referees: { E: 4 }, refereeAbsences: [away] }))).toEqual(
      planDay(day({ referees: { E: 4 } }))
    );
  });

  it('tous les arbitres partis : les blocs restants sont signalés, pas perdus', () => {
    const gone = { weapon: 'E', start: H9 + 120 * MIN, end: Infinity };
    const plan = planDay(day({ referees: { E: 2 }, refereeAbsences: [gone, gone] }));
    expect(plan.events.every(e => e.end !== null)).toBe(true);
    const after = plan.blocks.filter(b => b.end > gone.start);
    expect(after.length).toBeGreaterThan(0);
    expect(
      after.every(b => plan.alerts.some(a => a.type === 'referees_short' && a.blockId === b.id))
    ).toBe(true);
  });
});

describe('planDay : blocs déplacés (#2702, docs/adr/0079 §4)', () => {
  const one = (over: Partial<PlannerInput> = {}): PlannerInput => ({
    events: [{ id: 'e', weapon: 'E', fencers: 14, scratchAt: H9, order: 1 }],
    strips: strips(4),
    now: H9,
    ...over,
  });
  const block = (plan: ReturnType<typeof planDay>, id: string) =>
    plan.blocks.find(b => b.id === id)!;

  it('pistes imposées et début demandé quand elles sont libres', () => {
    const at = H9 + 30 * MIN;
    const plan = planDay(one({ pinned: [{ id: 'e:pool:2', strips: [4], start: at }] }));
    const b = block(plan, 'e:pool:2');
    expect(b).toMatchObject({ strips: [4], start: at, pinned: true });
    expect(plan.alerts.filter(a => a.type === 'pin_shifted')).toEqual([]);
  });

  it('créneau demandé réservé : aucun autre bloc ne s’y place', () => {
    const at = H9;
    const plan = planDay(one({ pinned: [{ id: 'e:pool:2', strips: [1], start: at }] }));
    const pinned = block(plan, 'e:pool:2');
    for (const b of plan.blocks.filter(x => x.id !== pinned.id && x.strips.includes(1)))
      expect(overlaps(b, pinned)).toBe(false);
  });

  it('piste prise par un bloc commencé : décalé, jamais refusé, alerte strip_busy', () => {
    const plan = planDay(
      one({
        fixed: [{ id: 'e:pool:1', strips: [1], start: H9, end: H9 + 60 * MIN }],
        now: H9 + 10 * MIN,
        pinned: [{ id: 'e:pool:2', strips: [1], start: H9 + 10 * MIN }],
      })
    );
    expect(block(plan, 'e:pool:2').start).toBe(H9 + 60 * MIN);
    expect(plan.alerts).toContainEqual({
      type: 'pin_shifted',
      eventId: 'e',
      blockId: 'e:pool:2',
      requested: H9 + 10 * MIN,
      start: H9 + 60 * MIN,
      cause: 'strip_busy',
    });
  });

  it('piste fermée : alerte strip_closed ; heure passée : alerte past', () => {
    const closed = planDay(
      one({
        strips: [{ number: 1, closed: [{ start: H9, end: H9 + 45 * MIN }] }, ...strips(4).slice(1)],
        pinned: [{ id: 'e:pool:1', strips: [1], start: H9 }],
      })
    );
    expect(closed.alerts.find(a => a.type === 'pin_shifted')).toMatchObject({
      cause: 'strip_closed',
      start: H9 + 45 * MIN,
    });
    const past = planDay(
      one({ now: H9 + 20 * MIN, pinned: [{ id: 'e:pool:1', strips: [2], start: H9 }] })
    );
    expect(past.alerts.find(a => a.type === 'pin_shifted')).toMatchObject({
      cause: 'past',
      start: H9 + 20 * MIN,
    });
  });

  it('tour de tableau avant la fin des poules : décalé au repos, alerte rest', () => {
    const plan = planDay(one({ pinned: [{ id: 'e:T16', strips: [1, 2], start: H9 }] }));
    const t16 = block(plan, 'e:T16');
    const poolsEnd = Math.max(...plan.blocks.filter(b => b.kind === 'pool').map(b => b.end));
    expect(t16.start).toBe(poolsEnd + DEFAULT_REST_MS);
    expect(plan.alerts.find(a => a.type === 'pin_shifted')).toMatchObject({ cause: 'rest' });
  });

  it('durée ⌈matchs ÷ N⌉ × durée unitaire sur ses N pistes ; N arbitres de l’arme (ADR-0074 §6)', () => {
    const input = one({
      referees: { E: 1 },
      pinned: [{ id: 'e:pool:1', strips: [3, 4], start: H9 }],
    });
    const plan = planDay(input);
    const b = block(plan, 'e:pool:1');
    const unit = unitMs(input.events[0], 'pool', input.durations);
    expect(b.strips).toEqual([3, 4]);
    expect(b.end - b.start).toBe(Math.ceil(b.matches / 2) * unit);
    // Un seul arbitre d'épée : le bloc déplacé en demande deux
    expect(plan.alerts).toContainEqual(
      expect.objectContaining({ type: 'referees_short', blockId: 'e:pool:1', needed: 2 })
    );
  });

  it('bloc commencé : épingle ignorée', () => {
    const fixed = { id: 'e:pool:1', strips: [3], start: H9, end: H9 + 60 * MIN };
    const plan = planDay(
      one({ fixed: [fixed], pinned: [{ id: 'e:pool:1', strips: [1], start: H9 + 90 * MIN }] })
    );
    expect(block(plan, 'e:pool:1')).toMatchObject({ strips: [3], fixed: true });
    expect(block(plan, 'e:pool:1').pinned).toBeUndefined();
  });
});
