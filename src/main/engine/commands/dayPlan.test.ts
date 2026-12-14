/**
 * Plan publié de la journée (#2702, docs/adr/0077) : déplacement d'un bloc, publication versionnée,
 * confirmation des convocations déplacées, version périmée, pistes des poules tirées, nettoyage
 * des épingles, retard et pastilles de getDayTimeline. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, MatchStatus, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import type { CommandContext } from './context';
import { invoke as invokeRaw } from '../api/engine';
import type { OperationName, Output } from '../../../shared/api/contract';
import { getDayTimeline } from './dayTimeline';
import { readSession } from './sessionView';
import { sessionPools, writeSession } from './sport';

vi.mock('better-sqlite3-multiple-ciphers', async () => ({
  default: (await import('../../../database/testing/nodeSqliteDatabase')).NodeSqliteDatabase,
}));

const d = hasNodeSqlite ? describe : describe.skip;
const MIN = 60_000;
const H7 = new Date(2026, 11, 12, 7, 0).getTime();
const H9 = new Date(2026, 11, 12, 9, 0).getTime();

let db: DatabaseManager;
let ctx: CommandContext;

/** Appel du contrat, sortie typée par l'opération */
const invoke = <N extends OperationName>(c: CommandContext, name: N, input: unknown) =>
  invokeRaw(c, name, input) as Promise<Output<N>>;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(H7);
  db = new DatabaseManager(':memory:');
  await db.open(':memory:');
  ctx = { db, emitChange: () => {}, actor: { author: 'DT' } as never };
});
afterEach(() => {
  db.close();
  vi.useRealTimers();
});

function competition(dayId: string, fencers: number) {
  const comp = db.createCompetition({
    title: 'Épée senior',
    date: new Date('2026-12-12'),
    weapon: Weapon.EPEE,
    gender: Gender.MALE,
    category: Category.SENIOR,
    settings: {
      ...buildDefaultCompetitionSettings({ weapon: Weapon.EPEE, category: Category.SENIOR }),
      schedule: { start: '09:00' },
    } as never,
  });
  for (let i = 0; i < fencers; i++)
    db.addFencer(comp.id, {
      lastName: `NOM${i + 1}`,
      firstName: `P${i + 1}`,
      gender: Gender.MALE,
      club: `Club${i}`,
      ranking: i + 1,
      status: FencerStatus.CHECKED_IN,
    });
  db.eventDays.setCompetitionDay(comp.id, dayId);
  return comp;
}

/** Deux poules de trois tireurs tirées, aucun match commencé */
function drawnPools(competitionId: string) {
  const ids = db.getFencersByCompetition(competitionId).map(f => f.id);
  const f = (i: number) => ({ id: ids[i], status: FencerStatus.CHECKED_IN });
  const pool = (n: number, a: number) => ({
    id: `p${n}`,
    number: n,
    fencers: [f(a), f(a + 1), f(a + 2)],
    matches: [
      [a, a + 1],
      [a, a + 2],
      [a + 1, a + 2],
    ].map(([x, y]) => ({
      id: `m${x}${y}`,
      fencerA: f(x),
      fencerB: f(y),
      scoreA: 0,
      scoreB: 0,
      status: MatchStatus.NOT_STARTED,
    })),
    strip: n,
  });
  writeSession(ctx, competitionId, { currentPhase: 1, pools: [pool(1, 0), pool(2, 3)] });
}

function setup(stripCount = 4) {
  const day = db.eventDays.createDay({ name: 'Samedi', date: '2026-12-12', stripCount });
  const comp = competition(day.id, 6);
  drawnPools(comp.id);
  return { day, comp, pool1: `${comp.id}:pool:1` };
}

const publish = (dayId: string, expectedVersion: number, confirmMoves = false) =>
  invoke(ctx, 'publishDayPlan', { dayId, expectedVersion, confirmMoves });

d('plan publié (docs/adr/0077)', () => {
  it('première publication : version 1, auteur, blocs et heures des épreuves ; lue et listée', async () => {
    const { day, comp } = setup();
    expect(getDayTimeline(ctx, day.id, H7).publishedVersion).toBeNull();
    const r = await publish(day.id, 0);
    expect(r).toEqual({ version: 1, publishedAt: new Date(H7).toISOString(), moves: [] });
    const plan = await invoke(ctx, 'getPublishedDayPlan', { dayId: day.id });
    expect(plan).toMatchObject({ dayId: day.id, version: 1, publishedBy: 'DT' });
    expect(plan!.blocks.length).toBeGreaterThan(0);
    expect(plan!.events).toEqual([expect.objectContaining({ competitionId: comp.id })]);
    expect(await invoke(ctx, 'listDayPlanVersions', { dayId: day.id })).toEqual([
      { version: 1, publishedAt: plan!.publishedAt, publishedBy: 'DT', moves: [] },
    ]);
    expect(getDayTimeline(ctx, day.id, H7).publishedVersion).toBe(1);
  });

  it('version attendue périmée : day_plan_stale, rien de publié', async () => {
    const { day } = setup();
    await publish(day.id, 0);
    await expect(publish(day.id, 0)).rejects.toMatchObject({
      code: 'day_plan_stale',
      data: { version: 1 },
    });
    expect(db.dayPlans.listVersions(day.id)).toHaveLength(1);
  });

  it('bloc déplacé après publication : confirmation exigée, puis version 2 et pistes appliquées', async () => {
    const { day, comp, pool1 } = setup();
    await publish(day.id, 0);
    const pinned = await invoke(ctx, 'pinDayPlanBlock', {
      dayId: day.id,
      blockId: pool1,
      strips: [4],
      start: new Date(H9).toISOString(),
    });
    expect(pinned.placed).toMatchObject({ blockId: pool1, strips: [4] });
    expect(pinned.shifted).toBeNull();

    // Refus : rien d'écrit, ni version ni pistes
    await expect(publish(day.id, 1)).rejects.toMatchObject({
      code: 'day_plan_moves_unconfirmed',
      data: { moves: expect.arrayContaining([expect.objectContaining({ blockId: pool1 })]) },
    });
    expect(db.dayPlans.listVersions(day.id)).toHaveLength(1);
    expect(sessionPools(readSession(ctx, comp.id))[0].strip).toBe(1);

    const r = await publish(day.id, 1, true);
    expect(r.version).toBe(2);
    expect(r.moves.find(m => m.blockId === pool1)).toMatchObject({ after: { strips: [4] } });
    // Poule tirée, pas commencée : piste publiée appliquée (ADR-0074 §4)
    const pool = sessionPools(readSession(ctx, comp.id))[0];
    expect(pool.strips?.length ? pool.strips : [pool.strip]).toEqual([4]);
    // Historique : déplacements de chaque version
    const versions = await invoke(ctx, 'listDayPlanVersions', { dayId: day.id });
    expect(versions.map(v => v.moves.length)).toEqual([0, r.moves.length]);
  });

  it('déplacement : bloc inconnu, pistes hors salle, nombre de pistes d’une poule refusés', async () => {
    const { day, pool1 } = setup();
    const pin = (blockId: string, strips: number[]) =>
      invoke(ctx, 'pinDayPlanBlock', {
        dayId: day.id,
        blockId,
        strips,
        start: new Date(H9).toISOString(),
      });
    await expect(pin('x:pool:9', [1])).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(pin(pool1, [5])).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(pin(pool1, [1, 2])).rejects.toMatchObject({ code: 'invalid_input' });
    expect(db.dayPlans.listPins(day.id)).toEqual([]);
  });

  it('piste prise : déplacement jamais refusé, décalage rendu avec sa cause', async () => {
    const { day, pool1, comp } = setup(1);
    const r = await invoke(ctx, 'pinDayPlanBlock', {
      dayId: day.id,
      blockId: `${comp.id}:pool:2`,
      strips: [1],
      start: new Date(H9).toISOString(),
    });
    // La poule 2 garde 9 h sur la piste 1 ; la poule 1 se place autour (trou libre)
    expect(r.shifted).toBeNull();
    const shifted = await invoke(ctx, 'pinDayPlanBlock', {
      dayId: day.id,
      blockId: pool1,
      strips: [1],
      start: new Date(H9).toISOString(),
    });
    expect(shifted.shifted).toMatchObject({ cause: 'strip_busy' });
    expect(Date.parse(shifted.placed!.start)).toBeGreaterThan(H9);
  });

  it('retrait d’une épingle ; épingle d’un bloc commencé effacée à la publication', async () => {
    const { day, comp, pool1 } = setup();
    const start = new Date(H9).toISOString();
    await invoke(ctx, 'pinDayPlanBlock', { dayId: day.id, blockId: pool1, strips: [3], start });
    expect(await invoke(ctx, 'unpinDayPlanBlock', { dayId: day.id, blockId: pool1 })).toBe(true);
    expect(db.dayPlans.listPins(day.id)).toEqual([]);

    await invoke(ctx, 'pinDayPlanBlock', { dayId: day.id, blockId: pool1, strips: [3], start });
    // Un match de la poule 1 saisi : bloc commencé, son épingle tombe à la publication suivante
    const session = readSession(ctx, comp.id);
    const pools = sessionPools(session);
    Object.assign(pools[0].matches[0], { status: MatchStatus.FINISHED, scoreA: 5, scoreB: 2 });
    writeSession(ctx, comp.id, { ...session, pools } as never);
    await publish(day.id, 0, true);
    expect(db.dayPlans.listPins(day.id)).toEqual([]);
    await expect(
      invoke(ctx, 'pinDayPlanBlock', { dayId: day.id, blockId: pool1, strips: [2], start })
    ).rejects.toMatchObject({ code: 'day_plan_block_started' });
  });

  it('getDayTimeline : pastilles orange / bleue au seuil dayLateMinutes, heures annoncées des blocs', async () => {
    const { day } = setup();
    await publish(day.id, 0);
    const onTime = getDayTimeline(ctx, day.id, H7);
    expect(onTime.competitions[0]).toMatchObject({ status: 'on_time', lateMinutes: 0 });
    expect(onTime.competitions[0].announcedEnd).toBe(onTime.competitions[0].estimatedEnd);
    for (const b of onTime.plan.blocks)
      expect(b).toMatchObject({ announcedStart: b.start, lateMinutes: 0 });

    // 20 min plus tard, rien n'a commencé : tout glisse de 20 min (≥ 15 par défaut)
    const late = getDayTimeline(ctx, day.id, H9 + 20 * MIN);
    expect(late.competitions[0].status).toBe('late');
    expect(late.competitions[0].lateMinutes).toBeGreaterThanOrEqual(15);
    db.settings.updateSettings({ dayLateMinutes: 60 });
    expect(getDayTimeline(ctx, day.id, H9 + 20 * MIN).competitions[0].status).toBe('on_time');
  });

  it('journée supprimée : versions et blocs déplacés partent avec elle', async () => {
    const { day, pool1 } = setup();
    const start = new Date(H9).toISOString();
    await invoke(ctx, 'pinDayPlanBlock', { dayId: day.id, blockId: pool1, strips: [3], start });
    await publish(day.id, 0, true);
    db.eventDays.deleteDay(day.id);
    expect(db.dayPlans.listVersions(day.id)).toEqual([]);
    expect(db.dayPlans.listPins(day.id)).toEqual([]);
  });

  it('journée inconnue : event_day_not_found', async () => {
    await expect(publish('nope', 0)).rejects.toMatchObject({ code: 'event_day_not_found' });
    await expect(invoke(ctx, 'getPublishedDayPlan', { dayId: 'nope' })).rejects.toMatchObject({
      code: 'event_day_not_found',
    });
  });
});
