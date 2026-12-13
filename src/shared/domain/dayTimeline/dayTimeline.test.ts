import type { DayUnavailability } from '../../types/eventDay';
import { describe, expect, it } from 'vitest';
import { FencerStatus, MatchStatus } from '../../types';
import { occupiedBy, unitMs } from '../planning/dayPlanner';
import {
  announcedStart,
  blockSignals,
  blockedThresholdMinutes,
  dayPlanOf,
  DEFAULT_BLOCKED_MINUTES,
  DEFAULT_REST_MINUTES,
  estimatedEnds,
  fixedBlocksOf,
  formulaEndOf,
  formulaFactsOf,
  isCompetitionDone,
  isLastPhaseSettled,
  isMatchTouched,
  isPhaseSettled,
  latestActivity,
  isTableauDone,
  localTimeAt,
  observedFor,
  plannerInputOf,
  poolFactsOf,
  availabilityFactsOf,
  refereeLoadOf,
  refereesByWeapon,
  restMinutesOf,
  tableauFactsOf,
  timelineFencerCount,
  timelineStatus,
  trackFirstSeen,
  waitingKeys,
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

  it('poule commencée : jusqu’à maintenant + matchs restants × durée unitaire, sur sa piste', () => {
    const c = facts({ poolFacts: [{ number: 1, size: 7, entered: 10, total: 21, strip: 3 }] });
    const event = plannerInputOf(day([c])).events[0];
    const [started] = fixedBlocksOf(c, event, 4, NOW);
    expect(started).toEqual({
      id: 'c1:pool:1',
      strips: [3],
      start: NOW,
      end: NOW + 11 * unitMs(event, 'pool'),
    });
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

describe('dayTimeline : entrée du planificateur (ADR-0067 §3)', () => {
  it('tour de tableau commencé : restants répartis sur les pistes de la journée', () => {
    const c = facts({ tableauFacts: [{ size: 16, entered: 2, total: 8 }] });
    const event = plannerInputOf(day([c])).events[0];
    const unit = fixedBlocksOf(c, event, 6, NOW)[0].end - NOW; // 6 restants, 6 pistes : 1 vague
    const narrow = fixedBlocksOf(c, event, 4, NOW)[0]; // 6 restants, 4 pistes : 2 vagues
    const single = fixedBlocksOf(c, event, 1, NOW)[0]; // 1 piste : 6 vagues
    // Pistes non connues : arbitres occupés = min(restants, pistes) (ADR-0069 §3)
    expect(narrow).toMatchObject({ id: 'c1:T16', strips: [], start: NOW, referees: 4 });
    expect(narrow.end - NOW).toBe(2 * unit);
    expect(single).toMatchObject({ referees: 1 });
    expect(single.end - NOW).toBe(6 * unit);
    const pool = facts({ poolFacts: [{ number: 1, size: 7, entered: 3, total: 21, strip: null }] });
    expect(fixedBlocksOf(pool, plannerInputOf(day([pool])).events[0], 4, NOW)[0]).toMatchObject({
      strips: [],
      referees: 1,
    });
  });

  it('poules tirées non commencées : tailles au planificateur, piste non figée', () => {
    const c = facts({
      poolFacts: [
        { number: 1, size: 6, entered: 0, total: 15, strip: 1 },
        { number: 2, size: 5, entered: 0, total: 10, strip: 2 },
      ],
    });
    const input = plannerInputOf(day([c]));
    expect(input.events[0].poolSizes).toEqual([6, 5]);
    expect(input.fixed).toEqual([]);
  });

  it('pistes et leurs réservations, arbitres, durées et heure transmis au planificateur', () => {
    const durations: DayFacts['durations'] = { settings: [], history: [], changeoverMs: 30_000 };
    const input = plannerInputOf(
      day([facts()], {
        stripCount: 2,
        stripRules: { 2: { weapons: ['S'] } } as unknown as DayFacts['stripRules'],
        referees: { E: 3 },
        durations,
      })
    );
    expect(input.strips).toEqual([{ number: 1 }, { number: 2, rule: { weapons: ['S'] } }]);
    expect(input.referees).toEqual({ E: 3 });
    expect(input.durations).toBe(durations);
    expect(input.now).toBe(NOW);
  });

  it('taille de poule de la formule absente : défaut 7', () => {
    const c = facts({ poolSize: undefined });
    expect(plannerInputOf(day([c])).events[0].poolSize).toBe(7);
    expect(plannerInputOf(day([facts({ poolSize: 5 })])).events[0].poolSize).toBe(5);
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

  it('dernier tour réglé d’une formule sans suite : pas de « suite non lancée »', () => {
    const end = { poolRounds: 1, afterPools: false };
    expect(blockSignals({ ...base, formulaEnd: end }, NOW, threshold)).toEqual([]);
    expect(
      blockSignals({ ...base, formulaEnd: { ...end, poolRounds: 2 } }, NOW, threshold)
    ).toEqual([{ kind: 'phase_settled', since: NOW - 18 * MIN }]);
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

describe('dayTimeline : faits lus par le moteur', () => {
  it('effectif : pointés dès deux, sinon inscrits actifs', () => {
    const { CHECKED_IN, NOT_CHECKED_IN, FORFAIT, EXCLUDED, ABANDONED } = FencerStatus;
    expect(timelineFencerCount([CHECKED_IN, CHECKED_IN, NOT_CHECKED_IN, FORFAIT])).toBe(2);
    expect(timelineFencerCount([CHECKED_IN, NOT_CHECKED_IN, NOT_CHECKED_IN, EXCLUDED])).toBe(3);
    expect(timelineFencerCount([ABANDONED, FORFAIT])).toBe(0);
  });

  it('faits des poules : taille, matchs réglés (fini ou tireur retiré), piste', () => {
    const fin = { status: MatchStatus.FINISHED, fencerA: {}, fencerB: {} };
    const todo = { status: MatchStatus.NOT_STARTED, fencerA: {}, fencerB: {} };
    const out = {
      status: MatchStatus.NOT_STARTED,
      fencerA: { status: FencerStatus.ABANDONED },
      fencerB: {},
    };
    expect(
      poolFactsOf([
        { number: 2, fencers: [1, 2, 3], matches: [fin, todo, out] as never, strip: 4 },
        { fencers: [1, 2], matches: [todo] as never, strip: 0 },
      ])
    ).toEqual([
      { number: 2, size: 3, entered: 2, total: 3, strip: 4 },
      { number: 2, size: 2, entered: 0, total: 1, strip: null },
    ]);
  });

  it('faits du tableau : par tour, petite finale comptée avec la finale, exemptions hors compte', () => {
    const m = (round: number, winner: unknown, isBye = false) => ({
      round,
      fencerA: { id: 'a' },
      fencerB: isBye ? null : { id: 'b' },
      winner,
      isBye,
    });
    const facts = tableauFactsOf([m(4, 'a'), m(4, null, true), m(4, 'b'), m(2, null), m(3, 'a')]);
    expect(facts).toEqual(
      expect.arrayContaining([
        { size: 4, entered: 2, total: 2 },
        { size: 2, entered: 1, total: 2 },
      ])
    );
    expect(facts).toHaveLength(2);
  });

  it('épreuve terminée : phase finie ou tableau entièrement réglé', () => {
    const p = (phase: object, matchesEntered: number | null, matchesTotal: number | null) =>
      ({ phase, matchesEntered, matchesTotal }) as Parameters<typeof isCompetitionDone>[0];
    expect(isCompetitionDone(p({ kind: 'finished' }, null, null))).toBe(true);
    expect(isCompetitionDone(p({ kind: 'tableau', size: 2 }, 2, 2))).toBe(true);
    expect(isCompetitionDone(p({ kind: 'tableau', size: 2 }, 1, 2))).toBe(false);
    expect(isCompetitionDone(p({ kind: 'pools', round: 1 }, 21, 21))).toBe(false);
  });

  it('formule sans tableau : dernier tour de poules réglé = épreuve terminée (amendement du 2026-12-13)', () => {
    const p = (phase: object, matchesEntered: number | null, matchesTotal: number | null) =>
      ({ phase, matchesEntered, matchesTotal }) as Parameters<typeof isCompetitionDone>[0];
    const end = { poolRounds: 2, afterPools: false };
    expect(isCompetitionDone(p({ kind: 'pools', round: 2 }, 25, 25), end)).toBe(true);
    // Tour 2 pas fini, tour 1 réglé (le tour 2 suit), formule avec tableau : pas terminée
    expect(isCompetitionDone(p({ kind: 'pools', round: 2 }, 24, 25), end)).toBe(false);
    expect(isCompetitionDone(p({ kind: 'pools', round: 1 }, 25, 25), end)).toBe(false);
    expect(
      isCompetitionDone(p({ kind: 'pools', round: 2 }, 25, 25), { ...end, afterPools: true })
    ).toBe(false);
    // Barrages : la suite reste à décider à l'écran
    expect(isLastPhaseSettled(p({ kind: 'placement' }, 3, 3), end)).toBe(false);
  });

  it('fin de la formule : formule v2 prioritaire, sinon réglages plats', () => {
    expect(formulaEndOf(undefined)).toEqual({ poolRounds: 1, afterPools: true });
    expect(formulaEndOf({ poolRounds: 2, hasDirectElimination: false })).toEqual({
      poolRounds: 2,
      afterPools: false,
    });
    expect(
      formulaEndOf({ poolRounds: 1, hasDirectElimination: false, questEnabled: true })
    ).toEqual({ poolRounds: 1, afterPools: true });
    const v2 = (...kinds: string[]) => ({ version: 2, phases: kinds.map(kind => ({ kind })) });
    expect(formulaEndOf({ hasDirectElimination: true, formula: v2('pool', 'pool') })).toEqual({
      poolRounds: 2,
      afterPools: false,
    });
    expect(formulaEndOf({ formula: v2('pool', 'split') }).afterPools).toBe(true);
    expect(formulaEndOf({ formula: v2('pool', 'tableau') }).afterPools).toBe(true);
  });

  it('formule : un tour de poules et un tableau par défaut, 5 et 15 touches, poules de 7', () => {
    expect(formulaFactsOf(undefined)).toEqual({
      pools: true,
      poolSize: 7,
      poolMaxScore: 5,
      tableau: true,
      tableauMaxScore: 15,
    });
    expect(
      formulaFactsOf({
        poolRounds: 0,
        poolSizeMax: 6,
        defaultPoolMaxScore: 4,
        hasDirectElimination: false,
        defaultTableMaxScore: 10,
      })
    ).toEqual({ pools: false, poolSize: 6, poolMaxScore: 4, tableau: false, tableauMaxScore: 10 });
  });

  it('arbitres par arme : un arbitre compté une fois par arme', () => {
    expect(refereesByWeapon([['E', 'F'], ['E', 'E'], ['S'], []])).toEqual({ E: 2, F: 1, S: 1 });
  });

  it('dernière activité : la plus récente du journal et de la session', () => {
    expect(latestActivity([100, 300])).toBe(300);
    expect(latestActivity([null, 200])).toBe(200);
    expect(latestActivity([null, null])).toBeNull();
  });

  it('match touché : au moins une touche', () => {
    expect(isMatchTouched(0, 0)).toBe(false);
    expect(isMatchTouched(undefined, null)).toBe(false);
    expect(isMatchTouched(0, 1)).toBe(true);
  });

  it('attentes : piste libre avec travail en attente, match appelé sans touche', () => {
    const keys = waitingKeys(
      [
        {
          strip: 1,
          competitionId: null,
          candidates: [{ competitionId: 'c1' }, { competitionId: 'c1' }],
        },
        { strip: 2, competitionId: 'c2', candidates: [{ competitionId: 'c1' }] },
      ],
      [
        { competitionId: 'c1', strip: 3, status: 'ready', matchId: 'm1', touched: false },
        { competitionId: 'c1', strip: 4, status: 'ready', matchId: 'm2', touched: true },
        { competitionId: 'c1', strip: 5, status: 'in_progress', matchId: 'm3', touched: false },
        { competitionId: 'c1', strip: 6, status: 'ready', matchId: null, touched: false },
      ]
    );
    expect(keys).toEqual(['idle|c1|1', 'wait|c1|3|m1']);
  });

  it("attentes d'une épreuve, par genre, avec leur première observation", () => {
    const seen = new Map([
      ['idle|c1|1', 10],
      ['wait|c1|3|m1', 20],
      ['idle|c2|2', 30],
    ]);
    expect(observedFor(seen, 'idle', 'c1')).toEqual([{ strip: 1, since: 10 }]);
    expect(observedFor(seen, 'wait', 'c1')).toEqual([{ strip: 3, since: 20 }]);
    expect(observedFor(seen, 'wait', 'c2')).toEqual([]);
  });
});

describe('indisponibilités datées (#2700, docs/adr/0068)', () => {
  const iso = (offsetMin: number) => new Date(NOW + offsetMin * MIN).toISOString();
  const w = (over: Partial<DayUnavailability>): DayUnavailability => ({
    id: 'w',
    eventDayId: 'd',
    resource: 'strip',
    dayRefereeId: null,
    strip: 1,
    start: null,
    end: null,
    reason: 'warmup',
    createdAt: '',
    updatedAt: '',
    ...over,
  });

  it('arbitre « toutes armes » : compté pour chaque arme du jour', () => {
    expect(refereesByWeapon([['E'], []], ['E', 'F'])).toEqual({ E: 2, F: 1 });
    expect(refereesByWeapon([[], []], ['S'])).toEqual({ S: 2 });
  });

  it('fenêtres des pistes par numéro, absences des arbitres par arme', () => {
    const out = availabilityFactsOf(
      [
        w({ strip: 2, end: iso(60) }),
        w({
          resource: 'referee',
          strip: null,
          dayRefereeId: 'r1',
          reason: 'arrival',
          end: iso(90),
        }),
        w({
          resource: 'referee',
          strip: null,
          dayRefereeId: 'r2',
          reason: 'departure',
          start: iso(120),
        }),
        w({
          resource: 'referee',
          strip: null,
          dayRefereeId: 'inconnu',
          reason: 'break',
          start: iso(0),
          end: iso(30),
        }),
      ],
      [
        { id: 'r1', weapons: ['E'] },
        { id: 'r2', weapons: [] },
      ],
      ['E', 'F']
    );
    expect(out.stripWindows).toEqual({ 2: [{ start: -Infinity, end: NOW + 60 * MIN }] });
    expect(out.refereeAbsences).toEqual([
      { weapon: 'E', start: -Infinity, end: NOW + 90 * MIN },
      { weapon: 'E', start: NOW + 120 * MIN, end: Infinity },
      { weapon: 'F', start: NOW + 120 * MIN, end: Infinity },
    ]);
  });

  it('entrée du planificateur : fenêtres, absences et pistes hors service de l’épreuve transmises', () => {
    const input = plannerInputOf(
      day([facts({ closedStrips: [3] })], {
        stripCount: 3,
        stripWindows: { 2: [{ start: NOW, end: NOW + 30 * MIN }] },
        refereeAbsences: [{ weapon: 'E', start: NOW, end: Infinity }],
      })
    );
    expect(input.strips[1].closed).toEqual([{ start: NOW, end: NOW + 30 * MIN }]);
    expect(input.strips[0].closed).toBeUndefined();
    expect(input.refereeAbsences).toEqual([{ weapon: 'E', start: NOW, end: Infinity }]);
    expect(input.events[0].closedStrips).toEqual([3]);
  });
});

describe('vue Plan (#1958, docs/adr/0069)', () => {
  it('plan et fin estimée du même appel ; blocs réglés non servis', () => {
    const settled = facts({
      id: 'c1',
      poolFacts: [
        { number: 1, size: 7, entered: 21, total: 21, strip: 1 },
        { number: 2, size: 7, entered: 3, total: 21, strip: 2 },
      ],
      lastActivityAt: NOW - 5 * MIN,
    });
    const { ends, plan } = dayPlanOf(day([settled, facts({ id: 'c2', weapon: 'F' })]));
    expect(ends).toEqual(estimatedEnds(day([settled, facts({ id: 'c2', weapon: 'F' })])));
    expect(plan.blocks.every(b => b.end > b.start)).toBe(true);
    expect(plan.blocks.some(b => b.id === 'c1:pool:1')).toBe(false);
    expect(plan.blocks.find(b => b.id === 'c1:pool:2')).toMatchObject({ fixed: true, strips: [2] });
    expect(plan.events.map(e => e.eventId).sort()).toEqual(['c1', 'c2']);
    // Même fin dans la ligne et dans le plan, jamais avant maintenant
    for (const e of plan.events) {
      expect(ends.get(e.eventId)).toBe(e.end);
      expect(e.end!).toBeGreaterThanOrEqual(NOW);
    }
    expect(plan.restMs).toBe(DEFAULT_REST_MINUTES * MIN);
  });

  it('rien de planifiable : plan vide (aucune piste, aucune épreuve en cours ou à venir)', () => {
    const empty = { blocks: [], events: [], alerts: [], refereeLoad: [] };
    expect(dayPlanOf(day([facts()], { stripCount: 0 })).plan).toMatchObject(empty);
    expect(dayPlanOf(day([])).plan).toMatchObject(empty);
    expect(dayPlanOf(day([facts({ finished: true })])).plan).toMatchObject(empty);
  });

  it('repos entre deux tours : appliqué au planificateur', () => {
    const tableauStart = (restMs: number) =>
      dayPlanOf(day([facts()], { restMs })).plan.events[0].tableauStart!;
    const poolsEnd = dayPlanOf(day([facts()], { restMs: 0 })).plan.events[0].poolsEnd!;
    expect(tableauStart(0)).toBe(poolsEnd);
    expect(tableauStart(30 * MIN)).toBe(poolsEnd + 30 * MIN);
  });

  it('repos du poste : 0 à 60 min, défaut 10 sinon', () => {
    expect(restMinutesOf(0)).toBe(0);
    expect(restMinutesOf(60)).toBe(60);
    for (const bad of [61, -1, 2.5, '15', null, undefined]) expect(restMinutesOf(bad)).toBe(10);
  });

  it('alertes du planificateur servies : arbitres insuffisants', () => {
    const { plan } = dayPlanOf(day([facts({ fencers: 28 })], { referees: { E: 2 } }));
    expect(plan.alerts.some(a => a.type === 'referees_short')).toBe(true);
  });
});

describe('charge des arbitres par arme (docs/adr/0069 §3)', () => {
  const block = (id: string, eventId: string, strips: number[], start: number, end: number) => ({
    id,
    eventId,
    kind: 'pool' as const,
    index: 1,
    matches: 21,
    strips,
    start,
    end,
    fixed: false,
  });
  const weapons = new Map([
    ['e1', 'E'],
    ['e2', 'E'],
    ['f1', 'F'],
  ]);

  it('pistes occupées par arme et créneau, segments fusionnés', () => {
    const load = refereeLoadOf(
      [
        block('a', 'e1', [1], 0, 60),
        block('b', 'e2', [2], 30, 90),
        block('c', 'f1', [3, 4], 0, 60),
      ],
      weapons,
      { E: 3, F: 1 }
    );
    expect(load).toEqual([
      { weapon: 'E', from: 0, to: 30, needed: 1, available: 3 },
      { weapon: 'E', from: 30, to: 60, needed: 2, available: 3 },
      { weapon: 'E', from: 60, to: 90, needed: 1, available: 3 },
      { weapon: 'F', from: 0, to: 60, needed: 2, available: 1 },
    ]);
  });

  it('absences datées : arbitres disponibles réduits sur leur fenêtre ; arme sans arbitre : null', () => {
    const load = refereeLoadOf([block('a', 'e1', [1], 0, 60)], weapons, { E: 2 }, [
      { weapon: 'E', start: -Infinity, end: 20 },
    ]);
    expect(load).toEqual([
      { weapon: 'E', from: 0, to: 20, needed: 1, available: 1 },
      { weapon: 'E', from: 20, to: 60, needed: 1, available: 2 },
    ]);
    expect(refereeLoadOf([block('a', 'e1', [1], 0, 60)], weapons, undefined)[0].available).toBe(
      null
    );
  });

  it('bloc commencé sans piste connue : même compte que le planificateur (occupiedBy)', () => {
    const bare = block('t', 'e1', [], 0, 10);
    const started = { ...bare, fixed: true, referees: 3 };
    for (const b of [bare, started, block('p', 'e1', [1, 2], 0, 10)])
      expect(refereeLoadOf([b], weapons, { E: 2 })[0].needed).toBe(occupiedBy(b));
    expect(occupiedBy(bare)).toBe(1);
    expect(refereeLoadOf([started], weapons, { E: 2 })[0]).toMatchObject({
      needed: 3,
      available: 2,
    });
  });
});

describe('tireur dans deux épreuves, arbitre qui tire (#2701, docs/adr/0071)', () => {
  const roux = { license: '123', lastName: 'Roux', firstName: 'Théo' };
  const entries = [
    { competitionId: 'm15', fencerId: 'a', ...roux, pool: null, inContention: true },
    { competitionId: 'm17', fencerId: 'b', ...roux, pool: null, inContention: true },
  ];
  const two = [facts({ id: 'm15' }), facts({ id: 'm17' })];

  it('tireur commun : alerte du plan, le plan ne change pas', () => {
    const without = dayPlanOf(day(two));
    const { plan, ends } = dayPlanOf(day(two, { entries }));
    expect(plan.blocks).toEqual(without.plan.blocks);
    expect(ends).toEqual(without.ends);
    expect(plan.alerts).toContainEqual(
      expect.objectContaining({
        type: 'fencer_overlap',
        name: 'T. Roux',
        eventIds: ['m15', 'm17'],
        certain: true,
      })
    );
  });

  it('arbitre qui tire : retiré de la capacité pendant sa poule et 20 min avant (seconde passe)', () => {
    const one = [facts({ id: 'm17' })];
    const referee = { id: 'r1', weapons: ['E'], ...roux };
    const base = { referees: { E: 2 }, entries: [entries[1]] };
    const without = dayPlanOf(day(one, base));
    const withRef = dayPlanOf(day(one, { ...base, refereePeople: [referee] }));
    // Deux poules en parallèle avec 2 arbitres ; une à la fois quand l'un d'eux tire
    expect(withRef.ends.get('m17')!).toBeGreaterThan(without.ends.get('m17')!);
    expect(withRef.fencing[0]).toMatchObject({ refereeId: 'r1', eventId: 'm17', certain: true });
    expect(withRef.fencing[0].start).toBe(withRef.fencing[0].fencesAt - 20 * MIN);
    expect(withRef.plan.alerts).toContainEqual(
      expect.objectContaining({
        type: 'referee_fencing',
        name: 'T. Roux',
        eventId: 'm17',
        certain: true,
      })
    );
    // Charge des arbitres : un disponible de moins sur la fenêtre
    expect(withRef.plan.refereeLoad.some(l => l.available === 1)).toBe(true);
  });

  it('poule décalée par la seconde passe : créneaux de la première, mêmes heures pour tous', () => {
    const one = [facts({ id: 'm17' })];
    const referee = { id: 'r1', weapons: ['E'], ...roux };
    const base = { referees: { E: 2 }, entries: [entries[1]] };
    // Première passe = plan sans arbitre qui tire
    const first = dayPlanOf(day(one, base)).plan.blocks.filter(b => b.kind === 'pool');
    const withRef = dayPlanOf(day(one, { ...base, refereePeople: [referee] }));
    const served = withRef.plan.blocks.filter(b => b.kind === 'pool');
    const end = (bs: typeof first) => Math.max(...bs.map(b => b.end));
    const start = Math.min(...first.map(b => b.start));
    // La seconde passe décale le tour de poules…
    expect(end(served)).toBeGreaterThan(end(first));
    // …le créneau servi reste celui de la première, à l'alerte comme aux fenêtres
    const [f] = withRef.fencing;
    expect(f).toMatchObject({ fencesAt: start, start: start - 20 * MIN, end: end(first) });
    expect(withRef.plan.alerts).toContainEqual(
      expect.objectContaining({ type: 'referee_fencing', certain: true, at: f.fencesAt })
    );
  });

  it('arbitre qui tire au tableau seulement : alerte souple, rien retiré de la capacité', () => {
    const one = [facts({ id: 'm17', pools: false })];
    const referee = { id: 'r1', weapons: ['E'], ...roux };
    const base = { referees: { E: 2 }, entries: [entries[1]] };
    const without = dayPlanOf(day(one, base));
    const withRef = dayPlanOf(day(one, { ...base, refereePeople: [referee] }));
    expect(withRef.fencing.length).toBeGreaterThan(0);
    expect(withRef.fencing.every(f => !f.certain)).toBe(true);
    expect(withRef.plan.blocks).toEqual(without.plan.blocks);
    expect(withRef.plan.refereeLoad).toEqual(without.plan.refereeLoad);
    expect(withRef.plan.alerts).toContainEqual(
      expect.objectContaining({ type: 'referee_fencing', certain: false })
    );
  });

  it('sans tireurs ni arbitres lus : une seule passe, aucune alerte de personne', () => {
    const { plan, fencing } = dayPlanOf(day(two));
    expect(fencing).toEqual([]);
    expect(
      plan.alerts.filter(a => a.type === 'fencer_overlap' || a.type === 'referee_fencing')
    ).toEqual([]);
  });
});
