/**
 * Plan publié de la journée (#2702, docs/adr/0079) : déplacement d'un bloc, publication versionnée,
 * confirmation des convocations déplacées, version périmée, pistes des poules tirées, nettoyage
 * des épingles, retard et pastilles de getDayTimeline. Base SQLite réelle.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DatabaseManager } from '../../../database';
import { hasNodeSqlite } from '../../../database/testing/nodeSqliteDatabase';
import { Category, FencerStatus, Gender, MatchStatus, Weapon } from '../../../shared/types';
import { buildDefaultCompetitionSettings } from '../../../shared/utils/defaultCompetitionSettings';
import { CommandError, type CommandContext } from './context';
import { invoke as invokeRaw } from '../api/engine';
import { contract, type OperationName, type Output } from '../../../shared/api/contract';
import { assignMatches } from './assignments';
import { wsAccountRefusal, wsRefusal } from '../api/wsAdapter';
import { getDayTimeline, getMatchSchedule } from './dayTimeline';
import { readSession } from './sessionView';
import { sessionPools, writeSession } from './sport';

// Refus de assignMatches à la n-ième poule (ADR-0079 §5 : un refus annule toute la publication)
const refuse = vi.hoisted(() => ({ at: 0, calls: 0 }));
vi.mock('./assignments', async importOriginal => {
  const orig = await importOriginal<typeof import('./assignments')>();
  return {
    ...orig,
    assignMatches: (...args: Parameters<typeof orig.assignMatches>) => {
      refuse.calls++;
      if (refuse.at > 0 && refuse.calls >= refuse.at)
        throw new CommandError('invalid_input', 'refus simulé');
      return orig.assignMatches(...args);
    },
  };
});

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
  Object.assign(refuse, { at: 0, calls: 0 });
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
  return { day, ...addCompetition(day.id) };
}

function addCompetition(dayId: string) {
  const comp = competition(dayId, 6);
  drawnPools(comp.id);
  return { comp, pool1: `${comp.id}:pool:1` };
}

const poolStrips = (competitionId: string, i = 0) => {
  const pool = sessionPools(readSession(ctx, competitionId))[i];
  return pool.strips?.length ? pool.strips : [pool.strip];
};

const publish = (dayId: string, expectedVersion: number, confirmMoves = false) =>
  invoke(ctx, 'publishDayPlan', { dayId, expectedVersion, confirmMoves });

d('plan publié (docs/adr/0079)', () => {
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

  it('sans journal (ADR-0079 §2, §5) : déplacer, libérer, publier et donner les pistes n’écrivent aucun événement', async () => {
    const { day, comp, pool1 } = setup();
    const start = new Date(H9).toISOString();
    const revision = db.eventLog.getRevision(comp.id);
    await invoke(ctx, 'pinDayPlanBlock', { dayId: day.id, blockId: pool1, strips: [4], start });
    await invoke(ctx, 'unpinDayPlanBlock', { dayId: day.id, blockId: pool1 });
    await invoke(ctx, 'pinDayPlanBlock', { dayId: day.id, blockId: pool1, strips: [4], start });
    await publish(day.id, 0, true);
    expect(poolStrips(comp.id)).toEqual([4]);
    expect(db.eventLog.getRevision(comp.id)).toBe(revision);
  });

  it('épingle : brouillon, onglet Salle et heure prévue des matchs changent, pas l’heure annoncée', async () => {
    const { day, comp, pool1 } = setup();
    await publish(day.id, 0);
    const before = getDayTimeline(ctx, day.id, H7).plan.blocks.find(b => b.id === pool1)!;
    const later = H9 + 60 * MIN;
    await invoke(ctx, 'pinDayPlanBlock', {
      dayId: day.id,
      blockId: pool1,
      strips: [3],
      start: new Date(later).toISOString(),
    });
    const after = getDayTimeline(ctx, day.id, H7);
    const b = after.plan.blocks.find(x => x.id === pool1)!;
    expect(b).toMatchObject({
      pinned: true,
      strips: [3],
      start: new Date(later).toISOString(),
      announcedStart: before.announcedStart,
      announcedEnd: before.announcedEnd,
      lateMinutes: 60,
    });
    expect(after.publishedVersion).toBe(1);
    // Heure prévue des matchs de la poule (ADR-0070) : celle du bloc déplacé
    const schedule = getMatchSchedule(ctx, comp.id, H7);
    expect(schedule.matches.m01).toBe(b.start);
  });

  it('getDayTimeline sert l’alerte pin_shifted du bloc décalé', async () => {
    const { day, comp, pool1 } = setup(1);
    const start = new Date(H9).toISOString();
    const pool2 = `${comp.id}:pool:2`;
    await invoke(ctx, 'pinDayPlanBlock', { dayId: day.id, blockId: pool2, strips: [1], start });
    await invoke(ctx, 'pinDayPlanBlock', { dayId: day.id, blockId: pool1, strips: [1], start });
    const { plan } = getDayTimeline(ctx, day.id, H7);
    expect(plan.alerts).toContainEqual({
      type: 'pin_shifted',
      competitionId: comp.id,
      blockId: pool1,
      requested: start,
      start: plan.blocks.find(b => b.id === pool1)!.start,
      cause: 'strip_busy',
    });
  });

  it('refus d’une attribution de pistes : toute la publication est annulée', async () => {
    const { day, comp: a } = setup();
    const { comp: b } = addCompetition(day.id);
    await publish(day.id, 0);
    const start = new Date(H9 + 120 * MIN).toISOString();
    // Une poule de chaque épreuve change de piste ; la seconde attribution est refusée
    await invoke(ctx, 'pinDayPlanBlock', {
      dayId: day.id,
      blockId: `${a.id}:pool:1`,
      strips: [3],
      start,
    });
    await invoke(ctx, 'pinDayPlanBlock', {
      dayId: day.id,
      blockId: `${b.id}:pool:1`,
      strips: [4],
      start,
    });
    const before = [poolStrips(a.id), poolStrips(b.id)];
    refuse.at = 2;
    await expect(publish(day.id, 1, true)).rejects.toMatchObject({ code: 'invalid_input' });
    expect(refuse.calls).toBe(2);
    expect([poolStrips(a.id), poolStrips(b.id)]).toEqual(before);
    expect(db.dayPlans.listVersions(day.id)).toHaveLength(1);
    expect(db.dayPlans.listPins(day.id)).toHaveLength(2);
  });

  it('bloc commencé jamais publié : annoncé à son début réel, premier score saisi du journal', async () => {
    const { day, comp, pool1 } = setup();
    const first = H9 + 5 * MIN;
    const session = readSession(ctx, comp.id);
    const pools = sessionPools(session);
    Object.assign(pools[0].matches[0], { status: MatchStatus.FINISHED, scoreA: 5, scoreB: 2 });
    writeSession(ctx, comp.id, { ...session, pools } as never);
    db.eventLog.append(
      comp.id,
      [{ type: 'ScoreRecorded', payload: { matchId: pools[0].matches[0].id } }] as never,
      { source: 'station' } as never,
      undefined,
      new Date(first).toISOString()
    );
    vi.setSystemTime(H9 + 30 * MIN);
    await publish(day.id, 0, true);
    const block = db.dayPlans.getVersion(day.id)!.blocks.find(b => b.id === pool1)!;
    expect(block.start).toBe(new Date(first).toISOString());
    // Version suivante : l'heure annoncée de la précédente est gardée
    vi.setSystemTime(H9 + 50 * MIN);
    await publish(day.id, 1, true);
    expect(db.dayPlans.getVersion(day.id)!.blocks.find(b => b.id === pool1)!.start).toBe(
      block.start
    );
  });

  it('getDayTimeline, son champ plan et getMatchSchedule lisent le plan publié sans rien écrire (ADR-0067 §2, ADR-0069 §2, ADR-0070 §2)', async () => {
    const { day, comp, pool1 } = setup();
    const start = new Date(H9).toISOString();
    await invoke(ctx, 'pinDayPlanBlock', { dayId: day.id, blockId: pool1, strips: [4], start });
    await publish(day.id, 0, true);
    const snapshot = () => ({
      revision: db.eventLog.getRevision(comp.id),
      session: db.getSessionUpdatedAt(comp.id),
      versions: db.dayPlans.listVersions(day.id),
      pins: db.dayPlans.listPins(day.id),
    });
    const before = snapshot();
    vi.setSystemTime(H9 + 40 * MIN);
    const t = getDayTimeline(ctx, day.id, H9 + 40 * MIN);
    await invoke(ctx, 'getDayTimeline', { dayId: day.id });
    expect(t.publishedVersion).toBe(1);
    expect(t.plan.blocks.find(b => b.id === pool1)?.pinned).toBe(true);
    // Heure prévue des matchs : lit l'épingle (migration 60), n'écrit rien (ADR-0070 §2)
    const schedule = getMatchSchedule(ctx, comp.id, H9 + 40 * MIN);
    expect(schedule.matches.m01).toBe(t.plan.blocks.find(b => b.id === pool1)?.start);
    await invoke(ctx, 'getMatchSchedule', { competitionId: comp.id });
    expect(snapshot()).toEqual(before);
  });

  it('poste local : auteur null ; version demandée, sinon la dernière ; null sans version', async () => {
    const { day } = setup();
    expect(await invoke(ctx, 'getPublishedDayPlan', { dayId: day.id })).toBeNull();
    ctx = { db, emitChange: () => {} };
    await publish(day.id, 0);
    vi.setSystemTime(H7 + MIN);
    await publish(day.id, 1);
    const v1 = await invoke(ctx, 'getPublishedDayPlan', { dayId: day.id, version: 1 });
    const last = await invoke(ctx, 'getPublishedDayPlan', { dayId: day.id });
    expect(v1).toMatchObject({ version: 1, publishedBy: null });
    expect(last).toMatchObject({ version: 2, publishedAt: new Date(H7 + MIN).toISOString() });
    expect(await invoke(ctx, 'getPublishedDayPlan', { dayId: day.id, version: 9 })).toBeNull();
  });

  it('le serveur détient le plan : cinq opérations du poste (station:admin), jamais relayées', () => {
    for (const op of [
      'getPublishedDayPlan',
      'listDayPlanVersions',
      'pinDayPlanBlock',
      'unpinDayPlanBlock',
      'publishDayPlan',
    ] as const)
      expect((contract[op] as { permissions?: unknown }).permissions, op).toEqual([
        'station:admin',
      ]);
  });

  it('bloc disparu : son épingle est effacée à la publication suivante', async () => {
    const { day, comp } = setup();
    const pool2 = `${comp.id}:pool:2`;
    const start = new Date(H9).toISOString();
    await invoke(ctx, 'pinDayPlanBlock', { dayId: day.id, blockId: pool2, strips: [3], start });
    // Les poules sont refaites en une seule : la poule 2 disparaît
    const session = readSession(ctx, comp.id);
    const [first] = sessionPools(session);
    writeSession(ctx, comp.id, { ...session, pools: [first] } as never);
    await publish(day.id, 0, true);
    expect(db.dayPlans.listPins(day.id)).toEqual([]);
  });

  it('poule commencée : garde ses pistes ; la convocation suit la feuille, heure annoncée gardée', async () => {
    const { day, comp, pool1 } = setup();
    await publish(day.id, 0);
    const announced = db.dayPlans.getVersion(day.id)!.blocks.find(b => b.id === pool1)!;
    // Piste changée à l'écran, puis un match saisi : la poule est commencée sur la piste 3
    const other = announced.strips[0] === 3 ? 4 : 3;
    assignMatches(ctx, { competitionId: comp.id, pools: [{ poolId: 'p1', strips: [other] }] });
    const session = readSession(ctx, comp.id);
    const pools = sessionPools(session);
    Object.assign(pools[0].matches[0], { status: MatchStatus.FINISHED, scoreA: 5, scoreB: 2 });
    writeSession(ctx, comp.id, { ...session, pools } as never);
    vi.setSystemTime(H9 + 20 * MIN);
    await publish(day.id, 1, true);
    expect(poolStrips(comp.id)).toEqual([other]);
    // Heure annoncée gardée (bloc commencé) ; pistes publiées = celles de la feuille (ADR-0079 §5)
    expect(db.dayPlans.getVersion(day.id)!.blocks.find(b => b.id === pool1)).toEqual({
      ...announced,
      strips: [other],
    });
  });

  it('aux mêmes conditions que la commande de l’épreuve : publier et déplacer seulement depuis le poste serveur (bail, #2456)', () => {
    // Un compte du multi-poste, même admin, ne publie ni ne déplace : seul le poste serveur, qui
    // détient tous les baux, donne les pistes par assignMatches (docs/adr/0029)
    const admin = { id: 'x', role: 'admin', competitionIds: [] } as const;
    for (const op of ['publishDayPlan', 'pinDayPlanBlock', 'unpinDayPlanBlock'] as const)
      expect(wsAccountRefusal(op, { dayId: 'd1' }, admin as never, 's1')?.code).toBe(
        'permission_denied'
      );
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

  it('horaire annoncé d’une épreuve (ADR-0079 §3, §9) : null sans version, puis blocs et heures de la dernière version, sans auteur', async () => {
    const { day, comp, pool1 } = setup();
    // Épreuve d'une autre journée : ses blocs n'apparaissent pas
    const other = db.eventDays.createDay({ name: 'Dimanche', date: '2026-12-13', stripCount: 2 });
    addCompetition(other.id);
    expect(await invoke(ctx, 'getAnnouncedSchedule', { competitionId: comp.id })).toBeNull();
    ctx = { ...ctx, actor: { author: 'Compte DT' } as never };
    await publish(day.id, 0);
    const plan = db.dayPlans.getVersion(day.id)!;
    const schedule = await invoke(ctx, 'getAnnouncedSchedule', { competitionId: comp.id });
    expect(schedule).toMatchObject({
      competitionId: comp.id,
      version: 1,
      publishedAt: plan.publishedAt,
    });
    const announced = plan.blocks.find(b => b.id === pool1)!;
    expect(schedule!.blocks.find(b => b.id === pool1)).toEqual({
      id: pool1,
      kind: 'pool',
      index: 1,
      strips: announced.strips,
      start: announced.start,
      end: announced.end,
    });
    expect(schedule!.blocks.every(b => b.id.startsWith(`${comp.id}:`))).toBe(true);
    const { competitionId: _c, ...event } = plan.events.find(e => e.competitionId === comp.id)!;
    expect(schedule!.event).toEqual(event);
    // Ni auteur ni nom (servi au réseau)
    expect(JSON.stringify(schedule)).not.toMatch(/publishedBy|Compte DT|NOM\d/);
    // Le brouillon bouge, l'horaire annoncé non (heure annoncée seulement)
    vi.setSystemTime(H9 + 90 * MIN);
    expect(await invoke(ctx, 'getAnnouncedSchedule', { competitionId: comp.id })).toEqual(schedule);
    // Épreuve hors journée : null ; épreuve inconnue : competition_not_found
    db.eventDays.setCompetitionDay(comp.id, null as never);
    expect(await invoke(ctx, 'getAnnouncedSchedule', { competitionId: comp.id })).toBeNull();
    await expect(
      invoke(ctx, 'getAnnouncedSchedule', { competitionId: 'nope' })
    ).rejects.toMatchObject({ code: 'competition_not_found' });
  });

  it('horaire annoncé : lecture de l’épreuve (competition:read), servie au poste client et aux comptes', () => {
    expect((contract.getAnnouncedSchedule as { permission?: string }).permission).toBe(
      'competition:read'
    );
    // Outil MCP en lecture (ADR-0079 §3) : lecture ordinaire de l'épreuve, hors liste des
    // fonctions du poste de wsLocalRefusal.test.ts
    expect(contract.getAnnouncedSchedule).toMatchObject({
      kind: 'query',
      mcp: { name: 'get_announced_schedule' },
    });
    // Vue DT sans compte (docs/adr/0020) : lecture de l'épreuve servie
    expect(wsRefusal('getAnnouncedSchedule', { competitionId: 'c1' }, 'c1')).toBeNull();
    const assistant = { id: 'x', role: 'assistant', competitionIds: ['c1'] } as const;
    expect(
      wsAccountRefusal('getAnnouncedSchedule', { competitionId: 'c1' }, assistant as never, 's1')
    ).toBeNull();
  });

  it('publication : le serveur distant des épreuves du plan est prévenu une fois, après l’écriture (ADR-0079 §9)', async () => {
    const { day, comp } = setup();
    const seen: Array<{ ids: string[]; version: number | undefined }> = [];
    const changed = vi.fn((ids: ReadonlyArray<string>) => {
      // Appelé après l'écriture : la version est déjà lisible par le serveur distant
      seen.push({ ids: [...ids], version: db.dayPlans.getVersion(day.id)?.version });
    });
    ctx = { ...ctx, announced: { changed } };
    await publish(day.id, 0);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([{ ids: [comp.id], version: 1 }]);
    // Version périmée : rien n'est publié, personne n'est prévenu
    await expect(publish(day.id, 0)).rejects.toMatchObject({ code: 'day_plan_stale' });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('publication : sans serveur distant (MCP, tests) ou si la notification échoue, la publication réussit', async () => {
    const { day } = setup();
    // Port absent (cas des autres tests), puis notification en échec
    expect(await publish(day.id, 0)).toMatchObject({ version: 1 });
    ctx = {
      ...ctx,
      announced: {
        changed: () => {
          throw new Error('réseau en panne');
        },
      },
    };
    vi.setSystemTime(H7 + MIN);
    expect(await publish(day.id, 1)).toMatchObject({ version: 2 });
    expect(db.dayPlans.getVersion(day.id)?.version).toBe(2);
  });

  it('journée inconnue : event_day_not_found', async () => {
    await expect(publish('nope', 0)).rejects.toMatchObject({ code: 'event_day_not_found' });
    await expect(invoke(ctx, 'getPublishedDayPlan', { dayId: 'nope' })).rejects.toMatchObject({
      code: 'event_day_not_found',
    });
  });
});
