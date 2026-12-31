/**
 * Épreuve répartie sur plusieurs journées (#2703, docs/adr/0119) : commande, refus, planificateur
 * par date, horaire annoncé, arbitres, archive d'événement. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/domain/formula/defaults';
import type { CommandContext } from './context';
import { invoke as invokeRaw } from '../api/engine';
import { type OperationName, type Output } from '../../../shared/api/contract';
import * as timeline from './dayTimeline';
import * as cyrano from '../../cyrano/matchCoords';
import { createDayStripService } from '../../remote/dayStripService';
import * as domain from '../../../shared/domain/dayTimeline/dayTimeline';
import { getDayTimeline } from './dayTimeline';
import { resolveCompetitionVenue } from './devices';
import { readSessionAnnounced } from '../../remote/announced';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const SATURDAY = new Date(2027, 0, 2, 7, 0).getTime();

let db: DatabaseManager;
let ctx: CommandContext;

const invoke = <N extends OperationName>(name: N, input: unknown) =>
  invokeRaw(ctx, name, input) as Promise<Output<N>>;
const code = async (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: { code?: string }) => e.code
  );

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(SATURDAY);
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {}, actor: { author: 'DT', source: 'ipc' } as never };
});
afterEach(() => {
  db.close();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function setup() {
  const day = (date: string) => db.eventDays.createDay({ name: date, date, stripCount: 4 }).id;
  const sat = day('2027-01-02');
  const sun = day('2027-01-03');
  const comp = db.createCompetition({
    title: 'Épée senior',
    date: new Date('2027-01-02'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
      schedule: { start: '09:00' },
    } as never,
  });
  for (let i = 0; i < 24; i++)
    db.addFencer(comp.id, {
      lastName: `NOM${i}`,
      firstName: `P${i}`,
      gender: Gender.MALE,
      status: FencerStatus.CHECKED_IN,
    } as never);
  db.eventDays.setCompetitionDay(comp.id, sat);
  return { sat, sun, id: comp.id };
}

const split = (id: string, eventDayId: string, fromRound = 'T16') =>
  invoke('setCompetitionDaySplits', {
    competitionId: id,
    splits: [{ eventDayId, fromRound, scratchAt: '09:30' }],
  });

d('épreuve sur plusieurs journées (ADR-0119)', () => {
  it('§2, §3 : la journée suivante voit l’épreuve, la première reste la sienne', async () => {
    const { sat, sun, id } = setup();
    await split(id, sun);
    expect(db.eventDays.getCompetitionDayId(id)).toBe(sat);
    expect(db.eventDays.getDay(sun)!.competitionIds).toEqual([id]);
  });

  it('§4 : une planification par date, fin = celle de la dernière journée', async () => {
    const { sat, sun, id } = setup();
    await split(id, sun);
    const first = getDayTimeline(ctx, sat);
    const second = getDayTimeline(ctx, sun);
    const kinds = (t: typeof first) => t.plan.blocks.map(b => `${b.kind}:${b.index}`);
    expect(kinds(first)).toContain('tableau:32');
    expect(kinds(first).some(k => k === 'tableau:16')).toBe(false);
    expect(kinds(second)).toEqual(['tableau:16', 'tableau:8', 'tableau:4', 'tableau:2']);
    expect(second.plan.blocks[0].start).toBe(new Date(2027, 0, 3, 9, 30).toISOString());
    expect(first.competitions[0].estimatedEnd).toBe(second.competitions[0].estimatedEnd);
  });

  it('§7 : refus (dates, formule, hors journée) et annulation', async () => {
    const { sat, sun, id } = setup();
    expect(await code(split(id, sat))).toBe('invalid_date');
    expect(await code(split(id, sun, 'T3'))).toBe('day_split_round_unknown');
    await split(id, sun);
    expect(await invoke('setCompetitionDaySplits', { competitionId: id, splits: [] })).toEqual([]);
  });

  it('§9 : heure annoncée de chaque bloc, de la version de sa journée', async () => {
    const { sat, sun, id } = setup();
    await split(id, sun);
    await invoke('publishDayPlan', { dayId: sat, expectedVersion: 0 });
    await invoke('publishDayPlan', { dayId: sun, expectedVersion: 0 });
    const schedule = await invoke('getAnnouncedSchedule', { competitionId: id });
    const rounds = schedule!.blocks.filter(b => b.kind === 'tableau').map(b => b.index);
    expect(rounds).toEqual([32, 16, 8, 4, 2]);
    expect(schedule!.event!.end).toBe(schedule!.blocks[schedule!.blocks.length - 1].end);
  });

  it('§10 : la salle suit la journée du jour', async () => {
    const { sun, id } = setup();
    const venue = db.settings.upsertVenue({ name: 'Dimanche', strips: [] } as never);
    db['run']('UPDATE event_days SET venue_id = ? WHERE id = ?', [venue.id, sun]);
    await split(id, sun);
    vi.setSystemTime(new Date(2027, 0, 3, 7, 0).getTime());
    expect(resolveCompetitionVenue(ctx, id)?.venue.id).toBe(venue.id);
  });

  it('§11 : journée d’une épreuve répartie ni supprimée, ni quittée, ni désordonnée', async () => {
    const { sat, sun, id } = setup();
    await split(id, sun);
    expect(await code(invoke('deleteEventDay', { dayId: sat }))).toBe('day_split_locked');
    expect(await code(invoke('deleteEventDay', { dayId: sun }))).toBe('day_split_locked');
    expect(await code(invoke('assignCompetitionToDay', { competitionId: id, dayId: null }))).toBe(
      'day_split_locked'
    );
    expect(
      await code(invoke('updateEventDayDetails', { dayId: sun, details: { date: '2027-01-01' } }))
    ).toBe('invalid_date');
  });

  it('§5 : la fiche d’arbitre suit la date ; synchroniser d’avance n’y touche pas', async () => {
    const { sat, sun, id } = setup();
    const person = { firstName: 'Ana', lastName: 'A', license: 'L1' };
    const first = db.eventDays.createReferee(sat, person);
    db.eventDays.syncCompetition(id);
    const next = db.eventDays.createReferee(sun, person);
    await split(id, sun);
    const links = () => Object.values(db.eventDays.getLinks({ competitionId: id }));
    expect(links()).toEqual([first.id]);
    await invoke('syncEventDayReferees', { dayId: sun });
    expect(links()).toEqual([first.id]);
    vi.setSystemTime(new Date(2027, 0, 3, 7, 0).getTime());
    await invoke('syncEventDayReferees', { dayId: sun });
    expect(links()).toEqual([next.id]);
  });

  it('§4 : retard compté sur la dernière journée ; §9 : version de la journée du jour', async () => {
    const { sat, sun, id } = setup();
    await split(id, sun);
    await invoke('publishDayPlan', { dayId: sat, expectedVersion: 0 });
    await invoke('publishDayPlan', { dayId: sun, expectedVersion: 0 });
    await invoke('publishDayPlan', { dayId: sun, expectedVersion: 1 });
    const sunday = db.dayPlans.getVersion(sun)!.events[0].end;
    const row = getDayTimeline(ctx, sat).competitions[0];
    expect(row.announcedEnd).toBe(sunday);
    expect(row.lateMinutes).toBe(0);
    const read = () => invoke('getAnnouncedSchedule', { competitionId: id });
    expect((await read())!.version).toBe(1);
    vi.setSystemTime(new Date(2027, 0, 3, 7, 0).getTime());
    expect((await read())!.version).toBe(2);
  });

  it('§9 : journée sans version, ses jalons sont inconnus', async () => {
    const { sun, id } = setup();
    await split(id, sun);
    await invoke('publishDayPlan', { dayId: sun, expectedVersion: 0 });
    const event = (await invoke('getAnnouncedSchedule', { competitionId: id }))!.event!;
    expect([event.start, event.poolsEnd, event.tableauStart]).toEqual([null, null, null]);
    expect(event.finalAt).not.toBeNull();
  });

  it('ADR-0070 §2 : heures des matchs de la journée du jour, sinon la première', async () => {
    const { sat, sun, id } = setup();
    await split(id, sun);
    expect((await invoke('getMatchSchedule', { competitionId: id })).dayId).toBe(sat);
    vi.setSystemTime(new Date(2027, 0, 3, 7, 0).getTime());
    expect((await invoke('getMatchSchedule', { competitionId: id })).dayId).toBe(sun);
  });

  it('§7 : un tour commencé ne change pas de journée', async () => {
    const { sun, id } = setup();
    vi.spyOn(timeline, 'tableauStateOf').mockReturnValue({ builtSize: 32, startedSizes: [16] });
    expect(await code(split(id, sun))).toBe('day_split_round_started');
  });

  it('§5 : repli sur le nom, et pointage repris de la journée', async () => {
    const { sat, sun, id } = setup();
    db.eventDays.createReferee(sat, { firstName: 'Ana', lastName: 'A' });
    db.eventDays.syncCompetition(id);
    const next = db.eventDays.createReferee(sun, { firstName: 'Ana', lastName: 'A' });
    await split(id, sun);
    // Pointer d'avance le dimanche ne touche pas la fiche de l'épreuve
    const status = () => db.getRefereesByCompetition(id).map(r => r.status);
    const before = status();
    await invoke('setDayRefereeCheckIn', { dayRefereeId: next.id, present: true });
    expect(status()).toEqual(before);
    vi.setSystemTime(new Date(2027, 0, 3, 7, 0).getTime());
    await invoke('syncEventDayReferees', { dayId: sun });
    expect(Object.values(db.eventDays.getLinks({ competitionId: id }))).toEqual([next.id]);
    expect(status()).toEqual(['available']);
  });

  it('§5 : même licence, nom différent', async () => {
    const { sat, sun, id } = setup();
    db.eventDays.createReferee(sat, { firstName: 'Ana', lastName: 'A', license: 'L1' });
    db.eventDays.syncCompetition(id);
    const next = db.eventDays.createReferee(sun, {
      firstName: 'Anne',
      lastName: 'B',
      license: 'L1',
    });
    await split(id, sun);
    vi.setSystemTime(new Date(2027, 0, 3, 7, 0).getTime());
    await invoke('syncEventDayReferees', { dayId: sun });
    expect(Object.values(db.eventDays.getLinks({ competitionId: id }))).toEqual([next.id]);
  });

  it('§5 : affectation commune sur la première journée seulement', async () => {
    const { sun, id } = setup();
    await split(id, sun);
    expect(
      await code(
        invoke('assignEventDayReferees', { dayId: sun, competitionIds: [id], dryRun: true })
      )
    ).toBe('invalid_input');
  });

  it('§9 : pas « Bloquée » quand la suite est une journée ultérieure', async () => {
    const { sun, id } = setup();
    await split(id, sun, 'T32');
    const signals = vi.spyOn(domain, 'blockSignals');
    getDayTimeline(ctx, db.eventDays.getCompetitionDayId(id)!);
    expect(signals.mock.calls[0][0].nextLater).toBe(true);
  });

  it('§11 : une panne de piste de l’épreuve vaut pour toutes ses journées', async () => {
    const { sat, sun, id } = setup();
    await split(id, sun);
    await invoke('setStripAvailability', { competitionId: id, strip: 1, available: false });
    for (const day of [sat, sun])
      expect(getDayTimeline(ctx, day).plan.blocks.flatMap(b => b.strips)).not.toContain(1);
  });

  it('§4 : vue Plan et pastille sur la dernière journée, première non publiée', async () => {
    const { sat, sun, id } = setup();
    await split(id, sun);
    await invoke('publishDayPlan', { dayId: sun, expectedVersion: 0 });
    const first = getDayTimeline(ctx, sat);
    expect(first.plan.events[0].end).toBe(first.competitions[0].estimatedEnd);
    expect(first.competitions[0].status).toBe('on_time');
  });

  it('§9 : qualifiés attendus, pas l’effectif ; un tour de poules à venir reste signalé', () => {
    const segment = { pools: true, fromSize: null, untilSize: 16, scratchAt: null };
    expect(domain.nextRoundIsLater({ segment, fencers: 24, expectedQualifiers: 16 })).toBe(true);
    expect(domain.nextRoundIsLater({ segment, fencers: 24 })).toBe(false);
    const input = {
      phase: { kind: 'pools' as const, round: 1 },
      matchesEntered: 10,
      matchesTotal: 10,
      lastActivityAt: 0,
      idleStrips: [],
      waitingMatches: [],
      nextLater: true,
    };
    const signals = (poolRounds: number) =>
      domain.blockSignals(
        { ...input, formulaEnd: { poolRounds, afterPools: true } },
        3_600_000,
        60_000
      );
    expect(signals(1)).toEqual([]);
    expect(signals(2).map(x => x.kind)).toEqual(['phase_settled']);
  });

  it('ADR-0079 §9 : le réseau suit la même réunion des journées', async () => {
    const { sat, sun, id } = setup();
    await split(id, sun);
    await invoke('publishDayPlan', { dayId: sat, expectedVersion: 0 });
    await invoke('publishDayPlan', { dayId: sun, expectedVersion: 0 });
    const network = readSessionAnnounced(db, id, false)!;
    expect(network.blocks.filter(b => b.kind === 'tableau').map(b => b.index)).toEqual([
      32, 16, 8, 4, 2,
    ]);
    expect(network).toEqual(await invoke('getAnnouncedSchedule', { competitionId: id }));
  });

  it('§4 : reprise sans heure, la fin reste à la date de la journée suivante', async () => {
    const { sat, sun, id } = setup();
    db.updateCompetition(id, { settings: {} } as never);
    await invoke('setCompetitionDaySplits', {
      competitionId: id,
      splits: [{ eventDayId: sun, fromRound: 'T16', scratchAt: null }],
    });
    const end = getDayTimeline(ctx, sat).competitions[0].estimatedEnd!;
    expect(new Date(end).getDate()).toBe(3);
  });

  it('§9 : la veille, l’onglet de la journée suivante n’est pas « Bloquée » non plus', async () => {
    const { sun, id } = setup();
    await split(id, sun, 'T32');
    const signals = vi.spyOn(domain, 'blockSignals');
    getDayTimeline(ctx, sun);
    expect(signals.mock.calls[0][0].nextLater).toBe(true);
  });

  it('§3 : pistes en direct, seuls les tours de la journée sont proposés', async () => {
    const { sat, sun, id } = setup();
    await split(id, sun);
    const match = (mid: string) => ({
      kind: 'match',
      matchId: mid,
      match: { id: mid },
      fencers: [],
    });
    const server = {
      hasSession: () => true,
      hasArenaAssignment: () => false,
      canHostStrip: () => true,
      getWaitingWork: () => [
        { kind: 'pool', poolId: 'p', poolNumber: 1 },
        match('32-1'),
        match('16-1'),
      ],
      moveWorkToArena: () => true,
      getArenas: () => [],
    };
    vi.spyOn(cyrano, 'resolveCyranoCoords').mockImplementation(
      m => ({ poulTab: `A${m.id.split('-')[0]}`, matchNum: 1 }) as never
    );
    const service = createDayStripService({ db, getServer: () => server as never });
    const keys = (day: string) =>
      service
        .board(day)!
        .strips[0].candidates.map(c => c.key.split('|')[1])
        .sort();
    expect(keys(sat)).toEqual(['match:32-1', 'pool:p']);
    expect(keys(sun)).toEqual(['match:16-1']);
  });

  it('ADR-0022 : la répartition n’écrit rien au journal', async () => {
    const { sun, id } = setup();
    const journal = () => db['queryAll']('SELECT * FROM competition_events').length;
    const before = journal();
    await split(id, sun);
    expect(journal()).toBe(before);
  });

  it('§3 : occupation des pistes, seuls les tours de la journée', async () => {
    const { sat, sun, id } = setup();
    const [a, b] = db.getFencersByCompetition(id);
    const phase = db.createPhase(id, 'POOL' as never, 1, 'Poules') as unknown as { id: string };
    const pool = db.createPool(phase.id, 1) as unknown as { id: string };
    db['run']('UPDATE pools SET strip = 1 WHERE id = ?', [pool.id]);
    for (const [mid, strip, round] of [
      ['m32', 2, 32],
      ['m16', 3, 16],
    ])
      db['run'](
        `INSERT INTO matches (id, number, fencer_a_id, fencer_b_id, max_score, status, strip, round, created_at, updated_at)
         VALUES (?, 1, ?, ?, 15, 'in_progress', ?, ?, 'x', 'x')`,
        [mid, a.id, b.id, strip, round]
      );
    await split(id, sun);
    const busy = (day: string) =>
      db.eventDays
        .getStripOccupation(day)
        .filter(s => !s.free)
        .map(s => s.strip);
    expect(busy(sat)).toEqual([1, 2]);
    expect(busy(sun)).toEqual([3]);
  });
});
