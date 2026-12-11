import { describe, expect, it } from 'vitest';
import {
  announcedStart,
  blockSignals,
  blockedThresholdMinutes,
  DEFAULT_BLOCKED_MINUTES,
  estimatedEnds,
  fixedBlocksOf,
  isPhaseSettled,
  isTableauDone,
  localTimeAt,
  plannerInputOf,
  timelineStatus,
  trackFirstSeen,
  type CompetitionFacts,
  type DayFacts,
} from './dayTimeline';

const MIN = 60_000;
const NOW = Date.UTC(2026, 11, 12, 10, 0);

const facts = (over: Partial<CompetitionFacts> = {}): CompetitionFacts => ({
  id: 'c1',
  weapon: 'E',
  fencers: 14,
  team: false,
  scratchAt: null,
  order: 0,
  pools: true,
  poolSize: 7,
  poolMaxScore: 5,
  tableau: true,
  tableauMaxScore: 15,
  poolFacts: [],
  tableauFacts: [],
  lastActivityAt: null,
  finished: false,
  ...over,
});

const day = (competitions: CompetitionFacts[], over: Partial<DayFacts> = {}): DayFacts => ({
  competitions,
  stripCount: 4,
  now: NOW,
  ...over,
});

describe('dayTimeline : fin estimée (planificateur recalé, ADR-0067 §3)', () => {
  it('épreuve à venir : fin après maintenant, poules puis tableau', () => {
    const ends = estimatedEnds(day([facts()]));
    expect(ends.get('c1')).toBeGreaterThan(NOW + 30 * MIN);
  });

  it('ne place rien avant l’horaire de début', () => {
    const late = estimatedEnds(day([facts({ scratchAt: NOW + 120 * MIN })])).get('c1')!;
    const asap = estimatedEnds(day([facts()])).get('c1')!;
    expect(late - asap).toBe(120 * MIN);
  });

  it('épreuve terminée, par équipes ou sans tireur : pas d’estimation', () => {
    const ends = estimatedEnds(
      day([
        facts({ id: 'done', finished: true }),
        facts({ id: 'team', team: true }),
        facts({ id: 'empty', fencers: 1 }),
      ])
    );
    expect([...ends.values()]).toEqual([null, null, null]);
  });

  it('journée sans piste : pas d’estimation', () => {
    expect(estimatedEnds(day([facts()], { stripCount: 0 })).get('c1')).toBeNull();
  });

  it('deux épreuves sur les mêmes pistes finissent plus tard qu’une seule', () => {
    const alone = estimatedEnds(day([facts()], { stripCount: 2 })).get('c1')!;
    const shared = estimatedEnds(
      day([facts(), facts({ id: 'c2', order: 1 })], { stripCount: 2 })
    ).get('c2')!;
    expect(shared).toBeGreaterThan(alone);
  });

  it('poules réglées figées dans le passé, poule commencée figée à partir de maintenant', () => {
    const c = facts({
      lastActivityAt: NOW - 5 * MIN,
      poolFacts: [
        { number: 1, size: 7, entered: 21, total: 21, strip: 1 },
        { number: 2, size: 7, entered: 10, total: 21, strip: 2 },
      ],
    });
    const input = plannerInputOf(day([c]));
    expect(input.events[0].poolSizes).toEqual([7, 7]);
    const [done, started] = fixedBlocksOf(c, input.events[0], 4, NOW);
    expect(done).toMatchObject({ id: 'c1:pool:1', strips: [1], start: NOW - 5 * MIN });
    expect(started).toMatchObject({ id: 'c1:pool:2', strips: [2], start: NOW });
    expect(started.end).toBeGreaterThan(NOW);
  });

  it('tableau construit : qualifiés lus sur le premier tour, pas de poules replanifiées', () => {
    const c = facts({
      fencers: 14,
      tableauFacts: [
        { size: 16, entered: 6, total: 6 },
        { size: 8, entered: 1, total: 4 },
      ],
    });
    const input = plannerInputOf(day([c]));
    expect(input.events[0]).toMatchObject({ pools: false, qualifiers: 14 });
    const ids = input.fixed!.map(f => f.id);
    expect(ids).toEqual(['c1:T16', 'c1:T8']);
  });
});

describe('dayTimeline : pastille (ADR-0067 §4)', () => {
  const threshold = 10 * MIN;
  const base = {
    phase: { kind: 'pools' as const, round: 1 },
    matchesEntered: 42,
    matchesTotal: 42,
    lastActivityAt: NOW - 18 * MIN,
    idleStrips: [],
    waitingMatches: [],
  };

  it('phase réglée non enchaînée depuis le seuil : rouge', () => {
    expect(blockSignals(base, NOW, threshold)).toEqual([
      { kind: 'phase_settled', since: NOW - 18 * MIN },
    ]);
  });

  it('phase réglée depuis moins que le seuil, ou pas réglée : rien', () => {
    expect(blockSignals({ ...base, lastActivityAt: NOW - 3 * MIN }, NOW, threshold)).toEqual([]);
    expect(blockSignals({ ...base, matchesEntered: 41 }, NOW, threshold)).toEqual([]);
  });

  it('piste libre et match chargé sans touche : depuis leur première observation', () => {
    const signals = blockSignals(
      {
        ...base,
        matchesEntered: 10,
        idleStrips: [
          { strip: 4, since: NOW - 12 * MIN },
          { strip: 5, since: NOW - 2 * MIN },
        ],
        waitingMatches: [{ strip: 2, since: NOW - 11 * MIN }],
      },
      NOW,
      threshold
    );
    expect(signals).toEqual([
      { kind: 'strip_idle', since: NOW - 12 * MIN, strip: 4 },
      { kind: 'match_waiting', since: NOW - 11 * MIN, strip: 2 },
    ]);
  });

  it('phase réglée : poules et barrages ; le tableau réglé termine l’épreuve', () => {
    expect(isPhaseSettled({ kind: 'placement' }, 3, 3)).toBe(true);
    expect(isPhaseSettled({ kind: 'tableau' }, 15, 15)).toBe(false);
    expect(isPhaseSettled({ kind: 'pools' }, null, null)).toBe(false);
    expect(isTableauDone({ kind: 'tableau' }, 15, 15)).toBe(true);
    expect(isTableauDone({ kind: 'tableau' }, 14, 15)).toBe(false);
  });

  it('statut : terminé, rouge, sinon gris (jamais vert)', () => {
    expect(timelineStatus(true, [])).toBe('finished');
    expect(timelineStatus(false, [{ kind: 'phase_settled', since: 0 }])).toBe('blocked');
    expect(timelineStatus(false, [])).toBe('unscheduled');
  });

  it('seuil du poste borné, défaut sinon', () => {
    expect(blockedThresholdMinutes(15)).toBe(15);
    expect(blockedThresholdMinutes(0)).toBe(DEFAULT_BLOCKED_MINUTES);
    expect(blockedThresholdMinutes('x')).toBe(DEFAULT_BLOCKED_MINUTES);
    expect(blockedThresholdMinutes(500)).toBe(DEFAULT_BLOCKED_MINUTES);
  });

  it('première observation : gardée tant que présente, oubliée sinon', () => {
    const first = trackFirstSeen(new Map(), ['a', 'b'], 100);
    const next = trackFirstSeen(first, ['b', 'c'], 200);
    expect([...next]).toEqual([
      ['b', 100],
      ['c', 200],
    ]);
  });
});

describe('dayTimeline : horaires', () => {
  it('horaire annoncé : début, sinon scratch, sinon appel', () => {
    expect(announcedStart({ checkIn: '08:00', scratch: '08:30', start: '09:00' })).toBe('09:00');
    expect(announcedStart({ checkIn: '08:00', scratch: '8h30' })).toBe('08:00');
    expect(announcedStart(undefined)).toBeNull();
  });

  it('heure locale à une date', () => {
    expect(localTimeAt('2026-12-12', '09:30')).toBe(new Date(2026, 11, 12, 9, 30).getTime());
    expect(localTimeAt('', '09:30')).toBeNull();
    expect(localTimeAt('2026-12-12', null)).toBeNull();
  });
});
