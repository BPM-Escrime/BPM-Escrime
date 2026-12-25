/**
 * Onglet Salle (#2706, docs/adr/0067) : requête getDayTimeline sur une base SQLite réelle.
 * Horaire annoncé, fin estimée, pastille grise, rouge « phase finie non enchaînée », seuil et
 * réglage du poste, signaux de la saisie distante (première observation).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, MatchStatus, Weapon } from '../../../shared/types';
import { DEFAULT_STRIP_RULE } from '../../../shared/domain/planning/stripRules';
import type { DayLiveArena, DayStripBoard, DayTimeline } from '../../../shared/types/eventDay';
import { buildDefaultCompetitionSettings } from '../../../shared/domain/formula/defaults';
import type { CommandContext, StationPort } from './context';
import { invoke } from '../api/engine';
import { dayReplayOf, getDayTimeline, getMatchSchedule } from './dayTimeline';
import { writeSession } from './sport';
import { assignPoolReferee } from './refereeing';
import { syncDay } from './eventDay';
import { writeMatchRoles } from './refereeAssignments';

const projections = vi.hoisted(() => ({ count: 0 }));
vi.mock('./competitionState', async importOriginal => {
  const orig = await importOriginal<typeof import('./competitionState')>();
  return {
    ...orig,
    competitionState: (...args: Parameters<typeof orig.competitionState>) => {
      projections.count++;
      return orig.competitionState(...args);
    },
  };
});

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const MIN = 60_000;

let db: DatabaseManager;
let ctx: CommandContext;

beforeEach(async () => {
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {} };
});
afterEach(() => db.close());

function competition(
  dayId: string,
  fencers = 6,
  schedule?: Record<string, string>,
  formula: Record<string, unknown> = {}
) {
  const comp = db.createCompetition({
    title: 'Épée senior',
    date: new Date('2026-12-12'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
      ...(schedule ? { schedule } : {}),
      ...formula,
    } as never,
  });
  for (let i = 0; i < fencers; i++) {
    db.addFencer(comp.id, {
      lastName: `NOM${i + 1}`,
      firstName: `P${i + 1}`,
      gender: Gender.MALE,
      club: `Club${i}`,
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  }
  db.eventDays.setCompetitionDay(comp.id, dayId);
  return comp;
}

/** Poule de trois tireurs dont tous les matchs sont terminés */
function settledPools(competitionId: string) {
  const ids = db.getFencersByCompetition(competitionId).map(f => f.id);
  const f = (i: number) => ({ id: ids[i], status: FencerStatus.CHECKED_IN });
  const match = (a: number, b: number) => ({
    id: `m${a}${b}`,
    fencerA: f(a),
    fencerB: f(b),
    scoreA: 5,
    scoreB: 2,
    status: MatchStatus.FINISHED,
  });
  writeSession(ctx, competitionId, {
    currentPhase: 2,
    pools: [
      {
        id: 'p1',
        number: 1,
        fencers: [f(0), f(1), f(2)],
        matches: [match(0, 1), match(0, 2), match(1, 2)],
        strip: 1,
      },
    ],
  });
}

d('dayReplayOf (#2705)', () => {
  it('fin de chaque match : sa première saisie au journal ; sans saisie, épreuve écartée', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 4 });
    const comp = competition(day.id, 3, undefined, { hasDirectElimination: false });
    settledPools(comp.id);
    const stored = db.eventDays.getDay(day.id)!;
    expect(dayReplayOf(ctx, stored).events).toEqual([]);
    const append = (type: string, payload: object, minute: number) =>
      db.eventLog.append(
        comp.id,
        [{ type, payload }] as never,
        { source: 'station' } as never,
        undefined,
        new Date(Date.UTC(2026, 11, 12, 9, minute)).toISOString()
      );
    append('ScoreRecorded', { matchId: 'm01' }, 0);
    append('FencerWithdrawn', { forfeitedMatchIds: ['m02', 'm12'] }, 10);
    append('ScoreRecorded', { matchId: 'm01' }, 20);
    const [event] = dayReplayOf(ctx, stored).events;
    expect(event.id).toBe('e1');
    expect(event.poolRounds[0]).toMatchObject({ number: 1, size: 3, strips: [1] });
    const [a, b, c] = event.poolRounds[0].times;
    expect([b - a, c - a]).toEqual([10 * MIN, 10 * MIN]);
  });
});

d('getDayTimeline', () => {
  it('journée inconnue : event_day_not_found', async () => {
    await expect(
      invoke(ctx, 'getDayTimeline' as never, { dayId: 'nope' } as never)
    ).rejects.toMatchObject({ code: 'event_day_not_found' });
  });

  it('épreuve à venir : horaire annoncé, fin estimée, pastille grise', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 4 });
    const comp = competition(day.id, 12, { checkIn: '08:30', start: '09:00' });
    const now = new Date(2026, 11, 12, 7, 0).getTime();
    const t = getDayTimeline(ctx, day.id, now);
    expect(t.day).toEqual({
      id: day.id,
      name: 'Samedi',
      date: '2026-12-12',
      venueId: day.venueId ?? null,
    });
    expect(t).toMatchObject({ blockedAlert: true, blockedMinutes: 10 });
    const row = t.competitions[0];
    expect(row).toMatchObject({
      competitionId: comp.id,
      announcedStart: '09:00',
      status: 'unscheduled',
      blocks: [],
    });
    expect(Date.parse(row.estimatedEnd!)).toBeGreaterThan(new Date(2026, 11, 12, 9, 0).getTime());
  });

  it('poules réglées sans suite depuis le seuil : rouge « phase finie non enchaînée »', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    const comp = competition(day.id, 3);
    settledPools(comp.id);
    const last = Date.parse(db.getSessionUpdatedAt(comp.id)!);

    expect(getDayTimeline(ctx, day.id, last + 5 * MIN).competitions[0].status).toBe('unscheduled');
    const late = getDayTimeline(ctx, day.id, last + 12 * MIN).competitions[0];
    expect(late.status).toBe('blocked');
    expect(late.blocks).toEqual([{ kind: 'phase_settled', since: new Date(last).toISOString() }]);
  });

  it('formule sans tableau : dernier tour réglé = terminée, pas de « suite non lancée »', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    const comp = competition(day.id, 3, undefined, { poolRounds: 1, hasDirectElimination: false });
    settledPools(comp.id);
    const last = Date.parse(db.getSessionUpdatedAt(comp.id)!);

    const row = getDayTimeline(ctx, day.id, last + 30 * MIN).competitions[0];
    expect(row).toMatchObject({ status: 'finished', blocks: [], estimatedEnd: null });
  });

  it('dernière activité : événement du journal plus récent que la session', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    const comp = competition(day.id, 3);
    settledPools(comp.id);
    const session = Date.parse(db.getSessionUpdatedAt(comp.id)!);
    const journal = session + 4 * MIN;
    db.eventLog.append(
      comp.id,
      [{ type: 'ScoreRecorded', payload: { matchId: 'm01' } }] as never,
      { source: 'station' } as never,
      undefined,
      new Date(journal).toISOString()
    );

    // Seuil compté depuis le journal : 12 min après la session, 8 après le journal
    expect(getDayTimeline(ctx, day.id, session + 12 * MIN).competitions[0].status).toBe(
      'unscheduled'
    );
    const late = getDayTimeline(ctx, day.id, journal + 10 * MIN).competitions[0];
    expect(late.blocks).toEqual([
      { kind: 'phase_settled', since: new Date(journal).toISOString() },
    ]);
  });

  it('planificateur : arbitres de la journée par arme et réservations des pistes lus', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 4 });
    competition(day.id, 28);
    const now = new Date(2026, 11, 12, 9, 0).getTime();
    const end = () => Date.parse(getDayTimeline(ctx, day.id, now).competitions[0].estimatedEnd!);
    const free = end();
    // Un seul arbitre d'épée : une poule à la fois
    db.eventDays.createReferee(day.id, { firstName: 'A', lastName: 'B', weapons: [Weapon.EPEE] });
    const oneReferee = end();
    expect(oneReferee).toBeGreaterThan(free);
    for (const name of ['C', 'E', 'G'])
      db.eventDays.createReferee(day.id, {
        firstName: name,
        lastName: 'X',
        weapons: [Weapon.EPEE],
      });
    const fourReferees = end();
    expect(fourReferees).toBeLessThan(oneReferee);
    // Pistes 2 à 4 réservées à une autre épreuve : une seule piste pour celle-ci
    for (const n of [2, 3, 4])
      db.stripRules.setStripRule(day.id, n, { ...DEFAULT_STRIP_RULE, competitions: ['autre'] });
    expect(end()).toBeGreaterThan(fourReferees);
  });

  it('planificateur : durées de référence du poste lues', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 4 });
    competition(day.id, 14);
    const now = new Date(2026, 11, 12, 9, 0).getTime();
    const end = () => Date.parse(getDayTimeline(ctx, day.id, now).competitions[0].estimatedEnd!);
    const reference = end();
    db.settings.updateSettings({
      matchDurations: {
        overrides: [
          { key: { weapon: 'E', phase: 'pool', maxScore: 5 }, medianMs: 30 * MIN },
          { key: { weapon: 'E', phase: 'tableau', maxScore: 15 }, medianMs: 40 * MIN },
        ],
        history: {},
        changeoverMs: MIN,
      },
    });
    expect(end()).toBeGreaterThan(reference);
  });

  it('vue Plan (docs/adr/0069) : blocs, heures des phases, charge des arbitres ; instants ISO', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 4 });
    const comp = competition(day.id, 14, { start: '09:00' });
    db.eventDays.createReferee(day.id, { firstName: 'A', lastName: 'B', weapons: [Weapon.EPEE] });
    const now = new Date(2026, 11, 12, 7, 0).getTime();
    const { plan, competitions } = getDayTimeline(ctx, day.id, now);
    expect(plan.restMinutes).toBe(10);
    expect(plan.blocks.length).toBeGreaterThan(0);
    for (const b of plan.blocks) {
      expect(b.competitionId).toBe(comp.id);
      expect(Date.parse(b.start)).toBeGreaterThanOrEqual(new Date(2026, 11, 12, 9, 0).getTime());
      expect(b.end > b.start).toBe(true);
    }
    expect(plan.events).toEqual([
      expect.objectContaining({ competitionId: comp.id, end: competitions[0].estimatedEnd }),
    ]);
    // Un seul arbitre d'épée : charge servie, alerte « arbitres insuffisants »
    expect(plan.refereeLoad.every(l => l.weapon === 'E' && l.available === 1)).toBe(true);
    expect(plan.alerts.some(a => a.type === 'referees_short' && a.competitionId === comp.id)).toBe(
      true
    );
  });

  it('vue Plan : pistes et fenêtres servies ; alerte « aucune piste » rattachée à son épreuve', async () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 1 });
    const comp = competition(day.id, 6);
    const start = new Date(2026, 11, 12, 8, 0).toISOString();
    // Seule piste fermée jusqu'à nouvel ordre : aucun bloc placé
    await invoke(ctx, 'addDayUnavailability', {
      dayId: day.id,
      resource: 'strip',
      strip: 1,
      start,
      end: null,
      reason: 'ceremony',
    });
    const { plan } = getDayTimeline(ctx, day.id, new Date(2026, 11, 12, 9, 0).getTime());
    expect(plan.stripCount).toBe(1);
    expect(plan.stripWindows).toEqual([
      { id: expect.any(String), strip: 1, start, end: null, reason: 'ceremony' },
    ]);
    expect(plan.blocks).toEqual([]);
    expect(plan.alerts.length).toBeGreaterThan(0);
    for (const a of plan.alerts) {
      expect(a).toMatchObject({ type: 'no_strip', competitionId: comp.id });
      expect(a.blockId.startsWith(comp.id)).toBe(true);
    }
  });

  it('vue Plan par le contrat (getDayTimeline, outil MCP get_day_timeline) ; rien de planifiable', async () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    // Journée sans épreuve : listes du plan vides, pistes de la journée servies (Gantt vide)
    const empty = (await invoke(ctx, 'getDayTimeline', { dayId: day.id })) as DayTimeline;
    expect(empty.plan).toMatchObject({
      restMinutes: 10,
      stripCount: 2,
      blocks: [],
      events: [],
      alerts: [],
      refereeLoad: [],
    });
    const comp = competition(day.id, 14);
    const { plan } = (await invoke(ctx, 'getDayTimeline', { dayId: day.id })) as DayTimeline;
    expect(plan.blocks.length).toBeGreaterThan(0);
    expect(plan.events.map(e => e.competitionId)).toEqual([comp.id]);
  });

  it('repos entre deux tours : réglage du poste dayRestMinutes (docs/adr/0069 §4)', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 4 });
    competition(day.id, 14);
    const now = new Date(2026, 11, 12, 9, 0).getTime();
    const gap = () => {
      const e = getDayTimeline(ctx, day.id, now).plan.events[0];
      return Date.parse(e.tableauStart!) - Date.parse(e.poolsEnd!);
    };
    expect(gap()).toBe(10 * MIN);
    db.settings.updateSettings({ dayRestMinutes: 25 });
    expect(getDayTimeline(ctx, day.id, now).plan.restMinutes).toBe(25);
    expect(gap()).toBe(25 * MIN);
  });

  it('état projeté relu tant que la révision n’a pas changé', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    const comp = competition(day.id, 3);
    const now = new Date(2026, 11, 12, 9, 0).getTime();
    projections.count = 0;
    getDayTimeline(ctx, day.id, now);
    getDayTimeline(ctx, day.id, now + MIN);
    expect(projections.count).toBe(1);
    settledPools(comp.id);
    const row = getDayTimeline(ctx, day.id, now + 2 * MIN).competitions[0];
    expect(projections.count).toBe(2);
    expect(row).toMatchObject({ matchesEntered: 3, matchesTotal: 3 });
  });

  it('seuil et activation : réglages du poste', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    const comp = competition(day.id, 3);
    settledPools(comp.id);
    const last = Date.parse(db.getSessionUpdatedAt(comp.id)!);

    db.settings.updateSettings({ dayBlockedMinutes: 30 });
    expect(getDayTimeline(ctx, day.id, last + 12 * MIN).competitions[0].status).toBe('unscheduled');
    db.settings.updateSettings({ dayBlockedMinutes: 10 });
    db.settings.updateSettings({ dayBlockedAlert: false });
    const off = getDayTimeline(ctx, day.id, last + 60 * MIN);
    expect(off.blockedAlert).toBe(false);
    expect(off.competitions[0]).toMatchObject({ status: 'unscheduled', blocks: [] });
  });

  it('saisie distante : piste libre et match chargé, depuis leur première observation', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 4 });
    const comp = competition(day.id, 6);
    const board: DayStripBoard = {
      live: true,
      autoAssign: false,
      strips: [
        {
          strip: 3,
          competitionId: null,
          competitionTitle: null,
          rule: { competitions: null, pools: true, tableau: true, tableauMax: null },
          candidates: [
            {
              key: 'k',
              competitionId: comp.id,
              competitionTitle: 'x',
              kind: 'pool',
              number: 2,
              tableauSize: null,
              fencers: null,
              fromStrip: null,
            },
          ],
        },
      ],
    };
    const arenas: DayLiveArena[] = [
      { competitionId: comp.id, strip: 1, status: 'ready', matchId: 'm1', touched: false },
      { competitionId: comp.id, strip: 2, status: 'ready', matchId: 'm2', touched: true },
    ];
    ctx.station = {
      dayStrips: { board: () => board, assign: () => false, arenas: () => arenas },
    } as unknown as StationPort;
    const t0 = new Date(2026, 11, 12, 10, 0).getTime();

    expect(getDayTimeline(ctx, day.id, t0).competitions[0].blocks).toEqual([]);
    const later = getDayTimeline(ctx, day.id, t0 + 11 * MIN).competitions[0];
    expect(later.status).toBe('blocked');
    expect(later.blocks.map(b => [b.kind, b.strip])).toEqual([
      ['strip_idle', 3],
      ['match_waiting', 1],
    ]);

    // Piste reprise : l'attente est oubliée, l'observation suivante repart de zéro
    board.strips[0].competitionId = comp.id;
    arenas.splice(0, 1);
    expect(getDayTimeline(ctx, day.id, t0 + 12 * MIN).competitions[0].status).toBe('unscheduled');
  });
});

d('getMatchSchedule (docs/adr/0070)', () => {
  it('épreuve inconnue : competition_not_found ; hors journée : aucune heure', async () => {
    await expect(invoke(ctx, 'getMatchSchedule', { competitionId: 'nope' })).rejects.toMatchObject({
      code: 'competition_not_found',
    });
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    const comp = competition(day.id, 3);
    db.eventDays.setCompetitionDay(comp.id, null);
    expect(await invoke(ctx, 'getMatchSchedule', { competitionId: comp.id })).toMatchObject({
      dayId: null,
      matches: {},
    });
  });

  it('poule commencée : heures déduites du bloc du plan de getDayTimeline, au même instant', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    const comp = competition(day.id, 3);
    const ids = db.getFencersByCompetition(comp.id).map(f => f.id);
    const f = (i: number) => ({ id: ids[i], status: FencerStatus.CHECKED_IN });
    const match = (id: string, a: number, b: number, status: MatchStatus) => ({
      id,
      fencerA: f(a),
      fencerB: f(b),
      scoreA: status === MatchStatus.FINISHED ? 5 : null,
      scoreB: status === MatchStatus.FINISHED ? 2 : null,
      status,
    });
    writeSession(ctx, comp.id, {
      currentPhase: 2,
      pools: [
        {
          id: 'p1',
          number: 1,
          fencers: [f(0), f(1), f(2)],
          matches: [
            match('m01', 0, 1, MatchStatus.FINISHED),
            match('m02', 0, 2, MatchStatus.NOT_STARTED),
            match('m12', 1, 2, MatchStatus.NOT_STARTED),
          ],
          strip: 1,
        },
      ],
    });
    const now = new Date(2026, 11, 12, 9, 0).getTime();
    const schedule = getMatchSchedule(ctx, comp.id, now);
    const block = getDayTimeline(ctx, day.id, now).plan.blocks.find(
      b => b.id === `${comp.id}:pool:1`
    )!;
    expect(schedule.dayId).toBe(day.id);
    expect(Object.keys(schedule.matches).sort()).toEqual(['m02', 'm12']);
    expect(schedule.matches.m02).toBe(block.start);
    const unit = (Date.parse(block.end) - Date.parse(block.start)) / 2;
    expect(Date.parse(schedule.matches.m12) - Date.parse(schedule.matches.m02)).toBe(unit);
  });
});

d('getDayTimeline : ressources (docs/adr/0111)', () => {
  it('poule sans principal : arbitre libre et rattaché proposé ; affecté, il est en match', () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    const comp = competition(day.id, 3);
    const ids = db.getFencersByCompetition(comp.id).map(f => f.id);
    writeSession(ctx, comp.id, {
      currentPhase: 2,
      pools: [
        {
          id: 'p1',
          number: 1,
          fencers: ids.map(id => ({ id, status: FencerStatus.CHECKED_IN })),
          matches: [],
          strip: 1,
        },
      ],
    });
    // Occupation lue en base : phase et poule sur la piste 1
    const phase = db.createPhase(comp.id, 'pool', 1, 'Poules');
    db.createPool(phase.id, 1, 'p1');
    db.updatePool({ id: 'p1', strip: 1, isComplete: false } as never);
    db.eventDays.createReferee(day.id, { firstName: 'Tom', lastName: 'Roux' });
    syncDay(db, day.id);

    const before = getDayTimeline(ctx, day.id).resources;
    expect(before.referees).toMatchObject([{ name: 'T. Roux', state: 'free' }]);
    expect(before.strips[0]).toMatchObject({ state: 'busy', kind: 'pool', number: 1 });
    expect(before.strips[1]).toMatchObject({ state: 'free', target: null });
    const target = before.strips[0].target!;
    expect(target).toMatchObject({ competitionId: comp.id, poolNumber: 1 });
    expect(target.candidates.map(c => c.name)).toEqual(['T. Roux']);

    assignPoolReferee(ctx, comp.id, {
      poolNumber: 1,
      refereeId: target.candidates[0].refereeId,
    });
    const after = getDayTimeline(ctx, day.id).resources;
    expect(after.referees[0]).toMatchObject({ state: 'busy' });
    expect(after.strips[0].target).toBeNull();
  });
});

d('getDayTimeline : ressources, matchs et pistes (docs/adr/0111)', () => {
  const setup = () => {
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    const comp = competition(day.id, 4);
    db.eventDays.createReferee(day.id, {
      firstName: 'Tom',
      lastName: 'Roux',
      club: 'CEP',
      license: 'LIC-42',
      weapons: [Weapon.EPEE],
    });
    syncDay(db, day.id);
    const ids = db.getFencersByCompetition(comp.id).map(f => f.id);
    return { day, comp, ids, refereeId: db.getRefereesByCompetition(comp.id)[0].id };
  };

  it('match de tableau en cours : cible matchId ; club et armes servis, jamais la licence', () => {
    const { day, comp, ids } = setup();
    writeSession(ctx, comp.id, {
      tableauMatches: [
        {
          id: '2-0',
          round: 2,
          position: 0,
          fencerA: { id: ids[0] },
          fencerB: { id: ids[1] },
          status: MatchStatus.IN_PROGRESS,
        },
      ],
    });
    db.upsertTableauMatch({
      competitionId: comp.id,
      matchId: '2-0',
      round: 2,
      position: 0,
      fencerAId: ids[0],
      fencerBId: ids[1],
      status: 'in_progress',
    });
    db.updateMatch(`${comp.id}-2-0`, { strip: 2, status: MatchStatus.IN_PROGRESS });

    const { resources } = getDayTimeline(ctx, day.id);
    expect(resources.strips[1].target).toMatchObject({ competitionId: comp.id, matchId: '2-0' });
    expect(resources.referees[0]).toMatchObject({ club: 'CEP', weapons: [Weapon.EPEE] });
    const served = JSON.stringify(resources);
    expect(served).not.toContain('LIC-42');
    expect(served).not.toContain('Tom');

    // Principal posé : plus de cible sur ce match
    const refereeId = db.getRefereesByCompetition(comp.id)[0].id;
    assignPoolReferee(ctx, comp.id, { matchId: '2-0', refereeId });
    expect(getDayTimeline(ctx, day.id).resources.strips[1].target).toBeNull();
  });

  it('poule dédoublée : une cible par piste ; match terminé compté, non terminé ignoré', () => {
    const { day, comp, ids, refereeId } = setup();
    const phase = db.createPhase(comp.id, 'pool', 1, 'Poules');
    db.createPool(phase.id, 1, 'p1');
    const bout = (id: string, strip: number) =>
      db.createMatch({ id, strip, fencerAId: ids[0], fencerBId: ids[1] } as never, 'p1');
    bout('s1', 1);
    bout('s2', 2);
    writeSession(ctx, comp.id, {
      pools: [{ id: 'p1', number: 1, fencers: [], matches: [], strips: [1, 2] }],
    });
    const strips = getDayTimeline(ctx, day.id).resources.strips;
    expect(strips.map(s => s.target?.splitStrip)).toEqual([1, 2]);

    for (const id of ['s1', 's2'])
      writeMatchRoles(ctx, comp.id, id, [{ refereeId, role: 'P', strip: 0 }] as never, refereeId);
    db.updateMatch('s1', { status: MatchStatus.FINISHED });
    db.updateMatchTiming('s1', null, '2026-12-12T09:40:00.000Z', 300);
    expect(getDayTimeline(ctx, day.id).resources.referees[0]).toMatchObject({
      matchesRefereed: 1,
      lastMatchEnd: '2026-12-12T09:40:00.000Z',
    });
  });

  it('poule dédoublée : principal sur une piste, cible sur l’autre seulement', () => {
    const { day, comp, ids, refereeId } = setup();
    const phase = db.createPhase(comp.id, 'pool', 1, 'Poules');
    db.createPool(phase.id, 1, 'p1');
    for (const strip of [1, 2])
      db.createMatch(
        { id: `s${strip}`, strip, fencerAId: ids[0], fencerBId: ids[1] } as never,
        'p1'
      );
    writeSession(ctx, comp.id, {
      pools: [{ id: 'p1', number: 1, fencers: [], matches: [], strips: [1, 2] }],
    });
    assignPoolReferee(ctx, comp.id, { poolNumber: 1, strip: 1, refereeId });
    const strips = getDayTimeline(ctx, day.id).resources.strips;
    expect(strips.map(x => x.target?.splitStrip ?? null)).toEqual([null, 2]);
  });

  it('consolante en cours : cible matchId', () => {
    const { day, comp, ids } = setup();
    const match = { id: 'plate-2-0', round: 2, position: 0, status: MatchStatus.IN_PROGRESS };
    writeSession(ctx, comp.id, {
      plate: { id: 'plate', size: 2, matches: [match], isComplete: false, entrants: [] },
    });
    db.upsertTableauMatch({
      competitionId: comp.id,
      matchId: match.id,
      round: 2,
      position: 0,
      fencerAId: ids[0],
      fencerBId: ids[1],
      status: 'in_progress',
    });
    db.updateMatch(`${comp.id}-${match.id}`, { strip: 1, status: MatchStatus.IN_PROGRESS });
    expect(getDayTimeline(ctx, day.id).resources.strips[0].target).toMatchObject({
      matchId: 'plate-2-0',
    });
  });

  it('journée avec salle : day.venueId servi', () => {
    const venue = db.settings.upsertVenue({ name: 'Gymnase', strips: [] } as never);
    db.settings.setDefaultVenue(venue.id);
    const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount: 2 });
    expect(getDayTimeline(ctx, day.id).day.venueId).toBe(venue.id);
  });

  it('fenêtres lues par le moteur : arbitre en pause, piste hors service', () => {
    const { day } = setup();
    const referee = db.eventDays.listReferees(day.id)[0];
    const at = new Date().toISOString();
    const base = { start: null, end: null };
    db.dayUnavailability.add(
      day.id,
      { ...base, resource: 'referee', dayRefereeId: referee.id, strip: null, reason: 'break' },
      at
    );
    db.dayUnavailability.add(
      day.id,
      { ...base, resource: 'strip', dayRefereeId: null, strip: 2, reason: 'other' },
      at
    );
    const { resources } = getDayTimeline(ctx, day.id);
    expect(resources.referees[0].state).toBe('break');
    expect(resources.strips[1].state).toBe('out_of_service');
  });

  it('match hors tableau racine et consolantes (classement) : aucune cible', () => {
    const { day, comp, ids } = setup();
    writeSession(ctx, comp.id, { tableauMatches: [] });
    db.upsertTableauMatch({
      competitionId: comp.id,
      matchId: 'c5-2-0',
      round: 2,
      position: 0,
      fencerAId: ids[0],
      fencerBId: ids[1],
      status: 'in_progress',
    });
    db.updateMatch(`${comp.id}-c5-2-0`, { strip: 1, status: MatchStatus.IN_PROGRESS });
    const strip = getDayTimeline(ctx, day.id).resources.strips[0];
    expect(strip).toMatchObject({ state: 'busy', kind: 'match', target: null });
  });
});
