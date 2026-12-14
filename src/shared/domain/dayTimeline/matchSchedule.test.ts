/**
 * Heure prévue de chaque match (#2473, docs/adr/0070 §1) : ordre de la poule, vagues du tableau,
 * matchs réglés et en cours, recalage, même plan que la fin estimée.
 */
import { describe, expect, it } from 'vitest';
import { FencerStatus, MatchStatus } from '../../types';
import type { PlannedBlock } from '../planning/dayPlanner';
import { dayPlanOf, type CompetitionFacts, type DayFacts } from './dayTimeline';
import {
  blockMatchIdsOf,
  matchScheduleOf,
  matchTimesOf,
  type ScheduledTableauMatch,
} from './matchSchedule';

const MIN = 60_000;
const NOW = Date.UTC(2026, 11, 12, 10, 0);
const UNITS = { pool: 4 * MIN, tableau: 12 * MIN };

const block = (
  id: string,
  start: number,
  strips: number[],
  over: Partial<PlannedBlock> = {}
): PlannedBlock => ({
  id,
  eventId: 'c1',
  kind: id.includes(':pool:') ? 'pool' : 'tableau',
  index: 1,
  matches: 0,
  strips,
  start,
  end: start + 60 * MIN,
  fixed: false,
  ...over,
});

const poolMatch = (id: string, status: MatchStatus = MatchStatus.NOT_STARTED) => ({ id, status });

const bout = (
  id: string,
  round: number,
  position: number,
  over: Partial<ScheduledTableauMatch> = {}
): ScheduledTableauMatch => ({
  id,
  round,
  position,
  fencerA: { id: 'a' },
  fencerB: { id: 'b' },
  winner: null,
  isBye: false,
  scoreA: null,
  scoreB: null,
  ...over,
});

describe('matchTimesOf : poules (ADR-0070 §1)', () => {
  it('rang parmi les matchs non réglés × durée unitaire, poule n° → bloc n', () => {
    const t0 = NOW + 30 * MIN;
    const times = matchTimesOf(
      [block('c1:pool:1', t0, [1]), block('c1:pool:2', t0 + 10 * MIN, [2])],
      UNITS,
      'c1',
      {
        pools: [
          // Ordre des numéros, pas de la liste
          { number: 2, matches: [poolMatch('p2a'), poolMatch('p2b')] },
          {
            number: 1,
            matches: [
              poolMatch('p1a', MatchStatus.FINISHED),
              poolMatch('p1b', MatchStatus.IN_PROGRESS),
              poolMatch('p1c'),
              {
                id: 'p1d',
                status: MatchStatus.NOT_STARTED,
                fencerA: { status: FencerStatus.ABANDONED },
              },
              poolMatch('p1e'),
            ],
          },
        ],
        tableau: [],
      }
    );
    // Réglé (fini ou tireur retiré) : sorti de la liste ; en cours : rang gardé, pas d'heure
    expect(times.has('p1a')).toBe(false);
    expect(times.has('p1b')).toBe(false);
    expect(times.has('p1d')).toBe(false);
    expect(times.get('p1c')).toBe(t0 + 1 * UNITS.pool);
    expect(times.get('p1e')).toBe(t0 + 2 * UNITS.pool);
    expect(times.get('p2a')).toBe(t0 + 10 * MIN);
    expect(times.get('p2b')).toBe(t0 + 10 * MIN + UNITS.pool);
  });

  it('poule sans bloc (réglée, sans piste) : aucune heure', () => {
    const times = matchTimesOf([], UNITS, 'c1', {
      pools: [{ number: 1, matches: [poolMatch('x')] }],
      tableau: [],
    });
    expect(times.size).toBe(0);
  });
});

describe('matchTimesOf : tableau (ADR-0070 §1)', () => {
  it('vagues sur les pistes du bloc, ordre du tableau, exempts et matchs joués exclus', () => {
    const t0 = NOW + 60 * MIN;
    const times = matchTimesOf([block('c1:T16', t0, [1, 2, 3])], UNITS, 'c1', {
      pools: [],
      tableau: [
        bout('m5', 16, 5),
        bout('m1', 16, 1),
        bout('m2', 16, 2, { isBye: true }),
        bout('m3', 16, 3, { winner: { id: 'a' } }),
        bout('m4', 16, 4),
        bout('m6', 16, 6),
        bout('m7', 16, 7),
        bout('m8', 16, 8),
      ],
    });
    // Restants dans l'ordre : m1, m4, m5 (vague 0) ; m6, m7, m8 (vague 1)
    expect([...times.keys()].sort()).toEqual(['m1', 'm4', 'm5', 'm6', 'm7', 'm8']);
    for (const id of ['m1', 'm4', 'm5']) expect(times.get(id)).toBe(t0);
    for (const id of ['m6', 'm7', 'm8']) expect(times.get(id)).toBe(t0 + UNITS.tableau);
  });

  it('tour commencé sans piste connue : largeur = arbitres occupés ; match en cours sans heure', () => {
    const times = matchTimesOf(
      [block('c1:T8', NOW, [], { fixed: true, referees: 2 })],
      UNITS,
      'c1',
      {
        pools: [],
        tableau: [
          bout('q1', 16, 1, { winner: { id: 'a' } }),
          bout('a', 8, 1, { scoreA: 3, scoreB: 2 }),
          bout('b', 8, 2),
          bout('c', 8, 3),
          bout('d', 8, 4),
        ],
      }
    );
    expect(times.has('a')).toBe(false);
    expect(times.get('b')).toBe(NOW);
    expect(times.get('c')).toBe(NOW + UNITS.tableau);
    expect(times.get('d')).toBe(NOW + UNITS.tableau);
  });

  it('petite finale avec la finale (bloc T2)', () => {
    const t0 = NOW + 200 * MIN;
    const times = matchTimesOf([block('c1:T2', t0, [1])], UNITS, 'c1', {
      pools: [],
      tableau: [bout('semi', 4, 1, { winner: { id: 'a' } }), bout('f', 2, 1), bout('p3', 3, 1)],
    });
    expect(times.get('f')).toBe(t0);
    expect(times.get('p3')).toBe(t0 + UNITS.tableau);
  });
});

describe('blockMatchIdsOf (ADR-0078 §5, début réel)', () => {
  it('poules par numéro, tours du tableau (petite finale avec la finale), exempts exclus', () => {
    const ids = blockMatchIdsOf('c1', {
      pools: [
        { number: 2, matches: [{ id: 'p2a' }] },
        { number: 1, matches: [{ id: 'p1a' }, { id: 'p1b' }] },
      ],
      tableau: [
        bout('t1', 4, 1),
        bout('t2', 4, 2, { isBye: true }),
        bout('f', 2, 1),
        bout('p3', 3, 1),
      ],
    });
    expect(ids.get('c1:pool:1')).toEqual(['p1a', 'p1b']);
    expect(ids.get('c1:pool:2')).toEqual(['p2a']);
    expect(ids.get('c1:T4')).toEqual(['t1']);
    expect(ids.get('c1:T2')?.sort()).toEqual(['f', 'p3']);
  });
});

describe('matchScheduleOf : même plan que la fin estimée (ADR-0070 §2)', () => {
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
    poolFacts: [
      { number: 1, size: 7, entered: 0, total: 21, strip: null },
      { number: 2, size: 7, entered: 0, total: 21, strip: null },
    ],
    tableauFacts: [],
    lastActivityAt: null,
    finished: false,
    ...over,
  });
  const day: DayFacts = { competitions: [facts()], stripCount: 4, now: NOW };

  it('premier match de chaque poule au début de son bloc ; jamais avant maintenant', () => {
    const matches = {
      pools: [1, 2].map(n => ({
        number: n,
        matches: Array.from({ length: 21 }, (_, i) => poolMatch(`p${n}-${i}`)),
      })),
      tableau: [],
    };
    const { plan, times } = matchScheduleOf(day, 'c1', matches);
    expect(plan).toEqual(dayPlanOf(day).plan);
    for (const n of [1, 2]) {
      const b = plan.blocks.find(x => x.id === `c1:pool:${n}`)!;
      expect(times.get(`p${n}-0`)).toBe(b.start);
      expect(times.get(`p${n}-20`)!).toBeLessThan(b.end);
    }
    for (const t of times.values()) expect(t).toBeGreaterThanOrEqual(NOW);
  });

  it('arbitre qui tire : heures lues dans la seconde passe, celle de getDayTimeline (ADR-0071 §4)', () => {
    const roux = { license: 'L1', lastName: 'Roux', firstName: 'Théo' };
    const busy: DayFacts = {
      ...day,
      referees: { E: 2 },
      entries: [{ competitionId: 'c1', fencerId: 'f', ...roux, pool: 1, inContention: true }],
      refereePeople: [{ id: 'r1', weapons: ['E'], ...roux }],
    };
    const matches = {
      pools: [1, 2].map(n => ({
        number: n,
        matches: Array.from({ length: 21 }, (_, i) => poolMatch(`p${n}-${i}`)),
      })),
      tableau: [],
    };
    const free = matchScheduleOf({ ...busy, refereePeople: [] }, 'c1', matches);
    const { plan, times } = matchScheduleOf(busy, 'c1', matches);
    expect(plan).toEqual(dayPlanOf(busy).plan);
    // Un arbitre de moins pendant la poule 1 : les deux poules ne partent plus ensemble
    expect(plan).not.toEqual(free.plan);
    const p2 = plan.blocks.find(b => b.id === 'c1:pool:2')!;
    expect(times.get('p2-0')).toBe(p2.start);
    expect(p2.start).toBeGreaterThan(free.times.get('p2-0')!);
  });

  it('épreuve par équipes (hors planificateur) : aucune heure', () => {
    const team: DayFacts = { ...day, competitions: [facts({ team: true })] };
    const matches = {
      pools: [{ number: 1, matches: [poolMatch('p1-0')] }],
      tableau: [bout('t1', 8, 1)],
    };
    expect(matchScheduleOf(team, 'c1', matches).times.size).toBe(0);
  });

  it('match d’un tour sans bloc (tableau des places, tour non planifié) : aucune heure', () => {
    const t0 = NOW + 60 * MIN;
    const times = matchTimesOf([block('c1:T8', t0, [1])], UNITS, 'c1', {
      pools: [],
      tableau: [bout('q1', 8, 1), bout('x1', 16, 1), bout('x2', 32, 1)],
    });
    expect([...times.keys()]).toEqual(['q1']);
  });

  it('épreuve absente des faits : aucune heure', () => {
    expect(matchScheduleOf(day, 'zz', { pools: [], tableau: [] }).times.size).toBe(0);
  });
});
