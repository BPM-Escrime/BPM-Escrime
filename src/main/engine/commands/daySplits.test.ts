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
import { getDayTimeline } from './dayTimeline';
import { resolveCompetitionVenue } from './devices';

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
  ctx = { db, emitChange: () => {}, actor: { author: 'DT' } as never };
});
afterEach(() => {
  db.close();
  vi.useRealTimers();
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

  it('§5 : la fiche d’arbitre suit la date ; pointer d’avance n’y touche pas', async () => {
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
});
